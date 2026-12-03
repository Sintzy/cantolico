'use client';

import { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { confirmAction } from '@/components/ui/confirm';
import { ErrorState } from '@/components/ErrorState';
import { EditDialog, InviteForm, PersonRow, VisibilityPicker, fieldLabel, iconButton, type Visibility } from '@/components/EditDialog';

interface PlaylistMember {
  id: string;
  userEmail?: string;
  email?: string;
  name?: string;
  role: 'owner' | 'editor' | 'EDITOR' | 'OWNER';
  status: 'accepted' | 'pending' | 'ACCEPTED' | 'PENDING';
  invitedAt?: string;
  joinedAt?: string;
  acceptedAt?: string;
  user?: {
    id: number;
    name: string;
    email: string;
    image?: string;
  };
}

interface PlaylistEditModalProps {
  playlist: any;
  isOpen: boolean;
  onClose: () => void;
  onUpdate: () => void;
  /** Called instead of onUpdate after the playlist is deleted. */
  onDelete?: () => void;
}

function PlaylistEditModal({ playlist, isOpen, onClose, onUpdate, onDelete }: PlaylistEditModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [resending, setResending] = useState<string | null>(null);
  
  // Form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('PRIVATE');
  const [inviteEmail, setInviteEmail] = useState('');
  const [members, setMembers] = useState<PlaylistMember[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersFailed, setMembersFailed] = useState(false);

  // Reset form when playlist changes
  useEffect(() => {
    if (playlist && isOpen) {
      setName(playlist.name || '');
      setDescription(playlist.description || '');
      setVisibility(playlist.visibility || 'PRIVATE');
      fetchMembers();
    }
  }, [playlist?.id, isOpen]);

  if (!playlist) {
    return null;
  }

  const fetchMembers = async () => {
    if (!playlist?.id) return;

    setMembersLoading(true);
    setMembersFailed(false);
    try {
      const response = await fetch(`/api/playlists/${playlist.id}/members`);
      if (response.ok) {
        const data = await response.json();
        // A API retorna diretamente o array de membros
        setMembers(Array.isArray(data) ? data : []);
      } else {
        setMembersFailed(true);
      }
    } catch (error) {
      console.error('Error fetching members:', error);
      setMembersFailed(true);
    } finally {
      setMembersLoading(false);
    }
  };

  const handleSave = async () => {
    if (!playlist?.id || !name.trim()) {
      toast.error('Nome da playlist é obrigatório');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(`/api/playlists/${playlist.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          isPublic: visibility === 'PUBLIC',
          isNotListed: visibility === 'NOT_LISTED',
          isPrivate: visibility === 'PRIVATE'
        }),
      });

      if (response.ok) {
        toast.success('Playlist atualizada com sucesso!');
        onUpdate();
        onClose();
      } else {
        const error = await response.json();
        toast.error(error.error || 'Erro ao atualizar playlist');
      }
    } catch (error) {
      console.error('Error updating playlist:', error);
      toast.error('Erro ao atualizar playlist');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!playlist?.id || !(await confirmAction({
      title: 'Apagar playlist?',
      description: 'Tem certeza que deseja apagar esta playlist?',
      confirmText: 'Apagar',
      destructive: true,
    }))) return;

    setLoading(true);
    try {
      const response = await fetch(`/api/playlists/${playlist.id}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        toast.success('Playlist apagada com sucesso!');
        (onDelete ?? onUpdate)();
        onClose();
      } else {
        const error = await response.json();
        toast.error(error.error || 'Erro ao apagar playlist');
      }
    } catch (error) {
      console.error('Error deleting playlist:', error);
      toast.error('Erro ao apagar playlist');
    } finally {
      setLoading(false);
    }
  };

  const handleInvite = async () => {
    if (!inviteEmail.trim() || !playlist?.id) return;

    // Verificar se o email já foi convidado
    const existingMember = members.find(m => 
      (m.userEmail || m.email)?.toLowerCase() === inviteEmail.trim().toLowerCase()
    );
    
    setInviting(true);
    
    // Se já existe um convite, fazer revoke primeiro
    if (existingMember && (existingMember.status === 'pending' || existingMember.status === 'PENDING')) {
      try {
        console.log(`Revoking existing invite for member ${existingMember.id}`);
        const revokeResponse = await fetch(`/api/playlists/${playlist.id}/members?memberId=${existingMember.id}`, {
          method: 'DELETE'
        });
        
        if (!revokeResponse.ok) {
          const revokeError = await revokeResponse.json();
          console.error('Revoke failed:', revokeError);
          toast.error('Erro ao revogar convite anterior');
          setInviting(false);
          return;
        }
        
        console.log('Previous invite revoked successfully');
        toast.success('Convite anterior revogado. Enviando novo convite...');
        
        // Aguardar um pouco para garantir que a base de dados foi atualizada
        await new Promise(resolve => setTimeout(resolve, 500));
        
      } catch (error) {
        console.error('Error revoking previous invite:', error);
        toast.error('Erro ao revogar convite anterior');
        setInviting(false);
        return;
      }
    } else if (existingMember && (existingMember.status === 'accepted' || existingMember.status === 'ACCEPTED')) {
      toast.error('Este utilizador já é colaborador da playlist');
      setInviting(false);
      return;
    }

    try {
      console.log(`Sending new invite to ${inviteEmail.trim()}`);
      const response = await fetch(`/api/playlists/${playlist.id}/invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail.trim() }),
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
    if (!playlist?.id) return;

    const isPending = memberStatus === 'PENDING' || memberStatus === 'pending';
    const confirmMessage = isPending 
      ? 'Tem certeza que deseja cancelar este convite?'
      : 'Tem certeza que deseja remover este membro?';
    
    if (!(await confirmAction({
      title: isPending ? 'Cancelar convite?' : 'Remover membro?',
      description: confirmMessage,
      confirmText: isPending ? 'Cancelar convite' : 'Remover',
      cancelText: 'Voltar',
      destructive: true,
    }))) return;

    try {
      const endpoint = isPending
        ? `/api/playlists/${playlist.id}/invites/${memberId}`
        : `/api/playlists/${playlist.id}/members/${memberId}`;

      const response = await fetch(endpoint, {
        method: 'DELETE',
      });

      if (response.ok) {
        const message = isPending ? 'Convite cancelado' : 'Membro removido';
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

  const handleResendInvite = async (memberId: string, memberEmail: string) => {
    if (!playlist?.id) return;

    setResending(memberId);
    try {
      const response = await fetch(`/api/playlists/${playlist.id}/invite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: memberEmail }),
      });

      if (response.ok) {
        toast.success('Convite reenviado com sucesso!');
        fetchMembers();
      } else {
        const error = await response.json();
        toast.error(error.error || 'Erro ao reenviar convite');
      }
    } catch (error) {
      console.error('Error resending invite:', error);
      toast.error('Erro ao reenviar convite');
    } finally {
      setResending(null);
    }
  };

  const isAccepted = (member: PlaylistMember) => member.status.toUpperCase() === 'ACCEPTED';
  const isOwnerRole = (member: PlaylistMember) => member.role.toUpperCase() === 'OWNER';
  const memberName = (member: PlaylistMember) => member.user?.name || member.name || member.email || member.userEmail || 'Utilizador';
  // People who accepted first.
  const ordered = [...members].sort((a, b) => Number(isAccepted(b)) - Number(isAccepted(a)));

  const details = (
    <>
      <div>
        <label htmlFor="name" className={fieldLabel}>Nome</label>
        <Input id="name" value={name} onChange={(e) => setName(e.target.value)} className="h-11" placeholder="Nome da playlist" />
      </div>
      <div>
        <label htmlFor="description" className={fieldLabel}>Descrição</label>
        <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Opcional" rows={3} />
      </div>
      <VisibilityPicker
        value={visibility}
        onChange={setVisibility}
        hints={{ PRIVATE: 'Só tu e os colaboradores.', NOT_LISTED: 'Quem tiver o link também pode ver.', PUBLIC: 'Aparece nas playlists públicas.' }}
      />
    </>
  );

  const team = (
    <>
      <InviteForm value={inviteEmail} onChange={setInviteEmail} onSubmit={handleInvite} busy={inviting} hint="Quem aceitar pode adicionar e remover cânticos." />
      {membersLoading ? (
        <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-stone-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> A carregar…</p>
      ) : membersFailed ? (
        <ErrorState title="Não foi possível carregar os colaboradores" className="py-6" onRetry={() => void fetchMembers()} />
      ) : ordered.length === 0 ? (
        <p className="py-8 text-center text-sm text-stone-500">Ainda não há colaboradores.</p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {ordered.map((member) => {
            const accepted = isAccepted(member);
            return (
              <PersonRow
                key={member.id}
                name={memberName(member)}
                image={member.user?.image}
                pending={!accepted}
                detail={!accepted ? 'Convite por aceitar' : isOwnerRole(member) ? 'Proprietário' : 'Editor'}
              >
                {!accepted && (
                  <button type="button" aria-label="Reenviar convite" title="Reenviar convite" onClick={() => handleResendInvite(member.id, member.userEmail || member.email || '')} disabled={resending === member.id} className={iconButton}>
                    {resending === member.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  </button>
                )}
                {(!accepted || !isOwnerRole(member)) && (
                  <button type="button" aria-label={accepted ? 'Remover colaborador' : 'Cancelar convite'} title={accepted ? 'Remover colaborador' : 'Cancelar convite'} onClick={() => handleRemoveMember(member.id, member.status)} className={iconButton}>
                    {accepted ? <Trash2 className="h-4 w-4" /> : <X className="h-4 w-4" />}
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
      eyebrow="Editar playlist"
      title={playlist.name}
      tabs={[
        { id: 'details', label: 'Detalhes', content: details },
        { id: 'team', label: members.length ? `Colaboradores (${members.length})` : 'Colaboradores', content: team },
      ]}
      onSave={handleSave}
      saving={saving || loading}
      canSave={Boolean(name.trim())}
      onDelete={handleDelete}
      deleteLabel="Apagar playlist"
    />
  );
}

export { PlaylistEditModal };
export default PlaylistEditModal;
