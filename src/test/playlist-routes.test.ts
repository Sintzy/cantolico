import { assertNoNetwork, call, db, emailOf, refused, reset, ANONYMOUS, type Person } from './harness';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

const playlist = await import('@/app/api/playlists/[id]/route');
const songs = await import('@/app/api/playlists/[id]/songs/route');
const item = await import('@/app/api/playlists/[id]/items/[itemId]/route');
const reorder = await import('@/app/api/playlists/[id]/reorder/route');
const members = await import('@/app/api/playlists/[id]/members/route');
const member = await import('@/app/api/playlists/[id]/members/[memberId]/route');
const invites = await import('@/app/api/playlists/[id]/invites/[inviteId]/route');
const invite = await import('@/app/api/playlists/[id]/invite/route');

const membership = (id: string, person: Person, role: string, status: string) =>
  ({ id, playlistId: 'p1', userEmail: emailOf(person), role, status, invitedAt: '2026-11-30T00:00:00Z' });

beforeEach(() => reset({
  Playlist: [{ id: 'p1', userId: 4, name: 'Privada', visibility: 'PRIVATE', isPublic: false }],
  PlaylistMember: [
    membership('m-editor', 'editor', 'EDITOR', 'ACCEPTED'),
    membership('m-viewer', 'viewer', 'VIEWER', 'ACCEPTED'),
    membership('m-pending', 'pending', 'EDITOR', 'PENDING'),
  ],
  PlaylistItem: [
    { id: 'i1', playlistId: 'p1', songId: 's1', order: 1 },
    { id: 'i2', playlistId: 'p1', songId: 's2', order: 2 },
  ],
  Song: [{ id: 's1', slug: 'um' }, { id: 's2', slug: 'dois' }, { id: 's3', slug: 'tres' }],
  Star: [],
}));
afterEach(assertNoNetwork);

const at = (path: string, params: Record<string, string> = {}, method = 'GET', body?: unknown) =>
  ({ path: `/api/playlists/p1${path}`, options: { method, body, params: { id: 'p1', ...params } } });
const outsiders = ['user', 'reviewer', 'trusted', 'pending'] as const;

test('a private playlist is visible only to owner, administrators and accepted members', async () => {
  const { path, options } = at('');
  for (const person of [ANONYMOUS, ...outsiders, 'banned'] as const) await refused(403, person, playlist.GET, path, options);
  for (const person of ['owner', 'admin', 'superadmin', 'editor', 'viewer'] as const) {
    const result = await call(person, playlist.GET, path, options);
    assert.equal(result.status, 200, person);
    assert.equal(result.data.members.length, 3, person);
  }
});

test('a public playlist hides member addresses from outsiders', async () => {
  db.tables.Playlist[0].visibility = 'PUBLIC';
  const { path, options } = at('');
  for (const person of [ANONYMOUS, 'user', 'pending'] as const) {
    const result = await call(person, playlist.GET, path, options);
    assert.equal(result.status, 200);
    assert.equal(result.data.members, undefined);
  }
});

test('only the owner and accepted editors (and administrators) add songs', async () => {
  const { path, options } = at('/songs', {}, 'POST', { songId: 's3' });
  await refused(401, ANONYMOUS, songs.POST, path, options);
  for (const person of [...outsiders, 'viewer'] as const) await refused(403, person, songs.POST, path, options);
  for (const person of ['owner', 'editor', 'admin'] as const) {
    db.tables.PlaylistItem = db.tables.PlaylistItem.filter((row) => row.songId !== 's3');
    assert.equal((await call(person, songs.POST, path, options)).status, 201, person);
  }
});

test('item notes, removal and reorder need edit access', async () => {
  const note = at('/items/i1', { itemId: 'i1' }, 'PUT', { note: 'olá' });
  const remove = at('/items/i1', { itemId: 'i1' }, 'DELETE');
  const order = at('/reorder', {}, 'PUT', { items: [{ id: 'i1', order: 2 }, { id: 'i2', order: 1 }] });
  for (const [handler, request] of [[item.PUT, note], [item.DELETE, remove], [reorder.PUT, order]] as const) {
    await refused(401, ANONYMOUS, handler, request.path, request.options);
    for (const person of [...outsiders, 'viewer'] as const) await refused(403, person, handler, request.path, request.options);
  }
  assert.equal((await call('editor', item.PUT, note.path, note.options)).status, 200);
  assert.equal((await call('editor', reorder.PUT, order.path, order.options)).status, 200);
  assert.deepEqual(db.tables.PlaylistItem.map((row) => row.order), [2, 1]);
  assert.equal((await call('owner', item.DELETE, remove.path, remove.options)).status, 200);
  assert.deepEqual(db.tables.PlaylistItem.map((row) => [row.id, row.order]), [['i2', 1]]);
});

test('member management is for the owner and administrators', async () => {
  const list = at('/members');
  const removeByQuery = at('/members?memberId=m-pending', {}, 'DELETE');
  const removeById = at('/members/m-pending', { memberId: 'm-pending' }, 'DELETE');
  const cancel = at('/invites/m-pending', { inviteId: 'm-pending' }, 'DELETE');
  const send = at('/invite', {}, 'POST', { email: 'novo@example.test' });
  const routes = [[members.GET, list], [members.DELETE, removeByQuery], [member.DELETE, removeById], [invites.DELETE, cancel], [invite.POST, send]] as const;
  for (const [handler, request] of routes) {
    await refused(401, ANONYMOUS, handler, request.path, request.options);
    for (const person of [...outsiders, 'editor', 'viewer'] as const) await refused(403, person, handler, request.path, request.options);
  }
  assert.equal((await call('owner', members.GET, list.path, list.options)).status, 200);
  assert.equal((await call('admin', member.DELETE, removeById.path, removeById.options)).status, 200);
  assert.equal(db.tables.PlaylistMember.length, 2);
  assert.equal((await call('owner', invite.POST, send.path, send.options)).status, 200);
});

test('editing and deleting the playlist', async () => {
  const put = at('', {}, 'PUT', { name: 'Novo nome' });
  const patch = at('', {}, 'PATCH', { name: 'Outro' });
  const remove = at('', {}, 'DELETE');
  for (const [handler, request] of [[playlist.PUT, put], [playlist.PATCH, patch], [playlist.DELETE, remove]] as const) {
    await refused(401, ANONYMOUS, handler, request.path, request.options);
    for (const person of [...outsiders, 'editor', 'viewer'] as const) await refused(403, person, handler, request.path, request.options);
  }
  // PATCH is stricter than PUT: the owner only.
  await refused(403, 'admin', playlist.PATCH, patch.path, patch.options);
  assert.equal((await call('owner', playlist.PATCH, patch.path, patch.options)).status, 200);
  assert.equal((await call('admin', playlist.PUT, put.path, put.options)).status, 200);
  assert.equal((await call('owner', playlist.DELETE, remove.path, remove.options)).status, 200);
  assert.equal(db.tables.Playlist.length, 0);
});
