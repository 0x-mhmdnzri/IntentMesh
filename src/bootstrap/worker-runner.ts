import { Inject, Injectable, Logger, type BeforeApplicationShutdown } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { AuctionService } from '../modules/auction/application/auction.service.js';
import { CONFIG, type Config } from '../config.js';
import { IndexerService } from '../modules/indexer/application/indexer.service.js';
import { ChainLease } from '../persistence/chain-lease.js';

/**
 * Poll loop. A session-level Postgres advisory lock per chain makes one worker the auction owner; others wait,
 * so extra replicas cannot run duplicate auctions or double-submit. Losing the lock connection drops ownership.
 */
@Injectable()
export class WorkerRunner implements BeforeApplicationShutdown {
  private readonly logger = new Logger(WorkerRunner.name);
  private stopped = false;
  private loop?: Promise<void>;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly lease: ChainLease,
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
        if (await this.lease.acquire()) {
          while (!this.stopped && (await this.indexer.runOnce()) !== null);
          if (!this.stopped) await this.auction.runOnce();
        }
      } catch (e) {
        this.logger.error(e instanceof Error ? e.message : String(e));
      }
      await sleep(this.config.POLL_INTERVAL_MS);
    }
  }

  async beforeApplicationShutdown() {
    this.stopped = true;
    await this.loop;
    this.lease.release();
  }
}
