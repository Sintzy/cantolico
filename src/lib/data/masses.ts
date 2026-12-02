/** Server-only mass permissions that need the membership rows. */
import { adminSupabase } from '@/lib/supabase-admin';
import { canEditMass, findMembershipByEmail } from '@/lib/mass-collaboration';
import { isOwnerOrAdmin } from '@/lib/auth/roles';

export type MassViewer = { id: number; email?: string; role: string } | null | undefined;

/** Whether `viewer` may add, change or remove songs. False when the mass does not exist. */
export async function canEditMassById(massId: string, viewer: NonNullable<MassViewer>): Promise<boolean> {
  const { data: mass } = await adminSupabase.from('Mass').select('userId').eq('id', massId).single();
  if (!mass) return false;

  const { data: memberships, error } = await adminSupabase
    .from('MassMember').select('userEmail, role, status').eq('massId', massId);
  if (error) return false;
  return canEditMass(mass.userId, viewer.id, viewer.role, findMembershipByEmail(memberships, viewer.email));
}

/** Private masses are for the owner, administrators and ACCEPTED members. Fails closed. */
export async function canViewMass(
  massId: string,
  mass: { visibility: string | null; userId: number },
  viewer: MassViewer,
): Promise<boolean> {
  if (mass.visibility !== 'PRIVATE' || (viewer && isOwnerOrAdmin(mass.userId, viewer))) return true;
  const { data: memberships, error } = await adminSupabase
    .from('MassMember').select('userEmail, status').eq('massId', massId);
  if (error) return false;
  return findMembershipByEmail(memberships, viewer?.email)?.status === 'ACCEPTED';
}
