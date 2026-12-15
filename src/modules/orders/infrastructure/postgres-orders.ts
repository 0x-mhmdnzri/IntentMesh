import { Inject, Injectable } from '@nestjs/common';
import { getAddress, type Hex } from 'viem';
import { ApplicationError } from '../../../common/application-error.js';
import { CONFIG, type Config } from '../../../config.js';
import { DB, type Db } from '../../../persistence/database.js';
import type { SignedOrder } from '../domain/signatures.js';
import type { OrderStore, OrderQueries, OrderFilter, OrderView } from '../application/ports.js';
import type { OrderRow } from '../../../persistence/order-row.js';

@Injectable()
export class PostgresOrders implements OrderStore, OrderQueries {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  async exists(uid: Hex) {
    const known = await this.db.query('select 1 from orders where chain_id = $1 and uid = $2', [this.config.CHAIN_ID, uid]);
    return known.rowCount === 1;
  }

  async insert(order: SignedOrder) {
    const { uid, owner, signingScheme, signature } = order;
    const inserted = await this.db.query(
      `insert into orders (chain_id, uid, owner, receiver, sell_token, buy_token, sell_amount, buy_amount, fee_amount,
         valid_to, app_data, kind, partially_fillable, sell_token_balance, buy_token_balance, signing_scheme, signature)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       on conflict (chain_id, uid) do nothing`,
      [
        this.config.CHAIN_ID, uid, lower(owner), lower(order.receiver), lower(order.sellToken), lower(order.buyToken),
        order.sellAmount.toString(), order.buyAmount.toString(), order.feeAmount.toString(), order.validTo, order.appData,
        order.kind, order.partiallyFillable, order.sellTokenBalance, order.buyTokenBalance, signingScheme, signature,
      ],
    );
    return inserted.rowCount === 1;
  }

  async cancel(uid: Hex) {
    const updated = await this.db.query(
      `update orders set status = 'cancelled', updated_at = now(), version = version + 1
       where chain_id = $1 and uid = $2 and status in ('open', 'partially_filled')`,
      [this.config.CHAIN_ID, uid],
    );
    return updated.rowCount === 1;
  }

  async get(uid: Hex): Promise<OrderView> {
    const { rows } = await this.db.query<OrderRow>('select * from orders_view where chain_id = $1 and uid = $2', [this.config.CHAIN_ID, uid]);
    if (!rows[0]) throw new ApplicationError('ORDER_NOT_FOUND', 'order not found');
    return toOrderView(rows[0]);
  }

  /** Keyset pagination, newest first. The cursor is opaque to clients. */
  async list(q: OrderFilter): Promise<{ orders: OrderView[]; nextCursor: string | null }> {
    const params: unknown[] = [this.config.CHAIN_ID];
    const where = ['chain_id = $1'];
    if (q.owner) where.push(`owner = $${params.push(lower(q.owner))}`);
    if (q.status) where.push(`effective_status = $${params.push(q.status)}`);
    if (q.cursor) {
      const [createdAt, uid] = decodeCursor(q.cursor);
      where.push(`(created_at, uid) < ($${params.push(createdAt)}::timestamptz, $${params.push(uid)})`);
    }
    const { rows } = await this.db.query<OrderRow>(
      `select *, created_at::text as cursor_ts from orders_view where ${where.join(' and ')} order by created_at desc, uid desc limit $${params.push(q.limit + 1)}`,
      params,
    );
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return { orders: page.map(toOrderView), nextCursor: rows.length > q.limit && last ? encodeCursor(last) : null };
  }
}

const lower = (a: string) => a.toLowerCase();
const encodeCursor = (r: OrderRow) => Buffer.from(`${r.cursor_ts}|${r.uid}`).toString('base64url');

function decodeCursor(cursor: string): [string, string] {
  const [createdAt, uid] = Buffer.from(cursor, 'base64url').toString().split('|');
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d{1,6})?[+-]\d\d(:\d\d)?$/.test(createdAt ?? '') || !/^0x[0-9a-f]{112}$/.test(uid ?? '')) throw new ApplicationError('VALIDATION_ERROR', 'invalid cursor');
  return [createdAt, uid];
}

function toOrderView(r: OrderRow): OrderView {
  return {
    uid: r.uid,
    chainId: Number(r.chain_id),
    owner: getAddress(r.owner),
    receiver: getAddress(r.receiver),
    sellToken: getAddress(r.sell_token),
    buyToken: getAddress(r.buy_token),
    sellAmount: r.sell_amount,
    buyAmount: r.buy_amount,
    feeAmount: r.fee_amount,
    validTo: Number(r.valid_to),
    appData: r.app_data,
    kind: r.kind,
    partiallyFillable: r.partially_fillable,
    signingScheme: r.signing_scheme,
    status: r.effective_status,
    invalidatedOnchain: r.invalidated_onchain,
    executedSellAmount: r.executed_sell_amount,
    executedBuyAmount: r.executed_buy_amount,
    executedFeeAmount: r.executed_fee_amount,
    createdAt: r.created_at.toISOString(),
  };
}
