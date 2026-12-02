import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { getClerkSession } from '@/lib/api-middleware';
import { withUserProtection, withPublicMonitoring } from '@/lib/enhanced-api-protection';
import { randomUUID } from 'crypto';
import { requireEmailVerification } from '@/lib/email';
import { normalizeHiddenMoments } from '@/types/mass';
import { canCreateMass, premiumRequiredResponse } from '@/lib/premium';
import { normalizeEmail } from '@/lib/mass-collaboration';
import { chunk, fetchAllRows, firstOf } from '@/lib/postgrest';
import { parseVisibility } from '@/lib/request-validation';
import { ValidationError } from '@/lib/song-payload';
import { parseMassFields } from '@/lib/mass-payload';

// Public projection: owners are identified by name and picture, never by email.
const MASS_LIST_SELECT = `
  id, name, description, date, parish, celebrant, celebration, liturgicalColor,
  visibility, hiddenMoments, userId, createdAt, updatedAt,
  User!Mass_userId_fkey (id, name, image),
  MassItem (count)
`;
const MAX_PUBLIC_MASSES = 200;

// GET - List masses
export const GET = withPublicMonitoring<any>(async (request: NextRequest) => {
  try {
    const session = await getClerkSession();
    const { searchParams } = new URL(request.url);
    const userIdParam = searchParams.get('userId');
    const includePublic = searchParams.get('includePublic') === 'true';
    const upcoming = searchParams.get('upcoming') === 'true';

    let ownerId: number | null = null;
    if (userIdParam) {
      ownerId = Number(userIdParam);
      if (!Number.isInteger(ownerId) || ownerId < 1) {
        return NextResponse.json({ error: 'userId inválido' }, { status: 400 });
      }
    } else if (session?.user?.id) {
      ownerId = session.user.id;
    } else if (!includePublic) {
      return NextResponse.json([]);
    }

    // A signed-in user's own list includes accepted collaborations. Anyone else
    // sees PUBLIC masses only: NOT_LISTED is reachable by link, never listed.
    const ownList = ownerId !== null && ownerId === session?.user?.id;
    const now = new Date().toISOString();
    const listQuery = () => {
      let query = supabase.from('Mass').select(MASS_LIST_SELECT)
        .order('date', { ascending: true, nullsFirst: false })
        .order('id', { ascending: true });
      if (upcoming) query = query.gte('date', now);
      return query;
    };

    let masses: any[];
    if (ownList) {
      masses = await fetchAllRows((from, to) => listQuery().eq('userId', ownerId!).range(from, to));
    } else {
      let query = listQuery().eq('visibility', 'PUBLIC');
      if (ownerId !== null) query = query.eq('userId', ownerId);
      const { data, error } = await query.limit(MAX_PUBLIC_MASSES);
      if (error) throw error;
      masses = data || [];
    }

    const email = normalizeEmail(session?.user?.email);
    if (ownList && email) {
      // Stored addresses are canonical (MassMember_userEmail_canonical).
      const memberships = await fetchAllRows<{ massId: string }>((from, to) => supabase
        .from('MassMember').select('massId').eq('userEmail', email).eq('status', 'ACCEPTED')
        .order('massId').range(from, to));
      const known = new Set(masses.map((mass) => mass.id));
      const collaboratedIds = memberships.map((membership) => membership.massId).filter((id) => !known.has(id));
      for (const ids of chunk(collaboratedIds, 100)) {
        const { data, error } = await listQuery().in('id', ids);
        if (error) throw error;
        masses = [...masses, ...(data || [])];
      }
    }

    return NextResponse.json(masses.map(({ MassItem, ...mass }) => ({
      ...mass,
      user: mass.User || null,
      items: [],
      _count: { items: firstOf<{ count: number }>(MassItem)?.count || 0 }
    })));

  } catch (error) {
    console.error('Error fetching masses:', { message: (error as { message?: string })?.message });
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});

// POST - Create a new mass
export const POST = withUserProtection<any>(async (request: NextRequest, session: any) => {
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
