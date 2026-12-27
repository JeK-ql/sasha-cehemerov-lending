import { createHash, randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import { z } from 'zod';

/**
 * Гра «Артист» (/game, public/game): статистика забігів. Таблицю лідерів, імена
 * й вхід веде CheddaBoards, див. public/game/board.js.
 *
 * game_runs   — кожен забіг: коли почався, чим і коли закінчився;
 * game_limits — лічильники запитів з однієї адреси, самі зникають за годину.
 */

interface RunDoc extends Partial<RunResult> {
  _id: string;
  /** Випадковий id браузера. */
  playerId: string;
  startedAt: Date;
  finishedAt?: Date;
  points?: number;
}

interface LimitDoc {
  _id: string;
  count: number;
  expiresAt: Date;
}

const count = z.number().int().min(0).max(100_000);
export const playerIdSchema = z.string().regex(/^[0-9a-f]{32}$/);
export const runResultSchema = z.object({ bosses: count, eggs: count, pedals: count, seconds: count });
export type RunResult = z.infer<typeof runResultSchema>;

const runs = (db: Db) => db.collection<RunDoc>('game_runs');
const limits = (db: Db) => db.collection<LimitDoc>('game_limits');

let indexes: Promise<unknown> | undefined;
function ensureIndexes(db: Db): Promise<unknown> {
  indexes ??= limits(db)
    .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    .catch((err) => {
      indexes = undefined;
      throw err;
    });
  return indexes;
}

/* ---------- правила ---------- */

/** Ті самі ціни, що в RULES гри: очки рахує сервер, а не браузер. */
export const runPoints = (r: RunResult) => r.bosses * 100 + r.eggs + r.pedals * 7;

/**
 * Відсіює грубі підробки: час забігу не більший за справжній, а здобич не
 * більша за ту, яку гра фізично встигає кинути.
 */
export function isPlausible(r: RunResult, elapsedSeconds: number): boolean {
  return (
    r.seconds <= elapsedSeconds * 1.05 + 5 &&
    r.bosses * 2 <= r.seconds &&
    r.eggs <= r.seconds * 3 + 10 &&
    r.pedals <= r.bosses + 1
  );
}

/* ---------- база ---------- */

const REQUESTS_PER_HOUR = 600;

/** false — з цієї адреси забагато запитів. База спільна з магазином, тож її бережемо. */
export async function allowRequest(db: Db, ip: string, now = new Date()): Promise<boolean> {
  await ensureIndexes(db);
  const hour = Math.floor(now.getTime() / 3_600_000);
  const doc = await limits(db).findOneAndUpdate(
    { _id: createHash('sha256').update(`${ip}|${hour}`).digest('hex') },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((hour + 1) * 3_600_000) } },
    { upsert: true, returnDocument: 'after' },
  );
  return doc!.count <= REQUESTS_PER_HOUR;
}

export async function startRun(db: Db, playerId: string, now = new Date()): Promise<string> {
  const _id = randomUUID();
  await runs(db).insertOne({ _id, playerId, startedAt: now });
  return _id;
}

/** Закриває забіг. Повтор того самого запиту (відповідь загубилась у мережі) безпечний. */
export async function finishRun(
  db: Db,
  playerId: string,
  runId: string,
  result: RunResult,
  now = new Date(),
): Promise<'saved' | 'unknown' | 'invalid'> {
  const run = await runs(db).findOne({ _id: runId, playerId });
  if (!run) return 'unknown';
  if (run.finishedAt) return 'saved';
  if (!isPlausible(result, (now.getTime() - run.startedAt.getTime()) / 1000)) return 'invalid';
  await runs(db).updateOne(
    { _id: runId, finishedAt: { $exists: false } },
    { $set: { ...result, points: runPoints(result), finishedAt: now } },
  );
  return 'saved';
}
