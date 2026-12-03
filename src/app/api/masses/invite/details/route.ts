import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { getClerkSession } from '@/lib/api-middleware';
import { loadInvite } from '@/lib/invite-store';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';

/** Only the signed-in owner of the invited address can read an invitation. */
export async function GET(request: NextRequest) {
  const session = await getClerkSession();
  if (!session) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
  }
  const limited = await enforceRateLimit(RATE_LIMITS.inviteLookup, `user:${session.user.id}`);
  if (limited) return limited;

  const invite = await loadInvite('MassMember', request.nextUrl.searchParams.get('token'), session.user.email);
  if (!invite.ok) {
    return NextResponse.json({ error: invite.error }, { status: invite.status });
  }
  const { member } = invite;

  const [{ data: mass }, { data: inviter }] = await Promise.all([
    supabase.from('Mass').select('id, name, date, parish, celebration').eq('id', member.massId).maybeSingle(),
    supabase.from('User').select('name, image').eq('id', member.invitedBy).maybeSingle(),
  ]);
  if (!mass) {
    return NextResponse.json({ error: 'Convite não encontrado' }, { status: 404 });
  }

  return NextResponse.json({
    member: { id: member.id, massId: member.massId, userEmail: member.userEmail, status: member.status },
    mass,
    invitedBy: inviter,
    invitedAt: member.invitedAt,
    status: member.status,
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
