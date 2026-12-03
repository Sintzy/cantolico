import { NextRequest, NextResponse } from 'next/server';
import { logCriticalAction } from '@/lib/api/request-log';
import type { ClerkSession } from '@/lib/api-middleware';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { z } from 'zod';
import { countOtherAdmins, loadManagedUser, parseUserId } from '@/lib/auth/admins';
import { deleteUserAccount } from '@/lib/auth/account-deletion-service';
import { errorResponse } from '@/lib/auth/http';
import { moderateUser } from '@/lib/auth/moderation-service';
import { changeUserRole } from '@/lib/auth/role-service';
import { checkAccountDeletion, hasRole, type Actor } from '@/lib/auth/roles';
import { ilikeAnyFilter, parsePagination } from '@/lib/postgrest';
import { withRoute } from '@/lib/api/route';

const UpdateUserSchema = z.object({
  userId: z.coerce.string(),
  role: z.string().optional(),
  banned: z.boolean().optional(),
  reason: z.string().max(1000).optional(),
});

const DeleteUserSchema = z.object({
  userId: z.coerce.string(),
});

function logUserModerationAction(
  action: 'ban' | 'unban' | 'promote' | 'demote',
  targetUserId: string,
  reason: string,
  session: ClerkSession,
  request: NextRequest,
  details: Record<string, unknown> = {},
) {
  logCriticalAction(
    `user_moderation_${action}`,
    `Ação de moderação (${action}) aplicada ao utilizador ${targetUserId}: ${reason}`,
    { targetUserId, action, reason, moderatorId: session.user.id, ...details },
    session,
    request,
  );
}

const RESTRICTIVE = ['WARNING', 'SUSPENDED', 'BANNED'];
const MAX_MODERATION_ROWS = 5000;

/** Latest effective moderation status per user, from the database mirror. */
async function moderationStatusByUser(): Promise<Map<number, string>> {
  const latest = new Map<number, string>();
  for (let from = 0; from < MAX_MODERATION_ROWS; from += 1000) {
    const { data, error } = await supabase
      .from('UserModeration')
      .select('userId, status, expiresAt')
      .order('moderatedAt', { ascending: false })
      .range(from, from + 999);
    if (error) throw new Error(`Moderation lookup failed: ${error.message}`);
    for (const row of data ?? []) {
      if (!latest.has(row.userId)) latest.set(row.userId, effectiveStatus(row));
    }
    if ((data?.length ?? 0) < 1000) break;
  }
  return latest;
}

function effectiveStatus(row: { status: string; expiresAt?: string | null }): string {
  const expired = row.status === 'SUSPENDED' && row.expiresAt && Date.parse(row.expiresAt) <= Date.now();
  return expired ? 'ACTIVE' : row.status;
}

export const GET = withRoute({
  auth: 'admin',
  audit: { action: 'admin_users_view', description: 'Visualização da lista de utilizadores (Admin)' },
}, async (request: NextRequest) => {
  try {
    const { searchParams } = new URL(request.url);
    const { page, limit, offset: from } = parsePagination(searchParams.get('page'), searchParams.get('limit'), { defaultLimit: 10 });
    const search = (searchParams.get('search') || '').trim().slice(0, 100);
    const role = searchParams.get('role') || '';
    const status = searchParams.get('status') || '';

    let query = supabase
      .from('User')
      .select('id, name, email, role, createdAt, image', { count: 'exact' });

    if (search) query = query.or(ilikeAnyFilter(['name', 'email'], search));
    if (role && role !== 'all') query = query.eq('role', role);

    if (status && status !== 'all') {
      const statuses = await moderationStatusByUser();
      const matching = [...statuses].filter(([, value]) =>
        status === 'ACTIVE' ? RESTRICTIVE.includes(value) : value === status,
      ).map(([id]) => id);

      if (status === 'ACTIVE') {
        if (matching.length) query = query.not('id', 'in', `(${matching.join(',')})`);
      } else {
        if (!matching.length) {
          return NextResponse.json({ users: [], totalCount: 0, totalPages: 0, currentPage: page });
        }
        query = query.in('id', matching);
      }
    }

    const { data: users, error, count } = await query
      .order('createdAt', { ascending: false })
      .range(from, from + limit - 1);

    if (error) throw new Error(`User list failed: ${error.message}`);

    const userIds = (users || []).map((user: any) => user.id);
    let moderations: any[] = [];
    if (userIds.length > 0) {
      const { data, error: moderationError } = await supabase
        .from('UserModeration')
        .select('id, status, type, reason, moderatorNote, moderatedAt, expiresAt, moderatedById, ipAddress, userId')
        .in('userId', userIds)
        .order('moderatedAt', { ascending: false });
      if (moderationError) throw new Error(`Moderation lookup failed: ${moderationError.message}`);
      moderations = data || [];
    }

    const moderationByUser = new Map<number, any>();
    moderations.forEach(record => {
      if (!moderationByUser.has(record.userId)) moderationByUser.set(record.userId, record);
    });

    const moderatorIds = Array.from(new Set(moderations.map(record => record.moderatedById).filter(Boolean)));
    const { data: moderators } = moderatorIds.length
      ? await supabase.from('User').select('id, name').in('id', moderatorIds)
      : { data: [] as Array<{ id: number; name: string }> };
    const moderatorMap = new Map((moderators || []).map((moderator: any) => [moderator.id, moderator]));

    const totalCount = count || 0;

    return NextResponse.json({
      users: (users || []).map((user: any) => {
        const record = moderationByUser.get(user.id);
        const moderator = record?.moderatedById ? moderatorMap.get(record.moderatedById) : null;
        return {
          ...user,
          moderation: record ? {
            id: record.id,
            status: effectiveStatus(record),
            type: record.type,
            reason: record.reason,
            moderatorNote: record.moderatorNote,
            moderatedAt: record.moderatedAt,
            expiresAt: record.expiresAt,
            ipAddress: record.ipAddress,
            moderatedBy: moderator ? { name: moderator.name } : null,
          } : { status: 'ACTIVE' },
        };
      }),
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
      currentPage: page,
    });
  } catch (error) {
    return errorResponse(error, 'ADMIN_USERS_LIST', 'Erro ao carregar utilizadores');
  }
});

