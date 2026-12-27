import { NextRequest, NextResponse } from 'next/server';
import type { Db } from 'mongodb';
import type { z } from 'zod';
import { getDb } from './mongo';
import { allowRequest } from './game';

const reply = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/**
 * Спільна обгортка запису для /api/game/*: перевірка тіла, ліміт на адресу,
 * 503 при збої бази — гра такий запит збереже й повторить.
 */
export function gameWrite<T>(
  schema: z.ZodType<T>,
  handle: (db: Db, body: T) => Promise<{ status?: number; body: object }>,
) {
  return async (req: NextRequest) => {
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return reply({ error: 'bad-request' }, 400);
    try {
      const db = await getDb();
      const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
      if (!(await allowRequest(db, ip))) return reply({ error: 'too-many' }, 429);
      const res = await handle(db, parsed.data);
      return reply(res.body, res.status);
    } catch (err) {
      console.error('game write failed', req.nextUrl.pathname, err);
      return reply({ error: 'unavailable' }, 503);
    }
  };
}
