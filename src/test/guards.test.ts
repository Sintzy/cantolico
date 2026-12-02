import { assertNoNetwork, buildRequest, call, db, networkAttempts, refused, reset, signIn, ANONYMOUS } from './harness';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, test } from 'node:test';

const { withRoute } = await import('@/lib/api/route');
const stripe = await import('@/app/api/webhooks/stripe/route');
const cleanup = await import('@/app/api/admin/cleanup/files/route');
const sync = await import('@/app/api/admin/liturgical-calendar/sync/route');
const star = await import('@/app/api/songs/[id]/star/route');
const proxy = (await import('@/proxy')).default as unknown as (request: unknown) => Promise<Response>;

beforeEach(() => reset({ Song: [{ id: 's1', slug: 'um', title: 'Um' }], Star: [], SongFile: [], SongSubmission: [] }));
afterEach(assertNoNetwork);

test('the test environment refuses real network access', async () => {
  await assert.rejects(fetch('https://example.com'), /disabled in tests/);
  assert.equal(networkAttempts.length, 1);
  networkAttempts.length = 0;
});

test('withRoute enforces each level before the handler runs', async () => {
  let runs = 0;
  const allowed = {
    user: ['user', 'trusted', 'reviewer', 'admin', 'superadmin', 'banned'],
    reviewer: ['reviewer', 'admin', 'superadmin'],
    admin: ['admin', 'superadmin'],
  } as const;
  for (const auth of ['user', 'reviewer', 'admin'] as const) {
    const handler = withRoute({ auth }, () => { runs += 1; return Response.json({}); });
    await refused(401, ANONYMOUS, handler, '/api/x');
    for (const person of ['user', 'trusted', 'reviewer', 'admin', 'superadmin', 'banned'] as const) {
      const expected = (allowed[auth] as readonly string[]).includes(person) ? 200 : 403;
      assert.equal((await call(person, handler, '/api/x')).status, expected, `${person} on ${auth}`);
    }
  }
  assert.equal(runs, allowed.user.length + allowed.reviewer.length + allowed.admin.length);
});

test('withRoute turns an unexpected error into a 500 without details', async () => {
  const original = console.error;
  console.error = () => {};
  try {
    const handler = withRoute({ auth: 'public' }, () => { throw new Error('secret detail'); });
    const result = await call(ANONYMOUS, handler, '/api/x');
    assert.equal(result.status, 500);
    assert.deepEqual(result.data, { error: 'Erro interno do servidor' });
  } finally {
    console.error = original;
  }
});

test('starring needs an allowed origin and a session', async () => {
  const options = { method: 'POST', params: { id: 's1' } };
  const foreign = await refused(401, 'user', star.POST, '/api/songs/s1/star', { ...options, headers: { origin: 'https://evil.test' } });
  assert.equal(foreign.data.code, 'INVALID_ORIGIN');
  const anonymous = await refused(401, ANONYMOUS, star.POST, '/api/songs/s1/star', options);
  assert.equal(anonymous.data.code, 'AUTH_REQUIRED');
  assert.equal((await call('user', star.POST, '/api/songs/s1/star', options)).status, 200);
  assert.deepEqual(db.tables.Star, [{ userId: 1, songId: 's1' }]);
});

function signed(body: string, secret = 'test-webhook-secret', timestamp = Math.floor(Date.now() / 1000)) {
  return `t=${timestamp},v1=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
}

test('the Stripe webhook accepts only fresh, correctly signed events', async () => {
  const body = JSON.stringify({ id: 'evt_1', type: 'ping', data: { object: {} } });
  const post = (signature?: string, rawBody = body) =>
    ({ method: 'POST', rawBody, headers: (signature ? { 'stripe-signature': signature } : {}) as Record<string, string> });
  const path = '/api/webhooks/stripe';
  await refused(400, ANONYMOUS, stripe.POST, path, post());
  await refused(400, 'admin', stripe.POST, path, post(signed(body, 'wrong')));
  await refused(400, ANONYMOUS, stripe.POST, path, post(signed(body, undefined, Math.floor(Date.now() / 1000) - 3600)));
  await refused(400, ANONYMOUS, stripe.POST, path, post(signed(body), `${body} `));
  assert.equal((await call(ANONYMOUS, stripe.POST, path, post(signed(body)))).status, 200);
  const again = await call(ANONYMOUS, stripe.POST, path, post(signed(body)));
  assert.equal(again.data.duplicate, true);
});

test('the Stripe webhook fails closed without a configured secret', async () => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  delete process.env.STRIPE_WEBHOOK_SECRET;
  const original = console.error;
  console.error = () => {};
  try {
    await refused(500, ANONYMOUS, stripe.POST, '/api/webhooks/stripe', { method: 'POST', rawBody: '{}', headers: { 'stripe-signature': signed('{}') } });
  } finally {
    process.env.STRIPE_WEBHOOK_SECRET = secret;
    console.error = original;
  }
});

test('cron endpoints need the secret or an administrator', async () => {
  const path = '/api/admin/cleanup/files';
  const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });
  await refused(401, ANONYMOUS, cleanup.GET, path);
  await refused(401, ANONYMOUS, cleanup.GET, path, bearer('wrong'));
  for (const person of ['user', 'reviewer', 'banned'] as const) {
    await refused(403, person, cleanup.GET, path);
    await refused(403, person, cleanup.POST, path, { method: 'POST' });
  }
  // The secret does not open the manual scan.
  await refused(401, ANONYMOUS, cleanup.POST, path, { method: 'POST', ...bearer('test-cron-secret') });
  assert.equal((await call(ANONYMOUS, cleanup.GET, path, bearer('test-cron-secret'))).status, 200);
  assert.equal((await call('admin', cleanup.GET, path)).status, 200);

  const syncPath = '/api/admin/liturgical-calendar/sync';
  await refused(401, ANONYMOUS, sync.GET, syncPath, bearer('wrong'));
  // A signed-in administrator cannot start a sync with a link.
  await refused(401, 'admin', sync.GET, syncPath);
  await refused(401, 'reviewer', sync.POST, syncPath, { method: 'POST' });
});

test('an unset cron secret never matches', async () => {
  const secret = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  try {
    await refused(401, ANONYMOUS, cleanup.GET, '/api/admin/cleanup/files', { headers: { authorization: 'Bearer ' } });
  } finally {
    process.env.CRON_SECRET = secret;
  }
});

test('the proxy blocks writes by banned accounts, except provider webhooks', async () => {
  const run = async (path: string, method: string) => {
    const request = await buildRequest(path, { method });
    // The proxy reads `nextUrl.clone()` and cookies, both provided by NextRequest.
    return proxy(request);
  };
  signIn('banned');
  assert.equal((await run('/api/playlists', 'POST')).status, 403);
  assert.equal((await run('/api/webhooks/stripe', 'POST')).status, 200);
  assert.equal((await run('/api/playlists', 'GET')).status, 200);
  signIn('user');
  assert.equal((await run('/api/playlists', 'POST')).status, 200);
});
