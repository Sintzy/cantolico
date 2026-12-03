/**
 * Text edits for a controlled textarea that keep the browser's own undo history:
 * `execCommand('insertText')` is the only way to do that.
 */
export function replaceRange(
  field: HTMLTextAreaElement,
  start: number,
  end: number,
  text: string,
  onChange: (value: string) => void,
  selection: [number, number] = [start + text.length, start + text.length],
) {
  field.focus();
  field.setSelectionRange(start, end);
  const inserted = text
    ? document.execCommand('insertText', false, text)
    : document.execCommand('delete');
  if (!inserted) onChange(field.value.slice(0, start) + text + field.value.slice(end));
  requestAnimationFrame(() => field.setSelectionRange(...selection));
}

export const lineIndexAt = (value: string, offset: number) => value.slice(0, offset).split('\n').length - 1;

export const offsetOfLine = (value: string, index: number) =>
  value.split('\n').slice(0, index).reduce((sum, line) => sum + line.length + 1, 0);

/**
 * Applies an edit made outside the textarea (such as placing a chord) as one
 * undoable change, leaving the page and the keyboard focus where they were.
 */
export function applyExternalEdit(field: HTMLTextAreaElement, next: string, onChange: (value: string) => void) {
  const current = field.value;
  let start = 0;
  while (start < current.length && current[start] === next[start]) start++;
  let tail = 0;
  while (tail < current.length - start && tail < next.length - start && current[current.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
  const focused = document.activeElement as HTMLElement | null;
  const { scrollX, scrollY } = window;
  const restore = () => { focused?.focus({ preventScroll: true }); window.scrollTo(scrollX, scrollY); };
  replaceRange(field, start, current.length - tail, next.slice(start, next.length - tail), onChange);
  restore();
  requestAnimationFrame(restore);
}
