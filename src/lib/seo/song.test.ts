import assert from 'node:assert/strict';
import test from 'node:test';

import { serializeJsonLd } from './structured';
import { songDescription, songStructuredData } from './song';

const song = { title: 'Pão da Vida', slug: 'pao-da-vida', lyrics: 'Eu sou o pão vivo\nque desceu do céu\n'.repeat(10) };

test('the description opens with the song and its first lines, within a snippet', () => {
  const description = songDescription(song);
  assert.ok(description.startsWith('Letra e acordes de «Pão da Vida»: Eu sou o pão vivo que desceu do céu'));
  assert.ok(description.length <= 160 && description.endsWith('…'));
  assert.equal(songDescription({ ...song, lyrics: '', moments: ['Comunhão'] }), 'Letra e acordes de «Pão da Vida», para Comunhão. Cântico católico em português.');
});

test('structured data carries the whole lyrics and invents no author', () => {
  const data = songStructuredData(song);
  assert.equal(data.lyrics?.text, song.lyrics);
  assert.ok(!('composer' in data));
  assert.ok(!serializeJsonLd(songStructuredData({ ...song, lyrics: '</script><script>' })).includes('</script>'));
});
