/**
 * Small, dependency-free helpers around PostgREST/Supabase.
 *
 * Request input must never be concatenated into a `.or()` filter as-is: commas
 * and parentheses add filter clauses. Use these helpers, or two `.eq()` queries.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_ID = /^[A-Za-z0-9_-]{1,200}$/;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

/** Ids and slugs as stored by the app (uuid, cuid, or plain slug). */
export function isSafeId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ID.test(value);
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

/** Quotes a value so it stays a single operand inside an `.or()` expression. */
export function quoteFilterValue(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** Case-insensitive "contains" over several fixed columns, safe for user input. */
export function ilikeAnyFilter(columns: readonly string[], term: string): string {
  const pattern = quoteFilterValue(`%${escapeLike(term)}%`);
  return columns.map((column) => `${column}.ilike.${pattern}`).join(',');
}

export function parsePagination(
  pageValue: string | null,
  limitValue: string | null,
  { defaultLimit = 20, maxLimit = 100, maxPage = 100_000 } = {},
) {
  const rawPage = Number.parseInt(pageValue ?? '', 10);
  const rawLimit = Number.parseInt(limitValue ?? '', 10);
  const page = Number.isFinite(rawPage) ? Math.min(Math.max(rawPage, 1), maxPage) : 1;
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), maxLimit) : defaultLimit;
  return { page, limit, offset: (page - 1) * limit };
}

type DbError = { code?: string | null; message?: string } | null | undefined;

export const isUniqueViolation = (error: DbError) => error?.code === '23505';
export const isMissingFunction = (error: DbError) => error?.code === 'PGRST202' || error?.code === '42883';
export const isMissingRelation = (error: DbError) => error?.code === '42P01' || error?.code === 'PGRST205';
export const isMissingColumn = (error: DbError) => error?.code === '42703' || error?.code === 'PGRST204';

export function chunk<T>(items: readonly T[], size = 100): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) chunks.push(items.slice(index, index + size));
  return chunks;
}

/**
 * Reads every row in ranges, so the PostgREST `max_rows` cap never silently
 * truncates a result. `page` must apply a stable order and `.range(from, to)`.
 * Throws on error and when `maxRows` is exceeded.
 */
export async function fetchAllRows<T = any>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  { pageSize = 1000, maxRows = 200_000 } = {},
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + pageSize - 1);
    if (error) throw error;
    // Stop only on an empty page: the server may cap pages below `pageSize`.
    if (!data || data.length === 0) return rows;
    rows.push(...data);
    if (rows.length > maxRows) throw new Error(`Result exceeds ${maxRows} rows`);
  }
}

export const firstOf = <T,>(value: T | T[] | null | undefined): T | null =>
  (Array.isArray(value) ? value[0] : value) ?? null;
