import { z } from 'zod';
import { finishRun, playerIdSchema, runResultSchema, startRun } from '@/lib/game';
import { gameWrite } from '@/lib/gameApi';

/** Початок забігу: { playerId } → { runId }. */
export const POST = gameWrite(z.object({ playerId: playerIdSchema }), async (db, { playerId }) => ({
  body: { runId: await startRun(db, playerId) },
}));

const STATUS = { saved: 200, unknown: 404, invalid: 422 };

/** Кінець забігу: { playerId, runId, result }. */
export const PUT = gameWrite(
  z.object({ playerId: playerIdSchema, runId: z.string().uuid(), result: runResultSchema }),
  async (db, { playerId, runId, result }) => {
    const outcome = await finishRun(db, playerId, runId, result);
    return { status: STATUS[outcome], body: { outcome } };
  },
);
