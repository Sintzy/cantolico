import { assertNoNetwork, call, db, refused, reset, ANONYMOUS } from './harness';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

const library = await import('@/app/api/studio/library/route');
const mine = await import('@/app/api/studio/mine/route');
const { getCommunity, getContributors } = await import('@/lib/studio/contributors');

const complete = {
  id: 's1', slug: 'gloria', title: 'Glória', type: 'ACORDES', author: 'Autor', mainInstrument: 'ORGAO',
  moments: ['GLORIA'], tags: ['festa'], currentVersionId: 'v1',
};

beforeEach(() => reset({
  Song: [complete, { id: 's2', slug: 'amen', title: 'Ámen', type: 'ACORDES', moments: [], tags: [], currentVersionId: 'v2' }],
  SongVersion: [
    { id: 'v1', songId: 's1', sourceText: '[C]Glória [G]a Deus', keyOriginal: 'C', youtubeLink: 'https://youtu.be/x' },
    { id: 'v2', songId: 's2', sourceText: 'Ámen\n#mic#' },
  ],
  SongFile: [],
  SongRevision: [
    { songId: 's1', editorId: 1, origin: 'original' },
    { songId: 's1', editorId: 5, origin: 'edit' },
    { songId: 's1', editorId: 5, origin: 'suggestion' },
    { songId: 's1', editorId: 2, origin: 'suggestion' },
  ],
  SongSubmission: [
    { id: 'a', title: 'Meu', status: 'PENDING', submitterId: 1, createdAt: '2026-12-01' },
    { id: 'b', title: 'Outro', status: 'PENDING', submitterId: 2, createdAt: '2026-12-02' },
  ],
}));
afterEach(assertNoNetwork);

test('library: signed-in people only', async () => {
  await refused(401, ANONYMOUS, library.GET, '/api/studio/library');
  await refused(401, ANONYMOUS, mine.GET, '/api/studio/mine');
});

test('library: every song with what it still lacks', async () => {
  const { status, data } = await call('user', library.GET, '/api/studio/library');
  assert.equal(status, 200);
  const byId = Object.fromEntries(data.songs.map((song: { id: string }) => [song.id, song]));
  assert.equal(byId.s1.score, 100);
  assert.deepEqual(byId.s1.missing, []);
  for (const need of ['chords', 'moments', 'listen', 'author', 'tags']) assert.ok(byId.s2.missing.includes(need), need);
  assert.equal(db.writes.length, 0);
});

test('mine: only the signed-in person\'s submissions', async () => {
  const { status, data } = await call('user', mine.GET, '/api/studio/mine');
  assert.equal(status, 200);
  assert.deepEqual(data.submissions.map((row: { id: string }) => row.id), ['a']);
});

test('contributors: creator first, original snapshot not counted, nameless dropped', async () => {
  const people = await getContributors(db as never, 's1', 1);
  assert.deepEqual(people.map(person => [person.name, person.contributions, person.creator]), [
    ['user', 1, true],
    ['editor', 2, false],
    ['reviewer', 1, false],
  ]);
});

test('contributors: only the creator before the history table exists', async () => {
  db.missing.add('SongRevision');
  const people = await getContributors(db as never, 's1', 1);
  assert.deepEqual(people.map(person => person.name), ['user']);
});

test('community: recent helpers by activity, the original snapshot not counted', async () => {
  const community = await getCommunity(db as never, 5);
  assert.deepEqual(community!.people.map(person => [person.name, person.contributions]), [['editor', 2], ['reviewer', 1]]);
  assert.deepEqual(community!.mine, { contributions: 2, songs: 1 });
  db.missing.add('SongRevision');
  assert.equal(await getCommunity(db as never, 5), null);
});
