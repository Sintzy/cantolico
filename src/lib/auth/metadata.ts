/**
 * Free-form Clerk metadata an administrator may edit. Role, moderation and
 * account linkage keys are deliberately absent: they have dedicated actions.
 */
const ALLOWED = {
  publicMetadata: [] as string[],
  privateMetadata: ['adminNote'],
};

type Update = { publicMetadata?: Record<string, unknown>; privateMetadata?: Record<string, unknown> };

/** Returns null if anything outside the allow-list (or nothing at all) is requested. */
export function sanitizeMetadataUpdate(input: Record<string, unknown>): Update | null {
  const update: Update = {};
  for (const section of ['publicMetadata', 'privateMetadata'] as const) {
    const value = input[section];
    if (value === undefined) continue;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const entries = Object.entries(value);
    const valid = entries.every(([key, item]) =>
      ALLOWED[section].includes(key) && (item === null || (typeof item === 'string' && item.length <= 500)));
    if (!valid) return null;
    if (entries.length) update[section] = Object.fromEntries(entries);
  }
  return Object.keys(update).length ? update : null;
}
