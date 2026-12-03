import { NextRequest, NextResponse } from 'next/server';
import { getStoredLiturgicalSuggestions } from '@/lib/liturgical-calendar-store';
import { partnerApiData, partnerApiError, partnerApiHeaders, withPartnerApiAuth } from '@/lib/partner-api';
import { partnerSongUrl } from '@/lib/partner-api-songs';
import { isIsoDate, todayInLisbon } from '@/lib/liturgical-suggestions';
import { withRoute } from '@/lib/api/route';

async function handleGET(request: NextRequest) {
  const access = await withPartnerApiAuth(request);
  if (access.error) return access.error;

  const requestedDate = request.nextUrl.searchParams.get('date');
  if (requestedDate !== null && !isIsoDate(requestedDate)) {
    return partnerApiError('invalid_request', '`date` deve usar o formato YYYY-MM-DD.', 422);
  }

  const date = requestedDate || todayInLisbon();
  try {
    const data = await getStoredLiturgicalSuggestions(date);
    if (!data) {
      return partnerApiError('not_found', 'Ainda não existem sugestões preparadas para esta data.', 404);
    }
    const suggestions = data.suggestions.map(suggestion => ({
      ...suggestion,
      songs: suggestion.songs.map(song => ({ ...song, url: partnerSongUrl(song) })),
    }));
    return partnerApiData({ ...data, suggestions, format_version: 3 }, { headers: partnerApiHeaders(access.auth) });
  } catch (error) {
    console.error('[PARTNER_API_LITURGICAL_SUGGESTIONS]', error);
    return partnerApiError('internal_error', 'Não foi possível consultar as sugestões litúrgicas.', 500);
  }
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: { Allow: 'GET, OPTIONS' } });
}

export const GET = withRoute({ auth: 'public' }, handleGET);
