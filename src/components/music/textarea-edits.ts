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
