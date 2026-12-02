import { NextRequest, NextResponse } from 'next/server';
import { withAdminProtection } from '@/lib/enhanced-api-protection';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { parseUserId } from '@/lib/auth/admins';
import { fetchClerkUser, listClerkSessions } from '@/lib/auth/clerk-api';
import { errorResponse } from '@/lib/auth/http';

export const GET = withAdminProtection<any>(async (
  _request: NextRequest,
  _session,
  { params }: { params: Promise<{ id: string }> }
) => {
  try {
    const id = parseUserId((await params).id);

    const { data, error } = await supabase
      .from('User')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw new Error(`User lookup failed: ${error.message}`);
    if (!data) return NextResponse.json({ error: 'Utilizador não encontrado' }, { status: 404 });

    const { passwordHash: _passwordHash, ...user } = data as Record<string, any>;

    // Se não tem clerkUserId, retornar apenas dados do Supabase
    if (!user.clerkUserId) {
      return NextResponse.json({
        supabase: user,
        clerk: null,
        sessions: [],
        isLinked: false,
      });
    }

    const [clerkUser, clerkSessions] = await Promise.all([
      fetchClerkUser(user.clerkUserId) as Promise<any>,
      listClerkSessions(user.clerkUserId).catch(() => []),
    ]);

    const count = (table: string, column: string) =>
      supabase.from(table).select('*', { count: 'exact', head: true }).eq(column, id);

    const [songs, playlists, stars, submissions, moderation] = await Promise.all([
      count('SongVersion', 'createdById'),
      count('Playlist', 'userId'),
      count('Star', 'userId'),
      count('SongSubmission', 'submitterId'),
      supabase.from('UserModeration').select('*').eq('userId', id).order('moderatedAt', { ascending: false }).limit(100),
    ]);

    return NextResponse.json({
      supabase: {
        ...user,
        stats: {
          songs: songs.count || 0,
          playlists: playlists.count || 0,
          stars: stars.count || 0,
          submissions: submissions.count || 0,
        },
        moderationHistory: moderation.data || [],
      },
      clerk: clerkUser ? {
        id: clerkUser.id,
        firstName: clerkUser.first_name,
        lastName: clerkUser.last_name,
        imageUrl: clerkUser.image_url,
        profileImageUrl: clerkUser.profile_image_url,
        hasImage: clerkUser.has_image,
        primaryEmailAddress: clerkUser.email_addresses?.find((e: any) => e.id === clerkUser.primary_email_address_id),
        emailAddresses: clerkUser.email_addresses,
        primaryPhoneNumber: clerkUser.phone_numbers?.find((p: any) => p.id === clerkUser.primary_phone_number_id),
        phoneNumbers: clerkUser.phone_numbers,
        externalAccounts: clerkUser.external_accounts,
        publicMetadata: clerkUser.public_metadata,
        privateMetadata: clerkUser.private_metadata,
        unsafeMetadata: clerkUser.unsafe_metadata,
        lastSignInAt: clerkUser.last_sign_in_at,
        lastActiveAt: clerkUser.last_active_at,
        createdAt: clerkUser.created_at,
        updatedAt: clerkUser.updated_at,
        banned: clerkUser.banned,
        locked: clerkUser.locked,
        twoFactorEnabled: clerkUser.two_factor_enabled,
        totpEnabled: clerkUser.totp_enabled,
        backupCodeEnabled: clerkUser.backup_code_enabled,
        passwordEnabled: clerkUser.password_enabled,
        createOrganizationEnabled: clerkUser.create_organization_enabled,
        deleteSelfEnabled: clerkUser.delete_self_enabled,
      } : null,
      sessions: clerkSessions.map((s: any) => ({
        id: s.id,
        status: s.status,
        lastActiveAt: s.last_active_at,
        expireAt: s.expire_at,
        abandonAt: s.abandon_at,
        clientId: s.client_id,
        createdAt: s.created_at,
        updatedAt: s.updated_at,
      })),
      isLinked: true,
    });
  } catch (error) {
    return errorResponse(error, 'CLERK_DATA', 'Erro ao carregar dados do utilizador');
  }
}, {
  requiredRole: 'ADMIN',
  logAction: 'admin_user_detail_view',
  actionDescription: 'Visualização detalhada de utilizador',
});
