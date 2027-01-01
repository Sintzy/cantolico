import { assertNoNetwork, call, db, refused, reset, sentEmails, emailOf, ANONYMOUS } from './harness';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

const song = await import('@/app/api/studio/songs/[id]/route');
const history = await import('@/app/api/studio/songs/[id]/history/route');
const suggestions = await import('@/app/api/studio/suggestions/route');
const suggestion = await import('@/app/api/studio/suggestions/[id]/route');

beforeEach(() => reset({
  Song: [{ id: 's1', slug: 'gloria', title: 'Glória', type: 'ACORDES', mainInstrument: 'ORGAO', moments: ['GLORIA'], tags: [], currentVersionId: 'v1' }],
  SongVersion: [{ id: 'v1', songId: 's1', sourceText: '[C]Glória\n#mic#', createdById: 1 }],
  SongRevision: [],
  SongSuggestion: [],
  UserModeration: [],
}));
afterEach(assertNoNetwork);

const params = { params: { id: 's1' } };
const SONG = '/api/studio/songs/s1';
const HISTORY = `${SONG}/history`;
const SUGGESTIONS = '/api/studio/suggestions';

const open = async () => (await call('reviewer', song.GET, SONG, params)).data;
const edit = (body: unknown) => ({ method: 'PUT', body, ...params });
const propose = (state: unknown, note = 'Gralha') => ({ method: 'POST', body: { songId: 's1', state, note } });
const decide = (id: string, body: unknown) => ({ method: 'POST', body, params: { id } });

test('only signed-in people open the Studio, and only staff publish', async () => {
  await refused(401, ANONYMOUS, song.GET, SONG, params);
  await refused(401, ANONYMOUS, history.GET, HISTORY, params);
  await refused(401, ANONYMOUS, suggestions.POST, SUGGESTIONS, propose({ title: 'X' }));
  for (const person of ['user', 'trusted'] as const) {
    assert.equal((await call(person, song.GET, SONG, params)).data.canPublish, false);
    await refused(403, person, song.PUT, SONG, edit({ title: 'X' }));
    await refused(403, person, history.POST, HISTORY, { method: 'POST', body: {}, ...params });
  }
});

test('an edit keeps the original and the new state, and leaves untouched text alone', async () => {
  const { hash } = await open();
  const result = await call('reviewer', song.PUT, SONG, edit({ title: 'Glória a Deus', expectedHash: hash, changeNote: 'Título' }));
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(db.tables.SongVersion[0].sourceText, '[C]Glória\n#mic#');
  assert.deepEqual(db.tables.SongRevision.map(row => [row.number, row.origin, row.editorId, row.snapshot.title]), [
    [1, 'original', 1, 'Glória'],
    [2, 'edit', 2, 'Glória a Deus'],
  ]);
});

test('saving over someone else’s change is refused', async () => {
  const { hash } = await open();
  await call('admin', song.PUT, SONG, edit({ title: 'Primeiro' }));
  await refused(409, 'reviewer', song.PUT, SONG, edit({ title: 'Segundo', expectedHash: hash }));
});

test('saving without changes records nothing', async () => {
  const { state, hash } = await open();
  await refused(200, 'reviewer', song.PUT, SONG, edit({ ...state, expectedHash: hash }));
});

test('an earlier version can be restored exactly', async () => {
  await call('reviewer', song.PUT, SONG, edit({ markdown: '[D]Outra' }));
  const list = (await call('user', history.GET, HISTORY, params)).data;
  const original = list.revisions.at(-1);
  assert.equal(original.editorName, 'user');
  assert.doesNotMatch(JSON.stringify(list), /@example/);
  const result = await call('reviewer', history.POST, HISTORY, { method: 'POST', body: { revisionId: original.id, expectedHash: list.song.hash }, ...params });
  assert.equal(result.status, 200, JSON.stringify(result.data));
  assert.equal(db.tables.SongVersion[0].sourceText, '[C]Glória\n#mic#');
  assert.equal(db.tables.SongRevision.at(-1)!.origin, 'restore');
});

