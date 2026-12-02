import { NextRequest, NextResponse } from 'next/server';
import { withAdminProtection } from '@/lib/enhanced-api-protection';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { fetchClerkUser, mergeClerkMetadata, setClerkBan } from '@/lib/auth/clerk-api';
import { errorResponse } from '@/lib/auth/http';
import { hasModerationMetadata, moderationMetadataPatch, readModerationState } from '@/lib/auth/moderation-state';
import { parseRole } from '@/lib/auth/roles';

const PAGE = 50;

/**
 * One-off migration helper for the move to "Clerk is authoritative".
 * - Pushes bans/suspensions that exist only in the database to Clerk (when `apply` is true
 *   and Clerk holds no moderation information for the account).
 * - Reports role differences between Clerk and the database mirror; roles are never changed.
 * Processes one page of users per call: POST { "after": <last id>, "apply": false }.
 */
export const POST = withAdminProtection<any>(async (request: NextRequest) => {
  try {
    const body = await request.json().catch(() => ({}));
    const apply = body?.apply === true;
    const after = Number.isInteger(body?.after) ? body.after : 0;

    const { data: users, error } = await supabase
      .from('User')
      .select('id, role, clerkUserId')
      .not('clerkUserId', 'is', null)
      .gt('id', after)
      .order('id')
      .limit(PAGE);
    if (error) throw new Error(`User list failed: ${error.message}`);

    const ids = (users ?? []).map(user => user.id);
    const { data: moderations, error: moderationError } = ids.length
      ? await supabase
          .from('UserModeration')
          .select('userId, status, expiresAt')
          .in('userId', ids)
          .order('moderatedAt', { ascending: false })
      : { data: [] as any[], error: null };
    if (moderationError) throw new Error(`Moderation list failed: ${moderationError.message}`);

    const latest = new Map<number, { status: string; expiresAt: string | null }>();
    (moderations ?? []).forEach(row => { if (!latest.has(row.userId)) latest.set(row.userId, row); });

    const roleMismatches: Array<{ userId: number; clerk: string | null; database: string }> = [];
    const moderationToSync: Array<{ userId: number; status: string; applied: boolean }> = [];
    const failures: number[] = [];

    for (const user of users ?? []) {
      try {
        const clerkUser = await fetchClerkUser(user.clerkUserId);
        if (!clerkUser) continue;
        const clerkRole = parseRole(clerkUser.public_metadata?.role);
        if (clerkRole !== user.role) roleMismatches.push({ userId: user.id, clerk: clerkRole, database: user.role });

        const row = latest.get(user.id);
        if (!row || hasModerationMetadata(clerkUser.public_metadata)) continue;
        const expired = row.expiresAt && Date.parse(row.expiresAt) <= Date.now();
        if (row.status !== 'BANNED' && (row.status !== 'SUSPENDED' || expired)) continue;

        if (apply) {
          const action = row.status === 'BANNED' ? 'BAN' : 'SUSPENSION';
          const expiresAt = row.expiresAt ? new Date(row.expiresAt).toISOString() : null;
          const patch = moderationMetadataPatch(action, readModerationState(clerkUser.public_metadata), expiresAt)!;
          await mergeClerkMetadata(user.clerkUserId, { publicMetadata: patch });
          if (action === 'BAN') await setClerkBan(user.clerkUserId, true);
        }
        moderationToSync.push({ userId: user.id, status: row.status, applied: apply });
      } catch (userError) {
        console.error('[RECONCILE] Failed:', { userId: user.id, reason: userError instanceof Error ? userError.message : 'unknown' });
        failures.push(user.id);
      }
    }

    return NextResponse.json({
      processed: ids.length,
      next: ids.length === PAGE ? ids[ids.length - 1] : null,
      roleMismatches,
      moderationToSync,
      failures,
    });
  } catch (error) {
    return errorResponse(error, 'RECONCILE');
  }
}, {
  requiredRole: 'ADMIN',
  logAction: 'admin_reconcile_clerk',
  actionDescription: 'Reconciliação de roles e moderação com o Clerk',
});
