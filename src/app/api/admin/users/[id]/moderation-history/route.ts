import { NextRequest, NextResponse } from 'next/server';
import { requireReviewer } from '@/lib/admin-auth';
import { adminSupabase } from '@/lib/supabase-admin';
import { parseUserId } from '@/lib/auth/admins';
import { errorResponse } from '@/lib/auth/http';
import { hasRole } from '@/lib/auth/roles';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { error: authError, session } = await requireReviewer();
    if (authError) return authError;

    const userId = parseUserId((await params).id);
    const isAdmin = hasRole(session!.user.role, 'ADMIN');

    const { data: history, error } = await adminSupabase
      .from('ModerationHistory')
      .select('id, status, type, reason, moderatorNote, moderatedAt, expiresAt, ipAddress, moderatedById')
      .eq('userId', userId)
      .order('moderatedAt', { ascending: false })
      .limit(200);

    if (error) throw new Error(`History lookup failed: ${error.message}`);

    const moderatorIds = Array.from(new Set(
      (history || []).map((item: any) => item.moderatedById).filter(Boolean)
    ));

    const { data: moderators } = moderatorIds.length
      ? await adminSupabase.from('User').select('id, name, email').in('id', moderatorIds)
      : { data: [] as any[] };

    const moderatorMap = new Map((moderators || []).map((moderator: any) => [moderator.id, moderator]));

    return NextResponse.json({
      history: (history || []).map((item: any) => {
        const moderator = item.moderatedById ? moderatorMap.get(item.moderatedById) : null;
        return {
          ...item,
          // IP addresses and moderator emails are for administrators only.
          ipAddress: isAdmin ? item.ipAddress : null,
          moderatedBy: moderator ? { ...moderator, email: isAdmin ? moderator.email : null } : null,
        };
      }),
    });
  } catch (error) {
    return errorResponse(error, 'MODERATION_HISTORY', 'Erro ao carregar histórico');
  }
}
