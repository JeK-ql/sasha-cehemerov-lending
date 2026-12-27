import { describe, it, expect } from 'vitest';
import { checkoutSchema, emptySizes, restoreDraftSizes } from '../checkoutSchema';
import { PRODUCTS, variantKeys } from '../products';

const npOrder = {
  fullName: 'Чемеров Олександр',
  phone: '+380671234567',
  email: 'a@b.com',
  sizes: { МАЛЕНЬКИЙ: 0, СЕРЕДНІЙ: 1, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 0 },
  deliveryMode: 'np' as const,
  city: 'Львів',
  cityRef: 'ref-1',
  deliveryType: 'warehouse' as const,
  warehouse: 'Відділення №1',
  country: 'Україна',
  street: '',
  building: '',
  flat: '',
  zip: '',
};

const otherOrder = {
  ...npOrder,
  deliveryMode: 'other' as const,
  cityRef: '',
  warehouse: '',
  country: 'Польща',
  city: 'Kraków',
  street: 'ul. Floriańska',
  building: '12',
  flat: '3',
  zip: '31-019',
};

describe('checkoutSchema - базові поля', () => {
  it('accepts a valid NP order', () => {
    expect(checkoutSchema.safeParse(npOrder).success).toBe(true);
  });
  it('rejects a single-word name', () => {
    expect(checkoutSchema.safeParse({ ...npOrder, fullName: 'Іван' }).success).toBe(false);
  });
  it('rejects a bad email', () => {
    expect(checkoutSchema.safeParse({ ...npOrder, email: 'nope' }).success).toBe(false);
  });
});

describe('checkoutSchema - телефон (міжнародний + українські форми)', () => {
  const PHONE_MSG = 'Невірний телефон. Приклади: +380671234567, 0671234567, 380671234567';

  it('accepts a Ukrainian +380 number', () => {
    expect(checkoutSchema.safeParse({ ...npOrder, phone: '+380671234567' }).success).toBe(true);
  });
  it('accepts a foreign number', () => {
    expect(checkoutSchema.safeParse({ ...npOrder, phone: '+48123456789' }).success).toBe(true);
  });
  it('accepts spaces and dashes inside the number', () => {
    expect(checkoutSchema.safeParse({ ...npOrder, phone: '+48 123-456-789' }).success).toBe(true);
  });
  it.each([
    ['0XXXXXXXXX (local)', '0938187709'],
    ['380XXXXXXXXX (no +)', '380671234567'],
    ['80XXXXXXXXX (old 8-prefix)', '80671234567'],
    ['local with spaces/dashes', '093 818-77-09'],
  ] as const)('accepts a Ukrainian number: %s', (_label, phone) => {
    expect(checkoutSchema.safeParse({ ...npOrder, phone }).success).toBe(true);
  });
  it('rejects a bare number that matches no accepted form', () => {
    const res = checkoutSchema.safeParse({ ...npOrder, phone: '123456789012' });
    expect(res.success).toBe(false);
    if (!res.success) {
      const issue = res.error.issues.find((i) => i.path[0] === 'phone');
      expect(issue?.message).toBe(PHONE_MSG);
    }
  });
  it('rejects a too-short international number', () => {
    const res = checkoutSchema.safeParse({ ...npOrder, phone: '+38012' });
    expect(res.success).toBe(false);
    if (!res.success) {
      const issue = res.error.issues.find((i) => i.path[0] === 'phone');
      expect(issue?.message).toBe(PHONE_MSG);
    }
  });
  it('rejects a too-long number', () => {
    expect(checkoutSchema.safeParse({ ...npOrder, phone: '+1234567890123456' }).success).toBe(false);
  });
  it('rejects a Ukrainian local number of the wrong length', () => {
    expect(checkoutSchema.safeParse({ ...npOrder, phone: '093818770' }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...npOrder, phone: '09381877099' }).success).toBe(false);
  });
});

