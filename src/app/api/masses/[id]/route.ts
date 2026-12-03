import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { getHideableMassMoments, normalizeHiddenMoments } from '@/types/mass';
import { canEditMass, findMembershipByEmail } from '@/lib/mass-collaboration';
import { firstOf, isSafeId } from '@/lib/postgrest';
import { parseVisibility } from '@/lib/request-validation';
import { ValidationError } from '@/lib/song-payload';
import { parseMassFields } from '@/lib/mass-payload';

import { getClerkSession } from '@/lib/api-middleware';
import { withRoute } from '@/lib/api/route';
interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET - Get a single mass by ID
export const GET = withRoute({ auth: 'public' }, async (request: NextRequest, context: RouteParams) => {
  try {
    const { id } = await context.params;
    if (!isSafeId(id)) {
      return NextResponse.json({ error: 'Missa não encontrada' }, { status: 404 });
    }
    const session = await getClerkSession();

    const { data: mass, error } = await supabase
      .from('Mass')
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
        ),
        MassItem (
          id,
          songId,
          moment,
          order,
          note,
          transpose,
          addedById,
          createdAt,
          Song!MassItem_songId_fkey (
            id,
            title,
            slug,
            tags,
            author,
            capo,
            SongVersion!Song_currentVersionId_fkey (
              sourceText,
              keyOriginal,
              youtubeLink,
              spotifyLink
            )
          )
        ),
        MassMember (
          id,
          userEmail,
          role,
          status,
          invitedBy,
          invitedAt,
          acceptedAt
        )
      `)
      .eq('id', id)
      .single();

    if (error || !mass) {
      return NextResponse.json(
        { error: 'Missa não encontrada' },
        { status: 404 }
      );
    }

    // Check access permissions
    const isOwner = session?.user?.id === mass.userId;
    const isAdmin = session?.user?.role === 'ADMIN';
    const membership = findMembershipByEmail(mass.MassMember, session?.user?.email);
    const isMember = membership?.status === 'ACCEPTED';

    if (mass.visibility === 'PRIVATE' && !isOwner && !isAdmin && !isMember) {
      return NextResponse.json(
        { error: 'Não tens permissão para ver esta missa' },
        { status: 403 }
      );
    }

    // Member addresses are visible to the owner, admins and accepted members.
    const { MassMember, MassItem, ...massFields } = mass;
    const members = isOwner || isAdmin || isMember ? MassMember || [] : [];

    // Format response
    const formattedMass = {
      ...massFields,
      MassItem,
      user: mass.User || null,
      items: (mass.MassItem || [])
        .sort((a: any, b: any) => {
          // Sort by moment order first, then by item order
          const momentOrder: Record<string, number> = {
            ENTRADA: 1, ATO_PENITENCIAL: 2, GLORIA: 3, SALMO_RESPONSORIAL: 4,
            ACLAMACAO_EVANGELHO: 5, OFERENDAS: 6, SANTO: 7, PAI_NOSSO: 8,
            SAUDACAO_PAZ: 9, CORDEIRO_DEUS: 10, COMUNHAO: 11, ACAO_GRACAS: 12,
            FINAL: 13, OUTRO: 99
          };
          const orderA = momentOrder[a.moment] || 99;
          const orderB = momentOrder[b.moment] || 99;
          if (orderA !== orderB) return orderA - orderB;
          return a.order - b.order;
        })
        .map((item: any) => ({
          ...item,
          song: item.Song ? {
            ...item.Song,
            currentVersion: firstOf(item.Song.SongVersion)
          } : null
        })),
      MassMember: members,
      members,
      _count: {
        items: (MassItem || []).length,
        members: members.length
      },
      canEdit: canEditMass(mass.userId, session?.user?.id, session?.user?.role, membership),
      isOwner
    };

    return NextResponse.json(formattedMass);

  } catch (error) {
    console.error('Error fetching mass:', { message: (error as { message?: string })?.message });
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
});

// PUT - Update a mass
export const PUT = withRoute({ auth: 'user' }, async (request: NextRequest, context: RouteParams, session) => {
  try {
    const { id } = await context.params;
    if (!isSafeId(id)) {
      return NextResponse.json({ error: 'Missa não encontrada' }, { status: 404 });
    }
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 });
    }

    // Check ownership
    const { data: existingMass, error: fetchError } = await supabase
      .from('Mass')
      .select('userId, hiddenMoments, MassItem(moment)')
      .eq('id', id)
      .single();

    if (fetchError || !existingMass) {
      return NextResponse.json(
        { error: 'Missa não encontrada' },
        { status: 404 }
      );
    }

    // Scope the lookup to this mass, then compare canonical email in memory so
    // legacy casing/whitespace cannot deny an accepted collaborator.
    const { data: membershipRows, error: membershipError } = await supabase
      .from('MassMember')
      .select('userEmail, role, status')
      .eq('massId', id);

    if (membershipError) {
      console.error('[MASS UPDATE] membership lookup failed', membershipError);
      return NextResponse.json({ error: 'Erro ao verificar permissões' }, { status: 500 });
    }

    const membership = findMembershipByEmail(membershipRows, session.user.email);
    const isOwner = session.user.id === existingMass.userId;

    const canEdit = canEditMass(existingMass.userId, session.user.id, session.user.role, membership);

    if (!canEdit) {
      return NextResponse.json(
        { error: 'Não tens permissão para editar esta missa' },
        { status: 403 }
      );
    }

    const { visibility, hiddenMoments } = body;
    const updateData: Record<string, unknown> = { ...parseMassFields(body, { partial: true }) };
    if (visibility !== undefined && (isOwner || session.user.role === 'ADMIN')) {
      updateData.visibility = parseVisibility(visibility);
    }
    if (hiddenMoments !== undefined) {
      const normalizedHiddenMoments = normalizeHiddenMoments(hiddenMoments);
      const hideableMoments = new Set(getHideableMassMoments(existingMass.MassItem || []));
      const momentsWithSongs = normalizedHiddenMoments.filter((moment) => !hideableMoments.has(moment));

      if (momentsWithSongs.length > 0) {
        return NextResponse.json(
          { error: 'Não é possível ocultar momentos que já têm cânticos' },
          { status: 400 }
        );
      }

      updateData.hiddenMoments = normalizedHiddenMoments;
    }

    const { data: updatedMass, error: updateError } = await supabase
      .from('Mass')
      .update(updateData)
      .eq('id', id)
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

    if (updateError) {
      console.error('Error updating mass:', updateError);
      throw new Error(`Supabase error: ${updateError.message}`);
    }

    return NextResponse.json({
      ...updatedMass,
      user: updatedMass.User || null
    });

  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Error updating mass:', { message: (error as { message?: string })?.message });
    return NextResponse.json(
      { error: 'Failed to update mass' },
      { status: 500 }
    );
  }
});

// DELETE - Delete a mass
export const DELETE = withRoute({ auth: 'user' }, async (request: NextRequest, context: RouteParams, session) => {
  try {
    const { id } = await context.params;

    // Check ownership
    const { data: existingMass, error: fetchError } = await supabase
      .from('Mass')
      .select('userId')
      .eq('id', id)
      .single();

    if (fetchError || !existingMass) {
      return NextResponse.json(
        { error: 'Missa não encontrada' },
        { status: 404 }
      );
    }

    const isOwner = session.user.id === existingMass.userId;
    const isAdmin = session.user.role === 'ADMIN';

    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: 'Não tens permissão para apagar esta missa' },
        { status: 403 }
      );
    }

    // Delete mass (cascade will delete items and members)
    const { error: deleteError } = await supabase
      .from('Mass')
      .delete()
      .eq('id', id);

    if (deleteError) {
      console.error('Error deleting mass:', deleteError);
      throw new Error(`Supabase error: ${deleteError.message}`);
    }

    return NextResponse.json({ success: true });

  } catch (error) {
    console.error('Error deleting mass:', error);
    return NextResponse.json(
      { error: 'Failed to delete mass' },
      { status: 500 }
    );
  }
});
