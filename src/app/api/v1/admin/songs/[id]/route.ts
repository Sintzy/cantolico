import { formatTagsForPostgreSQL } from '@/lib/utils';
import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase } from '@/lib/supabase-admin';
import { partnerApiData, partnerApiError, partnerApiHeaders, withPartnerApiAuth } from '@/lib/partner-api';
import { partnerSongSelect, toPartnerSong, updateSongSchema, versionTextColumns } from '@/lib/partner-api-songs';
import { isSafeId, isUniqueViolation } from '@/lib/postgrest';
import { countSongReferences, deleteSong } from '@/lib/song-deletion';
import { revalidateSongs } from '@/lib/revalidate-songs';
import { loadSong, withHistory } from '@/lib/studio/history';
import { auditApiMutation, getApiActorId, uniqueApiSlug } from '@/lib/data/partner-songs';
import { withRoute } from '@/lib/api/route';

type RouteContext = { params: Promise<{ id: string }> };

async function handlePATCH(request: NextRequest, context: RouteContext) {
  const access = await withPartnerApiAuth(request, 'songs:write');
  if (access.error) return access.error;
  const actorId = await getApiActorId();
  if (!actorId) return partnerApiError('api_misconfigured', 'CANTOLICO_API_ACTOR_USER_ID deve indicar uma conta ADMIN válida.', 503);

  const { id } = await context.params;
  if (!isSafeId(id)) return partnerApiError('not_found', 'Música não encontrada.', 404);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return partnerApiError('invalid_request', 'O corpo deve ser JSON válido.', 400);
  }

  const parsed = updateSongSchema.safeParse(body);
  if (!parsed.success) {
    return partnerApiError('invalid_request', 'O corpo do pedido não é válido.', 422, parsed.error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message, code: issue.code })));
  }
  const input = parsed.data;

  const { data: existing, error: existingError } = await adminSupabase.from('Song').select('id, title, currentVersionId').eq('id', id).maybeSingle();
  if (existingError) {
    console.error('[PARTNER_API_SONG_READ]', existingError);
    return partnerApiError('internal_error', 'Não foi possível consultar a música.', 500);
  }
  if (!existing) return partnerApiError('not_found', 'Música não encontrada.', 404);

  // Renaming never changes the public slug; it changes only when `slug` is sent.
  let slug: string | undefined;
  if (input.slug !== undefined) {
    try {
      slug = (await uniqueApiSlug(input.title || existing.title, input.slug, id)) ?? undefined;
    } catch (error) {
      console.error('[PARTNER_API_SONG_SLUG]', { message: (error as { message?: string })?.message });
      return partnerApiError('internal_error', 'Não foi possível gerar a slug da música.', 500);
    }
    if (!slug) return partnerApiError('invalid_request', 'A slug já existe ou não pôde ser gerada.', 409);
  }

  const apply = async () => {
    const songUpdate: Record<string, unknown> = {};
    if (input.title !== undefined) songUpdate.title = input.title;
    if (slug !== undefined) songUpdate.slug = slug;
    if (input.author !== undefined) songUpdate.author = input.author || null;
    if (input.type !== undefined) songUpdate.type = input.type;
    if (input.main_instrument !== undefined) songUpdate.mainInstrument = input.main_instrument;
    if (input.moments !== undefined) songUpdate.moments = input.moments;
    if (input.tags !== undefined) songUpdate.tags = formatTagsForPostgreSQL(input.tags);
    if (input.capo !== undefined) songUpdate.capo = input.capo || null;

    if (Object.keys(songUpdate).length > 0) {
      const { error } = await adminSupabase.from('Song').update(songUpdate).eq('id', id);
      if (isUniqueViolation(error)) return partnerApiError('invalid_request', 'A slug já existe.', 409);
      if (error) {
        console.error('[PARTNER_API_SONG_UPDATE]', { code: error.code });
        return partnerApiError('internal_error', 'Não foi possível atualizar a música.', 500);
      }
    }

    if (input.version) {
      if (!existing.currentVersionId) return partnerApiError('internal_error', 'A música não tem uma versão atual para atualizar.', 500);

      const versionUpdate: Record<string, unknown> = { ...versionTextColumns(input.version) };
      if (input.version.key_original !== undefined) versionUpdate.keyOriginal = input.version.key_original || null;
      if (input.version.media_url !== undefined) versionUpdate.mediaUrl = input.version.media_url || null;
      if (input.version.spotify_url !== undefined) versionUpdate.spotifyLink = input.version.spotify_url || null;
      if (input.version.youtube_url !== undefined) versionUpdate.youtubeLink = input.version.youtube_url || null;

      if (Object.keys(versionUpdate).length > 0) {
        const { error } = await adminSupabase.from('SongVersion').update(versionUpdate).eq('id', existing.currentVersionId);
        if (error) {
          console.error('[PARTNER_API_SONG_VERSION_UPDATE]', error);
          return partnerApiError('internal_error', 'Não foi possível atualizar a versão da música.', 500);
        }
      }
    }
    return null;
  };

  let failure: Response | null = null;
  try {
    const before = await loadSong(adminSupabase, id);
    if (!before) return partnerApiError('not_found', 'Música não encontrada.', 404);
    await withHistory(adminSupabase, before, { editorId: actorId, origin: 'api', note: access.auth.name }, async () => {
      failure = await apply();
    });
  } catch (error) {
    console.error('[PARTNER_API_SONG_HISTORY]', { message: (error as { message?: string })?.message });
    return partnerApiError('internal_error', 'Não foi possível atualizar a música.', 500);
  }
  if (failure) return failure;

  await revalidateSongs();

  const { data: updated, error: updatedError } = await adminSupabase.from('Song').select(partnerSongSelect).eq('id', id).single();
  if (updatedError || !updated) {
    console.error('[PARTNER_API_SONG_UPDATE_READ]', updatedError);
    return partnerApiError('internal_error', 'A música foi atualizada, mas não foi possível lê-la.', 500);
  }

  await auditApiMutation(actorId, access.auth.name, 'song.updated_via_api', id, { fields: Object.keys(input) });
  return partnerApiData(toPartnerSong(updated), { headers: partnerApiHeaders(access.auth) });
}

