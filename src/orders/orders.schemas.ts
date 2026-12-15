import { getAddress, isAddress, zeroAddress, type Address, type Hex } from 'viem';
import { z } from 'zod';
import { SIGNING_SCHEMES } from './order.js';

const MAX_UINT256 = 2n ** 256n - 1n;

const address = z
  .string()
  .refine((a) => isAddress(a, { strict: false }), 'must be a 20-byte hex address')
  .meta({ pattern: '^0x[0-9a-fA-F]{40}$', example: '0x1111111111111111111111111111111111111111' })
  .transform((a) => getAddress(a) as Address);

/** uint256 travels as a decimal string: JSON numbers lose precision above 2^53. */
const uint256 = z
  .string()
  .regex(/^(0|[1-9]\d{0,77})$/, 'must be a decimal integer string')
  .transform(BigInt)
  .refine((v) => v <= MAX_UINT256, 'exceeds uint256');

const hex = (pattern: RegExp, message: string) =>
  z.string().regex(pattern, message).transform((h) => h.toLowerCase() as Hex);

export const orderUidSchema = hex(/^0x[0-9a-fA-F]{112}$/, 'must be a 56-byte hex order uid');

export const createOrderSchema = z.strictObject({
  sellToken: address,
  buyToken: address,
  receiver: address.default(zeroAddress),
  sellAmount: uint256.refine((v) => v > 0n, 'must be positive'),
  buyAmount: uint256.refine((v) => v > 0n, 'must be positive'),
  validTo: z.number().int().min(0).max(2 ** 32 - 1).describe('Expiration time in Unix seconds'),
  appData: hex(/^0x[0-9a-fA-F]{64}$/, 'must be a 32-byte hex value'),
  feeAmount: uint256.prefault('0'),
  kind: z.enum(['sell', 'buy']),
  partiallyFillable: z.boolean(),
  // shortcut: Balancer Vault balances ('external'/'internal') are not supported until a Vault is chosen per chain.
  sellTokenBalance: z.literal('erc20').default('erc20'),
  buyTokenBalance: z.literal('erc20').default('erc20'),
  signingScheme: z.enum(SIGNING_SCHEMES).describe('Use eip712, ethsign or eip1271. Presign is unsupported.'),
  signature: hex(/^0x([0-9a-fA-F]{2}){1,2048}$/, 'must be hex, at most 2048 bytes'),
  /** Required for eip1271 (the contract wallet); optional cross-check for ECDSA schemes. */
  from: address.optional().describe('Required for eip1271. Optional signer check for ECDSA.'),
});
export type CreateOrderInput = z.output<typeof createOrderSchema>;

export const cancelOrderSchema = z.strictObject({
  signingScheme: z.enum(['eip712', 'ethsign']),
  signature: hex(/^0x[0-9a-fA-F]{130}$/, 'must be a 65-byte ECDSA signature'),
});
export type CancelOrderInput = z.output<typeof cancelOrderSchema>;

export const ORDER_STATUSES = ['open', 'partially_filled', 'fulfilled', 'cancelled', 'expired'] as const;

export const listOrdersSchema = z.strictObject({
  owner: address.optional(),
  status: z.enum(ORDER_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(200).optional(),
});
export type ListOrdersInput = z.output<typeof listOrdersSchema>;
