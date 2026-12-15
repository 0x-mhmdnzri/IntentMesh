import { Module, type DynamicModule } from '@nestjs/common';
import { ChainService } from '../chain/chain.service.js';
import { CONFIG, type Config } from '../config.js';
import { DB, DatabaseShutdown, databaseProvider } from '../persistence/database.js';

@Module({})
export class CoreModule {
  static forRoot(config: Config): DynamicModule {
    return {
      module: CoreModule,
      global: true,
      providers: [{ provide: CONFIG, useValue: config }, databaseProvider, DatabaseShutdown, ChainService],
      exports: [CONFIG, DB, ChainService],
    };
  }
}
