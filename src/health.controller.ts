import { Controller, Get, Inject } from '@nestjs/common';
import { ChainService } from './chain/chain.service.js';
import { ApiError } from './common/errors.js';
import { DB, type Db } from './persistence/database.js';

@Controller('health')
export class HealthController {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly chain: ChainService,
  ) {}

  @Get()
  async check() {
    try {
      const [, block] = await Promise.all([this.db.query('select 1'), this.chain.client.getBlockNumber()]);
      return { status: 'ok', chainId: this.chain.domain.chainId, block: block.toString() };
    } catch {
      throw new ApiError('RPC_UNAVAILABLE', 503, 'database or chain node unavailable');
    }
  }
}
