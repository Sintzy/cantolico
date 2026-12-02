import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { withUserProtection } from '@/lib/enhanced-api-protection';
import { randomUUID } from 'crypto';
import { requireEmailVerification } from '@/lib/email';
import { canCreateMass, premiumRequiredResponse, userCanUseFeature } from '@/lib/premium';
import { findMembershipByEmail } from '@/lib/mass-collaboration';
import { fetchAllRows, isMissingFunction, isSafeId } from '@/lib/postgrest';
import { parseMassFields } from '@/lib/mass-payload';
import { ValidationError } from '@/lib/song-payload';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** Used before the `duplicate_mass` function exists; removes the copy if any step fails. */
async function duplicateWithoutTransaction(
  original: any,
  copy: { id: string; name: string; date: unknown },
  userId: number,
) {
  const items = await fetchAllRows<any>((from, to) => supabase
    .from('MassItem').select('songId, moment, order, note, transpose')
    .eq('massId', original.id).order('id').range(from, to));

  const { error: createError } = await supabase.from('Mass').insert({
    ...copy,
    description: original.description,
    parish: original.parish,
    celebrant: original.celebrant,
    celebration: original.celebration,
    liturgicalColor: original.liturgicalColor,
    hiddenMoments: original.hiddenMoments || [],
    visibility: 'PRIVATE', // Always private when duplicating
    userId
  });
  if (createError) throw new Error(`Supabase error: ${createError.message}`);
  if (items.length === 0) return;

  const { error: itemsError } = await supabase.from('MassItem').insert(items.map((item) => ({
    ...item,
    id: randomUUID(),
    massId: copy.id,
    transpose: item.transpose || 0,
    addedById: userId
  })));
  if (itemsError) {
    await supabase.from('Mass').delete().eq('id', copy.id);
    throw new Error(`Supabase error: ${itemsError.message}`);
  }
}

// POST - Duplicate a mass
export const POST = withUserProtection<any>(async (request: NextRequest, session: any, context: RouteParams) => {
  try {
    const { id: massId } = await context.params;
    if (!isSafeId(massId)) {
      return NextResponse.json({ error: 'Missa original não encontrada' }, { status: 404 });
    }
    const body = await request.json().catch(() => ({}));
    const overrides = parseMassFields({ name: body?.name || undefined, date: body?.date || undefined }, { partial: true });

    // Verify email
    const emailVerificationResult = await requireEmailVerification(session.user.id);
    if (!emailVerificationResult.success) {
      return NextResponse.json(
        { error: emailVerificationResult.error },
        { status: 403 }
      );
    }

    const canDuplicateMass = await userCanUseFeature(session.user.id, 'duplicate_mass');
    if (!canDuplicateMass) {
      return premiumRequiredResponse(
        'duplicate_mass',
        'Duplicar missas faz parte do Cantólico Premium.'
      );
    }

    const createGate = await canCreateMass(session.user.id);
    if (!createGate.allowed) {
      return premiumRequiredResponse(
        'unlimited_masses',
        `O plano gratuito permite criar até ${createGate.limit} missas/repertórios.`
      );
    }

    // Fetch original mass
    const { data: originalMass, error: fetchError } = await supabase
      .from('Mass')
      .select('id, name, description, parish, celebrant, celebration, liturgicalColor, visibility, hiddenMoments, userId')
      .eq('id', massId)
      .single();

    if (fetchError || !originalMass) {
      return NextResponse.json(
        { error: 'Missa original não encontrada' },
        { status: 404 }
      );
    }

    // Check access - can duplicate public/unlisted, own or collaborative masses
    const isOwner = session.user.id === originalMass.userId;
    const isAdmin = session.user.role === 'ADMIN';
    let canDuplicate = isOwner || isAdmin || originalMass.visibility !== 'PRIVATE';
    if (!canDuplicate) {
      const { data: memberships } = await supabase
        .from('MassMember').select('userEmail, status').eq('massId', massId);
      canDuplicate = findMembershipByEmail(memberships, session.user.email)?.status === 'ACCEPTED';
    }

    if (!canDuplicate) {
      return NextResponse.json(
        { error: 'Não tens permissão para duplicar esta missa' },
        { status: 403 }
      );
    }

    const newMassId = randomUUID();
    const copy = {
      id: newMassId,
      name: (overrides.name as string | undefined) || `${originalMass.name} (cópia)`,
      date: overrides.date ?? null,
    };

    const { error: rpcError } = await supabase.rpc('duplicate_mass', {
      p_source_id: massId, p_new_id: newMassId, p_user_id: session.user.id, p_name: copy.name, p_date: copy.date,
    });
    if (rpcError) {
      if (!isMissingFunction(rpcError)) throw new Error(`Supabase error: ${rpcError.message}`);
      await duplicateWithoutTransaction(originalMass, copy, session.user.id);
    }

    const { data: newMass, error: readError } = await supabase.from('Mass').select().eq('id', newMassId).single();
    if (readError) throw new Error(`Supabase error: ${readError.message}`);

    return NextResponse.json({
      ...newMass,
      items: [],
      message: 'Missa duplicada com sucesso'
    }, { status: 201 });

  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Error duplicating mass:', { message: (error as { message?: string })?.message });
    return NextResponse.json(
      { error: 'Failed to duplicate mass' },
      { status: 500 }
    );
  }
});
