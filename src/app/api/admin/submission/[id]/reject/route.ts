import { NextRequest, NextResponse } from "next/server";
import { adminSupabase as supabase } from "@/lib/supabase-admin";
import { logApiRequestError, logUnauthorizedAccess, logForbiddenAccess, toErrorContext, logUserAction } from '@/lib/logging-helpers';
import { withAdminLogging } from '@/lib/api-route-wrapper';
import { sendEmail, createRejectionEmailTemplate } from '@/lib/email';
import { isUuid } from '@/lib/postgrest';

import { getClerkSession } from '@/lib/api-middleware';
async function POSTHandler(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getClerkSession();
    
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'REVIEWER')) {
      return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
    }

    const { id } = await params;
    if (!isUuid(id)) {
      return NextResponse.json({ error: 'Submissão não encontrada' }, { status: 404 });
    }
    const body = await req.json().catch(() => null);
    const rejectionReason = body?.rejectionReason;

    if (typeof rejectionReason !== 'string' || !rejectionReason.trim()) {
      return NextResponse.json({ error: 'Motivo da rejeição é obrigatório' }, { status: 400 });
    }
    if (rejectionReason.length > 2000) {
      return NextResponse.json({ error: 'O motivo pode ter no máximo 2000 caracteres' }, { status: 400 });
    }

    // Buscar a submissão com dados do utilizador
    const { data: submission, error: fetchError } = await supabase
      .from('SongSubmission')
      .select(`
        id, submitterId, status, title,
        submitter:User!submitterId(
          id,
          name,
          email
        )
      `)
      .eq('id', id)
      .single();

    if (fetchError || !submission) {
      logUnauthorizedAccess({
        event_type: 'unauthorized_access',
        resource: `/api/admin/submission/${id}/reject`,
        user: { user_id: session.user.id, user_email: session.user.email || undefined, user_role: session.user.role },
          network: { ip_address: req.headers.get('x-forwarded-for') || 'unknown', user_agent: req.headers.get('user-agent') || undefined },
        details: {
          submissionId: id,
          action: 'reject_submission_not_found'
        }
      });
      return NextResponse.json({ error: 'Submissão não encontrada' }, { status: 404 });
    }

    if (submission.status !== 'PENDING') {
      logForbiddenAccess({
        event_type: 'forbidden_access',
        resource: `/api/admin/submission/${id}/reject`,
        user: { user_id: session.user.id, user_email: session.user.email || undefined, user_role: session.user.role },
          network: { ip_address: req.headers.get('x-forwarded-for') || 'unknown', user_agent: req.headers.get('user-agent') || undefined },
        details: {
          submissionId: id,
          submissionTitle: submission.title,
          currentStatus: submission.status,
          action: 'reject_submission_already_processed'
        }
      });
      return NextResponse.json({ error: 'Esta submissão já foi processada' }, { status: 400 });
    }

    // Log - remoção de logs desnecessários, apenas erros serão logados

    // Conditional on PENDING, so a concurrent approval or rejection wins only once.
    const { data: rejected, error: updateError } = await supabase
      .from('SongSubmission')
      .update({
        status: 'REJECTED',
        rejectionReason: rejectionReason.trim(),
        reviewedAt: new Date().toISOString(),
        reviewerId: session.user.id
      })
      .eq('id', id)
      .eq('status', 'PENDING')
      .select('id');

    if (updateError) {
      logApiRequestError({
        method: req.method,
        url: req.url,
        path: `/api/admin/submission/${id}/reject`,
        status_code: 500,
  error: toErrorContext(updateError)
      });
      console.error('Error rejecting submission:', { code: updateError.code });
      return NextResponse.json({ error: 'Erro ao rejeitar submissão' }, { status: 500 });
    }

    if (!rejected?.length) {
      return NextResponse.json({ error: 'Esta submissão já foi processada' }, { status: 409 });
    }

    // Enviar email de rejeição para o utilizador
    // The User!submitterId embed is to-one, so Supabase returns an object (older code expected an array).
    const submitter = Array.isArray(submission.submitter) ? submission.submitter[0] : submission.submitter;
    if (submitter?.email) {
      try {
        const user = submitter;
        const emailTemplate = createRejectionEmailTemplate(
          user.name || 'Utilizador',
          submission.title,
          rejectionReason.trim(),
          session.user.name || 'Equipa de Revisão'
        );
        
        await sendEmail({
          to: user.email,
          subject: '📝 A tua submissão foi rejeitada - Cantólico',
          html: emailTemplate
        });
      } catch (emailError) {
        console.error('❌ Erro ao enviar email de rejeição:', emailError);
        // Não falhar a operação se o email falhar
      }
    }

    await logUserAction('submission.rejected', { submission_id: id });
    return NextResponse.json({ success: true });

  } catch (error) {
    console.error('Error in reject submission API:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}

export const POST = withAdminLogging(POSTHandler as any);
