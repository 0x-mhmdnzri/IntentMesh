import { Inject, Injectable, Logger, type BeforeApplicationShutdown } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { setTimeout as sleep } from 'node:timers/promises';
import { AuctionService } from './auction/auction.service.js';
import { CONFIG, type Config } from './config.js';
import { IndexerService } from './indexer/indexer.service.js';
import { DB, type Db } from './persistence/database.js';

const LOCK_NAMESPACE = 7400002;

/**
 * Poll loop. A session-level Postgres advisory lock per chain makes one worker the auction owner; others wait,
 * so extra replicas cannot run duplicate auctions or double-submit. Losing the lock connection drops ownership.
 */
@Injectable()
export class WorkerRunner implements BeforeApplicationShutdown {
  private readonly logger = new Logger(WorkerRunner.name);
  private lock?: PoolClient;
  private stopped = false;
  private loop?: Promise<void>;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(DB) private readonly db: Db,
    private readonly indexer: IndexerService,
    private readonly auction: AuctionService,
  ) {}

  start() {
    this.loop ??= this.run();
    return this.loop;
  }

  private async run() {
    while (!this.stopped) {
      try {
        if (await this.ownsChain()) {
          while (!this.stopped && (await this.indexer.runOnce()) !== null);
          if (!this.stopped) await this.auction.runOnce();
        }
      } catch (e) {
        this.logger.error(e instanceof Error ? e.message : String(e));
      }
      await sleep(this.config.POLL_INTERVAL_MS);
    }
  }

  private async ownsChain(): Promise<boolean> {
    if (this.lock) return true;
    const client = await this.db.connect();
    const { rows } = await client.query<{ ok: boolean }>('select pg_try_advisory_lock($1, $2) as ok', [LOCK_NAMESPACE, this.config.CHAIN_ID]);
    if (!rows[0].ok) {
      client.release();
      return false;
    }
    client.on('error', () => {
      this.logger.error('lost the auction lock connection; standing down');
      this.lock = undefined;
    });
    this.logger.log(`acquired auction ownership for chain ${this.config.CHAIN_ID}`);
    this.lock = client;
    return true;
  }

  async beforeApplicationShutdown() {
    this.stopped = true;
    await this.loop;
    this.lock?.release(true); // destroying the session frees the advisory lock
  }
}
