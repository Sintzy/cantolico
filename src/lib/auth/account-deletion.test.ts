import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ACCOUNT_DELETION_ORDER,
  AccountDeletionError,
  runAccountDeletion,
  type AccountDeletionOperations,
} from './account-deletion';

function operations(failing: string[] = []) {
  const calls: string[] = [];
  const ops = Object.fromEntries(ACCOUNT_DELETION_ORDER.map(step => [step, async () => {
    calls.push(step);
    if (failing.includes(step)) throw new Error(step);
  }])) as unknown as AccountDeletionOperations;
  return { calls, ops };
}

test('billing is stopped first and the identity is removed after all data', async () => {
  const { calls, ops } = operations();
  await runAccountDeletion(ops);
  assert.deepEqual(calls, [...ACCOUNT_DELETION_ORDER]);
  assert.equal(calls[0], 'cancelBilling');
  assert.deepEqual(calls.slice(-3), ['anonymizeUser', 'deleteIdentity', 'unlinkIdentity']);
});

test('a failed step stops the run before the identity is deleted', async () => {
  const { calls, ops } = operations(['removeMemberships']);
  await assert.rejects(runAccountDeletion(ops), (error: unknown) =>
    error instanceof AccountDeletionError && error.step === 'removeMemberships');
  assert.equal(calls.includes('anonymizeUser'), false);
  assert.equal(calls.includes('deleteIdentity'), false);
});

test('log scrubbing is best effort', async () => {
  const { calls, ops } = operations(['scrubLogs']);
  assert.deepEqual(await runAccountDeletion(ops), { warnings: ['scrubLogs'] });
  assert.equal(calls.at(-1), 'unlinkIdentity');
});
