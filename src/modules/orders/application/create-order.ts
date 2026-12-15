import { Injectable } from '@nestjs/common';
import type { Hex } from 'viem';
import { ApplicationError } from '../../../common/application-error.js';
import { fundingIssue } from '../domain/order.js';
import { identifyOrder, type CreateOrderInput, type SignedOrder } from '../domain/signatures.js';
import { OrderChain, OrderStore } from './ports.js';

@Injectable()
export class CreateOrder {
  constructor(
    private readonly store: OrderStore,
    private readonly chain: OrderChain,
  ) {}

  async execute(input: CreateOrderInput, now = Math.floor(Date.now() / 1000)) {
    const { signed, digest } = await identifyOrder(input, this.chain.domain, now);
    const { uid } = signed;
    if (await this.store.exists(uid)) return { uid, created: false };

    await this.checkOnChain(signed, digest);
    const created = await this.store.insert(signed);
    return { uid, created };
  }

  private async checkOnChain(order: SignedOrder, digest: Hex) {
    const { owner, signingScheme, signature } = order;
    try {
      const block = await this.chain.blockNumber();
      if (signingScheme === 'eip1271' && !(await this.chain.isValid1271(owner, digest, signature, block)))
        throw new ApplicationError('INVALID_SIGNATURE', 'isValidSignature rejected the order');
      const funds = await this.chain.funds(order.sellToken, owner, block);
      const issue = fundingIssue(order, funds);
      if (issue?.code === 'INSUFFICIENT_ALLOWANCE') {
        throw new ApplicationError(issue.code, `allowance to the vault relayer ${this.chain.vaultRelayer} is below ${issue.required}`);
      }
      if (issue) throw new ApplicationError(issue.code, `sell token balance is below ${issue.required}`);
    } catch (e) {
      if (e instanceof ApplicationError) throw e;
      throw new ApplicationError('RPC_UNAVAILABLE', 'chain node unavailable, retry later');
    }
  }
}
