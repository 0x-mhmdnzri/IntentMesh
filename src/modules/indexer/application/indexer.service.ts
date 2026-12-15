import { Inject, Injectable, Logger } from '@nestjs/common';
import { CONFIG, type Config } from '../../../config.js';
import { OrderProjection, SettlementEvents } from './ports.js';

const MAX_RANGE = 2_000n;

/**
 * Projects GPv2Settlement events into the orderbook from a persisted checkpoint, so a restart resumes without
 * gaps. Only blocks CONFIRMATIONS deep are read, so every projected fill is treated as final.
 * shortcut: polling eth_getLogs only; add the WebSocket fast path and reorg rollback (journal replay) in phase 2.
 */
@Injectable()
export class IndexerService {
  private readonly logger = new Logger(IndexerService.name);

  constructor(
    @Inject(CONFIG) private readonly config: Pick<Config, 'CONFIRMATIONS' | 'INDEXER_START_BLOCK'>,
    private readonly projection: OrderProjection,
    private readonly events: SettlementEvents,
  ) {}

  /** Index one bounded range or return null when caught up. */
  async runOnce(): Promise<bigint | null> {
    const target = (await this.events.head()) - BigInt(this.config.CONFIRMATIONS);
    const last = await this.projection.checkpoint();
    if (last && (await this.events.blockHash(last.number)) !== last.hash) {
      throw new Error(`reorg below confirmation depth at block ${last.number}: raise CONFIRMATIONS; indexer halted`);
    }
    const from = last ? last.number + 1n : this.config.INDEXER_START_BLOCK;
    if (from > target) return null;
    const to = from + MAX_RANGE - 1n < target ? from + MAX_RANGE - 1n : target;

    // Finish RPC reads before opening the database transaction.
    const [events, hash] = await Promise.all([this.events.read(from, to), this.events.blockHash(to)]);
    const tradeUids = new Set(events.flatMap((event) => event.kind === 'Trade' ? [event.uid] : []));
    const filledAt = new Map(await Promise.all(
      [...tradeUids].map(async (uid) => [uid, await this.events.filledAmount(uid, to)] as const),
    ));
    await this.projection.apply(events, filledAt, { number: to, hash });
    if (events.length) this.logger.log(`indexed blocks ${from}-${to}: ${events.length} events`);
    return to;
  }
}
