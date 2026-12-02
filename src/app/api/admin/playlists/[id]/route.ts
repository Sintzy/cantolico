import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { requireAdmin } from '@/lib/admin-auth';
import { errorResponse } from '@/lib/auth/http';

type RouteContext = { params: Promise<{ id: string }> };

const UpdateSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  isPublic: z.boolean().optional(),
});

const notFound = () => NextResponse.json({ error: 'Playlist não encontrada' }, { status: 404 });

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { error: authError } = await requireAdmin();
    if (authError) return authError;

    const { id } = await context.params;
    const { data: playlist, error } = await supabase
      .from('Playlist')
      .select(`
        id, name, description, isPublic, createdAt, updatedAt, userId,
        creator:User!Playlist_userId_fkey(id, name, email, image),
        PlaylistItem(count)
      `)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(`Playlist lookup failed: ${error.message}`);
    if (!playlist) return notFound();

    const { PlaylistItem, ...rest } = playlist as any;
    return NextResponse.json({ ...rest, createdBy: rest.userId, songCount: PlaylistItem?.[0]?.count || 0 });
  } catch (error) {
    return errorResponse(error, 'ADMIN_PLAYLIST');
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { error: authError } = await requireAdmin();
    if (authError) return authError;

    const { id } = await context.params;
    const parsed = UpdateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: 'Dados inválidos' }, { status: 400 });

    const updateData: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.description !== undefined) updateData.description = parsed.data.description || null;
    if (!Object.keys(updateData).length) {
      return NextResponse.json({ error: 'Nenhum dado para atualizar' }, { status: 400 });
    }

    // `isPublic` and `visibility` describe the same thing and must not drift apart.
    if (parsed.data.isPublic !== undefined) {
      const { data: current, error } = await supabase.from('Playlist').select('visibility').eq('id', id).maybeSingle();
      if (error) throw new Error(`Playlist lookup failed: ${error.message}`);
      if (!current) return notFound();
      if (parsed.data.isPublic) updateData.visibility = 'PUBLIC';
      else if (current.visibility === 'PUBLIC') updateData.visibility = 'PRIVATE';
    }

    const { data: updated, error } = await supabase
      .from('Playlist')
      .update({ ...updateData, updatedAt: new Date().toISOString() })
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw new Error(`Playlist update failed: ${error.message}`);
    return updated ? NextResponse.json(updated) : notFound();
  } catch (error) {
    return errorResponse(error, 'ADMIN_PLAYLIST', 'Erro ao atualizar playlist');
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { error: authError } = await requireAdmin();
    if (authError) return authError;

    const { id } = await context.params;
    const { data: deleted, error } = await supabase.from('Playlist').delete().eq('id', id).select('id');
    if (error) throw new Error(`Playlist delete failed: ${error.message}`);
    return deleted?.length ? NextResponse.json({ success: true }) : notFound();
  } catch (error) {
    return errorResponse(error, 'ADMIN_PLAYLIST', 'Erro ao eliminar playlist');
  }
}
