import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { normalizeSongSource, toLyricsText } from '@/lib/music';
import { firstFreeSlug, slugify } from '@/lib/slugs';
import { revalidateSongs } from '@/lib/revalidate-songs';
import { isSafeId, isUniqueViolation } from '@/lib/postgrest';
import {
  MAX_AUTHOR_LENGTH, ValidationError,
  parseCapo, parseInstrument, parseMoments, parseOptionalText, parseOptionalUrl,
  parseSongType, parseSourceText, parseTags, parseTitle,
} from '@/lib/song-payload';
import { logUserAction } from '@/lib/logging-helpers';
import { withAdminLogging } from '@/lib/api-route-wrapper';

import { getClerkSession } from '@/lib/api-middleware';
async function GETHandler(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getClerkSession();
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'REVIEWER')) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    }

    const { id: songId } = await params;
    if (!isSafeId(songId)) return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });

    // Buscar dados da música com a versão atual
    const { data: song, error } = await supabase
      .from('Song')
      .select(`
        id,
        title,
        slug,
        type,
        mainInstrument,
        capo,
        moments,
        tags,
        author,
        createdAt,
        updatedAt,
        currentVersion:SongVersion!Song_currentVersionId_fkey (
          id,
          versionNumber,
          sourceType,
          sourceText,
          renderedHtml,
          keyOriginal,
          lyricsPlain,
          chordsJson,
          abcBlocks,
          mediaUrl,
          spotifyLink,
          youtubeLink,
          createdAt,
          author:User!SongVersion_createdById_fkey (
            id,
            name,
            email
          )
        )
      `)
      .eq('id', songId)
      .single();

    if (error || !song) {
      return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });
    }

    return NextResponse.json(song);

  } catch (error) {
    console.error('Error in admin music GET API:', error);
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}

async function PUTHandler(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getClerkSession();
    if (!session || (session.user.role !== 'ADMIN' && session.user.role !== 'REVIEWER')) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    }

    const { id: songId } = await params;
    if (!isSafeId(songId)) return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 });
    }

    // Verificar se a música existe
    const { data: existingSong, error: fetchError } = await supabase
      .from('Song')
      .select('id, slug, type, mainInstrument, moments, currentVersionId')
      .eq('id', songId)
      .single();

    if (fetchError || !existingSong) {
      return NextResponse.json({ error: 'Música não encontrada' }, { status: 404 });
    }

    // Only the fields present in the request are changed.
    const has = (key: string) => body[key] !== undefined;
    const title = parseTitle(body.title);
    const songUpdate: Record<string, unknown> = {
      title,
      // Values already stored stay valid, so legacy songs remain editable.
      moments: parseMoments(body.moments, Array.isArray(existingSong.moments) ? existingSong.moments : []),
    };
    if (has('type')) songUpdate.type = parseSongType(body.type);
    if (has('mainInstrument')) songUpdate.mainInstrument = parseInstrument(body.mainInstrument, [existingSong.mainInstrument].filter(Boolean));
    if (has('capo')) songUpdate.capo = parseCapo(body.capo);
    if (has('tags')) songUpdate.tags = parseTags(body.tags);
    if (has('author')) songUpdate.author = parseOptionalText(body.author, 'Autor', MAX_AUTHOR_LENGTH);

    const versionUpdate: Record<string, unknown> = {};
    if (has('sourceText') || has('lyricsPlain')) {
      const raw = parseSourceText(has('sourceText') ? body.sourceText : body.lyricsPlain);
      versionUpdate.sourceText = normalizeSongSource(raw);
      versionUpdate.lyricsPlain = toLyricsText(raw);
    }
    if (has('keyOriginal')) versionUpdate.keyOriginal = parseOptionalText(body.keyOriginal, 'Tom', 20);
    if (has('mediaUrl')) versionUpdate.mediaUrl = parseOptionalText(body.mediaUrl, 'Ficheiro multimédia', 2000);
    if (has('spotifyLink')) versionUpdate.spotifyLink = parseOptionalUrl(body.spotifyLink, 'Spotify');
    if (has('youtubeLink')) versionUpdate.youtubeLink = parseOptionalUrl(body.youtubeLink, 'YouTube');

    // The slug is a public link: it changes only on explicit request.
    let slug: string = existingSong.slug;
    const requested = typeof body.slug === 'string' && body.slug !== existingSong.slug ? body.slug : null;
    if (requested || body.regenerateSlug === true || !slug) {
      const base = slugify(requested ?? title) || 'cantico';
      slug = await firstFreeSlug(base, async (candidate) => {
        const { data, error } = await supabase.from('Song').select('id').eq('slug', candidate).neq('id', songId).limit(1);
        if (error) throw error;
        return Boolean(data?.length);
      });
      songUpdate.slug = slug;
    }

    // Version first: if it fails, the song row is left untouched.
    if (existingSong.currentVersionId && Object.keys(versionUpdate).length > 0) {
      const { error } = await supabase.from('SongVersion').update(versionUpdate).eq('id', existingSong.currentVersionId);
      if (error) throw error;
    }
    const { error: updateSongError } = await supabase.from('Song').update(songUpdate).eq('id', songId);
    if (updateSongError) {
      if (isUniqueViolation(updateSongError)) {
        return NextResponse.json({ error: 'Já existe uma música com essa ligação' }, { status: 409 });
      }
      throw updateSongError;
    }

    await revalidateSongs();
    await logUserAction('song.updated', { song_id: songId, slug });
    return NextResponse.json({
      success: true,
      message: 'Música atualizada com sucesso',
      songId,
      slug
    });

  } catch (error) {
    if (error instanceof ValidationError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error('Error in admin music PUT API:', { message: (error as { message?: string })?.message });
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}

export const GET = withAdminLogging(GETHandler as any);
export const PUT = withAdminLogging(PUTHandler as any);
