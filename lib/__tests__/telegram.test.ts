import { describe, it, expect } from 'vitest';
import { formatPendingOrderMessage, formatPaidMessage, formatRefundedMessage } from '../telegram';
import { PRODUCTS } from '../products';

const base = {
  orderReference: 'DROP01-9',
  product: PRODUCTS.DROP01,
  fullName: 'Чемеров Олександр',
  phone: '+380671234567',
  email: 'sasha@mail.com',
  sizes: { МАЛЕНЬКИЙ: 0, СЕРЕДНІЙ: 2, ВЕЛИКИЙ: 0, МАШИНА: 0 },
  amount: 5200,
  deliveryMode: 'np' as const,
  city: 'Львів',
  warehouse: 'Відділення №1',
  country: '',
  street: '',
  building: '',
  flat: '',
  zip: '',
};

describe('formatPendingOrderMessage', () => {
  it('includes order, buyer and NP delivery fields', () => {
    const msg = formatPendingOrderMessage(base);
    expect(msg).toContain('DROP01-9');
    expect(msg).toContain('СЕРЕДНІЙ ×2');
    expect(msg).not.toContain('МАЛЕНЬКИЙ');
    expect(msg).toContain('5200');
    expect(msg).toContain('Чемеров Олександр');
    expect(msg).toContain('+380671234567');
    expect(msg).toContain('sasha@mail.com');
    expect(msg).toContain('Нова Пошта');
    expect(msg).toContain('Львів');
    expect(msg).toContain('Відділення №1');
    expect(msg).toContain('очікує оплати');
  });

  it('formats the other-mode address with country, street and zip', () => {
    const msg = formatPendingOrderMessage({
      ...base,
      deliveryMode: 'other',
      city: 'Kraków',
      warehouse: '',
      country: 'Польща',
      street: 'ul. Floriańska',
      building: '12',
      flat: '3',
      zip: '31-019',
    });
    expect(msg).toContain('Укрпошта');
    expect(msg).toContain('Польща');
    expect(msg).toContain('Kraków');
    expect(msg).toContain('ul. Floriańska');
    expect(msg).toContain('буд. 12');
    expect(msg).toContain('кв. 3');
    expect(msg).toContain('31-019');
  });

  it('omits the flat part when flat is empty', () => {
    const msg = formatPendingOrderMessage({
      ...base,
      deliveryMode: 'other',
      country: 'Польща',
      street: 'ul. Floriańska',
      building: '12',
      flat: '',
      zip: '31-019',
    });
    expect(msg).not.toContain('кв.');
  });

  it('екранує HTML у полях покупця — «<» в адресі не ламає parse_mode', () => {
    const msg = formatPendingOrderMessage({
      ...base,
      fullName: 'Тест <b>Жирний</b> & Ко',
      city: 'Київ',
      warehouse: 'вул. Шевченка <буд. 5>',
    });
    expect(msg).not.toContain('<b>Жирний</b>');
    expect(msg).toContain('&lt;b&gt;Жирний&lt;/b&gt; &amp; Ко');
    expect(msg).toContain('вул. Шевченка &lt;буд. 5&gt;');
    // Службова розмітка повідомлення лишається живою
    expect(msg).toContain('<b>Покупець:</b>');
  });

  it('lists every size with a non-zero count, comma-separated', () => {
    const msg = formatPendingOrderMessage({
      ...base,
      sizes: { МАЛЕНЬКИЙ: 2, СЕРЕДНІЙ: 1, ВЕЛИКИЙ: 0, МАШИНА: 0 },
    });
    expect(msg).toContain('МАЛЕНЬКИЙ ×2, СЕРЕДНІЙ ×1');
    expect(msg).not.toContain('ВЕЛИКИЙ');
  });

  it('назва товару в заявці береться з переданого товару, а не з константи', () => {
    const msg = formatPendingOrderMessage({
      orderReference: 'PEDAL01-1754200000000ab3z',
      product: PRODUCTS.PEDAL01,
      fullName: 'Олександр Чемеров',
      phone: '0671234567',
      email: 't@t.ua',
      sizes: { STANDARD: 1 },
      amount: 3000,
      deliveryMode: 'np',
      city: 'Київ',
      warehouse: 'Відділення №1',
      country: '',
      street: '',
      building: '',
      flat: '',
      zip: '',
    });
    expect(msg).toContain('Димна Суміш');
    expect(msg).not.toContain('too much');
    expect(msg).toContain('STANDARD ×1');
  });
});

