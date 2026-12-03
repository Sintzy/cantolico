'use client';

import { Settings } from 'lucide-react';
import { Panel } from '@/components/admin/Panel';
import { ContactCard, ExternalAccountsCard } from './ContactCards';
import { RoleCard } from './RoleCard';
import type { AccountRecord, ClerkAccount, ExecuteAction } from './types';

interface OverviewTabProps {
  user: AccountRecord;
  clerk: ClerkAccount | null;
  busy: boolean;
  execute: ExecuteAction;
}

export function OverviewTab({ user, clerk, busy, execute }: OverviewTabProps) {
  const metadata = clerk?.publicMetadata;
  return (
    <>
      <RoleCard role={user.role} busy={busy} onChange={role => execute('updateRole', { role })} />
      <ContactCard user={user} clerk={clerk} />
      <ExternalAccountsCard clerk={clerk} />
      {metadata && Object.keys(metadata).length > 0 && (
        <Panel title="Metadata pública" icon={Settings}>
          <pre className="overflow-x-auto rounded-lg bg-stone-50 p-4 text-sm">{JSON.stringify(metadata, null, 2)}</pre>
        </Panel>
      )}
    </>
  );
}
