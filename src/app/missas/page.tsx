import { Metadata } from 'next';
import { getAuthenticatedUser } from '@/lib/clerk-auth';
import { redirect } from 'next/navigation';
import MassesPageClient from './page.client';
import { adminSupabase as supabase } from '@/lib/supabase-admin';
import { buildMetadata } from '@/lib/seo';
import { escapeLikePattern, findMembershipByEmail } from '@/lib/mass-collaboration';

export const metadata: Metadata = buildMetadata({
  title: 'Missas | Cantólico',
  description: 'Organiza as tuas missas com cânticos para cada momento litúrgico',
  path: '/missas',
  index: false,
});

const MASS_SELECT = `
  id,
  name,
  description,
  date,
  parish,
  celebrant,
  celebration,
  liturgicalColor,
  visibility,
  userId,
  createdAt,
  updatedAt,
  User!Mass_userId_fkey (
    id,
    name,
    image
  ),
  MassItem (
    id
  )
` as const;

async function getMasses(userId: number, userEmail: string) {
  // Owned masses
  const { data: ownedMasses, error } = await supabase
    .from('Mass')
    .select(MASS_SELECT)
    .eq('userId', userId)
    .order('date', { ascending: false, nullsFirst: false });

  if (error) {
    throw new Error(`Masses lookup failed: ${error.message}`);
  }

  // Masses where the user is an accepted collaborator
  const { data: memberships, error: membershipError } = await supabase
    .from('MassMember')
    .select('massId, userEmail, status')
    .ilike('userEmail', escapeLikePattern(userEmail));
  if (membershipError) {
    throw new Error(`Mass memberships lookup failed: ${membershipError.message}`);
  }

  const collaboratedIds = (memberships || [])
    .filter(membership => findMembershipByEmail([membership], userEmail)?.status === 'ACCEPTED')
    .map(m => m.massId)
    .filter(id => !(ownedMasses || []).some(m => m.id === id));

  let collaboratedMasses: typeof ownedMasses = [];
  if (collaboratedIds.length > 0) {
    const { data, error: collaboratedError } = await supabase
      .from('Mass')
      .select(MASS_SELECT)
      .in('id', collaboratedIds)
      .order('date', { ascending: false, nullsFirst: false });
    if (collaboratedError) {
      throw new Error(`Collaborative masses lookup failed: ${collaboratedError.message}`);
    }
    collaboratedMasses = data || [];
  }

  const allMasses = [...(ownedMasses || []), ...(collaboratedMasses || [])];

  return allMasses
    .map(mass => ({
      ...mass,
      user: (mass as any).User || null,
      _count: { items: ((mass as any).MassItem || []).length },
    }))
    .sort((a, b) => {
      if (!a.date && !b.date) return 0;
      if (!a.date) return 1;
      if (!b.date) return -1;
      return new Date(b.date).getTime() - new Date(a.date).getTime();
    });
}

export const dynamic = 'force-dynamic';

export default async function MassesPage() {
  const user = await getAuthenticatedUser();

  if (!user) {
    redirect('/sign-in?redirect_url=/missas');
  }

  const masses = await getMasses(user.supabaseUserId, user.email);

  return <MassesPageClient initialMasses={masses as any} />;
}
