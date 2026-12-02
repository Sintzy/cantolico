/** Removes secrets and personal data from values before they are logged. */

const SENSITIVE_KEY = /pass(word)?|token|secret|api_?key|authorization|credit_?card|ssn|cvv|e-?mail/i;

export function redactSensitive(value: unknown, depth = 0): unknown {
  if (!value || typeof value !== 'object') return value;
  if (depth > 5) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.map(item => redactSensitive(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, SENSITIVE_KEY.test(key) ? '[REDACTED]' : redactSensitive(item, depth + 1)]),
  );
}

export function redactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    // Copied first: the loop changes the parameters it is iterating.
    // eslint-disable-next-line unicorn/no-useless-spread
    for (const key of [...parsed.searchParams.keys()]) {
      if (SENSITIVE_KEY.test(key)) parsed.searchParams.set(key, 'REDACTED');
    }
    return parsed.toString();
  } catch {
    return url.split('?')[0];
  }
}
