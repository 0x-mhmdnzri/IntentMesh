import { Inject, Injectable, Logger } from '@nestjs/common';
import { createWalletClient, getAddress, http, type Address, type Hex } from 'viem';
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import { settlementAbi } from '../chain/abi.js';
import { ChainService } from '../chain/chain.service.js';
import { CONFIG, type Config } from '../config.js';
import { DB, type Db } from '../persistence/database.js';
import type { OrderRow } from '../orders/orders.service.js';
import { solve, type SolvableOrder } from './solver.js';

/** Orders closer than this to expiry are left out: the settlement could not be mined in time. */
const EXPIRY_MARGIN_S = 30;

/**
 * Runs one batch auction per tick: snapshot eligible orders at a pinned block, solve, simulate, submit.
 * Only one worker per chain may call it (see WorkerRunner's advisory lock).
 */
@Injectable()
export class AuctionService {
  private readonly logger = new Logger(AuctionService.name);
  private readonly account: PrivateKeyAccount;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(DB) private readonly db: Db,
    private readonly chain: ChainService,
  ) {
    if (!config.SOLVER_PRIVATE_KEY) throw new Error('SOLVER_PRIVATE_KEY is required for the worker');
    this.account = privateKeyToAccount(config.SOLVER_PRIVATE_KEY);
  }

  /** Returns the submitted transaction hash, or null when there was nothing to settle. */
  async runOnce(now = Math.floor(Date.now() / 1000)): Promise<Hex | null> {
    await this.reconcileSubmitted();

    const { rows } = await this.db.query<OrderRow>(
      `select o.* from orders_view o
       where o.chain_id = $1 and o.effective_status = 'open' and o.valid_to > $2
         and not exists (select 1 from settlements s
                         where s.chain_id = o.chain_id and s.status = 'submitted' and o.uid = any (s.order_uids))
       order by o.created_at
       limit 500`,
      [this.config.CHAIN_ID, now + EXPIRY_MARGIN_S],
    );
    if (rows.length < 2) return null;

    const block = await this.chain.client.getBlock();
    const eligible = (await Promise.all(rows.map((r) => this.stillExecutable(r, block.number)))).filter((o) => o !== null);
    const solution = solve(eligible);
    if (!solution) return null;

    const auction = await this.db.query<{ id: string }>(
      'insert into auctions (chain_id, block_number, block_hash, order_uids) values ($1, $2, $3, $4) returning id',
      [this.config.CHAIN_ID, block.number.toString(), block.hash, solution.orderUids],
    );
    const auctionId = auction.rows[0].id;
    const args = [solution.tokens, solution.clearingPrices, solution.trades, [[], [], []]] as const;

    try {
      const { request } = await this.chain.client.simulateContract({
        account: this.account, address: this.chain.settlement, abi: settlementAbi, functionName: 'settle', args,
      });
      const wallet = createWalletClient({ account: this.account, chain: this.chain.evmChain, transport: http(this.config.RPC_URL) });
      const hash = await wallet.writeContract(request);
      // shortcut: a crash between send and this insert loses the hash; the orders are then re-auctioned and the
      // duplicate settle reverts in simulation (filledAmount). Persist a 'created' row first once nonces are managed.
      await this.recordSettlement(auctionId, solution.orderUids, 'submitted', hash);
      this.logger.log(`auction ${auctionId}: submitted ${hash} for ${solution.orderUids.length} orders`);
      return hash;
    } catch (e) {
      const reason = e instanceof Error ? e.message.split('\n')[0] : String(e);
      await this.recordSettlement(auctionId, solution.orderUids, 'failed', null, reason);
      this.logger.warn(`auction ${auctionId}: settlement failed: ${reason}`);
      return null;
    }
  }

  /** A submitted tx is never blindly re-sent: a reverted one frees its orders, a mined one waits for the indexer. */
  private async reconcileSubmitted() {
    const { rows } = await this.db.query<{ id: string; tx_hash: Hex }>(
      `select id, tx_hash from settlements where chain_id = $1 and status = 'submitted'`,
      [this.config.CHAIN_ID],
    );
    for (const s of rows) {
      const receipt = await this.chain.client.getTransactionReceipt({ hash: s.tx_hash }).catch(() => null);
      // shortcut: a tx that never mines stays 'submitted'; add replacement/cancel by nonce before mainnet.
      if (receipt?.status === 'reverted')
        await this.db.query(`update settlements set status = 'failed', error = 'reverted', updated_at = now() where id = $1`, [s.id]);
    }
  }

  private async stillExecutable(r: OrderRow, blockNumber: bigint): Promise<SolvableOrder | null> {
    const owner = getAddress(r.owner);
    const order: SolvableOrder = {
      uid: r.uid, owner, signingScheme: r.signing_scheme, signature: r.signature,
      sellToken: getAddress(r.sell_token), buyToken: getAddress(r.buy_token), receiver: getAddress(r.receiver),
      sellAmount: BigInt(r.sell_amount), buyAmount: BigInt(r.buy_amount), feeAmount: BigInt(r.fee_amount),
      validTo: Number(r.valid_to), appData: r.app_data, kind: r.kind, partiallyFillable: r.partially_fillable,
      sellTokenBalance: 'erc20', buyTokenBalance: 'erc20',
    };
    // shortcut: 3 eth_calls per order; batch through Multicall3 once a chain is chosen (doc §7).
    const [filled, { balance, allowance }] = await Promise.all([
      this.chain.filledAmount(r.uid, blockNumber),
      this.chain.funds(order.sellToken, owner as Address, blockNumber),
    ]);
    const needed = order.sellAmount + order.feeAmount;
    return filled === 0n && balance >= needed && allowance >= needed ? order : null;
  }

  private recordSettlement(auctionId: string, orderUids: Hex[], status: 'submitted' | 'failed', txHash: Hex | null, error?: string) {
    return this.db.query(
      'insert into settlements (chain_id, auction_id, solver, tx_hash, status, error, order_uids) values ($1,$2,$3,$4,$5,$6,$7)',
      [this.config.CHAIN_ID, auctionId, this.account.address.toLowerCase(), txHash, status, error ?? null, orderUids],
    );
  }
}
