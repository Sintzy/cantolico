/**
 * The text of the day's readings, used only to choose songs; it is never stored or shown.
 * Source: Bíblia do Padre Matos Soares, https://github.com/Avelentis/biblia (CC BY 4.0).
 */

/** Pinned, so a change upstream never changes suggestions without review. */
export const BIBLE_URL = 'https://raw.githubusercontent.com/avelentis/biblia/1b43102781693e7f8c633b8e981227b0c08a4fc4/biblia.json';

export interface Bible {
  livros: Array<{ abreviatura: string; capitulos: Array<{ capitulo: number; versiculos: Array<{ n: number; texto: string }> }> }>;
}

/** Abbreviations the SNL calendar writes differently from the Bible file. */
const BOOK_ALIASES: Record<string, string> = {
  act: 'at', atos: 'at', rom: 'rm', '1pd': '1pe', '2pd': '2pe', ecli: 'sir', flp: 'fl', fil: 'fl',
  sab: 'sb', heb: 'hb', apoc: 'ap', job: 'jó', jb: 'jó', miq: 'mq', flm: 'fm', filem: 'fm', salmo: 'sl',
  '1sam': '1sm', '2sam': '2sm', co: 'ecl', '1mac': '1mc', '2mac': '2mc', '1re': '1rs', '2re': '2rs',
};

export interface VerseRange { book: string; chapter: number; from: number; to: number }

/**
 * Reads a lectionary reference such as `Is 40, 1-5. 9-11` or `84 (85), 9ab-10. 11-12`.
 * Only the first of alternative readings is used. Psalms without a book name keep the
 * first (liturgical) number, which is the numbering of the Bible file.
 */
export function parseReference(reference: string): VerseRange[] {
  const first = reference.split(/\s+ou\b|\s+Missa\b/i)[0].replace(/\(gr\.[^)]*\)/gi, '')
    // Books of a single chapter are written with verses only: `Jd 17. 20b-25`.
    .replace(/^\s*(Ab|Flm|Fm|2\s?Jo|3\s?Jo|Jd)\s+(?!1\s*,)/i, '$1 1, ').trim();
  const psalm = /^(?:Sl\s*)?(\d+)(?:\s*[AB])?(?:\s*\(\d+(?:\s*[AB])?\))*\s*,\s*(.+)$/i.exec(first);
  const other = psalm ? null : /^((?:[1-3]\s?)?[A-Za-zÀ-ú]+)\s+(\d+)\s*(?:\(\d+\))?\s*[,.]\s*(.+)$/.exec(first);
  if (!psalm && !other) return [];

  const written = (psalm ? 'sl' : other![1].replace(/\s/g, '')).toLowerCase();
  const book = BOOK_ALIASES[written] || written;
  let chapter = Number(psalm ? psalm[1] : other![2]);
  const ranges: VerseRange[] = [];

  for (let part of (psalm ? psalm[2] : other![3]).split(/[.;]|\se\s/)) {
    const newChapter = /^\s*(\d+)\s*,\s*(.+)$/.exec(part);
    if (newChapter) { chapter = Number(newChapter[1]); part = newChapter[2]; }
    const across = /(\d+)[a-z]*\s*[-–—]\s*(\d+)\s*,\s*(\d+)/i.exec(part);
    if (across) {
      ranges.push({ book, chapter, from: Number(across[1]), to: 999 });
      chapter = Number(across[2]);
      ranges.push({ book, chapter, from: 1, to: Number(across[3]) });
      continue;
    }
    const verses = /^\s*(\d+)[a-z]*(?:\s*[-–—]\s*(\d+))?/i.exec(part);
    if (verses) ranges.push({ book, chapter, from: Number(verses[1]), to: Number(verses[2] || verses[1]) });
  }
  return ranges;
}

export function readingText(bible: Bible, reference: string): string {
  return parseReference(reference).flatMap(({ book, chapter, from, to }) =>
    bible.livros.find(item => item.abreviatura.toLowerCase() === book)
      ?.capitulos.find(item => item.capitulo === chapter)
      ?.versiculos.filter(verse => verse.n >= from && verse.n <= to)
      .map(verse => verse.texto) ?? [],
  ).join(' ');
}

export async function fetchBible(): Promise<Bible> {
  const response = await fetch(BIBLE_URL, { cache: 'no-store', signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`O texto das leituras respondeu com ${response.status}`);
  const bible = await response.json() as Bible;
  if (!Array.isArray(bible.livros) || bible.livros.length < 66) throw new Error('O texto das leituras veio incompleto.');
  return bible;
}
