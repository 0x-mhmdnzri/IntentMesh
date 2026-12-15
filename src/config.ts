import './environment.js';
import { getAddress, isAddress, type Address, type Hex } from 'viem';
import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  RPC_URL: z.url(),
  CHAIN_ID: z.coerce.number().int().positive(),
  SETTLEMENT_ADDRESS: z.string().refine(isAddress, 'must be an address').transform((a) => getAddress(a) as Address),
  /** Worker only: the allow-listed solver account that submits settle(). */
  SOLVER_PRIVATE_KEY: z.preprocess(
    (key) => key === '' ? undefined : key,
    z.string().regex(/^0x[0-9a-fA-F]{64}$/).transform((k) => k as Hex).optional(),
  ),
  /** Blocks behind head before logs are indexed; indexed fills are treated as final. */
  CONFIRMATIONS: z.coerce.number().int().min(0).default(2),
  /** First block the indexer reads when it has no checkpoint (the settlement deployment block). */
  INDEXER_START_BLOCK: z.coerce.bigint().min(0n).default(0n),
  POLL_INTERVAL_MS: z.coerce.number().int().min(100).default(2000),
});

export type Config = z.infer<typeof schema>;
export const CONFIG = Symbol('CONFIG');

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) throw new Error(`Invalid configuration: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}
