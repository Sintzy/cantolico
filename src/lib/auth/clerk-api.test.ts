import assert from 'node:assert/strict';
import test from 'node:test';
import { isClerkSessionId, isClerkUserId, primaryVerifiedEmail } from './clerk-api';
import { sanitizeFilterTerm } from '../query-params';

test('ids that could change a Clerk API path are rejected', () => {
  assert.equal(isClerkUserId('user_2abcDEF'), true);
  assert.equal(isClerkUserId('user_1/ban'), false);
  assert.equal(isClerkUserId('../sessions'), false);
  assert.equal(isClerkSessionId('sess_1?x=1'), false);
});

test('only the verified primary email counts', () => {
  const addresses = [
    { id: 'a', email_address: 'First@x.pt', verification: { status: 'verified' } },
    { id: 'b', email_address: 'Primary@x.pt', verification: { status: 'verified' } },
    { id: 'c', email_address: 'new@x.pt', verification: { status: 'unverified' } },
  ];
  assert.equal(primaryVerifiedEmail({ primary_email_address_id: 'b', email_addresses: addresses }), 'primary@x.pt');
  assert.equal(primaryVerifiedEmail({ primary_email_address_id: 'c', email_addresses: addresses }), null);
});

test('search terms cannot add PostgREST filters', () => {
  assert.equal(/[,()"%]/.test(sanitizeFilterTerm('x,role.eq.ADMIN)%"')), false);
});
