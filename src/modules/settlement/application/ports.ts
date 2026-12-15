import type { Address, Hex } from 'viem';
import type { Solution } from '../domain/solution.js';

export type Submission =
  | { status: 'submitted'; hash: Hex }
  | { status: 'failed'; error: string };

export abstract class SettlementJournal {
  abstract pending(): Promise<{ id: string; hash: Hex }[]>;
  abstract markReverted(id: string): Promise<void>;
  abstract record(auctionId: string, solver: Address, orderUids: Hex[], result: Submission): Promise<void>;
}

export abstract class SettlementGateway {
  abstract readonly solver: Address;
  abstract simulateAndSubmit(solution: Solution): Promise<Hex>;
  abstract reverted(hash: Hex): Promise<boolean>;
}
