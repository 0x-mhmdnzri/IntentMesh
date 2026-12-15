import { Inject, Injectable, Logger } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { CONFIG, type Config } from '../config.js';
import { DB, type Db } from './database.js';

const LOCK_NAMESPACE = 7400002;

@Injectable()
export class ChainLease {
  private readonly logger = new Logger(ChainLease.name);
  private lock?: PoolClient;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(DB) private readonly db: Db,
  ) {}

  async acquire(): Promise<boolean> {
    if (this.lock) return true;
    const client = await this.db.connect();
    try {
      const { rows } = await client.query<{ ok: boolean }>(
        'select pg_try_advisory_lock($1, $2) as ok',
        [LOCK_NAMESPACE, this.config.CHAIN_ID],
      );
      if (!rows[0].ok) {
        client.release();
        return false;
      }
    } catch (error) {
      client.release(true);
      throw error;
    }
    client.once('error', () => {
      if (this.lock !== client) return;
      this.logger.error('lost the auction lock connection; standing down');
      this.release();
    });
    this.logger.log(`acquired auction ownership for chain ${this.config.CHAIN_ID}`);
    this.lock = client;
    return true;
  }

  release() {
    const client = this.lock;
    this.lock = undefined;
    client?.release(true);
  }
}
