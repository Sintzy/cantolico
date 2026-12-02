/**
 * Role hierarchy and the authorisation rules for managing other accounts.
 * Pure module: no I/O, so it can be unit tested and used from the proxy.
 */

export const USER_ROLES = ['USER', 'TRUSTED', 'REVIEWER', 'ADMIN', 'SUPER_ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

/** Roles the application may assign. SUPER_ADMIN is only granted from the Clerk dashboard. */
export const ASSIGNABLE_ROLES = ['USER', 'TRUSTED', 'REVIEWER', 'ADMIN'] as const;

const RANK: Record<UserRole, number> = {
  USER: 0,
  TRUSTED: 1,
  REVIEWER: 2,
  ADMIN: 3,
  SUPER_ADMIN: 4,
};

export function parseRole(value: unknown): UserRole | null {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value)
    ? (value as UserRole)
    : null;
}

export function isAssignableRole(value: unknown): value is (typeof ASSIGNABLE_ROLES)[number] {
  return typeof value === 'string' && (ASSIGNABLE_ROLES as readonly string[]).includes(value);
}

/** True when `role` is at least `minimum`. Unknown roles have no privileges. */
export function hasRole(role: unknown, minimum: UserRole): boolean {
  const parsed = parseRole(role);
  return parsed !== null && RANK[parsed] >= RANK[minimum];
}

/** Resource rule shared by playlists and masses: the owner, or an administrator. */
export function isOwnerOrAdmin(ownerId: number, user: { id: number; role: string }): boolean {
  return user.id === ownerId || hasRole(user.role, 'ADMIN');
}

/**
 * The role exposed on sessions. SUPER_ADMIN is presented as ADMIN so that every
 * `role === 'ADMIN'` check grants it the same access; the real role stays
 * available as `actualRole` for the few rules that tell them apart.
 */
export function toAccessRole(role: UserRole): UserRole {
  return role === 'SUPER_ADMIN' ? 'ADMIN' : role;
}

export type ClerkRoleLookup = { ok: true; role: unknown } | { ok: false };

/**
 * Clerk is authoritative.
 * - Clerk answered: its role wins. The database mirror is only used for legacy
 *   accounts that have no role at all in Clerk metadata.
 * - Clerk unreachable: trust a role claim in the signed session token; without
 *   one, never grant privileges from the (possibly stale) database mirror.
 */
export function resolveRole(input: {
  clerk: ClerkRoleLookup;
  claimRole?: unknown;
  dbRole?: unknown;
}): UserRole {
  if (input.clerk.ok) {
    if (input.clerk.role !== undefined && input.clerk.role !== null) {
      return parseRole(input.clerk.role) ?? 'USER';
    }
    return parseRole(input.dbRole) ?? 'USER';
  }

  const claimed = parseRole(input.claimRole);
  if (claimed) return claimed;

  const mirrored = parseRole(input.dbRole) ?? 'USER';
  return hasRole(mirrored, 'REVIEWER') ? 'USER' : mirrored;
}

export interface Actor {
  id: number;
  /** The real role (SUPER_ADMIN is not collapsed). */
  role: UserRole;
}

export interface RuleViolation {
  status: 400 | 403 | 409;
  message: string;
}

const deny = (status: RuleViolation['status'], message: string): RuleViolation => ({ status, message });

export function checkRoleChange(input: {
  actor: Actor;
  target: Actor;
  newRole: unknown;
  /** Administrators other than the target. */
  otherAdmins: number;
}): RuleViolation | null {
  const { actor, target, newRole, otherAdmins } = input;
  if (!isAssignableRole(newRole)) return deny(400, 'Role inválida');
  if (!hasRole(actor.role, 'ADMIN')) return deny(403, 'Acesso negado');
  if (actor.id === target.id) return deny(403, 'Não podes alterar a tua própria role');
  if (target.role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
    return deny(403, 'Apenas um super administrador pode alterar outro super administrador');
  }
  if (hasRole(target.role, 'ADMIN') && !hasRole(newRole, 'ADMIN') && otherAdmins < 1) {
    return deny(409, 'Não é possível despromover o último administrador');
  }
  return null;
}

export type ModerationAction = 'WARNING' | 'SUSPENSION' | 'BAN' | 'LIFT';
export type ModerationStatus = 'ACTIVE' | 'WARNING' | 'SUSPENDED' | 'BANNED';

export function checkModeration(input: {
  actor: Actor;
  target: Actor;
  action: ModerationAction;
  currentStatus: ModerationStatus;
}): RuleViolation | null {
  const { actor, target, action, currentStatus } = input;
  if (!hasRole(actor.role, 'REVIEWER')) return deny(403, 'Acesso negado');
  if (actor.id === target.id) return deny(403, 'Não podes moderar a tua própria conta');
  if (target.role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN') {
    return deny(403, 'Não é possível moderar um super administrador');
  }

  if (!hasRole(actor.role, 'ADMIN')) {
    if (hasRole(target.role, 'ADMIN')) return deny(403, 'Revisores não podem moderar administradores');
    if (action === 'SUSPENSION' || action === 'BAN') {
      return deny(403, 'Revisores podem apenas dar avisos. Ações mais severas requerem um administrador.');
    }
    if (action === 'LIFT' && (currentStatus === 'BANNED' || currentStatus === 'SUSPENDED')) {
      return deny(403, 'Apenas administradores podem levantar banimentos ou suspensões');
    }
    return null;
  }

  if ((action === 'SUSPENSION' || action === 'BAN') && hasRole(target.role, 'ADMIN') && actor.role !== 'SUPER_ADMIN') {
    return deny(403, 'Retira primeiro o papel de administrador antes de suspender ou banir esta conta');
  }
  return null;
}

export function checkAccountDeletion(input: {
  actor: Actor;
  target: Actor;
  /** Administrators other than the target. */
  otherAdmins: number;
}): RuleViolation | null {
  const { actor, target, otherAdmins } = input;
  if (actor.id !== target.id) {
    if (!hasRole(actor.role, 'ADMIN')) {
      return deny(403, 'Acesso negado. Apenas administradores podem eliminar contas de outros utilizadores.');
    }
    if (hasRole(target.role, 'ADMIN') && actor.role !== 'SUPER_ADMIN') {
      return deny(403, 'Não é possível eliminar contas de outros administradores.');
    }
  }
  if (hasRole(target.role, 'ADMIN') && otherAdmins < 1) {
    return deny(409, 'Não é possível eliminar a conta do último administrador.');
  }
  return null;
}
