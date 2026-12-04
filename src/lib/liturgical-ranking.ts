/**
 * Chooses songs for a celebration: what the readings say against what each song says,
 * within the liturgical season, rotating so the same songs do not come back every week.
 * Deterministic: the same catalogue, history and readings give the same suggestions.
 */
import { parseMomentsFromPostgreSQL, parseTagsFromPostgreSQL } from '@/lib/utils';
import { liturgicalSeason, SEASON_LABELS, type LiturgicalSeason } from '@/lib/liturgical-season';
import type { CalendarCelebration, LiturgicalReading } from '@/lib/liturgical-suggestions';
import { readingText, type Bible } from '@/lib/liturgical-readings';

export interface SuggestionReason {
  /** Why this song: the season it belongs to, and words it shares with a reading. */
  season?: string;
  reading?: string;
  reference?: string;
  words?: string[];
}

export interface SuggestionSong {
  id: string;
  title: string;
  slug: string | null;
  tags: string[];
  moments: string[];
  why?: SuggestionReason;
}

export interface SongSuggestionUsage {
  songId: string;
  moment: string;
  celebrationDate: string;
}

/** `thematic` moments follow the readings; the texts of the others are fixed, so they mostly rotate. */
export const MOMENTS = [
  { key: 'ENTRADA', label: 'Entrada', guidance: 'Reunir a assembleia e abrir a celebração.', thematic: true },
  { key: 'ATO_PENITENCIAL', label: 'Ato penitencial', guidance: 'Um canto breve de súplica e reconciliação.', thematic: false },
  { key: 'GLORIA', label: 'Glória', guidance: 'Hino de louvor, quando a celebração o pede.', thematic: false },
  { key: 'SALMO', label: 'Salmo', guidance: 'Resposta à primeira leitura.', thematic: true },
  { key: 'ACLAMACAO_EVANGELHO', label: 'Aclamação ao Evangelho', guidance: 'Aclamação breve antes do Evangelho.', thematic: true },
  { key: 'OFERENDAS', label: 'Ofertório', guidance: 'Para a preparação dos dons.', thematic: true },
  { key: 'SANTO', label: 'Santo', guidance: 'Canto do Ordinário da Missa.', thematic: false },
  { key: 'CORDEIRO_DEUS', label: 'Cordeiro de Deus', guidance: 'Canto do Ordinário da Missa.', thematic: false },
  { key: 'COMUNHAO', label: 'Comunhão', guidance: 'Para acompanhar a procissão de comunhão.', thematic: true },
  { key: 'ACAO_DE_GRACAS', label: 'Ação de graças', guidance: 'Depois da comunhão.', thematic: true },
  { key: 'FINAL', label: 'Final', guidance: 'Envio da comunidade em missão.', thematic: true },
] as const;

/** The catalogue uses both the form names and the older mass-export names. */
const MOMENT_ALIASES: Record<string, string> = {
  ACLAMACAO: 'ACLAMACAO_EVANGELHO',
  OFERTORIO: 'OFERENDAS',
  CORDEIRO_DE_DEUS: 'CORDEIRO_DEUS',
};

const SEASON_MARKS: Array<[LiturgicalSeason, RegExp]> = [
  ['ADVENTO', /\badvento\b/],
  ['NATAL', /\bnatal\b|\bpresepio\b|\bepifania\b/],
  ['QUARESMA', /\bquaresma\b/],
  ['PASCOA', /\bpascoa\b|\bpascal\b|\bpentecostes\b/],
];

const SEASON_WORDS: Record<LiturgicalSeason, string> = {
  ADVENTO: 'vinde vem esperança preparai caminho luz salvador vigiai',
  NATAL: 'nasceu menino luz glória paz belém salvador',
  QUARESMA: 'perdão conversão coração deserto cruz misericórdia',
  PASCOA: 'ressuscitou vida alegria aleluia vitória espírito',
  COMUM: '',
};

const STOPWORDS = new Set(`a ao aos as ate com como da das de dele dela deles depois do dos e ela elas ele eles em entre era essa esse
esta estao estar estas este estes eu foi for foram ha isso isto ja la lhe lhes mais mas me mesmo meu meus minha minhas muito na nao nas
nem no nos nossa nossas nosso nossos num numa o os ou para pela pelas pelo pelos por porque quando que quem sao se seja sem ser sera
serao seu seus sim so sobre sua suas tambem te tem tendes tenho ter teu teus tu tua tuas um uma umas uns vos vossa vossas vosso vossos
disse dizer diz dizendo entao eis pois assim onde qual quais todo toda todos todas tudo outro outra outros ainda aquele aquela aqueles
fazer faz fez feito vai vao vir foste sois somos estou esta contigo convosco connosco mim ti si lo la los las oh ah porem eram sido
cada dois tres parte partir senhor deus jesus cristo salmo salmos aqui ali dar deu dara dado tive teve tinha tinham havia houve vem veio
vinha vez vezes meio fim sou es hoje coisa coisas conforme pode podem podeis dizes disseram respondeu responderam perguntou perguntaram
naquela naquele naqueles aquilo lugar diante quer quero querem sera serei eram estava estavam estavamos fica ficar ficou logo depois nada
ninguem alguem grande grandes bem ele vos nos tal tais ante contem apos fora dentro junto vista`.split(/\s+/));

