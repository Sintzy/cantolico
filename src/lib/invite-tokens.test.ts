import assert from 'node:assert/strict';
import test from 'node:test';
import { createInviteToken, inviteTokenMatches, isInviteExpired, parseInviteToken } from './invite-tokens';

const id = '0b8f3a52-1c1e-4f5a-9d0e-3c2b1a098765';

test('verifies the whole token when a hash is stored', () => {
  const { token, hash } = createInviteToken(id);
  assert.equal(parseInviteToken(token)?.memberId, id);
  assert.equal(inviteTokenMatches(token, hash), true);
  assert.equal(inviteTokenMatches(`${id}-${'0'.repeat(32)}`, hash), false);
  assert.equal(inviteTokenMatches(`${id}-anything`, null), true);
});

test('rejects malformed and expired invitations', () => {
  for (const value of [undefined, 5, id, 'x'.repeat(40)]) assert.equal(parseInviteToken(value), null);
  const now = Date.parse('2026-12-10T00:00:00Z');
  assert.equal(isInviteExpired('2026-12-05T00:00:00', now), false);
  assert.equal(isInviteExpired('2026-12-01T00:00:00+00:00', now), true);
  assert.equal(isInviteExpired(null, now), true);
});
