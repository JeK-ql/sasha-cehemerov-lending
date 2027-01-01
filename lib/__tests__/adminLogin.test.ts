import { describe, it, expect, vi } from 'vitest';
import type { Db } from 'mongodb';
import { clearAttempts, registerAttempt } from '../adminLogin';
import { fakeDb } from './helpers/fakeMongo';

const IP = '203.0.113.7';
const now = new Date('2027-01-01T12:00:00.000Z');
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

const emptyDb = () => fakeDb([], []);

/** Підряд `times` спроб з однієї адреси; повертає дозволи по черзі. */
async function attempts(db: Db, times: number, when = now, ip = IP): Promise<boolean[]> {
  const permits: boolean[] = [];
  for (let i = 0; i < times; i++) permits.push(await registerAttempt(db, ip, when));
  return permits;
}

describe('лічильник спроб входу', () => {
  it('пʼять спроб дозволено, шосту ні', async () => {
    expect(await attempts(emptyDb(), 6)).toEqual([true, true, true, true, true, false]);
  });

  it('через 15 хвилин можна знову', async () => {
    const db = emptyDb();
    await attempts(db, 5);

    expect(await registerAttempt(db, IP, new Date('2027-01-01T12:14:59.999Z'))).toBe(false);
    expect(await attempts(db, 6, at(15))).toEqual([true, true, true, true, true, false]);
  });

  it('паузу рахують від пʼятої спроби, а заблоковані її не продовжують', async () => {
    const db = emptyDb();
    for (const minute of [0, 1, 2, 3, 4]) await registerAttempt(db, IP, at(minute));

    expect(await registerAttempt(db, IP, at(10))).toBe(false);
    expect(await registerAttempt(db, IP, at(18))).toBe(false);
    expect(await registerAttempt(db, IP, at(19))).toBe(true);
  });

  it('інша адреса не зачеплена', async () => {
    const db = emptyDb();
    await attempts(db, 6);

    expect(await registerAttempt(db, '198.51.100.1', now)).toBe(true);
  });

  it('десять одночасних спроб дають рівно пʼять дозволів', async () => {
    const db = emptyDb();
    const permits = await Promise.all(
      Array.from({ length: 10 }, () => registerAttempt(db, IP, now)),
    );

    expect(permits.filter(Boolean)).toHaveLength(5);
  });

  it('успішний вхід стирає лічильник', async () => {
    const db = emptyDb();
    await attempts(db, 5);
    await clearAttempts(db, IP);

    expect(await attempts(db, 6)).toEqual([true, true, true, true, true, false]);
  });

  it('адреса зберігається лише хешем', async () => {
    const docs: Record<string, unknown>[] = [];
    await registerAttempt(fakeDb([], [], { admin_attempts: docs }), IP, now);

    expect(docs).toEqual([
      {
        _id: expect.stringMatching(/^[0-9a-f]{64}$/),
        count: 1,
        expiresAt: new Date('2027-01-01T12:15:00.000Z'),
      },
    ]);
  });
});

describe('дублікат ключа від одночасного upsert', () => {
  const duplicate = () => Object.assign(new Error('E11000 duplicate key error'), { code: 11000 });

  const dbWith = (findOneAndUpdate: () => Promise<unknown>) =>
    ({
      collection: () => ({
        createIndex: async () => 'ttl',
        deleteOne: async () => ({ deletedCount: 0 }),
        findOneAndUpdate,
      }),
    }) as unknown as Db;

  it('після одного повтору спроба проходить', async () => {
    const update = vi.fn().mockRejectedValueOnce(duplicate()).mockResolvedValueOnce({ count: 2 });

    expect(await registerAttempt(dbWith(update), IP, now)).toBe(true);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('двічі поспіль — пауза', async () => {
    const update = vi.fn().mockRejectedValue(duplicate());

    expect(await registerAttempt(dbWith(update), IP, now)).toBe(false);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('інша помилка бази не стає дозволом', async () => {
    const update = vi.fn().mockRejectedValue(new Error('db down'));

    await expect(registerAttempt(dbWith(update), IP, now)).rejects.toThrow('db down');
  });
});
