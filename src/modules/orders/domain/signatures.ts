import { bytesToHex, hexToBytes, type Address, type Hex } from 'viem';
import { ApplicationError } from '../../../common/application-error.js';
import { hashOrder, orderUid, recoverEcdsaOwner, type GPv2Domain, type OrderData, type SigningScheme } from './order.js';

export type CreateOrderInput = OrderData & { signingScheme: SigningScheme; signature: Hex; from?: Address };

export interface SignedOrder extends OrderData {
  uid: Hex;
  owner: Address;
  signingScheme: Exclude<SigningScheme, 'presign'>;
  signature: Hex;
}

/** Resolve the signed identity before deduplication. Contract signatures are verified at the pinned block. */
export async function identifyOrder(input: CreateOrderInput, domain: GPv2Domain, now: number) {
  const { signingScheme, from, signature: rawSignature, ...rest } = input;
  const order: OrderData = rest;

  if (order.validTo <= now) throw new ApplicationError('ORDER_EXPIRED', 'validTo is in the past');
  if (order.sellToken === order.buyToken) throw new ApplicationError('VALIDATION_ERROR', 'sellToken and buyToken must differ');
  if (signingScheme === 'presign')
    throw new ApplicationError('UNSUPPORTED_SIGNING_SCHEME', 'presign orders are not supported yet');

  const digest = hashOrder(domain, order);
  let signature = rawSignature;
  let owner: Address;
  if (signingScheme === 'eip1271') {
    if (!from) throw new ApplicationError('VALIDATION_ERROR', 'from is required for eip1271 orders');
    owner = from;
  } else {
    signature = normalizeEcdsa(signature);
    owner = await recoverEcdsaOwner(signingScheme, digest, signature).catch(() => {
      throw new ApplicationError('INVALID_SIGNATURE', 'signature does not recover');
    });
    if (from && from !== owner) throw new ApplicationError('INVALID_SIGNATURE', 'signature was not made by from');
  }
  const uid = orderUid(digest, owner, order.validTo).toLowerCase() as Hex;

  const signed: SignedOrder = { ...order, owner, signature, signingScheme, uid };
  return { signed, digest };
}

/** Wallets may return v as 0/1; GPv2Signing's ecrecover needs 27/28. */
export function normalizeEcdsa(signature: Hex): Hex {
  const bytes = hexToBytes(signature);
  if (bytes.length !== 65) throw new ApplicationError('INVALID_SIGNATURE', 'ECDSA signatures are 65 bytes');
  if (bytes[64] < 27) bytes[64] += 27;
  return bytesToHex(bytes);
}
