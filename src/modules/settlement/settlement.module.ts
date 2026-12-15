import { Module } from '@nestjs/common';
import { SettlementGateway, SettlementJournal } from './application/ports.js';
import { PostgresSettlements } from './infrastructure/postgres-settlements.js';
import { SettlementService } from './application/settlement.service.js';
import { ViemSettlement } from './infrastructure/viem-settlement.js';

@Module({
  providers: [
    SettlementService,
    { provide: SettlementJournal, useClass: PostgresSettlements },
    { provide: SettlementGateway, useClass: ViemSettlement },
  ],
  exports: [SettlementService],
})
export class SettlementModule {}
