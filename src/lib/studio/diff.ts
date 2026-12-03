/** Line differences between two texts (longest common subsequence). Pure. */
export interface DiffLine {
  kind: 'same' | 'added' | 'removed';
  text: string;
}

const MAX_CELLS = 4_000_000;

export function diffLines(before: string, after: string): DiffLine[] {
  const a = before ? before.split('\n') : [];
  const b = after ? after.split('\n') : [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;

  const line = (kind: DiffLine['kind']) => (text: string): DiffLine => ({ kind, text });
  const middleA = a.slice(start, a.length - end);
  const middleB = b.slice(start, b.length - end);
  const result = a.slice(0, start).map(line('same'));

  if ((middleA.length + 1) * (middleB.length + 1) > MAX_CELLS) {
    // Too large to compare line by line: show it as replaced.
    result.push(...middleA.map(line('removed')), ...middleB.map(line('added')));
  } else {
    const width = middleB.length + 1;
    const common = new Uint32Array((middleA.length + 1) * width);
    for (let i = middleA.length - 1; i >= 0; i -= 1) {
      for (let j = middleB.length - 1; j >= 0; j -= 1) {
        common[i * width + j] = middleA[i] === middleB[j]
          ? common[(i + 1) * width + j + 1] + 1
          : Math.max(common[(i + 1) * width + j], common[i * width + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < middleA.length || j < middleB.length) {
      if (i < middleA.length && j < middleB.length && middleA[i] === middleB[j]) {
        result.push({ kind: 'same', text: middleA[i] });
        i += 1;
        j += 1;
      } else if (i < middleA.length && (j >= middleB.length || common[(i + 1) * width + j] >= common[i * width + j + 1])) {
        result.push({ kind: 'removed', text: middleA[i] });
        i += 1;
      } else {
        result.push({ kind: 'added', text: middleB[j] });
        j += 1;
      }
    }
  }

  result.push(...a.slice(a.length - end).map(line('same')));
  return result;
}

export interface StanzaPair {
  /** null: this stanza does not exist on that side. */
  before: string | null;
  after: string | null;
  changed: boolean;
}

/** Blank lines separate stanzas; a stanza is shown whole so it renders as published. */
const stanzas = (source: string) =>
  source.replace(/\r\n?/g, '\n').split(/\n(?:[ \t]*\n)+/).map(part => part.replace(/^\n+|\n+$/g, '')).filter(Boolean);

/** Two versions of a song's text lined up stanza by stanza. */
export function alignStanzas(before: string, after: string): StanzaPair[] {
  const encode = (source: string) => stanzas(source).map(part => part.replaceAll('\n', '\u0001')).join('\n');
  const decode = (text: string) => text.replaceAll('\u0001', '\n');
  const pairs: StanzaPair[] = [];
  let removed: string[] = [];
  let added: string[] = [];
  const flush = () => {
    for (let index = 0; index < Math.max(removed.length, added.length); index += 1) {
      pairs.push({ before: removed[index] ?? null, after: added[index] ?? null, changed: true });
    }
    removed = [];
    added = [];
  };
  for (const line of diffLines(encode(before), encode(after))) {
    if (line.kind === 'removed') removed.push(decode(line.text));
    else if (line.kind === 'added') added.push(decode(line.text));
    else {
      flush();
      pairs.push({ before: decode(line.text), after: decode(line.text), changed: false });
    }
  }
  flush();
  return pairs;
}
