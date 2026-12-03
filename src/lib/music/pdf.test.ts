import assert from 'node:assert/strict';
import test from 'node:test';

import { PDFDocument } from 'pdf-lib';

import { blocksHeight, flowBlocks, layoutSong, loadSongFonts } from './pdf';

const SONG = 'Intro:\n[C] [G]\n\n[G][D]\nO Senhor é meu pastor\n**[C]Nada me [F♯m]faltará** [Bis] Δ ✝';

async function layout(source: string, showChords = true) {
  const doc = await PDFDocument.create();
  const fonts = await loadSongFonts(doc);
  return { doc, blocks: layoutSong(source, { fonts, width: 240, fontSize: 11, showChords, transpose: 2 }) };
}

test('lays out every syntax, including glyphs the font lacks', async () => {
  const { doc, blocks } = await layout(SONG);
  const page = doc.addPage();
  flowBlocks(blocks, { page, x: 40, top: 800, bottom: 60 }, () => ({ page: doc.addPage(), x: 40, top: 800, bottom: 60 }));
  assert.ok((await doc.save()).length > 1000);
});

test('long songs continue on new pages instead of being cut off', async () => {
  const { doc, blocks } = await layout(Array.from({ length: 200 }, (_, i) => `[C]Verso número ${i}`).join('\n'));
  let frames = 1;
  flowBlocks(blocks, { page: doc.addPage(), x: 40, top: 800, bottom: 60 }, () => {
    frames += 1;
    return { page: doc.addPage(), x: 40, top: 800, bottom: 60 };
  });
  assert.ok(frames >= Math.ceil(blocksHeight(blocks) / 740));
});

test('long lines wrap and hiding chords shortens the layout', async () => {
  const long = `[C]${'palavra '.repeat(40)}`;
  const withChords = (await layout(long)).blocks;
  const without = (await layout(long, false)).blocks;
  assert.ok(withChords.length > 3);
  assert.ok(blocksHeight(without) < blocksHeight(withChords));
});
