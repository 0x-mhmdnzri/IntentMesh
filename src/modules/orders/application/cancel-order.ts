import { Injectable } from '@nestjs/common';
import type { Hex } from 'viem';
import { ApplicationError } from '../../../common/application-error.js';
import { cancellationsDigest, parseOrderUid, recoverEcdsaOwner } from '../domain/order.js';
import { normalizeEcdsa } from '../domain/signatures.js';
import { OrderChain, OrderQueries, OrderStore } from './ports.js';

type CancelOrderInput = { signingScheme: 'eip712' | 'ethsign'; signature: Hex };

@Injectable()
export class CancelOrder {
  constructor(
    private readonly store: OrderStore,
    private readonly queries: OrderQueries,
    private readonly chain: OrderChain,
  ) {}

  /**
   * Off-chain cancellation signed by the owner over OrderCancellations{orderUids:[uid]}. It stops this orderbook
   * from settling the order; only GPv2Settlement.invalidateOrder makes the signed order unusable everywhere.
   */
  async execute(uid: Hex, input: CancelOrderInput) {
    const order = await this.queries.get(uid);
    const signer = await recoverEcdsaOwner(input.signingScheme, cancellationsDigest(this.chain.domain, [uid]), normalizeEcdsa(input.signature)).catch(
      () => undefined,
    );
    if (!signer || signer.toLowerCase() !== parseOrderUid(uid).owner.toLowerCase())
      throw new ApplicationError('INVALID_SIGNATURE', 'cancellation must be signed by the order owner');
    if (order.status === 'cancelled') return order;
    if (!(await this.store.cancel(uid))) throw new ApplicationError('ORDER_NOT_CANCELLABLE', `order is ${order.status}`);
    return this.queries.get(uid);
  }
}
