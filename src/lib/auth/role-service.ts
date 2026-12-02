/** Role changes: Clerk first (authoritative), then the database mirror. */
import { countOtherAdmins, loadManagedUser, mirrorRole } from './admins';
import { mergeClerkMetadata } from './clerk-api';
import { checkRoleChange, hasRole, parseRole, type Actor } from './roles';
import { ServiceError } from './service-error';

export interface RoleChangeResult {
  oldRole: string;
  newRole: string;
  targetName: string | null;
  targetEmail: string | null;
  warning?: string;
}

export async function changeUserRole(actor: Actor, targetId: number, newRole: unknown): Promise<RoleChangeResult> {
  const target = await loadManagedUser(targetId);
  const demotesAdmin = hasRole(target.role, 'ADMIN') && !hasRole(newRole, 'ADMIN');
  const violation = checkRoleChange({
    actor,
    target,
    newRole,
    otherAdmins: demotesAdmin ? await countOtherAdmins(target.id) : 1,
  });
  if (violation) throw new ServiceError(violation.message, violation.status);
  const role = parseRole(newRole)!;

  if (target.clerkUserId) {
    try {
      await mergeClerkMetadata(target.clerkUserId, { publicMetadata: { role, supabaseUserId: target.id } });
    } catch (error) {
      console.error('[ROLE] Clerk update failed:', error instanceof Error ? error.message : 'unknown error');
      throw new ServiceError('Não foi possível atualizar a role no Clerk. Nada foi alterado.', 502);
    }
  }

  const mirrored = await mirrorRole(target.id, role);
  if (!mirrored && !target.clerkUserId) throw new ServiceError('Erro ao atualizar role do utilizador', 500);

  return {
    oldRole: target.role,
    newRole: role,
    targetName: target.name,
    targetEmail: target.email,
    warning: !target.clerkUserId
      ? 'Conta sem utilizador Clerk: apenas a base de dados foi atualizada.'
      : mirrored ? undefined : 'Role atualizada no Clerk, mas a cópia na base de dados falhou.',
  };
}
