/**
 * The one way a submission becomes a song (used by approve and instant approve).
 *
 * Concurrency: the submission is claimed with a conditional update before
 * anything is created, so only one caller can publish it. The song id is derived
 * from the submission id, which makes a retry safe. Any failure removes what
 * was created and puts the submission back to PENDING.
 */
import { formatTagsForPostgreSQL } from '@/lib/utils';
import { createHash, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeSongSource, toLyricsText } from './music/index';
import { isMissingRelation, isUniqueViolation, isSafeId } from './postgrest';
import { firstFreeSlug, slugify } from './slugs';
import {
  MAX_AUTHOR_LENGTH, MAX_DESCRIPTION_LENGTH, ValidationError,
  parseCapo, parseInstrument, parseMoments, parseOptionalText, parseOptionalUrl,
  parseSongType, parseSourceText, parseTags, parseTitle,
} from './song-payload';
import { sanitizeFileName, validateUpload } from './upload-validation';

export interface ApprovalOverrides {
  title?: unknown;
  author?: unknown;
  markdown?: unknown;
  spotifyLink?: unknown;
  youtubeLink?: unknown;
  instrument?: unknown;
  capo?: unknown;
  moments?: unknown;
  tags?: unknown;
  fileDescriptions?: unknown;
}

type FileMetadata = { fileName?: unknown; description?: unknown; isPrincipal?: unknown };
type MetadataMap = Record<string, FileMetadata>;

export class PublishError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 | 500) {
    super(message);
  }
}

/** Stable uuid for the song created from a submission. */
export function songIdForSubmission(submissionId: string): string {
  const hex = createHash('sha256').update(`cantolico:song:${submissionId}`).digest('hex');
  const variant = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const lenientUrl = (value: unknown) => {
  try { return parseOptionalUrl(value, 'Ligação'); } catch { return null; }
};

function buildSong(submission: any, overrides: ApprovalOverrides | null) {
  const edited = overrides ?? {};
  const pick = <T,>(override: T | undefined, stored: T) => (override === undefined ? stored : override);
  const storedMoments: string[] = Array.isArray(submission.moment) ? submission.moment : [];
  const type = parseSongType(submission.type || 'ACORDES');
  const text = parseSourceText(pick(edited.markdown as string | undefined, submission.tempText));
  const source = type === 'ACORDES' ? normalizeSongSource(text) : '';
  if (type === 'ACORDES' && !source.trim()) throw new ValidationError('Letra da música é obrigatória');

  const instrument = pick(edited.instrument, submission.mainInstrument);
  if (!instrument) throw new ValidationError('Instrumento principal é obrigatório. Usa a revisão completa para o definir.');

  return {
    type,
    title: parseTitle(pick(edited.title, submission.title)),
    author: parseOptionalText(pick(edited.author, submission.author), 'Autor', MAX_AUTHOR_LENGTH),
    instrument: parseInstrument(instrument, [submission.mainInstrument].filter(Boolean)),
    capo: parseCapo(pick(edited.capo, submission.capo)),
    moments: parseMoments(pick(edited.moments, storedMoments), storedMoments),
    tags: parseTags(pick(edited.tags, submission.tags)),
    sourceText: source,
    lyricsPlain: type === 'ACORDES' ? toLyricsText(text) : '',
    spotifyLink: edited.spotifyLink === undefined ? lenientUrl(submission.spotifyLink) : parseOptionalUrl(edited.spotifyLink, 'Spotify'),
    youtubeLink: edited.youtubeLink === undefined ? lenientUrl(submission.youtubeLink) : parseOptionalUrl(edited.youtubeLink, 'YouTube'),
  };
}

/** Removes a (partially) published song. Best effort; reports what failed. */
async function removeSong(db: SupabaseClient, songId: string, storageKeys: string[]): Promise<string[]> {
  const failures: string[] = [];
  const note = (step: string, error: { message: string } | null) => { if (error) failures.push(`${step}: ${error.message}`); };

  const { data: versions, error: versionsError } = await db.from('SongVersion').select('id').eq('songId', songId);
  note('list versions', versionsError);
  const versionIds = (versions || []).map((version: any) => version.id);
  const keys = new Set(storageKeys);
  if (versionIds.length) {
    const { data: files } = await db.from('SongFile').select('fileKey').in('songVersionId', versionIds);
    (files || []).forEach((file: any) => keys.add(file.fileKey));
    note('delete files', (await db.from('SongFile').delete().in('songVersionId', versionIds)).error);
  }
  note('unlink version', (await db.from('Song').update({ currentVersionId: null }).eq('id', songId)).error);
  note('delete versions', (await db.from('SongVersion').delete().eq('songId', songId)).error);
  note('delete song', (await db.from('Song').delete().eq('id', songId)).error);
  if (keys.size) note('remove objects', (await db.storage.from('songs').remove([...keys])).error);
  return failures;
}

async function insertSongWithSlug(db: SupabaseClient, row: Record<string, unknown>, title: string) {
  const base = slugify(title) || 'cantico';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const slug = await firstFreeSlug(base, async (candidate) => {
      const { data, error } = await db.from('Song').select('id').eq('slug', candidate).limit(1);
      if (error) throw new Error(`Slug lookup failed: ${error.message}`);
      return Boolean(data?.length);
    });
    const { error } = await db.from('Song').insert({ ...row, slug });
    if (!error) return slug;
    if (!isUniqueViolation(error)) throw new Error(`Song insert failed: ${error.message}`);
  }
  throw new Error('Não foi possível reservar uma slug.');
}

