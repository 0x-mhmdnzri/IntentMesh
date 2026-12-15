import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { createPublicClient, defineChain, http, type Address, type Chain, type Hex, type PublicClient } from 'viem';
import { CONFIG, type Config } from '../config.js';
import type { AuctionChain } from '../modules/auction/application/ports.js';
import type { OrderChain } from '../modules/orders/application/ports.js';
import { gpv2Domain } from '../modules/orders/domain/order.js';
import { EIP1271_MAGIC, eip1271Abi, erc20Abi, settlementAbi } from './abi.js';

/** Adapter over the JSON-RPC node; every read that drives a decision is pinned to a block. */
@Injectable()
export class ChainService implements OnModuleInit, AuctionChain, OrderChain {
  readonly client: PublicClient;
  /** The configured chain, so wallet clients send with the right chainId (EIP-155). */
  readonly evmChain: Chain;
  readonly settlement: Address;
  readonly domain: ReturnType<typeof gpv2Domain>;
  vaultRelayer!: Address;

  constructor(@Inject(CONFIG) private readonly config: Config) {
    this.evmChain = defineChain({
      id: config.CHAIN_ID,
      name: `chain-${config.CHAIN_ID}`,
      nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
      rpcUrls: { default: { http: [config.RPC_URL] } },
    });
    // cacheTime 0: viem otherwise reuses getBlockNumber for ~4s, pinning reads to a stale block.
    this.client = createPublicClient({ chain: this.evmChain, cacheTime: 0, transport: http(config.RPC_URL, { timeout: 10_000, retryCount: 2 }) });
    this.settlement = config.SETTLEMENT_ADDRESS;
    this.domain = gpv2Domain(config.CHAIN_ID, config.SETTLEMENT_ADDRESS);
  }

  async onModuleInit() {
    const chainId = await this.client.getChainId();
    if (chainId !== this.config.CHAIN_ID) throw new Error(`RPC chain id ${chainId} != CHAIN_ID ${this.config.CHAIN_ID}`);
    this.vaultRelayer = await this.client.readContract({ address: this.settlement, abi: settlementAbi, functionName: 'vaultRelayer' });
  }

  async latestBlock() {
    const { number, hash } = await this.client.getBlock();
    return { number, hash };
  }

  blockNumber() {
    return this.client.getBlockNumber();
  }

  /** Balance and allowance to the vault relayer, the contract that pulls sell tokens during settle. */
  async funds(token: Address, owner: Address, blockNumber: bigint) {
    const [balance, allowance] = await Promise.all([
      this.client.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [owner], blockNumber }),
      this.client.readContract({ address: token, abi: erc20Abi, functionName: 'allowance', args: [owner, this.vaultRelayer], blockNumber }),
    ]);
    return { balance, allowance };
  }

  filledAmount(uid: Hex, blockNumber: bigint) {
    return this.client.readContract({ address: this.settlement, abi: settlementAbi, functionName: 'filledAmount', args: [uid], blockNumber });
  }

  async isValid1271(owner: Address, digest: Hex, signature: Hex, blockNumber: bigint): Promise<boolean> {
    try {
      const r = await this.client.readContract({ address: owner, abi: eip1271Abi, functionName: 'isValidSignature', args: [digest, signature], blockNumber });
      return r.toLowerCase() === EIP1271_MAGIC;
    } catch {
      return false; // reverts and non-contract owners are invalid signatures, not outages
    }
  }
}
