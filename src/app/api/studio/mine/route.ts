import { NextResponse } from 'next/server';
import { withRoute } from '@/lib/api/route';
import { studioError } from '@/lib/studio/http';
import { adminSupabase } from '@/lib/supabase-admin';

/** The songs the signed-in person sent for review, newest first. */
export const GET = withRoute({ auth: 'user' }, async (_request, _context: unknown, session) => {
  try {
    const { data, error } = await adminSupabase
      .from('SongSubmission')
      .select('id, title, status, rejectionReason, createdAt, reviewedAt')
      .eq('submitterId', session.user.id)
      .order('createdAt', { ascending: false })
      .limit(100);
    if (error) throw new Error(`Submissions lookup failed: ${error.message}`);
    return NextResponse.json({ submissions: data ?? [] });
  } catch (error) {
    return studioError(error, 'STUDIO_MINE_GET');
  }
});
