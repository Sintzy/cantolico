import { formatTagsForPostgreSQL } from '@/lib/utils';
import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase } from '@/lib/supabase-admin';
import { parsePositiveInteger, partnerApiError, partnerApiHeaders, withPartnerApiAuth } from '@/lib/partner-api';
import { createSongSchema, partnerSongSelect, toPartnerSong, versionTextColumns } from '@/lib/partner-api-songs';
import { revalidateSongs } from '@/lib/revalidate-songs';
import { isUniqueViolation } from '@/lib/postgrest';
import { auditApiMutation, getApiActorId, uniqueApiSlug } from '@/lib/data/partner-songs';
import { withRoute } from '@/lib/api/route';

function validationError(error: { issues: Array<{ path: PropertyKey[]; message: string; code: string }> }) {
  return partnerApiError(
    'invalid_request',
    'O corpo do pedido não é válido.',
    422,
    error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message, code: issue.code })),
  );
}

async function handleGET(request: NextRequest) {
  const access = await withPartnerApiAuth(request, 'songs:write');
  if (access.error) return access.error;

  const page = parsePositiveInteger(request.nextUrl.searchParams.get('page'), 1, 10_000);
  const perPage = parsePositiveInteger(request.nextUrl.searchParams.get('per_page'), 25, 100);
  if (!page || !perPage) {
    return partnerApiError('invalid_request', '`page` e `per_page` devem ser inteiros positivos (per_page até 100).', 422);
  }

  const start = (page - 1) * perPage;
  const { data, count, error } = await adminSupabase
    .from('Song')
    .select(partnerSongSelect, { count: 'exact' })
    .order('updatedAt', { ascending: false })
    .range(start, start + perPage - 1);

  if (error) {
    console.error('[PARTNER_API_ADMIN_SONGS]', error);
    return partnerApiError('internal_error', 'Não foi possível consultar as músicas.', 500);
  }

  const total = count || 0;
  return NextResponse.json(
    {
      data: (data || []).map(toPartnerSong),
      meta: { page, per_page: perPage, total, total_pages: Math.ceil(total / perPage) },
    },
    { headers: partnerApiHeaders(access.auth) },
  );
}

async function handlePOST(request: NextRequest) {
  const access = await withPartnerApiAuth(request, 'songs:write');
  if (access.error) return access.error;

  const actorId = await getApiActorId();
  if (!actorId) {
    return partnerApiError('api_misconfigured', 'CANTOLICO_API_ACTOR_USER_ID deve indicar uma conta ADMIN válida.', 503);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return partnerApiError('invalid_request', 'O corpo deve ser JSON válido.', 400);
  }

  const parsed = createSongSchema.safeParse(body);
  if (!parsed.success) return validationError(parsed.error);
  const input = parsed.data;

  if (input.type === 'ACORDES' && !input.version?.source_text?.trim()) {
    return partnerApiError('invalid_request', 'Músicas de acordes exigem `version.source_text`.', 422);
  }

  let slug: string | null | undefined;
  try {
    slug = await uniqueApiSlug(input.title, input.slug);
  } catch (error) {
    console.error('[PARTNER_API_SONG_SLUG]', error);
    return partnerApiError('internal_error', 'Não foi possível gerar a slug da música.', 500);
  }
  if (!slug) {
    return partnerApiError('invalid_request', 'A slug já existe ou não pôde ser gerada.', 409);
  }

  const songId = randomUUID();
  const { data: song, error: songError } = await adminSupabase
    .from('Song')
    .insert({
      id: songId,
      title: input.title,
      slug,
      author: input.author || null,
      type: input.type,
      mainInstrument: input.main_instrument,
      moments: input.moments,
      tags: formatTagsForPostgreSQL(input.tags),
      capo: input.capo || null,
    })
    .select('id')
    .single();

  if (isUniqueViolation(songError)) {
    return partnerApiError('invalid_request', 'A slug já existe. Tenta novamente.', 409);
  }
  if (songError || !song) {
    console.error('[PARTNER_API_SONG_CREATE]', { code: songError?.code });
    return partnerApiError('internal_error', 'Não foi possível criar a música.', 500);
  }

  const version = input.version || {};
  const versionId = randomUUID();
  const { error: versionError } = await adminSupabase.from('SongVersion').insert({
    id: versionId,
    songId: song.id,
    versionNumber: 1,
    sourceType: input.type === 'ACORDES' ? 'MARKDOWN' : 'PDF',
    sourceText: '',
    lyricsPlain: '',
    ...versionTextColumns(version),
    renderedHtml: '',
    keyOriginal: version.key_original || null,
    mediaUrl: version.media_url || null,
    spotifyLink: version.spotify_url || null,
    youtubeLink: version.youtube_url || null,
    createdById: actorId,
  });

  if (versionError) {
    console.error('[PARTNER_API_SONG_VERSION_CREATE]', versionError);
    await adminSupabase.from('Song').delete().eq('id', song.id);
    return partnerApiError('internal_error', 'Não foi possível criar a versão da música.', 500);
  }

  const { error: currentVersionError } = await adminSupabase
    .from('Song')
    .update({ currentVersionId: versionId })
    .eq('id', song.id);
  if (currentVersionError) {
    console.error('[PARTNER_API_SONG_VERSION_LINK]', { code: currentVersionError.code });
    await adminSupabase.from('SongVersion').delete().eq('id', versionId);
    await adminSupabase.from('Song').delete().eq('id', song.id);
    return partnerApiError('internal_error', 'Não foi possível publicar a versão da música.', 500);
  }

  await revalidateSongs();

  const { data: createdSong, error: readError } = await adminSupabase
    .from('Song')
    .select(partnerSongSelect)
    .eq('id', song.id)
    .single();
  if (readError || !createdSong) {
    console.error('[PARTNER_API_SONG_CREATE_READ]', readError);
    return partnerApiError('internal_error', 'A música foi criada, mas não foi possível lê-la.', 500);
  }

  await auditApiMutation(actorId, access.auth.name, 'song.created_via_api', song.id, { slug });
  return NextResponse.json(
    { data: toPartnerSong(createdSong) },
    {
      status: 201,
      headers: { ...partnerApiHeaders(access.auth), Location: `/api/v1/songs/${song.id}` },
    },
  );
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { Allow: 'GET, POST, OPTIONS' } });
}

export const GET = withRoute({ auth: 'public' }, handleGET);

export const POST = withRoute({ auth: 'public' }, handlePOST);
