/** Server-only playlist access rules and invitations. */
import { randomUUID } from 'node:crypto';
import { adminSupabase } from '@/lib/supabase-admin';
import { createPlaylistInviteEmailTemplate, sendEmail } from '@/lib/email';
import { issueInviteToken } from '@/lib/invite-store';
import { findMembershipByEmail, normalizeEmail, type MassMembership } from '@/lib/mass-collaboration';
import { isSafeId, isUniqueViolation } from '@/lib/postgrest';
import { MAX_MEMBERS_PER_RESOURCE } from '@/lib/request-validation';

export type PlaylistViewer = { id?: number; email?: string; role?: string } | null | undefined;

export interface PlaylistRecord {
  id: string;
  name: string;
  description: string | null;
  isPublic: boolean | null;
  visibility: 'PUBLIC' | 'PRIVATE' | 'NOT_LISTED' | null;
  userId: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * The single source of playlist permissions. Only an ACCEPTED membership counts.
 * Returns null when the playlist does not exist.
 */
export async function getPlaylistAccess(playlistId: string, viewer: PlaylistViewer) {
  if (!isSafeId(playlistId)) return null;
  const { data, error } = await adminSupabase
    .from('Playlist')
    .select('id, name, description, isPublic, visibility, userId, createdAt, updatedAt')
    .eq('id', playlistId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const playlist = data as PlaylistRecord;

  const isOwner = Boolean(viewer?.id) && viewer!.id === playlist.userId;
  const isAdmin = viewer?.role === 'ADMIN';
  let membership: (MassMembership & { id: string }) | null = null;
  if (!isOwner && viewer?.email) {
    // Filtered in memory: older rows may differ in casing.
    const { data: members, error: membersError } = await adminSupabase
      .from('PlaylistMember').select('id, userEmail, role, status').eq('playlistId', playlistId);
    if (membersError) throw membersError;
    membership = findMembershipByEmail(members as Array<MassMembership & { id: string }>, viewer.email);
  }
  const isMember = membership?.status === 'ACCEPTED';
  const visibility = playlist.visibility || (playlist.isPublic ? 'PUBLIC' : 'PRIVATE');

  return {
    playlist,
    visibility,
    isOwner,
    isAdmin,
    isMember,
    canView: visibility !== 'PRIVATE' || isOwner || isAdmin || isMember,
    canEdit: isOwner || isAdmin || (isMember && membership?.role === 'EDITOR'),
    canManage: isOwner || isAdmin,
  };
}

export type InviteOutcome =
  | { ok: true; memberId: string }
  | { ok: false; status: 400 | 500; error: string };

/**
 * Invites any valid address, with or without an account (no account lookup is
 * revealed). A pending invitation is replaced; the row is removed if the email
 * cannot be sent.
 */
export async function invitePlaylistMember(args: {
  playlist: { id: string; name: string; description: string | null };
  email: string;
  inviter: { id: number; name?: string; email?: string };
}): Promise<InviteOutcome> {
  const email = normalizeEmail(args.email);
  if (!email) return { ok: false, status: 400, error: 'Email válido é obrigatório' };
  if (email === normalizeEmail(args.inviter.email)) return { ok: false, status: 400, error: 'Não podes convidar-te a ti próprio' };

  const { data: members, error: membersError } = await adminSupabase
    .from('PlaylistMember').select('id, userEmail, status').eq('playlistId', args.playlist.id);
  if (membersError) return { ok: false, status: 500, error: 'Erro ao verificar colaboradores' };
  const existing = findMembershipByEmail(members as Array<MassMembership & { id: string }>, email);
  if (existing?.status === 'ACCEPTED') return { ok: false, status: 400, error: 'Este utilizador já é membro da playlist' };
  if (!existing && (members?.length || 0) >= MAX_MEMBERS_PER_RESOURCE) {
    return { ok: false, status: 400, error: `Uma playlist pode ter no máximo ${MAX_MEMBERS_PER_RESOURCE} colaboradores` };
  }
  if (existing) {
    const { error } = await adminSupabase.from('PlaylistMember').delete().eq('id', existing.id);
    if (error) return { ok: false, status: 500, error: 'Erro ao remover convite anterior' };
  }

  const { data: invite, error: insertError } = await adminSupabase
    .from('PlaylistMember')
    .insert({
      id: randomUUID(),
      playlistId: args.playlist.id,
      userEmail: email,
      role: 'EDITOR',
      status: 'PENDING',
      invitedBy: args.inviter.id,
      invitedAt: new Date().toISOString(),
    })
    .select('id')
    .single();
  if (insertError || !invite) {
    if (isUniqueViolation(insertError)) return { ok: false, status: 400, error: 'Já existe um convite para este email' };
    console.error('[PLAYLIST_INVITE] insert failed', { code: insertError?.code });
    return { ok: false, status: 500, error: 'Erro ao criar convite' };
  }

  try {
    const token = await issueInviteToken('PlaylistMember', invite.id);
    const { data: account } = await adminSupabase.from('User').select('name').eq('email', email).maybeSingle();
    const sent = await sendEmail({
      type: 'playlist_invite',
      to: email,
      subject: `🎵 Convite para colaborar na playlist "${args.playlist.name}"`,
      html: createPlaylistInviteEmailTemplate(
        account?.name || email, args.playlist.name, args.playlist.description,
        args.inviter.name || 'Um utilizador', token, args.playlist.id,
      ),
    });
    if (!sent.success) throw new Error('Email not sent');
  } catch {
    await adminSupabase.from('PlaylistMember').delete().eq('id', invite.id);
    return { ok: false, status: 500, error: 'Erro ao enviar email de convite' };
  }
  return { ok: true, memberId: invite.id };
}
