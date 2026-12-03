import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addChordAbove, insertChord, moveChord, parseSong, placementLines, removeChord, replaceChord, swapChord, syllables,
  type PlacementLine,
} from './index';

const lyric = (source: string, line: number) =>
  placementLines(source).find(item => item.line === line) as Extract<PlacementLine, { kind: 'lyric' }>;
const spot = (source: string, line: number, text: string) => lyric(source, line).spots.find(item => item.text === text)!;

test('splits Portuguese words into places for chords', () => {
  assert.deepEqual(['Comei', 'pastor', 'filho', 'Abre', 'carro', 'queira', 'Senhor', 'a'].map(word => syllables(word).join('-')),
    ['Co-mei', 'pas-tor', 'fi-lho', 'A-bre', 'car-ro', 'quei-ra', 'Se-nhor', 'a']);
});

test('places a chord on a syllable, keeping formatting around it', () => {
  const source = '**Comei do Pão,**';
  assert.equal(insertChord(source, 0, spot(source, 0, 'Co').offset, 'G'), '**[G]Comei do Pão,**');
  assert.equal(insertChord(source, 0, spot(source, 0, 'mei').offset, 'C'), '**Co[C]mei do Pão,**');
  assert.equal(insertChord(source, 0, spot(source, 0, '').offset, 'D'), '**Comei do Pão,[D]**');
  assert.equal(insertChord(source, 0, 2, 'not a chord'), source);
});

test('shows inline chords on their syllable and notes as notes', () => {
  const source = 'Gló[D]ria [Bis]';
  assert.deepEqual(lyric(source, 0).spots.map(item => [item.text, item.chords.map(chord => chord.name), Boolean(item.note)]),
    [['Gló', [], false], ['ria', ['D'], false], ['[Bis]', [], true], ['', [], false]]);
  // Clicking a syllable that already has a chord points before that chord.
  assert.equal(spot(source, 0, 'ria').offset, 3);
});

test('rows above the line are created, extended and read as part of that line', () => {
  const one = addChordAbove('Comei do Pão', 0, 'G');
  assert.equal(one, '[G]\nComei do Pão');
  const two = addChordAbove(one, 1, 'C');
  assert.equal(two, '[G][C]\nComei do Pão');
  assert.deepEqual(lyric(two, 1).above.map(chord => chord.name), ['G', 'C']);
  assert.equal(placementLines(two).length, 1);
  const [line] = parseSong(two).lines;
  assert.equal(line.kind, 'lyric');
});

test('a passage above is never taken over as the row of a line', () => {
  for (const source of ['[C] [G]\nletra', 'Intro: [C]\nletra']) {
    assert.deepEqual(lyric(source, 1).above, []);
    assert.equal(addChordAbove(source, 1, 'D'), source.replace('\n', '\n[D]\n'));
  }
});

test('changes, removes and reorders chords; an emptied row disappears', () => {
  const source = '[G][C]\nCo[D]mei';
  const [g, c] = lyric(source, 1).above;
  const d = spot(source, 1, 'mei').chords[0];
  assert.equal(replaceChord(source, d, 'Dm'), '[G][C]\nCo[Dm]mei');
  assert.equal(removeChord(source, d), '[G][C]\nComei');
  assert.equal(swapChord(source, c, -1), '[C][G]\nCo[D]mei');
  assert.equal(swapChord(source, g, -1), source);
  assert.equal(removeChord('[G]\nComei', lyric('[G]\nComei', 1).above[0]), 'Comei');
  assert.equal(removeChord('[C] [G] [D]', { line: 0, start: 4, end: 7, name: 'G' }), '[C] [D]');
});

test('moves chords between syllables, rows and lines', () => {
  const source = '[G]\nComei do [D]Pão';
  const g = lyric(source, 1).above[0];
  // From the row onto a syllable: the emptied row goes and the target line shifts up.
  assert.equal(moveChord(source, g, { line: 1, offset: 0 }), '[G]Comei do [D]Pão');
  const d = spot(source, 1, 'Pão').chords[0];
  assert.equal(moveChord(source, d, { line: 1, offset: 0 }), '[G]\n[D]Comei do Pão');
  assert.equal(moveChord(source, d, { line: 1, above: true }), '[G][D]\nComei do Pão');
  assert.equal(moveChord('[D]Comei do Pão', { line: 0, start: 0, end: 3, name: 'D' }, { line: 0, offset: 12 }), 'Comei do [D]Pão');
});
