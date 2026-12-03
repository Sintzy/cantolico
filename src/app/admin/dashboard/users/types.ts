export type ModerationStatus = 'ACTIVE' | 'WARNING' | 'SUSPENDED' | 'BANNED';

export interface AdminUser {
  id: string;
  name: string | null;
  email: string;
  role: string;
  createdAt: string;
  image?: string;
  moderation?: {
    status: ModerationStatus;
    reason?: string | null;
    moderatorNote?: string | null;
    moderatedAt?: string | null;
    expiresAt?: string | null;
    moderatedBy?: { name: string | null } | null;
  };
}

export interface UsersResponse {
  users: AdminUser[];
  totalCount: number;
  totalPages: number;
  currentPage: number;
}
