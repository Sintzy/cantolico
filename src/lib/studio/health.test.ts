import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptySongForm } from '@/components/music/song-form';
import { songHealth } from './health';
import type { SongState } from './song-state';

const state = (patch: Partial<SongState> = {}): SongState => ({ ...emptySongForm(), keyOriginal: '', mediaUrl: '', ...patch });

test('a complete chord song passes every check', () => {
  const health = songHealth(state({
    type: 'ACORDES' as SongState['type'], markdown: '[G]O Senhor [D]é meu pastor', moments: ['ENTRADA'],
    keyOriginal: 'G', youtubeLink: 'https://youtu.be/x', author: 'Autor', tags: ['salmo'],
  }));
  assert.deepEqual(health.missing, []);
  assert.equal(health.score, 100);
});

test('what is missing is named, with the editor area that fixes it', () => {
  const health = songHealth(state({ type: 'ACORDES' as SongState['type'], markdown: 'O Senhor\n#mic#' }));
  assert.deepEqual(health.missing, ['format', 'chords', 'moments', 'key', 'listen', 'author', 'tags']);
  assert.equal(health.checks[0].hint, '1 ponto a rever');
  assert.equal(health.checks.find(check => check.id === 'listen')?.area, 'links');
  assert.equal(health.score, 0);
});

test('scores skip chord checks, and an attached audio file counts as a recording', () => {
  const health = songHealth(state({ type: 'PARTITURA' as SongState['type'], moments: ['FINAL'] }), { hasAudio: true });
  assert.deepEqual(health.checks.map(check => check.id), ['moments', 'listen', 'author', 'tags']);
  assert.equal(health.score, 50);
});