export const normalise = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** A rough stem: enough for plurals and most verb endings in Portuguese. */
const stem = (word: string) => {
  const singular = word.length > 4 && word.endsWith('s') ? word.slice(0, -1) : word;
  return singular.length > 6 ? singular.slice(0, 6) : singular;
};

/** Stems of the meaningful words of a text, each with one spelling to show. */
function terms(text: string): Array<[string, string]> {
  return (text.toLowerCase().match(/\p{L}+/gu) ?? []).flatMap((word): Array<[string, string]> => {
    const plain = normalise(word);
    return plain.length < 3 || STOPWORDS.has(plain) ? [] : [[stem(plain), word]];
  });
}

interface IndexedSong extends SuggestionSong {
  weights: Map<string, number>;
  length: number;
  seasons: LiturgicalSeason[];
  marian: boolean;
  alleluia: boolean;
}

export function indexSongs(songs: Array<Record<string, unknown>>) {
  const indexed: IndexedSong[] = songs.map(song => {
    const title = String(song.title);
    const tags = parseTagsFromPostgreSQL((song.tags || []) as string[]);
    const lyrics = typeof song.lyrics === 'string' ? song.lyrics : '';
    const weights = new Map<string, number>();
    for (const [text, weight] of [[title, 3], [tags.join(' '), 2], [lyrics, 1]] as const) {
      for (const [term] of terms(text)) weights.set(term, (weights.get(term) ?? 0) + weight);
    }
    const heading = normalise(`${title} ${tags.join(' ')}`);
    return {
      id: String(song.id),
      title,
      slug: typeof song.slug === 'string' ? song.slug : null,
      tags,
      moments: parseMomentsFromPostgreSQL((song.moments || []) as string[]).map(moment => MOMENT_ALIASES[moment] || moment),
      weights,
      length: [...weights.values()].reduce((sum, value) => sum + value, 0),
      seasons: SEASON_MARKS.filter(([, pattern]) => pattern.test(heading)).map(([season]) => season),
      marian: /\bmaria\b|nossa senhora|\bave\b|\bfatima\b|\bmae\b/.test(heading),
      alleluia: /alelu/.test(normalise(`${title} ${lyrics}`)),
    };
  });

  const documents = new Map<string, number>();
  for (const song of indexed) for (const term of song.weights.keys()) documents.set(term, (documents.get(term) ?? 0) + 1);
  const rarity = (term: string) => Math.log(1 + (indexed.length - (documents.get(term) ?? 0) + 0.5) / ((documents.get(term) ?? 0) + 0.5));
  const averageLength = indexed.reduce((sum, song) => sum + song.length, 0) / (indexed.length || 1);
  return { songs: indexed, rarity, averageLength };
}

export type SongIndex = ReturnType<typeof indexSongs>;

const READING_LABELS: Record<LiturgicalReading['kind'], [string, number]> = {
  GOSPEL: ['Evangelho', 3], PSALM: ['Salmo', 3], FIRST_READING: ['1ª leitura', 1.5], SECOND_READING: ['2ª leitura', 1],
};

type QueryTerm = { weight: number; strongest: number; word: string; reading?: string; reference?: string };

function dayQuery(celebration: CalendarCelebration, season: LiturgicalSeason, bible?: Bible) {
  const query = new Map<string, QueryTerm>();
  const add = (text: string, weight: number, reading?: string, reference?: string) => {
    const counts = new Map<string, { count: number; word: string }>();
    for (const [term, word] of terms(text)) counts.set(term, { count: (counts.get(term)?.count ?? 0) + 1, word });
    for (const [term, { count, word }] of counts) {
      const value = weight * (1 + Math.log(count));
      const known = query.get(term) ?? { weight: 0, strongest: 0, word };
      known.weight += value;
      // The reason shown names the reading where the word weighs most.
      if (reading && value > known.strongest) Object.assign(known, { strongest: value, word, reading, reference });
      query.set(term, known);
    }
  };

  add(`${celebration.title} ${celebration.summary?.name ?? ''}`, 2);
  add(SEASON_WORDS[season], 1.5);
  if (bible) {
    for (const reading of celebration.summary?.readings ?? []) {
      const [label, weight] = READING_LABELS[reading.kind];
      add(readingText(bible, reading.reference), weight, label, reading.reference);
    }
  }
  return query;
}

