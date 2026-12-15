import type { Address, Hex } from 'viem';
import type { Funds, GPv2Domain, OrderData, OrderStatus } from '../domain/order.js';
import type { SignedOrder } from '../domain/signatures.js';

export interface OrderView {
  uid: Hex;
  chainId: number;
  owner: Address;
  receiver: Address;
  sellToken: Address;
  buyToken: Address;
  sellAmount: string;
  buyAmount: string;
  feeAmount: string;
  validTo: number;
  appData: Hex;
  kind: OrderData['kind'];
  partiallyFillable: boolean;
  signingScheme: SignedOrder['signingScheme'];
  status: OrderStatus;
  invalidatedOnchain: boolean;
  executedSellAmount: string;
  executedBuyAmount: string;
  executedFeeAmount: string;
  createdAt: string;
}

export interface OrderFilter {
  owner?: Address;
  status?: OrderStatus;
  limit: number;
  cursor?: string;
}

export abstract class OrderStore {
  abstract exists(uid: Hex): Promise<boolean>;
  abstract insert(order: SignedOrder): Promise<boolean>;
  abstract cancel(uid: Hex): Promise<boolean>;
}

export abstract class OrderQueries {
  abstract get(uid: Hex): Promise<OrderView>;
  abstract list(filter: OrderFilter): Promise<{ orders: OrderView[]; nextCursor: string | null }>;
}

export abstract class OrderChain {
  abstract readonly domain: GPv2Domain;
  abstract readonly vaultRelayer: Address;
  abstract blockNumber(): Promise<bigint>;
  abstract isValid1271(owner: Address, digest: Hex, signature: Hex, block: bigint): Promise<boolean>;
  abstract funds(token: Address, owner: Address, block: bigint): Promise<Funds>;
}
