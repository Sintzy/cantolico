/** Server-only: tells the author of a suggestion how it was decided. */
import { createSuggestionApprovalEmailTemplate, createSuggestionRejectionEmailTemplate, sendEmail } from '@/lib/email';
import { firstOf } from '@/lib/postgrest';
import { adminSupabase } from '@/lib/supabase-admin';

/** Call after the decision is saved. It never throws: the decision stands either way. */
export async function notifySuggestionReview(id: string): Promise<void> {
  try {
    const { data: suggestion, error } = await adminSupabase.from('SongSuggestion')
      .select('songId, authorId, reviewerId, status, reviewNote').eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!suggestion || suggestion.authorId === null || suggestion.authorId === suggestion.reviewerId) return;

    const [author, song] = await Promise.all([
      adminSupabase.from('User').select('name, email').eq('id', suggestion.authorId).maybeSingle(),
      adminSupabase.from('Song').select('title, slug').eq('id', suggestion.songId).maybeSingle(),
    ]);
    const user = firstOf<{ name?: string; email?: string }>(author.data);
    if (!user?.email || !song.data) return;

    const name = user.name || 'Utilizador';
    const accepted = suggestion.status === 'ACCEPTED';
    // sendEmail reports and logs its own failures.
    await sendEmail({
      type: accepted ? 'suggestion_approved' : 'suggestion_rejected',
      to: user.email,
      subject: accepted ? 'A tua sugestão foi aprovada - Cantólico' : 'A tua sugestão não foi aprovada - Cantólico',
      html: accepted
        ? createSuggestionApprovalEmailTemplate(name, song.data.title, song.data.slug || suggestion.songId, suggestion.reviewNote)
        : createSuggestionRejectionEmailTemplate(name, song.data.title, id, suggestion.reviewNote ?? ''),
    });
  } catch (error) {
    console.error('[SUGGESTION_NOTICE]', { id, message: error instanceof Error ? error.message : String(error) });
  }
}
