import {
  encodePacked,
  getAddress,
  hashMessage,
  hashTypedData,
  recoverAddress,
  sliceHex,
  hexToNumber,
  type Address,
  type Hex,
} from 'viem';

/** GPv2 order as signed by the user. Amounts are uint256, never JS numbers. */
export interface OrderData {
  sellToken: Address;
  buyToken: Address;
  /** Zero address means "the owner". */
  receiver: Address;
  sellAmount: bigint;
  buyAmount: bigint;
  validTo: number;
  appData: Hex;
  feeAmount: bigint;
  kind: OrderKind;
  partiallyFillable: boolean;
  sellTokenBalance: 'erc20';
  buyTokenBalance: 'erc20';
}

export const ORDER_STATUSES = ['open', 'partially_filled', 'fulfilled', 'cancelled', 'expired'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface Funds {
  balance: bigint;
  allowance: bigint;
}

/** Intake and the auction both reserve the full sell amount plus the signed fee. */
export function fundingIssue(order: OrderData, funds: Funds) {
  const required = order.sellAmount + order.feeAmount;
  if (funds.allowance < required) return { code: 'INSUFFICIENT_ALLOWANCE', required } as const;
  if (funds.balance < required) return { code: 'INSUFFICIENT_BALANCE', required } as const;
  return null;
}

export type OrderKind = 'sell' | 'buy';
export const SIGNING_SCHEMES = ['eip712', 'ethsign', 'eip1271', 'presign'] as const;
export type SigningScheme = (typeof SIGNING_SCHEMES)[number];
export type GPv2Domain = ReturnType<typeof gpv2Domain>;

export const ORDER_TYPES = {
  Order: [
    { name: 'sellToken', type: 'address' },
    { name: 'buyToken', type: 'address' },
    { name: 'receiver', type: 'address' },
    { name: 'sellAmount', type: 'uint256' },
    { name: 'buyAmount', type: 'uint256' },
    { name: 'validTo', type: 'uint32' },
    { name: 'appData', type: 'bytes32' },
    { name: 'feeAmount', type: 'uint256' },
    { name: 'kind', type: 'string' },
    { name: 'partiallyFillable', type: 'bool' },
    { name: 'sellTokenBalance', type: 'string' },
    { name: 'buyTokenBalance', type: 'string' },
  ],
} as const;

const CANCELLATION_TYPES = { OrderCancellations: [{ name: 'orderUids', type: 'bytes[]' }] } as const;

export function gpv2Domain(chainId: number, settlement: Address) {
  return { name: 'Gnosis Protocol', version: 'v2', chainId, verifyingContract: settlement } as const;
}

export function hashOrder(domain: GPv2Domain, order: OrderData): Hex {
  return hashTypedData({ domain, types: ORDER_TYPES, primaryType: 'Order', message: order });
}

export function cancellationsDigest(domain: GPv2Domain, orderUids: Hex[]): Hex {
  return hashTypedData({ domain, types: CANCELLATION_TYPES, primaryType: 'OrderCancellations', message: { orderUids } });
}

/** UID = orderDigest (32) ‖ owner (20) ‖ validTo (4), as in GPv2Order.packOrderUidParams. */
export function orderUid(digest: Hex, owner: Address, validTo: number): Hex {
  return encodePacked(['bytes32', 'address', 'uint32'], [digest, owner, validTo]);
}

export function parseOrderUid(uid: Hex) {
  return {
    digest: sliceHex(uid, 0, 32),
    owner: getAddress(sliceHex(uid, 32, 52)),
    validTo: hexToNumber(sliceHex(uid, 52, 56)),
  };
}

/** Trade flag bitfield read by GPv2Trade.extractOrder; only ERC-20 balances are supported. */
export function tradeFlags(order: Pick<OrderData, 'kind' | 'partiallyFillable'>, scheme: SigningScheme): number {
  return (order.kind === 'buy' ? 1 : 0) | (order.partiallyFillable ? 2 : 0) | (SIGNING_SCHEMES.indexOf(scheme) << 5);
}

/** Owner of an ECDSA order signature; ethsign signs the raw 32-byte digest with the personal-message prefix. */
export function recoverEcdsaOwner(scheme: 'eip712' | 'ethsign', digest: Hex, signature: Hex): Promise<Address> {
  const hash = scheme === 'eip712' ? digest : hashMessage({ raw: digest });
  return recoverAddress({ hash, signature });
}
