'use client';

import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export function ImportFromClerkDialog({ onImported }: { onImported: () => void }) {
  const [open, setOpen] = useState(false);
  const [clerkId, setClerkId] = useState('');
  const [syncing, setSyncing] = useState(false);

  const sync = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!clerkId.trim() || syncing) return;
    setSyncing(true);
    try {
      const res = await fetch('/api/admin/users/sync-from-clerk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clerkUserId: clerkId.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Erro ao sincronizar utilizador');
        return;
      }
      toast.success(data.action === 'created' ? `Utilizador criado: ${data.email}` : `Utilizador atualizado: ${data.email}`);
      if (data.warning) toast.warning(data.warning);
      setOpen(false);
      setClerkId('');
      onImported();
    } catch {
      toast.error('Erro de rede ao sincronizar');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-11">
          <UserPlus className="h-4 w-4" aria-hidden="true" /> Importar do Clerk
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Importar utilizador do Clerk</DialogTitle>
          <DialogDescription>
            Cola o Clerk User ID (começa por <code className="rounded bg-stone-100 px-1 text-xs">user_</code>).
            O utilizador será criado no Cantólico e a metadata do Clerk será atualizada.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={sync} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="clerkUserId">Clerk User ID</Label>
            <Input id="clerkUserId" className="h-11" placeholder="user_xxxxxxxxxxxxxxxxxx" value={clerkId} onChange={event => setClerkId(event.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="h-11" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button type="submit" className="h-11 bg-rose-700 text-white hover:bg-rose-800" disabled={syncing || !clerkId.trim()}>
              {syncing ? 'A sincronizar...' : 'Sincronizar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
