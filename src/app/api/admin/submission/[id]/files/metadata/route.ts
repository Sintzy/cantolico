import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import { LogCategory } from '@/types/logging';
import { getClerkSession } from '@/lib/api-middleware';
import { isUuid } from '@/lib/postgrest';
import { MAX_DESCRIPTION_LENGTH } from '@/lib/song-payload';
import { isPlainObjectName, sanitizeFileName } from '@/lib/upload-validation';
import { listSubmissionObjects, readSubmissionMetadata, writeSubmissionMetadata } from '@/lib/submission-files';

export const runtime = 'nodejs';

/**
 * PATCH /api/admin/submission/[id]/files/metadata
 * Persists reviewer edits for submission files in `songs/<submissionId>/.metadata.json`.
 *
 * Body: { filename: "<storageFileName>", fileName?, description?, isPrincipal? }
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getClerkSession();
  if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'REVIEWER')) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }
  const { id: submissionId } = await params;
  if (!isUuid(submissionId)) return NextResponse.json({ error: 'Submissão não encontrada' }, { status: 404 });

  const body = await req.json().catch(() => null) as
    | { filename?: unknown; fileName?: unknown; description?: unknown; isPrincipal?: unknown }
    | null;
  const filename = typeof body?.filename === 'string' ? body.filename.trim() : '';
  if (!body || !isPlainObjectName(filename)) {
    return NextResponse.json({ error: 'filename é obrigatório' }, { status: 400 });
  }
  if (
    (body.fileName !== undefined && (typeof body.fileName !== 'string' || body.fileName.length > 200))
    || (body.description !== undefined && (typeof body.description !== 'string' || body.description.length > MAX_DESCRIPTION_LENGTH))
    || (body.isPrincipal !== undefined && typeof body.isPrincipal !== 'boolean')
  ) {
    return NextResponse.json({ error: 'Metadados inválidos' }, { status: 400 });
  }

  try {
    if (!(await listSubmissionObjects(submissionId)).some((object) => object.name === filename)) {
      return NextResponse.json({ error: 'Ficheiro não encontrado' }, { status: 404 });
    }
    const metadata = await readSubmissionMetadata(submissionId);
    metadata[filename] = {
      ...metadata[filename],
      ...(body.fileName !== undefined ? { fileName: sanitizeFileName(body.fileName as string) } : {}),
      ...(body.description !== undefined ? { description: body.description as string } : {}),
      ...(body.isPrincipal !== undefined ? { isPrincipal: body.isPrincipal as boolean } : {}),
    };
    if (body.isPrincipal === true) {
      for (const key of Object.keys(metadata)) {
        if (key !== filename && metadata[key]?.isPrincipal) metadata[key] = { ...metadata[key], isPrincipal: false };
      }
    }
    await writeSubmissionMetadata(submissionId, metadata);
    return NextResponse.json({ success: true, metadata });
  } catch (error) {
    logger.error('Error updating submission metadata', {
      category: LogCategory.SUBMISSION,
      domain: { submission_id: submissionId },
      error: { error_message: error instanceof Error ? error.message : String(error) },
    });
    return NextResponse.json({ error: 'Erro ao guardar metadados' }, { status: 500 });
  }
}
