/**
 * Who gets past the guard of every staff route, for every role. A new route
 * under /api/admin fails this file until it is listed here.
 */
import { assertNoNetwork, call, networkAttempts, reset, ANONYMOUS, type Person } from './harness';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { afterEach, beforeEach, test } from 'node:test';

type Level = 'reviewer' | 'admin';

const ADMIN_ROUTES: Record<string, Partial<Record<string, Level>>> = {
  'banners': { GET: 'admin', POST: 'admin' },
  'banners/[id]': { PUT: 'admin', DELETE: 'admin' },
  'dashboard/stats': { GET: 'admin' },
  'fastcreate': { POST: 'reviewer' },
  // GET accepts only the cron secret: see guards.test.ts.
  'liturgical-calendar/sync': { POST: 'admin' },
  'masses': { GET: 'admin' },
  'masses/[id]': { DELETE: 'admin' },
  'music': { GET: 'reviewer', DELETE: 'reviewer' },
  'news': { GET: 'admin', POST: 'admin' },
  'partner-api-keys': { GET: 'admin', POST: 'admin' },
  'partner-api-keys/[id]': { DELETE: 'admin' },
  'playlists': { GET: 'admin' },
  'playlists/[id]': { PATCH: 'admin', DELETE: 'admin' },
  'songs/[id]/files': { GET: 'reviewer', PATCH: 'reviewer' },
  'songs/[id]/files/[fileId]': { PATCH: 'reviewer', DELETE: 'reviewer' },
  'songs/[id]/files/upload': { POST: 'reviewer', PATCH: 'reviewer' },
  'submission/[id]': { GET: 'reviewer' },
  'submission/[id]/approve': { POST: 'reviewer' },
  'submission/[id]/files': { GET: 'reviewer', POST: 'reviewer' },
  'submission/[id]/files/[fileId]': { DELETE: 'reviewer' },
  'submission/[id]/files/metadata': { PATCH: 'reviewer' },
  'submission/[id]/reject': { POST: 'reviewer' },
  'submissions': { GET: 'reviewer' },
  'users': { GET: 'admin', PATCH: 'admin' },
  'users/[id]/clerk-actions': { POST: 'admin' },
  'users/[id]/clerk-data': { GET: 'admin' },
  'users/[id]/moderate': { POST: 'reviewer' },
  'users/[id]/moderation-history': { GET: 'reviewer' },
  'users/sync-from-clerk': { POST: 'admin' },
};

const STUDIO_ROUTES: Record<string, Partial<Record<string, Level>>> = {
  'studio/songs/[id]': { PUT: 'reviewer' },
  'studio/songs/[id]/history': { POST: 'reviewer' },
};

// `banned` is a banned administrator: it must count for nothing.
const PEOPLE: (Person | null)[] = [ANONYMOUS, 'user', 'trusted', 'banned', 'reviewer', 'admin', 'superadmin'];
const ALLOWED: Record<Level, Person[]> = { reviewer: ['reviewer', 'admin', 'superadmin'], admin: ['admin', 'superadmin'] };

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const original = { error: console.error, warn: console.warn, log: console.log };
// Allowed calls carry no valid input, so handlers complain on the console.
beforeEach(() => { console.error = console.warn = console.log = () => {}; });
afterEach(() => { Object.assign(console, original); assertNoNetwork(); });

test('every route under /api/admin is listed', () => {
  const found = readdirSync('src/app/api/admin', { recursive: true, encoding: 'utf8' })
    .filter(path => path.endsWith('route.ts'))
    .map(path => path.replace(/\/route\.ts$/, ''));
  assert.deepEqual(found.sort(), Object.keys(ADMIN_ROUTES).sort());
});

const routes = [
  ...Object.entries(ADMIN_ROUTES).map(([path, levels]) => [`admin/${path}`, levels] as const),
  ...Object.entries(STUDIO_ROUTES),
];

for (const [path, levels] of routes) {
  test(`/api/${path}: each role gets exactly what it should`, async () => {
    const route = await import(`@/app/api/${path}/route`);
    if (path.startsWith('admin/') && path !== 'admin/liturgical-calendar/sync') {
      assert.deepEqual(METHODS.filter(method => route[method]).sort(), Object.keys(levels).sort(), 'listed methods');
    }
    for (const [method, level] of Object.entries(levels) as [string, Level][]) {
      for (const person of PEOPLE) {
        await reset();
        const options = { method, params: { id: '999', fileId: 'y' }, ...(method === 'GET' ? {} : { body: {} }) };
        const { status } = await call(person, route[method], `/api/${path}`, options);
        const refused = status === 401 || status === 403;
        assert.equal(refused, !person || !ALLOWED[level].includes(person), `${person ?? 'anonymous'} ${method}: ${status}`);
      }
    }
    // An allowed sync goes looking for the calendar, which the harness blocks.
    if (path === 'admin/liturgical-calendar/sync') networkAttempts.length = 0;
  });
}
