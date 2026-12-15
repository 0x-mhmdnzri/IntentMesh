import { Module } from '@nestjs/common';
import { IndexerService } from './application/indexer.service.js';
import { OrderProjection, SettlementEvents } from './application/ports.js';
import { PostgresProjection } from './infrastructure/postgres-projection.js';
import { ViemEvents } from './infrastructure/viem-events.js';

@Module({
  providers: [
    IndexerService,
    { provide: OrderProjection, useClass: PostgresProjection },
    { provide: SettlementEvents, useClass: ViemEvents },
  ],
  exports: [IndexerService],
})
export class IndexerModule {}
