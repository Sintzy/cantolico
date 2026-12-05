import { ANONYMOUS, assertNoNetwork, call, db, refused, reset } from './harness';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

const editor = await import('@/app/api/masses/[id]/live/route');
const follower = await import('@/app/api/live/[token]/route');
const { getFollowedMass, LIVE_MAX_AGE_MS } = await import('@/lib/data/mass-live');

beforeEach(() => reset({
  Mass: [{
    id: 'm1', userId: 4, name: 'Domingo', visibility: 'PRIVATE',
    MassItem: [
      { id: 'i2', moment: 'FINAL', order: 0, note: 'segredo', Song: { title: 'Fim', SongVersion: { sourceText: 'la' } } },
      { id: 'i1', moment: 'ENTRADA', order: 0, Song: { title: 'Início', SongVersion: [{ sourceText: '[C]lá' }] } },
    ],
  }],
  MassMember: [],
  MassItem: [{ id: 'i1', massId: 'm1' }, { id: 'i2', massId: 'm1' }, { id: 'x1', massId: 'other' }],
  MassLive: [],
}));
afterEach(assertNoNetwork);

const params = { id: 'm1' };
const path = '/api/masses/m1/live';
const send = (method: 'POST' | 'PUT', itemId: string) => ({ method, body: { itemId }, params });
const follow = (token: string) =>
  call(ANONYMOUS, follower.GET, `/api/live/${token}`, { params: { token } });

test('only an editor of the mass drives it, with a song of that mass', async () => {
  await refused(401, ANONYMOUS, editor.POST, path, send('POST', 'i1'));
  await refused(403, 'user', editor.POST, path, send('POST', 'i1'));
  await refused(400, 'owner', editor.POST, path, send('POST', 'x1'));
});

test('followers see the current song until following is turned off', async () => {
  const started = await call('owner', editor.POST, path, send('POST', 'i1'));
  const { token } = started.data.live;
  assert.equal((await follow(token)).data.itemId, 'i1');

  await call('owner', editor.PUT, path, send('PUT', 'i2'));
  assert.equal((await follow(token)).data.itemId, 'i2');

  await call('owner', editor.DELETE, path, { method: 'DELETE', params });
  assert.equal((await follow(token)).status, 404);
  assert.equal((await call('owner', editor.PUT, path, send('PUT', 'i1'))).status, 404);

  const again = await call('owner', editor.POST, path, send('POST', 'i1'));
  assert.notEqual(again.data.live.token, token);
});

test('a forgotten session expires, and a missing table is reported', async () => {
  const { data } = await call('owner', editor.POST, path, send('POST', 'i1'));
  db.tables.MassLive[0].updatedAt = new Date(Date.now() - LIVE_MAX_AGE_MS - 1000).toISOString();
  assert.equal((await follow(data.live.token)).status, 404);

  db.missing.add('MassLive');
  assert.equal((await call('owner', editor.GET, path, { params })).status, 503);
  assert.equal((await follow(data.live.token)).status, 404);
});

test('followers get titles and lyrics in order, never the notes', async () => {
  const mass = await getFollowedMass('m1');
  assert.deepEqual(mass!.songs.map((song) => [song.id, song.source]), [['i1', '[C]lá'], ['i2', 'la']]);
  assert.ok(!JSON.stringify(mass).includes('segredo'));
});
