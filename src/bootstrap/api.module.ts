import { Module, StandardSchemaValidationPipe, type DynamicModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ApiExceptionFilter, correlationId } from '../common/errors.js';
import type { Config } from '../config.js';
import { HealthController } from '../modules/health/health.controller.js';
import { OrdersModule } from '../modules/orders/orders.module.js';
import { CoreModule } from './core.module.js';
import { configureSwagger } from './swagger.js';

/** HTTP API: stateless, safe to run as many replicas as needed. */
@Module({})
export class ApiModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: ApiModule,
      // shortcut: in-memory per-replica rate limit by IP; move to Redis storage and per-owner/integrator keys when scaled out.
      imports: [CoreModule.forRoot(config), OrdersModule, ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }])],
      controllers: [HealthController],
      providers: [
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_FILTER, useClass: ApiExceptionFilter },
        { provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() },
      ],
    };
  }
}

export function configureApi(app: NestExpressApplication) {
  app.disable('x-powered-by');
  app.useBodyParser('json', { limit: '32kb' });
  app.use(correlationId);
  configureSwagger(app);
  app.enableShutdownHooks();
}
