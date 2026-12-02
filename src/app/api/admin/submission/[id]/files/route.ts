import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { logger } from '@/lib/logger';
import { LogCategory } from '@/types/logging';
import { getClientIP } from '@/lib/utils';
import { getClerkSession } from '@/lib/api-middleware';
import { isUuid } from '@/lib/postgrest';
import {
  MAX_FILES_PER_REQUEST, MAX_TOTAL_UPLOAD_BYTES, sanitizeFileName, validateUpload,
} from '@/lib/upload-validation';
import { listSubmissionObjects, readSubmissionMetadata, writeSubmissionMetadata } from '@/lib/submission-files';

type RouteContext = { params: Promise<{ id: string }> };

const kindOf = (name: string) =>
  /\.pdf$/i.test(name) ? 'PDF' : /\.(mp3|wav|ogg|m4a|aac)$/i.test(name) ? 'AUDIO' : 'UNKNOWN';

/**
 * GET /api/admin/submission/[id]/files
 * Buscar ficheiros de uma submissão (PDF e MP3 no storage)
 */
export async function GET(req: NextRequest, { params }: RouteContext) {
  const session = await getClerkSession();
  if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'REVIEWER')) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }
  const { id: submissionId } = await params;
  if (!isUuid(submissionId)) return NextResponse.json({ error: 'Submissão não encontrada' }, { status: 404 });

  try {
    const objects = (await listSubmissionObjects(submissionId)).filter((file) => !file.name.startsWith('.'));
    if (objects.length === 0) return NextResponse.json({ files: [] });

    const metadata = await readSubmissionMetadata(submissionId);
    const paths = objects.map((file) => `songs/${submissionId}/${file.name}`);
    const { data: signed, error: signError } = await supabase.storage.from('songs').createSignedUrls(paths, 3600);
    if (signError) throw signError;
    const urlByPath = new Map((signed || []).map((entry) => [entry.path, entry.signedUrl]));

    return NextResponse.json({
      files: objects.map((file) => {
        const storageKey = `songs/${submissionId}/${file.name}`;
        const meta = metadata[file.name] || {};
        return {
          id: file.id,
          fileName: meta.fileName || file.name,
          fileType: kindOf(file.name),
          fileSize: file.metadata?.size || 0,
          signedUrl: urlByPath.get(storageKey) || null,
          uploadedAt: file.created_at,
          storageKey,
          description: meta.description || '',
          isPrincipal: Boolean(meta.isPrincipal),
          storageFileName: file.name,
        };
      }),
    });
  } catch (error) {
    logger.error('Error fetching submission files', {
      category: LogCategory.SYSTEM,
      domain: { submission_id: submissionId },
      network: { ip_address: getClientIP(req.headers) },
      error: { error_message: error instanceof Error ? error.message : String(error) },
      tags: ['submission-files', 'error'],
    });
    return NextResponse.json({ error: 'Erro ao buscar ficheiros da submissão' }, { status: 500 });
  }
}

/**
 * POST /api/admin/submission/[id]/files
 * Upload new files to a submission. All files are validated before any is stored.
 */
export async function POST(req: NextRequest, { params }: RouteContext) {
  const session = await getClerkSession();
  if (!session || session.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }
  const { id: submissionId } = await params;
  if (!isUuid(submissionId)) return NextResponse.json({ error: 'Submissão não encontrada' }, { status: 404 });

  const uploaded: string[] = [];
  try {
    const formData = await req.formData();
    const files = formData.getAll('files').filter((value): value is File => value instanceof File);
    if (files.length === 0) return NextResponse.json({ error: 'Nenhum ficheiro fornecido' }, { status: 400 });
    if (files.length > MAX_FILES_PER_REQUEST || files.reduce((total, file) => total + file.size, 0) > MAX_TOTAL_UPLOAD_BYTES) {
      return NextResponse.json({ error: 'Demasiados ficheiros ou tamanho total excedido' }, { status: 400 });
    }

    const { data: submission, error: submissionError } = await supabase
      .from('SongSubmission').select('id').eq('id', submissionId).maybeSingle();
    if (submissionError) throw submissionError;
    if (!submission) return NextResponse.json({ error: 'Submissão não encontrada' }, { status: 404 });

    const prepared = [];
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const checked = validateUpload(bytes, bytes.length);
      if (!checked.ok) {
        return NextResponse.json({ error: `${sanitizeFileName(file.name)}: ${checked.error}` }, { status: 400 });
      }
      prepared.push({ bytes, detected: checked.file, displayName: sanitizeFileName(file.name) });
    }

    const metadata = await readSubmissionMetadata(submissionId);
    const results = [];
    for (const { bytes, detected, displayName } of prepared) {
      const storageName = `${randomUUID()}.${detected.extension}`;
      const storageKey = `songs/${submissionId}/${storageName}`;
      const { data, error } = await supabase.storage
        .from('songs').upload(storageKey, bytes, { contentType: detected.mimeType, upsert: false });
      if (error) throw error;
      uploaded.push(storageKey);
      metadata[storageName] = { fileName: displayName, fileType: detected.kind, description: '' };

      const { data: signed } = await supabase.storage.from('songs').createSignedUrl(storageKey, 3600);
      results.push({
        id: (data as { id?: string } | null)?.id || storageName,
        fileName: displayName,
        fileType: detected.kind,
        fileSize: bytes.length,
        signedUrl: signed?.signedUrl || null,
        uploadedAt: new Date().toISOString(),
        storageKey,
        storageFileName: storageName,
        description: '',
      });
    }
    await writeSubmissionMetadata(submissionId, metadata);

    return NextResponse.json({ files: results });
  } catch (error) {
    if (uploaded.length) await supabase.storage.from('songs').remove(uploaded);
    logger.error('Error uploading files to submission', {
      category: LogCategory.UPLOAD,
      domain: { submission_id: submissionId },
      error: { error_message: error instanceof Error ? error.message : String(error) },
      tags: ['submission-files', 'upload', 'error'],
    });
    return NextResponse.json({ error: 'Erro ao enviar ficheiros para a submissão' }, { status: 500 });
  }
}
