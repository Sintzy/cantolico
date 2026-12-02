import assert from 'node:assert/strict';
import test from 'node:test';

import { explainLine, highlightLine, suggestChords } from './editor';

test('highlighting never changes the text', () => {
  for (const line of ['', 'Intro: [C] [G]', '**[Am]Santo** [Bis]', '#mic#', 'Refrão:', 'a [x b', '  **Ponte:** [D]']) {
    assert.equal(highlightLine(line).map(piece => piece.text).join(''), line, line);
  }
  assert.deepEqual(highlightLine('[C]a[Bis]').map(piece => piece.kind), ['chord', 'text', 'annotation']);
});

test('explains the three chord syntaxes', () => {
  const song = '[G][D]\nO Senhor\n[C] [G]\n[G]Meu [D]Deus\n[Am]';
  assert.match(explainLine(song, 0), /juntos/);
  assert.match(explainLine(song, 2), /Passagem/);
  assert.match(explainLine(song, 3), /posição exata/);
  assert.match(explainLine(song, 4), /sem letra/);
  assert.match(explainLine(song, 1), /sem acordes/);
});

test('suggests diatonic chords for the song key', () => {
  assert.deepEqual(suggestChords('[D]x [A]y').inKey, ['D', 'Em', 'F#m', 'G', 'A', 'Bm', 'C#dim']);
  assert.deepEqual(suggestChords('[Em]x').inKey, ['Em', 'F#dim', 'G', 'Am', 'Bm', 'C', 'D']);
  assert.deepEqual(suggestChords('[F]x').inKey.slice(0, 4), ['F', 'Gm', 'Am', 'Bb']);
  assert.deepEqual(suggestChords('[G]x [D]y').used, ['G', 'D']);
});
