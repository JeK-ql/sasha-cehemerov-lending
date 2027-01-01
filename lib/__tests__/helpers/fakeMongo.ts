import type { Db } from 'mongodb';

/**
 * Мінімальний in-memory двійник частини Mongo API, яку використовує
 * lib/inventory: updateOne/findOneAndUpdate з $set/$inc, умови $gte/$lt
 * по вкладених полях. Достатньо для перевірки логіки станів і резервів.
 */
function getPath(doc: Record<string, unknown>, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], doc);
}

function setPath(doc: Record<string, unknown>, path: string, value: unknown): void {
  const keys = path.split('.');
  let target = doc;
  for (const k of keys.slice(0, -1)) target = target[k] as Record<string, unknown>;
  target[keys[keys.length - 1]] = value;
}

function matches(doc: Record<string, unknown>, filter: Record<string, unknown>): boolean {
  return Object.entries(filter).every(([path, cond]) => {
    const actual = getPath(doc, path);
    if (cond !== null && typeof cond === 'object') {
      const ops = cond as Record<string, unknown>;
      if ('$gte' in ops && !(Number(actual) >= Number(ops.$gte))) return false;
      if ('$lt' in ops && !(Number(actual) < Number(ops.$lt))) return false;
      if ('$ne' in ops && actual === ops.$ne) return false;
      return true;
    }
    return actual === cond;
  });
}

function apply(doc: Record<string, unknown>, update: Record<string, unknown>): void {
  const $set = update.$set as Record<string, unknown> | undefined;
  const $inc = update.$inc as Record<string, number> | undefined;
  if ($set) for (const [p, v] of Object.entries($set)) setPath(doc, p, v);
  if ($inc) {
    for (const [p, v] of Object.entries($inc)) {
      setPath(doc, p, Number(getPath(doc, p) ?? 0) + v);
    }
  }
}

export function fakeCollection(docs: Record<string, unknown>[]) {
  return {
    async updateOne(filter: Record<string, unknown>, update: Record<string, unknown>) {
      const doc = docs.find((d) => matches(d, filter));
      if (doc) apply(doc, update);
      return { modifiedCount: doc ? 1 : 0 };
    },
    async findOneAndUpdate(
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
    ) {
      const doc = docs.find((d) => matches(d, filter));
      if (!doc) return null;
      const before = structuredClone(doc);
      apply(doc, update);
      return before; // returnDocument: 'before' — як у драйвера за замовчуванням
    },
    async findOne(filter: Record<string, unknown>) {
      return docs.find((d) => matches(d, filter)) ?? null;
    },
    find(filter: Record<string, unknown>) {
      return { toArray: async () => docs.filter((d) => matches(d, filter)) };
    },
    async insertOne(doc: Record<string, unknown>) {
      docs.push(doc);
      return { insertedId: doc._id };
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
