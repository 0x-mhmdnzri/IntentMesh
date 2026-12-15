import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  parseAbi,
  type Abi,
  type Address,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { runMigrations } from '../../src/persistence/migrations.js';

const require = createRequire(import.meta.url);

// Anvil's public, well-known development keys. Never fund these on a real network.
export const KEYS = {
  deployer: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
  solver: '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  alice: '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a',
  bob: '0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6',
  carol: '0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a',
} as const satisfies Record<string, Hex>;

export const testToken = {
  abi: parseAbi([
    'function mint(address to, uint256 amount)',
    'function approve(address spender, uint256 amount) returns (bool)',
    'function balanceOf(address) view returns (uint256)',
  ]),
  source: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
contract TestToken {
  mapping(address => uint256) public balanceOf;
  mapping(address => mapping(address => uint256)) public allowance;
  function mint(address to, uint256 amount) external { balanceOf[to] += amount; }
  function approve(address spender, uint256 amount) external returns (bool) { allowance[msg.sender][spender] = amount; return true; }
  function transfer(address to, uint256 amount) external returns (bool) { balanceOf[msg.sender] -= amount; balanceOf[to] += amount; return true; }
  function transferFrom(address from, address to, uint256 amount) external returns (bool) {
    allowance[from][msg.sender] -= amount; balanceOf[from] -= amount; balanceOf[to] += amount; return true;
  }
}`,
};

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer().listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as { port: number };
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

function anvilBinary(): string {
  const os = { win32: 'win32', linux: 'linux', darwin: 'darwin' }[process.platform as string];
  const arch = { x64: 'amd64', arm64: 'arm64' }[process.arch as string];
  return require.resolve(`@foundry-rs/anvil-${os}-${arch}/bin/anvil${process.platform === 'win32' ? '.exe' : ''}`);
}

function compileTestToken(): Hex {
  const solc = require('solc');
  const out = JSON.parse(
    solc.compile(
      JSON.stringify({
        language: 'Solidity',
        sources: { 'TestToken.sol': { content: testToken.source } },
        settings: { outputSelection: { '*': { '*': ['evm.bytecode.object'] } } },
      }),
    ),
  );
  const errors = (out.errors ?? []).filter((e: { severity: string }) => e.severity === 'error');
  if (errors.length) throw new Error(JSON.stringify(errors));
  return `0x${out.contracts['TestToken.sol'].TestToken.evm.bytecode.object}`;
}

function cowArtifact(name: string): { abi: Abi; bytecode: Hex } {
  return require(`@cowprotocol/contracts/deployments/mainnet/${name}.json`);
}

export interface Stack {
  rpcUrl: string;
  databaseUrl: string;
  chainId: number;
  settlement: Address;
  vaultRelayer: Address;
  tokens: { X: Address; Y: Address };
  publicClient: ReturnType<typeof createPublicClient>;
  wallet: (key: Hex) => ReturnType<typeof createWalletClient>;
  stop: () => Promise<void>;
}

/** Local anvil + embedded Postgres with the unmodified GPv2 contracts from @cowprotocol/contracts deployed. */
export async function startStack(): Promise<Stack> {
  const dbDir = mkdtempSync(join(tmpdir(), 'intentmesh-pg-'));
  const dbPort = await freePort();
  const postgres = new EmbeddedPostgres({ databaseDir: dbDir, port: dbPort, user: 'postgres', password: 'postgres', persistent: false, onLog: () => {} });
  await postgres.initialise();
  await postgres.start();
  await postgres.createDatabase('intentmesh');
  const databaseUrl = `postgres://postgres:postgres@127.0.0.1:${dbPort}/intentmesh`;
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  await runMigrations(pool);
  await pool.end();

  const chain = await startLocalChain();
  return {
    ...chain,
    databaseUrl,
    async stop() {
      await chain.stop();
      await postgres.stop();
      rmSync(dbDir, { recursive: true, force: true });
    },
  };
}

export async function startLocalChain(): Promise<Omit<Stack, 'databaseUrl'>> {
  const chainId = 31337;
  const anvilPort = await freePort();
  const rpcUrl = `http://127.0.0.1:${anvilPort}`;
  const anvil: ChildProcess = spawn(anvilBinary(), ['--port', String(anvilPort), '--chain-id', String(chainId), '--silent'], { stdio: 'ignore' });

  try {
    const deployment = await deployContracts(chainId, rpcUrl);
    return { ...deployment, async stop() { anvil.kill(); } };
  } catch (error) {
    anvil.kill();
    throw error;
  }
}

async function deployContracts(chainId: number, rpcUrl: string) {
  const chain = defineChain({ id: chainId, name: 'anvil', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } });
  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
  for (let i = 0; ; i++) {
    try {
      await publicClient.getChainId();
      break;
    } catch (e) {
      if (i > 100) throw e;
      await sleep(100);
    }
  }
  const wallet = (key: Hex) => createWalletClient({ account: privateKeyToAccount(key), chain, transport: http(rpcUrl) });
  const deployer = wallet(KEYS.deployer);
  const deploy = async (abi: Abi, bytecode: Hex, args: unknown[] = []) => {
    const hash = await deployer.deployContract({ abi, bytecode, args, account: deployer.account!, chain });
    return (await publicClient.waitForTransactionReceipt({ hash })).contractAddress!;
  };
  const send = async (address: Address, abi: Abi, functionName: string, args: unknown[], from = deployer) => {
    const hash = await from.writeContract({ address, abi, functionName, args, account: from.account!, chain });
    await publicClient.waitForTransactionReceipt({ hash });
  };

  const auth = cowArtifact('GPv2AllowListAuthentication_Implementation');
  const authenticator = await deploy(auth.abi, auth.bytecode);
  await send(authenticator, auth.abi, 'initializeManager', [deployer.account!.address]);
  await send(authenticator, auth.abi, 'addSolver', [privateKeyToAccount(KEYS.solver).address]);

  const settlementArtifact = cowArtifact('GPv2Settlement');
  // ERC-20 balances never touch the Balancer Vault, so a placeholder vault address is enough for these tests.
  const settlement = await deploy(settlementArtifact.abi, settlementArtifact.bytecode, [authenticator, deployer.account!.address]);
  const vaultRelayer = (await publicClient.readContract({ address: settlement, abi: settlementArtifact.abi, functionName: 'vaultRelayer' })) as Address;

  const tokenBytecode = compileTestToken();
  const tokens = { X: await deploy(testToken.abi, tokenBytecode), Y: await deploy(testToken.abi, tokenBytecode) };

  return { rpcUrl, chainId, settlement, vaultRelayer, tokens, publicClient, wallet };
}

/** Mint `amount` of `token` to the key's account and approve the vault relayer for `approve` (default: amount). */
export async function fund(stack: Stack, key: Hex, token: Address, amount: bigint, approve: bigint | false = amount) {
  const deployer = stack.wallet(KEYS.deployer);
  const user = stack.wallet(key);
  const wait = (hash: Hex) => stack.publicClient.waitForTransactionReceipt({ hash });
  await wait(await deployer.writeContract({ address: token, abi: testToken.abi, functionName: 'mint', args: [user.account!.address, amount], account: deployer.account!, chain: deployer.chain }));
  if (approve !== false)
    await wait(await user.writeContract({ address: token, abi: testToken.abi, functionName: 'approve', args: [stack.vaultRelayer, approve], account: user.account!, chain: user.chain }));
}
