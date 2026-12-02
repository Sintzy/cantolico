import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { withUserProtection } from '@/lib/enhanced-api-protection';
import { randomUUID } from 'crypto';
import { firstOf, isSafeId } from '@/lib/postgrest';
import { MAX_NOTE_LENGTH, parseMassMoment, parseTranspose } from '@/lib/request-validation';
import { parseOptionalText, ValidationError } from '@/lib/song-payload';
import { unhideMassMoment } from '@/lib/mass-moments-store';
import { canEditMass as canEditMassForMembership, findMembershipByEmail } from '@/lib/mass-collaboration';

import { getClerkSession } from '@/lib/api-middleware';
interface RouteParams {
  params: Promise<{ id: string }>;
}

// Helper to check if user can edit mass
async function canEditMass(massId: string, userId: number, userEmail: string | undefined, userRole: string): Promise<boolean> {
  const { data: mass } = await supabase
    .from('Mass')
      .select('userId')
    .eq('id', massId)
    .single();

  if (!mass) return false;

  const { data: memberships, error } = await supabase
    .from('MassMember')
    .select('userEmail, role, status')
    .eq('massId', massId);

  if (error) return false;
  return canEditMassForMembership(mass.userId, userId, userRole, findMembershipByEmail(memberships, userEmail));
}

// POST - Add a song to the mass
export const POST = withUserProtection<any>(async (request: NextRequest, session: any, context: RouteParams) => {
  try {
    const { id: massId } = await context.params;
    const body = await request.json().catch(() => null);
    const songId = body?.songId;
    if (!isSafeId(songId) || !body?.moment) {
      return NextResponse.json(
        { error: 'songId e moment são obrigatórios' },
        { status: 400 }
      );
    }
    const moment = parseMassMoment(body.moment);
    const transpose = parseTranspose(body.transpose ?? 0);
    const note = parseOptionalText(body.note, 'Nota', MAX_NOTE_LENGTH);

    // Check permissions
    const canEdit = await canEditMass(massId, session.user.id, session.user.email, session.user.role);
    if (!canEdit) {
      return NextResponse.json(
        { error: 'Não tens permissão para editar esta missa' },
        { status: 403 }
      );
    }

    // Verify song exists
    const { data: song, error: songError } = await supabase
      .from('Song')
      .select('id, title')
      .eq('id', songId)
      .single();

    if (songError || !song) {
      return NextResponse.json(
        { error: 'Música não encontrada' },
        { status: 404 }
      );
    }

    // Get the next order value for this moment
    const { data: existingItems } = await supabase
      .from('MassItem')
      .select('order')
      .eq('massId', massId)
      .eq('moment', moment)
      .order('order', { ascending: false })
      .limit(1);

    const nextOrder = (existingItems?.[0]?.order ?? -1) + 1;

    // Insert the item
    const itemId = randomUUID();
    const { data: newItem, error: insertError } = await supabase
      .from('MassItem')
      .insert({
        id: itemId,
        massId,
        songId,
        moment,
        order: nextOrder,
        note,
        transpose,
        addedById: session.user.id
      })
      .select(`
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
            keyOriginal
          )
        )
      `)
      .single();

    if (insertError) {
      // Check if it's a duplicate
      if (insertError.code === '23505') {
        return NextResponse.json(
          { error: 'Esta música já está neste momento da missa' },
          { status: 409 }
        );
      }
      throw new Error(`Supabase error: ${insertError.message}`);
    }

    // Adding a song makes the moment visible again, including for API callers
    // that bypass the page's selector.
    await unhideMassMoment(massId, moment);

    return NextResponse.json({
      ...newItem,
      song: newItem.Song ? {
        ...newItem.Song,
        currentVersion: firstOf((newItem.Song as any).SongVersion)
      } : null
    }, { status: 201 });

  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Error adding song to mass:', { message: (error as { message?: string })?.message });
    return NextResponse.json(
      { error: 'Failed to add song to mass' },
      { status: 500 }
    );
  }
});

// GET - Get all items in a mass
export const GET = async (request: NextRequest, context: RouteParams) => {
  try {
    const { id: massId } = await context.params;
    const session = await getClerkSession();

    // Check mass visibility
    const { data: mass } = await supabase
      .from('Mass')
      .select('visibility, userId')
      .eq('id', massId)
      .single();

    if (!mass) {
      return NextResponse.json(
        { error: 'Missa não encontrada' },
        { status: 404 }
      );
    }

    // Check access
    const isOwner = session?.user?.id === mass.userId;
    const isAdmin = session?.user?.role === 'ADMIN';

    if (mass.visibility === 'PRIVATE' && !isOwner && !isAdmin) {
      const { data: memberships, error: membershipError } = await supabase
        .from('MassMember')
        .select('userEmail, status')
        .eq('massId', massId);

      const membership = membershipError ? null : findMembershipByEmail(memberships, session?.user?.email);
      if (membership?.status !== 'ACCEPTED') {
        return NextResponse.json(
          { error: 'Não tens permissão para ver esta missa' },
          { status: 403 }
        );
      }
    }

    // Get items
    const { data: items, error } = await supabase
      .from('MassItem')
      .select(`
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
            keyOriginal
          )
        )
      `)
      .eq('massId', massId)
      .order('order', { ascending: true });

    if (error) {
      throw new Error(`Supabase error: ${error.message}`);
    }

    const formattedItems = (items || []).map(item => ({
      ...item,
      song: item.Song ? {
        ...item.Song,
        currentVersion: firstOf((item.Song as any).SongVersion)
      } : null
    }));

    return NextResponse.json(formattedItems);

  } catch (error) {
    console.error('Error fetching mass items:', { message: (error as { message?: string })?.message });
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
};
