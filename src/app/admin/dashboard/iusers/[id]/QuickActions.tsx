'use client';

import { useState } from 'react';
import { CheckCircle, LogOut, Mail, Trash2 } from 'lucide-react';
import { Panel } from '@/components/admin/Panel';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { BanDialog } from './BanDialog';
import type { ExecuteAction } from './types';

const ACTION = 'h-11 w-full justify-start';
const DANGER = `${ACTION} text-red-700 hover:bg-red-50 hover:text-red-800`;

interface QuickActionsProps {
  email: string;
  banned: boolean;
  linked: boolean;
  busy: boolean;
  execute: ExecuteAction;
  onDeleted: () => void;
}

export function QuickActions({ email, banned, linked, busy, execute, onDeleted }: QuickActionsProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const deleteUser = async () => {
    if (await execute('deleteUser')) onDeleted();
  };

  return (
    <Panel title="Ações rápidas">
      <div className="space-y-2">
        <Button asChild variant="outline" className={ACTION}>
          <a href={`mailto:${email}`}>
            <Mail className="h-4 w-4" aria-hidden="true" /> Enviar email
          </a>
        </Button>

        {banned ? (
          <Button type="button" variant="outline" className={`${ACTION} text-green-700 hover:text-green-800`} onClick={() => execute('unban')} disabled={busy}>
            <CheckCircle className="h-4 w-4" aria-hidden="true" /> Remover ban
          </Button>
        ) : (
          <BanDialog busy={busy} triggerClassName={DANGER} onBan={reason => execute('ban', { reason })} />
        )}

        <Button type="button" variant="outline" className={ACTION} onClick={() => execute('revokeAllSessions')} disabled={busy || !linked}>
          <LogOut className="h-4 w-4" aria-hidden="true" /> Terminar todas as sessões
        </Button>

        <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
          <AlertDialogTrigger asChild>
            <Button type="button" variant="outline" className={DANGER} disabled={busy}>
              <Trash2 className="h-4 w-4" aria-hidden="true" /> Eliminar utilizador
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Eliminar utilizador?</AlertDialogTitle>
              <AlertDialogDescription>
                Esta ação é irreversível. O utilizador será eliminado do Clerk e os seus dados serão anonimizados no sistema.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="h-11">Cancelar</AlertDialogCancel>
              <AlertDialogAction className="h-11 bg-red-600 text-white hover:bg-red-700" onClick={deleteUser}>
                Eliminar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Panel>
  );
}
