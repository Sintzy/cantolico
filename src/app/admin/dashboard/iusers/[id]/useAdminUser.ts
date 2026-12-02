'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { ExecuteAction, UserData } from './types';

/** Dados de um utilizador e as ações de administração sobre ele. */
export function useAdminUser(userId: string) {
  const [data, setData] = useState<UserData | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setFailed(false);
      const res = await fetch(`/api/admin/users/${userId}/clerk-data`);
      if (!res.ok) throw new Error('Erro ao carregar dados');
      setData(await res.json());
    } catch (error) {
      console.error(error);
      setFailed(true);
      toast.error('Erro ao carregar dados do utilizador');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const execute: ExecuteAction = async (action, extra) => {
    try {
      setBusy(true);
      const res = await fetch(`/api/admin/users/${userId}/clerk-actions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extra }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Erro ao executar ação');
      toast.success(result.message || 'Ação executada com sucesso');
      if (result.warning) toast.warning(result.warning);
      // Depois de eliminado já não há nada para recarregar.
      if (action !== 'deleteUser') void load();
      return true;
    } catch (error) {
      console.error(error);
      toast.error(error instanceof Error ? error.message : 'Erro ao executar ação');
      return false;
    } finally {
      setBusy(false);
    }
  };

  return { data, loading, failed, busy, reload: load, execute };
}
