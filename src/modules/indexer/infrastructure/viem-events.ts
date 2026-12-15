import { Injectable } from '@nestjs/common';
import type { Hex } from 'viem';
import { settlementAbi } from '../../../chain/abi.js';
import { ChainService } from '../../../chain/chain.service.js';
import type { SettlementEvent, SettlementEvents } from '../application/ports.js';

@Injectable()
export class ViemEvents implements SettlementEvents {
  constructor(private readonly chain: ChainService) {}

  head() {
    return this.chain.blockNumber();
  }

  async blockHash(number: bigint) {
    const block = await this.chain.client.getBlock({ blockNumber: number });
    return block.hash;
  }

  filledAmount(uid: Hex, block: bigint) {
    return this.chain.filledAmount(uid, block);
  }

  async read(fromBlock: bigint, toBlock: bigint): Promise<SettlementEvent[]> {
    const logs = await this.chain.client.getContractEvents({
      address: this.chain.settlement,
      abi: settlementAbi,
      fromBlock,
      toBlock,
      strict: true,
    });
    return logs.map((log): SettlementEvent => {
      const { transactionHash, logIndex, blockNumber, blockHash } = log;
      if (log.eventName === 'Settlement') return { kind: 'Settlement', transactionHash };
      const uid = log.args.orderUid.toLowerCase() as Hex;
      if (log.eventName === 'OrderInvalidated') return { kind: 'OrderInvalidated', uid };
      const { sellAmount, buyAmount, feeAmount } = log.args;
      return { kind: 'Trade', uid, transactionHash, logIndex, blockNumber, blockHash, sellAmount, buyAmount, feeAmount };
    });
  }
}
