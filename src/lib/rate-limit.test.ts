import assert from 'node:assert/strict';
import test from 'node:test';
import { clientAddress, consumeMemoryRateLimit, resetMemoryRateLimitsForTests } from './rate-limit';

const rule = { scope: 't', limit: 3, windowSeconds: 60 };

test('counts cost within a window and resets afterwards', () => {
  resetMemoryRateLimitsForTests();
  assert.equal(consumeMemoryRateLimit('a', rule, 2, 0).allowed, true);
  assert.equal(consumeMemoryRateLimit('a', rule, 2, 1000).allowed, false);
  assert.equal(consumeMemoryRateLimit('b', rule, 1, 1000).allowed, true);
  assert.equal(consumeMemoryRateLimit('a', rule, 1, 61_000).allowed, true);
});

test('prefers the proxy-provided client address', () => {
  assert.equal(clientAddress(new Headers({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2' })), '1.1.1.1');
  assert.equal(clientAddress(new Headers({ 'x-real-ip': '3.3.3.3', 'x-forwarded-for': '1.1.1.1' })), '3.3.3.3');
});
