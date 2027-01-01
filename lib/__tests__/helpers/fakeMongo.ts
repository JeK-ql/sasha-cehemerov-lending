import { isDeepStrictEqual } from 'node:util';
import type { Db } from 'mongodb';

/**
 * Мінімальний in-memory двійник частини Mongo API, яку використовує lib/:
 * updateOne/findOneAndUpdate (і з upsert), insertOne, deleteOne з
 * $set/$inc/$setOnInsert та умовами по вкладених полях. Невідомий оператор —
 * виняток, щоб тест не пройшов на умові, якої двійник не розуміє. Кожна
 * операція виконується цілком під час виклику, тобто атомарно, як у базі.
 */
type Doc = Record<string, unknown>;

function getPath(doc: Doc, path: string): unknown {
  return path.split('.').reduce<unknown>((v, k) => (v as Doc | undefined)?.[k], doc);
}

function setPath(doc: Doc, path: string, value: unknown): void {
  const keys = path.split('.');
  let target = doc;
  for (const k of keys.slice(0, -1)) target = (target[k] ??= {}) as Doc;
  target[keys[keys.length - 1]] = value;
}

const isOperators = (cond: unknown): cond is Doc =>
  cond !== null && typeof cond === 'object' && Object.keys(cond).some((k) => k.startsWith('$'));

const unknownOperator = (op: string) => new Error(`fakeMongo: невідомий оператор ${op}`);

/**
 * Різниця для $gte/$lt/$lte: два числа або дві дати. Різні типи, null чи
 * відсутнє поле, як у MongoDB, дають NaN — не підходить нічому. Два рядки
 * MongoDB теж порівнює, а двійник цього не вміє, тому — виняток.
 */
function difference(actual: unknown, expected: unknown): number {
  if (typeof actual === 'string' && typeof expected === 'string') {
    throw new Error('fakeMongo: порівняння рядків не підтримується');
  }
  const comparable =
    (typeof actual === 'number' && typeof expected === 'number') ||
    (actual instanceof Date && expected instanceof Date);
  return comparable ? Number(actual) - Number(expected) : NaN;
}

function compare(actual: unknown, op: string, expected: unknown): boolean {
  switch (op) {
    case '$gte':
      return difference(actual, expected) >= 0;
    case '$lt':
      return difference(actual, expected) < 0;
    case '$lte':
      return difference(actual, expected) <= 0;
    case '$ne':
      return actual !== expected;
    case '$exists':
      return (actual !== undefined) === expected;
    default:
      throw unknownOperator(op);
  }
}

function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([path, cond]) => {
    if (path.startsWith('$')) throw unknownOperator(path);
    const actual = getPath(doc, path);
    if (isOperators(cond)) {
      return Object.entries(cond).every(([op, expected]) => compare(actual, op, expected));
    }
    if (cond !== null && typeof cond === 'object') return isDeepStrictEqual(actual, cond);
    return actual === cond;
  });
}

function apply(doc: Doc, update: Doc, inserting = false): void {
  for (const [op, fields] of Object.entries(update)) {
    if (op !== '$set' && op !== '$inc' && op !== '$setOnInsert') throw unknownOperator(op);
    if (op === '$setOnInsert' && !inserting) continue;
    for (const [path, value] of Object.entries(fields as Doc)) {
      setPath(doc, path, op === '$inc' ? Number(getPath(doc, path) ?? 0) + Number(value) : value);
    }
  }
}

export function fakeCollection(docs: Doc[]) {
  const find = (filter: Doc) => docs.find((d) => matches(d, filter));

  const insert = (doc: Doc) => {
    if (doc._id !== undefined && docs.some((d) => d._id === doc._id)) {
      throw Object.assign(new Error('E11000 duplicate key error'), { code: 11000 });
    }
    docs.push(doc);
  };

  /** Новий документ upsert: поля-рівності з фільтра плюс оновлення. */
  const upsertDoc = (filter: Doc, update: Doc) => {
    const doc: Doc = {};
    for (const [path, cond] of Object.entries(filter)) {
      if (!isOperators(cond)) setPath(doc, path, cond);
    }
    apply(doc, update, true);
    insert(doc);
    return doc;
  };

  return {
    async updateOne(filter: Doc, update: Doc, options: { upsert?: boolean } = {}) {
      const doc = find(filter);
      if (doc) {
        apply(doc, update);
        return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
      }
      if (options.upsert) upsertDoc(filter, update);
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: options.upsert ? 1 : 0 };
    },
    async findOneAndUpdate(
      filter: Doc,
      update: Doc,
      options: { upsert?: boolean; returnDocument?: 'before' | 'after' } = {},
    ) {
      const after = options.returnDocument === 'after'; // за замовчуванням 'before', як у драйвера
      const doc = find(filter);
      if (!doc) {
        if (!options.upsert) return null;
        const inserted = upsertDoc(filter, update);
        return after ? structuredClone(inserted) : null;
      }
      const before = structuredClone(doc);
      apply(doc, update);
      return after ? structuredClone(doc) : before;
    },
    async findOne(filter: Doc) {
      return find(filter) ?? null;
    },
    find(filter: Doc) {
      return { toArray: async () => docs.filter((d) => matches(d, filter)) };
    },
    async insertOne(doc: Doc) {
      insert(doc);
      return { insertedId: doc._id };
    },
    async deleteOne(filter: Doc) {
      const index = docs.findIndex((d) => matches(d, filter));
      if (index >= 0) docs.splice(index, 1);
      return { deletedCount: index >= 0 ? 1 : 0 };
    },
    async createIndex() {
      return 'index';
    },
  };
}

/**
 * Db із колекціями магазину поверх переданих масивів. Решту колекцій можна
 * передати в extra за назвою; не передана — порожня.
 */
export function fakeDb(
  inventory: Record<string, unknown>[],
  orders: Record<string, unknown>[],
  extra: Record<string, Record<string, unknown>[]> = {},
): Db {
  const collections: Record<string, ReturnType<typeof fakeCollection>> = {
    inventory: fakeCollection(inventory),
    orders: fakeCollection(orders),
  };
  return {
    collection: (name: string) => (collections[name] ??= fakeCollection(extra[name] ?? [])),
  } as unknown as Db;
}
