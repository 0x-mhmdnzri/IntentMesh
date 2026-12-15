import { zeroAddress } from 'viem';
import { expect, it, vi } from 'vitest';
import { SettlementService } from './settlement.service.js';
import type { SettlementJournal } from './ports.js';

it('releases only reverted submissions and never broadcasts during reconciliation', async () => {
  const journal = {
    pending: async () => [{ id: 'pending', hash: '0x01' }, { id: 'reverted', hash: '0x02' }],
    markReverted: vi.fn(),
    record: vi.fn(),
  } satisfies SettlementJournal;
  const gateway = {
    solver: zeroAddress,
    simulateAndSubmit: vi.fn(),
    reverted: async (hash: string) => hash === '0x02',
  };

  await new SettlementService(gateway, journal).reconcileSubmitted();
  expect(journal.markReverted).toHaveBeenCalledExactlyOnceWith('reverted');
  expect(gateway.simulateAndSubmit).not.toHaveBeenCalled();
  expect(journal.record).not.toHaveBeenCalled();
});
