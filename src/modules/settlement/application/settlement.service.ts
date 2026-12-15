import { Injectable, Logger } from '@nestjs/common';
import type { Solution } from '../domain/solution.js';
import { SettlementGateway, SettlementJournal } from './ports.js';

@Injectable()
export class SettlementService {
  private readonly logger = new Logger(SettlementService.name);

  constructor(
    private readonly gateway: SettlementGateway,
    private readonly journal: SettlementJournal,
  ) {}

  /** Only a reverted receipt releases orders. The indexer confirms successful executions. */
  async reconcileSubmitted() {
    for (const submission of await this.journal.pending()) {
      // shortcut: a tx that never mines stays submitted until nonce replacement is supported.
      if (await this.gateway.reverted(submission.hash)) await this.journal.markReverted(submission.id);
    }
  }

  async submit(auctionId: string, solution: Solution) {
    const { solver } = this.gateway;
    try {
      const hash = await this.gateway.simulateAndSubmit(solution);
      // shortcut: persist a signed transaction before broadcast once nonces are managed.
      await this.journal.record(auctionId, solver, solution.orderUids, { status: 'submitted', hash });
      this.logger.log(`auction ${auctionId}: submitted ${hash} for ${solution.orderUids.length} orders`);
      return hash;
    } catch (e) {
      const error = e instanceof Error ? e.message.split('\n')[0] : String(e);
      await this.journal.record(auctionId, solver, solution.orderUids, { status: 'failed', error });
      this.logger.warn(`auction ${auctionId}: settlement failed: ${error}`);
      return null;
    }
  }
}
