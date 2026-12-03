'use client';

import { useState, useEffect } from 'react';
import { useSession } from '@/hooks/useClerkSession';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, Globe, Lock, Plus, EyeOff, Mail, X, Check, ListMusic } from 'lucide-react';
import { toast } from 'sonner';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { trackEvent } from '@/lib/umami';

interface CreatePlaylistForm {
  name: string;
  description: string;
  visibility: 'PUBLIC' | 'PRIVATE' | 'NOT_LISTED';
  memberEmails: string[];
}

export default function CreatePlaylistPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [form, setForm] = useState<CreatePlaylistForm>({
    name: '',
    description: '',
    visibility: 'PRIVATE',
    memberEmails: []
  });
  const [newMemberEmail, setNewMemberEmail] = useState('');

  useEffect(() => {
    trackEvent('playlist_create_page_view');
  }, []);

  // Verificar autenticação
  useEffect(() => {
    if (status === "loading") return;

    if (!session) {
      router.push("/sign-in");
      return;
    }
  }, [session, status, router]);

  const handleAddMemberEmail = () => {
    const email = newMemberEmail.trim();
    if (!email) return;

    // Validação básica de email
    if (!email.includes('@') || !email.includes('.')) {
      toast.error('Por favor, insira um email válido');
      return;
    }

    // Verificar se já existe
    if (form.memberEmails.includes(email)) {
      toast.error('Este email já foi adicionado');
      return;
    }

    // Verificar se não é o próprio email
    if (session?.user?.email === email) {
      toast.error('Não podes adicionar o teu próprio email');
      return;
    }

    setForm(prev => ({
      ...prev,
      memberEmails: [...prev.memberEmails, email]
    }));
    trackEvent('playlist_member_email_added', { visibility: form.visibility });
    setNewMemberEmail('');
    toast.success('Email adicionado com sucesso');
  };

  const handleRemoveMemberEmail = (emailToRemove: string) => {
    setForm(prev => ({
      ...prev,
      memberEmails: prev.memberEmails.filter(email => email !== emailToRemove)
    }));
    trackEvent('playlist_member_email_removed', { visibility: form.visibility });
    toast.success('Email removido');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    trackEvent('playlist_create_attempt', { visibility: form.visibility, members: form.memberEmails.length });

    if (!form.name.trim()) {
      toast.error('O nome da playlist é obrigatório');
      return;
    }

    if (form.name.trim().length < 3) {
      toast.error('O nome da playlist deve ter pelo menos 3 caracteres');
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch('/api/playlists', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: form.name.trim(),
          description: form.description.trim() || undefined,
          visibility: form.visibility,
          memberEmails: form.memberEmails
        }),
      });

      if (response.ok) {
        const newPlaylist = await response.json();
        trackEvent('playlist_create_success', { visibility: form.visibility, members: form.memberEmails.length });
        toast.success('Playlist criada com sucesso!');
        router.push(`/playlists/${newPlaylist.id}`);
      } else {
        const error = await response.json();
        trackEvent('playlist_create_failed', { visibility: form.visibility, reason: error.error || 'request_failed' });
        toast.error(error.error || 'Erro ao criar playlist');
      }
    } catch (error) {
      console.error('Error creating playlist:', error);
      trackEvent('playlist_create_failed', { visibility: form.visibility, reason: 'network_error' });
      toast.error('Erro de conexão ao criar playlist');
    } finally {
      setIsLoading(false);
    }
  };

  // Loading state
  if (status !== "authenticated") {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center space-y-6">
          <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-rose-500 to-orange-400 shadow-lg flex items-center justify-center mx-auto animate-pulse">
            <ListMusic className="h-8 w-8 text-white" />
          </div>
          <div className="space-y-2">
            <h3 className="text-xl font-semibold text-stone-900"><span className="sr-only">A carregar...</span><span aria-hidden data-nosnippet>A carregar...</span></h3>
            <p className="text-stone-500">A verificar a tua autenticação</p>
          </div>
        </div>
      </div>
    );
  }

  // Não autenticado
  if (!session) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-xl border border-stone-200 bg-white overflow-hidden shadow-lg">
          <div className="flex flex-col items-center justify-center py-12 px-6">
            <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-rose-500 to-orange-400 shadow-lg flex items-center justify-center mb-6">
              <ListMusic className="h-8 w-8 text-white" />
            </div>
            <h3 className="text-2xl font-bold mb-3 text-center text-stone-900">Autenticação Necessária</h3>
            <p className="text-stone-500 text-center mb-6 leading-relaxed">
              Para criares e personalizares as tuas próprias playlists, precisas de estar autenticado na tua conta.
            </p>
            <Button asChild size="lg" className="bg-stone-900 hover:bg-rose-700 transition-colors text-white">
              <Link href="/sign-in">
                <Plus className="h-4 w-4 mr-2" />
                Fazer Login
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full min-h-screen bg-white">
      {/* Header */}
      <div className="border-b border-stone-100 bg-white pt-20 pb-8">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 md:px-8">
          <Link
            href="/playlists"
            className="inline-flex items-center gap-1.5 text-sm text-stone-500 hover:text-stone-900 transition-colors mb-6"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Playlists
          </Link>
          <div className="flex items-center gap-3 mb-3">
            <span className="text-rose-700 text-sm">✝</span>
            <span className="h-px w-6 bg-stone-300" />
            <span className="text-xs font-medium tracking-[0.18em] text-stone-500 uppercase">Nova Playlist</span>
          </div>
          <h1 className="font-display text-4xl text-stone-900 leading-tight">Criar Playlist</h1>
        </div>
      </div>

      {/* Form */}
      <div className="max-w-2xl mx-auto px-4 sm:px-6 md:px-8 py-8 md:py-12">
        <form onSubmit={handleSubmit}>
          <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
            <div className="px-6 py-5 border-b border-stone-100 bg-stone-50/50">
              <h2 className="text-sm font-semibold text-stone-900">Detalhes da Playlist</h2>
              <p className="text-xs text-stone-500 mt-0.5">Preenche as informações sobre a tua coleção</p>
            </div>
            <div className="px-6 py-6 space-y-5">

              {/* Nome da playlist */}
              <div className="space-y-1.5">
                <Label htmlFor="name" className="text-stone-700 text-sm font-medium">
                  Nome da playlist
                </Label>
                <Input
                  id="name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="As minhas favoritas"
                  maxLength={100}
                  required
                  className="border-stone-200 bg-white rounded-lg text-stone-900 focus:border-stone-400 focus-visible:ring-0 placeholder:text-stone-500"
                />
              </div>

              {/* Descrição */}
              <div className="space-y-1.5">
                <Label htmlFor="description" className="text-stone-700 text-sm font-medium">
                  Descrição <span className="text-stone-500 font-normal">(opcional)</span>
                </Label>
                <Textarea
                  id="description"
                  value={form.description}
                  onChange={(e) => setForm(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Uma breve descrição da playlist..."
                  className="min-h-[80px] resize-none border-stone-200 bg-white rounded-lg text-stone-900 focus:border-stone-400 focus-visible:ring-0 placeholder:text-stone-500"
                  maxLength={500}
                />
              </div>

              <div className="h-px bg-stone-100" />

              {/* Privacidade */}
              <div className="space-y-3">
                <Label className="text-stone-700 text-sm font-medium">Privacidade</Label>

                <div className="grid gap-2.5">
                  {[
                    { value: 'PRIVATE', label: 'Privada', icon: Lock, desc: 'Só tu e convidados' },
                    { value: 'NOT_LISTED', label: 'Não listada', icon: EyeOff, desc: 'Visível com link' },
                    { value: 'PUBLIC', label: 'Pública', icon: Globe, desc: 'Visível para todos' }
                  ].map((option) => {
                    const Icon = option.icon;
                    const isSelected = form.visibility === option.value;

                    return (
                      <div
                        key={option.value}
                        onClick={() => setForm(prev => ({ ...prev, visibility: option.value as 'PUBLIC' | 'PRIVATE' | 'NOT_LISTED' }))}
                        className={cn(
                          "flex items-center gap-3 p-3 border rounded-lg cursor-pointer transition-colors",
                          isSelected
                            ? "border-rose-200 bg-rose-50/60"
                            : "border-stone-200 hover:bg-stone-50"
                        )}
                      >
                        <Icon className={cn(
                          "h-4 w-4",
                          isSelected ? "text-rose-700" : "text-stone-500"
                        )} />
                        <div className="flex-1">
                          <div className={cn(
                            "font-medium text-sm",
                            isSelected ? "text-rose-700" : "text-stone-900"
                          )}>
                            {option.label}
                          </div>
                          <div className="text-xs text-stone-500">
                            {option.desc}
                          </div>
                        </div>
                        {isSelected && (
                          <Check className="h-4 w-4 text-rose-700" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Membros colaboradores */}
              {form.visibility !== 'PUBLIC' && (
                <>
                  <div className="h-px bg-stone-100" />

                  <div className="space-y-3">
                    <div>
                      <Label className="text-stone-700 text-sm font-medium">
                        Colaboradores <span className="text-stone-500 font-normal">(opcional)</span>
                      </Label>
                      <p className="text-xs text-stone-500 mt-1">
                        Adiciona pessoas que podem editar esta playlist
                      </p>
                    </div>

                    <div className="flex gap-2">
                      <Input aria-label="Email do colaborador"
                        type="email"
                        value={newMemberEmail}
                        onChange={(e) => setNewMemberEmail(e.target.value)}
                        placeholder="email@exemplo.com"
                        className="text-sm border-stone-200 bg-white rounded-lg text-stone-900 focus:border-stone-400 focus-visible:ring-0 placeholder:text-stone-500"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddMemberEmail();
                          }
                        }}
                      />
                      <Button aria-label="Adicionar colaborador"
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleAddMemberEmail}
                        disabled={!newMemberEmail.trim()}
                        className="border-stone-200 text-stone-600 hover:text-stone-900 hover:bg-stone-50"
                      >
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>

                    {form.memberEmails.length > 0 && (
                      <div className="space-y-2">
                        {form.memberEmails.map((email, index) => (
                          <div
                            key={index}
                            className="flex items-center justify-between px-3 py-2 bg-stone-100 rounded-md"
                          >
                            <div className="flex items-center gap-2">
                              <Mail className="h-3 w-3 text-stone-400" />
                              <span className="text-sm text-stone-900">{email}</span>
                              <Badge variant="secondary" className="text-xs">
                                Pendente
                              </Badge>
                            </div>
                            <Button aria-label={`Remover ${email}`}
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemoveMemberEmail(email)}
                              className="h-7 w-7 p-0 text-stone-500 hover:text-stone-900"
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}

            </div>
          </div>

          {/* Ações */}
          <div className="flex gap-3 justify-end mt-6">
            <Link
              href="/playlists"
              className="inline-flex items-center px-4 py-2 text-sm text-stone-600 hover:text-stone-900 transition-colors"
            >
              Cancelar
            </Link>
            <Button
              type="submit"
              disabled={isLoading || !form.name.trim()}
              className="bg-stone-900 hover:bg-rose-700 transition-colors text-white"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mr-2" />
                  A criar...
                </>
              ) : (
                'Criar Playlist'
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
