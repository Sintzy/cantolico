import { NextRequest, NextResponse } from 'next/server';
import { withAdminProtection } from '@/lib/enhanced-api-protection';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { deleteUserAccount } from '@/lib/auth/account-deletion-service';
import { countOtherAdmins, loadManagedUser, parseUserId } from '@/lib/auth/admins';
import {
  getClerkSessionRecord,
  isClerkSessionId,
  listClerkSessions,
  mergeClerkMetadata,
  revokeClerkSession,
} from '@/lib/auth/clerk-api';
import { errorResponse } from '@/lib/auth/http';
import { sanitizeMetadataUpdate } from '@/lib/auth/metadata';
import { moderateUser } from '@/lib/auth/moderation-service';
import { changeUserRole } from '@/lib/auth/role-service';
import { checkAccountDeletion, hasRole, type Actor } from '@/lib/auth/roles';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
const done = (message: string, warning?: string) => NextResponse.json({ success: true, message, warning });

// POST - Executar ações no Clerk
export const POST = withAdminProtection<any>(async (
  request: NextRequest,
  session,
  { params }: { params: Promise<{ id: string }> }
) => {
  try {
    const targetId = parseUserId((await params).id);
    const body = await request.json().catch(() => null);
    if (!body || typeof body.action !== 'string') return fail('Ação desconhecida', 400);
    const { action, ...data } = body;
    const actor: Actor = { id: session.user.id, role: session.user.actualRole };
    const reason = typeof data.reason === 'string' ? data.reason.slice(0, 1000) : '';

    switch (action) {
      case 'ban': {
        const { warnings } = await moderateUser({ actor, targetId, action: 'BAN', reason: reason || 'Banido pelo administrador' });
        return done('Utilizador banido', warnings[0]);
      }
      case 'unban': {
        const { warnings } = await moderateUser({ actor, targetId, action: 'LIFT' });
        return done('Utilizador desbanido', warnings[0]);
      }
      case 'updateRole': {
        const { warning } = await changeUserRole(actor, targetId, data.role);
        return done('Role atualizada', warning);
      }
    }

    const target = await loadManagedUser(targetId);
    if (!target.clerkUserId) return fail('Utilizador não está ligado ao Clerk', 400);
    if (target.role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
      return fail('Apenas um super administrador pode gerir outro super administrador', 403);
    }

    switch (action) {
      case 'updateMetadata': {
        const update = sanitizeMetadataUpdate(data);
        if (!update) return fail('Chaves de metadata não permitidas. Usa as ações próprias para roles e moderação.', 400);
        await mergeClerkMetadata(target.clerkUserId, update);
        return done('Metadata atualizada');
      }

      case 'revokeSession': {
        if (!isClerkSessionId(data.sessionId)) return fail('Sessão inválida', 400);
        const record = await getClerkSessionRecord(data.sessionId);
        if (record.user_id !== target.clerkUserId) return fail('Sessão não encontrada', 404);
        await revokeClerkSession(data.sessionId);
        return done('Sessão revogada');
      }

      case 'revokeAllSessions': {
        const sessions = await listClerkSessions(target.clerkUserId, true);
        const results = await Promise.allSettled(sessions.map(item => revokeClerkSession(item.id)));
        const failed = results.filter(result => result.status === 'rejected').length;
        if (failed) return fail(`Não foi possível revogar ${failed} sessão(ões)`, 502);
        return done('Todas as sessões revogadas');
      }

      case 'deleteUser': {
        if (targetId === actor.id) return fail('Para eliminar a tua própria conta usa a página da conta.', 403);
        const violation = checkAccountDeletion({
          actor,
          target,
          otherAdmins: hasRole(target.role, 'ADMIN') ? await countOtherAdmins(targetId) : 1,
        });
        if (violation) return fail(violation.message, violation.status);
        await deleteUserAccount(targetId);
        return done('Utilizador eliminado');
      }

      case 'verifyEmail': {
        // Clerk não permite verificar emails diretamente via API; marca apenas no sistema.
        const { error } = await supabase
          .from('User')
          .update({ emailVerified: new Date().toISOString(), updatedAt: new Date().toISOString() })
          .eq('id', targetId);
        if (error) throw new Error(`Email verification failed: ${error.message}`);
        return done('Email marcado como verificado no sistema');
      }

      case 'impersonate':
        // Criar token de impersonação (Clerk Enterprise feature)
        return NextResponse.json({
          success: false,
          message: 'Impersonação requer Clerk Enterprise',
          workaround: 'Use o email do utilizador para fazer login de teste'
        });

      default:
        return fail('Ação desconhecida', 400);
    }
  } catch (error) {
    return errorResponse(error, 'CLERK_ACTION', 'Erro ao executar ação');
  }
}, {
  requiredRole: 'ADMIN',
  logAction: 'admin_user_action',
  actionDescription: 'Ação administrativa em utilizador',
});
