import { createRequire } from 'node:module';
import { Wallet } from 'ethers';
import { privateKeyToAccount } from 'viem/accounts';
import { describe, expect, it } from 'vitest';
import {
  cancellationsDigest,
  gpv2Domain,
  hashOrder,
  orderUid,
  parseOrderUid,
  recoverEcdsaOwner,
  tradeFlags,
  type OrderData,
} from './order.js';

// Reference implementation (CoW's own TS lib) as the oracle. Its index pulls in an HTTP client, so load submodules.
const req = createRequire(import.meta.url);
const lib = '@cowprotocol/contracts/lib/commonjs/';
const cow = { ...req(lib + 'order.js'), ...req(lib + 'sign.js'), ...req(lib + 'settlement.js') };

const settlement = '0x9008D19f58AAbD9eD0D60971565AA8510560ab41';
const domain = gpv2Domain(1, settlement);
// Domain fields themselves are proven against the deployed contract's domainSeparator() in the e2e test.
const cowDomain = { ...domain };
const key = '0x4f3edf983ac636a65a842ce7c78d9aa706d3b113bce9c46f30d7d21715b23b1d';
const owner = privateKeyToAccount(key).address;

const order: OrderData = {
  sellToken: '0x6810e776880C02933D47DB1b9fc05908e5386b96',
  buyToken: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
  receiver: '0x0000000000000000000000000000000000000000',
  sellAmount: 1_000_000_000_000_000_000n,
  buyAmount: 2_500_000n,
  validTo: 1_900_000_000,
  appData: '0x' + '11'.repeat(32),
  feeAmount: 0n,
  kind: 'sell',
  partiallyFillable: false,
  sellTokenBalance: 'erc20',
  buyTokenBalance: 'erc20',
} as OrderData;

// The reference encodes an omitted receiver as address(0) and rejects an explicit zero.
const cowOrder = { ...order, receiver: undefined, sellAmount: order.sellAmount.toString(), buyAmount: order.buyAmount.toString(), feeAmount: '0' };

describe('GPv2 order domain (differential vs @cowprotocol/contracts)', () => {
  it('hashes orders exactly like the reference', () => {
    expect(hashOrder(domain, order)).toBe(cow.hashOrder(cowDomain, cowOrder));
    const buy = { ...order, kind: 'buy' as const, partiallyFillable: true };
    expect(hashOrder(domain, buy)).toBe(cow.hashOrder(cowDomain, { ...cowOrder, kind: 'buy', partiallyFillable: true }));
  });

  it('packs and parses the 56-byte order UID', () => {
    const uid = orderUid(hashOrder(domain, order), owner, order.validTo);
    expect(uid).toBe(cow.computeOrderUid(cowDomain, cowOrder, owner));
    expect(parseOrderUid(uid)).toEqual({ digest: hashOrder(domain, order), owner, validTo: order.validTo });
  });

  it('encodes trade flags like the reference', () => {
    for (const kind of ['sell', 'buy'] as const)
      for (const partiallyFillable of [false, true])
        for (const scheme of ['eip712', 'ethsign', 'eip1271', 'presign'] as const) {
          const expected = cow.encodeTradeFlags({
            kind,
            partiallyFillable,
            sellTokenBalance: 'erc20',
            buyTokenBalance: 'erc20',
            signingScheme: cow.SigningScheme[scheme.toUpperCase()],
          });
          expect(tradeFlags({ ...order, kind, partiallyFillable }, scheme)).toBe(expected);
        }
  });

  it('recovers the owner of reference-made eip712 and ethsign signatures', async () => {
    const wallet = new Wallet(key);
    const digest = hashOrder(domain, order);
    for (const scheme of ['eip712', 'ethsign'] as const) {
      const sig = await cow.signOrder(cowDomain, cowOrder, wallet, cow.SigningScheme[scheme.toUpperCase()]);
      expect(await recoverEcdsaOwner(scheme, digest, sig.data)).toBe(owner);
    }
  });

  it('hashes order cancellations like the reference', () => {
    const uid = orderUid(hashOrder(domain, order), owner, order.validTo);
    expect(cancellationsDigest(domain, [uid])).toBe(cow.hashOrderCancellations(cowDomain, [uid]));
  });
});
