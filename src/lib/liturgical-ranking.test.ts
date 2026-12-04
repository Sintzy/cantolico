import assert from 'node:assert/strict';
import test from 'node:test';
import { parseReference } from './liturgical-readings';
import { indexSongs, suggestSongs } from './liturgical-ranking';
import { liturgicalSeason } from './liturgical-season';
import { readSnlAgenda, summariseCelebration } from './liturgical-suggestions';

test('knows the liturgical season of a date', () => {
  const cases = [
    ['2026-11-28', 'COMUM'], ['2026-11-29', 'ADVENTO'], ['2026-12-25', 'NATAL'], ['2027-01-10', 'NATAL'], ['2027-01-11', 'COMUM'],
    ['2027-02-10', 'QUARESMA'], ['2027-03-27', 'QUARESMA'], ['2027-03-28', 'PASCOA'], ['2027-05-16', 'PASCOA'], ['2027-05-17', 'COMUM'],
  ] as const;
  for (const [date, season] of cases) assert.equal(liturgicalSeason(date), season, date);
});

test('reads lectionary references, with or without a book name', () => {
  assert.deepEqual(parseReference('Is 40, 1-5. 9-11'), [{ book: 'is', chapter: 40, from: 1, to: 5 }, { book: 'is', chapter: 40, from: 9, to: 11 }]);
  assert.deepEqual(parseReference('84 (85), 9ab-10. 13'), [{ book: 'sl', chapter: 84, from: 9, to: 10 }, { book: 'sl', chapter: 84, from: 13, to: 13 }]);
  assert.deepEqual(parseReference('94 (95) (95), 6'), [{ book: 'sl', chapter: 94, from: 6, to: 6 }]);
  assert.deepEqual(parseReference('2Pd 3, 8 ou 1Cor 5, 6'), [{ book: '2pe', chapter: 3, from: 8, to: 8 }]);
  assert.deepEqual(parseReference('Mt 9, 35 – 10, 1'), [{ book: 'mt', chapter: 9, from: 35, to: 999 }, { book: 'mt', chapter: 10, from: 1, to: 1 }]);
});

test('reads single-chapter books and the abbreviations of the calendar', () => {
  assert.deepEqual(parseReference('Jd 17. 20b-25'), [{ book: 'jd', chapter: 1, from: 17, to: 17 }, { book: 'jd', chapter: 1, from: 20, to: 25 }]);
  assert.deepEqual(parseReference('1 Sam 4, 1-11')[0].book, '1sm');
  assert.deepEqual(parseReference('Lc 12. 13-21'), [{ book: 'lc', chapter: 12, from: 13, to: 21 }]);
});

test('names a celebration only when the calendar does, not by its colour', () => {
  const sunday = summariseCelebration('Roxo ou rosa – Ofício próprio.  L 1: Is 61, 1; Sl 1, 1 Ev: Jo 1, 6');
  assert.equal(sunday.name, undefined);
  assert.equal(sunday.rite, 'Ofício próprio');
  assert.equal(summariseCelebration('Missa do dia + Missa própria, Glória.  L 1: At 10, 34 Ev: Jo 20, 1-9').name, undefined);
  const feast = summariseCelebration('S. João, presbítero – MF Verde ou br. – Ofício da féria.  L 1: Is 1, 1 Ev: Mt 1, 1');
  assert.deepEqual([feast.name, feast.rank, feast.rite], ['S. João, presbítero', 'Memória facultativa', 'Ofício da féria']);
});

test('reads the first Mass of a day that has several', () => {
  const summary = summariseCelebration('Branco – Ofício.  Missa da noite L 1: Is 9, 1; Sl 95 (96), 1 Ev: Lc 2, 1-14  Missa da aurora L 1: Is 62, 11 Ev: Lc 2, 15-20');
  assert.equal(summary.readings.at(-1)?.reference, 'Lc 2, 1-14');
});

test('finds the readings when the calendar writes them without a colon', () => {
  const summary = summariseCelebration('Roxo – Missa da féria.  L 1  Jl 2, 12-18; Sl 50 (51), 3-4 L 2  2Cor 5, 20 – 6, 2 Ev  Mt 6, 1-6');
  assert.deepEqual(summary.readings.map((reading) => reading.kind), ['FIRST_READING', 'SECOND_READING', 'PSALM', 'GOSPEL']);
});

const song = (id: string, title: string, lyrics: string, tags: string[] = [], moments = ['ENTRADA']) => ({ id, title, slug: id, lyrics, tags, moments });
const index = indexSongs([
  song('deserto', 'Voz no deserto', 'Preparai o caminho, endireitai as veredas no deserto'),
  song('pastor', 'O pastor', 'O pastor leva as ovelhas aos prados'),
  song('natal', 'Noite feliz', 'Preparai o caminho no deserto', ['natal']),
  song('festa', 'Festa', 'Aleluia, cantemos em festa'),
  song('gloria', 'Glória', 'Glória a Deus nas alturas', [], ['GLORIA']),
]);
const bible = { livros: [{ abreviatura: 'Mc', capitulos: [{ capitulo: 1, versiculos: [{ n: 3, texto: 'Voz do que clama no deserto: preparai o caminho, endireitai as veredas.' }] }] }] };
const celebration = (date: string, description = '') => ({ date, title: 'Domingo', description, color: null, summary: { readings: [{ kind: 'GOSPEL' as const, reference: 'Mc 1, 3' }], alternatives: [] } });
const entrance = (date: string) => suggestSongs(celebration(date), index, { bible }).find((moment) => moment.key === 'ENTRADA')!.songs;

test('prefers the song that shares the words of the Gospel, and says why', () => {
  const [first] = entrance('2026-12-06');
  assert.equal(first.id, 'deserto');
  assert.equal(first.why?.reading, 'Evangelho');
  assert.ok(first.why?.words?.includes('deserto'));
});

test('keeps songs to their season and leaves Alleluia out of Lent', () => {
  assert.ok(!entrance('2026-12-06').some((item) => item.id === 'natal'));
  assert.ok(entrance('2026-12-26').some((item) => item.id === 'natal'));
  assert.ok(!entrance('2027-02-21').some((item) => item.id === 'festa'));
});

test('offers a Gloria only when the calendar says the Mass has one', () => {
  const keys = (description: string) => suggestSongs(celebration('2026-12-08', description), index).map((moment) => moment.key);
  assert.ok(!keys('Missa própria, Credo.  L 1: Mc 1, 3').includes('GLORIA'));
  assert.ok(keys('Missa própria, Glória, Credo.  L 1: Mc 1, 3').includes('GLORIA'));
});

test('imports only the SNL agenda', () => {
  const agenda = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261206\r\nSUMMARY:DOMINGO II DO ADVENTO\r\nDESCRIPTION:Roxo.  L 1: Is 40\\, 1-5 Ev: Mc 1\\, 1-8\r\nEND:VEVENT\r\nEND:VCALENDAR';
  assert.equal(readSnlAgenda(agenda)[0].date, '2026-12-06');
  assert.throws(() => readSnlAgenda('<html>403 Forbidden</html>'));
  assert.throws(() => readSnlAgenda(agenda.replace(/DESCRIPTION:.*\r\n/, 'DESCRIPTION:Reunião\r\n')));
});
