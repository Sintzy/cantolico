/** Server-only account lookups by email, in bulk. */
import { adminSupabase } from '@/lib/supabase-admin';
import { emailsMatch, escapeLikePattern } from '@/lib/mass-collaboration';
import { chunk } from '@/lib/postgrest';

export interface AccountSummary {
  id: number;
  name: string | null;
  email: string;
  image: string | null;
}

/** `emails` must be normalised. Only addresses not matched exactly are retried case-insensitively. */
export async function findUsersByEmails(emails: string[]): Promise<AccountSummary[]> {
  const unique = [...new Set(emails)];
  const users: AccountSummary[] = [];
  for (const group of chunk(unique, 100)) {
    const { data, error } = await adminSupabase.from('User').select('id, name, email, image').in('email', group);
    if (error) throw error;
    users.push(...((data || []) as AccountSummary[]));
  }
  // Accounts stored with mixed case are rare; look them up one by one.
  const missing = unique.filter((email) => !users.some((user) => emailsMatch(user.email, email))).slice(0, 25);
  const retried = await Promise.all(missing.map(async (email) => {
    const { data, error } = await adminSupabase
      .from('User').select('id, name, email, image').ilike('email', escapeLikePattern(email));
    if (error) throw error;
    return ((data || []) as AccountSummary[]).find((user) => emailsMatch(user.email, email));
  }));
  for (const user of retried) if (user) users.push(user);
  return users;
}
