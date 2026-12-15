import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parseEnv } from 'node:util';

const example = parseEnv(readFileSync('.env.example', 'utf8'));
const env = { ...process.env };
const sampleChain = ['RPC_URL', 'CHAIN_ID', 'SETTLEMENT_ADDRESS'].every((key) => env[key] === example[key]);
let stack;

if (sampleChain && env.DATABASE_URL && !env.SOLVER_PRIVATE_KEY) {
  const { runnerImport } = await import('vite');
  const { module } = await runnerImport('./test/support/stack.ts');
  if (env.DATABASE_URL === example.DATABASE_URL) {
    console.log('Using temporary local Postgres and Anvil. Data is discarded on exit.');
    stack = await module.startStack();
    env.DATABASE_URL = stack.databaseUrl;
  } else {
    console.log('Using configured PostgreSQL and temporary Anvil. Chain state resets on exit.');
    stack = await module.startLocalChain();
  }
  env.RPC_URL = stack.rpcUrl;
  env.CHAIN_ID = String(stack.chainId);
  env.SETTLEMENT_ADDRESS = stack.settlement;
}

try {
  const nest = createRequire(import.meta.url).resolve('@nestjs/cli/bin/nest.js');
  const watcher = spawn(process.execPath, [nest, 'start', '--watch'], { env, stdio: 'inherit' });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => watcher.kill(signal));
  }
  const [code] = await once(watcher, 'exit');
  process.exitCode = code ?? 0;
} finally {
  await stack?.stop();
}