describe('checkoutSchema - розміри (мультирозмірне замовлення)', () => {
  it('accepts a single size with quantity', () => {
    expect(
      checkoutSchema.safeParse({
        ...npOrder,
        sizes: { МАЛЕНЬКИЙ: 0, СЕРЕДНІЙ: 3, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 0 },
      }).success,
    ).toBe(true);
  });
  it('accepts a mix of sizes in one order', () => {
    expect(
      checkoutSchema.safeParse({
        ...npOrder,
        sizes: { МАЛЕНЬКИЙ: 2, СЕРЕДНІЙ: 1, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 0 },
      }).success,
    ).toBe(true);
  });
  it('rejects an all-zero order with the size message', () => {
    const res = checkoutSchema.safeParse({
      ...npOrder,
      sizes: { МАЛЕНЬКИЙ: 0, СЕРЕДНІЙ: 0, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 0 },
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      const issue = res.error.issues.find((i) => i.path[0] === 'sizes');
      expect(issue?.message).toBe('Оберіть розмір');
    }
  });
  it('rejects more than 10 items total — first sizes issue is Ukrainian', () => {
    const res = checkoutSchema.safeParse({
      ...npOrder,
      sizes: { МАЛЕНЬКИЙ: 5, СЕРЕДНІЙ: 5, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 1, МАШИНА: 0 },
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      const issue = res.error.issues.find((i) => i.path[0] === 'sizes');
      expect(issue?.message).toBe('Максимум 10 шт. у замовленні');
      // Це саме те, що читає validateCheckout(): перший елемент масиву
      // помилок поля, а не перший знайдений issue за фільтром.
      expect(res.error.flatten().fieldErrors.sizes?.[0]).toBe(
        'Максимум 10 шт. у замовленні',
      );
    }
  });
  it('rejects a negative count with a Ukrainian message, not Zod’s built-in English one', () => {
    const res = checkoutSchema.safeParse({
      ...npOrder,
      sizes: { МАЛЕНЬКИЙ: -1, СЕРЕДНІЙ: 2, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 0 },
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.flatten().fieldErrors.sizes?.[0]).toBe(
        'Кількість не може бути відʼємною',
      );
    }
  });
  it('rejects a fractional count with a Ukrainian message, not Zod’s built-in English one', () => {
    const res = checkoutSchema.safeParse({
      ...npOrder,
      sizes: { МАЛЕНЬКИЙ: 1.5, СЕРЕДНІЙ: 0, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 0 },
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.flatten().fieldErrors.sizes?.[0]).toBe(
        'Кількість має бути цілим числом',
      );
    }
  });
  it('rejects a missing size key', () => {
    expect(
      checkoutSchema.safeParse({
        ...npOrder,
        sizes: { МАЛЕНЬКИЙ: 1, СЕРЕДНІЙ: 0 },
      }).success,
    ).toBe(false);
  });
  it('набір ключів звіряється з реєстром товарів, а не з константою', () => {
    // Якщо в реєстрі зʼявиться четвертий варіант, а форма надішле три —
    // валідація має впасти, а не мовчки прочитати undefined.
    const res = checkoutSchema.safeParse({
      ...npOrder,
      sizes: Object.fromEntries(
        variantKeys(PRODUCTS.DROP01).map((k, i) => [k, i === 0 ? 1 : 0]),
      ),
    });
    expect(res.success).toBe(true);
  });
});

describe('checkoutSchema - режим «Нова Пошта»', () => {
  it('rejects a missing city', () => {
    const res = checkoutSchema.safeParse({ ...npOrder, city: '' });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues.find((i) => i.path[0] === 'city')?.message).toBe('Оберіть місто');
    }
  });
  it('rejects a missing warehouse with the Ukrainian message', () => {
    const res = checkoutSchema.safeParse({ ...npOrder, warehouse: '' });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues.find((i) => i.path[0] === 'warehouse')?.message).toBe(
        'Оберіть відділення або поштомат',
      );
    }
  });
  it('does not require country/street/zip in NP mode', () => {
    expect(
      checkoutSchema.safeParse({ ...npOrder, country: '', street: '', zip: '' }).success,
    ).toBe(true);
  });
});

