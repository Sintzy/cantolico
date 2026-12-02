'use client';

import { useState } from 'react';
import { Ban } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface BanDialogProps {
  busy: boolean;
  triggerClassName: string;
  onBan: (reason: string) => void;
}

export function BanDialog({ busy, triggerClassName, onBan }: BanDialogProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');

  const confirm = () => {
    onBan(reason);
    setOpen(false);
    setReason('');
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className={triggerClassName}>
          <Ban className="h-4 w-4" aria-hidden="true" /> Banir utilizador
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Banir utilizador</DialogTitle>
          <DialogDescription>O utilizador não poderá aceder ao sistema após ser banido.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-2">
          <Label htmlFor="ban-reason">Motivo do ban</Label>
          <Textarea id="ban-reason" value={reason} onChange={event => setReason(event.target.value)} placeholder="Descreve o motivo do ban..." />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" className="h-11" onClick={() => setOpen(false)}>Cancelar</Button>
          <Button type="button" variant="destructive" className="h-11" onClick={confirm} disabled={busy}>Banir</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
