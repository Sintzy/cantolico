/** Carries the request id of the current API request (see `api/route.ts`). */
import { AsyncLocalStorage } from 'node:async_hooks';

export const requestContext = new AsyncLocalStorage<{ requestId: string }>();

export function currentCorrelation(): { request_id: string } | undefined {
  const store = requestContext.getStore();
  return store && { request_id: store.requestId };
}
