import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { Db } from 'mongodb';
import { z } from 'zod';

/**
 * Гра «Артист» (/game, public/game): таблиця лідерів і статистика забігів.
 *
 * game_players — гравець: унікальний нік і найкращий результат;
 * game_runs    — кожен забіг: коли почався, чим і коли закінчився;
 * game_limits  — лічильники запитів з однієї адреси, самі зникають за годину.
 */

interface PlayerDoc {
  /** Секрет із браузера гравця, назовні не віддається. */
  _id: string;
  name: string;
  nameKey: string;
  /** Очки й час одним числом (див. packScore); 0 — ще не грав. */
  best: number;
  bestAt?: Date;
  createdAt: Date;
}

interface RunDoc extends Partial<RunResult> {
  _id: string;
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

const players = (db: Db) => db.collection<PlayerDoc>('game_players');
const runs = (db: Db) => db.collection<RunDoc>('game_runs');
const limits = (db: Db) => db.collection<LimitDoc>('game_limits');

let indexes: Promise<unknown> | undefined;
/** Унікальність ніків тримає саме індекс, тому без нього нічого не пишемо. */
function ensureIndexes(db: Db): Promise<unknown> {
  indexes ??= Promise.all([
    players(db).createIndex({ nameKey: 1 }, { unique: true }),
    players(db).createIndex({ best: -1, bestAt: 1 }),
    limits(db).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]).catch((err) => {
    indexes = undefined;
    throw err;
  });
  return indexes;
}

const isDuplicate = (err: unknown) => (err as { code?: number })?.code === 11000;

/* ---------- правила ---------- */

/** 2–16 літер однієї абетки, можна один пробіл або апостроф. null — не підходить. */
export function cleanName(raw: string): string | null {
  const name = raw.normalize('NFC').trim().replace(/\s+/g, ' ').replace(/[’ʼ`]/g, "'");
  if (name.length < 2 || name.length > 16) return null;
  const word = (script: string) => `\\p{Script=${script}}+(?:'\\p{Script=${script}}+)?`;
  const fits = ['Cyrillic', 'Latin'].some((s) => new RegExp(`^${word(s)}(?: ${word(s)})?$`, 'u').test(name));
  return fits ? name : null;
}

/** «Саша» і «САША» — той самий нік. */
export const nameKey = (name: string) => name.toLowerCase();

/** Ті самі ціни, що в RULES гри: очки рахує сервер, а не браузер. */
export const runPoints = (r: RunResult) => r.bosses * 100 + r.eggs + r.pedals * 7;

const packScore = (points: number, seconds: number) => points * 10_000 + Math.min(9_999, seconds);
const unpackScore = (best: number) => ({ points: Math.floor(best / 10_000), seconds: best % 10_000 });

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

/** Новий гравець отримує нік «Гість 123456», теж унікальний. */
async function ensurePlayer(db: Db, playerId: string, now: Date): Promise<void> {
  await ensureIndexes(db);
  for (let attempt = 0; ; attempt++) {
    const name = `Гість ${randomInt(100_000, 1_000_000)}`;
    try {
      await players(db).updateOne(
        { _id: playerId },
        { $setOnInsert: { name, nameKey: nameKey(name), best: 0, createdAt: now } },
        { upsert: true },
      );
      return;
    } catch (err) {
      if (!isDuplicate(err) || attempt >= 5) throw err;
    }
  }
}

export async function startRun(db: Db, playerId: string, now = new Date()): Promise<string> {
  await ensurePlayer(db, playerId, now);
  const _id = randomUUID();
  await runs(db).insertOne({ _id, playerId, startedAt: now });
  return _id;
}

/**
 * Закриває забіг і оновлює рекорд. Повтор того самого запиту (відповідь
 * загубилась у мережі) безпечний: забіг уже закритий, рекорд рахується з бази.
 */
export async function finishRun(
  db: Db,
  playerId: string,
  runId: string,
  result: RunResult,
  now = new Date(),
): Promise<'saved' | 'unknown' | 'invalid'> {
  let run = await runs(db).findOne({ _id: runId, playerId });
  if (!run) return 'unknown';
  if (!run.finishedAt) {
    if (!isPlausible(result, (now.getTime() - run.startedAt.getTime()) / 1000)) return 'invalid';
    await runs(db).updateOne(
      { _id: runId, finishedAt: { $exists: false } },
      { $set: { ...result, points: runPoints(result), finishedAt: now } },
    );
    run = (await runs(db).findOne({ _id: runId }))!;
  }
  const best = run.points ? packScore(run.points, run.seconds!) : 0;
  await players(db).updateOne({ _id: playerId, best: { $lt: best } }, { $set: { best, bestAt: run.finishedAt } });
  return 'saved';
}

export async function setName(
  db: Db,
  playerId: string,
  name: string,
  now = new Date(),
): Promise<'saved' | 'taken'> {
  await ensurePlayer(db, playerId, now);
  try {
    await players(db).updateOne({ _id: playerId }, { $set: { name, nameKey: nameKey(name) } });
    return 'saved';
  } catch (err) {
    if (isDuplicate(err)) return 'taken';
    throw err;
  }
}

export interface BoardRow {
  rank: number;
  name: string;
  points: number;
  seconds: number;
  me: boolean;
}

/** Перша сотня і рядок самого гравця, навіть якщо він нижче. */
export async function leaderboard(
  db: Db,
  playerId: string | null,
): Promise<{ top: BoardRow[]; me: BoardRow | null }> {
  const docs = await players(db)
    .find({ best: { $gt: 0 } })
    .sort({ best: -1, bestAt: 1 })
    .limit(100)
    .toArray();
  const row = (p: PlayerDoc, rank: number): BoardRow => ({
    rank,
    name: p.name,
    ...unpackScore(p.best),
    me: p._id === playerId,
  });
  const top = docs.map((p, i) => row(p, i + 1));
  let me = top.find((r) => r.me) ?? null;
  if (!me && playerId) {
    const mine = await players(db).findOne({ _id: playerId, best: { $gt: 0 } });
    if (mine) me = row(mine, (await players(db).countDocuments({ best: { $gt: mine.best } })) + 1);
  }
  return { top, me };
}
