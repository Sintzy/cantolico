import { NextRequest, NextResponse } from 'next/server';
import { withRoute } from '@/lib/api/route';
import { getLiveByToken, LiveUnavailableError } from '@/lib/data/mass-live';

interface RouteParams {
  params: Promise<{ token: string }>;
}

/**
 * The song being sung, asked every few seconds by each follower. The shared
 * cache answers a whole assembly with about one database read every 2 seconds.
 */
export const GET = withRoute({ auth: 'public' }, async (_request: NextRequest, context: RouteParams) => {
  const { token } = await context.params;
  const live = await getLiveByToken(token).catch((error) => {
    if (error instanceof LiveUnavailableError) return null;
    throw error;
  });
  if (!live) {
    return NextResponse.json({ error: 'A celebração terminou' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json({ itemId: live.itemId }, { headers: { 'Cache-Control': 'public, max-age=0, s-maxage=2' } });
});
