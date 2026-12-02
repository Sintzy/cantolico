import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { getClerkSession } from '@/lib/api-middleware';
import { sendEmail, createMassInviteEmailTemplate } from '@/lib/email';
import { logUserAction } from '@/lib/logging-helpers';
import { withLogging } from '@/lib/api-route-wrapper';
import {
  canManageMassMembers,
  emailsMatch,
  findMembershipByEmail,
  getInviteAction,
  normalizeEmail,
} from '@/lib/mass-collaboration';
import { issueInviteToken } from '@/lib/invite-store';
import { isSafeId, isUniqueViolation } from '@/lib/postgrest';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { MAX_MEMBERS_PER_RESOURCE } from '@/lib/request-validation';
import { findUsersByEmails } from '@/lib/user-lookup';

interface RouteParams {
  params: Promise<{ id: string }>;
}

// POST - Invite user to mass by email
async function POSTHandler(request: NextRequest, { params }: RouteParams) {
  const session = await getClerkSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id: massId } = await params;
  let body: { email?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 });
  }

  const email = normalizeEmail(body.email);

  if (!email) {
    return NextResponse.json({ error: 'Email inválido' }, { status: 400 });
  }

  const { data: mass } = isSafeId(massId)
    ? await supabase.from('Mass').select('userId, name, date').eq('id', massId).single()
    : { data: null };

  if (!mass) {
    return NextResponse.json({ error: 'Missa não encontrada' }, { status: 404 });
  }

  if (!canManageMassMembers(mass.userId, session.user.id, session.user.role)) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
  }

  const limited = await enforceRateLimit(RATE_LIMITS.invite, `user:${session.user.id}`);
  if (limited) return limited as NextResponse;

  // Any valid address can be invited, so the answer never reveals whether it
  // has an account. Can't invite the owner.
  const { data: owner, error: ownerError } = await supabase
    .from('User').select('name, email').eq('id', mass.userId).maybeSingle();
  if (ownerError) {
    console.error('[MASS INVITE] owner lookup failed', { code: ownerError.code });
    return NextResponse.json({ error: 'Erro ao verificar colaboradores' }, { status: 500 });
  }
  if (emailsMatch(owner?.email, email)) {
    return NextResponse.json({ error: 'Não podes convidar o dono da missa' }, { status: 400 });
  }

  // Check if already invited/member
  const { data: memberRows, error: memberLookupError } = await supabase
    .from('MassMember')
    .select('id, userEmail, status')
    .eq('massId', massId);

  if (memberLookupError) {
    console.error('[MASS INVITE MEMBER LOOKUP]', { code: memberLookupError.code });
    return NextResponse.json({ error: 'Erro ao verificar colaboradores' }, { status: 500 });
  }

  const existing = findMembershipByEmail(memberRows, email);

  const inviteAction = getInviteAction(existing);
  if (inviteAction === 'ALREADY_PENDING') {
    return NextResponse.json({ error: 'Convite já enviado para este email' }, { status: 409 });
  }
  if (inviteAction === 'ALREADY_ACCEPTED') {
    return NextResponse.json({ error: 'Utilizador já é membro desta missa' }, { status: 409 });
  }
  if (!existing && (memberRows?.length || 0) >= MAX_MEMBERS_PER_RESOURCE) {
    return NextResponse.json(
      { error: `Uma missa pode ter no máximo ${MAX_MEMBERS_PER_RESOURCE} colaboradores` },
      { status: 400 },
    );
  }
  if (inviteAction === 'REINVITE' && existing) {
    // A declined invitation may be renewed.
    const { error: deleteInviteError } = await supabase
      .from('MassMember')
      .delete()
      .eq('id', existing.id);
    if (deleteInviteError) {
      console.error('[MASS INVITE] failed to replace declined invitation', { code: deleteInviteError.code });
      return NextResponse.json({ error: 'Erro ao renovar o convite' }, { status: 500 });
    }
  }

  const { data: invite, error: insertError } = await supabase
    .from('MassMember')
    .insert({
      id: randomUUID(),
      massId,
      userEmail: email,
      role: 'EDITOR',
      status: 'PENDING',
      invitedBy: session.user.id,
      invitedAt: new Date().toISOString(),
    })
    .select('id, massId, userEmail, role, status, invitedAt')
    .single();

  if (insertError || !invite) {
    if (isUniqueViolation(insertError)) {
      return NextResponse.json(
        { error: 'Já existe um convite ou colaboração para este email' },
        { status: 409 },
      );
    }
    console.error('[MASS INVITE]', { code: insertError?.code });
    return NextResponse.json({ error: 'Erro ao criar convite' }, { status: 500 });
  }

  // Send invite email; the row is removed when it cannot be delivered.
  try {
    const [invitedUser] = await findUsersByEmails([email]);
    const massDateFormatted = mass.date
      ? new Date(mass.date).toLocaleDateString('pt-PT', {
          weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        })
      : null;

    const token = await issueInviteToken('MassMember', invite.id);
    const sent = await sendEmail({
      to: email,
      subject: `⛪ Convite para colaborar na missa "${mass.name}"`,
      html: createMassInviteEmailTemplate(
        invitedUser?.name || email,
        mass.name,
        massDateFormatted,
        session.user.name || 'Um utilizador',
        token,
        massId
      ),
    });
    if (!sent.success) throw new Error('Email not sent');
  } catch (emailErr) {
    console.error('[MASS INVITE EMAIL]', { message: (emailErr as { message?: string })?.message });
    await supabase.from('MassMember').delete().eq('id', invite.id);
    return NextResponse.json({ error: 'Erro ao enviar email de convite' }, { status: 500 });
  }

  await logUserAction('mass.invited', { mass_id: massId, member_id: invite.id });
  return NextResponse.json({ success: true, member: invite });
}

export const POST = withLogging(POSTHandler as any, { tags: ['masses'] });
