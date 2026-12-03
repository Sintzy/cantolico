import { Key, Shield, ShieldX, Smartphone, type LucideIcon } from 'lucide-react';
import { Panel } from '@/components/admin/Panel';
import { Badge } from '@/components/ui/badge';
import type { ClerkAccount } from './types';

const ON = 'border-green-200 bg-green-50 text-green-700';

function SettingRow({ icon: Icon, title, description, badge }: { icon?: LucideIcon; title: string; description: string; badge: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 py-3">
      <div className="flex items-center gap-3">
        {Icon && <Icon className="h-5 w-5 shrink-0 text-stone-400" aria-hidden="true" />}
        <div>
          <p className="font-medium text-stone-900">{title}</p>
          <p className="text-sm text-stone-500">{description}</p>
        </div>
      </div>
      {badge}
    </li>
  );
}

const featureBadge = (enabled: boolean | undefined, on: string, off: string) =>
  enabled ? <Badge variant="outline" className={ON}>{on}</Badge> : <Badge variant="outline">{off}</Badge>;

const restrictionBadge = (active: boolean | undefined) =>
  active ? <Badge variant="destructive">Sim</Badge> : <Badge variant="outline" className="text-green-700">Não</Badge>;

export function SecurityTab({ clerk }: { clerk: ClerkAccount | null }) {
  return (
    <>
      <Panel title="Autenticação" icon={Key}>
        <ul className="divide-y divide-stone-100">
          <SettingRow icon={Key} title="Password" description="Login com email e password" badge={featureBadge(clerk?.passwordEnabled, 'Ativo', 'Não configurado')} />
          <SettingRow icon={Shield} title="Autenticação de 2 fatores" description="Camada extra de segurança" badge={featureBadge(clerk?.twoFactorEnabled, 'Ativo', 'Desativado')} />
          <SettingRow icon={Smartphone} title="TOTP (aplicação de autenticação)" description="Google Authenticator, etc." badge={featureBadge(clerk?.totpEnabled, 'Ativo', 'Não configurado')} />
          <SettingRow icon={Key} title="Códigos de backup" description="Códigos de recuperação" badge={featureBadge(clerk?.backupCodeEnabled, 'Configurado', 'Não configurado')} />
        </ul>
      </Panel>
      <Panel title="Estado da conta" icon={ShieldX}>
        <ul className="divide-y divide-stone-100">
          <SettingRow title="Banido" description="Utilizador impedido de aceder" badge={restrictionBadge(clerk?.banned)} />
          <SettingRow title="Bloqueado" description="Conta temporariamente bloqueada" badge={restrictionBadge(clerk?.locked)} />
        </ul>
      </Panel>
    </>
  );
}
