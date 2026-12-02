import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { firstOf, isSafeId, isUniqueViolation } from '@/lib/postgrest';
import { MAX_NOTE_LENGTH, parseMassMoment, parseOrder, parseTranspose } from '@/lib/request-validation';
import { parseOptionalText, ValidationError } from '@/lib/song-payload';
import { unhideMassMoment } from '@/lib/mass-moments-store';
import { canEditMassById } from '@/lib/data/masses';
import { withRoute } from '@/lib/api/route';

interface RouteParams {
  params: Promise<{ id: string; itemId: string }>;
}

// PUT - Update a mass item
export const PUT = withRoute({ auth: 'user' }, async (request: NextRequest, context: RouteParams, session) => {
  try {
    const { id: massId, itemId } = await context.params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || !isSafeId(itemId)) {
      return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 });
    }

    // Check permissions
    const canEdit = await canEditMassById(massId, session.user);
    if (!canEdit) {
      return NextResponse.json(
        { error: 'Não tens permissão para editar esta missa' },
        { status: 403 }
      );
    }

    const updateData: Record<string, unknown> = {};
    const moment = body.moment === undefined ? undefined : parseMassMoment(body.moment);
    if (moment !== undefined) updateData.moment = moment;
    if (body.order !== undefined) updateData.order = parseOrder(body.order);
    if (body.note !== undefined) updateData.note = parseOptionalText(body.note, 'Nota', MAX_NOTE_LENGTH);
    if (body.transpose !== undefined) updateData.transpose = parseTranspose(body.transpose);
    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'Nenhum campo para atualizar' }, { status: 400 });
    }

    const { data: updatedItem, error } = await supabase
      .from('MassItem')
      .update(updateData)
      .eq('id', itemId)
      .eq('massId', massId)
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

    if (isUniqueViolation(error)) {
      return NextResponse.json({ error: 'Esta música já está neste momento da missa' }, { status: 409 });
    }
    if (error) {
      throw new Error(`Supabase error: ${error.message}`);
    }

    if (moment !== undefined) await unhideMassMoment(massId, moment);

    return NextResponse.json({
      ...updatedItem,
      song: updatedItem.Song ? {
        ...updatedItem.Song,
        currentVersion: firstOf((updatedItem.Song as any).SongVersion)
      } : null
    });

  } catch (error) {
    if (error instanceof ValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Error updating mass item:', { message: (error as { message?: string })?.message });
    return NextResponse.json(
      { error: 'Failed to update mass item' },
      { status: 500 }
    );
  }
});

// DELETE - Remove a song from the mass
export const DELETE = withRoute({ auth: 'user' }, async (request: NextRequest, context: RouteParams, session) => {
  try {
    const { id: massId, itemId } = await context.params;

    // Check permissions
    const canEdit = await canEditMassById(massId, session.user);
    if (!canEdit) {
      return NextResponse.json(
        { error: 'Não tens permissão para editar esta missa' },
        { status: 403 }
      );
    }

    const { error } = await supabase
      .from('MassItem')
      .delete()
      .eq('id', itemId)
      .eq('massId', massId);

    if (error) {
      console.error('Error deleting mass item:', error);
      throw new Error(`Supabase error: ${error.message}`);
    }

    return NextResponse.json({ success: true });

  } catch (error) {
    console.error('Error deleting mass item:', error);
    return NextResponse.json(
      { error: 'Failed to delete mass item' },
      { status: 500 }
    );
  }
});
