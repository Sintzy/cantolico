import { absoluteUrl } from './base';

/** What search engines are told about a song. People often search for a line of the lyrics. */

const MAX_DESCRIPTION = 160;

export interface SeoSong {
  title: string;
  slug: string;
  author?: string | null;
  createdAt?: string | null;
  moments?: string[];
  tags?: string[];
  /** Without chords. */
  lyrics: string;
}

/** Opens with the song and runs on into its first lines, as far as a result snippet shows. */
export function songDescription({ title, author, lyrics, moments = [] }: SeoSong): string {
  const intro = `Letra e acordes de «${title}»${author ? `, de ${author}` : ''}`;
  const lines = lyrics.replace(/\s+/g, ' ').trim();
  const text = lines
    ? `${intro}: ${lines}`
    : `${intro}${moments.length ? `, para ${moments.join(', ')}` : ''}. Cântico católico em português.`;
  if (text.length <= MAX_DESCRIPTION) return text;
  const shortened = text.slice(0, MAX_DESCRIPTION - 1);
  return `${shortened.slice(0, Math.max(shortened.lastIndexOf(' '), intro.length)).replace(/[\s,;:.]+$/, '')}…`;
}

export function songStructuredData({ title, slug, author, createdAt, moments = [], tags = [], lyrics }: SeoSong) {
  const url = absoluteUrl(`/musics/${slug}`);
  return {
    '@context': 'https://schema.org',
    '@type': 'MusicComposition',
    name: title,
    url,
    inLanguage: 'pt-PT',
    genre: ['Música Católica', 'Liturgia'],
    keywords: [`${title} letra`, `${title} acordes`, ...moments, ...tags, 'cânticos católicos'].join(', '),
    publisher: { '@type': 'Organization', name: 'Cantólico', url: absoluteUrl('/') },
    ...(author ? { composer: { '@type': 'Person', name: author } } : {}),
    ...(createdAt ? { datePublished: createdAt } : {}),
    ...(lyrics ? { lyrics: { '@type': 'CreativeWork', inLanguage: 'pt-PT', text: lyrics } } : {}),
  };
}
