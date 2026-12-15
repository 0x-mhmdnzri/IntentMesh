import { concat, type Address, type Hex } from 'viem';
import { tradeFlags, type OrderData, type SigningScheme } from '../orders/order.js';

export interface SolvableOrder extends OrderData {
  uid: Hex;
  owner: Address;
  signingScheme: SigningScheme;
  signature: Hex;
}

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

/**
 * Phase-0 internal solver: settles one coincidence of wants between two sell orders, fully filled, with no
 * external liquidity. With p[A.sell] = B.sellAmount and p[B.sell] = A.sellAmount each side receives exactly
 * the other's sell amount, so the batch balances without rounding. Both limits hold iff
 * B.sellAmount >= A.buyAmount and A.sellAmount >= B.buyAmount.
 * shortcut: one pair per batch, sell orders only; replace with a real solver/auction (phase 1).
 */
export function solve(orders: SolvableOrder[]): Solution | null {
  const sells = orders.filter((o) => o.kind === 'sell');
  for (const [i, a] of sells.entries())
    for (const b of sells.slice(i + 1)) {
      const opposite = same(a.sellToken, b.buyToken) && same(a.buyToken, b.sellToken);
      if (opposite && b.sellAmount >= a.buyAmount && a.sellAmount >= b.buyAmount) return settlePair(a, b);
    }
  return null;
}

function settlePair(a: SolvableOrder, b: SolvableOrder): Solution {
  const tokens = [a.sellToken, a.buyToken];
  return {
    tokens,
    clearingPrices: [b.sellAmount, a.sellAmount],
    trades: [encodeTrade(a, 0n, 1n), encodeTrade(b, 1n, 0n)],
    orderUids: [a.uid, b.uid],
  };
}

function encodeTrade(o: SolvableOrder, sellTokenIndex: bigint, buyTokenIndex: bigint): EncodedTrade {
  return {
    sellTokenIndex,
    buyTokenIndex,
    receiver: o.receiver,
    sellAmount: o.sellAmount,
    buyAmount: o.buyAmount,
    validTo: o.validTo,
    appData: o.appData,
    feeAmount: o.feeAmount,
    flags: BigInt(tradeFlags(o, o.signingScheme)),
    // Ignored for fill-or-kill orders; a partially fillable sell order is filled completely here.
    executedAmount: o.partiallyFillable ? o.sellAmount : 0n,
    signature: o.signingScheme === 'eip1271' ? concat([o.owner, o.signature]) : o.signature,
  };
}

const same = (x: Address, y: Address) => x.toLowerCase() === y.toLowerCase();