async function copySubmissionFiles(
  db: SupabaseClient,
  args: { submissionId: string; songId: string; versionId: string; uploaderId: number; edits: MetadataMap; copied: string[] },
) {
  const folder = `songs/${args.submissionId}`;
  const storage = db.storage.from('songs');
  const { data: objects, error } = await storage.list(folder, { limit: 200, sortBy: { column: 'name', order: 'asc' } });
  if (error) throw new Error(`Could not list submission files: ${error.message}`);

  let metadata: MetadataMap = {};
  if (objects?.some((object) => object.name === '.metadata.json')) {
    const { data: file, error: metadataError } = await storage.download(`${folder}/.metadata.json`);
    if (metadataError || !file) throw new Error('Could not read submission file metadata');
    try { metadata = JSON.parse(await file.text()); } catch { metadata = {}; }
  }

  const skipped: string[] = [];
  for (const object of objects || []) {
    // `.md` and `.json` are internal copies of the text and file metadata.
    if (object.name.startsWith('.') || /\.(md|json)$/i.test(object.name)) continue;
    const { data: blob, error: downloadError } = await storage.download(`${folder}/${object.name}`);
    if (downloadError || !blob) throw new Error(`Could not read ${object.name}`);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const checked = validateUpload(bytes, bytes.length);
    if (!checked.ok) { skipped.push(object.name); continue; }

    const edit = args.edits[object.name] || {};
    const original = metadata[object.name] || {};
    const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);
    const fileName = sanitizeFileName(text(edit.fileName) ?? text(original.fileName) ?? object.name);
    const description = (text(edit.description) ?? text(original.description) ?? fileName).slice(0, MAX_DESCRIPTION_LENGTH);

    const fileId = randomUUID();
    const destination = `songs/${args.songId}/${fileId}.${checked.file.extension}`;
    const { error: uploadError } = await storage.upload(destination, bytes, {
      contentType: checked.file.mimeType, upsert: false, cacheControl: '3600',
    });
    if (uploadError) throw new Error(`Could not copy ${object.name}: ${uploadError.message}`);
    args.copied.push(destination);

    const { error: insertError } = await db.from('SongFile').insert({
      id: fileId,
      songVersionId: args.versionId,
      fileType: checked.file.kind,
      fileName,
      description,
      fileKey: destination,
      fileSize: bytes.length,
      mimeType: checked.file.mimeType,
      isPrincipal: checked.file.kind === 'PDF' && Boolean(edit.isPrincipal ?? original.isPrincipal),
      uploadedById: args.uploaderId,
    });
    if (insertError) throw new Error(`Could not register ${object.name}: ${insertError.message}`);
  }
  return skipped;
}