export const PATCH = withRoute({
  auth: 'admin',
  audit: { action: 'admin_user_role_update', description: 'Atualização de role de utilizador' },
}, async (request: NextRequest, _context: unknown, session) => {
  try {
    const parsed = UpdateUserSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success || (parsed.data.role === undefined && parsed.data.banned === undefined)) {
      return NextResponse.json({ error: 'userId e role são obrigatórios' }, { status: 400 });
    }
    const targetId = parseUserId(parsed.data.userId);
    const actor: Actor = { id: session.user.id, role: session.user.actualRole };

    if (parsed.data.banned !== undefined) {
      const result = await moderateUser({
        actor,
        targetId,
        action: parsed.data.banned ? 'BAN' : 'LIFT',
        reason: parsed.data.reason || 'Banido pelo administrador',
      });
      logUserModerationAction(
        parsed.data.banned ? 'ban' : 'unban',
        String(targetId),
        parsed.data.reason || 'Alteração pelo administrador',
        session,
        request,
      );
      return NextResponse.json({ success: true, warning: result.warnings[0] });
    }

    const change = await changeUserRole(actor, targetId, parsed.data.role);

    logUserModerationAction(
      change.newRole === 'USER' ? 'demote' : 'promote',
      String(targetId),
      `Role alterada de ${change.oldRole} para ${change.newRole}`,
      session,
      request,
      { oldRole: change.oldRole, newRole: change.newRole },
    );

    return NextResponse.json({ success: true, warning: change.warning });
  } catch (error) {
    return errorResponse(error, 'ADMIN_USERS_UPDATE', 'Erro ao atualizar utilizador');
  }
});

export const DELETE = withRoute({
  auth: 'admin',
  audit: { action: 'admin_user_delete', description: 'Eliminação permanente de utilizador' },
}, async (request: NextRequest, _context: unknown, session) => {
  try {
    const parsed = DeleteUserSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'userId é obrigatório' }, { status: 400 });
    const targetId = parseUserId(parsed.data.userId);

    if (targetId === session.user.id) {
      return NextResponse.json({ error: 'Para eliminar a tua própria conta usa a página da conta.' }, { status: 403 });
    }

    const target = await loadManagedUser(targetId);
    const violation = checkAccountDeletion({
      actor: { id: session.user.id, role: session.user.actualRole },
      target,
      otherAdmins: hasRole(target.role, 'ADMIN') ? await countOtherAdmins(targetId) : 1,
    });
    if (violation) return NextResponse.json({ error: violation.message }, { status: violation.status });

    await deleteUserAccount(targetId);

    logUserModerationAction(
      'ban',
      String(targetId),
      'Utilizador eliminado permanentemente do sistema',
      session,
      request,
      { action_type: 'PERMANENT_DELETE', targetUserRole: target.role },
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error, 'ADMIN_USERS_DELETE', 'Erro ao eliminar utilizador. Podes repetir a operação.');
  }
});
