import assert from 'node:assert/strict';
import test from 'node:test';
import { PublishError, publishSubmission, songIdForSubmission } from './song-publishing';

const submissionId = '0b8f3a52-1c1e-4f5a-9d0e-3c2b1a098765';
const pdf = Uint8Array.from([...Buffer.from('%PDF-1.7'), ...Array<number>(16).fill(0)]);

/** A tiny in-memory stand-in for the parts of supabase-js that publishing uses. */
function fakeDb({ failFileInsert = false } = {}) {
  const tables: Record<string, any[]> = {
    SongSubmission: [{
      id: submissionId, status: 'PENDING', title: 'Glória', author: 'Autor', type: 'ACORDES',
      mainInstrument: 'ORGAO', capo: 2, moment: ['GLORIA'], tags: ['natal'], submitterId: 7,
      tempText: '#mic#\n[C]Glória',
    }],
    Song: [], SongVersion: [], SongFile: [],
  };
  const objects = new Map<string, Uint8Array>([[`songs/${submissionId}/sheet.pdf`, pdf]]);
  const from = (table: string) => {
    const filters: Array<(row: any) => boolean> = [];
    let action: 'select' | 'update' | 'delete' = 'select';
    let patch: any;
    const run = () => {
      const rows = tables[table].filter((row) => filters.every((filter) => filter(row)));
      if (action === 'update') rows.forEach((row) => Object.assign(row, patch));
      if (action === 'delete') tables[table] = tables[table].filter((row) => !rows.includes(row));
      return { data: rows.map((row) => ({ ...row })), error: null };
    };
    const query: any = {
      select: () => query,
      limit: () => query,
      eq: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return query; },
      in: (column: string, values: unknown[]) => { filters.push((row) => values.includes(row[column])); return query; },
      update: (value: unknown) => { action = 'update'; patch = value; return query; },
      delete: () => { action = 'delete'; return query; },
      insert: async (row: any) => {
        if (failFileInsert && table === 'SongFile') return { error: { message: 'insert failed' } };
        tables[table].push({ ...row });
        return { error: null };
      },
      maybeSingle: async () => { const result = run(); return { data: result.data[0] ?? null, error: null }; },
      // Mimics the awaitable Supabase query builder.
      // eslint-disable-next-line unicorn/no-thenable
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
    };
    return query;
  };
  const bucket = {
    list: async (folder: string) => ({
      data: [...objects.keys()].filter((key) => key.startsWith(`${folder}/`)).map((key) => ({ name: key.slice(folder.length + 1) })),
      error: null,
    }),
    download: async (key: string) => ({ data: new Blob([objects.get(key)!.slice().buffer as ArrayBuffer]), error: null }),
    upload: async (key: string, body: Uint8Array) => { objects.set(key, body); return { error: null }; },
    remove: async (keys: string[]) => { keys.forEach((key) => objects.delete(key)); return { error: null }; },
  };
  return { db: { from, storage: { from: () => bucket } } as any, tables, objects };
}

test('publishes once, keeping author, capo and files', async () => {
  const { db, tables } = fakeDb();
  const results = await Promise.allSettled([
    publishSubmission(db, { submissionId, reviewerId: 1 }),
    publishSubmission(db, { submissionId, reviewerId: 2 }),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const rejected = results.find((result) => result.status === 'rejected') as PromiseRejectedResult;
  assert.ok(rejected.reason instanceof PublishError);
  assert.equal(rejected.reason.status, 409);
  assert.equal(tables.Song.length, 1);
  assert.equal(tables.Song[0].id, songIdForSubmission(submissionId));
  assert.equal(tables.Song[0].slug, 'gloria');
  assert.equal(tables.Song[0].author, 'Autor');
  assert.equal(tables.Song[0].capo, 2);
  assert.equal(tables.SongVersion[0].sourceText, '[C]Glória');
  assert.equal(tables.SongVersion[0].lyricsPlain, 'Glória');
  assert.equal(tables.SongFile.length, 1);
  assert.equal(tables.SongSubmission[0].status, 'APPROVED');
});

test('a partial failure removes what was created and reopens the submission', async () => {
  const { db, tables, objects } = fakeDb({ failFileInsert: true });
  await assert.rejects(publishSubmission(db, { submissionId, reviewerId: 1 }), /insert failed/);
  assert.equal(tables.Song.length, 0);
  assert.equal(tables.SongVersion.length, 0);
  assert.equal(objects.size, 1);
  assert.equal(tables.SongSubmission[0].status, 'PENDING');
});

test('imported submissions keep their older ids and can be published', async () => {
  const { db, tables, objects } = fakeDb();
  const imported = 'cmer1jykk000lmals8bh1c86k';
  tables.SongSubmission[0].id = imported;
  objects.clear();
  await publishSubmission(db, { submissionId: imported, reviewerId: 1 });
  assert.equal(tables.Song[0].id, songIdForSubmission(imported));
  assert.equal(tables.SongSubmission[0].status, 'APPROVED');
});

test('an id that could leave its storage folder is refused', async () => {
  const { db } = fakeDb();
  await assert.rejects(publishSubmission(db, { submissionId: '../songs', reviewerId: 1 }), PublishError);
});

test('invalid edits are refused before the submission is claimed', async () => {
  const { db, tables } = fakeDb();
  await assert.rejects(publishSubmission(db, { submissionId, reviewerId: 1, overrides: { title: ' ' } }), PublishError);
  assert.equal(tables.SongSubmission[0].status, 'PENDING');
});
