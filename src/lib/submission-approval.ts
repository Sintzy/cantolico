/** Server-only: publishes a submission and runs the follow-up side effects. */
import { adminSupabase } from '@/lib/supabase-admin';
import { createApprovalEmailTemplate, sendEmail } from '@/lib/email';
import { logUserAction } from '@/lib/logging-helpers';
import { firstOf } from '@/lib/postgrest';
import { revalidateSongs } from '@/lib/revalidate-songs';
import { PublishError, publishSubmission, type ApprovalOverrides } from '@/lib/song-publishing';
import type { ClerkSession } from '@/lib/api-middleware';

export async function approveSubmission(
  submissionId: string,
  session: ClerkSession,
  overrides: ApprovalOverrides | null = null,
): Promise<Response> {
  try {
    const result = await publishSubmission(adminSupabase, { submissionId, reviewerId: session.user.id, overrides });
    await revalidateSongs();
    const submitter = firstOf<{ name?: string; email?: string }>(result.submission.submitter);
    if (submitter?.email) {
      // sendEmail reports failures in its result; approval never depends on it.
      await sendEmail({
        type: 'submission_approved',
        to: submitter.email,
        subject: 'A tua música foi aprovada! - Cantólico',
        html: createApprovalEmailTemplate(
          submitter.name || 'Utilizador', result.title, result.songId, session.user.name || 'Equipa de Revisão',
        ),
      });
    }
    await logUserAction('submission.approved', { submission_id: submissionId, song_id: result.songId });
    return Response.json({
      success: true,
      songId: result.songId,
      slug: result.slug,
      skippedFiles: result.skippedFiles,
      message: 'Submissão aprovada e música criada com sucesso',
    });
  } catch (error) {
    if (error instanceof PublishError) return Response.json({ error: error.message }, { status: error.status });
    console.error('[APPROVE_SUBMISSION]', { submissionId, message: error instanceof Error ? error.message : String(error) });
    return Response.json({ error: 'Não foi possível publicar a submissão. Tenta novamente.' }, { status: 500 });
  }
}
