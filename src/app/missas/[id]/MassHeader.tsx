'use client';

import { Calendar, Church, Copy, Download, Edit, Eye, Globe, Lock, MoreVertical, Music, Trash2, User } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatMassDate, formatMassTime, getColorHex, getMassVisibilityLabel, LiturgicalColor, Mass, MassVisibility } from '@/types/mass';

const VISIBILITY_ICONS: Partial<Record<MassVisibility, typeof Lock>> = { PUBLIC: Globe, PRIVATE: Lock, NOT_LISTED: Eye };

const PILL = 'flex items-center gap-1 border-stone-200 bg-stone-50 text-xs text-stone-600';

function MassSummary({ mass }: { mass: Mass }) {
  const VisibilityIcon = VISIBILITY_ICONS[mass.visibility] ?? Lock;
  const details = [
    mass.date && { icon: Calendar, text: [formatMassDate(mass.date), formatMassTime(mass.date)].filter(Boolean).join(' · ') },
    mass.parish && { icon: Church, text: mass.parish },
    mass.celebrant && { icon: User, text: mass.celebrant },
  ].filter(Boolean) as { icon: typeof Lock; text: string }[];

  return (
    <div className="space-y-3">
      {mass.liturgicalColor && (
        <div aria-hidden="true" className="h-1 w-12 rounded-full" style={{ backgroundColor: getColorHex(mass.liturgicalColor as LiturgicalColor) }} />
      )}
      {mass.celebration && <p className="text-base">{mass.celebration}</p>}
      {mass.description && <p>{mass.description}</p>}
      <div className="flex flex-wrap gap-2">
        <Badge variant="outline" className={PILL}>BETA</Badge>
        <Badge variant="outline" className={PILL}>
          <VisibilityIcon className="h-3 w-3" aria-hidden="true" /> {getMassVisibilityLabel(mass.visibility)}
        </Badge>
        <Badge variant="outline" className={PILL}>
          <Music className="h-3 w-3" aria-hidden="true" /> {mass._count?.items || 0} músicas
        </Badge>
        {mass.user && <Badge variant="outline" className={PILL}>por {mass.user.name || 'Utilizador'}</Badge>}
      </div>
      {details.length > 0 && (
        <ul className="flex flex-wrap gap-4 text-xs">
          {details.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-1.5">
              <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface MassHeaderProps {
  mass: Mass;
  /** Rehearsal and celebration entry points. */
  perform: React.ReactNode;
  canEdit: boolean;
  canDelete: boolean;
  deleting: boolean;
  onExport: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function MassHeader({ mass, perform, canEdit, canDelete, deleting, onExport, onEdit, onDuplicate, onDelete }: MassHeaderProps) {
  return (
    <PageHeader
      eyebrow="Planificação Litúrgica"
      title={mass.name}
      back={{ href: '/missas', label: 'Missas' }}
      description={<MassSummary mass={mass} />}
      actions={
        <>
          {perform}
          <Button type="button" variant="outline" className="h-11 gap-1.5 border-stone-200 text-stone-700" onClick={onExport}>
            <Download className="h-4 w-4" aria-hidden="true" /> Exportar
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="icon" className="h-11 w-11 border-stone-200 text-stone-600" aria-label="Opções da missa">
                <MoreVertical className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {canEdit && (
                <>
                  <DropdownMenuItem onClick={onEdit}>
                    <Edit className="mr-2 h-4 w-4" aria-hidden="true" /> Editar detalhes
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem onClick={onDuplicate}>
                <Copy className="mr-2 h-4 w-4" aria-hidden="true" /> Duplicar
              </DropdownMenuItem>
              {canDelete && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={onDelete} disabled={deleting} className="text-red-600 focus:text-red-600">
                    <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" /> Apagar
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    />
  );
}
