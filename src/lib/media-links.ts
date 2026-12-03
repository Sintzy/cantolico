/** Embeddable players for the links stored with a song. */

const SPOTIFY_TYPES = new Set(['album', 'artist', 'episode', 'playlist', 'show', 'track']);

export function spotifyEmbed(url: string): string | null {
  const embed = (type?: string, id?: string) =>
    type && id && SPOTIFY_TYPES.has(type) ? `https://open.spotify.com/embed/${type}/${id}` : null;
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean);
    const index = parts.findIndex(part => SPOTIFY_TYPES.has(part));
    return index === -1 ? null : embed(parts[index], parts[index + 1]);
  } catch {
    const match = url.match(/^spotify:([a-z]+):([^?/#]+)$/i);
    return match ? embed(match[1].toLowerCase(), match[2]) : null;
  }
}

export function youtubeId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const id = parsed.hostname === 'youtu.be' ? parsed.pathname.slice(1) : parsed.searchParams.get('v');
    return id && /^[\w-]{6,20}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export const isHttp = (url: string) => /^https?:\/\//i.test(url);
