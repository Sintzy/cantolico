'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/hooks/useClerkSession';

/** Redireciona quem não é administrador. A proteção real é feita no servidor. */
export function useRequireAdmin() {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === 'loading') return;
    if (!session || session.user.role !== 'ADMIN') router.push('/');
  }, [session, status, router]);

  return { session, status };
}
