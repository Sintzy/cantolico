import { NextResponse } from 'next/server';
import { withRoute } from '@/lib/api/route';
import { hasRole } from '@/lib/auth/roles';
import { logUserAction } from '@/lib/logging-helpers';
import { revalidateSongs } from '@/lib/revalidate-songs';
import { StudioError } from '@/lib/studio/history';
import { readBody, studioError } from '@/lib/studio/http';
import { stateHash } from '@/lib/studio/song-state';
import { notifySuggestionReview } from '@/lib/suggestion-notice';
import { acceptSuggestion, getSuggestion, rejectSuggestion, withdrawSuggestion } from '@/lib/studio/suggestions';
import { adminSupabase } from '@/lib/supabase-admin';

type Context = { params: Promise<{ id: string }> };

export const GET = withRoute({ auth: 'user' }, async (_request, { params }: Context, session) => {
  try {
    const { id } = await params;
    const isReviewer = hasRole(session.user.role, 'REVIEWER');
    const { suggestion, song, merge, authorName, reviewerName } = await getSuggestion(adminSupabase, id, { id: session.user.id, isReviewer });
    return NextResponse.json({
      id: suggestion.id,
      status: suggestion.status,
      note: suggestion.note,
      reviewNote: suggestion.reviewNote,
      createdAt: suggestion.createdAt,
      authorName,
      reviewerName,
      mine: suggestion.authorId === session.user.id,
      canReview: isReviewer,
      song: { id: song.id, slug: song.slug, state: song.state, hash: stateHash(song.state) },
      base: suggestion.base,
      proposed: suggestion.proposed,
      merge,
    });
  } catch (error) {
    return studioError(error, 'STUDIO_SUGGESTION_GET');
  }
});

/** `action`: accept or reject (reviewers), withdraw (the author). */
export const POST = withRoute({ auth: 'user' }, async (request, { params }: Context, session) => {
  try {
    const { id } = await params;
    const body = await readBody(request);
    if (body.action === 'withdraw') {
      await withdrawSuggestion(adminSupabase, id, session.user.id);
    } else if (body.action === 'accept' || body.action === 'reject') {
      if (!hasRole(session.user.role, 'REVIEWER')) throw new StudioError('Acesso negado', 403);
      if (body.action === 'reject') {
        await rejectSuggestion(adminSupabase, id, session.user.id, body.reviewNote);
      } else {
        await acceptSuggestion(adminSupabase, {
          id, reviewerId: session.user.id, input: body.state, expectedHash: body.expectedHash, reviewNote: body.reviewNote,
        });
        await revalidateSongs();
      }
      await notifySuggestionReview(id);
    } else {
      throw new StudioError('Ação inválida', 400);
    }
    await logUserAction(`song.suggestion.${body.action}`, { suggestion_id: id });
    return NextResponse.json({ success: true });
  } catch (error) {
    return studioError(error, 'STUDIO_SUGGESTION_POST');
  }
});
