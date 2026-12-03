export interface ClerkEmail {
  id: string;
  email_address: string;
  verification?: { status?: string } | null;
}

export interface ClerkPhone {
  id: string;
  phone_number: string;
}

export interface ClerkExternalAccount extends ClerkEmail {
  provider: string;
}

export interface UserSession {
  id: string;
  status: string;
  lastActiveAt: number | null;
  expireAt: number | null;
}

export interface ModerationEntry {
  type: string;
  status: string;
  reason?: string | null;
  moderatorNote?: string | null;
  moderatedAt: string | null;
}

export interface AccountRecord {
  id: number;
  name: string | null;
  email: string;
  image: string | null;
  role: string;
  emailVerified: string | null;
  createdAt: string;
  /** Ausentes em contas ainda não ligadas ao Clerk. */
  stats?: { songs: number; playlists: number; stars: number; submissions: number };
  moderationHistory?: ModerationEntry[];
}

export interface ClerkAccount {
  id: string;
  imageUrl: string | null;
  emailAddresses: ClerkEmail[] | null;
  phoneNumbers: ClerkPhone[] | null;
  externalAccounts: ClerkExternalAccount[] | null;
  publicMetadata: Record<string, unknown> | null;
  lastSignInAt: number | null;
  lastActiveAt: number | null;
  banned: boolean;
  locked: boolean;
  twoFactorEnabled: boolean;
  totpEnabled: boolean;
  backupCodeEnabled: boolean;
  passwordEnabled: boolean;
}

/** Resposta de `/api/admin/users/[id]/clerk-data`. */
export interface UserData {
  supabase: AccountRecord;
  clerk: ClerkAccount | null;
  sessions: UserSession[];
  isLinked: boolean;
}

export type ExecuteAction = (action: string, extra?: Record<string, unknown>) => Promise<boolean>;
