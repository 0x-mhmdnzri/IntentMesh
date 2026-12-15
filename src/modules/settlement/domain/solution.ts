import type { Address, Hex } from 'viem';

/** One element of GPv2Settlement.settle's `trades` argument. */
export interface EncodedTrade {
  sellTokenIndex: bigint;
  buyTokenIndex: bigint;
  receiver: Address;
  sellAmount: bigint;
  buyAmount: bigint;
  validTo: number;
  appData: Hex;
  feeAmount: bigint;
  flags: bigint;
  executedAmount: bigint;
  signature: Hex;
}

export interface Solution {
  tokens: Address[];
  clearingPrices: bigint[];
  trades: EncodedTrade[];
  orderUids: Hex[];
}
