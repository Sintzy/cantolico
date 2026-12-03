/** Validates the changes a request makes to a song. */
import { normalizeSongSource } from '@/lib/music';
import {
  MAX_AUTHOR_LENGTH, parseCapo, parseInstrument, parseMoments, parseOptionalText,
  parseOptionalUrl, parseSongType, parseSourceText, parseTags, parseTitle,
} from '@/lib/song-payload';
import { SONG_FIELDS, sameValue, type SongField, type SongState } from './song-state';

const PARSERS: { [F in SongField]: (value: unknown, current: SongState) => SongState[F] } = {
  title: value => parseTitle(value),
  author: value => parseOptionalText(value, 'Autor', MAX_AUTHOR_LENGTH) ?? '',
  type: value => parseSongType(value) as SongState['type'],
  instrument: (value, current) => parseInstrument(value, [current.instrument].filter(Boolean)) as SongState['instrument'],
  capo: value => parseCapo(value) ?? 0,
  moments: (value, current) => parseMoments(value, current.moments),
  tags: value => parseTags(value),
  markdown: value => normalizeSongSource(parseSourceText(value)),
  keyOriginal: value => parseOptionalText(value, 'Tom', 20) ?? '',
  mediaUrl: value => parseOptionalText(value, 'Ficheiro multimédia', 2000) ?? '',
  youtubeLink: value => parseOptionalUrl(value, 'YouTube') ?? '',
  spotifyLink: value => parseOptionalUrl(value, 'Spotify') ?? '',
};

/**
 * Only fields that are present and differ are validated and returned, so values
 * already stored stay as they are and legacy songs remain editable.
 */
export function parseChanges(input: unknown, current: SongState): Partial<SongState> {
  const body = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const changes: Partial<SongState> = {};
  for (const field of SONG_FIELDS) {
    if (body[field] === undefined || sameValue(body[field], current[field])) continue;
    const parsed = PARSERS[field](body[field], current);
    if (!sameValue(parsed, current[field])) Object.assign(changes, { [field]: parsed });
  }
  return changes;
}
