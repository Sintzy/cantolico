import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyLegacyFixes, detectKey, extractChords, formatKeyLabel, isChord, normalizeSongSource, parseSong, proposeGroupedRows, proposeLegacyFixes, savedLyrics,
  renderSongHtml, toLyricsText, transposeChord, transposeKey, transposeSource,
} from './index';

const kinds = (source: string) => parseSong(source).lines.map(line => line.kind);
const codes = (source: string) => parseSong(source).warnings.map(warning => warning.code);
const names = (items: Array<{ kind: string; chord?: { raw: string } }>) =>
  items.filter(item => item.chord).map(item => item.chord!.raw);
const render = (source: string) => renderSongHtml(source);

// ---- the three syntaxes ----------------------------------------------------

test('consecutive chords belong to the following lyric line without positions', () => {
  const [line] = parseSong('[G][D][Em][C]\nO Senhor é meu pastor').lines;
  assert.equal(line.kind, 'lyric');
  if (line.kind !== 'lyric') return;
  assert.deepEqual(names(line.group!), ['G', 'D', 'Em', 'C']);
  assert.equal(line.segments.length, 1);
  assert.equal(line.segments[0].chord, undefined);
});

test('inline chords keep their exact position, including inside words', () => {
  const [line] = parseSong('[G]O Senhor [D]é meu [Em]pas[C]tor').lines;
  assert.equal(line.kind, 'lyric');
  if (line.kind !== 'lyric') return;
  assert.equal(line.group, undefined);
  assert.deepEqual(
    line.segments.map(segment => [segment.chord?.raw, segment.spans.map(span => span.text).join('')]),
    [['G', 'O Senhor '], ['D', 'é meu '], ['Em', 'pas'], ['C', 'tor']],
  );
});

test('space-separated chords are an independent passage, not tied to lyrics', () => {
  assert.deepEqual(kinds('[C] [G] [E]\nGlória a Deus'), ['passage', 'lyric']);
  const [, lyric] = parseSong('[C] [G] [E]\nGlória a Deus').lines;
  assert.equal(lyric.kind === 'lyric' && lyric.group, undefined);
});

test('all three syntaxes coexist in one song', () => {
  const song = 'Intro:\n[C] [G] [Am] [F]\n\n[G][D][Em][C]\nO Senhor é meu pastor\n[G]Nada me [D]faltará\n\n[F] [G] [C]';
  assert.deepEqual(kinds(song), ['section', 'passage', 'blank', 'lyric', 'lyric', 'blank', 'passage']);
  assert.deepEqual(codes(song), []);
});

test('a grouped row with inline chords below keeps both', () => {
  const [line] = parseSong('[C][G]\nCan[Am]to').lines;
  assert.ok(line.kind === 'lyric' && line.group && line.segments.some(segment => segment.chord));
});

test('a single chord above a lyric attaches to it; alone it is a passage', () => {
  assert.deepEqual(kinds('[C]\nCanto'), ['lyric']);
  assert.deepEqual(kinds('[C]\n\nCanto'), ['passage', 'blank', 'lyric']);
});

test('section label on the same line as chords', () => {
  const [line] = parseSong('Intro: [C] [G]\n').lines;
  assert.ok(line.kind === 'passage' && line.label === 'Intro:');
});

test('repetition marks and parentheses stay on chord rows', () => {
  const [line] = parseSong('([C] [G]) 2x').lines;
  assert.equal(line.kind, 'passage');
  assert.match(render('([C] [G]) [Bis]'), /chord-passage.*\(.*C.*G.*\).*\[Bis\]/);
});

// ---- grammar ----------------------------------------------------------------