async function handleDELETE(request: NextRequest, context: RouteContext) {
  const access = await withPartnerApiAuth(request, 'songs:delete');
  if (access.error) return access.error;
  const actorId = await getApiActorId();
  if (!actorId) return partnerApiError('api_misconfigured', 'CANTOLICO_API_ACTOR_USER_ID deve indicar uma conta ADMIN válida.', 503);

  if (request.nextUrl.searchParams.get('confirm') !== 'true') {
    return partnerApiError('invalid_request', 'Para eliminar, usa `?confirm=true`.', 422);
  }

  const { id } = await context.params;
  if (!isSafeId(id)) return partnerApiError('not_found', 'Música não encontrada.', 404);
  const { data: song, error: songError } = await adminSupabase.from('Song').select('id').eq('id', id).maybeSingle();
  if (songError) return partnerApiError('internal_error', 'Não foi possível consultar a música.', 500);
  if (!song) return partnerApiError('not_found', 'Música não encontrada.', 404);

  const force = request.nextUrl.searchParams.get('force') === 'true';
  let references: Awaited<ReturnType<typeof countSongReferences>>;
  try {
    references = await countSongReferences(id);
    if (!force && Object.values(references).some(count => count > 0)) {
      return partnerApiError('invalid_request', 'A música ainda é usada em playlists, missas ou modelos. Confirma também com `force=true` para remover essas referências.', 409, references);
    }
    await deleteSong(id, { removeMassReferences: force });
  } catch (error) {
    console.error('[PARTNER_API_SONG_DELETE]', { message: (error as { message?: string })?.message });
    return partnerApiError('internal_error', 'Não foi possível remover a música.', 500);
  }

  await revalidateSongs();
  await auditApiMutation(actorId, access.auth.name, 'song.deleted_via_api', id, { references, forced: force });
  return new NextResponse(null, { status: 204, headers: partnerApiHeaders(access.auth) });
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { Allow: 'PATCH, DELETE, OPTIONS' } });
}

export const PATCH = withRoute({ auth: 'public' }, handlePATCH);

export const DELETE = withRoute({ auth: 'public' }, handleDELETE);
