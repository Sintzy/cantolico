import assert from 'node:assert/strict';
import test from 'node:test';

import { searchSongs, type IndexedSong } from './song-search';

const song = (id: string, title: string, lyrics: string, extra: Partial<IndexedSong> = {}): IndexedSong =>
  ({ id, title, slug: id, author: null, tags: [], moments: [], createdAt: null, lyrics, ...extra });

const songs = [
  song('a', 'Vede Senhor', 'Vêde, Senhor, quanta gente\nnunca ouviu falar de vós', { moments: ['OFERTORIO'], createdAt: '2025-01-01' }),
  song('b', 'Pão da Vida', 'Eu sou o pão vivo\nque desceu do céu', { author: 'Padre Exemplo', tags: ['comunhão'], createdAt: '2026-01-01' }),
  song('c', 'Senhor, tende piedade', 'Senhor, tende piedade de nós', { moments: ['ATO_PENITENCIAL'] }),
];
const ids = (query: string, options?: { moment?: string }) => searchSongs(songs, query, options).map(result => result.id);

test('titles beat lyrics, whatever the accents and punctuation', () => {
  assert.deepEqual(ids('senhor'), ['c', 'a']);
  assert.deepEqual(ids('pao da vida'), ['b']);
});

test('a lyric phrase is found, also across lines, and shown as written', () => {
  const [result] = searchSongs(songs, 'quanta gente nunca');
  assert.equal(result.id, 'a');
  assert.deepEqual(result.snippet, { before: 'Vêde, Senhor, ', match: 'quanta gente', after: '' });
  assert.equal(searchSongs(songs, 'o pao vi')[0].snippet?.match, 'o pão vi');
});

test('words may be spread over author, tags and lyrics', () => {
  assert.deepEqual(ids('exemplo céu'), ['b']);
  assert.deepEqual(ids('comunhao'), ['b']);
});

test('small typos in a title still find it', () => {
  assert.deepEqual(ids('vede senhir'), ['a']);
  assert.deepEqual(ids('zzzzzz'), []);
});

test('the moment lifts its songs, and filters when there is no query', () => {
  assert.deepEqual(ids('senhor', { moment: 'OFERTORIO' }), ['c', 'a']);
  assert.deepEqual(ids('nos', { moment: 'ATO_PENITENCIAL' })[0], 'c');
  assert.deepEqual(ids('', { moment: 'OFERTORIO' }), ['a']);
  assert.deepEqual(ids(''), ['b', 'a', 'c']);
});

test('lyrics are never sent back whole', () => {
  assert.ok(!('lyrics' in searchSongs(songs, 'senhor')[0]));
});
