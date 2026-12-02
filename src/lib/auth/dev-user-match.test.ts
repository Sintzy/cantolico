import assert from 'node:assert/strict';
import test from 'node:test';

import { devEmailMatchEnabled } from './dev-user-match';

const enabled = { NODE_ENV: 'development', DEV_MATCH_USERS_BY_EMAIL: 'true', CLERK_SECRET_KEY: 'sk_test_example' };

test('development email matching needs every condition', () => {
  assert.equal(devEmailMatchEnabled(enabled), true);
  for (const change of [
    { NODE_ENV: 'production' },
    { NODE_ENV: undefined },
    { DEV_MATCH_USERS_BY_EMAIL: undefined },
    { DEV_MATCH_USERS_BY_EMAIL: '1' },
    { CLERK_SECRET_KEY: 'sk_live_example' },
    { CLERK_SECRET_KEY: undefined },
  ]) {
    assert.equal(devEmailMatchEnabled({ ...enabled, ...change }), false, JSON.stringify(change));
  }
});
