/** Validation of playlist and mass payloads. */
import { LITURGICAL_MOMENTS, type LiturgicalMoment } from '../types/mass';
import { isSafeId } from './postgrest';
import { normalizeEmail } from './mass-collaboration';
import { ValidationError } from './song-payload';

export const MAX_REORDER_ITEMS = 500;
export const MAX_INVITES_PER_REQUEST = 10;
export const MAX_MEMBERS_PER_RESOURCE = 50;
export const MAX_NOTE_LENGTH = 1000;
const MAX_ORDER = 100_000;

export type Visibility = 'PUBLIC' | 'PRIVATE' | 'NOT_LISTED';

const fail = (message: string): never => { throw new ValidationError(message); };

export function parseOrder(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_ORDER) fail('Ordem inválida');
  return value as number;
}

export function parseReorderItems(value: unknown): Array<{ id: string; order: number }> {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_REORDER_ITEMS) fail('Lista de itens inválida');
  const seen = new Set<string>();
  return (value as unknown[]).map((entry) => {
    const item = (entry ?? {}) as { id?: unknown; order?: unknown };
    if (!isSafeId(item.id) || seen.has(item.id as string)) fail('Item inválido ou repetido');
    seen.add(item.id as string);
    return { id: item.id as string, order: parseOrder(item.order) };
  });
}

export function parseMassMoment(value: unknown): LiturgicalMoment {
  if (typeof value !== 'string' || !(LITURGICAL_MOMENTS as readonly string[]).includes(value)) fail('Momento litúrgico inválido');
  return value as LiturgicalMoment;
}

export function parseTranspose(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < -11 || value > 11) {
    fail('A transposição deve estar entre -11 e +11 semitons');
  }
  return value as number;
}

export function parseVisibility(value: unknown): Visibility {
  if (value === 'PUBLIC' || value === 'PRIVATE' || value === 'NOT_LISTED') return value;
  return fail('Visibilidade inválida');
}

/** Distinct, valid addresses without the sender's own; rejects oversized lists. */
export function parseInviteEmails(value: unknown, ownEmail?: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) fail('Lista de emails inválida');
  const list = value as unknown[];
  if (list.length > MAX_INVITES_PER_REQUEST) fail(`Só podes convidar ${MAX_INVITES_PER_REQUEST} pessoas de cada vez`);
  const emails = list.map((entry) => normalizeEmail(entry) ?? fail('Email inválido'));
  const own = normalizeEmail(ownEmail);
  return [...new Set(emails)].filter((email) => email !== own);
}
