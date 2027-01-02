import { assertNoNetwork, call, db, refused, reset, sentEmails, ANONYMOUS } from './harness';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

const approve = await import('@/app/api/admin/submission/[id]/approve/route');
const reject = await import('@/app/api/admin/submission/[id]/reject/route');
const detail = await import('@/app/api/admin/submission/[id]/route');
const list = await import('@/app/api/admin/submissions/route');
const files = await import('@/app/api/admin/submission/[id]/files/route');
const studioSong = await import('@/app/api/studio/songs/[id]/route');
const adminSongs = await import('@/app/api/admin/music/route');

const ID = '0b8f3a52-1c1e-4f5a-9d0e-3c2b1a098765';
const submission = (submitterId: number) => ({
  id: ID, status: 'PENDING', title: 'Glória', type: 'ACORDES', mainInstrument: 'ORGAO', moment: ['GLORIA'], tags: [],
  submitterId, tempText: '[C]Glória', submitter: { id: submitterId, name: 'Autor', email: 'autor@example.test' },
});

beforeEach(() => reset({ SongSubmission: [submission(1)], Song: [], SongVersion: [], SongFile: [], UserModeration: [] }));
afterEach(assertNoNetwork);

const params = { id: ID };
const notStaff = [ANONYMOUS, 'user', 'trusted', 'owner', 'banned'] as const;
const approvals = [
  ['approve', approve.POST, { method: 'POST', body: { title: 'Glória', instrument: 'ORGAO', moments: ['GLORIA'] }, params }],
] as const;

for (const [name, handler, options] of approvals) {
  const path = `/api/admin/submission/${ID}/${name}`;

  test(`${name}: only reviewers and administrators`, async () => {
    for (const person of notStaff) await refused(403, person, handler, path, options);
  });

  for (const person of ['reviewer', 'admin', 'superadmin'] as const) {
    test(`${name}: ${person} publishes once`, async () => {
      const result = await call(person, handler, path, options);
      assert.equal(result.status, 200, JSON.stringify(result.data));
      assert.equal(db.tables.SongSubmission[0].status, 'APPROVED');
      assert.equal(db.tables.Song.length, 1);
      assert.equal(sentEmails.length, 1);
      assert.equal((await call(person, handler, path, options)).status, 409);
      assert.equal(db.tables.Song.length, 1);
    });
  }

  test(`${name}: a reviewer may approve their own submission`, async () => {
    db.tables.SongSubmission = [submission(2)];
    assert.equal((await call('reviewer', handler, path, options)).status, 200);
  });
}

test('rejection needs a reviewer and a reason, and happens once', async () => {
  const path = `/api/admin/submission/${ID}/reject`;
  const options = { method: 'POST', body: { rejectionReason: 'Duplicada' }, params };
  for (const person of notStaff) await refused(403, person, reject.POST, path, options);
  await refused(400, 'reviewer', reject.POST, path, { ...options, body: { rejectionReason: ' ' } });
  assert.equal((await call('reviewer', reject.POST, path, options)).status, 200);
  assert.equal(db.tables.SongSubmission[0].status, 'REJECTED');
  assert.equal(db.tables.SongSubmission[0].reviewerId, 2);
  await refused(400, 'admin', reject.POST, path, options);
});

test('submission reading and file uploads are for staff', async () => {
  for (const person of notStaff) {
    await refused(403, person, detail.GET, `/api/admin/submission/${ID}`, { params });
    await refused(403, person, list.GET, '/api/admin/submissions');
    await refused(401, person, files.GET, `/api/admin/submission/${ID}/files`, { params });
    await refused(401, person, files.POST, `/api/admin/submission/${ID}/files`, { method: 'POST', params });
  }
  // Past the guard, an empty request is a bad request rather than unauthorised.
  const form = { method: 'POST', params, headers: { 'content-type': 'multipart/form-data; boundary=x' }, rawBody: '--x--\r\n' };
  assert.equal((await call('reviewer', files.POST, `/api/admin/submission/${ID}/files`, form)).status, 400);
  assert.equal((await call('reviewer', detail.GET, `/api/admin/submission/${ID}`, { params })).status, 200);
  assert.equal((await call('reviewer', list.GET, '/api/admin/submissions')).status, 200);
});

test('imported submissions with older ids open for review and can be rejected', async () => {
  const id = 'cmer1jykk000lmals8bh1c86k';
  db.tables.SongSubmission = [{ ...submission(1), id }];
  const older = { id };
  assert.equal((await call('reviewer', detail.GET, `/api/admin/submission/${id}`, { params: older })).status, 200);
  assert.equal((await call('reviewer', files.GET, `/api/admin/submission/${id}/files`, { params: older })).status, 200);
  const body = { rejectionReason: 'Repetida' };
  assert.equal((await call('reviewer', reject.POST, `/api/admin/submission/${id}/reject`, { method: 'POST', params: older, body })).status, 200);
});

test('published songs are edited by staff and deleted by staff only', async () => {
  db.tables.Song = [{ id: 's1', slug: 'gloria', title: 'Glória', currentVersionId: 'v1', moments: [], mainInstrument: 'ORGAO' }];
  db.tables.SongVersion = [{ id: 'v1', songId: 's1' }];
  db.tables.MassItem = [{ id: 'i1', songId: 's1' }];
  const edit = { method: 'PUT', body: { title: 'Glória nova', moments: ['GLORIA'] }, params: { id: 's1' } };
  const remove = { method: 'DELETE', body: { songId: 's1' } };
  for (const person of notStaff) {
    await refused(person ? 403 : 401, person, studioSong.PUT, '/api/studio/songs/s1', edit);
    await refused(401, person, adminSongs.DELETE, '/api/admin/music', remove);
  }
  assert.equal((await call('reviewer', studioSong.PUT, '/api/studio/songs/s1', edit)).status, 200);
  assert.equal(db.tables.Song[0].title, 'Glória nova');
  assert.equal(db.tables.Song[0].slug, 'gloria');
  // A song used in a mass is never removed from this screen.
  await refused(409, 'reviewer', adminSongs.DELETE, '/api/admin/music', remove);
  db.tables.MassItem = [];
  assert.equal((await call('reviewer', adminSongs.DELETE, '/api/admin/music', remove)).status, 200);
  assert.equal(db.tables.Song.length, 0);
});
