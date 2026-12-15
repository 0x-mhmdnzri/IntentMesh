import type { INestApplication, INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { hashDomain, zeroAddress, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AuctionService } from '../src/modules/auction/application/auction.service.js';
import { settlementAbi } from '../src/chain/abi.js';
import { loadConfig, type Config } from '../src/config.js';
import { IndexerService } from '../src/modules/indexer/application/indexer.service.js';
import { ApiModule, configureApi } from '../src/bootstrap/api.module.js';
import { WorkerModule } from '../src/bootstrap/worker.module.js';
import { ChainLease } from '../src/persistence/chain-lease.js';
import { cancellationsDigest, gpv2Domain, hashOrder, ORDER_TYPES, orderUid, type OrderData } from '../src/modules/orders/domain/order.js';
import { fund, KEYS, startStack, testToken, type Stack } from './support/stack.js';

let stack: Stack;
let config: Config;
let api: INestApplication;
const http = () => request(api.getHttpServer());
const alice = privateKeyToAccount(KEYS.alice);
const bob = privateKeyToAccount(KEYS.bob);
const carol = privateKeyToAccount(KEYS.carol);

beforeAll(async () => {
  stack = await startStack();
  config = loadConfig({
    DATABASE_URL: stack.databaseUrl,
    RPC_URL: stack.rpcUrl,
    CHAIN_ID: String(stack.chainId),
    SETTLEMENT_ADDRESS: stack.settlement,
    SOLVER_PRIVATE_KEY: KEYS.solver,
    CONFIRMATIONS: '0',
  });
  const app = await NestFactory.create<NestExpressApplication>(ApiModule.forRoot(config), { bodyParser: false, logger: ['error', 'warn'] });
  configureApi(app);
  api = await app.init();
});

afterAll(async () => {
  await api?.close();
  await stack?.stop();
});

async function startWorker(): Promise<INestApplicationContext> {
  return NestFactory.createApplicationContext(WorkerModule.forRoot(config), { logger: ['error', 'warn'] });
}

async function signedOrder(key: Hex, o: Partial<OrderData>, scheme: 'eip712' | 'ethsign' = 'eip712') {
  const order: OrderData = {
    sellToken: stack.tokens.X, buyToken: stack.tokens.Y, receiver: zeroAddress,
    sellAmount: 100n, buyAmount: 40n, validTo: Math.floor(Date.now() / 1000) + 3600, appData: `0x${'00'.repeat(32)}`,
    feeAmount: 0n, kind: 'sell', partiallyFillable: false, sellTokenBalance: 'erc20', buyTokenBalance: 'erc20', ...o,
  };
  const account = privateKeyToAccount(key);
  const domain = gpv2Domain(stack.chainId, stack.settlement);
  const signature =
    scheme === 'eip712'
      ? await account.signTypedData({ domain, types: ORDER_TYPES, primaryType: 'Order', message: order })
      : await account.signMessage({ message: { raw: hashOrder(domain, order) } });
  const body = {
    ...order,
    sellAmount: order.sellAmount.toString(), buyAmount: order.buyAmount.toString(), feeAmount: order.feeAmount.toString(),
    signingScheme: scheme, signature,
  };
  return { order, body, uid: orderUid(hashOrder(domain, order), account.address, order.validTo).toLowerCase() as Hex };
}

const balance = (token: Hex, owner: Hex) =>
  stack.publicClient.readContract({ address: token, abi: testToken.abi, functionName: 'balanceOf', args: [owner] });

it('serves Swagger UI and the public order and health contracts', async () => {
  await http().get('/docs').expect(200).expect(/swagger-ui/);
  await http().get('/docs/swagger-ui-bundle.js').expect(200);
  const { body } = await http().get('/docs-json').expect(200);
  const orders = body.paths['/api/v1/orders'];
  const input = orders.post.requestBody.content['application/json'].schema;
  expect(input.properties.sellAmount.type).toBe('string');
  expect(input.properties.feeAmount.default).toBe('0');
  expect(input.required).not.toContain('feeAmount');
  expect(orders.post.responses).toMatchObject({ 200: {}, 201: {}, 429: {}, 500: {} });
  expect(orders.get.parameters.map((p: { name: string }) => p.name).sort()).toEqual(['cursor', 'limit', 'owner', 'status']);
  expect(body.paths['/api/v1/orders/{uid}'].get.parameters[0]).toMatchObject({ name: 'uid', in: 'path', required: true });
  expect(body.paths['/api/v1/orders/{uid}/cancel'].post.responses[409]).toBeDefined();
  expect(body.paths['/health'].get.responses[503]).toBeDefined();
});

describe('phase 0: signed order to on-chain settlement', () => {
  it('uses the same EIP-712 domain as the deployed GPv2Settlement', async () => {
    const onchain = await stack.publicClient.readContract({ address: stack.settlement, abi: settlementAbi, functionName: 'domainSeparator' });
    expect(onchain).toBe(hashDomain({ domain: { ...gpv2Domain(stack.chainId, stack.settlement), chainId: BigInt(stack.chainId) }, types: { EIP712Domain: [
      { name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' },
    ] } }));
  });

  it('reports health', async () => {
    const res = await http().get('/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', chainId: stack.chainId });
  });

  it('rejects malformed, forged, expired and unfunded orders with stable error codes', async () => {
    await fund(stack, KEYS.alice, stack.tokens.X, 100n, 10n ** 30n);

    const bad = await http().post('/api/v1/orders').send({ sellAmount: 1.5 }).expect(400);
    expect(bad.body.code).toBe('VALIDATION_ERROR');
    expect(bad.headers['x-correlation-id']).toBe(bad.body.correlationId);

    const forged = await signedOrder(KEYS.bob, {});
    const r1 = await http().post('/api/v1/orders').send({ ...forged.body, from: alice.address }).expect(400);
    expect(r1.body.code).toBe('INVALID_SIGNATURE');

    const expired = await signedOrder(KEYS.alice, { validTo: 1000 });
    expect((await http().post('/api/v1/orders').send(expired.body).expect(400)).body.code).toBe('ORDER_EXPIRED');

    const unapproved = await signedOrder(KEYS.carol, {});
    await fund(stack, KEYS.carol, stack.tokens.X, 100n, false);
    expect((await http().post('/api/v1/orders').send(unapproved.body).expect(400)).body.code).toBe('INSUFFICIENT_ALLOWANCE');

    const tooBig = await signedOrder(KEYS.alice, { sellAmount: 101n });
    expect((await http().post('/api/v1/orders').send(tooBig.body).expect(400)).body.code).toBe('INSUFFICIENT_BALANCE');
  });

  it('settles a coincidence of wants on-chain and reconciles it after a worker restart', async () => {
    await fund(stack, KEYS.alice, stack.tokens.X, 100n);
    await fund(stack, KEYS.bob, stack.tokens.Y, 50n);
    const a = await signedOrder(KEYS.alice, { sellAmount: 100n, buyAmount: 40n });
    const b = await signedOrder(KEYS.bob, { sellToken: stack.tokens.Y, buyToken: stack.tokens.X, sellAmount: 50n, buyAmount: 90n }, 'ethsign');

    expect((await http().post('/api/v1/orders').send(a.body).expect(201)).body.uid).toBe(a.uid);
    expect((await http().post('/api/v1/orders').send(a.body).expect(200)).body.uid).toBe(a.uid); // idempotent
    expect((await http().post('/api/v1/orders').send(b.body).expect(201)).body.uid).toBe(b.uid);
    expect((await http().get(`/api/v1/orders/${a.uid}`).expect(200)).body).toMatchObject({ status: 'open', owner: alice.address, sellAmount: '100' });

    // Worker #1 runs the auction and submits, then "crashes" before indexing anything.
    let worker = await startWorker();
    const txHash = await worker.get(AuctionService).runOnce();
    expect(txHash).toMatch(/^0x[0-9a-f]{64}$/);
    expect((await stack.publicClient.waitForTransactionReceipt({ hash: txHash! })).status).toBe('success');
    expect(await worker.get(AuctionService).runOnce()).toBeNull(); // in-flight orders are not re-auctioned
    await worker.close();

    expect(await balance(stack.tokens.Y, alice.address)).toBe(50n);
    expect(await balance(stack.tokens.X, bob.address)).toBe(100n);
    expect((await http().get(`/api/v1/orders/${a.uid}`).expect(200)).body.status).toBe('open'); // not indexed yet

    // Worker #2 resumes from the persisted checkpoint and reconciles the fills.
    worker = await startWorker();
    const indexer = worker.get(IndexerService);
    expect(await indexer.runOnce()).not.toBeNull();
    expect(await indexer.runOnce()).toBeNull(); // caught up; replaying is a no-op
    await worker.close();

    const settledA = (await http().get(`/api/v1/orders/${a.uid}`).expect(200)).body;
    expect(settledA).toMatchObject({ status: 'fulfilled', executedSellAmount: '100', executedBuyAmount: '50' });
    const settledB = (await http().get(`/api/v1/orders/${b.uid}`).expect(200)).body;
    expect(settledB).toMatchObject({ status: 'fulfilled', executedSellAmount: '50', executedBuyAmount: '100' });

    const list = (await http().get('/api/v1/orders').query({ owner: alice.address, status: 'fulfilled' }).expect(200)).body;
    expect(list.orders.map((o: { uid: string }) => o.uid)).toEqual([a.uid]);
  });

  it('paginates without skipping orders created within the same millisecond', async () => {
    const pool = new pg.Pool({ connectionString: stack.databaseUrl, max: 1 });
    const owner = '0x' + 'ee'.repeat(20);
    for (let i = 0; i < 5; i++)
      await pool.query(
        `insert into orders (chain_id, uid, owner, receiver, sell_token, buy_token, sell_amount, buy_amount, fee_amount, valid_to,
           app_data, kind, partially_fillable, sell_token_balance, buy_token_balance, signing_scheme, signature, created_at)
         values ($1, $2, $3, $3, $3, $3, 1, 1, 0, 1, $4, 'sell', false, 'erc20', 'erc20', 'eip712', '0x00',
           timestamptz '2026-01-01 00:00:00.123000+00' + make_interval(secs => $5::double precision / 1000000))`,
        [stack.chainId, '0x' + String(i).padStart(112, '0'), owner, '0x' + '00'.repeat(32), 100 * i],
      );
    await pool.end();
    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = (await http().get('/api/v1/orders').query({ owner, limit: 2, ...(cursor ? { cursor } : {}) }).expect(200)).body;
      seen.push(...page.orders.map((o: { uid: string }) => o.uid));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });

  it('lets exactly one worker own the auction for a chain, and hands over on shutdown', async () => {
    const owns = (w: INestApplicationContext) => w.get(ChainLease).acquire();
    const first = await startWorker();
    const second = await startWorker();
    expect(await owns(first)).toBe(true);
    expect(await owns(second)).toBe(false);
    await first.close();
    expect(await owns(second)).toBe(true);
    await second.close();
  });

  it('cancels only with the owner signature and keeps cancelled orders out of auctions', async () => {
    await fund(stack, KEYS.carol, stack.tokens.X, 100n);
    const c = await signedOrder(KEYS.carol, { sellAmount: 100n, buyAmount: 1n });
    await http().post('/api/v1/orders').send(c.body).expect(201);
    const digest = cancellationsDigest(gpv2Domain(stack.chainId, stack.settlement), [c.uid]);

    const notOwner = await alice.sign({ hash: digest });
    expect((await http().post(`/api/v1/orders/${c.uid}/cancel`).send({ signingScheme: 'eip712', signature: notOwner }).expect(400)).body.code).toBe('INVALID_SIGNATURE');

    const sig = await carol.sign({ hash: digest });
    expect((await http().post(`/api/v1/orders/${c.uid}/cancel`).send({ signingScheme: 'eip712', signature: sig }).expect(200)).body.status).toBe('cancelled');

    // A crossing counter-order exists, but the cancelled order must not be settled.
    await fund(stack, KEYS.bob, stack.tokens.Y, 10n);
    const counter = await signedOrder(KEYS.bob, { sellToken: stack.tokens.Y, buyToken: stack.tokens.X, sellAmount: 10n, buyAmount: 1n });
    await http().post('/api/v1/orders').send(counter.body).expect(201);
    const worker = await startWorker();
    expect(await worker.get(AuctionService).runOnce()).toBeNull();
    await worker.close();
  });
});
