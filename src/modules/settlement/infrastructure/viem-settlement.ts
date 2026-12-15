import { Inject, Injectable } from '@nestjs/common';
import { createWalletClient, http, type Hex } from 'viem';
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import type { Solution } from '../domain/solution.js';
import { settlementAbi } from '../../../chain/abi.js';
import { ChainService } from '../../../chain/chain.service.js';
import { CONFIG, type Config } from '../../../config.js';
import type { SettlementGateway } from '../application/ports.js';

@Injectable()
export class ViemSettlement implements SettlementGateway {
  private readonly account: PrivateKeyAccount;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly chain: ChainService,
  ) {
    if (!config.SOLVER_PRIVATE_KEY) throw new Error('SOLVER_PRIVATE_KEY is required for the worker');
    this.account = privateKeyToAccount(config.SOLVER_PRIVATE_KEY);
  }

  get solver() {
    return this.account.address;
  }

  async reverted(hash: Hex) {
    const receipt = await this.chain.client.getTransactionReceipt({ hash }).catch(() => null);
    return receipt?.status === 'reverted';
  }

  async simulateAndSubmit(solution: Solution) {
    const args = [solution.tokens, solution.clearingPrices, solution.trades, [[], [], []]] as const;
    const { request } = await this.chain.client.simulateContract({
      account: this.account, address: this.chain.settlement, abi: settlementAbi, functionName: 'settle', args,
    });
    const wallet = createWalletClient({ account: this.account, chain: this.chain.evmChain, transport: http(this.config.RPC_URL) });
    return wallet.writeContract(request);
  }
}
