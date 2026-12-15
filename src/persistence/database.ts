import { Inject, type OnApplicationShutdown, type Provider } from '@nestjs/common';
import pg from 'pg';
import { CONFIG, type Config } from '../config.js';

export const DB = Symbol('DB');
export type Db = pg.Pool;

// numeric(78,0) and bigint arrive as strings; callers convert to bigint, never to Number.
export const databaseProvider: Provider = {
  provide: DB,
  inject: [CONFIG],
  useFactory: (config: Config) => new pg.Pool({ connectionString: config.DATABASE_URL, max: 10, statement_timeout: 10_000 }),
};

export class DatabaseShutdown implements OnApplicationShutdown {
  constructor(@Inject(DB) private readonly pool: Db) {}
  onApplicationShutdown() {
    return this.pool.end();
  }
}

export async function inTransaction<T>(pool: Db, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (e) {
    await client.query('rollback').catch(() => undefined); // keep the original error if the connection is gone
    throw e;
  } finally {
    client.release();
  }
}
