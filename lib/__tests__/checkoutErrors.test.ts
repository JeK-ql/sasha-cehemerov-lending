import { describe, it, expect } from 'vitest';
import { checkoutErrorMessage } from '../checkoutErrors';
import { PRODUCTS } from '../products';
import { OUT_OF_STOCK_409, PRICE_CHANGED_409 } from './helpers/checkoutResponses';

const { DROP01, DROP02, PEDAL01 } = PRODUCTS;
const FAILED = { text: 'Не вдалося почати оплату. Спробуйте ще раз.' };

describe('checkoutErrorMessage: ціна змінилася', () => {
  it('сума зросла — кажемо, що знижка завершилася, і віддаємо нові ціни', () => {
    expect(checkoutErrorMessage(DROP02, PRICE_CHANGED_409, 5500)).toEqual({
      text: 'Знижка завершилася. Нова сума: 5800 грн',
      prices: PRICE_CHANGED_409.prices,
    });
  });

  it('сума поменшала — про кінець знижки не пишемо', () => {
    expect(checkoutErrorMessage(DROP02, PRICE_CHANGED_409, 6000).text).toBe(
      'Ціна змінилася. Нова сума: 5800 грн',
    );
  });
});

describe('checkoutErrorMessage: не вистачає на складі', () => {
  it('називає річ і розмір', () => {
    expect(checkoutErrorMessage(DROP02, OUT_OF_STOCK_409, 9000)).toEqual({
      text: 'Лонгслів «ОБожеМій» L: такої кількості вже немає. Зменште кількість або приберіть річ. Якщо ви щойно скасували оплату, річ звільниться протягом 10 хвилин',
      availability: OUT_OF_STOCK_409.availability,
      missing: ['LONG_L'],
    });
  });

  it('дві речі — кожна своїм рядком', () => {
    const body = { ...OUT_OF_STOCK_409, missing: ['TEE_M', 'LONG_L'] };
    const reply = checkoutErrorMessage(DROP02, body, 5500);
    expect(reply.text).toBe(
      'Футболка «Димна Суміш 2017» M: такої кількості вже немає. Зменште кількість або приберіть річ. Якщо ви щойно скасували оплату, річ звільниться протягом 10 хвилин\n' +
        'Лонгслів «ОБожеМій» L: такої кількості вже немає. Зменште кількість або приберіть річ. Якщо ви щойно скасували оплату, річ звільниться протягом 10 хвилин',
    );
    expect(reply.missing).toEqual(['TEE_M', 'LONG_L']);
  });

  it('розмір розпродано повністю — наявність іде далі разом із назвою', () => {
    const availability = { ...OUT_OF_STOCK_409.availability, TEE_XL: false };
    expect(
      checkoutErrorMessage(DROP02, { error: 'out-of-stock', availability, missing: ['TEE_XL'] }, 2500),
    ).toEqual({
      text: 'Футболка «Димна Суміш 2017» XL: такої кількості вже немає. Зменште кількість або приберіть річ. Якщо ви щойно скасували оплату, річ звільниться протягом 10 хвилин',
      availability,
      missing: ['TEE_XL'],
    });
  });

  it('missing порожній (склад повернувся між двома читаннями) — загальний текст', () => {
    const body = { ...OUT_OF_STOCK_409, missing: [] };
    expect(checkoutErrorMessage(DROP02, body, 2500)).toEqual({
      text: 'Речі щойно розібрали. Перевірте кошик і спробуйте ще раз.',
      availability: OUT_OF_STOCK_409.availability,
      missing: [],
    });
  });

  it('футболка «too much яром»: називає розмір, якого не вистачило', () => {
    const availability = { МАЛЕНЬКИЙ: false, СЕРЕДНІЙ: false, ВЕЛИКИЙ: false, МАШИНА: true };
    const body = { error: 'out-of-stock', availability, missing: ['МАШИНА'] };
    expect(checkoutErrorMessage(DROP01, body, 7800)).toEqual({
      text: 'МАШИНА: такої кількості вже немає. Зменште кількість або приберіть річ. Якщо ви щойно скасували оплату, річ звільниться протягом 10 хвилин',
      availability,
      missing: ['МАШИНА'],
    });
  });

  it('педаль: той самий текст, що й раніше, без поради про кількість', () => {
    const body = { error: 'out-of-stock', availability: { STANDARD: false }, missing: ['STANDARD'] };
    expect(checkoutErrorMessage(PEDAL01, body, 13000)).toEqual({
      text: 'На жаль, товар щойно розібрали. Оновили наявність.',
      availability: { STANDARD: false },
    });
  });
});

describe('checkoutErrorMessage: невідома або пошкоджена відповідь', () => {
  const { TEE_M, ...withoutOne } = PRICE_CHANGED_409.prices;

  it.each([
    ['порожнє тіло', null],
    ['не обʼєкт', 'Conflict'],
    ['без error', {}],
    ['чужий error', { error: 'teapot' }],
    ['нова ціна без прайсу', { error: 'price-changed', amount: 5800 }],
    ['у прайсі бракує варіанта', { ...PRICE_CHANGED_409, prices: withoutOne }],
    ['ціна не число', { ...PRICE_CHANGED_409, prices: { ...withoutOne, TEE_M: { ...TEE_M, current: '2600' } } }],
    ['сума не число', { ...PRICE_CHANGED_409, amount: undefined }],
    ['розпродано без подробиць', { error: 'out-of-stock' }],
    ['availability не прапорці', { ...OUT_OF_STOCK_409, availability: { TEE_M: 'no' } }],
    ['missing не список', { ...OUT_OF_STOCK_409, missing: 'LONG_L' }],
  ])('%s', (_name, body) => {
    expect(checkoutErrorMessage(DROP02, body, 5500)).toEqual(FAILED);
  });
});
