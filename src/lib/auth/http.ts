import { NextResponse } from 'next/server';
import { ServiceError } from './service-error';

/** Maps a failure to a response without leaking internal details. */
export function errorResponse(error: unknown, context: string, fallback = 'Erro interno do servidor') {
  if (error instanceof ServiceError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error(`[${context}]`, error instanceof Error ? error.message : 'unknown error');
  return NextResponse.json({ error: fallback }, { status: 500 });
}
