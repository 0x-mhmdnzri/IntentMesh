import type { Hex } from 'viem';

export interface Checkpoint {
  number: bigint;
  hash: Hex;
}

export type SettlementEvent =
  | { kind: 'Settlement'; transactionHash: Hex }
  | { kind: 'OrderInvalidated'; uid: Hex }
  | {
      kind: 'Trade';
      uid: Hex;
      transactionHash: Hex;
      logIndex: number;
      blockNumber: bigint;
      blockHash: Hex;
      sellAmount: bigint;
      buyAmount: bigint;
      feeAmount: bigint;
    };

export abstract class SettlementEvents {
  abstract head(): Promise<bigint>;
  abstract blockHash(number: bigint): Promise<Hex>;
  abstract read(from: bigint, to: bigint): Promise<SettlementEvent[]>;
  abstract filledAmount(uid: Hex, block: bigint): Promise<bigint>;
}

export abstract class OrderProjection {
  abstract checkpoint(): Promise<Checkpoint | null>;
  abstract apply(events: SettlementEvent[], filledAt: ReadonlyMap<Hex, bigint>, checkpoint: Checkpoint): Promise<void>;
}
