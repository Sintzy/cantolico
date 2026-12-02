import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { logger } from '@/lib/logger';
import { LogCategory } from '@/types/logging';
import { getClerkSession } from '@/lib/api-middleware';
import { isUuid } from '@/lib/postgrest';
import { listSubmissionObjects } from '@/lib/submission-files';

/**
 * DELETE /api/admin/submission/[id]/files/[fileId]
 * `fileId` is the storage object id or name. Only objects listed inside this
 * submission's folder can be removed.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; fileId: string }> }
) {
  const session = await getClerkSession();
  if (!session || session.user.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  }
  const { id: submissionId, fileId } = await params;
  if (!isUuid(submissionId)) return NextResponse.json({ error: 'Submissão não encontrada' }, { status: 404 });

  try {
    const target = (await listSubmissionObjects(submissionId)).find(
      (object) => !object.name.startsWith('.') && (object.id === fileId || object.name === fileId),
    );
    if (!target) return NextResponse.json({ error: 'Ficheiro não encontrado' }, { status: 404 });

    const { error } = await supabase.storage.from('songs').remove([`songs/${submissionId}/${target.name}`]);
    if (error) throw error;

    logger.success('File deleted successfully', {
      category: LogCategory.UPLOAD,
      domain: { submission_id: submissionId },
      user: { user_id: session.user.id },
      details: { file_name: target.name },
      tags: ['file-deletion', 'success'],
    });
    return NextResponse.json({ success: true, message: 'Ficheiro apagado com sucesso' });
  } catch (error) {
    logger.error('Error deleting submission file', {
      category: LogCategory.UPLOAD,
      domain: { submission_id: submissionId },
      error: { error_message: error instanceof Error ? error.message : String(error) },
      tags: ['file-deletion', 'error'],
    });
    return NextResponse.json({ error: 'Erro ao apagar ficheiro da submissão' }, { status: 500 });
  }
}
