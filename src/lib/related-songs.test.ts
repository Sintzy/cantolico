import assert from 'node:assert/strict';
import test from 'node:test';

import { relatedSongs } from './related-songs';
import type { IndexedSong } from './song-search';

const song = (id: string, lyrics: string): IndexedSong =>
  ({ id, title: id, slug: id, author: null, tags: [], moments: [], createdAt: null, lyrics });

const songs = [
  song('pastor', 'O Senhor é meu pastor\nleva-me a verdes prados'),
  song('copia', 'O Senhor é meu pastor\nleva-me a verdes prados'),
  song('prado', 'No verde prado o pastor descansa'),
  song('prado-2', 'No verde prado o pastor descansa'),
  song('senhor', 'Senhor, tende piedade'),
  song('coracao', 'Abre os nossos corações'),
  song('coracao-2', 'Meu coração é teu'),
  song('partitura', ''),
];
const ids = (id: string, limit?: number) => relatedSongs(songs, id, limit).map(related => related.id);

test('ranks by shared words, leaving out the song itself and its other versions', () => {
  assert.deepEqual(ids('pastor'), ['prado', 'senhor']);
});

test('singular and plural are the same word', () => {
  assert.deepEqual(ids('coracao'), ['coracao-2']);
});

test('suggests nothing without lyrics or for an unknown song', () => {
  assert.deepEqual(ids('partitura'), []);
  assert.deepEqual(ids('nada'), []);
});
