import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { adminSupabase } from '@/lib/supabase-admin';
import { errorResponse } from '@/lib/auth/http';

// Cache stats for 15 minutes to reduce database load
let statsCache: any = null;
let cacheTime = 0;
const CACHE_TTL = 15 * 60 * 1000; // 15 minutes

const ROLES = ['USER', 'REVIEWER', 'ADMIN'] as const;

/** Counts are done in the database: row selects are silently truncated at 1000. */
function head(table: string) {
  return adminSupabase.from(table).select('*', { count: 'exact', head: true });
}

async function counted(query: PromiseLike<{ count: number | null; error: { message: string } | null }>) {
  const { count, error } = await query;
  if (error) throw new Error(`Count failed: ${error.message}`);
  return count || 0;
}

export async function GET() {
  try {
    const { error: authError } = await requireAdmin();
    if (authError) return authError;

    // Return cached data if still valid
    const now = Date.now();
    if (statsCache && (now - cacheTime) < CACHE_TTL) {
      return NextResponse.json({ ...statsCache, cached: true });
    }

    const current = new Date();
    const daysAgo = (days: number) => new Date(now - days * 86_400_000).toISOString();
    const months = Array.from({ length: 6 }, (_, index) => {
      const start = new Date(current.getFullYear(), current.getMonth() - (5 - index), 1);
      const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
      return { start, end };
    });

    const [totals, bannedUsers, suspendedUsers, byRole, newByRole, monthly] = await Promise.all([
      Promise.all([
        counted(head('User')),
        counted(head('Song')),
        counted(head('Playlist')),
        counted(head('SongSubmission')),
        counted(head('SongSubmission').eq('status', 'PENDING')),
        counted(head('User').gte('createdAt', daysAgo(7))),
        counted(head('Song').gte('createdAt', daysAgo(7))),
        counted(head('UserModeration').gte('moderatedAt', daysAgo(30))),
      ]),
      counted(head('UserModeration').eq('status', 'BANNED')),
      counted(head('UserModeration').eq('status', 'SUSPENDED').or(`expiresAt.is.null,expiresAt.gt.${current.toISOString()}`)),
      Promise.all(ROLES.map(async role => ({ role, count: await counted(head('User').eq('role', role)) }))),
      Promise.all(ROLES.map(async role => ({ role, count: await counted(head('User').eq('role', role).gte('createdAt', daysAgo(30))) }))),
      Promise.all(months.map(async ({ start, end }) => {
        const label = start.toLocaleString('pt-PT', { month: 'short' }).replace('.', '');
        return {
          month: label.charAt(0).toUpperCase() + label.slice(1),
          count: await counted(head('SongSubmission').gte('createdAt', start.toISOString()).lt('createdAt', end.toISOString())),
        };
      })),
    ]);

    const [totalUsers, totalSongs, totalPlaylists, totalSubmissions, pendingSubmissions, recentUsers, recentSongs, recentModerations] = totals;

    const stats = {
      totalUsers,
      totalSongs,
      totalPlaylists,
      pendingSubmissions,
      totalSubmissions,
      recentUsers,
      recentSongs,
      moderation: {
        moderatedUsers: bannedUsers + suspendedUsers,
        bannedUsers,
        suspendedUsers,
        recentModerations
      },
      usersByRole: byRole,
      songsByType: [
        { type: 'Publicadas', count: totalSongs },
        { type: 'Pendentes', count: pendingSubmissions }
      ],
      submissionsByMonth: monthly,
      recentActivities: [],
      topAuthors: [],
      newUsersByRole: newByRole,
      songsByMoment: [],
      lastUpdated: new Date().toISOString(),
      cached: false
    };

    // Update cache
    statsCache = stats;
    cacheTime = now;

    return NextResponse.json(stats);

  } catch (error) {
    return errorResponse(error, 'ADMIN_STATS');
  }
}
