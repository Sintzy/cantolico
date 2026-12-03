'use client';

import { useState, useEffect } from 'react';
import { useSession } from '@/hooks/useClerkSession';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { confirmAction } from '@/components/ui/confirm';
import { ErrorState } from '@/components/ErrorState';
import { EditDialog, InviteForm, PersonRow, PillPicker, VisibilityPicker, fieldLabel, iconButton } from '@/components/EditDialog';
import {
  Mass,
  MassVisibility,
  LiturgicalColor,
  LITURGICAL_COLORS,
  LITURGICAL_COLOR_LABELS,
  LITURGICAL_MOMENTS,
  LITURGICAL_MOMENT_LABELS,
  LiturgicalMoment,
  getColorHex,
  toggleMassMomentVisibility,
} from '@/types/mass';
import { normalizeEmail } from '@/lib/mass-collaboration';

interface MassMember {
  id: string;
  userEmail: string;
  name?: string;
  status: 'PENDING' | 'ACCEPTED';
  role: 'OWNER' | 'EDITOR';
}

interface EditMassModalProps {
  mass: Mass & { isOwner: boolean };
  isOpen: boolean;
  onClose: () => void;
  onUpdate: (updatedMass: Partial<Mass>) => void;
  onDelete?: () => void;
}

export default function EditMassModal({ mass, isOpen, onClose, onUpdate, onDelete }: EditMassModalProps) {
  const { data: session } = useSession();
  const [loading, setLoading] = useState(false);
  const [inviting, setInviting] = useState(false);
  
  // Form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [parish, setParish] = useState('');
  const [celebrant, setCelebrant] = useState('');
  const [celebration, setCelebration] = useState('');
  const [liturgicalColor, setLiturgicalColor] = useState<LiturgicalColor | ''>('');
  const [visibility, setVisibility] = useState<MassVisibility>('PRIVATE');
  const [hiddenMoments, setHiddenMoments] = useState<LiturgicalMoment[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [members, setMembers] = useState<MassMember[]>([]);
  const [membersFailed, setMembersFailed] = useState(false);

  // Reset form when mass changes
  useEffect(() => {
    if (mass && isOpen) {
      setName(mass.name || '');
      setDescription(mass.description || '');
      setParish(mass.parish || '');
      setCelebrant(mass.celebrant || '');
      setCelebration(mass.celebration || '');
      setLiturgicalColor((mass.liturgicalColor as LiturgicalColor) || '');
      setVisibility(mass.visibility || 'PRIVATE');
      setHiddenMoments(mass.hiddenMoments || []);
      
      // Parse date and time
      if (mass.date) {
        const d = new Date(mass.date);
        setDate(d.toISOString().split('T')[0]);
        setTime(d.toTimeString().slice(0, 5));
      } else {
        setDate('');
        setTime('');
      }
      
      if (mass.isOwner || session?.user?.role === 'ADMIN') {
        fetchMembers();
      } else {
        setMembers([]);
      }
    }
  }, [mass?.id, isOpen, session?.user?.role]);

  const isOwner = mass?.isOwner || session?.user?.id === mass?.userId;
  const isAdmin = session?.user?.role === 'ADMIN';
  const canManageMembers = isOwner || isAdmin;
  const momentsWithSongs = new Set((mass.items || []).map((item) => item.moment));
  const visibleMomentCount = LITURGICAL_MOMENTS.length - hiddenMoments.length;

  if (!mass) {
    return null;
  }

  const fetchMembers = async () => {
    if (!mass?.id) return;

    setMembersFailed(false);
    try {
      const response = await fetch(`/api/masses/${mass.id}/members`);
      if (response.ok) {
        const data = await response.json();
        setMembers(data.members || []);
      } else {
        setMembersFailed(true);
      }
    } catch (error) {
      console.error('Error fetching members:', error);
      setMembersFailed(true);
    }
  };

  const handleSave = async () => {
    if (!mass?.id || !name.trim()) {
      toast.error('O nome da missa é obrigatório');
      return;
    }

    setLoading(true);
    try {
      // Combine date and time
      let dateTime = null;
      if (date) {
        dateTime = time 
          ? `${date}T${time}:00`
          : `${date}T10:00:00`;
      }

      const response = await fetch(`/api/masses/${mass.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          date: dateTime,
          parish: parish.trim() || null,
          celebrant: celebrant.trim() || null,
          celebration: celebration.trim() || null,
          liturgicalColor: liturgicalColor || null,
          visibility,
          hiddenMoments,
        }),
      });

      if (response.ok) {
        const updatedMass = await response.json();
        toast.success('Missa atualizada com sucesso!');
        onUpdate(updatedMass);
        onClose();
      } else {
        const error = await response.json();
        toast.error(error.error || 'Erro ao atualizar missa');
      }
    } catch (error) {
      console.error('Error updating mass:', error);
      toast.error('Erro ao atualizar missa');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!mass?.id || !(await confirmAction({
      title: 'Apagar missa?',
      description: 'Tens a certeza que queres apagar esta missa? Esta ação não pode ser desfeita.',
      confirmText: 'Apagar',
      destructive: true,
    }))) return;

    setLoading(true);
    try {
      const response = await fetch(`/api/masses/${mass.id}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        toast.success('Missa apagada com sucesso!');
        onDelete?.();
        onClose();
      } else {
        const error = await response.json();
        toast.error(error.error || 'Erro ao apagar missa');
      }
    } catch (error) {
      console.error('Error deleting mass:', error);
      toast.error('Erro ao apagar missa');
    } finally {
      setLoading(false);
    }
  };

  const handleInvite = async () => {
    if (!inviteEmail.trim() || !mass?.id) return;

    const email = normalizeEmail(inviteEmail);
    if (!email) {
      toast.error('Introduz um email válido');
      return;
    }

    setInviting(true);
    try {
      const response = await fetch(`/api/masses/${mass.id}/invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      if (response.ok) {
        toast.success('Convite enviado com sucesso!');
        setInviteEmail('');
        fetchMembers();
      } else {
        const error = await response.json();
        toast.error(error.error || 'Erro ao enviar convite');
      }
    } catch (error) {
      console.error('Error inviting member:', error);
      toast.error('Erro ao enviar convite');
    } finally {
      setInviting(false);
    }
  };

  const handleRemoveMember = async (memberId: string, memberStatus: string) => {
    if (!mass?.id) return;

    const confirmMessage = memberStatus === 'PENDING' 
      ? 'Tens a certeza que queres cancelar este convite?'
      : 'Tens a certeza que queres remover este membro?';
    
    if (!(await confirmAction({
      title: memberStatus === 'PENDING' ? 'Cancelar convite?' : 'Remover membro?',
      description: confirmMessage,
      confirmText: memberStatus === 'PENDING' ? 'Cancelar convite' : 'Remover',
      cancelText: 'Voltar',
      destructive: true,
    }))) return;

    try {
      const response = await fetch(`/api/masses/${mass.id}/members/${memberId}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        const message = memberStatus === 'PENDING' ? 'Convite cancelado' : 'Membro removido';
        toast.success(`${message} com sucesso!`);
        fetchMembers();
      } else {
        const error = await response.json();
        toast.error(error.error || 'Erro ao remover');
      }
    } catch (error) {
      console.error('Error removing member:', error);
      toast.error('Erro ao remover');
    }
  };

  const toggleHiddenMoment = (moment: LiturgicalMoment) => {
    setHiddenMoments((current) => toggleMassMomentVisibility(current, moment, mass.items || []));
  };

  const details = (
    <>
      <div>
        <label htmlFor="name" className={fieldLabel}>Nome da missa</label>
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} className="h-11" placeholder="Ex.: 1.º Domingo do Advento" />
      </div>
      <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-3">
        <div>
          <label htmlFor="date" className={fieldLabel}>Data</label>
          <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11" />
        </div>
        <div>
          <label htmlFor="time" className={fieldLabel}>Hora</label>
          <Input id="time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-11" />
        </div>
      </div>
      <div>
        <label htmlFor="celebration" className={fieldLabel}>Celebração</label>
        <Input id="celebration" value={celebration} onChange={(e) => setCelebration(e.target.value)} className="h-11" placeholder="Ex.: Solenidade da Imaculada Conceição" />
      </div>
      <PillPicker
        label="Cor litúrgica"
        name="liturgical-color"
        value={liturgicalColor || 'NONE'}
        onChange={(value) => setLiturgicalColor(value === 'NONE' ? '' : value as LiturgicalColor)}
        options={[{ value: 'NONE', label: 'Nenhuma' }, ...LITURGICAL_COLORS.map((color) => ({ value: color, label: LITURGICAL_COLOR_LABELS[color].replace(/ \(.*\)$/, ''), color: getColorHex(color) }))]}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="parish" className={fieldLabel}>Paróquia ou local</label>
          <Input id="parish" value={parish} onChange={(e) => setParish(e.target.value)} className="h-11" placeholder="Ex.: Paróquia de São João" />
        </div>
        <div>
          <label htmlFor="celebrant" className={fieldLabel}>Celebrante</label>
          <Input id="celebrant" value={celebrant} onChange={(e) => setCelebrant(e.target.value)} className="h-11" placeholder="Ex.: Padre António" />
        </div>
      </div>
      <div>
        <label htmlFor="description" className={fieldLabel}>Notas</label>
        <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Opcional" rows={3} />
      </div>
      <VisibilityPicker
        value={visibility}
        onChange={setVisibility}
        disabled={!(isOwner || isAdmin)}
        hints={{ PRIVATE: 'Só tu e os editores.', NOT_LISTED: 'Quem tiver o link também pode ver.', PUBLIC: 'Todos podem ver e duplicar.' }}
      />
    </>
  );

  const moments = (
    <>
      <p className="text-sm text-stone-500">{visibleMomentCount} de {LITURGICAL_MOMENTS.length} momentos aparecem na missa. Os que têm cânticos ficam sempre visíveis.</p>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {LITURGICAL_MOMENTS.map((moment) => {
          const hasSongs = momentsWithSongs.has(moment);
          return (
            <label key={moment} className={`flex min-h-11 items-center gap-3 rounded-lg px-2 text-sm ${hasSongs ? 'text-stone-500' : 'cursor-pointer text-stone-800 hover:bg-stone-50'}`}>
              <Checkbox checked={!hiddenMoments.includes(moment)} disabled={hasSongs} onCheckedChange={() => toggleHiddenMoment(moment)} />
              <span className="flex-1">{LITURGICAL_MOMENT_LABELS[moment]}</span>
              {hasSongs && <span className="text-xs text-stone-400">com cânticos</span>}
            </label>
          );
        })}
      </div>
    </>
  );

  const team = (
    <>
      <InviteForm value={inviteEmail} onChange={setInviteEmail} onSubmit={handleInvite} busy={inviting} hint="Quem aceitar pode preparar a missa contigo." />
      {membersFailed ? (
        <ErrorState title="Não foi possível carregar os membros" className="py-6" onRetry={() => void fetchMembers()} />
      ) : members.length === 0 ? (
        <p className="py-8 text-center text-sm text-stone-500">Ainda não há membros.</p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {members.map((member) => {
            const pending = member.status === 'PENDING';
            return (
              <PersonRow
                key={member.id}
                name={member.name || member.userEmail}
                pending={pending}
                detail={pending ? 'Convite por aceitar' : member.role === 'OWNER' ? 'Organizador' : 'Editor'}
              >
                {member.role !== 'OWNER' && (
                  <button type="button" aria-label={pending ? 'Cancelar convite' : 'Remover membro'} title={pending ? 'Cancelar convite' : 'Remover membro'} onClick={() => handleRemoveMember(member.id, member.status)} className={iconButton}>
                    <X className="h-4 w-4" />
                  </button>
                )}
              </PersonRow>
            );
          })}
        </ul>
      )}
    </>
  );

  return (
    <EditDialog
      open={isOpen}
      onClose={onClose}
      eyebrow="Editar missa"
      title={mass.name}
      tabs={[
        { id: 'details', label: 'Celebração', content: details },
        { id: 'moments', label: 'Momentos', content: moments },
        ...(canManageMembers ? [{ id: 'team', label: members.length ? `Equipa (${members.length})` : 'Equipa', content: team }] : []),
      ]}
      onSave={handleSave}
      saving={loading}
      canSave={Boolean(name.trim())}
      onDelete={isOwner || isAdmin ? handleDelete : undefined}
      deleteLabel="Apagar missa"
    />
  );
}
