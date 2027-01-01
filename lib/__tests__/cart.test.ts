import { describe, it, expect } from 'vitest';
import {
  cartKey,
  changeQuantity,
  draftKey,
  hasUnavailable,
  latestOnly,
  parseCart,
  payableSizes,
  paymentVerdict,
  restoreCart,
} from '../cart';
import { cartTotal, priceList } from '../pricing';
import { PRODUCTS } from '../products';

const DROP = PRODUCTS.DROP02;
const PEDAL = PRODUCTS.PEDAL01;
const EMPTY = { TEE_M: 0, TEE_L: 0, TEE_XL: 0, LONG_M: 0, LONG_L: 0, LONG_XL: 0 };
const DURING_SALE = priceList(DROP, {
  'DROP02-TEE': { regular: 2600, salePrice: 2500, saleOn: true },
  'DROP02-LONG': { regular: 3200, salePrice: 3000, saleOn: true },
});

/** n натискань поспіль: кожне бачить результат попереднього, як в updater. */
const clicks = (sizes: Record<string, number>, key: string, n: number) =>
  Array.from({ length: n }).reduce<Record<string, number>>(
    (s) => changeQuantity(DROP, s, key, 1),
    sizes,
  );

describe('changeQuantity', () => {
  it('ліміт 10 штук спільний для футболки й лонгсліва', () => {
    const full = clicks(clicks(EMPTY, 'TEE_M', 6), 'LONG_L', 4);
    expect(full).toEqual({ ...EMPTY, TEE_M: 6, LONG_L: 4 });
    // Одинадцята річ не додається, і обʼєкт лишається тим самим.
    expect(changeQuantity(DROP, full, 'TEE_XL', 1)).toBe(full);
    expect(changeQuantity(DROP, full, 'LONG_L', 1)).toBe(full);
  });

  it('швидкі натискання не губляться й не пробивають ліміт', () => {
    expect(clicks(EMPTY, 'LONG_M', 7)).toEqual({ ...EMPTY, LONG_M: 7 });
    expect(clicks(EMPTY, 'LONG_M', 15)).toEqual({ ...EMPTY, LONG_M: 10 });
  });

  it('зменшується до нуля й не йде в мінус', () => {
    const one = { ...EMPTY, TEE_L: 1 };
    const none = changeQuantity(DROP, one, 'TEE_L', -1);
    expect(none).toEqual(EMPTY);
    expect(changeQuantity(DROP, none, 'TEE_L', -1)).toBe(none);
    expect(one).toEqual({ ...EMPTY, TEE_L: 1 });
  });

  it('невідомий ключ нічого не додає', () => {
    expect(changeQuantity(DROP, EMPTY, 'МАШИНА', 1)).toBe(EMPTY);
  });
});

describe('restoreCart', () => {
  it.each([null, undefined, 'сміття', 7, [], {}])('пошкоджене сховище %j — порожній кошик', (raw) => {
    expect(restoreCart(DROP, raw)).toEqual(EMPTY);
  });

  it('невідомі ключі, дробові, відʼємні й нечислові значення відкидаються', () => {
    const raw = { TEE_M: 1.5, TEE_L: -2, TEE_XL: '3', LONG_M: 2, LONG_L: null, МАШИНА: 4 };
    expect(restoreCart(DROP, raw)).toEqual({ ...EMPTY, LONG_M: 2 });
  });

  it('12 штук обрізаються до 10 у порядку варіантів', () => {
    expect(restoreCart(DROP, { LONG_XL: 4, TEE_M: 8 })).toEqual({
      ...EMPTY,
      TEE_M: 8,
      LONG_XL: 2,
    });
    expect(restoreCart(DROP, { TEE_M: 12, TEE_L: 1 })).toEqual({ ...EMPTY, TEE_M: 10 });
  });
});

