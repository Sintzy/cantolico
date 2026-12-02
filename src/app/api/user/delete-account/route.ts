import { NextRequest, NextResponse } from "next/server";
import { logForbiddenAccess, logUserAction } from "@/lib/logging-helpers";
import { withLogging } from "@/lib/api-route-wrapper";
import { getClerkSession } from '@/lib/api-middleware';
import { deleteUserAccount } from '@/lib/auth/account-deletion-service';
import { countOtherAdmins, loadManagedUser, parseUserId } from '@/lib/auth/admins';
import { errorResponse } from '@/lib/auth/http';
import { isRestricted } from '@/lib/auth/moderation-state';
import { checkAccountDeletion, hasRole } from '@/lib/auth/roles';

async function DELETEHandler(req: NextRequest) {
  try {
    const session = await getClerkSession();
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Não autorizado. É necessário fazer login." },
        { status: 401 }
      );
    }

    if (isRestricted(session.user.moderation)) {
      return NextResponse.json(
        { error: "A tua conta está restringida. Contacta a administração para a eliminar." },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const isAdminAction = Boolean(body?.adminAction && body?.targetUserId && String(body.targetUserId) !== String(session.user.id));
    const targetId = isAdminAction ? parseUserId(body.targetUserId) : session.user.id;

    const target = await loadManagedUser(targetId);
    const violation = checkAccountDeletion({
      actor: { id: session.user.id, role: session.user.actualRole },
      target,
      otherAdmins: hasRole(target.role, 'ADMIN') ? await countOtherAdmins(targetId) : 1,
    });

    if (violation) {
      logForbiddenAccess({
        event_type: 'forbidden_access',
        resource: `/api/user/delete-account`,
        user: { user_id: session.user.id, user_role: session.user.role },
        details: { attemptedBy: session.user.id, targetUser: targetId }
      });
      return NextResponse.json({ error: violation.message }, { status: violation.status });
    }

    const summary = await deleteUserAccount(targetId);
    await logUserAction('user.account.deleted', { deleted_user_id: targetId, is_admin_action: isAdminAction });

    return NextResponse.json({
      success: true,
      message: isAdminAction ?
        "Conta de utilizador eliminada com sucesso." :
        "A tua conta foi eliminada com sucesso.",
      details: {
        deletedMusics: summary.deletedSubmissions,
        preservedApprovedMusics: summary.preservedSubmissions,
        deletedPlaylists: summary.deletedPlaylists,
        deletedStarredSongs: summary.deletedStars,
        note: "Músicas aprovadas foram preservadas mas anonimizadas."
      }
    });
  } catch (error) {
    return errorResponse(error, 'DELETE_ACCOUNT', "Erro ao eliminar a conta. Podes tentar novamente.");
  }
}

export const DELETE = withLogging(DELETEHandler, { tags: ['user'] });
