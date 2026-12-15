import { Inject, Injectable } from '@nestjs/common';
import type { Address, Hex } from 'viem';
import { CONFIG, type Config } from '../../../config.js';
import { DB, type Db } from '../../../persistence/database.js';
import type { SettlementJournal, Submission } from '../application/ports.js';

@Injectable()
export class PostgresSettlements implements SettlementJournal {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(DB) private readonly db: Db,
  ) {}

  async pending() {
    const { rows } = await this.db.query<{ id: string; hash: Hex }>(
      `select id, tx_hash as hash from settlements where chain_id = $1 and status = 'submitted'`,
      [this.config.CHAIN_ID],
    );
    return rows;
  }

  async markReverted(id: string) {
    await this.db.query(
      "update settlements set status = 'failed', error = 'reverted', updated_at = now() where id = $1",
      [id],
    );
  }

  async record(auctionId: string, solver: Address, orderUids: Hex[], result: Submission) {
    const hash = result.status === 'submitted' ? result.hash : null;
    const error = result.status === 'failed' ? result.error : null;
    await this.db.query(
      'insert into settlements (chain_id, auction_id, solver, tx_hash, status, error, order_uids) values ($1,$2,$3,$4,$5,$6,$7)',
      [this.config.CHAIN_ID, auctionId, solver.toLowerCase(), hash, result.status, error, orderUids],
    );
  }
}
