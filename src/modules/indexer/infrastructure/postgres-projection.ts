import { Inject, Injectable } from '@nestjs/common';
import type { Hex } from 'viem';
import { CONFIG, type Config } from '../../../config.js';
import { DB, inTransaction, type Db } from '../../../persistence/database.js';
import type { Checkpoint, OrderProjection, SettlementEvent } from '../application/ports.js';

const CONSUMER = 'settlement-events';

@Injectable()
export class PostgresProjection implements OrderProjection {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(DB) private readonly db: Db,
  ) {}

  async checkpoint() {
    const cp = await this.db.query<{ block_number: string; block_hash: Hex }>(
      'select block_number, block_hash from chain_checkpoints where chain_id = $1 and consumer = $2',
      [this.config.CHAIN_ID, CONSUMER],
    );
    const last = cp.rows[0];
    return last ? { number: BigInt(last.block_number), hash: last.block_hash } : null;
  }

  async apply(events: SettlementEvent[], filledAt: ReadonlyMap<Hex, bigint>, checkpoint: Checkpoint) {
    const touched = new Set<Hex>();
    await inTransaction(this.db, async (tx) => {
      for (const event of events) {
        if (event.kind === 'Trade') {
          const uid = event.uid;
          const inserted = await tx.query(
            `insert into order_executions (chain_id, tx_hash, log_index, block_number, block_hash, order_uid, sell_amount, buy_amount, fee_amount)
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict do nothing`,
            [this.config.CHAIN_ID, event.transactionHash, event.logIndex, event.blockNumber.toString(), event.blockHash, uid,
              event.sellAmount.toString(), event.buyAmount.toString(), event.feeAmount.toString()],
          );
          if (inserted.rowCount) touched.add(uid);
        } else if (event.kind === 'OrderInvalidated') {
          await tx.query(
            `update orders set status = 'cancelled', invalidated_onchain = true, updated_at = now(), version = version + 1
             where chain_id = $1 and uid = $2`,
            [this.config.CHAIN_ID, event.uid],
          );
        } else if (event.kind === 'Settlement') {
          await tx.query(
            `update settlements set status = 'confirmed', updated_at = now() where chain_id = $1 and tx_hash = $2`,
            [this.config.CHAIN_ID, event.transactionHash],
          );
        }
      }
      // Executed totals come from the canonical event journal; fill state from on-chain filledAmount at the checkpoint.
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
        [this.config.CHAIN_ID, CONSUMER, checkpoint.number.toString(), checkpoint.hash],
      );
    });
  }
}
