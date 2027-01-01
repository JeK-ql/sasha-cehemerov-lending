import { describe, it, expect } from 'vitest';
import { fakeCollection } from './helpers/fakeMongo';

const day = (n: number) => new Date(Date.UTC(2027, 0, n));

/** `_id` документів, що підійшли під умову на поле `v`. */
async function found(cond: Record<string, unknown>): Promise<unknown[]> {
  const docs = [
    { _id: 'number', v: 5 },
    { _id: 'date', v: day(5) },
    { _id: 'null', v: null },
    { _id: 'missing' },
    { _id: 'string', v: '5' },
    { _id: 'boolean', v: true },
  ];
  const hits = await fakeCollection(docs).find({ v: cond }).toArray();
  return hits.map((d) => d._id);
}

describe('двійник бази: порівняння лише в межах одного типу, як у MongoDB', () => {
  const far = day(20).getTime() * 2;

  it.each([
    [{ $gte: 0 }, ['number']],
    [{ $lt: far }, ['number']],
    [{ $lte: far }, ['number']],
    [{ $gte: day(1) }, ['date']],
    [{ $lt: day(20) }, ['date']],
    [{ $lte: day(5) }, ['date']],
  ])('%j', async (cond, expected) => {
    expect(await found(cond)).toEqual(expected);
  });

  it.each(['$gte', '$lt', '$lte'])('%s з двома рядками — виняток', async (op) => {
    await expect(found({ [op]: '1' })).rejects.toThrow('порівняння рядків');
  });
});
