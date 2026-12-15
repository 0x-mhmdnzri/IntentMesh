import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ChainService } from '../../chain/chain.service.js';
import { apiError } from '../../common/api-docs.js';
import { ApplicationError } from '../../common/application-error.js';
import { DB, type Db } from '../../persistence/database.js';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly chain: ChainService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Check database and chain connectivity' })
  @ApiOkResponse({ standardSchema: z.object({ status: z.literal('ok'), chainId: z.int(), block: z.string() }) })
  @ApiServiceUnavailableResponse({ description: 'Database or chain unavailable', standardSchema: apiError })
  async check() {
    try {
      const [, block] = await Promise.all([this.db.query('select 1'), this.chain.blockNumber()]);
      return { status: 'ok', chainId: this.chain.domain.chainId, block: block.toString() };
    } catch {
      throw new ApplicationError('RPC_UNAVAILABLE', 'database or chain node unavailable');
    }
  }
}
