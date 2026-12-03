'use client';

import { CheckCircle, Copy, Globe, Link as LinkIcon, Mail, Smartphone, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Panel } from '@/components/admin/Panel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { AccountRecord, ClerkAccount } from './types';

const VALUE = 'min-w-0 flex-1 break-all rounded-lg bg-stone-50 px-3 py-2 text-sm';
const VERIFIED = 'border-green-200 text-green-700';

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <p className="mb-1 text-xs font-medium uppercase tracking-wider text-stone-500">{children}</p>;
}

export function ContactCard({ user, clerk }: { user: AccountRecord; clerk: ClerkAccount | null }) {
  const otherEmails = (clerk?.emailAddresses ?? []).filter(email => email.email_address !== user.email);
  const phones = clerk?.phoneNumbers ?? [];

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(user.email);
      toast.success('Copiado para a área de transferência');
    } catch {
      toast.error('Não foi possível copiar');
    }
  };

  return (
    <Panel title="Informação de contacto" icon={Mail}>
      <div className="space-y-4">
        <div>
          <FieldLabel>Email principal</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <code className={VALUE}>{user.email}</code>
            <Button type="button" aria-label="Copiar email" variant="ghost" size="icon" className="h-11 w-11" onClick={copyEmail}>
              <Copy className="h-4 w-4" aria-hidden="true" />
            </Button>
            {user.emailVerified ? (
              <Badge variant="outline" className={VERIFIED}><CheckCircle className="mr-1 h-3 w-3" aria-hidden="true" /> Verificado</Badge>
            ) : (
              <Badge variant="outline" className="border-amber-200 text-amber-700"><XCircle className="mr-1 h-3 w-3" aria-hidden="true" /> Não verificado</Badge>
            )}
          </div>
        </div>

        {otherEmails.length > 0 && (
          <div>
            <FieldLabel>Emails adicionais</FieldLabel>
            <ul className="space-y-2">
              {otherEmails.map(email => (
                <li key={email.id} className="flex items-center gap-2">
                  <code className={VALUE}>{email.email_address}</code>
                  {email.verification?.status === 'verified' && <Badge variant="outline" className={VERIFIED}>Verificado</Badge>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {phones.length > 0 && (
          <div>
            <FieldLabel>Telefone</FieldLabel>
            <ul className="space-y-2">
              {phones.map(phone => (
                <li key={phone.id} className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-stone-400" aria-hidden="true" />
                  <code className={VALUE}>{phone.phone_number}</code>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  );
}

export function ExternalAccountsCard({ clerk }: { clerk: ClerkAccount | null }) {
  const accounts = clerk?.externalAccounts ?? [];
  if (accounts.length === 0) return null;
  return (
    <Panel title="Contas ligadas" icon={LinkIcon}>
      <ul className="space-y-3">
        {accounts.map(account => (
          <li key={account.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-stone-200 p-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-stone-100">
              <Globe className="h-5 w-5 text-stone-500" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium capitalize text-stone-900">{account.provider}</p>
              <p className="break-all text-sm text-stone-500">{account.email_address}</p>
            </div>
            {account.verification?.status === 'verified' && <Badge variant="outline" className={VERIFIED}>Verificada</Badge>}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