test('a suggestion changes nothing until a reviewer accepts it', async () => {
  const created = await call('user', suggestions.POST, SUGGESTIONS, propose({ markdown: '[C]Glória a Deus', type: 'PARTITURA' }));
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const id = created.data.id;
  assert.equal(db.tables.SongVersion[0].sourceText, '[C]Glória\n#mic#');
  await refused(409, 'user', suggestions.POST, SUGGESTIONS, propose({ title: 'Outra' }));
  await refused(404, 'trusted', suggestion.GET, `${SUGGESTIONS}/${id}`, { params: { id } });
  await refused(403, 'user', suggestion.POST, `${SUGGESTIONS}/${id}`, decide(id, { action: 'accept' }));
  await refused(403, 'trusted', suggestion.POST, `${SUGGESTIONS}/${id}`, decide(id, { action: 'withdraw' }));

  // Someone else edits a different field meanwhile: both changes survive.
  await call('admin', song.PUT, SONG, edit({ title: 'Glória nova' }));
  const seen = (await call('reviewer', suggestion.GET, `${SUGGESTIONS}/${id}`, { params: { id } })).data;
  assert.deepEqual(seen.merge.conflicts, []);
  const accept = decide(id, { action: 'accept', expectedHash: seen.song.hash });
  assert.equal((await call('reviewer', suggestion.POST, `${SUGGESTIONS}/${id}`, accept)).status, 200);
  assert.equal(db.tables.Song[0].title, 'Glória nova');
  assert.equal(db.tables.Song[0].type, 'ACORDES');
  assert.equal(db.tables.SongVersion[0].sourceText, '[C]Glória a Deus');
  const revision = db.tables.SongRevision.at(-1)!;
  assert.deepEqual([revision.origin, revision.editorId, revision.approverId], ['suggestion', 1, 2]);
  await refused(409, 'reviewer', suggestion.POST, `${SUGGESTIONS}/${id}`, accept);
  assert.deepEqual(sentEmails.map(email => [email.to, email.subject]), [[emailOf('user'), 'A tua sugestão foi aprovada - Cantólico']]);
});

test('a conflicting suggestion is only published after correction', async () => {
  const { data } = await call('user', suggestions.POST, SUGGESTIONS, propose({ title: 'A minha' }));
  await call('admin', song.PUT, SONG, edit({ title: 'A deles' }));
  const { hash } = await open();
  const path = `${SUGGESTIONS}/${data.id}`;
  await refused(409, 'reviewer', suggestion.POST, path, decide(data.id, { action: 'accept', expectedHash: hash }));
  assert.equal(db.tables.SongSuggestion[0].status, 'PENDING');
  const corrected = decide(data.id, { action: 'accept', expectedHash: hash, state: { title: 'Ambas' } });
  assert.equal((await call('reviewer', suggestion.POST, path, corrected)).status, 200);
  assert.equal(db.tables.Song[0].title, 'Ambas');
});

test('rejection needs a reason; a failed acceptance reopens the suggestion', async () => {
  const { data } = await call('user', suggestions.POST, SUGGESTIONS, propose({ title: 'Nova' }));
  const path = `${SUGGESTIONS}/${data.id}`;
  await refused(400, 'reviewer', suggestion.POST, path, decide(data.id, { action: 'reject' }));
  const stale = decide(data.id, { action: 'accept', expectedHash: 'stale' });
  assert.equal((await call('reviewer', suggestion.POST, path, stale)).status, 409);
  assert.equal(db.tables.SongSuggestion[0].status, 'PENDING');
  assert.equal((await call('reviewer', suggestion.POST, path, decide(data.id, { action: 'reject', reviewNote: 'Já está certo' }))).status, 200);
  assert.deepEqual(sentEmails.map(email => email.subject), ['A tua sugestão não foi aprovada - Cantólico']);
});

test('before the migration, editing works and suggestions say they are unavailable', async () => {
  db.missing.add('SongRevision').add('SongSuggestion');
  assert.equal((await call('reviewer', song.PUT, SONG, edit({ title: 'Sem histórico' }))).status, 200);
  assert.equal(db.tables.Song[0].title, 'Sem histórico');
  assert.equal((await call('user', history.GET, HISTORY, params)).data.available, false);
  assert.equal((await call('user', suggestions.GET, SUGGESTIONS)).data.available, false);
  await refused(503, 'user', suggestions.POST, SUGGESTIONS, propose({ title: 'X' }));
});

test('the editor learns whether the current version has an uploaded recording', async () => {
  assert.equal((await open()).hasAudio, false);
  await db.from('SongFile').insert({ id: 'f1', songVersionId: 'v1', fileType: 'AUDIO' });
  assert.equal((await open()).hasAudio, true);
});
