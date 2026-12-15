import { Module } from '@nestjs/common';
import { ChainService } from '../../chain/chain.service.js';
import { SettlementModule } from '../settlement/settlement.module.js';
import { AuctionService } from './application/auction.service.js';
import { AuctionChain, AuctionStore } from './application/ports.js';
import { PostgresAuctions } from './infrastructure/postgres-auctions.js';

@Module({
  imports: [SettlementModule],
  providers: [
    AuctionService,
    { provide: AuctionStore, useClass: PostgresAuctions },
    { provide: AuctionChain, useExisting: ChainService },
  ],
  exports: [AuctionService],
})
export class AuctionModule {}
