import { describe, it, expect } from 'vitest';
import { cartTotal, priceList, saleLabel, saleLastDay, samePrices } from '../pricing';
import { PRODUCTS } from '../products';

const SALE = { startsAt: '2026-12-28T00:00:00+02:00', endsAt: '2027-01-01T00:00:00+02:00' };
const LAST_SECOND = new Date('2026-12-31T23:59:59+02:00');
const AFTER = new Date('2027-01-01T00:00:00+02:00');

// Дві футболки й один лонгслів — кошик, на якому видно, що кожна річ
// рахується за своєю ціною.
const MIXED = { TEE_M: 1, TEE_L: 1, TEE_XL: 0, LONG_M: 0, LONG_L: 0, LONG_XL: 1 };

describe('priceList: межі знижки', () => {
  it('в останню секунду 31.12 за Києвом футболка 2500, лонгслів 3000', () => {
    const prices = priceList(PRODUCTS.DROP02, LAST_SECOND);
    for (const key of ['TEE_M', 'TEE_L', 'TEE_XL']) {
      expect(prices[key]).toEqual({ regular: 2600, current: 2500, sale: SALE });
    }
    for (const key of ['LONG_M', 'LONG_L', 'LONG_XL']) {
      expect(prices[key]).toEqual({ regular: 3200, current: 3000, sale: SALE });
    }
  });

  it('рівно опівночі 01.01 діють 2600 і 3200 без знижки', () => {
    const prices = priceList(PRODUCTS.DROP02, AFTER);
    expect(prices.TEE_M).toEqual({ regular: 2600, current: 2600, sale: null });
    expect(prices.LONG_M).toEqual({ regular: 3200, current: 3200, sale: null });
  });

  it('знижка вмикається рівно в startsAt, а до того ціна звичайна', () => {
    const before = priceList(PRODUCTS.DROP02, new Date('2026-12-27T23:59:59+02:00'));
    expect(before.TEE_M).toEqual({ regular: 2600, current: 2600, sale: null });

    const start = priceList(PRODUCTS.DROP02, new Date('2026-12-28T00:00:00+02:00'));
    expect(start.TEE_M.current).toBe(2500);
  });

  it('педаль коштує 13000 без знижки в будь-який час', () => {
    for (const now of [new Date('2026-12-27T12:00:00+02:00'), LAST_SECOND, AFTER]) {
      expect(priceList(PRODUCTS.PEDAL01, now)).toEqual({
        STANDARD: { regular: 13000, current: 13000, sale: null },
      });
    }
  });

  it('варіант без власної ціни бере ціну товару', () => {
    expect(priceList(PRODUCTS.DROP01, LAST_SECOND)['МАШИНА']).toEqual({
      regular: 2600,
      current: 2600,
      sale: null,
    });
  });
});

describe('cartTotal', () => {
  it('змішаний кошик під час знижки — 8000', () => {
    expect(cartTotal(priceList(PRODUCTS.DROP02, LAST_SECOND), MIXED)).toBe(8000);
  });

  it('той самий кошик після знижки — 8400', () => {
    expect(cartTotal(priceList(PRODUCTS.DROP02, AFTER), MIXED)).toBe(8400);
  });

  it('кількість множиться на ціну своєї позиції', () => {
    expect(cartTotal(priceList(PRODUCTS.DROP02, AFTER), { TEE_XL: 3, LONG_M: 2 })).toBe(14200);
  });
});

// Ці два тести ганяються ще й з TZ=UTC та TZ=Europe/Kyiv: дата не має
// залежати від пояса машини.
describe('дати знижки за Києвом', () => {
  it('підпис показує перший і останній день включно', () => {
    expect(saleLabel(SALE)).toBe('знижка 28.12–31.12');
  });

  it('останній день — доба перед endsAt, а не доба самого endsAt', () => {
    expect(saleLastDay('2027-01-01T00:00:00+02:00')).toBe('2026-12-31');
  });
});

describe('samePrices', () => {
  it('новий обʼєкт із тими самими цінами — те саме', () => {
    expect(samePrices(priceList(PRODUCTS.DROP02, AFTER), priceList(PRODUCTS.DROP02, AFTER))).toBe(true);
  });

  it('кінець знижки — інші ціни', () => {
    expect(
      samePrices(priceList(PRODUCTS.DROP02, LAST_SECOND), priceList(PRODUCTS.DROP02, AFTER)),
    ).toBe(false);
  });
});
