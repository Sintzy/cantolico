const BANNER_FIELDS = ['title', 'message', 'type', 'position', 'priority', 'isActive', 'pages', 'startDate', 'endDate'] as const;

/** Copies only the editable banner columns from a request body. */
export function pickBannerFields(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object') return {};
  const source = body as Record<string, unknown>;
  return Object.fromEntries(BANNER_FIELDS.filter(key => source[key] !== undefined).map(key => [key, source[key]]));
}
