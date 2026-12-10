import { ANONYMOUS, assertNoNetwork, call, db, refused, reset } from './harness';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

const activity = await import('@/app/api/studio/activity/route');
const { ACTIVITY_PAGE } = await import('@/lib/studio/activity');

const revision = (id: string, at: string, extra: Record<string, unknown> = {}) =>
  ({ id, songId: 's1', number: 1, snapshot: { markdown: 'segredo antigo' }, editorId: 2, approverId: null, origin: 'edit', note: null, suggestionId: null, createdAt: at, ...extra });

beforeEach(() => reset({
  Song: [{ id: 's1', slug: 'gloria', title: 'Glória' }, { id: 's2', slug: 'santo', title: 'Santo' }],
  SongRevision: [
    revision('r1', '2026-12-01T10:00:00Z', { origin: 'original', editorId: 4 }),
    revision('r2', '2026-12-03T10:00:00Z', { number: 2, note: 'Acordes do refrão' }),
    revision('r3', '2026-12-05T10:00:00Z', { number: 3, origin: 'suggestion', editorId: 1, approverId: 2, suggestionId: 'g1' }),
  ],
  SongSuggestion: [
    { id: 'g1', songId: 's1', authorId: 1, note: 'Gralha', status: 'ACCEPTED', reviewerId: 2, createdAt: '2026-12-04T10:00:00Z', reviewedAt: '2026-12-05T10:00:00Z' },
    { id: 'g2', songId: 's2', authorId: 6, note: 'Tom', status: 'REJECTED', reviewerId: 3, reviewNote: 'Fica', createdAt: '2026-12-02T10:00:00Z', reviewedAt: '2026-12-06T10:00:00Z' },
  ],
}));
afterEach(assertNoNetwork);

const PATH = '/api/studio/activity';
const kinds = (data: any) => data.items.map((item: any) => `${item.kind}:${item.song.title}`);

test('everyone signed in sees the published changes, newest first, without snapshots', async () => {
  await refused(401, ANONYMOUS, activity.GET, PATH);
  const { data } = await call('user', activity.GET, PATH);
  assert.deepEqual(kinds(data), ['suggestion:Glória', 'edit:Glória', 'original:Glória']);
  assert.equal(data.items[0].person.name, 'user');
  assert.equal(data.items[0].reviewer, 'reviewer');
  assert.equal(data.items[0].suggestionId, null);
  assert.ok(!JSON.stringify(data).includes('segredo') && !JSON.stringify(data).includes('@'));
});

test('reviewers also see suggestions sent and refused', async () => {
  const { data } = await call('reviewer', activity.GET, PATH);
  assert.deepEqual(kinds(data), ['rejected:Santo', 'suggestion:Glória', 'suggested:Glória', 'edit:Glória', 'suggested:Santo', 'original:Glória']);
  assert.equal(data.items[0].person.name, 'admin');
  assert.equal(data.items[0].suggestionId, 'g2');
  assert.equal(data.next, null);
});

test('pages continue from the oldest entry shown, and a missing table is reported', async () => {
  db.tables.SongRevision = Array.from({ length: ACTIVITY_PAGE + 5 }, (_, i) => revision(`p${i}`, new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString()));
  const first = (await call('user', activity.GET, PATH)).data;
  assert.equal(first.items.length, ACTIVITY_PAGE);
  const second = (await call('user', activity.GET, `${PATH}?before=${encodeURIComponent(first.next)}`)).data;
  assert.equal(second.items.length, 5);
  assert.equal(second.next, null);
  assert.ok(second.items.every((item: any) => item.at < first.next));

  db.missing.add('SongRevision');
  assert.equal((await call('user', activity.GET, PATH)).data.available, false);
});