export async function publishSubmission(
  db: SupabaseClient,
  { submissionId, reviewerId, overrides = null }: { submissionId: string; reviewerId: number; overrides?: ApprovalOverrides | null },
) {
  if (!isSafeId(submissionId)) throw new PublishError('Submissão não encontrada', 404);
  const { data: submission, error: fetchError } = await db
    .from('SongSubmission')
    .select('*, submitter:User!submitterId(id, name, email)')
    .eq('id', submissionId)
    .maybeSingle();
  if (fetchError) throw new Error(`Submission lookup failed: ${fetchError.message}`);
  if (!submission) throw new PublishError('Submissão não encontrada', 404);
  if (submission.status !== 'PENDING') throw new PublishError('Esta submissão já foi processada', 409);

  // Validate before claiming, so a bad request leaves no trace.
  let song: ReturnType<typeof buildSong>;
  try {
    song = buildSong(submission, overrides);
  } catch (error) {
    if (error instanceof ValidationError) throw new PublishError(error.message, 400);
    throw error;
  }

  const { data: claimed, error: claimError } = await db
    .from('SongSubmission')
    .update({ status: 'APPROVED', reviewedAt: new Date().toISOString(), reviewerId })
    .eq('id', submissionId)
    .eq('status', 'PENDING')
    .select('id');
  if (claimError) throw new Error(`Could not claim submission: ${claimError.message}`);
  if (!claimed?.length) throw new PublishError('Esta submissão já foi processada', 409);

  const songId = songIdForSubmission(submissionId);
  const versionId = randomUUID();
  const copied: string[] = [];
  let created = false;
  try {
    const { data: existing, error: existingError } = await db
      .from('Song').select('id, slug, currentVersionId').eq('id', songId).maybeSingle();
    if (existingError) throw new Error(`Song lookup failed: ${existingError.message}`);
    if (existing?.currentVersionId) {
      return { songId, slug: existing.slug as string, title: song.title, skippedFiles: [] as string[], submission };
    }
    if (existing) {
      const failures = await removeSong(db, songId, []);
      if (failures.length) throw new Error(`Could not clear a partial publication: ${failures.join('; ')}`);
    }

    const slug = await insertSongWithSlug(db, {
      id: songId,
      title: song.title,
      author: song.author,
      type: song.type,
      mainInstrument: song.instrument,
      capo: song.capo,
      moments: song.moments,
      tags: formatTagsForPostgreSQL(song.tags),
    }, song.title);
    created = true;

    const { error: versionError } = await db.from('SongVersion').insert({
      id: versionId,
      songId,
      versionNumber: 1,
      sourceType: song.type === 'ACORDES' ? 'MARKDOWN' : 'PDF',
      sourceText: song.sourceText,
      lyricsPlain: song.lyricsPlain,
      renderedHtml: '',
      createdById: submission.submitterId,
      spotifyLink: song.spotifyLink,
      youtubeLink: song.youtubeLink,
    });
    if (versionError) throw new Error(`Version insert failed: ${versionError.message}`);

    const { error: linkError } = await db.from('Song').update({ currentVersionId: versionId }).eq('id', songId);
    if (linkError) throw new Error(`Could not set current version: ${linkError.message}`);

    const edits = overrides?.fileDescriptions;
    const skippedFiles = await copySubmissionFiles(db, {
      submissionId, songId, versionId, uploaderId: reviewerId, copied,
      edits: edits && typeof edits === 'object' ? (edits as MetadataMap) : {},
    });

    return { songId, slug, title: song.title, skippedFiles, submission };
  } catch (error) {
    const failures = created ? await removeSong(db, songId, copied) : [];
    const { error: revertError } = await db
      .from('SongSubmission')
      .update({ status: 'PENDING', reviewedAt: null, reviewerId: null })
      .eq('id', submissionId);
    if (revertError && !isMissingRelation(revertError)) failures.push(`revert submission: ${revertError.message}`);
    if (failures.length) console.error('[PUBLISH_SUBMISSION] compensation incomplete', { submissionId, songId, failures });
    throw error;
  }
}
