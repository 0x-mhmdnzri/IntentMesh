import { Inject, Injectable } from '@nestjs/common';
import { getAddress, type Hex } from 'viem';
import { CONFIG, type Config } from '../../../config.js';
import { DB, type Db } from '../../../persistence/database.js';
import type { OrderRow } from '../../../persistence/order-row.js';
import type { AuctionStore } from '../application/ports.js';
import type { SolvableOrder } from '../domain/solver.js';

@Injectable()
export class PostgresAuctions implements AuctionStore {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(DB) private readonly db: Db,
  ) {}

  async candidates(validAfter: number) {
    const { rows } = await this.db.query<OrderRow>(
      `select o.* from orders_view o
       where o.chain_id = $1 and o.effective_status = 'open' and o.valid_to > $2
         and not exists (select 1 from settlements s
                         where s.chain_id = o.chain_id and s.status = 'submitted' and o.uid = any (s.order_uids))
       order by o.created_at
       limit 500`,
      [this.config.CHAIN_ID, validAfter],
    );
    return rows.map(toCandidate);
  }

  async snapshot(block: { number: bigint; hash: Hex }, orderUids: Hex[]) {
    const auction = await this.db.query<{ id: string }>(
      'insert into auctions (chain_id, block_number, block_hash, order_uids) values ($1, $2, $3, $4) returning id',
      [this.config.CHAIN_ID, block.number.toString(), block.hash, orderUids],
    );
    return auction.rows[0].id;
  }
}

function toCandidate(r: OrderRow): SolvableOrder {
  return {
    uid: r.uid,
    owner: getAddress(r.owner),
    signingScheme: r.signing_scheme,
    signature: r.signature,
    sellToken: getAddress(r.sell_token),
    buyToken: getAddress(r.buy_token),
    receiver: getAddress(r.receiver),
    sellAmount: BigInt(r.sell_amount),
    buyAmount: BigInt(r.buy_amount),
    feeAmount: BigInt(r.fee_amount),
    validTo: Number(r.valid_to),
    appData: r.app_data,
    kind: r.kind,
    partiallyFillable: r.partially_fillable,
    sellTokenBalance: 'erc20',
    buyTokenBalance: 'erc20',
  };
}
