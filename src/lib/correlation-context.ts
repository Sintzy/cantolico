/**
 * Sistema de Correlação de Requests
 * 
 * Gerencia request_id e correlation_id usando AsyncLocalStorage
 * para rastreamento de requests e workflows através do sistema
 */

import { AsyncLocalStorage } from 'async_hooks';

/**
 * Contexto de correlação armazenado no AsyncLocalStorage
 */
interface CorrelationContext {
  request_id: string;
  correlation_id?: string;
  parent_request_id?: string;
  user_id?: string | number;
  user_email?: string;
  user_role?: string;
  ip_address?: string;
  user_agent?: string;
  startTime?: number;
}

/**
 * AsyncLocalStorage para armazenar contexto de correlação
 */
const correlationStorage = new AsyncLocalStorage<CorrelationContext>();

/**
 * Gerar um ID único para request
 */
export function generateRequestId(): string {
  // Use Web Crypto API (compatível com Edge Runtime)
  return crypto.randomUUID();
}

/**
 * Obter o contexto de correlação atual
 */
export function getCorrelationContext(): CorrelationContext | undefined {
  return correlationStorage.getStore();
}

/**
 * Executar callback assíncrono com contexto de correlação
 */
export async function runWithCorrelationContextAsync<T>(
  context: CorrelationContext,
  callback: () => Promise<T>
): Promise<T> {
  return correlationStorage.run(context, callback);
}

/**
 * Criar novo contexto de correlação com request_id único
 */
export function createCorrelationContext(
  options: Partial<CorrelationContext> = {}
): CorrelationContext {
  return {
    request_id: options.request_id || generateRequestId(),
    correlation_id: options.correlation_id,
    parent_request_id: options.parent_request_id,
    user_id: options.user_id,
    user_email: options.user_email,
    user_role: options.user_role,
    ip_address: options.ip_address,
    user_agent: options.user_agent,
    startTime: options.startTime || Date.now(),
  };
}

/**
 * Obter tempo decorrido desde o início da request (em ms)
 */
export function getRequestDuration(): number | undefined {
  const store = correlationStorage.getStore();
  if (!store?.startTime) return undefined;
  
  return Date.now() - store.startTime;
}
