import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { connection } from 'next/server';
import { getDb } from '../mongo';
import type { Db } from 'mongodb';
import { parsePriceInput } from '../pricing';
import { priceUnits, PRODUCTS } from '../products';
import { readPrices, savePrice, shopPrices } from '../prices';
import { fakeCollection, fakeDb } from './helpers/fakeMongo';

// Двійник кешу Next: запамʼятовує лише вдалий результат, як і справжній.
const nextCache = vi.hoisted(() => ({ value: undefined as unknown, options: undefined as unknown }));
vi.mock('next/cache', () => ({
  unstable_cache: (load: () => Promise<unknown>, _keys: string[], options: unknown) => {
    nextCache.options = options;
    return async () => (nextCache.value ??= await load());
  },
}));
vi.mock('next/server', () => ({ connection: vi.fn() }));
vi.mock('../mongo', () => ({ getDb: vi.fn() }));

const longOnSale = () =>
  fakeDb([], [], {
    prices: [{ _id: 'DROP02-LONG', regular: 3200, salePrice: 3000, saleOn: true }],
  });

beforeEach(() => {
  nextCache.value = undefined;
  vi.mocked(connection).mockReset().mockResolvedValue(undefined);
  vi.mocked(getDb).mockReset().mockResolvedValue(longOnSale());
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('readPrices', () => {
  it('документи стають цінами за id', async () => {
    const db = fakeDb([], [], {
      prices: [
        { _id: 'DROP02-TEE', regular: 2600, salePrice: 2500, saleOn: false },
        { _id: 'PEDAL01-DYMNA-SUMISH', regular: 14000, salePrice: null, saleOn: false },
      ],
    });

    expect(await readPrices(db)).toEqual({
      'DROP02-TEE': { regular: 2600, salePrice: 2500, saleOn: false },
      'PEDAL01-DYMNA-SUMISH': { regular: 14000, salePrice: null, saleOn: false },
    });
  });

  it('порожня колекція — порожній набір', async () => {
    expect(await readPrices(fakeDb([], []))).toEqual({});
  });
});

describe('shopPrices', () => {
  it('прайс товару за цінами з бази', async () => {
    const prices = await shopPrices(PRODUCTS.DROP02);

    expect(prices.LONG_M).toEqual({ regular: 3200, current: 3000 });
    expect(prices.TEE_M).toEqual({ regular: 2600, current: 2600 });
  });

  it('кешує під тегом prices на 300 секунд', async () => {
    await shopPrices(PRODUCTS.DROP02);

    expect(nextCache.options).toEqual({ tags: ['prices'], revalidate: 300 });
  });

  it('база недоступна — ціни з реєстру й запис у консоль', async () => {
    vi.mocked(getDb).mockRejectedValue(new Error('down'));

    const prices = await shopPrices(PRODUCTS.DROP02);

    expect(prices.LONG_M).toEqual({ regular: 3200, current: 3200 });
    expect(console.error).toHaveBeenCalledTimes(1);
  });

  it('помилка не кешується: наступне читання бере ціни з бази', async () => {
    vi.mocked(getDb).mockRejectedValueOnce(new Error('down'));
    await shopPrices(PRODUCTS.DROP02);

    const prices = await shopPrices(PRODUCTS.DROP02);

    expect(prices.LONG_M).toEqual({ regular: 3200, current: 3000 });
  });

  it('спершу чекає на запит: під час збірки база не читається', async () => {
    // Так поводиться connection() під час пререндеру: перериває рендер.
    vi.mocked(connection).mockRejectedValue(new Error('prerender bailout'));

    await expect(shopPrices(PRODUCTS.DROP02)).rejects.toThrow('prerender bailout');
    expect(getDb).not.toHaveBeenCalled();
  });
});

const BAD_PRICE = { message: 'Ціна має бути цілим числом від 1 до 1 000 000' };
const BAD_SALE = { message: 'Акційна ціна має бути меншою за звичайну' };

const typed = (regular: string, salePrice = '', saleOn = false) =>
  parsePriceInput({ regular, salePrice, saleOn });

describe('parsePriceInput', () => {
  it.each([
    ['3200', 3200],
    ['3 200', 3200],
    ['3\u00a0200', 3200],
    [' 3200 ', 3200],
    ['1', 1],
    ['1 000 000', 1000000],
  ])('звичайна ціна %j — %d', (text, regular) => {
    expect(typed(text)).toEqual({ price: { regular, salePrice: null, saleOn: false } });
  });

  const bad = ['3200.5', '3200,5', '1e3', '0x10', 'абв', '3200 грн', '-5', '0', '1000001'];

  it.each(['', '   ', ...bad])('звичайна ціна %j — відмова', (text) => {
    expect(typed(text, '3000', true)).toEqual(BAD_PRICE);
  });

  it.each(bad)('вписана акційна ціна %j — відмова і з акцією, і без', (text) => {
    expect(typed('3200', text, true)).toEqual(BAD_PRICE);
    expect(typed('3200', text, false)).toEqual(BAD_PRICE);
  });

  it.each(['', '3200', '3300'])('акція з акційною ціною %j — відмова', (salePrice) => {
    expect(typed('3200', salePrice, true)).toEqual(BAD_SALE);
  });

  it('акція з меншою акційною ціною', () => {
    expect(typed('3200', '3 000', true)).toEqual({
      price: { regular: 3200, salePrice: 3000, saleOn: true },
    });
  });

  it('без акції акційна ціна може бути будь-яким допустимим числом', () => {
    expect(typed('3200', '5000')).toEqual({
      price: { regular: 3200, salePrice: 5000, saleOn: false },
    });
  });

  it.each([
    [null, BAD_PRICE],
    [undefined, BAD_PRICE],
    [{ regular: 3200, salePrice: '', saleOn: false }, BAD_PRICE],
    [{ regular: '3200', salePrice: null, saleOn: false }, BAD_PRICE],
    [{ regular: '3200', salePrice: '3000', saleOn: 'false' }, BAD_PRICE],
    [{ regular: '3200', salePrice: '3000' }, BAD_PRICE],
  ])('не ті типи з клієнта (%j) — відмова, а не виняток', (input, expected) => {
    expect(parsePriceInput(input as unknown as Parameters<typeof parsePriceInput>[0])).toEqual(
      expected,
    );
  });
});

describe('savePrice', () => {
  const [, LONG_UNIT] = priceUnits(PRODUCTS.DROP02);
  const NEXT = { regular: 3400, salePrice: 3100, saleOn: true };
  const SAVED = { _id: 'DROP02-LONG', regular: 3400, salePrice: 3100, saleOn: true };
  /** Те, що бачить форма, поки документа немає. */
  const REGISTRY = { regular: 3200, salePrice: 3000, saleOn: false };

  const dbWith = (docs: Record<string, unknown>[]) => fakeDb([], [], { prices: docs });

  /** Db, у якій інший пристрій пише одразу після читання документа. */
  const racingDb = (docs: Record<string, unknown>[], write: () => void): Db => {
    const prices = fakeCollection(docs);
    return {
      collection: () => ({
        ...prices,
        findOne: async (filter: Record<string, unknown>) => {
          const doc = structuredClone(await prices.findOne(filter));
          write();
          return doc;
        },
      }),
    } as unknown as Db;
  };

  it('без документа вставляє його', async () => {
    const docs: Record<string, unknown>[] = [];

    expect(await savePrice(dbWith(docs), LONG_UNIT, NEXT, REGISTRY)).toBe('saved');
    expect(docs).toEqual([SAVED]);
  });

  it('оновлює наявний документ, зокрема з акційною ціною null', async () => {
    const docs = [{ _id: 'DROP02-LONG', regular: 3200, salePrice: null, saleOn: false }];
    const seen = { regular: 3200, salePrice: null, saleOn: false };

    expect(await savePrice(dbWith(docs), LONG_UNIT, NEXT, seen)).toBe('saved');
    expect(docs).toEqual([SAVED]);
  });

  it.each([
    { regular: 3100, salePrice: 3000, saleOn: false },
    { regular: 3200, salePrice: null, saleOn: false },
    { regular: 3200, salePrice: 3000, saleOn: true },
  ])('застарілі значення форми %j нічого не міняють', async (seen) => {
    const docs = [{ _id: 'DROP02-LONG', ...REGISTRY }];

    expect(await savePrice(dbWith(docs), LONG_UNIT, NEXT, seen)).toBe('changed');
    expect(docs).toEqual([{ _id: 'DROP02-LONG', ...REGISTRY }]);
  });

  it.each([
    [{ regular: '3200' }, { regular: 3200, salePrice: null, saleOn: false }],
    [{ regular: null, salePrice: 3000, saleOn: 'yes' }, REGISTRY],
    [{}, { regular: 3200, salePrice: null, saleOn: false }],
  ])('зіпсований документ %j виправляється', async (fields, seen) => {
    const docs = [{ _id: 'DROP02-LONG', ...fields }];

    expect(await savePrice(dbWith(docs), LONG_UNIT, NEXT, seen)).toBe('saved');
    expect(docs).toEqual([SAVED]);
  });

  it('документ змінили між читанням і записом — без запису', async () => {
    const docs = [{ _id: 'DROP02-LONG', ...REGISTRY }];
    const db = racingDb(docs, () => (docs[0].regular = 3300));

    expect(await savePrice(db, LONG_UNIT, NEXT, REGISTRY)).toBe('changed');
    expect(docs).toEqual([{ _id: 'DROP02-LONG', ...REGISTRY, regular: 3300 }]);
  });

  it('відсутнє поле заповнили між читанням і записом — без запису', async () => {
    const docs: Record<string, unknown>[] = [{ _id: 'DROP02-LONG', regular: 3200, saleOn: false }];
    const db = racingDb(docs, () => (docs[0].salePrice = 2900));

    const seen = { regular: 3200, salePrice: null, saleOn: false };
    expect(await savePrice(db, LONG_UNIT, NEXT, seen)).toBe('changed');
    expect(docs).toEqual([{ _id: 'DROP02-LONG', regular: 3200, salePrice: 2900, saleOn: false }]);
  });

  it('документ створили між читанням і вставкою — «вже змінили»', async () => {
    const other = { _id: 'DROP02-LONG', regular: 3300, salePrice: null, saleOn: false };
    const docs: Record<string, unknown>[] = [];
    const db = racingDb(docs, () => docs.push({ ...other }));

    expect(await savePrice(db, LONG_UNIT, NEXT, REGISTRY)).toBe('changed');
    expect(docs).toEqual([other]);
  });

  it('інша помилка вставки не ковтається', async () => {
    const db = {
      collection: () => ({
        findOne: async () => null,
        insertOne: async () => {
          throw new Error('db down');
        },
      }),
    } as unknown as Db;

    await expect(savePrice(db, LONG_UNIT, NEXT, REGISTRY)).rejects.toThrow('db down');
  });
});
