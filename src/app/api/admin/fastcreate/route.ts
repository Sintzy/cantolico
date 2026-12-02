import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { randomUUID } from 'crypto';
import { getClerkSession } from '@/lib/api-middleware';
import { normalizeSongSource, toLyricsText } from '@/lib/music';
import { firstFreeSlug, slugify } from '@/lib/slugs';
import { isUniqueViolation } from '@/lib/postgrest';
import { deleteSong } from '@/lib/song-deletion';
import { revalidateSongs } from '@/lib/revalidate-songs';
import {
  MAX_AUTHOR_LENGTH, MAX_DESCRIPTION_LENGTH, ValidationError,
  parseCapo, parseInstrument, parseMoments, parseOptionalText, parseOptionalUrl,
  parseSongType, parseSourceText, parseTags, parseTitle,
} from '@/lib/song-payload';
import {
  MAX_FILES_PER_REQUEST, MAX_TOTAL_UPLOAD_BYTES, sanitizeFileName, validateUpload,
  type DetectedFile,
} from '@/lib/upload-validation';

interface PreparedFile {
  bytes: Uint8Array;
  detected: DetectedFile;
  fileName: string;
  description: string;
}

/** `files` is a JSON list of `{ fileType, fileName, description }`, with the data in `file_N`. */
async function readFiles(formData: FormData): Promise<PreparedFile[]> {
  const json = formData.get('files')?.toString();
  if (!json) return [];
  let list: unknown;
  try { list = JSON.parse(json); } catch { throw new ValidationError('Lista de ficheiros inválida'); }
  if (!Array.isArray(list) || list.length > MAX_FILES_PER_REQUEST) throw new ValidationError('Lista de ficheiros inválida');

  const prepared: PreparedFile[] = [];
  let total = 0;
  for (let index = 0; index < list.length; index++) {
    const meta = (list[index] ?? {}) as { fileType?: unknown; fileName?: unknown; description?: unknown };
    const file = formData.get(`file_${index}`);
    if (!(file instanceof File) || (meta.fileType !== 'PDF' && meta.fileType !== 'AUDIO')) {
      throw new ValidationError(`Dados inválidos para o ficheiro ${index + 1}`);
    }
    total += file.size;
    if (total > MAX_TOTAL_UPLOAD_BYTES) throw new ValidationError('O tamanho total dos ficheiros é excessivo');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const checked = validateUpload(bytes, bytes.length, meta.fileType);
    if (!checked.ok) throw new ValidationError(`${sanitizeFileName(file.name)}: ${checked.error}`);
    const fileName = sanitizeFileName(typeof meta.fileName === 'string' ? meta.fileName : file.name);
    prepared.push({
      bytes,
      detected: checked.file,
      fileName,
      description: parseOptionalText(meta.description, 'Descrição', MAX_DESCRIPTION_LENGTH) ?? fileName,
    });
  }
  return prepared;
}

export async function POST(req: NextRequest) {
  const session = await getClerkSession();
  if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'REVIEWER')) {
    return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
  }

  let songId: string | null = null;
  const uploaded: string[] = [];
  try {
    const formData = await req.formData();
    const text = (key: string) => formData.get(key)?.toString() ?? '';

    const type = parseSongType(text('type'));
    const rawText = parseSourceText(text('markdown'));
    const sourceText = type === 'ACORDES' ? normalizeSongSource(rawText) : '';
    if (type === 'ACORDES' && !sourceText.trim()) throw new ValidationError('Letra/acordes é obrigatória para o tipo Acordes');

    const song = {
      title: parseTitle(text('title')),
      author: parseOptionalText(text('author'), 'Autor', MAX_AUTHOR_LENGTH),
      type,
      mainInstrument: parseInstrument(text('instrument') || 'GUITARRA'),
      capo: parseCapo(text('capo')),
      moments: parseMoments(text('moments') || '[]'),
      tags: parseTags(text('tags')),
    };
    const spotifyLink = parseOptionalUrl(text('spotifyLink'), 'Spotify');
    const youtubeLink = parseOptionalUrl(text('youtubeLink'), 'YouTube');
    const files = await readFiles(formData);

    const base = slugify(song.title) || 'cantico';
    const isTaken = async (candidate: string) => {
      const { data, error } = await supabase.from('Song').select('id').eq('slug', candidate).limit(1);
      if (error) throw error;
      return Boolean(data?.length);
    };
    const id = randomUUID();
    let slug = '';
    for (let attempt = 0; ; attempt++) {
      slug = await firstFreeSlug(base, isTaken);
      const { error } = await supabase.from('Song').insert({ id, ...song, slug });
      if (!error) break;
      if (!isUniqueViolation(error) || attempt >= 2) throw error;
    }
    songId = id;

    const versionId = randomUUID();
    const { error: versionError } = await supabase.from('SongVersion').insert({
      id: versionId,
      songId: id,
      versionNumber: 1,
      sourceType: type === 'ACORDES' ? 'MARKDOWN' : 'PDF',
      sourceText,
      lyricsPlain: type === 'ACORDES' ? toLyricsText(rawText) : '',
      renderedHtml: '',
      createdById: session.user.id,
      spotifyLink,
      youtubeLink,
    });
    if (versionError) throw versionError;

    const { error: linkError } = await supabase.from('Song').update({ currentVersionId: versionId }).eq('id', id);
    if (linkError) throw linkError;

    for (const [index, file] of files.entries()) {
      const fileId = randomUUID();
      const storagePath = `songs/${id}/${fileId}.${file.detected.extension}`;
      const { error: uploadError } = await supabase.storage
        .from('songs').upload(storagePath, file.bytes, { contentType: file.detected.mimeType });
      if (uploadError) throw uploadError;
      uploaded.push(storagePath);
      const { error: fileError } = await supabase.from('SongFile').insert({
        id: fileId,
        songVersionId: versionId,
        fileType: file.detected.kind,
        fileName: file.fileName,
        description: file.description,
        fileKey: storagePath,
        fileSize: file.bytes.length,
        mimeType: file.detected.mimeType,
        isPrincipal: index === 0 && file.detected.kind === 'PDF',
        uploadedById: session.user.id,
      });
      if (fileError) throw fileError;
    }

    await revalidateSongs();
    return NextResponse.json({ success: true, songId: id, slug });
  } catch (error) {
    if (error instanceof ValidationError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error('[FASTCREATE]', { message: (error as { message?: string })?.message });
    if (songId) {
      try {
        if (uploaded.length) await supabase.storage.from('songs').remove(uploaded);
        await deleteSong(songId, { removeMassReferences: false });
      } catch (cleanupError) {
        console.error('[FASTCREATE] cleanup incomplete', { songId, message: (cleanupError as { message?: string })?.message });
      }
    }
    return NextResponse.json({ error: 'Erro ao criar música' }, { status: 500 });
  }
}
