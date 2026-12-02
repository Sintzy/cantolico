import { NextRequest, NextResponse } from 'next/server';
import { protectApiRoute, applySecurityHeaders } from '@/lib/api-protection';
import { auth } from '@clerk/nextjs/server';
import { getAuthenticatedUser } from '@/lib/clerk-auth';
import type { ModerationState } from '@/lib/auth/moderation-state';
import type { UserRole } from '@/lib/auth/roles';

/**
 * Sessão compatível com o formato antigo para manter compatibilidade
 */
export interface ClerkSession {
  user: {
    id: number;
    clerkUserId: string;
    /** Role for access checks: SUPER_ADMIN appears as ADMIN, banned/suspended accounts as USER. */
    role: UserRole;
    /** The account's real role. */
    actualRole: UserRole;
    moderation: ModerationState;
    email?: string;
    name?: string;
  };
}

/**
 * Middleware wrapper para proteger automaticamente qualquer rota de API
 * Use este wrapper em todas as rotas de API para aplicar proteção automaticamente
 */
export function withApiProtection<T extends any[]>(
  handler: (request: NextRequest, ...args: T) => Promise<Response>
) {
  return async (request: NextRequest, ...args: T): Promise<Response> => {
    // Verificar se a requisição é autorizada
    const unauthorizedResponse = protectApiRoute(request);
    if (unauthorizedResponse) {
      return unauthorizedResponse;
    }

    try {
      // Executar o handler original
      const response = await handler(request, ...args);

      // Aplicar headers de segurança à resposta
      return applySecurityHeaders(response, request);
    } catch (error) {
      console.error('[API_PROTECTION_ERROR]', error instanceof Error ? error.message : 'unknown error');

      // Em caso de erro, retornar resposta de erro protegida
      const errorResponse = NextResponse.json(
        {
          error: 'Erro interno do servidor',
          message: 'Ocorreu um erro inesperado. Tente novamente mais tarde.'
        },
        { status: 500 }
      );

      return applySecurityHeaders(errorResponse, request);
    }
  };
}

/**
 * Middleware específico para rotas que requerem autenticação
 * Aplica proteção de origem + verificação de autenticação via Clerk
 */
export function withAuthApiProtection<T extends any[]>(
  handler: (request: NextRequest, ...args: T) => Promise<Response>
) {
  return withApiProtection(async (request: NextRequest, ...args: T) => {
    // Verificar se há uma sessão válida usando Clerk
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        {
          error: 'Authentication required',
          message: 'Esta API requer autenticação. Faça login para continuar.',
          code: 'AUTH_REQUIRED'
        },
        { status: 401 }
      );
    }

    return handler(request, ...args);
  });
}

/**
 * Obtém a sessão Clerk formatada para compatibilidade com código existente.
 *
 * Role and moderation come from Clerk (see `lib/auth/identity.ts`). Writes by
 * banned or suspended accounts are rejected centrally in `src/proxy.ts`.
 */
export async function getClerkSession(): Promise<ClerkSession | null> {
  const user = await getAuthenticatedUser();

  if (!user) {
    return null;
  }

  return {
    user: {
      id: user.supabaseUserId,
      clerkUserId: user.clerkUserId,
      role: user.role,
      actualRole: user.actualRole,
      moderation: user.moderation,
      // The database account is the source of truth for collaboration. Clerk
      // session claims are optional and may contain a differently-cased email.
      email: user.email || undefined,
      name: user.name || undefined,
    }
  };
}
