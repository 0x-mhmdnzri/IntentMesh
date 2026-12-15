import { Module, type DynamicModule } from '@nestjs/common';
import { AuctionModule } from '../modules/auction/auction.module.js';
import type { Config } from '../config.js';
import { IndexerModule } from '../modules/indexer/indexer.module.js';
import { ChainLease } from '../persistence/chain-lease.js';
import { WorkerRunner } from './worker-runner.js';
import { CoreModule } from './core.module.js';

/** Auction + indexer: exactly one active owner per chain, enforced by WorkerRunner. */
@Module({})
export class WorkerModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: WorkerModule,
      imports: [CoreModule.forRoot(config), AuctionModule, IndexerModule],
      providers: [ChainLease, WorkerRunner],
    };
  }
}