describe('payableSizes', () => {
  const sizes = { ...EMPTY, TEE_M: 1, LONG_L: 2 };

  it('недоступна річ лишається в кошику, але не входить у суму', () => {
    const payable = payableSizes(sizes, { TEE_M: true, LONG_L: false });
    expect(payable).toEqual({ ...EMPTY, TEE_M: 1 });
    expect(cartTotal(DURING_SALE, payable)).toBe(2500);
    expect(sizes).toEqual({ ...EMPTY, TEE_M: 1, LONG_L: 2 });
  });

  it('коли річ знову в наявності, вона знову рахується', () => {
    const payable = payableSizes(sizes, { TEE_M: true, LONG_L: true });
    expect(payable).toEqual({ ...EMPTY, TEE_M: 1, LONG_L: 2 });
    expect(cartTotal(DURING_SALE, payable)).toBe(8500);
  });

  it('поки наявність не відома, доступне все', () => {
    expect(payableSizes(sizes, {})).toEqual({ ...EMPTY, TEE_M: 1, LONG_L: 2 });
  });
});

describe('педаль', () => {
  it.each([null, {}, { STANDARD: 0 }, { STANDARD: 5 }])(
    'завжди 1 штука, що б не лежало в сховищі: %j',
    (raw) => {
      expect(restoreCart(PEDAL, raw)).toEqual({ STANDARD: 1 });
    },
  );

  it('друга педаль не додається', () => {
    const one = { STANDARD: 1 };
    expect(changeQuantity(PEDAL, one, 'STANDARD', 1)).toBe(one);
  });

  it('розпродана педаль дає 0 до сплати', () => {
    expect(payableSizes({ STANDARD: 1 }, { STANDARD: false })).toEqual({ STANDARD: 0 });
  });
});

describe('ключі сховища', () => {
  it('кошик і контакти лежать окремо для кожного товару', () => {
    expect(cartKey('DROP02')).toBe('isus-cart-v1:DROP02');
    expect(draftKey('DROP02')).toBe('isus-checkout-draft-v2:DROP02');
  });
});

describe('paymentVerdict: ok — єдиний випадок, коли кошик очищується', () => {
  it.each([
    // paid=, статус із бази, спроби вичерпано, що на екрані
    ['ok', 'paid', false, 'ok'],
    ['ok', 'failed', false, 'fail'],
    ['ok', 'unknown', false, 'ok'],
    ['ok', 'pending', false, 'checking'],
    ['ok', 'pending', true, 'ok'],
    ['fail', 'paid', false, 'ok'],
    ['fail', 'failed', false, 'fail'],
    ['fail', 'unknown', false, 'fail'],
    ['fail', 'pending', false, 'checking'],
    ['fail', 'pending', true, 'fail'],
    // Номера замовлення немає — віримо адресі.
    ['ok', null, false, 'ok'],
    ['fail', null, false, 'fail'],
  ] as const)('paid=%s, статус %s, остання спроба %s → %s', (state, status, last, expected) => {
    expect(paymentVerdict(state, status, last)).toBe(expected);
  });
});

describe('parseCart: сирий рядок зі сховища', () => {
  it('читає збережений кошик', () => {
    expect(parseCart(DROP, '{"TEE_M":2,"LONG_XL":1}')).toEqual({ ...EMPTY, TEE_M: 2, LONG_XL: 1 });
  });

  it.each([null, '{broken', 'null', '7'])('ключ прибрано або зіпсовано (%j) — порожній кошик', (raw) => {
    expect(parseCart(DROP, raw)).toEqual(EMPTY);
  });

  it('у педалі й без ключа 1 штука', () => {
    expect(parseCart(PEDAL, null)).toEqual({ STANDARD: 1 });
  });
});

describe('hasUnavailable: чи є чого перепитувати', () => {
  it.each([
    [null, false],
    [{}, false],
    [{ TEE_M: true, LONG_L: true }, false],
    [{ TEE_M: true, LONG_L: false }, true],
    [{ STANDARD: false }, true],
  ])('%j → %s', (available, expected) => {
    expect(hasUnavailable(available)).toBe(expected);
  });
});

describe('latestOnly: відповідь, яку вже випередили, не застосовується', () => {
  it('чинна лише остання заявка', () => {
    const claim = latestOnly();
    const slow = claim();
    expect(slow()).toBe(true);
    const fresh = claim();
    expect(slow()).toBe(false);
    expect(fresh()).toBe(true);
  });
});
