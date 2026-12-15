import { Module, StandardSchemaValidationPipe, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuctionService } from './auction/auction.service.js';
import { ChainService } from './chain/chain.service.js';
import { ApiExceptionFilter, correlationId } from './common/errors.js';
import { CONFIG, type Config } from './config.js';
import { HealthController } from './health.controller.js';
import { IndexerService } from './indexer/indexer.service.js';
import { OrdersController } from './orders/orders.controller.js';
import { OrdersService } from './orders/orders.service.js';
import { DB, DatabaseShutdown, databaseProvider } from './persistence/database.js';
import { WorkerRunner } from './worker-runner.js';

@Module({})
class CoreModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: CoreModule,
      global: true,
      providers: [{ provide: CONFIG, useValue: config }, databaseProvider, DatabaseShutdown, ChainService],
      exports: [CONFIG, DB, ChainService],
    };
  }
}

/** HTTP API: stateless, safe to run as many replicas as needed. */
@Module({})
export class ApiModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: ApiModule,
      // shortcut: in-memory per-replica rate limit by IP; move to Redis storage and per-owner/integrator keys when scaled out.
      imports: [CoreModule.forRoot(config), ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }])],
      controllers: [OrdersController, HealthController],
      providers: [
        OrdersService,
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
        { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
      ],
    };
  }
}

/** Auction + indexer: exactly one active owner per chain, enforced by WorkerRunner. */
@Module({})
export class WorkerModule {
  static forRoot(config: Config): DynamicModule {
    return { module: WorkerModule, imports: [CoreModule.forRoot(config)], providers: [AuctionService, IndexerService, WorkerRunner] };
  }
}

export function configureApi(app: NestExpressApplication) {
  app.disable('x-powered-by');
  app.useBodyParser('json', { limit: '32kb' });
  app.use(correlationId);
  app.enableShutdownHooks();
}
