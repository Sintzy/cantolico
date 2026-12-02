/**
 * In-memory stand-in for the parts of supabase-js the routes use.
 *
 * `select` returns whole rows, so fixtures carry embedded relations (`User`,
 * `submitter`, ...) as nested properties. Anything not implemented throws, and
 * database functions answer "missing", as before the migrations are applied.
 */

export type Row = Record<string, any>;
type DbError = { code: string; message: string };
type Filter = (row: Row) => boolean;

const same = (a: unknown, b: unknown) => (a === null || a === undefined || b === null || b === undefined ? a === b : String(a) === String(b));

function likeToRegExp(pattern: string) {
  let source = '';
  for (let index = 0; index < pattern.length; index += 1) {
    let char = pattern[index];
    if (char === '%') { source += '.*'; continue; }
    if (char === '_') { source += '.'; continue; }
    if (char === '\\') char = pattern[++index] ?? '';
    source += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`, 'is');
}

export function createFakeSupabase(seed: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = structuredClone(seed);
  const objects = new Map<string, Uint8Array>();
  const writes: Array<{ table: string; action: string }> = [];
  const rpcCalls: string[] = [];
  /** Tables that answer as if their migration had not been applied. */
  const missing = new Set<string>();

  function from(table: string) {
    const filters: Filter[] = [];
    const orders: Array<[string, boolean]> = [];
    let action: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
    let payload: any;
    let counting = false;
    let headOnly = false;
    let window: [number, number] | null = null;

    function run(): { data: any; error: DbError | null; count: number | null } {
      if (missing.has(table)) return { data: null, error: { code: '42P01', message: `relation ${table} does not exist` }, count: null };
      const rows = (tables[table] ??= []);
      let affected: Row[];
      if (action === 'insert' || action === 'upsert') {
        const incoming: Row[] = structuredClone(Array.isArray(payload) ? payload : [payload]);
        affected = [];
        for (const row of incoming) {
          const existing = row.id === undefined ? undefined : rows.find((other) => same(other.id, row.id));
          if (existing && action === 'insert') return { data: null, error: { code: '23505', message: 'duplicate key' }, count: null };
          if (existing) continue;
          rows.push(row);
          affected.push(row);
        }
        writes.push({ table, action });
      } else {
        affected = rows.filter((row) => filters.every((filter) => filter(row)));
        if (action === 'update') {
          affected.forEach((row) => Object.assign(row, structuredClone(payload)));
          if (affected.length) writes.push({ table, action });
        }
        if (action === 'delete') {
          tables[table] = rows.filter((row) => !affected.includes(row));
          if (affected.length) writes.push({ table, action });
        }
      }
      const count = counting ? affected.length : null;
      let result = [...affected];
      for (const [column, ascending] of orders.toReversed()) {
        result.sort((a, b) => (a[column] === b[column] ? 0 : (a[column] > b[column] ? 1 : -1) * (ascending ? 1 : -1)));
      }
      if (window) result = result.slice(window[0], window[1] + 1);
      return { data: headOnly ? null : structuredClone(result), error: null, count };
    }

    const where = (filter: Filter) => { filters.push(filter); return query; };
    const compare = (column: string, value: any, test: (sign: number) => boolean) =>
      where((row) => row[column] !== null && row[column] !== undefined && test(row[column] > value ? 1 : row[column] < value ? -1 : 0));

    const query: any = {
      select(_columns?: string, options?: { count?: string; head?: boolean }) {
        counting ||= Boolean(options?.count);
        headOnly ||= Boolean(options?.head);
        return query;
      },
      insert(value: unknown) { action = 'insert'; payload = value; return query; },
      upsert(value: unknown) { action = 'upsert'; payload = value; return query; },
      update(value: unknown) { action = 'update'; payload = value; return query; },
      delete(options?: { count?: string }) { action = 'delete'; counting ||= Boolean(options?.count); return query; },
      eq: (column: string, value: unknown) => where((row) => same(row[column], value)),
      neq: (column: string, value: unknown) => where((row) => !same(row[column], value)),
      in: (column: string, values: unknown[]) => where((row) => values.some((value) => same(row[column], value))),
      ilike: (column: string, pattern: string) => where((row) => likeToRegExp(pattern).test(String(row[column] ?? ''))),
      is: (column: string, value: unknown) => where((row) => (row[column] ?? null) === value),
      not(column: string, operator: string, value: unknown) {
        if (operator !== 'is') throw new Error(`fake not(${operator}) is not implemented`);
        return where((row) => (row[column] ?? null) !== value);
      },
      gt: (column: string, value: unknown) => compare(column, value, (sign) => sign > 0),
      gte: (column: string, value: unknown) => compare(column, value, (sign) => sign >= 0),
      lt: (column: string, value: unknown) => compare(column, value, (sign) => sign < 0),
      lte: (column: string, value: unknown) => compare(column, value, (sign) => sign <= 0),
      order(column: string, options?: { ascending?: boolean }) { orders.push([column, options?.ascending !== false]); return query; },
      range(start: number, end: number) { window = [start, end]; return query; },
      limit(size: number) { window = [0, size - 1]; return query; },
      async single() {
        const result = run();
        if (result.error) return result;
        return result.data?.length === 1
          ? { ...result, data: result.data[0] }
          : { ...result, data: null, error: { code: 'PGRST116', message: 'expected one row' } };
      },
      async maybeSingle() {
        const result = run();
        return result.error ? result : { ...result, data: result.data?.[0] ?? null };
      },
      // Mimics the awaitable Supabase query builder.
      // eslint-disable-next-line unicorn/no-thenable
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        new Promise((done) => done(run())).then(resolve, reject),
    };
    return query;
  }

  const bucket = {
    async list(folder: string) {
      const names = [...objects.keys()].filter((key) => key.startsWith(`${folder}/`)).map((key) => key.slice(folder.length + 1));
      return { data: names.filter((name) => !name.includes('/')).map((name) => ({ id: name, name })), error: null };
    },
    async download(key: string) {
      const bytes = objects.get(key);
      return bytes ? { data: new Blob([bytes.slice().buffer as ArrayBuffer]), error: null } : { data: null, error: { message: 'not found' } };
    },
    async upload(key: string, body: Uint8Array | string) {
      objects.set(key, typeof body === 'string' ? new TextEncoder().encode(body) : body);
      return { data: { path: key }, error: null };
    },
    async remove(keys: string[]) {
      keys.forEach((key) => objects.delete(key));
      return { data: [], error: null };
    },
  };

  return {
    tables,
    objects,
    writes,
    rpcCalls,
    missing,
    from,
    async rpc(name: string) {
      rpcCalls.push(name);
      return { data: null, error: { code: 'PGRST202', message: `missing function ${name}` } };
    },
    storage: { from: () => bucket },
  };
}

export type FakeSupabase = ReturnType<typeof createFakeSupabase>;
