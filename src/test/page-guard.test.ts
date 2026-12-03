import { assertNoNetwork, reset, signIn, ANONYMOUS } from './harness';
import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';

(mock as unknown as { module(name: string, options: object): void }).module('next/navigation', {
  namedExports: { redirect: (to: string) => { throw new Error(`redirect ${to}`); } },
});

const { getPageUser, requirePageRole } = await import('@/lib/auth/page-guard');

afterEach(assertNoNetwork);

test('visitors are sent to sign in', async () => {
  await reset();
  signIn(ANONYMOUS);
  await assert.rejects(getPageUser('/studio'), /redirect \/sign-in\?redirect_url=%2Fstudio/);
});

test('a session without an account is reported to the page, and still grants no role', async () => {
  await reset({}, ['reviewer']);
  signIn('user');
  assert.equal(await getPageUser('/studio'), null);
  await assert.rejects(requirePageRole('USER', '/studio'), /redirect \/$/);
});

test('roles are still enforced', async () => {
  await reset();
  signIn('user');
  assert.equal((await getPageUser('/studio'))?.supabaseUserId, 1);
  await assert.rejects(requirePageRole('REVIEWER', '/studio/review'), /redirect \/$/);
});
