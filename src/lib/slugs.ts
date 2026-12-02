/** The single slug generator: strips accents, keeps `a-z0-9` and single hyphens. */
export function slugify(title: string, maxLength = 80): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, maxLength)
    .replace(/-+$/, '');
}

/** Converte um título numa slug URL-friendly */
export function titleToSlug(title: string): string {
  return slugify(title);
}

/** Returns `base`, or `base-1`, `base-2`… whichever `isTaken` rejects first. */
export async function firstFreeSlug(
  base: string,
  isTaken: (candidate: string) => Promise<boolean>,
  maxAttempts = 1000,
): Promise<string> {
  for (let suffix = 0; suffix < maxAttempts; suffix += 1) {
    const candidate = suffix === 0 ? base : `${base}-${suffix}`;
    if (!(await isTaken(candidate))) return candidate;
  }
  throw new Error('Não foi possível gerar uma slug única.');
}
