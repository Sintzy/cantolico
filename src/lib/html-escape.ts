const ENTITIES: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
};

/** Escapes a value for HTML text or a quoted attribute. */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, (character) => ENTITIES[character]);
}

/** Email subjects are header text: no line breaks or control characters. */
export function sanitizeSubject(value: string, maxLength = 200): string {
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is being removed
  return value.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, maxLength);
}

/** `ana@example.com` becomes `a***@example.com`, for logs. */
export function maskEmail(value: unknown): string {
  if (typeof value !== 'string') return '';
  const at = value.lastIndexOf('@');
  return at > 0 ? `${value[0]}***${value.slice(at)}` : '***';
}