test('recognises extended, slash and accidental chords', () => {
  for (const chord of ['C', 'F#m', 'Bb', 'Am7', 'Cmaj7', 'C7M', 'Bm7b5', 'Bm7(b5)', 'Dsus4', 'A7sus4', 'Gadd9',
    'C(add9)', 'Am(maj7)', 'E7(b9)', 'Dm7(9)', 'F#m7(11)', 'C6/9', 'Cmaj7#11', 'C°', 'Bø', 'Cdim', 'Caug', 'G+',
    'D/F#', 'Am/G', 'Gm7/C', 'Eb/Bb', 'F♯m', 'Csus', 'D4', 'C7+']) {
    assert.ok(isChord(chord), chord);
  }
});

test('annotations and plain words are not chords', () => {
  for (const word of ['Bis', 'Coro', 'Refrão', 'Ave', 'Amen', 'Bom dia', 'Do', 'Dó', 'c', 'am', '2x', 'Fim', 'Solo']) {
    assert.ok(!isChord(word), word);
  }
  const html = render('Santo [Bis]\n[Coro]');
  assert.match(html, /<span class="annotation">\[Bis\]<\/span>/);
  assert.doesNotMatch(html, /class="ch"/);
});

test('unbracketed text is never treated as chords', () => {
  assert.deepEqual(extractChords('C G Am F\nE Deus disse'), []);
  assert.deepEqual(codes('C    G    Am\nletra'), ['unbracketed-chords']);
  assert.deepEqual(codes('E a Deus'), []);
});

// ---- formatting -------------------------------------------------------------

test('bold survives chords and spans a whole chorus', () => {
  assert.match(render('**Gló[D]ria**'), /<strong>Gló<\/strong>.*<strong>ria<\/strong>/);
  const chorus = render('**Santo, santo\n[C]Senhor Deus**');
  assert.equal(chorus.match(/<strong>/g)?.length, 2);
  assert.doesNotMatch(chorus, /\*\*/);
});

test('bold opened on a grouped chord row applies to the lyric', () => {
  const html = render('**[C][G]\nSanto**');
  assert.match(html, /<strong>Santo<\/strong>/);
  assert.doesNotMatch(html, /\*\*/);
});

test('italic markers inside words stay literal', () => {
  assert.match(render('snake_case e 2*3*4'), /snake_case e 2\*3\*4/);
  assert.match(render('_suave_'), /<em>suave<\/em>/);
});

