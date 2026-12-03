/** Validation of song and submission fields coming from requests. */
import { LiturgicalMoment, Instrument, LiturgicalMomentLabels, InstrumentLabels } from './constants';
import { LITURGICAL_MOMENTS } from '../types/mass';

export const MAX_TITLE_LENGTH = 200;
export const MAX_AUTHOR_LENGTH = 200;
export const MAX_SOURCE_LENGTH = 200_000;
export const MAX_TAGS = 30;
export const MAX_TAG_LENGTH = 60;
export const MAX_DESCRIPTION_LENGTH = 300;
export const MAX_URL_LENGTH = 2000;
export const MAX_CAPO = 12;

export type SongTypeValue = 'ACORDES' | 'PARTITURA';

// Songs and masses use two moment vocabularies (MUS-021); both are accepted.
const MOMENTS = new Set<string>([...Object.values(LiturgicalMoment), ...LITURGICAL_MOMENTS]);
const INSTRUMENTS = new Set<string>(Object.values(Instrument));
const MOMENT_BY_LABEL = new Map<string, string>(
  Object.entries(LiturgicalMomentLabels).map(([value, label]) => [label, value]),
);
MOMENT_BY_LABEL.set('Terço/Mistério', 'TERCO_MISTERIO').set('Batismo', 'BAPTISMO');
const INSTRUMENT_BY_LABEL = new Map<string, string>(
  Object.entries(InstrumentLabels).map(([value, label]) => [label, value]),
);

export class ValidationError extends Error {}

const fail = (message: string): never => { throw new ValidationError(message); };

export function parseTitle(value: unknown): string {
  const title = typeof value === 'string' ? value.trim() : '';
  if (!title) fail('Título é obrigatório');
  if (title.length > MAX_TITLE_LENGTH) fail(`O título pode ter no máximo ${MAX_TITLE_LENGTH} caracteres`);
  return title;
}

export function parseOptionalText(value: unknown, field: string, maxLength: number): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') fail(`${field} inválido`);
  const text = (value as string).trim();
  if (text.length > maxLength) fail(`${field} pode ter no máximo ${maxLength} caracteres`);
  return text || null;
}

export function parseOptionalUrl(value: unknown, field: string): string | null {
  const text = parseOptionalText(value, field, MAX_URL_LENGTH);
  if (!text) return null;
  let protocol = '';
  try { protocol = new URL(text).protocol; } catch { fail(`${field}: ligação inválida`); }
  if (protocol !== 'https:' && protocol !== 'http:') fail(`${field}: ligação inválida`);
  return text;
}

/** Song text with chords. Normalisation is applied by the caller. */
export function parseSourceText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') fail('Letra inválida');
  if ((value as string).length > MAX_SOURCE_LENGTH) fail(`A letra pode ter no máximo ${MAX_SOURCE_LENGTH} caracteres`);
  return value as string;
}

export function parseSongType(value: unknown): SongTypeValue {
  const raw = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (raw === 'ACORDES' || raw === 'PARTITURA') return raw;
  return fail('Tipo de música inválido');
}

export function parseInstrument(value: unknown, alsoAllowed: readonly string[] = []): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (raw && alsoAllowed.includes(raw)) return raw;
  const instrument = INSTRUMENT_BY_LABEL.get(raw) ?? raw.toUpperCase();
  if (!INSTRUMENTS.has(instrument)) fail('Instrumento principal inválido');
  return instrument;
}

/** Splits arrays, JSON arrays and `{a,b}` PostgreSQL literals into strings. */
function toList(value: unknown): string[] {
  if (Array.isArray(value)) {
    if (value.some((item) => typeof item !== 'string')) fail('Lista inválida');
    return value as string[];
  }
  if (typeof value !== 'string' || !value.trim()) return [];
  return value.replace(/[{}]/g, '').split(',');
}

export function parseMoments(value: unknown, alsoAllowed: readonly string[] = []): string[] {
  let input = value;
  if (typeof value === 'string' && value.trim().startsWith('[')) {
    try { input = JSON.parse(value); } catch { fail('Momentos inválidos'); }
  }
  const moments = toList(input).map((item) => item.trim().replace(/^"|"$/g, '')).filter(Boolean)
    .map((item) => MOMENT_BY_LABEL.get(item) ?? item);
  if (moments.some((moment) => !MOMENTS.has(moment) && !alsoAllowed.includes(moment))) fail('Momento litúrgico inválido');
  const unique = [...new Set(moments)];
  if (unique.length === 0) fail('Pelo menos um momento litúrgico deve ser selecionado');
  return unique;
}

export function parseTags(value: unknown): string[] {
  const tags = [...new Set(
    toList(value).map((tag) => tag.replace(/[{}[\]'"\\]/g, '').trim().toLowerCase()).filter(Boolean),
  )];
  if (tags.length > MAX_TAGS) fail(`No máximo ${MAX_TAGS} etiquetas`);
  if (tags.some((tag) => tag.length > MAX_TAG_LENGTH)) fail(`Cada etiqueta pode ter no máximo ${MAX_TAG_LENGTH} caracteres`);
  return tags;
}

export function parseCapo(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const capo = Number(value);
  if (!Number.isInteger(capo) || capo < 0 || capo > MAX_CAPO) fail(`O capo deve estar entre 0 e ${MAX_CAPO}`);
  return capo || null;
}
