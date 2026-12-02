'use client';

import { useState } from 'react';
import { ChevronDown, ChevronUp, Plus } from 'lucide-react';
import { LITURGICAL_MOMENT_LABELS, LiturgicalMoment, MassItem } from '@/types/mass';
import { MassSongRow } from './MassSongRow';

interface MomentSectionProps {
  moment: LiturgicalMoment;
  items: MassItem[];
  massId: string;
  canEdit: boolean;
  onAdd: () => void;
  onChangeTone: (item: MassItem) => void;
  onRemove: (itemId: string) => void;
}

export function MomentSection({ moment, items, massId, canEdit, onAdd, onChangeTone, onRemove }: MomentSectionProps) {
  const [expanded, setExpanded] = useState(true);
  const label = LITURGICAL_MOMENT_LABELS[moment];
  const Chevron = expanded ? ChevronUp : ChevronDown;

  return (
    <section className={`overflow-hidden rounded-xl border border-stone-200 bg-white ${items.length === 0 && canEdit ? 'border-dashed' : ''}`}>
      <div className="flex items-center justify-between gap-2 pr-3 transition-colors hover:bg-stone-50">
        <h2 className="min-w-0 flex-1">
          <button type="button" aria-expanded={expanded} className="flex min-h-12 w-full items-center gap-2 px-4 text-left text-sm font-medium text-stone-900" onClick={() => setExpanded(!expanded)}>
            <Chevron className="h-4 w-4 text-stone-400" aria-hidden="true" />
            {label}
            {items.length > 0 && (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-stone-100 px-1.5 text-xs text-stone-600">{items.length}</span>
            )}
          </button>
        </h2>
        {canEdit && (
          <button type="button" onClick={onAdd} aria-label={`Adicionar música a ${label}`} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-stone-200 px-3 text-xs text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900">
            <Plus className="h-3 w-3" aria-hidden="true" /> Adicionar
          </button>
        )}
      </div>

      {expanded && items.length > 0 && (
        <ul className="divide-y divide-stone-100 border-t border-stone-100">
          {items.map((item, index) => (
            <MassSongRow
              key={item.id}
              item={item}
              position={index + 1}
              massId={massId}
              canEdit={canEdit}
              onChangeTone={() => onChangeTone(item)}
              onRemove={() => onRemove(item.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
