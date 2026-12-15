import { Injectable } from '@nestjs/common';
import type { Hex } from 'viem';
import { fundingIssue } from '../../orders/domain/order.js';
import { SettlementService } from '../../settlement/application/settlement.service.js';
import { AuctionChain, AuctionStore } from './ports.js';
import { solve, type SolvableOrder } from '../domain/solver.js';

/** Orders closer than this to expiry are left out: the settlement could not be mined in time. */
const EXPIRY_MARGIN_S = 30;

/**
 * Runs one batch auction per tick: snapshot eligible orders at a pinned block, solve, simulate, submit.
 * Only one worker per chain may call it (see WorkerRunner's advisory lock).
 */
@Injectable()
export class AuctionService {
  constructor(
    private readonly store: AuctionStore,
    private readonly chain: AuctionChain,
    private readonly settlement: SettlementService,
  ) {}

  async runOnce(now = Math.floor(Date.now() / 1000)): Promise<Hex | null> {
    await this.settlement.reconcileSubmitted();
    const candidates = await this.store.candidates(now + EXPIRY_MARGIN_S);
    if (candidates.length < 2) return null;

    const block = await this.chain.latestBlock();
    const eligible = await Promise.all(candidates.map((order) => this.stillExecutable(order, block.number)));
    const solution = solve(eligible.filter((order) => order !== null));
    if (!solution) return null;

    const auctionId = await this.store.snapshot(block, solution.orderUids);
    return this.settlement.submit(auctionId, solution);
  }

  private async stillExecutable(order: SolvableOrder, blockNumber: bigint) {
    // shortcut: 3 eth_calls per order; batch through Multicall3 once a chain is chosen (doc §7).
    const [filled, funds] = await Promise.all([
      this.chain.filledAmount(order.uid, blockNumber),
      this.chain.funds(order.sellToken, order.owner, blockNumber),
    ]);
    return filled === 0n && !fundingIssue(order, funds) ? order : null;
  }
}
