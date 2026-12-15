import type { Address, Hex } from 'viem';
import type { OrderStatus } from '../modules/orders/domain/order.js';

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
  effective_status: OrderStatus;
  invalidated_onchain: boolean;
  executed_sell_amount: string;
  executed_buy_amount: string;
  executed_fee_amount: string;
  created_at: Date;
  /** created_at as Postgres text: keeps the microseconds a JS Date would drop. */
  cursor_ts?: string;
}