describe('checkoutSchema - режим «Інше» (Укрпошта/світ)', () => {
  it('accepts a valid international order', () => {
    expect(checkoutSchema.safeParse(otherOrder).success).toBe(true);
  });
  it('does not require cityRef/warehouse in other mode', () => {
    expect(checkoutSchema.safeParse({ ...otherOrder, cityRef: '', warehouse: '' }).success).toBe(true);
  });
  it.each([
    ['country', 'Вкажіть країну'],
    ['city', 'Вкажіть місто'],
    ['street', 'Вкажіть вулицю'],
    ['building', 'Вкажіть будинок'],
    ['zip', 'Вкажіть поштовий індекс'],
  ] as const)('rejects a missing %s', (field, message) => {
    const res = checkoutSchema.safeParse({ ...otherOrder, [field]: '' });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues.find((i) => i.path[0] === field)?.message).toBe(message);
    }
  });
  it('accepts an empty flat (optional)', () => {
    expect(checkoutSchema.safeParse({ ...otherOrder, flat: '' }).success).toBe(true);
  });
});

describe('checkoutSchema - вибір товару', () => {
  it('без productId форма трактується як футболка', () => {
    expect(checkoutSchema.safeParse(npOrder).success).toBe(true);
  });

  it('невідомий productId відхиляється', () => {
    const res = checkoutSchema.safeParse({
      ...npOrder,
      productId: 'НЕМАЄ',
      sizes: { STANDARD: 1 },
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues.find((i) => i.path[0] === 'productId')?.message).toBe(
        'Невідомий товар',
      );
    }
  });

  it('ключі варіантів чужого товару відхиляються', () => {
    expect(
      checkoutSchema.safeParse({
        ...npOrder,
        productId: 'PEDAL01',
        sizes: { СЕРЕДНІЙ: 1 },
      }).success,
    ).toBe(false);
  });

  it('зайвий ключ поверх правильних відхиляється', () => {
    expect(
      checkoutSchema.safeParse({
        ...npOrder,
        sizes: { МАЛЕНЬКИЙ: 1, СЕРЕДНІЙ: 0, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 0, ГІГАНТСЬКИЙ: 1 },
      }).success,
    ).toBe(false);
  });
});

describe('checkoutSchema - ліміт кількості залежить від товару', () => {
  const pedal = { ...npOrder, productId: 'PEDAL01' };

  it('педаль: одна штука проходить', () => {
    expect(checkoutSchema.safeParse({ ...pedal, sizes: { STANDARD: 1 } }).success).toBe(
      true,
    );
  });

  it('педаль: дві штуки відхиляються — «Максимум 1 шт. у замовленні»', () => {
    const res = checkoutSchema.safeParse({ ...pedal, sizes: { STANDARD: 2 } });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues.find((i) => i.path[0] === 'sizes')?.message).toBe(
        'Максимум 1 шт. у замовленні',
      );
    }
  });

  it('педаль: 11 штук — перша помилка по sizes українська, без слідів HARD_MAX', () => {
    // Раніше значення понад HARD_MAX=10 ловилося ще на рівні z.record і
    // додавало ДРУГИЙ, англомовний issue («Number must be...») поряд з
    // правильним. validateCheckout() бере лише flattened[0] — саме його
    // тут і перевіряємо.
    const res = checkoutSchema.safeParse({ ...pedal, sizes: { STANDARD: 11 } });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.flatten().fieldErrors.sizes?.[0]).toBe(
        'Максимум 1 шт. у замовленні',
      );
    }
  });

  it('педаль: нуль штук відхиляється без згадки про розмір', () => {
    const res = checkoutSchema.safeParse({ ...pedal, sizes: { STANDARD: 0 } });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues.find((i) => i.path[0] === 'sizes')?.message).toBe(
        'Товар недоступний',
      );
    }
  });

  it('футболка: десять штук проходять, одинадцята — ні', () => {
    expect(
      checkoutSchema.safeParse({
        ...npOrder,
        sizes: { МАЛЕНЬКИЙ: 10, СЕРЕДНІЙ: 0, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 0 },
      }).success,
    ).toBe(true);
    expect(
      checkoutSchema.safeParse({
        ...npOrder,
        sizes: { МАЛЕНЬКИЙ: 10, СЕРЕДНІЙ: 1, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 0 },
      }).success,
    ).toBe(false);
  });
});

