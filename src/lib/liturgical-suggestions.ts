/** The SNL calendar: parsing the celebrations and their readings. Songs are chosen in `liturgical-ranking.ts`. */
export const SNL_CALENDAR_URL = 'https://www.liturgia.pt/agenda/agenda.ics';

/** A real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value: string | null): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)));
}

export const todayInLisbon = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Lisbon' });

export type LiturgicalColor = 'VERDE' | 'ROXO' | 'BRANCO' | 'VERMELHO' | 'ROSA' | null;

export interface CalendarCelebration {
  date: string;
  title: string;
  description?: string;
  categories?: string[];
  color: LiturgicalColor;
  summary?: CelebrationSummary;
}

export interface CelebrationSummary {
  name?: string;
  rank?: string;
  rite?: string;
  readings: LiturgicalReading[];
  alternatives: string[];
}

export interface LiturgicalReading {
  kind: 'FIRST_READING' | 'SECOND_READING' | 'PSALM' | 'GOSPEL';
  reference: string;
  alternative?: string;
}

/** The colour of the vestments as the calendar writes it: `Roxo`, `Verde ou br.`… */
const COLOUR = '(?:roxo|violeta|verde|branco|br\\.|vermelho|vm\\.|rosa)';
const COLOUR_PHRASE = new RegExp(`(?<!\\p{L})${COLOUR}(?:\\s+ou\\s+${COLOUR})*\\.?(?!\\p{L})`, 'iu');
const RANK = /(?<!\p{L})(SOLENIDADE|FESTA|MO|MF|S|F)(?![\p{L}.])/u;
const RANK_LABELS: Record<string, string> = {
  SOLENIDADE: 'Solenidade', FESTA: 'Festa', S: 'Solenidade', F: 'Festa', MO: 'Memória obrigatória', MF: 'Memória facultativa',
};

const COLOR_WORDS: Array<[LiturgicalColor, string[]]> = [
  ['VERMELHO', ['vermelho']],
  ['ROXO', ['roxo', 'violeta']],
  ['ROSA', ['rosa']],
  ['BRANCO', ['branco']],
  ['VERDE', ['verde']],
];

function unfoldIcs(ics: string) {
  return ics.replace(/\r?\n[ \t]/g, '');
}

