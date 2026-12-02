/** Server-only: invitation rows shared by playlists (`PlaylistMember`) and masses (`MassMember`). */
import { adminSupabase } from '@/lib/supabase-admin';
import { createInviteToken, inviteTokenMatches, isInviteExpired, parseInviteToken } from '@/lib/invite-tokens';
import { emailsMatch } from '@/lib/mass-collaboration';
import { isMissingColumn } from '@/lib/postgrest';

export type InviteTable = 'PlaylistMember' | 'MassMember';

/** Creates the emailed token and stores its hash when the column exists. */
export async function issueInviteToken(table: InviteTable, memberId: string): Promise<string> {
  const { token, hash } = createInviteToken(memberId);
  const { error } = await adminSupabase.from(table).update({ inviteTokenHash: hash }).eq('id', memberId);
  if (error && !isMissingColumn(error)) {
    console.error('[INVITE] could not store token hash', { table, code: error.code });
    throw new Error('Could not store invite token');
  }
  return token;
}

type InviteLookup =
  | { ok: true; member: any; token: string }
  | { ok: false; status: 400 | 403 | 404 | 500; code: 'invalid_token' | 'email_mismatch' | 'expired_token' | 'server_error'; error: string };

/** Resolves a token for the signed-in address. Nothing is revealed to other accounts. */
export async function loadInvite(table: InviteTable, rawToken: unknown, email: string | undefined): Promise<InviteLookup> {
  const parsed = parseInviteToken(rawToken);
  const invalid = { ok: false, status: 404, code: 'invalid_token', error: 'Convite não encontrado' } as const;
  if (!parsed) return invalid;
  const { data: member, error } = await adminSupabase.from(table).select('*').eq('id', parsed.memberId).maybeSingle();
  if (error) {
    console.error('[INVITE] lookup failed', { table, code: error.code });
    return { ok: false, status: 500, code: 'server_error', error: 'Erro interno do servidor' };
  }
  if (!member || !inviteTokenMatches(parsed.token, member.inviteTokenHash)) return invalid;
  if (!emailsMatch(email, member.userEmail)) {
    return { ok: false, status: 403, code: 'email_mismatch', error: 'Este convite foi enviado para outro email' };
  }
  if (member.status === 'PENDING' && isInviteExpired(member.invitedAt)) {
    return { ok: false, status: 400, code: 'expired_token', error: 'Convite expirado' };
  }
  const { inviteTokenHash: _hash, ...safeMember } = member;
  return { ok: true, member: safeMember, token: parsed.token };
}

/** Moves a PENDING invitation to ACCEPTED; false when it was no longer pending. */
export async function markInviteAccepted(table: InviteTable, memberId: string): Promise<boolean> {
  const { data, error } = await adminSupabase
    .from(table)
    .update({ status: 'ACCEPTED', acceptedAt: new Date().toISOString() })
    .eq('id', memberId)
    .eq('status', 'PENDING')
    .select('id');
  if (error) throw error;
  return Boolean(data?.length);
}
