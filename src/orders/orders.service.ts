import { Inject, Injectable } from '@nestjs/common';
import { getAddress, hexToBytes, bytesToHex, type Address, type Hex } from 'viem';
import { ChainService } from '../chain/chain.service.js';
import { ApiError } from '../common/errors.js';
import { DB, type Db } from '../persistence/database.js';
import { cancellationsDigest, hashOrder, orderUid, parseOrderUid, recoverEcdsaOwner, type OrderData } from './order.js';
import type { CancelOrderInput, CreateOrderInput, ListOrdersInput } from './orders.schemas.js';

export interface OrderRow {
  chain_id: string;
  uid: Hex;
  owner: Address;
  receiver: Address;
  sell_token: Address;
  buy_token: Address;
  sell_amount: string;
  buy_amount: string;
  fee_amount: string;
  valid_to: string;
  app_data: Hex;
  kind: 'sell' | 'buy';
  partially_fillable: boolean;
  signing_scheme: 'eip712' | 'ethsign' | 'eip1271';
  signature: Hex;
  effective_status: string;
  invalidated_onchain: boolean;
  executed_sell_amount: string;
  executed_buy_amount: string;
  executed_fee_amount: string;
  created_at: Date;
  /** created_at as Postgres text: keeps the microseconds a JS Date would drop. */
  cursor_ts?: string;
}