// Тексти, які менеджери отримують зараз: вписані цілком, щоб зміна
// форматувальника не зсунула в них жодного символа.
describe('formatPendingOrderMessage — незмінні тексти', () => {
  it('педаль', () => {
    const msg = formatPendingOrderMessage({
      ...base,
      orderReference: 'PEDAL01-1754200000000ab3z',
      product: PRODUCTS.PEDAL01,
      sizes: { STANDARD: 1 },
      amount: 13000,
    });
    expect(msg).toBe(
      [
        '🕓 <b>Заявка (очікує оплати)</b>',
        '<b>№:</b> PEDAL01-1754200000000ab3z',
        '<b>Товар:</b> Димна Суміш · STANDARD ×1',
        '<b>Сума:</b> 13000 ₴',
        '',
        '<b>Покупець:</b> Чемеров Олександр',
        '<b>Телефон:</b> +380671234567',
        '<b>E-mail:</b> sasha@mail.com',
        '',
        '<b>Доставка:</b> Нова Пошта: Львів, Відділення №1',
      ].join('\n'),
    );
  });

  it('спільний кошик називає речі з розмірами, без технічних ключів', () => {
    const msg = formatPendingOrderMessage({
      ...base,
      orderReference: 'DROP02-1798632000000ab3z',
      product: PRODUCTS.DROP02,
      sizes: { TEE_M: 0, TEE_L: 2, TEE_XL: 0, LONG_M: 1, LONG_L: 0, LONG_XL: 0 },
      amount: 8000,
    });
    expect(msg).toContain(
      '<b>Товар:</b> Футболка й лонгслів «Димна Суміш» · ' +
        'Футболка «Димна Суміш 2017» L ×2, Лонгслів «ОБожеМій» M ×1\n',
    );
    expect(msg).not.toMatch(/TEE_|LONG_/);
  });

  it('стара футболка DROP01', () => {
    const msg = formatPendingOrderMessage({
      ...base,
      sizes: { МАЛЕНЬКИЙ: 1, СЕРЕДНІЙ: 2, ВЕЛИКИЙ: 0, МАШИНА: 0 },
      amount: 7800,
    });
    expect(msg).toBe(
      [
        '🕓 <b>Заявка (очікує оплати)</b>',
        '<b>№:</b> DROP01-9',
        '<b>Товар:</b> too much яром too much долиною · МАЛЕНЬКИЙ ×1, СЕРЕДНІЙ ×2',
        '<b>Сума:</b> 7800 ₴',
        '',
        '<b>Покупець:</b> Чемеров Олександр',
        '<b>Телефон:</b> +380671234567',
        '<b>E-mail:</b> sasha@mail.com',
        '',
        '<b>Доставка:</b> Нова Пошта: Львів, Відділення №1',
      ].join('\n'),
    );
  });
});

describe('formatPaidMessage', () => {
  it('mentions the order reference and amount', () => {
    const msg = formatPaidMessage('DROP01-9', 5200);
    expect(msg).toContain('DROP01-9');
    expect(msg).toContain('5200');
    expect(msg).toContain('Оплату підтверджено');
  });
});

describe('formatRefundedMessage', () => {
  it('містить номер, суму і явну інструкцію менеджеру', () => {
    const msg = formatRefundedMessage('PEDAL01-1754200000000ab3z', 3000, 'refunded');
    expect(msg).toBe(
      [
        '↩️ <b>Повернення коштів</b>',
        '<b>№:</b> PEDAL01-1754200000000ab3z',
        '<b>Сума:</b> 3000 ₴',
        '',
        'Одиниця складу автоматично НЕ повернена.',
        'Якщо товар фізично повернувся у продаж — додайте його в адмінці.',
      ].join('\n'),
    );
  });

  it.each([
    'refunded',
    'refunded-restocked',
    'refunded-already-back',
    'already-refunded',
    'already-refunded-restocked',
    'already-refunded-unknown',
    'unknown',
  ] as const)('%s — без команди seed:stock і без адреси адмінки', (result) => {
    const msg = formatRefundedMessage('PEDAL01-7', 3000, result);
    expect(msg).not.toContain('seed:stock');
    expect(msg).not.toContain('administration-chemerov-land');
  });

  it('повторний колбек позначається окремо', () => {
    expect(formatRefundedMessage('PEDAL01-1', 3000, 'already-refunded')).toContain(
      'повторний',
    );
  });

  it('екранує HTML у номері замовлення', () => {
    expect(formatRefundedMessage('<b>x</b>', 1, 'refunded')).toContain('&lt;b&gt;');
  });

  // Регрес на баг: released-заявка (склад уже повернутий раніше) не має
  // казати «поверніть вручну npm run seed:stock» — одиниця вже на складі.
  it('refunded-already-back не радить seed:stock і каже, що дій не треба', () => {
    const msg = formatRefundedMessage('PEDAL01-2', 3000, 'refunded-already-back');
    expect(msg).not.toContain('seed:stock');
    expect(msg).toContain('додаткових дій не потрібно');
  });

  it('refunded-restocked не радить seed:stock', () => {
    const msg = formatRefundedMessage('PEDAL01-3', 3000, 'refunded-restocked');
    expect(msg).not.toContain('seed:stock');
    expect(msg).toContain('додаткових дій не потрібно');
  });

  it('already-refunded-restocked — повторний колбек, склад уже повернутий', () => {
    const msg = formatRefundedMessage('PEDAL01-4', 3000, 'already-refunded-restocked');
    expect(msg).toContain('повторний');
    expect(msg).not.toContain('seed:stock');
  });

  it('already-refunded (не restocked) радить адмінку й застерігає від подвійного додавання', () => {
    const msg = formatRefundedMessage('PEDAL01-5', 3000, 'already-refunded');
    expect(msg).toBe(
      [
        '↩️ <b>Повернення коштів (повторний колбек)</b>',
        '<b>№:</b> PEDAL01-5',
        '<b>Сума:</b> 3000 ₴',
        '',
        'Одиниця складу автоматично НЕ повернена.',
        'Якщо товар фізично повернувся у продаж — додайте його в адмінці.',
        'Якщо ви вже додали його після першого повідомлення, нічого не робіть.',
      ].join('\n'),
    );
  });

  // Регрес на баг: документ старого формату без stockReturned не має
  // мовчки трактуватись як "не повернено" — це видало б менеджеру пораду
  // додати одиницю наосліп і ризикувало поставити на продаж 11-ту.
  it('already-refunded-unknown — повторний колбек, доля складу невідома, БЕЗ поради додати', () => {
    const msg = formatRefundedMessage('PEDAL01-6', 3000, 'already-refunded-unknown');
    expect(msg).toContain('повторний');
    expect(msg).not.toContain('додайте');
    expect(msg).toContain('звірте поточний залишок');
  });
});
