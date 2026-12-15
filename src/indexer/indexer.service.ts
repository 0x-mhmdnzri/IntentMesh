import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Hex } from 'viem';
import { settlementAbi } from '../chain/abi.js';
import { ChainService } from '../chain/chain.service.js';
import { CONFIG, type Config } from '../config.js';
import { DB, inTransaction, type Db } from '../persistence/database.js';

const CONSUMER = 'settlement-events';
const MAX_RANGE = 2_000n;

/**
 * Projects GPv2Settlement events into the orderbook from a persisted checkpoint, so a restart resumes without
 * gaps. Only blocks CONFIRMATIONS deep are read, so every projected fill is treated as final.
 * shortcut: polling eth_getLogs only; add the WebSocket fast path and reorg rollback (journal replay) in phase 2.
 */
@Injectable()
export class IndexerService {
  private readonly logger = new Logger(IndexerService.name);

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(DB) private readonly db: Db,
    private readonly chain: ChainService,
  ) {}

  /** Indexes the next range; returns the last block indexed, or null when already caught up. */
  async runOnce(): Promise<bigint | null> {
    const head = await this.chain.client.getBlockNumber();
    const target = head - BigInt(this.config.CONFIRMATIONS);
    const cp = await this.db.query<{ block_number: string; block_hash: Hex }>(
      'select block_number, block_hash from chain_checkpoints where chain_id = $1 and consumer = $2',
      [this.config.CHAIN_ID, CONSUMER],
    );
    const last = cp.rows[0];
    if (last) {
      const canonical = await this.chain.client.getBlock({ blockNumber: BigInt(last.block_number) });
      if (canonical.hash !== last.block_hash)
        throw new Error(`reorg below confirmation depth at block ${last.block_number}: raise CONFIRMATIONS; indexer halted`);
    }
    const from = last ? BigInt(last.block_number) + 1n : this.config.INDEXER_START_BLOCK;
    if (from > target) return null;
    const to = from + MAX_RANGE - 1n < target ? from + MAX_RANGE - 1n : target;

    const [logs, toBlock] = await Promise.all([
      this.chain.client.getContractEvents({ address: this.chain.settlement, abi: settlementAbi, fromBlock: from, toBlock: to, strict: true }),
      this.chain.client.getBlock({ blockNumber: to }),
    ]);

    // Read chain state before opening the DB transaction so a slow node cannot hold locks.
    const tradeUids = new Set(logs.flatMap((l) => (l.eventName === 'Trade' ? [l.args.orderUid.toLowerCase() as Hex] : [])));
    const filledAt = new Map(await Promise.all([...tradeUids].map(async (u) => [u, await this.chain.filledAmount(u, to)] as const)));

    const touched = new Set<Hex>();
    await inTransaction(this.db, async (tx) => {
      for (const log of logs) {
        if (log.eventName === 'Trade') {
          const uid = log.args.orderUid.toLowerCase() as Hex;
          const inserted = await tx.query(
            `insert into order_executions (chain_id, tx_hash, log_index, block_number, block_hash, order_uid, sell_amount, buy_amount, fee_amount)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict do nothing`,
            [this.config.CHAIN_ID, log.transactionHash, log.logIndex, log.blockNumber.toString(), log.blockHash, uid,
              log.args.sellAmount.toString(), log.args.buyAmount.toString(), log.args.feeAmount.toString()],
          );
          if (inserted.rowCount) touched.add(uid);
        } else if (log.eventName === 'OrderInvalidated') {
          await tx.query(
            `update orders set status = 'cancelled', invalidated_onchain = true, updated_at = now(), version = version + 1
             where chain_id = $1 and uid = $2`,
            [this.config.CHAIN_ID, log.args.orderUid.toLowerCase()],
          );
        } else if (log.eventName === 'Settlement') {
          await tx.query(
            `update settlements set status = 'confirmed', updated_at = now() where chain_id = $1 and tx_hash = $2`,
            [this.config.CHAIN_ID, log.transactionHash],
          );
        }
      }
      // Executed totals come from the canonical event journal; fill state from on-chain filledAmount at `to`.
      for (const uid of touched) {
        const filled = filledAt.get(uid)!;
        await tx.query(
          `update orders o set
             executed_sell_amount = e.sell, executed_buy_amount = e.buy, executed_fee_amount = e.fee,
             status = case when o.status = 'cancelled' then o.status
                           when $3::numeric >= (case o.kind when 'sell' then o.sell_amount else o.buy_amount end) then 'fulfilled'
                           else 'partially_filled' end,
             updated_at = now(), version = o.version + 1
           from (select coalesce(sum(sell_amount), 0) sell, coalesce(sum(buy_amount), 0) buy, coalesce(sum(fee_amount), 0) fee
                 from order_executions where chain_id = $1 and order_uid = $2) e
           where o.chain_id = $1 and o.uid = $2`,
          [this.config.CHAIN_ID, uid, filled.toString()],
        );
      }
      await tx.query(
        `insert into chain_checkpoints (chain_id, consumer, block_number, block_hash) values ($1, $2, $3, $4)
         on conflict (chain_id, consumer) do update set block_number = excluded.block_number, block_hash = excluded.block_hash`,
        [this.config.CHAIN_ID, CONSUMER, to.toString(), toBlock.hash],
      );
    });
    if (logs.length) this.logger.log(`indexed blocks ${from}-${to}: ${logs.length} events`);
    return to;
  }
}