describe('checkoutSchema - сума, яку бачив покупець', () => {
  it('необовʼязкова: без неї форма валідна', () => {
    expect(checkoutSchema.safeParse(npOrder).success).toBe(true);
  });

  it('ціла невідʼємна проходить і лишається в результаті', () => {
    const res = checkoutSchema.safeParse({ ...npOrder, expectedAmount: 5500 });
    expect(res.success && res.data.expectedAmount).toBe(5500);
  });

  it.each([-1, 5500.5, '5500', Number.NaN, Number.POSITIVE_INFINITY, null])(
    'зіпсоване значення %s відхиляється',
    (expectedAmount) => {
      expect(checkoutSchema.safeParse({ ...npOrder, expectedAmount }).success).toBe(false);
    },
  );
});

describe('emptySizes', () => {
  it('футболка стартує з нулів — розмір обирає покупець', () => {
    expect(emptySizes(PRODUCTS.DROP01)).toEqual({
      МАЛЕНЬКИЙ: 0,
      СЕРЕДНІЙ: 0,
      'СЕРЕДНІЙ ЛОНГ': 0,
      ВЕЛИКИЙ: 0,
      МАШИНА: 0,
    });
  });

  it('педаль стартує з однієї штуки — вибирати нічого', () => {
    expect(emptySizes(PRODUCTS.PEDAL01)).toEqual({ STANDARD: 1 });
  });
});

describe('restoreDraftSizes', () => {
  it('кошик, збережений із чотирма розмірами, доповнюється ЛОНГОМ і проходить схему', () => {
    const sizes = restoreDraftSizes(PRODUCTS.DROP01, {
      МАЛЕНЬКИЙ: 0,
      СЕРЕДНІЙ: 2,
      ВЕЛИКИЙ: 0,
      МАШИНА: 3,
    });
    expect(sizes).toEqual({ МАЛЕНЬКИЙ: 0, СЕРЕДНІЙ: 2, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 3 });
    expect(checkoutSchema.safeParse({ ...npOrder, sizes }).success).toBe(true);
  });

  it('чернетка з трьома розмірами доповнюється рештою і проходить схему', () => {
    const sizes = restoreDraftSizes(PRODUCTS.DROP01, { МАЛЕНЬКИЙ: 1, СЕРЕДНІЙ: 0, ВЕЛИКИЙ: 0 });
    expect(sizes).toEqual({ МАЛЕНЬКИЙ: 1, СЕРЕДНІЙ: 0, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 0 });
    expect(checkoutSchema.safeParse({ ...npOrder, sizes }).success).toBe(true);
  });

  it('ключі, яких більше немає в реєстрі, і биті значення відкидаються', () => {
    expect(
      restoreDraftSizes(PRODUCTS.DROP01, { ГІГАНТСЬКИЙ: 3, СЕРЕДНІЙ: -1, ВЕЛИКИЙ: 1.5, МАЛЕНЬКИЙ: 1 }),
    ).toEqual({ МАЛЕНЬКИЙ: 1, СЕРЕДНІЙ: 0, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 0 });
  });

  it('без чернетки — порожній стан', () => {
    expect(restoreDraftSizes(PRODUCTS.DROP01, undefined)).toEqual(emptySizes(PRODUCTS.DROP01));
  });

  it('одноваріантний товар завжди стартує з однієї штуки, чернетка ігнорується', () => {
    expect(restoreDraftSizes(PRODUCTS.PEDAL01, { STANDARD: 0 })).toEqual({ STANDARD: 1 });
  });
});
