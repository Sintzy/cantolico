import { NextResponse } from 'next/server';
import { withRoute } from '@/lib/api/route';
import { hasRole } from '@/lib/auth/roles';
import { logUserAction } from '@/lib/logging-helpers';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { readBody, studioError } from '@/lib/studio/http';
import { createSuggestion, listSuggestions, SUGGESTION_STATUSES, type SuggestionStatus } from '@/lib/studio/suggestions';
import { adminSupabase } from '@/lib/supabase-admin';

/** Reviewers see everyone's suggestions; others only their own. */
export const GET = withRoute({ auth: 'user' }, async (request, _context: unknown, session) => {
  try {
    const query = new URL(request.url).searchParams;
    const status = query.get('status') as SuggestionStatus | null;
    const mine = query.get('mine') === '1' || !hasRole(session.user.role, 'REVIEWER');
    return NextResponse.json(await listSuggestions(adminSupabase, {
      status: status && SUGGESTION_STATUSES.includes(status) ? status : undefined,
      authorId: mine ? session.user.id : undefined,
    }));
  } catch (error) {
    return studioError(error, 'STUDIO_SUGGESTIONS_GET');
  }
});

export const POST = withRoute({ auth: 'user' }, async (request, _context: unknown, session) => {
  try {
    const limited = await enforceRateLimit(RATE_LIMITS.suggestion, String(session.user.id));
    if (limited) return limited;
    const body = await readBody(request);
    const { id } = await createSuggestion(adminSupabase, {
      songId: body.songId, authorId: session.user.id, input: body.state, note: body.note,
    });
    await logUserAction('song.suggested', { song_id: body.songId as string, suggestion_id: id });
    return NextResponse.json({ id }, { status: 201 });
  } catch (error) {
    return studioError(error, 'STUDIO_SUGGESTIONS_POST');
  }
});
