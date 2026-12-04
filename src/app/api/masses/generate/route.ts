import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { withRoute } from '@/lib/api/route';
import { requireEmailVerification } from '@/lib/email';
import { getStoredLiturgicalSuggestions } from '@/lib/liturgical-calendar-store';
import { isIsoDate } from '@/lib/liturgical-suggestions';
import { massFromSuggestions } from '@/lib/mass-generation';
import { canCreateMass, premiumRequiredResponse } from '@/lib/premium';

// POST - Create a private mass with the recommended songs of a day
export const POST = withRoute({ auth: 'user' }, async (request: NextRequest, _context: unknown, session) => {
  try {
    const body = await request.json().catch(() => null);
    const date = typeof body?.date === 'string' ? body.date : null;
    if (!isIsoDate(date)) {
      return NextResponse.json({ error: 'Data inválida' }, { status: 400 });
    }

    const verification = await requireEmailVerification(session.user.id);
    if (!verification.success) {
      return NextResponse.json({ error: verification.error }, { status: 403 });
    }

    const gate = await canCreateMass(session.user.id);
    if (!gate.allowed) {
      return premiumRequiredResponse(
        'unlimited_masses',
        `O plano gratuito permite criar até ${gate.limit} missas/repertórios.`,
      );
    }

    const day = await getStoredLiturgicalSuggestions(date);
    const generated = day && massFromSuggestions(day.celebration, day.suggestions);
    if (!generated?.items.length) {
      return NextResponse.json({ error: 'Ainda não há sugestões preparadas para este dia.' }, { status: 404 });
    }

    const massId = randomUUID();
    const { error: massError } = await supabase.from('Mass').insert({
      id: massId,
      ...generated.fields,
      visibility: 'PRIVATE',
      hiddenMoments: generated.hiddenMoments,
      userId: session.user.id,
    });
    if (massError) throw new Error(`Supabase error: ${massError.message}`);

    const { error: itemsError } = await supabase.from('MassItem').insert(generated.items.map((item) => ({
      id: randomUUID(),
      massId,
      ...item,
      order: 0,
      note: null,
      transpose: 0,
      addedById: session.user.id,
    })));
    if (itemsError) {
      // An empty mass would still count against the limit of the account.
      await supabase.from('Mass').delete().eq('id', massId);
      throw new Error(`Supabase error: ${itemsError.message}`);
    }

    return NextResponse.json({ id: massId, songs: generated.items.length }, { status: 201 });
  } catch (error) {
    console.error('Error generating mass:', { message: (error as { message?: string })?.message });
    return NextResponse.json({ error: 'Não foi possível gerar a missa.' }, { status: 500 });
  }
});
