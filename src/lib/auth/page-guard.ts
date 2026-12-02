import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';
import { getAuthenticatedUser } from '@/lib/clerk-auth';
import { hasRole, type UserRole } from './roles';

/** Server-side role check for layouts and pages. Redirects when not allowed. */
export async function requirePageRole(minimum: UserRole, path: string) {
  const { userId } = await auth();
  if (!userId) redirect(`/sign-in?redirect_url=${encodeURIComponent(path)}`);

  const user = await getAuthenticatedUser();
  if (!user || !hasRole(user.role, minimum)) redirect('/');
  return user;
}
