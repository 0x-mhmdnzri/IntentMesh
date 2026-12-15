import type { Address, Hex } from 'viem';
import type { Funds } from '../../orders/domain/order.js';
import type { SolvableOrder } from '../domain/solver.js';

export abstract class AuctionStore {
  abstract candidates(validAfter: number): Promise<SolvableOrder[]>;
  abstract snapshot(block: { number: bigint; hash: Hex }, orderUids: Hex[]): Promise<string>;
}

export abstract class AuctionChain {
  abstract latestBlock(): Promise<{ number: bigint; hash: Hex }>;
  abstract filledAmount(uid: Hex, block: bigint): Promise<bigint>;
  abstract funds(token: Address, owner: Address, block: bigint): Promise<Funds>;
}
