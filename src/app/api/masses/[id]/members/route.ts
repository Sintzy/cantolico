import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { getClerkSession } from '@/lib/api-middleware';
import {
  canManageMassMembers,
  findMembershipByEmail,
  normalizeEmail,
} from '@/lib/mass-collaboration';
import { findUsersByEmails } from '@/lib/user-lookup';

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET - List mass members
export async function GET(request: NextRequest, { params }: RouteParams) {
  const session = await getClerkSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: massId } = await params;

  const { data: mass } = await supabase
    .from('Mass')
    .select('id, userId, name')
    .eq('id', massId)
    .single();

  if (!mass) {
    return NextResponse.json({ error: 'Missa não encontrada' }, { status: 404 });
  }

  const isOwnerOrAdmin = canManageMassMembers(mass.userId, session.user.id, session.user.role);

  // Also allow members to see the list
  const { data: selfMembershipRows, error: selfMembershipError } = await supabase
    .from('MassMember')
    .select('userEmail, status')
    .eq('massId', massId);

  if (selfMembershipError) {
    console.error('[MASS MEMBERS] membership lookup failed', { code: selfMembershipError.code });
    return NextResponse.json({ error: 'Erro ao verificar permissões' }, { status: 500 });
  }

  const selfMembership = findMembershipByEmail(selfMembershipRows, session.user.email);

  if (!isOwnerOrAdmin && selfMembership?.status !== 'ACCEPTED') {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
  }

  const { data: memberRows, error: membersError } = await supabase
    .from('MassMember')
    .select('id, userEmail, role, status, invitedAt, acceptedAt')
    .eq('massId', massId)
    .order('invitedAt', { ascending: true });

  if (membersError) {
    console.error('[MASS MEMBERS] list failed', { code: membersError.code });
    return NextResponse.json({ error: 'Erro ao obter colaboradores' }, { status: 500 });
  }

  // Fetch user data for all member emails + owner
  const { data: owner, error: ownerError } = await supabase
    .from('User')
    .select('id, name, email, image')
    .eq('id', mass.userId)
    .single();

  if (ownerError) {
    console.error('[MASS MEMBERS] owner lookup failed', { code: ownerError.code });
    return NextResponse.json({ error: 'Erro ao obter colaboradores' }, { status: 500 });
  }

  // Account details are shown for ACCEPTED members only, so a pending invitation
  // does not reveal whether the address has an account.
  const acceptedEmails = (memberRows || [])
    .filter((member: any) => member.status === 'ACCEPTED')
    .map((member: any) => normalizeEmail(member.userEmail))
    .filter((email): email is string => email !== null);
  const userMap: Record<string, { name: string | null; image: string | null }> = {};
  try {
    for (const user of await findUsersByEmails(acceptedEmails)) {
      const email = normalizeEmail(user.email);
      if (email) userMap[email] = user;
    }
  } catch (error) {
    console.error('[MASS MEMBERS] collaborator lookup failed', { message: (error as { message?: string })?.message });
  }

  const ownerEntry = {
    id: `owner-${mass.userId}`,
    massId,
    userEmail: owner?.email || '',
    name: owner?.name || null,
    image: owner?.image || null,
    role: 'OWNER',
    status: 'ACCEPTED',
    invitedAt: null,
    acceptedAt: null,
  };

  const members = [
    ownerEntry,
    ...(memberRows || []).map((m: any) => {
      const u = m.status === 'ACCEPTED' ? userMap[normalizeEmail(m.userEmail) || ''] : undefined;
      return {
        id: m.id,
        massId,
        userEmail: m.userEmail,
        name: u?.name || null,
        image: u?.image || null,
        role: m.role,
        status: m.status,
        invitedAt: m.invitedAt,
        acceptedAt: m.acceptedAt,
      };
    }),
  ];

  return NextResponse.json({ members });
}
