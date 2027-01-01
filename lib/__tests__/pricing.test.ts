import { describe, it, expect } from 'vitest';
import { cartTotal, isOnSale, priceList, samePrices, unitPrice, type StoredPrices } from '../pricing';
import { priceUnits, PRODUCTS } from '../products';

const { DROP01, DROP02, PEDAL01 } = PRODUCTS;
const [TEE_UNIT, LONG_UNIT] = priceUnits(DROP02);

const LONG_SALE: StoredPrices = {
  'DROP02-LONG': { regular: 3200, salePrice: 3000, saleOn: true },
};
const DROP_SALE: StoredPrices = {
  'DROP02-TEE': { regular: 2600, salePrice: 2500, saleOn: true },
  ...LONG_SALE,
};

// Дві футболки й один лонгслів — кошик, на якому видно, що кожна річ
// рахується за своєю ціною.
const MIXED = { TEE_M: 1, TEE_L: 1, TEE_XL: 0, LONG_M: 0, LONG_L: 0, LONG_XL: 1 };

/** Документ футболки з бази, яким він може прийти: типи ніхто не гарантує. */
const teeDoc = (fields: Record<string, unknown>) =>
  ({ 'DROP02-TEE': { regular: 2600, salePrice: 2500, saleOn: true, ...fields } }) as StoredPrices;

describe('priceList: без документів у базі', () => {
  it('футболка 2600, лонгслів 3200, акції немає', () => {
    const prices = priceList(DROP02, {});
    for (const key of ['TEE_M', 'TEE_L', 'TEE_XL']) {
      expect(prices[key]).toEqual({ regular: 2600, current: 2600 });
    }
    for (const key of ['LONG_M', 'LONG_L', 'LONG_XL']) {
      expect(prices[key]).toEqual({ regular: 3200, current: 3200 });
    }
  });

  it('«too much яром» 2600, педаль 13000', () => {
    expect(priceList(DROP01, {})['МАШИНА']).toEqual({ regular: 2600, current: 2600 });
    expect(priceList(PEDAL01, {})).toEqual({ STANDARD: { regular: 13000, current: 13000 } });
  });

  it('unitPrice віддає початкову акційну ціну з вимкненою акцією', () => {
    expect(unitPrice(TEE_UNIT, {})).toEqual({ regular: 2600, salePrice: 2500, saleOn: false });
    expect(unitPrice(LONG_UNIT, {})).toEqual({ regular: 3200, salePrice: 3000, saleOn: false });
  });
});

describe('priceList: ціни з бази', () => {
  it('акція на лонгслів: усі три розміри 3000 замість 3200, футболка лишається 2600', () => {
    const prices = priceList(DROP02, LONG_SALE);
    for (const key of ['LONG_M', 'LONG_L', 'LONG_XL']) {
      expect(prices[key]).toEqual({ regular: 3200, current: 3000 });
    }
    for (const key of ['TEE_M', 'TEE_L', 'TEE_XL']) {
      expect(prices[key]).toEqual({ regular: 2600, current: 2600 });
    }
  });

  it('вимкнена акція лишає звичайну ціну з бази', () => {
    const stored = teeDoc({ regular: 2800, saleOn: false });
    expect(priceList(DROP02, stored).TEE_M).toEqual({ regular: 2800, current: 2800 });
    expect(unitPrice(TEE_UNIT, stored)).toEqual({ regular: 2800, salePrice: 2500, saleOn: false });
  });

  it('«too much яром» і педаль беруть свої документи', () => {
    const stored: StoredPrices = {
      'DROP01-OVERSIZE': { regular: 2700, salePrice: 2400, saleOn: true },
      'PEDAL01-DYMNA-SUMISH': { regular: 14000, salePrice: null, saleOn: false },
    };
    expect(priceList(DROP01, stored)['МАЛЕНЬКИЙ']).toEqual({ regular: 2700, current: 2400 });
    expect(priceList(PEDAL01, stored)).toEqual({ STANDARD: { regular: 14000, current: 14000 } });
  });
});

describe('priceList: зіпсований документ', () => {
  it.each([0, -5, 2700.5, '2700', null, undefined])(
    'звичайна ціна %j — береться ціна з реєстру',
    (regular) => {
      const stored = teeDoc({ regular, saleOn: false });
      expect(priceList(DROP02, stored).TEE_M).toEqual({ regular: 2600, current: 2600 });
    },
  );

  it.each([0, -5, 2999.5, '2500', null, undefined, 2600, 3000])(
    'акційна ціна %j — акція не діє',
    (salePrice) => {
      const stored = teeDoc({ salePrice });
      expect(priceList(DROP02, stored).TEE_M).toEqual({ regular: 2600, current: 2600 });
      expect(unitPrice(TEE_UNIT, stored).saleOn).toBe(false);
    },
  );

  it.each(['true', 1, undefined])('saleOn: %j — акція не діє', (saleOn) => {
    expect(priceList(DROP02, teeDoc({ saleOn })).TEE_M).toEqual({ regular: 2600, current: 2600 });
  });
});

describe('isOnSale', () => {
  it('є лише там, де брати треба менше за звичайну', () => {
    expect(isOnSale({ regular: 3200, current: 3000 })).toBe(true);
    expect(isOnSale({ regular: 3200, current: 3200 })).toBe(false);
  });
});

describe('cartTotal', () => {
  it('змішаний кошик з акцією — 8000', () => {
    expect(cartTotal(priceList(DROP02, DROP_SALE), MIXED)).toBe(8000);
  });

  it('той самий кошик без акції — 8400', () => {
    expect(cartTotal(priceList(DROP02, {}), MIXED)).toBe(8400);
  });

  it('кількість множиться на ціну своєї позиції', () => {
    expect(cartTotal(priceList(DROP02, {}), { TEE_XL: 3, LONG_M: 2 })).toBe(14200);
  });
});

describe('samePrices', () => {
  it('новий обʼєкт із тими самими цінами — те саме', () => {
    expect(samePrices(priceList(DROP02, {}), priceList(DROP02, {}))).toBe(true);
  });

  it('увімкнена акція — інші ціни', () => {
    expect(samePrices(priceList(DROP02, DROP_SALE), priceList(DROP02, {}))).toBe(false);
  });
});
