import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isRestricted,
  isRestrictedMutation,
  moderationMetadataPatch,
  readModerationState,
  suspensionExpiry,
} from './moderation-state';
import { sanitizeMetadataUpdate } from './metadata';

const now = Date.parse('2026-06-01T00:00:00Z');

test('suspensions expire; indefinite and unreadable ones do not', () => {
  const state = (metadata: Record<string, unknown>) => readModerationState(metadata, false, now).status;
  assert.equal(state({ moderationStatus: 'SUSPENDED', suspendedUntil: '2026-06-02T00:00:00Z' }), 'SUSPENDED');
  assert.equal(state({ moderationStatus: 'SUSPENDED', suspendedUntil: '2026-05-31T00:00:00Z' }), 'ACTIVE');
  assert.equal(state({ moderationStatus: 'SUSPENDED' }), 'SUSPENDED');
  assert.equal(state({ suspendedUntil: 'soon' }), 'SUSPENDED');
  assert.equal(state({}), 'ACTIVE');
});

test('bans come from metadata or the native Clerk ban', () => {
  assert.equal(readModerationState({ isBanned: true }).status, 'BANNED');
  assert.equal(readModerationState(undefined, true).status, 'BANNED');
});

test('suspension expiry is computed from days; no duration means indefinite', () => {
  assert.equal(suspensionExpiry(2, now), '2026-06-03T00:00:00.000Z');
  assert.equal(suspensionExpiry(undefined, now), null);
});

test('a warning never weakens a restriction, and lifting clears it', () => {
  const banned = readModerationState({ isBanned: true });
  assert.equal(moderationMetadataPatch('WARNING', banned), null);
  assert.equal(isRestricted(readModerationState(moderationMetadataPatch('LIFT', banned)!)), false);
});

test('only writes are blocked for restricted accounts, and webhooks are exempt', () => {
  assert.equal(isRestrictedMutation('GET', '/api/playlists'), false);
  assert.equal(isRestrictedMutation('post', '/api/playlists'), true);
  assert.equal(isRestrictedMutation('POST', '/admin/dashboard/liturgia'), true);
  assert.equal(isRestrictedMutation('POST', '/api/webhooks/stripe'), false);
});

test('metadata updates cannot touch role or moderation keys', () => {
  assert.equal(sanitizeMetadataUpdate({ publicMetadata: { role: 'ADMIN' } }), null);
  assert.equal(sanitizeMetadataUpdate({ privateMetadata: { adminNote: 'ok', isBanned: 'false' } }), null);
  assert.deepEqual(sanitizeMetadataUpdate({ privateMetadata: { adminNote: 'ok' } }), { privateMetadata: { adminNote: 'ok' } });
});
