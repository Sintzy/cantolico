import { redirect } from 'next/navigation';
import { auth } from '@clerk/nextjs/server';
import { getAuthenticatedUser } from '@/lib/clerk-auth';
import { hasRole, type UserRole } from './roles';

/**
 * The signed-in person's account. Visitors are sent to sign in; `null` means they
 * are signed in but have no account here, for the page to explain.
 */
export async function getPageUser(path: string) {
  const { userId } = await auth();
  if (!userId) redirect(`/sign-in?redirect_url=${encodeURIComponent(path)}`);
  return getAuthenticatedUser();
}

/** Server-side role check for layouts and pages. Redirects when not allowed. */
export async function requirePageRole(minimum: UserRole, path: string) {
  const user = await getPageUser(path);
  if (!user || !hasRole(user.role, minimum)) redirect('/');
  return user;
}
