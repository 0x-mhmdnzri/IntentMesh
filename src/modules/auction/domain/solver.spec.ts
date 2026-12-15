import { createRequire } from 'node:module';
import { concat, getAddress, type Address } from 'viem';
import { describe, expect, it } from 'vitest';
import { gpv2Domain, hashOrder, orderUid, type OrderData } from '../../orders/domain/order.js';
import { solve, type SolvableOrder } from './solver.js';

const lib = '@cowprotocol/contracts/lib/commonjs/';
const req = createRequire(import.meta.url);
const cow = { ...req(lib + 'settlement.js'), ...req(lib + 'sign.js') };

const domain = gpv2Domain(31337, '0x9008D19f58AAbD9eD0D60971565AA8510560ab41');
const X = getAddress('0x00000000000000000000000000000000000000aa');
const Y = getAddress('0x00000000000000000000000000000000000000bb');
const alice = getAddress('0x000000000000000000000000000000000000a11c');
const bob = getAddress('0x0000000000000000000000000000000000000b0b');

function mk(owner: Address, o: Partial<OrderData>, scheme: SolvableOrder['signingScheme'] = 'eip712'): SolvableOrder {
  const data: OrderData = {
    sellToken: X, buyToken: Y, receiver: '0x0000000000000000000000000000000000000000',
    sellAmount: 100n, buyAmount: 50n, validTo: 2_000_000_000, appData: `0x${'00'.repeat(32)}`,
    feeAmount: 0n, kind: 'sell', partiallyFillable: false, sellTokenBalance: 'erc20', buyTokenBalance: 'erc20',
    ...o,
  };
  return { ...data, owner, uid: orderUid(hashOrder(domain, data), owner, data.validTo), signingScheme: scheme, signature: `0x${'ab'.repeat(64)}1c` };
}

const norm = (t: object) =>
  Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === 'string' && v.startsWith('0x') ? v.toLowerCase() : String(v)]));

describe('internal CoW solver', () => {
  it('settles two crossing sell orders at prices that hand each side the other sell amount', () => {
    const a = mk(alice, { sellAmount: 100n, buyAmount: 40n });
    const b = mk(bob, { sellToken: Y, buyToken: X, sellAmount: 50n, buyAmount: 90n, partiallyFillable: true });
    const s = solve([a, b])!;

    expect(s.orderUids).toEqual([a.uid, b.uid]);
    // A receives sellA*p[X]/p[Y] = 50 Y = all of B's sell; B receives 100 X = all of A's sell.
    expect(s.clearingPrices[s.tokens.indexOf(X)] * a.sellAmount / s.clearingPrices[s.tokens.indexOf(Y)]).toBe(b.sellAmount);

    const enc = new cow.SettlementEncoder(domain);
    for (const o of [a, b])
      enc.encodeTrade({ ...o, receiver: undefined }, { scheme: cow.SigningScheme.EIP712, data: o.signature },
        o.partiallyFillable ? { executedAmount: o.sellAmount } : undefined);
    expect(s.tokens).toEqual(enc.tokens);
    expect(s.trades.map(norm)).toEqual(enc.trades.map(norm));
  });

  it('finds no solution when limit prices do not cross', () => {
    const a = mk(alice, { sellAmount: 100n, buyAmount: 60n });
    const b = mk(bob, { sellToken: Y, buyToken: X, sellAmount: 50n, buyAmount: 90n });
    expect(solve([a, b])).toBeNull();
  });

  it('skips buy orders and same-direction orders', () => {
    const buy = mk(alice, { kind: 'buy' });
    const same = mk(bob, {});
    const counter = mk(bob, { sellToken: Y, buyToken: X, kind: 'buy', sellAmount: 50n, buyAmount: 100n });
    expect(solve([buy, same, counter])).toBeNull();
  });

  it('prefixes eip1271 signatures with the owner, like GPv2Signing expects', () => {
    const a = mk(alice, {}, 'eip1271');
    const b = mk(bob, { sellToken: Y, buyToken: X, sellAmount: 50n, buyAmount: 100n });
    const s = solve([a, b])!;
    expect(s.trades[0].signature).toBe(concat([alice, a.signature]));
  });
});
