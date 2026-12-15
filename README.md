# IntentMesh

Non-custodial, intent-based DEX aggregator backend. Users sign GPv2 orders off-chain, IntentMesh runs the batch
auction and a solver settles on the unmodified CoW Protocol `GPv2Settlement` contract. This is **Phase 0** of the
technical design: one chain, one internal solver, and a full trade proven end to end.

## What works today

| Area | Status |
|---|---|
| Orders API | `POST /api/v1/orders`, `GET /api/v1/orders`, `GET /api/v1/orders/:uid`, `POST /api/v1/orders/:uid/cancel` |
| Signing | EIP-712, eth_sign, EIP-1271. Presign is rejected for now. Hashing and UIDs are tested against `@cowprotocol/contracts`. |
| Intake checks | Signature, expiry, balance and allowance to the vault relayer, all read at one pinned block. Idempotent on the order UID. |
| Auction worker | Owns the chain through a Postgres advisory lock. Snapshots eligible orders, re-checks them on-chain, solves, simulates, then submits `settle`. It never blindly resends. |
| Solver | Internal coincidence-of-wants matcher: one pair of crossing sell orders per batch, with no external liquidity. |
| Indexer | Replays `Trade`, `Settlement` and `OrderInvalidated` logs from a persisted checkpoint, `CONFIRMATIONS` blocks deep. It resumes after a restart without gaps, and fill state comes from on-chain `filledAmount`. |

Not built yet (the next phases): quotes, the solver API and competition, RFQ, Multicall batching, the WebSocket
fast path, reorg rollback, outbox and events, Vault balances, fee policy, and metrics and tracing.

## Run

Requires Node ≥ 22.12, PostgreSQL ≥ 14 and an RPC node for a chain where GPv2 is deployed.

```bash
npm ci
cp .env.example .env      # once, if .env does not exist
npm run start:dev         # watch mode, Swagger at http://localhost:3000/docs
```

With the sample connection settings and an empty solver key, `start:dev` starts temporary PostgreSQL
and Anvil (chain 31337), migrates the database and deploys GPv2. Stopping the watcher discards local data.
To keep PostgreSQL data between development sessions, set `DATABASE_URL` in `.env` to an existing
database, run `npm run build` and `npm run migrate` before `npm run start:dev`. With sample chain
settings, Anvil still resets on exit while database records persist.
For a persistent deployment, set `DATABASE_URL`, `RPC_URL`, `CHAIN_ID` and `SETTLEMENT_ADDRESS`
in `.env`. The API, worker and migration CLI load it automatically. Shell variables take precedence.
Only the worker requires `SOLVER_PRIVATE_KEY`.

```bash
npm run build
npm run migrate           # forward-only SQL migrations
npm run start:prod        # HTTP API (stateless, scale freely)
npm run start:worker      # auction and indexer (one active owner per chain, others stand by)
```

## Test

```bash
npm test                  # unit tests: differential tests against CoW's reference TS library
npm run test:e2e          # full flow: anvil plus embedded Postgres, real GPv2 bytecode
```

The e2e suite deploys the GPv2 contracts from `@cowprotocol/contracts` deployment artifacts to a local anvil chain,
then runs the API and worker against an embedded Postgres. It covers:

- Signing and posting orders.
- Every rejection code.
- An on-chain settlement.
- A worker crash and restart, followed by reconciliation.
- Signed cancellation.
- Single-owner locking.
- Pagination.

No Docker is needed.

## API conventions

With the API running, open [Swagger UI](http://localhost:3000/docs) or download the
[OpenAPI document](http://localhost:3000/docs-json). Replace 3000 with your configured `PORT`.

- Every uint256 is a **decimal string** in JSON. Never send a JSON number for an amount.
- Errors are returned as `{ code, message, correlationId }`. The codes are `VALIDATION_ERROR`, `INVALID_SIGNATURE`,
  `UNSUPPORTED_SIGNING_SCHEME`, `ORDER_EXPIRED`, `INSUFFICIENT_BALANCE`, `INSUFFICIENT_ALLOWANCE`, `ORDER_NOT_FOUND`,
  `ORDER_NOT_CANCELLABLE`, `RPC_UNAVAILABLE`, `RATE_LIMITED`, `NOT_FOUND` and `INTERNAL_ERROR`.
- Send `x-correlation-id` to trace a request. It is echoed back, and a new one is generated when it is absent.
- `POST /orders` returns `201` for a new order and `200` for a repeat of an order already accepted. Acceptance does
  not guarantee execution.
- A cancellation must be signed by the owner as EIP-712 `OrderCancellations{orderUids:[uid]}`. It only stops this
  orderbook from settling the order. To invalidate the signed order everywhere, call `GPv2Settlement.invalidateOrder`
  on-chain.
- `status` can be `open`, `partially_filled`, `fulfilled`, `cancelled` or `expired`. `expired` is derived from `validTo`.

## Layout

```text
src/
  bootstrap/    NestJS API and worker composition, Swagger, polling loop
  modules/
    orders/     signing and funding rules, create/cancel commands, read queries, HTTP
    auction/    pinned snapshot, eligibility checks and pure solver
    settlement/ simulation, submission, receipt reconciliation and journal
    indexer/    chain events, atomic projection and checkpoint
    health/     database and chain health endpoint
  common/       application errors, HTTP error mapping and API schemas
  chain/        shared viem client and ABI fragments
  persistence/  pool, transactions, chain lease, order row and migrations
  main.ts  worker.ts  migrate.ts
test/           e2e suite and local stack (anvil + embedded Postgres)
```

## Decisions and deviations from the design doc

- **One app and two entrypoints, not `apps/` and `libs/`.** The modules are already separate. Split them into
  deployables when a measured bottleneck appears (doc §3: deployment split is independent of module split).
- **Raw SQL over `pg`, with no ORM.** The schema is small and uint256 needs `numeric(78,0)` with range checks.
- **Polling `eth_getLogs` at confirmation depth.** It is simple and restart-safe. A reorg below that depth halts the
  indexer loudly instead of corrupting data.
- **Code comments marked `shortcut:`** record each known limit and when to lift it. Run `grep -rn "shortcut:" src`.

## Licensing note

`GPv2Settlement` and the related contracts are LGPL-3.0-or-later, and are used here only as test artifacts and through
an ABI. Get a legal review of the LGPL obligations before deploying a fork (doc §4).
