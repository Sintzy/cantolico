import { NextResponse } from 'next/server';
import { withRoute } from '@/lib/api/route';
import { studioError } from '@/lib/studio/http';
import { loadLibrary } from '@/lib/studio/library';
import { adminSupabase } from '@/lib/supabase-admin';

/** Every published song with what it still lacks, for anyone signed in. */
export const GET = withRoute({ auth: 'user' }, async () => {
  try {
    return NextResponse.json({ songs: await loadLibrary(adminSupabase) });
  } catch (error) {
    return studioError(error, 'STUDIO_LIBRARY_GET');
  }
});
