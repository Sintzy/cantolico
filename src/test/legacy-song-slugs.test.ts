import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import LEGACY from '@/lib/legacy-song-slugs.json';
import { assertNoNetwork, db, reset } from './harness';

const { getPublicSong } = await import('@/lib/data/songs');
const [old, id] = Object.entries(LEGACY)[0];

beforeEach(() => reset({ Song: [{ id, slug: 'endereco-novo', title: 'Cântico' }] }));
afterEach(assertNoNetwork);

test('an old address finds the song, which then redirects to its current one', async () => {
  assert.equal((await getPublicSong(old))?.slug, 'endereco-novo');
  assert.equal(await getPublicSong('nao-existe'), null);
  assert.equal(await getPublicSong('constructor'), null);
});

test('a song that uses the address today wins over the old mapping', async () => {
  db.tables.Song.push({ id: 'outra', slug: old, title: 'Outra' });
  assert.equal((await getPublicSong(old))?.id, 'outra');
});
