import type { Pool } from 'pg';

/** Forward-only: never edit an applied migration, append a new one. */
export const migrations: { version: number; sql: string }[] = [
  {
    version: 1,
    sql: `
create domain uint256 as numeric(78, 0)
  check (value >= 0 and value < 115792089237316195423570985008687907853269984665640564039457584007913129639936);
create domain evm_address as text check (value ~ '^0x[0-9a-f]{40}$');
create domain evm_hex as text check (value ~ '^0x([0-9a-f]{2})*$');

create table orders (
  chain_id            bigint       not null,
  uid                 evm_hex      not null check (length(uid) = 114),
  owner               evm_address  not null,
  receiver            evm_address  not null,
  sell_token          evm_address  not null,
  buy_token           evm_address  not null,
  sell_amount         uint256      not null,
  buy_amount          uint256      not null,
  fee_amount          uint256      not null,
  valid_to            bigint       not null,
  app_data            evm_hex      not null,
  kind                text         not null check (kind in ('sell', 'buy')),
  partially_fillable  boolean      not null,
  sell_token_balance  text         not null check (sell_token_balance = 'erc20'),
  buy_token_balance   text         not null check (buy_token_balance = 'erc20'),
  signing_scheme      text         not null check (signing_scheme in ('eip712', 'ethsign', 'eip1271')),
  signature           evm_hex      not null,
  -- Business status; 'expired' is derived from valid_to in orders_view, finality from order_executions.
  status              text         not null default 'open'
                        check (status in ('open', 'partially_filled', 'fulfilled', 'cancelled')),
  invalidated_onchain boolean      not null default false,
  executed_sell_amount uint256     not null default 0,
  executed_buy_amount  uint256     not null default 0,
  executed_fee_amount  uint256     not null default 0,
  created_at          timestamptz  not null default now(),
  updated_at          timestamptz  not null default now(),
  version             integer      not null default 0,
  primary key (chain_id, uid)
);
create index orders_auction_idx on orders (chain_id, status, valid_to);
create index orders_owner_idx on orders (chain_id, owner, created_at desc, uid desc);

create view orders_view as
  select o.*,
    case when o.status in ('open', 'partially_filled') and o.valid_to < extract(epoch from now())
         then 'expired' else o.status end as effective_status
  from orders o;

create table auctions (
  id           bigserial primary key,
  chain_id     bigint      not null,
  block_number bigint      not null,
  block_hash   evm_hex     not null,
  order_uids   text[]      not null,
  created_at   timestamptz not null default now()
);

create table settlements (
  id          bigserial primary key,
  chain_id    bigint      not null,
  auction_id  bigint      not null references auctions (id),
  solver      evm_address not null,
  tx_hash     evm_hex     unique,
  status      text        not null check (status in ('submitted', 'confirmed', 'failed')),
  error       text,
  order_uids  text[]      not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index settlements_pending_idx on settlements (chain_id, status) where status = 'submitted';

create table order_executions (
  chain_id     bigint      not null,
  tx_hash      evm_hex     not null,
  log_index    integer     not null,
  block_number bigint      not null,
  block_hash   evm_hex     not null,
  order_uid    evm_hex     not null,
  sell_amount  uint256     not null,
  buy_amount   uint256     not null,
  fee_amount   uint256     not null,
  primary key (chain_id, tx_hash, log_index)
);
create index order_executions_uid_idx on order_executions (chain_id, order_uid);

create table chain_checkpoints (
  chain_id     bigint  not null,
  consumer     text    not null,
  block_number bigint  not null,
  block_hash   evm_hex not null,
  primary key (chain_id, consumer)
);`,
  },
];

export async function runMigrations(pool: Pool): Promise<number[]> {
  const client = await pool.connect();
  try {
    await client.query('select pg_advisory_lock(7400001)'); // one migrator at a time
    await client.query('create table if not exists schema_migrations (version int primary key, applied_at timestamptz not null default now())');
    const done = new Set((await client.query<{ version: number }>('select version from schema_migrations')).rows.map((r) => r.version));
    const applied: number[] = [];
    for (const m of migrations.filter((m) => !done.has(m.version))) {
      await client.query('begin');
      try {
        await client.query(m.sql);
        await client.query('insert into schema_migrations (version) values ($1)', [m.version]);
        await client.query('commit');
        applied.push(m.version);
      } catch (e) {
        await client.query('rollback');
        throw e;
      }
    }
    return applied;
  } finally {
    await client.query('select pg_advisory_unlock(7400001)').catch(() => undefined);
    client.release();
  }
}
