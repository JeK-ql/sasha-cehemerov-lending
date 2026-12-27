import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { cleanName, leaderboard, playerIdSchema, setName } from '@/lib/game';
import { gameWrite } from '@/lib/gameApi';
import { getDb } from '@/lib/mongo';

export const dynamic = 'force-dynamic';

/** Таблиця лідерів. Гравець — у заголовку: це секрет, у логах адрес йому не місце. */
export async function GET(req: NextRequest) {
  const player = playerIdSchema.safeParse(req.headers.get('x-player'));
  const headers = { 'Cache-Control': 'no-store' };
  try {
    return NextResponse.json(await leaderboard(await getDb(), player.data ?? null), { headers });
  } catch (err) {
    console.error('leaderboard failed', err);
    return NextResponse.json({ error: 'unavailable' }, { status: 503, headers });
  }
}

/** Нік: { playerId, name } → { name }; 422 — не за правилами, 409 — зайнятий. */
export const PUT = gameWrite(
  z.object({ playerId: playerIdSchema, name: z.string().max(100) }),
  async (db, { playerId, name: raw }) => {
    const name = cleanName(raw);
    if (!name) return { status: 422, body: { error: 'bad-name' } };
    if ((await setName(db, playerId, name)) === 'taken') return { status: 409, body: { error: 'taken' } };
    return { body: { name } };
  },
);
