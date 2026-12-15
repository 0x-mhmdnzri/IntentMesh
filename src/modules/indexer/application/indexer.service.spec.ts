import { expect, it, vi } from 'vitest';
import { IndexerService } from './indexer.service.js';

it('halts before projecting or advancing a checkpoint on a deep reorg', async () => {
  const projection = {
    checkpoint: async () => ({ number: 30n, hash: '0x01' as const }),
    apply: vi.fn(),
  };
  const events = {
    head: async () => 40n,
    blockHash: async () => '0x02' as const,
    read: vi.fn(),
    filledAmount: vi.fn(),
  };
  const indexer = new IndexerService({ CONFIRMATIONS: 2, INDEXER_START_BLOCK: 0n }, projection, events);

  await expect(indexer.runOnce()).rejects.toThrow('reorg below confirmation depth at block 30');
  expect(events.read).not.toHaveBeenCalled();
  expect(projection.apply).not.toHaveBeenCalled();
});
