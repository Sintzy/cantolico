/** Server-only: shared answers of the Studio API routes. */
import { NextResponse } from 'next/server';
import { ValidationError } from '@/lib/song-payload';
import { StudioError } from './history';

export function studioError(error: unknown, scope: string) {
  if (error instanceof StudioError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error instanceof ValidationError) return NextResponse.json({ error: error.message }, { status: 400 });
  console.error(`[${scope}]`, { message: (error as { message?: string })?.message });
  return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
}

export const readBody = async (request: Request) => {
  const body = await request.json().catch(() => null);
  return (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
};
