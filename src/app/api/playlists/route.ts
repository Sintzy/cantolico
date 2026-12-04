import { NextRequest, NextResponse } from 'next/server';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { logCriticalAction } from '@/lib/api/request-log';
import { randomUUID } from 'crypto';
import { requireEmailVerification } from '@/lib/email';
import { invitePlaylistMember } from '@/lib/data/playlists';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { parseInviteEmails, parseVisibility, type Visibility } from '@/lib/request-validation';
import { parseOptionalText, ValidationError } from '@/lib/song-payload';
import { getVisibilityFlags } from '@/types/playlist';
import { extractUserContext, logUserCreate } from '@/lib/logging-helpers';
import { canCreatePlaylist, premiumRequiredResponse } from '@/lib/premium';
import { withRoute } from '@/lib/api/route';

export const POST = withRoute({
  auth: 'user',
  audit: { action: 'playlist_create', description: 'Criação de nova playlist' },
}, async (request: NextRequest, _context: unknown, session) => {
  const limited = await enforceRateLimit(RATE_LIMITS.playlistCreate, `user:${session.user.id}`);
  if (limited) return limited as NextResponse;

  let name: string;
  let description: string | null;
  let visibility: Visibility;
  let memberEmails: string[];
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') throw new ValidationError('Pedido inválido');
    name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) throw new ValidationError('Nome da playlist é obrigatório');
    if (name.length > 100) throw new ValidationError('Nome da playlist deve ter no máximo 100 caracteres');
    description = parseOptionalText(body.description, 'Descrição', 500);
    visibility = parseVisibility(body.visibility ?? 'PRIVATE');
    memberEmails = parseInviteEmails(body.memberEmails, session.user.email);
  } catch (error) {
    if (error instanceof ValidationError) return NextResponse.json({ error: error.message }, { status: 400 });
    throw error;
  }

  const emailVerificationResult = await requireEmailVerification(session.user.id);
  if (!emailVerificationResult.success) {
    return NextResponse.json({ error: emailVerificationResult.error }, { status: 403 });
  }

  const createGate = await canCreatePlaylist(session.user.id);
  if (!createGate.allowed) {
    return premiumRequiredResponse(
      'unlimited_playlists',
      `O plano gratuito permite criar até ${createGate.limit} playlists.`
    );
  }

  if (memberEmails.length) {
    const inviteLimited = await enforceRateLimit(RATE_LIMITS.invite, `user:${session.user.id}`, memberEmails.length);
    if (inviteLimited) return inviteLimited as NextResponse;
  }

  const { data: playlist, error } = await supabase
    .from('Playlist')
    .insert({
      id: randomUUID(),
      name,
      description,
      isPublic: getVisibilityFlags(visibility).isPublic,
      visibility,
      userId: session.user.id
    })
    .select(`
      id,
      name,
      description,
      isPublic,
      visibility,
      userId,
      createdAt,
      updatedAt,
      User!Playlist_userId_fkey (
        id,
        name,
        image
      )
    `)
    .single();

  if (error || !playlist) {
    throw new Error(`Supabase error: ${error?.message}`);
  }

  logUserCreate(extractUserContext(request, session), {
    action: 'create_playlist',
    resource: 'playlist',
    resourceId: playlist.id,
    method: request.method,
    path: '/api/playlists',
    newValue: { id: playlist.id, visibility },
    metadata: { invites: memberEmails.length },
  });

  let failedInvites = 0;
  for (const email of memberEmails) {
    const outcome = await invitePlaylistMember({ playlist, email, inviter: session.user });
    if (!outcome.ok) failedInvites += 1;
  }

  logCriticalAction('playlist_create', `Playlist criada: ${playlist.name}`, {
    playlistId: playlist.id,
    playlistName: playlist.name,
    isPublic: playlist.isPublic,
    hasDescription: !!playlist.description
  }, session, request);

  return NextResponse.json(
    { ...playlist, user: playlist.User || null, _count: { items: 0 }, failedInvites },
    { status: 201 }
  );
});
