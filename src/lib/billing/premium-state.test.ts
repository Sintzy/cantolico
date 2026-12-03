import assert from 'node:assert/strict';
import test from 'node:test';
import { isLifetimePremium, isPremiumState, needsStripeReconciliation } from './premium-state';
import { disputeOutcome, paymentStillStands } from './payments';

const now = Date.parse('2026-06-01T00:00:00Z');
const future = '2026-07-01T00:00:00Z';
const past = '2026-05-01T00:00:00Z';
const premium = (status: string, premiumUntil: string | null) => isPremiumState({ plan: 'premium', status, premiumUntil }, now);

test('lifetime Premium is active with no expiry', () => {
  assert.equal(premium('active', null), true);
  assert.equal(isPremiumState({ plan: 'premium', planStatus: 'active', premiumUntil: null }, now), true);
  assert.equal(isLifetimePremium({ plan: 'premium', planStatus: 'active', premiumUntil: null, stripeSubscriptionId: null }), true);
});

test('a missing expiry fails closed for every other status', () => {
  for (const status of ['inactive', 'past_due', 'canceled']) assert.equal(premium(status, null), false, status);
  assert.equal(isPremiumState({ plan: 'premium' }, now), false);
});

test('dated access follows the expiry, and bad dates fail closed', () => {
  assert.equal(premium('canceled', future), true);
  assert.equal(premium('inactive', future), true);
  assert.equal(premium('active', past), false);
  assert.equal(premium('active', 'never'), false);
  assert.equal(isPremiumState({ plan: 'free', status: 'active' }, now), false);
});

test('administrators are always entitled', () => {
  assert.equal(isPremiumState({ role: 'SUPER_ADMIN' }, now), true);
  assert.equal(isPremiumState({ role: 'REVIEWER' }, now), false);
});

test('Stripe is only consulted for an expired recurring subscription', () => {
  const base = { plan: 'premium', status: 'active', premiumUntil: past };
  assert.equal(needsStripeReconciliation({ ...base, stripeSubscriptionId: 'sub_1' }, now), true);
  assert.equal(needsStripeReconciliation({ ...base, stripeSubscriptionId: null }, now), false);
  assert.equal(needsStripeReconciliation({ plan: 'free', stripeSubscriptionId: 'sub_1' }, now), false);
});

test('refunded or disputed payments do not stand; inquiries are ignored', () => {
  assert.equal(paymentStillStands({ id: 'pi', status: 'succeeded', latest_charge: {} }), true);
  assert.equal(paymentStillStands({ id: 'pi', status: 'succeeded', latest_charge: { refunded: true } }), false);
  assert.equal(disputeOutcome('needs_response'), 'revoke');
  assert.equal(disputeOutcome('lost'), 'revoke');
  assert.equal(disputeOutcome('won'), 'restore');
  assert.equal(disputeOutcome('warning_needs_response'), 'ignore');
});