@Injectable()
export class OrdersService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly chain: ChainService,
  ) {}

  /** Validates and stores a signed order. Idempotent on the order UID. Acceptance is not a promise of execution. */
  async create(input: CreateOrderInput, now = Math.floor(Date.now() / 1000)): Promise<{ uid: Hex; created: boolean }> {
    const { signingScheme, from, signature: rawSignature, ...rest } = input;
    const order: OrderData = rest;

    if (order.validTo <= now) throw new ApiError('ORDER_EXPIRED', 400, 'validTo is in the past');
    if (order.sellToken === order.buyToken) throw new ApiError('VALIDATION_ERROR', 400, 'sellToken and buyToken must differ');
    if (signingScheme === 'presign')
      throw new ApiError('UNSUPPORTED_SIGNING_SCHEME', 400, 'presign orders are not supported yet');

    const digest = hashOrder(this.chain.domain, order);
    let signature = rawSignature;
    let owner: Address;
    if (signingScheme === 'eip1271') {
      if (!from) throw new ApiError('VALIDATION_ERROR', 400, 'from is required for eip1271 orders');
      owner = from;
    } else {
      signature = normalizeEcdsa(signature);
      owner = await recoverEcdsaOwner(signingScheme, digest, signature).catch(() => {
        throw new ApiError('INVALID_SIGNATURE', 400, 'signature does not recover');
      });
      if (from && from !== owner) throw new ApiError('INVALID_SIGNATURE', 400, 'signature was not made by from');
    }
    const uid = orderUid(digest, owner, order.validTo).toLowerCase() as Hex;

    const known = await this.db.query('select 1 from orders where chain_id = $1 and uid = $2', [this.chain.domain.chainId, uid]);
    if (known.rowCount) return { uid, created: false };

    await this.checkOnChain(owner, order, digest, signingScheme === 'eip1271' ? signature : undefined);

    const inserted = await this.db.query(
      `insert into orders (chain_id, uid, owner, receiver, sell_token, buy_token, sell_amount, buy_amount, fee_amount,
         valid_to, app_data, kind, partially_fillable, sell_token_balance, buy_token_balance, signing_scheme, signature)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       on conflict (chain_id, uid) do nothing`,
      [
        this.chain.domain.chainId, uid, lower(owner), lower(order.receiver), lower(order.sellToken), lower(order.buyToken),
        order.sellAmount.toString(), order.buyAmount.toString(), order.feeAmount.toString(), order.validTo, order.appData,
        order.kind, order.partiallyFillable, order.sellTokenBalance, order.buyTokenBalance, signingScheme, signature,
      ],
    );
    return { uid, created: inserted.rowCount === 1 };
  }

  async get(uid: Hex): Promise<OrderRow> {
    const { rows } = await this.db.query<OrderRow>('select * from orders_view where chain_id = $1 and uid = $2', [this.chain.domain.chainId, uid]);
    if (!rows[0]) throw new ApiError('ORDER_NOT_FOUND', 404, 'order not found');
    return rows[0];
  }

  /** Keyset pagination, newest first. The cursor is opaque to clients. */
  async list(q: ListOrdersInput): Promise<{ orders: OrderRow[]; nextCursor: string | null }> {
    const params: unknown[] = [this.chain.domain.chainId];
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
    return { orders: page, nextCursor: rows.length > q.limit && last ? encodeCursor(last) : null };
  }

  /**
   * Off-chain cancellation signed by the owner over OrderCancellations{orderUids:[uid]}. It stops this orderbook
   * from settling the order; only GPv2Settlement.invalidateOrder makes the signed order unusable everywhere.
   */
  async cancel(uid: Hex, input: CancelOrderInput): Promise<OrderRow> {
    const order = await this.get(uid);
    const signer = await recoverEcdsaOwner(input.signingScheme, cancellationsDigest(this.chain.domain, [uid]), normalizeEcdsa(input.signature)).catch(
      () => undefined,
    );
    if (!signer || lower(signer) !== lower(parseOrderUid(uid).owner))
      throw new ApiError('INVALID_SIGNATURE', 400, 'cancellation must be signed by the order owner');
    if (order.effective_status === 'cancelled') return order;
    const updated = await this.db.query(
      `update orders set status = 'cancelled', updated_at = now(), version = version + 1
       where chain_id = $1 and uid = $2 and status in ('open', 'partially_filled')`,
      [this.chain.domain.chainId, uid],
    );
    if (!updated.rowCount) throw new ApiError('ORDER_NOT_CANCELLABLE', 409, `order is ${order.effective_status}`);
    return this.get(uid);
  }

  private async checkOnChain(owner: Address, order: OrderData, digest: Hex, signature1271?: Hex) {
    const needed = order.sellAmount + order.feeAmount;
    try {
      const block = await this.chain.client.getBlockNumber();
      if (signature1271 && !(await this.chain.isValid1271(owner, digest, signature1271, block)))
        throw new ApiError('INVALID_SIGNATURE', 400, 'isValidSignature rejected the order');
      const { balance, allowance } = await this.chain.funds(order.sellToken, owner, block);
      if (allowance < needed) throw new ApiError('INSUFFICIENT_ALLOWANCE', 400, `allowance to the vault relayer ${this.chain.vaultRelayer} is below ${needed}`);
      if (balance < needed) throw new ApiError('INSUFFICIENT_BALANCE', 400, `sell token balance is below ${needed}`);
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError('RPC_UNAVAILABLE', 503, 'chain node unavailable, retry later');
    }
  }
}

/** Wallets may return v as 0/1; GPv2Signing's ecrecover needs 27/28. */
function normalizeEcdsa(signature: Hex): Hex {
  const bytes = hexToBytes(signature);
  if (bytes.length !== 65) throw new ApiError('INVALID_SIGNATURE', 400, 'ECDSA signatures are 65 bytes');
  if (bytes[64] < 27) bytes[64] += 27;
  return bytesToHex(bytes);
}

const lower = (a: string) => a.toLowerCase();
const encodeCursor = (r: OrderRow) => Buffer.from(`${r.cursor_ts}|${r.uid}`).toString('base64url');

function decodeCursor(cursor: string): [string, string] {
  const [createdAt, uid] = Buffer.from(cursor, 'base64url').toString().split('|');
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d{1,6})?[+-]\d\d(:\d\d)?$/.test(createdAt ?? '') || !/^0x[0-9a-f]{112}$/.test(uid ?? '')) throw new ApiError('VALIDATION_ERROR', 400, 'invalid cursor');
  return [createdAt, uid];
}

export function toOrderDto(r: OrderRow) {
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
