import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { connection } from 'next/server';
import { getDb } from '../mongo';
import { PRODUCTS } from '../products';
import { readPrices, shopPrices } from '../prices';
import { fakeDb } from './helpers/fakeMongo';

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