function relevance(song: IndexedSong, query: Map<string, QueryTerm>, index: SongIndex) {
  const matches: Array<{ value: number; term: QueryTerm }> = [];
  for (const [term, entry] of query) {
    const frequency = song.weights.get(term);
    if (!frequency) continue;
    const saturation = frequency / (frequency + 1.2 * (0.25 + 0.75 * song.length / index.averageLength));
    matches.push({ value: entry.weight * index.rarity(term) * saturation, term: entry });
  }
  matches.sort((a, b) => b.value - a.value);
  return { score: matches.reduce((sum, match) => sum + match.value, 0), matches };
}

function reasonFor(matches: Array<{ value: number; term: QueryTerm }>, season?: string): SuggestionReason | undefined {
  const fromReadings = matches.filter(match => match.term.reading);
  const main = fromReadings[0]?.term;
  const words = fromReadings.filter(match => match.term.reference === main?.reference).slice(0, 3).map(match => match.term.word);
  if (!main && !season) return undefined;
  return { ...(season ? { season } : {}), ...(main ? { reading: main.reading, reference: main.reference, words } : {}) };
}

function stableNumber(value: string) {
  let hash = 2_166_136_261;
  for (let position = 0; position < value.length; position += 1) {
    hash ^= value.charCodeAt(position);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

const daysBetween = (from: string, to: string) => Math.max(0, Math.floor((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000));

/** Up to `limit` songs for each moment that the celebration has. */
export function suggestSongs(
  celebration: CalendarCelebration,
  index: SongIndex,
  { history = [], bible, limit = 3 }: { history?: SongSuggestionUsage[]; bible?: Bible; limit?: number } = {},
) {
  const season = liturgicalSeason(celebration.date);
  const description = `${celebration.title} ${celebration.description ?? ''}`;
  // The calendar states when the Mass has a Gloria.
  const hasGloria = /\bGlória\b/.test((celebration.description ?? '').split(/\bL\s*1\b/)[0]);
  const marianDay = /maria|nossa senhora|imaculada|assuncao/.test(normalise(description.split(/\bL\s*1\b/)[0]));
  const query = dayQuery(celebration, season, bible);

  const available = index.songs
    .filter(song => !song.seasons.length || song.seasons.includes(season))
    // Songs that announce the Resurrection wait for Easter during the other strong seasons.
    .filter(song => !['ADVENTO', 'NATAL', 'QUARESMA'].includes(season) || !/ressusc|ressurr/.test(normalise(song.title)))
    .filter(song => season !== 'QUARESMA' || !song.alleluia)
    .map(song => ({ song, ...relevance(song, query, index) }));
  const best = Math.max(1, ...available.map(item => item.score));
  const chosen = new Set<string>();

  return MOMENTS
    .filter(moment => moment.key !== 'GLORIA' || hasGloria)
    .map(moment => {
      const ranked = available
        .filter(item => item.song.moments.includes(moment.key))
        .map(item => {
          const uses = history.filter(use => use.songId === item.song.id && use.celebrationDate < celebration.date);
          const last = uses.reduce((latest, use) => (use.celebrationDate > latest ? use.celebrationDate : latest), '');
          const rested = last ? Math.min(daysBetween(last, celebration.date), 60) : 60;
          const recent = uses.filter(use => daysBetween(use.celebrationDate, celebration.date) <= 30).length;
          const inSeason = item.song.seasons.includes(season);
          let fit = (item.score / best) * (moment.thematic ? 100 : 20) + (inSeason ? 40 : 0);
          if (item.song.marian && !marianDay && moment.key !== 'FINAL') fit *= 0.5;
          const tieBreaker = stableNumber(`${celebration.date}:${moment.key}:${item.song.id}`) % 1000 / 1000;
          return { ...item, inSeason, rank: fit + rested / 2 - recent * 12 + tieBreaker };
        })
        .sort((a, b) => b.rank - a.rank || a.song.title.localeCompare(b.song.title, 'pt-PT'));
      const fresh = ranked.filter(item => !chosen.has(item.song.id));
      const songs = (fresh.length >= limit ? fresh : ranked).slice(0, limit).map(item => {
        chosen.add(item.song.id);
        const { id, title, slug, tags, moments } = item.song;
        const why = reasonFor(moment.thematic ? item.matches : [], item.inSeason ? SEASON_LABELS[season] : undefined);
        return { id, title, slug, tags, moments, ...(why ? { why } : {}), score: item.rank };
      });
      return { key: moment.key, label: moment.label, guidance: moment.guidance, songs };
    });
}
