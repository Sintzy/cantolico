import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { randomUUID } from 'crypto';
import { requireEmailVerification } from '@/lib/email';
import { normalizeHiddenMoments } from '@/types/mass';
import { canCreateMass, premiumRequiredResponse } from '@/lib/premium';
import { parseVisibility } from '@/lib/request-validation';
import { ValidationError } from '@/lib/song-payload';
import { parseMassFields } from '@/lib/mass-payload';
import { withRoute } from '@/lib/api/route';

// POST - Create a new mass
export const POST = withRoute({ auth: 'user' }, async (request: NextRequest, _context: unknown, session) => {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 });
    }
    const fields = parseMassFields(body);
    const visibility = parseVisibility(body.visibility ?? 'PRIVATE');
    const hiddenMoments = normalizeHiddenMoments(body.hiddenMoments);

    // Verify email
    const emailVerificationResult = await requireEmailVerification(session.user.id);
    if (!emailVerificationResult.success) {
      return NextResponse.json(
        { error: emailVerificationResult.error },
        { status: 403 }
      );
    }

    if (!fields.name) {
      return NextResponse.json(
        { error: 'Nome da missa é obrigatório' },
        { status: 400 }
      );
    }

    const createGate = await canCreateMass(session.user.id);
    if (!createGate.allowed) {
      return premiumRequiredResponse(
        'unlimited_masses',
        `O plano gratuito permite criar até ${createGate.limit} missas/repertórios.`
      );
    }

    const massId = randomUUID();
    const { data: mass, error } = await supabase
      .from('Mass')
      .insert({
        id: massId,
        ...fields,
        visibility,
        hiddenMoments,
        userId: session.user.id
      })
      .select(`
        id,
        name,
        description,
        date,
        parish,
        celebrant,
        celebration,
        liturgicalColor,
        visibility,
        hiddenMoments,
        userId,
        createdAt,
        updatedAt,
        User!Mass_userId_fkey (
          id,
          name,
          image
        )
      `)
      .single();

    if (error) {
      throw new Error(`Supabase error: ${error.message}`);
    }

    return NextResponse.json({
      ...mass,
      user: mass.User || null,
      items: [],
      _count: { items: 0 }
    }, { status: 201 });

  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Error creating mass:', { message: (error as { message?: string })?.message });
    return NextResponse.json(
      { error: 'Failed to create mass' },
      { status: 500 }
    );
  }
});