test('unclosed brackets stay as text and are flagged', () => {
  assert.match(render('Olá [C amigo'), /Olá \[C amigo/);
  assert.deepEqual(codes('Olá [C amigo'), ['unclosed-bracket']);
});

// ---- legacy -----------------------------------------------------------------

test('#mic# is recognised, ignored and removed on normalisation', () => {
  const legacy = '#mic#\n[C]Deus está [Am]aqui';
  assert.deepEqual(kinds(legacy), ['lyric']);
  assert.deepEqual(codes(legacy), ['legacy-marker']);
  assert.equal(normalizeSongSource(legacy), '[C]Deus está [Am]aqui');
  assert.doesNotMatch(render(legacy), /mic/);
});

test('ambiguous legacy layouts keep their content and are flagged', () => {
  assert.deepEqual(codes('[C]    [G]\nCanto'), ['spaced-chords-above-lyric']);
  assert.deepEqual(codes('Intro:\n[C][G]\nCanto'), ['grouped-chords-after-instrumental-label']);
  assert.deepEqual(codes('[C][G] [Am]'), ['mixed-chord-spacing']);
  assert.deepEqual(codes('[C][G]\n\nCanto'), ['grouped-chords-without-lyric']);
  assert.deepEqual(codes('[am]Canto'), ['unknown-chord']);
});

// ---- transposition ----------------------------------------------------------

test('transposes every chord in all three syntaxes and leaves text alone', () => {
  assert.equal(
    transposeSource('[C] [G]\n\n[C][F]\nMi[C]nha [Bis]\n', 2),
    '[D] [A]\n\n[D][G]\nMi[D]nha [Bis]\n',
  );
});

test('transposes slash-chord bass notes', () => {
  assert.equal(transposeChord('D/F#', 2), 'E/G#');
  assert.equal(transposeSource('[Am] [Am/G]', 1), '[Bbm] [Bbm/Ab]');
});

test('whole octaves and invalid shifts return the original spelling', () => {
  for (const shift of [0, 12, -12, 24, Number.NaN, 0.5]) {
    assert.equal(transposeSource('[Eb] [Db/F]', shift), '[Eb] [Db/F]');
  }
  assert.equal(transposeKey('Eb', 0), 'Eb');
});

test('spells accidentals for the destination key and keeps flat songs flat', () => {
  assert.equal(transposeSource('[Eb] [Ab] [Bb] [Cm]', -2), '[Db] [Gb] [Ab] [Bbm]');
  assert.equal(transposeSource('[F] [Bb] [C]', -2), '[Eb] [Ab] [Bb]');
  assert.equal(transposeSource('[D] [G] [A]', 2), '[E] [A] [B]');
  assert.equal(transposeSource('[E] [B7] [C#m]', 1), '[F] [C7] [Dm]');
  // F#/Gb has no obvious winner: follow how the song was written.
  assert.equal(transposeSource('[C] [Eb]', 6), '[Gb] [A]');
});

test('handles shifts beyond an octave', () => {
  assert.equal(transposeChord('C', -13), 'B');
  assert.equal(transposeChord('Cmaj7', 14), 'Dmaj7');
});

test('accepts enharmonic spellings as input', () => {
  assert.equal(transposeChord('Cb', 1), 'C');
  assert.equal(transposeChord('E#', 1), 'F#');
});

test('key detection and Portuguese labels', () => {
  assert.equal(detectKey('[Coro]\n[D]'), 'D');
  assert.equal(detectKey('sem acordes'), null);
  assert.equal(formatKeyLabel(transposeKey('A', 1)), 'Bb (Sib)');
  assert.equal(formatKeyLabel(null), 'Sem tom');
});

// ---- output -----------------------------------------------------------------

test('escapes user HTML in every position', () => {
  const song = '<img src=x onerror=1> [C]<script>\n[C"><svg>]\n[C][G]\n<b>x</b>\nIntro: [C] <i>\n**<u onclick=1>**';
  for (const showChords of [true, false]) {
    assert.doesNotMatch(renderSongHtml(song, { showChords }), /<img|<script|<svg|<b>x|<u onclick/);
  }
});

test('hiding chords keeps every lyric line and drops chord rows', () => {
  const html = renderSongHtml('Intro:\n[C] [G]\n\n[C][G]\nAleluia\nAmém [Bis]\nDeus Eterno', { showChords: false });
  for (const line of ['Aleluia', 'Deus Eterno']) assert.ok(html.includes(`<p class="lyric">${line}</p>`));
  assert.doesNotMatch(html, /class="ch"|Intro/);
});

test('lyrics text has no chords or markers', () => {
  assert.equal(toLyricsText('**Gló[D]ria**', { keepBold: true }), '**Glória**');
  assert.equal(toLyricsText('#mic#\nIntro:\n[C] [G]\n\n**Gló[D]ria**\n[C][G]\na Deus [Bis]'), 'Glória\na Deus [Bis]');
});

test('proposes grouped rows only where a spaced row sits above a lyric', () => {
  const legacy = '[C]   [G]\nCanto\n\n[Am] [F]\n\nIntro:\n[C] [G]\nletra\n[D] [Bis]\nfim';
  const proposal = proposeGroupedRows(legacy);
  assert.equal(proposal.source, '[C][G]\nCanto\n\n[Am] [F]\n\nIntro:\n[C] [G]\nletra\n[D] [Bis]\nfim');
  assert.deepEqual(proposal.lines, [1]);
  assert.deepEqual(proposeGroupedRows('[C][G]\nCanto'), { source: '[C][G]\nCanto', lines: [] });
});

// ---- legacy layouts as stored today (pinned before the one-click fixes) ----

const COMEI = '[C][Am][D][G]\n\n[G][C][Am][D]\n**Comei do Pão, bebei do vinho,**';
const SPACED = '[Am] [G] [Am] [G]\nCanto aleluia ao Senhor';
const INTRO_NO_BLANK = 'Intro:\n[G][D][G][D]\nSenhor, sois o meu Deus';

test('pinned: a grouped row followed by a blank is shown as a passage (introduction)', () => {
  assert.deepEqual(kinds(COMEI), ['passage', 'blank', 'lyric']);
  assert.deepEqual(codes(COMEI), ['grouped-chords-without-lyric']);
});

test('pinned: a spaced row above a lyric is shown as a passage and flagged', () => {
  assert.deepEqual(kinds(SPACED), ['passage', 'lyric']);
  assert.deepEqual(codes(SPACED), ['spaced-chords-above-lyric']);
});

test('pinned: a grouped row after "Intro:" with no blank is attached to the lyric and flagged', () => {
  assert.deepEqual(kinds(INTRO_NO_BLANK), ['section', 'lyric']);
  assert.deepEqual(codes(INTRO_NO_BLANK), ['grouped-chords-after-instrumental-label']);
});

test('legacy fixes keep introductions and only join rows that sit on a lyric', () => {
  const fix = (source: string) => applyLegacyFixes(source, proposeLegacyFixes(source));
  // "Comei do pão": the opening row is an introduction; it stays a passage.
  assert.equal(fix(COMEI), '[C] [Am] [D] [G]\n\n[G][C][Am][D]\n**Comei do Pão, bebei do vinho,**');
  assert.deepEqual(kinds(fix(COMEI)), kinds(COMEI));
  assert.deepEqual(codes(fix(COMEI)), []);
  // A spaced row on a lyric belongs to it.
  assert.equal(fix(SPACED), '[Am][G][Am][G]\nCanto aleluia ao Senhor');
  assert.deepEqual(kinds(fix(SPACED)), ['lyric']);
  // Chords right after "Intro:" become the introduction, not the lyric's chords.
  assert.equal(fix(INTRO_NO_BLANK), 'Intro:\n[G] [D] [G] [D]\nSenhor, sois o meu Deus');
  assert.deepEqual(kinds(fix(INTRO_NO_BLANK)), ['section', 'passage', 'lyric']);
  // Labelled spaced introduction above a lyric, and rows with non-chords, are untouched.
  assert.deepEqual(proposeLegacyFixes('Intro:\n[C] [G]\nletra\n[D] [Bis]\nfim'), []);
  // A row with mixed spacing on a lyric is still that line's chords.
  assert.equal(fix('[Bm][G] [D][A]\nSanto'), '[Bm][G][D][A]\nSanto');
  assert.equal(fix('[Bm][G] [D][A]\n\nSanto'), '[Bm] [G] [D] [A]\n\nSanto');
  // Parenthesised chords are left for a person to decide.
  assert.deepEqual(proposeLegacyFixes('[G][A] ([F#m])\nSenhora'), []);
  // The marker goes; a marker-only line disappears.
  assert.equal(fix('#mic#\n[C]Glória #mic#a Deus'), '[C]Glória a Deus');
});

test('legacy fixes apply only the ones accepted, and only to unchanged lines', () => {
  const source = `${COMEI}\n\n${SPACED}`;
  const fixes = proposeLegacyFixes(source);
  assert.deepEqual(fixes.map(f => [f.line, f.kind]), [[1, 'separate-passage'], [6, 'attach-row']]);
  assert.equal(applyLegacyFixes(source, [fixes[1]]).split('\n')[0], '[C][Am][D][G]');
  assert.equal(applyLegacyFixes(source.replace('[Am] [G] [Am] [G]', '[Am] [G]'), [fixes[1]]).split('\n')[5], '[Am] [G]');
});

test('a stored key name moves with the song and keeps unknown text', () => {
  assert.equal(transposeKey('Am', 2), 'Bm');
  assert.equal(transposeKey('C', -2), 'Bb');
  assert.equal(transposeKey('', 2), null);
  assert.equal(transposeKey('Dó maior', 2), 'Dó maior');
});

test('chords that open a stanza can be kept as an introduction instead', () => {
  const [opening, inside] = proposeLegacyFixes('[C] [G]\nCanto\n[D] [A]\nAleluia');
  assert.equal(inside.asIntroduction, undefined);
  const kept = applyLegacyFixes('[C] [G]\nCanto', [{ ...opening, after: opening.asIntroduction! }]);
  assert.equal(kept, '[C] [G]\n\nCanto');
  assert.deepEqual(kinds(kept), ['passage', 'blank', 'lyric']);
  assert.deepEqual(codes(kept), []);
});

test('the key is judged from all the chords, not just the first', () => {
  const key = (chords: string) => detectKey(chords.split(' ').map(chord => `[${chord}]`).join(' '));
  assert.equal(key('G C D G'), 'G');
  // Opens on the subdominant and on the dominant, still in G and C.
  assert.equal(key('C D G Em C D G'), 'G');
  assert.equal(key('G C Am F G C'), 'C');
  // "Comei do pão": introduction on C, but it lives and ends in G.
  assert.equal(key('C Am D G G C Am D B7 Em D G D B7 Em Bm C Am D D7 G'), 'G');
  // The real "Comei do pão" ends on D7, leading back to the refrain in G.
  assert.equal(key('C Am D G G C Am D B7 Em D G D B7 Em Bm C Am D D7 G Em Bm C Am D D7'), 'G');
  // "Água" stops on the dominant to loop round; its D7 chords point to G.
  assert.equal(key('G D G D G Em Am7 D G Em Am7 D G D7 G Em Am7 D G Em G D'), 'G');
  // "Embarcar": B7 everywhere is the dominant of E.
  assert.equal(key('B7 F# F#7 B7 C#m7 F# B7 G#m C#m7 F# E F# B7 E F# B7'), 'E');
  // Minor songs, with the major dominant.
  assert.equal(key('Am Dm E7 Am'), 'Am');
  assert.equal(key('Em C D B7 Em'), 'Em');
  assert.equal(key('Bm G D A Bm'), 'Bm');
  // Spelling follows the author.
  assert.equal(key('Bb Eb F7 Bb'), 'Bb');
  assert.equal(key('A# D# F A#'), 'A#');
});

test('minor keys transpose and read as minor', () => {
  assert.equal(transposeKey('Am', 2), 'Bm');
  assert.equal(transposeKey('Dó', 2), 'Dó');
  assert.equal(formatKeyLabel('Em'), 'Em (Mi menor)');
});

// ---- pinned before click-to-place chords ------------------------------------

test('pinned: an inline chord at the start of a bold line stays inline and bold', () => {
  const [line] = parseSong('**[G]Comei do Pão**').lines;
  assert.equal(line.kind, 'lyric');
  assert.match(render('**[G]Comei do Pão**'), /<strong>Comei do Pão<\/strong>/);
});

test('pinned: a row inserted between bold chorus lines belongs to the line below', () => {
  const source = '**Comei do Pão,\n[C][G]\nbebei do vinho**';
  assert.deepEqual(kinds(source), ['lyric', 'lyric']);
  assert.equal((render(source).match(/<strong>/g) ?? []).length >= 2, true);
});

test('saving in the editor joins spaced chords onto the lyric below', () => {
  assert.equal(savedLyrics('[G] [C] [D]\nO Senhor é meu pastor'), '[G][C][D]\nO Senhor é meu pastor');
  // Set apart, labelled or without a lyric, they stay a passage.
  for (const passage of ['[G] [C]\n\nCanto', 'Intro:\n[G] [C]\nCanto', 'Intro: [G] [C]\nCanto', 'Canto\n\n[G] [C]', '[G] [C] (x2)\nCanto']) {
    assert.equal(savedLyrics(passage), passage);
  }
  const old = '[G] [C]\nCanto';
  assert.equal(savedLyrics(old, old), old);
  assert.equal(savedLyrics(savedLyrics(old)), '[G][C]\nCanto');
});
