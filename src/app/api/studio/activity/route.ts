import { NextResponse } from 'next/server';
import { withRoute } from '@/lib/api/route';
import { hasRole } from '@/lib/auth/roles';
import { listActivity } from '@/lib/studio/activity';
import { studioError } from '@/lib/studio/http';
import { adminSupabase } from '@/lib/supabase-admin';

/** The latest changes by anyone. People appear by name and picture only. */
export const GET = withRoute({ auth: 'user' }, async (request, _context: unknown, session) => {
  try {
    const before = new URL(request.url).searchParams.get('before');
    // Kept as sent: the database's own timestamps are finer than a JavaScript date.
    const valid = before && before.length <= 40 && !Number.isNaN(Date.parse(before)) ? before : undefined;
    return NextResponse.json(await listActivity(adminSupabase, { before: valid, reviewer: hasRole(session.user.role, 'REVIEWER') }));
  } catch (error) {
    return studioError(error, 'STUDIO_ACTIVITY_GET');
  }
});
