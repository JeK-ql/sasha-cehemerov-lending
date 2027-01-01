import { createHash } from 'node:crypto';
import type { Db } from 'mongodb';

/**
 * Захист пароля адмінки від перебору: admin_attempts — лічильник спроб з
 * однієї адреси, сам зникає через 15 хвилин після останньої дозволеної.
 */

interface AttemptDoc {
  /** Хеш адреси. */
  _id: string;
  count: number;
  expiresAt: Date;
}

const MAX_ATTEMPTS = 5;
const PAUSE_MS = 15 * 60_000;

const attempts = (db: Db) => db.collection<AttemptDoc>('admin_attempts');
const keyOf = (ip: string) => createHash('sha256').update(ip).digest('hex');

let indexes: Promise<unknown> | undefined;
function ensureIndexes(db: Db): Promise<unknown> {
  indexes ??= attempts(db)
    .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    .catch((err) => {
      indexes = undefined;
      throw err;
    });
  return indexes;
}

/**
 * Записує спробу ДО перевірки пароля; false — пауза. Ліміт стоїть в умові
 * самого запису, тож одночасні запити не пройдуть понад нього.
 */
export async function registerAttempt(db: Db, ip: string, now: Date): Promise<boolean> {
  await ensureIndexes(db);
  const _id = keyOf(ip);
  // TTL-індекс прибирає старе із запізненням, тому прострочене стираємо самі.
  await attempts(db).deleteOne({ _id, expiresAt: { $lte: now } });

  for (let retried = false; ; retried = true) {
    try {
      await attempts(db).findOneAndUpdate(
        { _id, count: { $lt: MAX_ATTEMPTS } },
        { $inc: { count: 1 }, $set: { expiresAt: new Date(now.getTime() + PAUSE_MS) } },
        { upsert: true },
      );
      return true;
    } catch (err) {
      // E11000: документ уже є, але під умову не підійшов, тож upsert спробував
      // вставити другий. Один повтор — на випадок, коли його щойно створив
      // сусідній запит і спроби ще лишились.
      if ((err as { code?: number }).code !== 11000) throw err;
      if (retried) return false;
    }
  }
}

export async function clearAttempts(db: Db, ip: string): Promise<void> {
  await attempts(db).deleteOne({ _id: keyOf(ip) });
}
