import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { logUserAction } from '@/lib/logging-helpers';
import { canManageMassMembers } from '@/lib/mass-collaboration';
import type { ClerkSession } from '@/lib/api-middleware';
import { withRoute } from '@/lib/api/route';

interface RouteParams {
  params: Promise<{ id: string; memberId: string }>;
}

// DELETE - Remove member / cancel invite
async function DELETEHandler(request: NextRequest, { params }: RouteParams, session: ClerkSession) {
  const { id: massId, memberId } = await params;

  const { data: mass } = await supabase
    .from('Mass')
    .select('userId')
    .eq('id', massId)
    .single();

  if (!mass) {
    return NextResponse.json({ error: 'Missa não encontrada' }, { status: 404 });
  }

  if (!canManageMassMembers(mass.userId, session.user.id, session.user.role)) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
  }

  const { data: member } = await supabase
    .from('MassMember')
    .select('id')
    .eq('id', memberId)
    .eq('massId', massId)
    .single();

  if (!member) {
    return NextResponse.json({ error: 'Membro não encontrado' }, { status: 404 });
  }

  const { error } = await supabase
    .from('MassMember')
    .delete()
    .eq('id', memberId)
    .eq('massId', massId);

  if (error) {
    return NextResponse.json({ error: 'Erro ao remover membro' }, { status: 500 });
  }

  await logUserAction('mass.member.deleted', { mass_id: massId, member_id: memberId });
  return NextResponse.json({ success: true });
}

export const DELETE = withRoute({ auth: 'user', deny: { unauthenticated: { status: 401, error: 'Unauthorized' } } }, DELETEHandler);