function unescapeIcs(value: string) {
  return value
    .replace(/\\n/g, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function field(event: string, name: string) {
  const match = event.match(new RegExp(`^${name}(?:;[^:]*)?:(.*)$`, 'mi'));
  return match ? unescapeIcs(match[1]) : undefined;
}

function toIsoDate(value?: string) {
  const match = value?.match(/^(\d{4})(\d{2})(\d{2})/);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : undefined;
}

function cleanText(value: string) {
  return value.replace(/\s+/g, ' ').replace(/[–—]/g, '–').trim();
}

export function summariseCelebration(description?: string): CelebrationSummary {
  if (!description) return { readings: [], alternatives: [] };

  // The SNL ICS includes local-calendar alternatives after an asterisk. They are
  // useful source data, but not the main celebration a parish needs to scan.
  const sections = description.split(/\s+\*\s+/).map(cleanText).filter(Boolean);
  const primary = sections[0];
  // Written both as `L 1:` and, in some years, without the colon.
  const readingsStart = primary.search(/\bL\s*1\b\s*:?\s/);
  const header = readingsStart >= 0 ? primary.slice(0, readingsStart).replace(/[.;\s]+$/, '') : primary;
  // A day with several Masses (Christmas) is read from its first one.
  const readingsText = readingsStart >= 0 ? primary.slice(readingsStart).split(/\s+(?:†\s*)?Missa d[aoe] /)[0] : '';
  const parts = header.split(/\s+–\s+/).map(cleanText).filter(Boolean);
  // Most Sundays start with the colour, and some days with instructions for the Mass or
  // the Office: their name is only in the title.
  const named = parts.length > 0 && parts[0].search(COLOUR_PHRASE) !== 0 && !/Missa|Of[ií]cio/.test(parts[0]);
  const meta = (named ? parts.slice(1) : parts).join(' – ');
  const rank = meta.match(RANK)?.[1];
  const rite = cleanText(meta.replace(new RegExp(RANK, 'gu'), '').replace(COLOUR_PHRASE, '')).replace(/^[–.\s]+|[–\s]+$/g, '');

  const markerPattern = /(?:^|;\s*|\s+)(L\s*1|L\s*2|Sl|Ev)\b\s*:?\s*/gi;
  const markers = [...readingsText.matchAll(markerPattern)];
  const segments = markers.map((marker, index) => {
    const nextMarker = markers[index + 1];
    const label = marker[1].replace(/\s/g, '').toUpperCase();
    const start = (marker.index || 0) + marker[0].length;
    const end = nextMarker?.index || readingsText.length;
    return { label, reference: cleanText(readingsText.slice(start, end).replace(/^;\s*/, '')) };
  });

  const firstReading = segments.find(segment => segment.label === 'L1')?.reference;
  const secondReading = segments.find(segment => segment.label === 'L2')?.reference;
  const psalms = segments.filter(segment => segment.label === 'SL').map(segment => segment.reference);
  const gospel = segments.find(segment => segment.label === 'EV')?.reference;
  const firstPsalm = psalms.shift();
  const [primaryPsalm, firstReadingAlternative] = firstPsalm?.split(/\s+ou\s+/i).map(cleanText) || [];
  const readings: LiturgicalReading[] = [];
  if (firstReading) readings.push({ kind: 'FIRST_READING', reference: firstReading, alternative: firstReadingAlternative });
  if (secondReading) readings.push({ kind: 'SECOND_READING', reference: secondReading });
  const psalmReferences = [primaryPsalm, ...psalms].filter(Boolean);
  if (psalmReferences.length) readings.push({ kind: 'PSALM', reference: psalmReferences.join(' ou ') });
  if (gospel) readings.push({ kind: 'GOSPEL', reference: gospel });

  return {
    name: named ? parts[0] : undefined,
    rank: rank ? RANK_LABELS[rank] : undefined,
    rite: rite || undefined,
    readings,
    alternatives: sections.slice(1),
  };
}

export function inferLiturgicalColor(...values: Array<string | undefined>): LiturgicalColor {
  const content = values.filter(Boolean).join(' ').toLocaleLowerCase('pt-PT');
  for (const [color, words] of COLOR_WORDS) {
    if (words.some(word => content.includes(word))) return color;
  }
  if (/advento|quaresma/.test(content)) return 'ROXO';
  if (/pentecostes|domingo de ramos|paixão do senhor/.test(content)) return 'VERMELHO';
  if (/natal|epifania|páscoa|pascoa|ressurreição|ressurreicao/.test(content)) return 'BRANCO';
  return null;
}

/** The celebrations of the SNL agenda; refuses anything else, such as another calendar or an error page. */
export function readSnlAgenda(ics: string): CalendarCelebration[] {
  const celebrations = ics.trimStart().startsWith('BEGIN:VCALENDAR') ? parseSnlCalendar(ics) : [];
  if (!celebrations.some(celebration => celebration.summary?.readings.length)) {
    throw new Error('O conteúdo recebido não é a agenda litúrgica do SNL.');
  }
  return celebrations;
}

export function parseSnlCalendar(ics: string): CalendarCelebration[] {
  return unfoldIcs(ics)
    .split('BEGIN:VEVENT')
    .slice(1)
    .map((event): CalendarCelebration | null => {
      const date = toIsoDate(field(event, 'DTSTART'));
      const title = field(event, 'SUMMARY');
      const description = field(event, 'DESCRIPTION');
      const categories = (field(event, 'CATEGORIES') || '').split(',').map(unescapeIcs).filter(Boolean);
      if (!date || !title) return null;
      const color = inferLiturgicalColor(title, description, categories.join(' '));
      return { date, title, description, categories, color, summary: summariseCelebration(description) };
    })
    .filter((event): event is CalendarCelebration => event !== null);
}
