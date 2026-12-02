import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { getClerkSession } from '@/lib/api-middleware';
import { FileType } from '@/types/song-files';
import { isSafeId, isUniqueViolation, isUuid } from '@/lib/postgrest';
import { findSongByIdOrSlug } from '@/lib/song-lookup';
import { MAX_DESCRIPTION_LENGTH } from '@/lib/song-payload';
import { MAX_FILE_BYTES, SNIFF_BYTES, declaredFileType, sanitizeFileName, validateUpload } from '@/lib/upload-validation';

type UploadDetails = {
  fileName: string;
  fileType: FileType;
  fileSize: number;
  mimeType: string;
  description: string;
  extension: string;
};

/** The declared name only selects the expected type; the content is verified after upload. */
function getUploadDetails(body: unknown): UploadDetails | { error: string } {
  if (!body || typeof body !== 'object') {
    return { error: 'Dados de upload inválidos' };
  }

  const { fileName, fileType, fileSize, description } = body as Record<string, unknown>;
  if (typeof fileName !== 'string' || typeof fileType !== 'string' || typeof fileSize !== 'number' || typeof description !== 'string') {
    return { error: 'Dados de upload incompletos' };
  }
  if (!Object.values(FileType).includes(fileType as FileType) || !description.trim() || description.length > MAX_DESCRIPTION_LENGTH) {
    return { error: 'Tipo e descrição do ficheiro são obrigatórios' };
  }
  const declared = declaredFileType(fileName, fileType as FileType);
  if (!declared) {
    return { error: 'A extensão do ficheiro não corresponde ao tipo selecionado' };
  }
  const maxSize = MAX_FILE_BYTES[declared.kind];
  if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > maxSize) {
    return { error: `Ficheiro demasiado grande. Máximo: ${maxSize / 1024 / 1024}MB` };
  }

  return {
    fileName: sanitizeFileName(fileName),
    fileType: fileType as FileType,
    fileSize,
    mimeType: declared.mimeType,
    description: description.trim(),
    extension: declared.extension
  };
}

/** Reads only the first bytes of a stored object. */
async function readObjectHead(storagePath: string): Promise<Uint8Array | null> {
  const { data, error } = await supabase.storage.from('songs').createSignedUrl(storagePath, 60);
  if (error || !data) return null;
  const response = await fetch(data.signedUrl, { headers: { Range: `bytes=0-${SNIFF_BYTES - 1}` } });
  if (!response.ok || !response.body) return null;
  // Stop after the head even if the server ignores the Range header.
  const reader = response.body.getReader();
  const bytes: number[] = [];
  while (bytes.length < SNIFF_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes.push(...value.subarray(0, SNIFF_BYTES - bytes.length));
  }
  await reader.cancel().catch(() => {});
  return Uint8Array.from(bytes);
}

async function requireUploadSession() {
  const session = await getClerkSession();
  if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'REVIEWER')) {
    return null;
  }
  return session;
}

async function findSong(songIdOrSlug: string) {
  const { song, error } = await findSongByIdOrSlug(songIdOrSlug);
  return !error && song?.currentVersionId && isSafeId(song.id) ? song : null;
}

/**
 * Creates a short-lived URL so the browser can send a file directly to Storage.
 * This keeps large files out of Vercel's 1 MB function request limit.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireUploadSession();
  if (!session) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  try {
    const details = getUploadDetails(await req.json());
    if ('error' in details) {
      return NextResponse.json({ error: details.error }, { status: 400 });
    }

    const { id: songIdOrSlug } = await params;
    const song = await findSong(songIdOrSlug);
    if (!song) {
      return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });
    }

    const fileId = crypto.randomUUID();
    const storagePath = `songs/${song.id}/files/${fileId}.${details.extension}`;
    const { data, error } = await supabase.storage
      .from('songs')
      .createSignedUploadUrl(storagePath, { upsert: false });

    if (error || !data) {
      console.error('Error creating signed upload URL:', error);
      return NextResponse.json({ error: 'Não foi possível preparar o upload' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      fileId,
      storagePath,
      token: data.token,
      contentType: details.mimeType
    });
  } catch (error) {
    console.error('Error preparing direct song file upload:', error);
    return NextResponse.json({ error: 'Erro interno ao preparar o upload' }, { status: 500 });
  }
}

/** Registers a file after its direct upload to Storage succeeds. */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await requireUploadSession();
  if (!session) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const details = getUploadDetails(body);
    if ('error' in details) {
      return NextResponse.json({ error: details.error }, { status: 400 });
    }

    const fileId = typeof body.fileId === 'string' ? body.fileId : '';
    if (!isUuid(fileId)) {
      return NextResponse.json({ error: 'Identificador de ficheiro inválido' }, { status: 400 });
    }

    const { id: songIdOrSlug } = await params;
    const song = await findSong(songIdOrSlug);
    if (!song) {
      return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });
    }

    const storagePath = `songs/${song.id}/files/${fileId}.${details.extension}`;
    const folder = `songs/${song.id}/files`;
    const storedFileName = `${fileId}.${details.extension}`;
    const { data: storedFiles, error: storageError } = await supabase.storage
      .from('songs')
      .list(folder, { limit: 1000, search: storedFileName });
    const storedFile = storedFiles?.find(file => file.name === storedFileName);

    if (storageError || !storedFile) {
      return NextResponse.json({ error: 'O ficheiro não foi encontrado no armazenamento' }, { status: 404 });
    }

    // A registered file must never be re-validated or removed by a repeated call.
    const { data: registered, error: registeredError } = await supabase
      .from('SongFile').select('id').eq('id', fileId).maybeSingle();
    if (registeredError) throw registeredError;
    if (registered) {
      return NextResponse.json({ error: 'O ficheiro já está registado' }, { status: 409 });
    }

    // Size, content type and content are all taken from the stored object.
    const storedSize = Number(storedFile.metadata?.size);
    const storedType = String(storedFile.metadata?.mimetype || '');
    const head = await readObjectHead(storagePath);
    if (!head) {
      return NextResponse.json({ error: 'Não foi possível verificar o ficheiro enviado' }, { status: 502 });
    }
    const checked = validateUpload(head, storedSize, details.fileType);
    if (!checked.ok || checked.file.mimeType !== details.mimeType || storedType !== details.mimeType) {
      await supabase.storage.from('songs').remove([storagePath]);
      return NextResponse.json(
        { error: checked.ok ? 'O conteúdo do ficheiro não corresponde à extensão' : checked.error },
        { status: 400 }
      );
    }

    const { data: songFile, error: dbError } = await supabase
      .from('SongFile')
      .insert({
        id: fileId,
        songVersionId: song.currentVersionId,
        fileType: details.fileType,
        fileName: details.fileName,
        fileKey: storagePath,
        fileSize: storedSize,
        mimeType: checked.file.mimeType,
        description: details.description,
        isPrincipal: false,
        uploadedById: session.user.id,
        uploadedAt: new Date().toISOString()
      })
      .select()
      .single();

    if (dbError) {
      console.error('Error registering uploaded song file:', { code: dbError.code });
      // A duplicate means a concurrent call registered this very object: keep it.
      if (!isUniqueViolation(dbError)) await supabase.storage.from('songs').remove([storagePath]);
      return NextResponse.json({ error: 'Erro ao guardar informação do ficheiro na base de dados' }, { status: 500 });
    }

    return NextResponse.json({ success: true, file: songFile });
  } catch (error) {
    console.error('Error completing direct song file upload:', error);
    return NextResponse.json({ error: 'Erro interno ao concluir o upload' }, { status: 500 });
  }
}
