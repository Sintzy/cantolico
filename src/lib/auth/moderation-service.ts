/**
 * The single moderation path (warn, suspend, ban, lift).
 * Clerk is authoritative and written first; the database keeps the mirror and history.
 */
import { adminSupabase } from '@/lib/supabase-admin';
import { countOtherAdmins, loadManagedUser, type ManagedUser } from './admins';
import { mergeClerkMetadata, setClerkBan } from './clerk-api';
import { moderationMetadataPatch, suspensionExpiry } from './moderation-state';
import { checkModeration, hasRole, type Actor, type ModerationAction } from './roles';
import { ServiceError } from './service-error';

export interface ModerationRequest {
  actor: Actor;
  targetId: number;
  action: ModerationAction;
  reason?: string;
  moderatorNote?: string | null;
  durationDays?: number;
  ipAddress?: string | null;
}

export interface ModerationResult {
  target: ManagedUser;
  expiresAt: string | null;
  warnings: string[];
}

const STATUS_FOR = { WARNING: 'WARNING', SUSPENSION: 'SUSPENDED', BAN: 'BANNED', LIFT: 'ACTIVE' } as const;

export async function moderateUser(request: ModerationRequest): Promise<ModerationResult> {
  const { actor, action } = request;
  const target = await loadManagedUser(request.targetId);

  const violation = checkModeration({ actor, target, action, currentStatus: target.moderation.status });
  if (violation) throw new ServiceError(violation.message, violation.status);

  // Only a super admin reaches this for an admin target; never remove the last one.
  if ((action === 'BAN' || action === 'SUSPENSION') && hasRole(target.role, 'ADMIN') && await countOtherAdmins(target.id) < 1) {
    throw new ServiceError('Não é possível restringir o último administrador', 409);
  }

  const expiresAt = action === 'SUSPENSION' ? suspensionExpiry(request.durationDays) : null;
  const patch = moderationMetadataPatch(action, target.moderation, expiresAt);
  const warnings: string[] = [];

  if (!target.clerkUserId) {
    throw new ServiceError('Utilizador não está ligado ao Clerk; a moderação não pode ser aplicada.', 409);
  }

  if (patch) {
    try {
      // When lifting, remove the Clerk ban before clearing the metadata, so a
      // partial failure leaves the account restricted rather than open.
      if (action === 'LIFT') await setClerkBan(target.clerkUserId, false);
      if (action === 'SUSPENSION' && target.moderation.status === 'BANNED') await setClerkBan(target.clerkUserId, false);
      await mergeClerkMetadata(target.clerkUserId, { publicMetadata: patch });
      if (action === 'BAN') await setClerkBan(target.clerkUserId, true);
    } catch (error) {
      console.error('[MODERATION] Clerk update failed:', error instanceof Error ? error.message : 'unknown error');
      throw new ServiceError('Não foi possível aplicar a moderação no Clerk. Tenta novamente.', 502);
    }
  }

  const now = new Date().toISOString();
  const status = STATUS_FOR[action];
  const reason = action === 'LIFT' ? 'Moderação removida pelo administrador' : request.reason ?? '';
  const note = action === 'LIFT' ? 'Moderação removida' : request.moderatorNote || null;

  // `patch === null`: a warning to a restricted account is recorded in the history only.
  if (patch) {
    const { error } = action === 'LIFT'
      ? await adminSupabase.rpc('remove_user_moderation', { user_id: target.id, admin_id: actor.id })
      : await adminSupabase.rpc('apply_user_moderation', {
          user_id: target.id,
          new_status: status,
          new_type: action,
          new_reason: reason,
          new_moderator_note: note,
          admin_id: actor.id,
          expires_at: expiresAt,
          ip_address: request.ipAddress ?? 'unknown',
        });
    if (error) {
      console.error('[MODERATION] Database mirror failed:', { userId: target.id, code: error.code });
      warnings.push('Aplicado no Clerk, mas o registo na base de dados falhou.');
    }
  }

  const { error: historyError } = await adminSupabase.from('ModerationHistory').insert({
    userId: target.id,
    status,
    type: action === 'LIFT' ? null : action,
    reason,
    moderatorNote: note,
    moderatedById: actor.id,
    moderatedAt: now,
    expiresAt,
  });
  if (historyError) {
    console.error('[MODERATION] History insert failed:', { userId: target.id, code: historyError.code });
    warnings.push('O histórico de moderação não foi registado.');
  }

  return { target, expiresAt, warnings };
}
