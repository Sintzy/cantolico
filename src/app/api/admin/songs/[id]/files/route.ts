import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { getClerkSession } from '@/lib/api-middleware';
import { logger } from '@/lib/logger';
import { LogCategory } from '@/types/logging';
import { isSafeId } from '@/lib/postgrest';
import { findSongByIdOrSlug } from '@/lib/song-lookup';

type RouteContext = { params: Promise<{ id: string }> };

async function requireStaff() {
  const session = await getClerkSession();
  return session && (session.user.role === 'ADMIN' || session.user.role === 'REVIEWER') ? session : null;
}

function logFailure(message: string, songId: string, error: unknown) {
  logger.error(message, {
    category: LogCategory.API,
    domain: { song_id: songId },
    error: { error_message: (error as { message?: string })?.message || String(error) },
  });
}

/**
 * GET /api/admin/songs/[id]/files
 * Retorna todos os ficheiros de uma música
 */
export async function GET(_req: NextRequest, { params }: RouteContext) {
  if (!(await requireStaff())) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  const { id: songIdOrSlug } = await params;

  try {
    const { song, error: songError } = await findSongByIdOrSlug(songIdOrSlug);
    if (songError) throw songError;
    if (!song?.currentVersionId) return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });

    const { data: files, error: filesError } = await supabase
      .from('SongFile')
      .select('id, fileName, description, fileType, fileKey')
      .eq('songVersionId', song.currentVersionId)
      .order('uploadedAt', { ascending: false });
    if (filesError) throw filesError;

    const keys = (files || []).map((file) => file.fileKey);
    const urlByKey = new Map<string | null, string>();
    if (keys.length) {
      const { data: signed, error: signError } = await supabase.storage.from('songs').createSignedUrls(keys, 3600);
      if (signError) logFailure('Could not sign song file URLs', song.id, signError);
      for (const entry of signed || []) urlByKey.set(entry.path, entry.signedUrl);
    }

    return NextResponse.json({
      success: true,
      files: (files || []).map(({ fileKey, ...file }) => ({ ...file, signedUrl: urlByKey.get(fileKey) || null })),
    });
  } catch (error) {
    logFailure('Error in GET /api/admin/songs/[id]/files', songIdOrSlug, error);
    return NextResponse.json({ error: 'Erro ao carregar ficheiros' }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/songs/[id]/files
 * Atualiza a flag isPrincipal de um ficheiro PDF (marca como partitura principal)
 */
export async function PATCH(req: NextRequest, { params }: RouteContext) {
  if (!(await requireStaff())) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
  const { id: songIdOrSlug } = await params;
  const body = await req.json().catch(() => null);
  const fileId = body?.fileId;
  const isPrincipal = body?.isPrincipal;
  if (!isSafeId(fileId) || typeof isPrincipal !== 'boolean') {
    return NextResponse.json({ error: 'fileId e isPrincipal são obrigatórios' }, { status: 400 });
  }

  try {
    const { song, error: songError } = await findSongByIdOrSlug(songIdOrSlug);
    if (songError) throw songError;
    if (!song?.currentVersionId) return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });

    const { data: file, error: fileError } = await supabase
      .from('SongFile').select('id, songVersionId, fileType').eq('id', fileId).maybeSingle();
    if (fileError) throw fileError;
    if (!file) return NextResponse.json({ error: 'Ficheiro não encontrado' }, { status: 404 });
    if (file.songVersionId !== song.currentVersionId) {
      return NextResponse.json({ error: 'Ficheiro não pertence à versão atual' }, { status: 400 });
    }
    if (isPrincipal && file.fileType !== 'PDF') {
      return NextResponse.json({ error: 'Apenas ficheiros PDF podem ser principais' }, { status: 400 });
    }

    // The new principal is set first: a failure never leaves the song without one.
    const { data: updated, error: updateError } = await supabase
      .from('SongFile').update({ isPrincipal }).eq('id', fileId).select('id, isPrincipal, fileType').maybeSingle();
    if (updateError || !updated) throw updateError ?? new Error('Nenhum ficheiro atualizado');
    if (isPrincipal) {
      const { error } = await supabase
        .from('SongFile').update({ isPrincipal: false })
        .eq('songVersionId', file.songVersionId).eq('fileType', 'PDF').neq('id', fileId);
      if (error) throw error;
    }

    return NextResponse.json({ success: true, file: updated });
  } catch (error) {
    logFailure('Error in PATCH /api/admin/songs/[id]/files', songIdOrSlug, error);
    return NextResponse.json({ error: 'Erro ao atualizar ficheiro' }, { status: 500 });
  }
}
