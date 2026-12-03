import { NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { getClerkSession } from '@/lib/api-middleware';
import { errorResponse } from '@/lib/auth/http';

export async function GET() {
  try {
    const session = await getClerkSession();

    if (!session) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    }

    // Clerk decides the status (expired suspensions are already ACTIVE here).
    const { status, suspendedUntil } = session.user.moderation;

    if (status === 'ACTIVE') {
      return NextResponse.json({ status: 'ACTIVE', type: null, reason: null, moderatedAt: null, expiresAt: null });
    }

    // The database only supplies the explanation.
    const { data, error } = await supabase
      .from('UserModeration')
      .select('status, type, reason, moderatedAt')
      .eq('userId', session.user.id)
      .order('moderatedAt', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) console.error('[MODERATION_STATUS] Details lookup failed:', { code: error.code });
    const details = data?.status === status ? data : null;

    return NextResponse.json({
      status,
      type: details?.type ?? null,
      reason: details?.reason ?? null,
      moderatedAt: details?.moderatedAt ?? null,
      expiresAt: suspendedUntil,
      moderatorNote: null,
    });
  } catch (error) {
    return errorResponse(error, 'MODERATION_STATUS');
  }
}
