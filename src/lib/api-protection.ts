import type { NextRequest } from 'next/server';

/**
 * Lista de domínios permitidos para acesso às APIs
 * Inclui domínios de produção e desenvolvimento
 */
const ALLOWED_ORIGINS = [
  // Domínios de produção
  'https://cantolico.pt',
  'https://www.cantolico.pt',
  'https://dev.cantolico.pt',
  'https://cantolico.vercel.app',
  'https://cancioneiro-cantolico.vercel.app', // Se houver outros domínios Vercel
  
  // Domínios de desenvolvimento local
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'http://192.168.137.2:3000',
  'http://192.168.137.2:3001'
];

/**
 * Domínios de desenvolvimento (apenas para modo dev)
 */
const DEV_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'http://192.168.137.2:3000',
  'http://192.168.137.2:3001'
];

/**
 * Lista de User-Agents bloqueados (ferramentas comuns para API scraping)
 */
const BLOCKED_USER_AGENTS = [
  'curl/',
  'wget/',
  'python-requests/',
  'postmanruntime/',
  'insomnia/',
  'httpie/',
  'go-http-client/',
  'node-fetch/',
  'axios/',
  'fetch/',
];

/**
 * Obtém a lista de origens permitidas baseada no ambiente
 */
function getAllowedOrigins(): string[] {
  const isDevelopment = process.env.NODE_ENV === 'development';
  
  if (isDevelopment) {
    return ALLOWED_ORIGINS; // Inclui todos os domínios em desenvolvimento
  }
  
  // Em produção, apenas domínios de produção
  return ALLOWED_ORIGINS.filter(origin => !DEV_ORIGINS.includes(origin));
}

/** True when `origin` is the host the request was sent to (covers local and preview servers). */
function isSameOrigin(origin: string, host: string | null): boolean {
  if (!host) return false;
  try {
    const url = new URL(origin);
    return url.origin === origin && url.host === host;
  } catch {
    return false;
  }
}

/**
 * Verifica se a requisição vem de uma origem autorizada.
 * This filters casual abuse only. It is NOT authentication: every header it reads can be forged.
 */
export function isAuthorizedOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');
  const userAgent = request.headers.get('user-agent') || '';
  const host = request.headers.get('host');
  
  const allowedOrigins = getAllowedOrigins();

  // Verificação mais rigorosa de User-Agents bloqueados
  const isBlockedUserAgent = BLOCKED_USER_AGENTS.some(blockedUA => 
    userAgent.toLowerCase().includes(blockedUA.toLowerCase())
  );
  
  if (isBlockedUserAgent) {
    console.warn('[API_PROTECTION] Blocked User-Agent');
    return false;
  }

  // Exact origins only, plus the origin that is serving this request.
  const isDomainAllowed = (domain: string): boolean =>
    allowedOrigins.includes(domain) || isSameOrigin(domain, host);

  // Verificar se é uma requisição do mesmo domínio (same-origin)
  if (host && origin === null) {
    // Requisições same-origin podem não ter origin header
    const protocol = request.headers.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
    
    if (allowedOrigins.includes(`${protocol}://${host}`)) {
      return true;
    }
  }

  // Verificar origin header
  if (origin && !isDomainAllowed(origin)) {
    console.warn('[API_PROTECTION] Blocked Origin:', origin);
    return false;
  }

  // Verificar referer como fallback (menos confiável)
  if (!origin && referer) {
    try {
      const refererOrigin = new URL(referer).origin;
      if (!isDomainAllowed(refererOrigin)) {
        console.warn('[API_PROTECTION] Blocked Referer');
        return false;
      }
    } catch (error) {
      console.warn('[API_PROTECTION] Invalid Referer URL');
      return false;
    }
  }

  // Se chegou até aqui sem origin nem referer válidos, bloquear
  if (!origin && !referer) {
    console.warn('[API_PROTECTION] No Origin or Referer headers');
    return false;
  }

  return true;
}

/**
 * Middleware para proteger rotas de API
 * Retorna uma Response com 401 se não autorizado, ou null se autorizado
 */
export function protectApiRoute(request: NextRequest): Response | null {
  if (isAuthorizedOrigin(request)) return null;

  // No CORS headers: a rejected origin must not be able to read anything.
  return new Response(
    JSON.stringify({
      error: 'Unauthorized',
      message: 'Access denied. This API can only be used from authorized domains.',
      code: 'INVALID_ORIGIN',
    }),
    { status: 401, headers: { 'Content-Type': 'application/json', Vary: 'Origin' } }
  );
}

/**
 * Headers CORS seguros para APIs protegidas (a origem é decidida por pedido)
 */
export function getSecureCorsHeaders(): Record<string, string> {
  return {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    'Access-Control-Allow-Credentials': 'true',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Robots-Tag': 'noindex, nofollow', // Previne indexação das APIs
    'Vary': 'Origin', // Importante para CORS com múltiplos domínios
  };
}

/**
 * Aplica headers de segurança a uma resposta
 */
export function applySecurityHeaders(response: Response, request?: NextRequest): Response {
  const origin = request?.headers.get('origin');

  response.headers.delete('Access-Control-Allow-Origin');
  if (origin && (getAllowedOrigins().includes(origin) || isSameOrigin(origin, request!.headers.get('host')))) {
    response.headers.set('Access-Control-Allow-Origin', origin);
  }

  Object.entries(getSecureCorsHeaders()).forEach(([key, value]) => response.headers.set(key, value));

  return response;
}
