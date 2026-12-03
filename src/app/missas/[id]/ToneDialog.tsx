'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatKeyLabel, transposeKey } from '@/lib/music';
import type { MassItem } from '@/types/mass';
import { getItemOriginalKey } from './itemKey';

interface ToneDialogProps {
  item: MassItem | null;
  saving: boolean;
  onClose: () => void;
  onSave: (itemId: string, transpose: number) => void;
}

export function ToneDialog({ item, saving, onClose, onSave }: ToneDialogProps) {
  const close = () => {
    if (!saving) onClose();
  };

  return (
    <Dialog open={!!item} onOpenChange={open => !open && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Mudar tom da música</DialogTitle>
          <DialogDescription>Define a transposição desta música apenas nesta missa.</DialogDescription>
        </DialogHeader>
        {item && <ToneForm key={item.id} item={item} saving={saving} onCancel={close} onSave={onSave} />}
      </DialogContent>
    </Dialog>
  );
}

function ToneForm({ item, saving, onCancel, onSave }: { item: MassItem; saving: boolean; onCancel: () => void; onSave: ToneDialogProps['onSave'] }) {
  const [transpose, setTranspose] = useState(item.transpose || 0);
  const originalKey = getItemOriginalKey(item);

  return (
    <>
      <div className="space-y-4">
        <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
          <p className="text-sm font-medium text-stone-900">{item.song?.title || 'Música desconhecida'}</p>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div>
              <dt className="uppercase tracking-widest text-stone-500">Original</dt>
              <dd className="font-semibold text-stone-800">{formatKeyLabel(originalKey)}</dd>
            </div>
            <div>
              <dt className="uppercase tracking-widest text-stone-500">Nesta missa</dt>
              <dd className="font-semibold text-rose-700">{formatKeyLabel(transposeKey(originalKey, transpose))}</dd>
            </div>
          </dl>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-stone-500">Transposição</p>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="icon" className="h-11 w-11" aria-label="Descer meio tom" onClick={() => setTranspose(value => value - 1)}>−</Button>
            <output className="flex-1 select-none text-center text-lg font-bold text-stone-900" aria-label="Meios tons de transposição">
              {transpose >= 0 ? `+${transpose}` : transpose}
            </output>
            <Button type="button" variant="outline" size="icon" className="h-11 w-11" aria-label="Subir meio tom" onClick={() => setTranspose(value => value + 1)}>+</Button>
          </div>
          <Button type="button" variant="ghost" className="mt-2 h-11 w-full text-stone-500" onClick={() => setTranspose(0)} disabled={transpose === 0}>
            Repor tom original
          </Button>
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" className="h-11 border-stone-200 text-stone-700" onClick={onCancel}>Cancelar</Button>
        <Button type="button" className="h-11 bg-rose-700 text-white hover:bg-rose-800" onClick={() => onSave(item.id, transpose)} disabled={saving}>
          {saving ? 'A guardar...' : 'Guardar tom'}
        </Button>
      </DialogFooter>
    </>
  );
}
