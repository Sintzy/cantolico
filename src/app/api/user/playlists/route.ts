import { NextResponse } from 'next/server'
import { adminSupabase as supabase } from '@/lib/supabase-admin'
import { withRoute } from '@/lib/api/route'
import { errorResponse } from '@/lib/auth/http'
import { escapeLikePattern } from '@/lib/mass-collaboration'

const PLAYLIST_SELECT = `
  id, name, description, isPublic, userId, createdAt, updatedAt,
  User:userId (id, name, email, image),
  PlaylistItem(count),
  PlaylistMember(id, userEmail, role, status)
`

const AUTH_REQUIRED = {
  unauthenticated: {
    status: 401,
    error: 'Authentication required',
    message: 'Esta API requer autenticação. Faça login para continuar.',
    code: 'AUTH_REQUIRED',
  },
} as const

export const GET = withRoute({ auth: 'user', sameOrigin: true, deny: AUTH_REQUIRED }, async (_request, _context, session) => {
  try {
    const userId = session.user.id
    const email = session.user.email

    const [own, memberships, all] = await Promise.all([
      supabase.from('Playlist').select(PLAYLIST_SELECT).eq('userId', userId)
        .order('updatedAt', { ascending: false }).limit(1000),
      email
        ? supabase.from('PlaylistMember').select(`role, Playlist (${PLAYLIST_SELECT})`)
            .ilike('userEmail', escapeLikePattern(email)).eq('status', 'ACCEPTED')
            .order('acceptedAt', { ascending: false }).limit(1000)
        : Promise.resolve({ data: [] as any[], error: null }),
      // Administrators also see every playlist so they can manage them.
      session.user.role === 'ADMIN'
        ? supabase.from('Playlist').select(PLAYLIST_SELECT).order('updatedAt', { ascending: false }).limit(1000)
        : Promise.resolve({ data: [] as any[], error: null }),
    ])

    const failed = own.error || memberships.error || all.error
    if (failed) throw new Error(`Playlist lookup failed: ${failed.message}`)

    // Later entries win: admin view < membership < ownership.
    const byId = new Map<string, any>()
    for (const playlist of (all.data || []) as any[]) {
      byId.set(playlist.id, { ...playlist, userRole: 'admin' })
    }
    for (const member of (memberships.data || []) as any[]) {
      const playlist = Array.isArray(member.Playlist) ? member.Playlist[0] : member.Playlist
      if (playlist) byId.set(playlist.id, { ...playlist, userRole: member.role === 'EDITOR' ? 'editor' : 'viewer' })
    }
    for (const playlist of (own.data || []) as any[]) {
      byId.set(playlist.id, { ...playlist, userRole: 'owner' })
    }

    return NextResponse.json([...byId.values()].map(playlist => {
      const canManage = playlist.userRole !== 'viewer'
      const owner = playlist.User
      return {
        id: playlist.id,
        name: playlist.name,
        description: playlist.description,
        isPublic: playlist.isPublic,
        createdAt: playlist.createdAt,
        updatedAt: playlist.updatedAt,
        userRole: playlist.userRole,
        songsCount: playlist.PlaylistItem?.[0]?.count || 0,
        user: owner
          ? { id: owner.id, name: owner.name, image: owner.image, ...(owner.id === userId || session.user.role === 'ADMIN' ? { email: owner.email } : {}) }
          : null,
        members: canManage ? (playlist.PlaylistMember || []).map((member: any) => ({
          id: member.id,
          role: member.role === 'EDITOR' ? 'editor' : 'viewer',
          status: String(member.status).toLowerCase(),
          user: { email: member.userEmail }
        })) : []
      }
    }))
  } catch (error) {
    return errorResponse(error, 'USER_PLAYLISTS')
  }
});
