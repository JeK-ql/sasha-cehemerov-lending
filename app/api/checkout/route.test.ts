import { createHmac } from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { Db } from 'mongodb';
import { NextRequest } from 'next/server';
import { getDb } from '@/lib/mongo';
import { sendToTelegram } from '@/lib/telegram';
import { fakeDb } from '@/lib/__tests__/helpers/fakeMongo';
import {
  OUT_OF_STOCK_409,
  PRICE_CHANGED_409,
} from '@/lib/__tests__/helpers/checkoutResponses';
import { POST } from './route';

// Справжні база й чат менеджерів тут недосяжні: обидва виходи назовні підмінені.
vi.mock('@/lib/mongo', () => ({ getDb: vi.fn() }));
vi.mock('@/lib/telegram', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/telegram')>()),
  sendToTelegram: vi.fn(),
}));

let inventoryDocs: Record<string, unknown>[];
let orderDocs: Record<string, unknown>[];
let priceDocs: Record<string, unknown>[];

const stock = () => (inventoryDocs[0] as { stock: Record<string, number> }).stock;

/** Акцію вмикає й вимикає власник: тест міняє документи колекції prices. */
const switchSale = (id: 'DROP02-TEE' | 'DROP02-LONG', saleOn: boolean) => {
  priceDocs.find((d) => d._id === id)!.saleOn = saleOn;
};

const cart = (sizes: Record<string, number> = {}) => ({
  TEE_M: 0,
  TEE_L: 0,
  TEE_XL: 0,
  LONG_M: 0,
  LONG_L: 0,
  LONG_XL: 0,
  ...sizes,
});

const form = (overrides: Record<string, unknown> = {}) => ({
  fullName: 'Чемеров Олександр',
  phone: '+380671234567',
  email: 'a@b.com',
  productId: 'DROP02',
  sizes: cart({ TEE_M: 1 }),
  deliveryMode: 'np',
  city: 'Львів',
  cityRef: 'ref-1',
  deliveryType: 'warehouse',
  warehouse: 'Відділення №1',
  country: 'Україна',
  street: '',
  building: '',
  flat: '',
  zip: '',
  ...overrides,
});

async function checkout(body: unknown) {
  const res = await POST(
    new NextRequest('http://localhost/api/checkout', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, body: await res.json() };
}

const telegramText = () => vi.mocked(sendToTelegram).mock.calls[0][2];

const db = () => fakeDb(inventoryDocs, orderDocs, { prices: priceDocs });

/** Замовлення не почалось: склад цілий, заявки й повідомлення менеджеру немає. */
function expectNothingOrdered() {
  expect(stock()).toEqual(
    cart({ TEE_M: 10, TEE_L: 10, TEE_XL: 10, LONG_M: 12, LONG_L: 12, LONG_XL: 12 }),
  );
  expect(orderDocs).toHaveLength(0);
  expect(sendToTelegram).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.stubEnv('WAYFORPAY_MERCHANT_ACCOUNT', 'merchant');
  vi.stubEnv('WAYFORPAY_MERCHANT_DOMAIN', 'shop.test');
  vi.stubEnv('WAYFORPAY_SECRET_KEY', 'secret');
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'token');
  vi.stubEnv('TELEGRAM_CHAT_ID', 'chat');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network is off in tests')));

  inventoryDocs = [
    { _id: 'DROP02', stock: cart({ TEE_M: 10, TEE_L: 10, TEE_XL: 10, LONG_M: 12, LONG_L: 12, LONG_XL: 12 }) },
    { _id: 'PEDAL01', stock: { STANDARD: 10 } },
  ];
  orderDocs = [];
  priceDocs = [
    { _id: 'DROP02-TEE', regular: 2600, salePrice: 2500, saleOn: true },
    { _id: 'DROP02-LONG', regular: 3200, salePrice: 3000, saleOn: true },
  ];
  vi.mocked(getDb).mockReset().mockResolvedValue(db());
  vi.mocked(sendToTelegram).mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('POST /api/checkout — спільний кошик', () => {
  it('з акцією: 8000, три позиції зі своїми цінами, один резерв і одна заявка', async () => {
    const res = await checkout(
      form({ sizes: cart({ TEE_M: 1, TEE_L: 1, LONG_XL: 1 }), expectedAmount: 8000 }),
    );

    expect(res.status).toBe(200);
    expect(res.body.amount).toBe(8000);
    expect(res.body.productName).toEqual([
      'Футболка «Димна Суміш 2017» (M)',
      'Футболка «Димна Суміш 2017» (L)',
      'Лонгслів «ОБожеМій» (XL)',
    ]);
    expect(res.body.productCount).toEqual([1, 1, 1]);
    expect(res.body.productPrice).toEqual([2500, 2500, 3000]);
    expect(stock()).toEqual(
      cart({ TEE_M: 9, TEE_L: 9, TEE_XL: 10, LONG_M: 12, LONG_L: 12, LONG_XL: 11 }),
    );
    expect(orderDocs).toHaveLength(1);
    expect(orderDocs[0]).toMatchObject({ productId: 'DROP02', amount: 8000, status: 'pending' });
    expect(sendToTelegram).toHaveBeenCalledTimes(1);
    expect(telegramText()).toContain('<b>Сума:</b> 8000 ₴');
  });

  it('акція лише на лонгслів: футболка 2600, лонгслів 3000', async () => {
    switchSale('DROP02-TEE', false);

    const res = await checkout(
      form({ sizes: cart({ TEE_M: 1, LONG_L: 1 }), expectedAmount: 5600 }),
    );

    expect(res.status).toBe(200);
    expect(res.body.amount).toBe(5600);
    expect(res.body.productPrice).toEqual([2600, 3000]);
    expect(orderDocs[0]).toMatchObject({ amount: 5600 });
  });

  it('Telegram називає речі з розмірами, без технічних ключів', async () => {
    await checkout(form({ sizes: cart({ TEE_L: 2, LONG_M: 1 }), expectedAmount: 8000 }));

    expect(telegramText()).toContain(
      '<b>Товар:</b> Футболка й лонгслів «Димна Суміш» · ' +
        'Футболка «Димна Суміш 2017» L ×2, Лонгслів «ОБожеМій» M ×1\n',
    );
    expect(telegramText()).not.toMatch(/TEE_|LONG_/);
  });

  it('педаль: та сама ціна й та сама назва позиції', async () => {
    const res = await checkout(
      form({ productId: 'PEDAL01', sizes: { STANDARD: 1 }, expectedAmount: 13000 }),
    );

    expect(res.status).toBe(200);
    expect(res.body.amount).toBe(13000);
    expect(res.body.productName).toEqual(['Педаль Kosko FX × Саша Чемеров - Димна Суміш']);
    expect(res.body.productPrice).toEqual([13000]);
    expect(telegramText()).toContain('<b>Товар:</b> Димна Суміш · STANDARD ×1\n');
  });

  it('10 штук разом приймаються', async () => {
    const res = await checkout(
      form({ sizes: cart({ TEE_M: 5, LONG_M: 5 }), expectedAmount: 27500 }),
    );

    expect(res.status).toBe(200);
    expect(res.body.amount).toBe(27500);
  });

  it('11 штук разом відхиляються, склад не чіпається', async () => {
    const res = await checkout(form({ sizes: cart({ TEE_M: 5, LONG_M: 6 }) }));

    expect(res.status).toBe(400);
    expectNothingOrdered();
  });
});

describe('POST /api/checkout — ціна, яку бачив покупець', () => {
  const sizes = cart({ TEE_M: 1, LONG_L: 1 });

  it('збігається з чинною — замовлення приймається', async () => {
    const res = await checkout(form({ sizes, expectedAmount: 5500 }));

    expect(res.status).toBe(200);
    expect(res.body.amount).toBe(5500);
  });

  it('акцію вимкнули: 5500 проти 5800 — price-changed, без резерву, заявки й Telegram', async () => {
    switchSale('DROP02-TEE', false);
    switchSale('DROP02-LONG', false);

    const res = await checkout(form({ sizes, expectedAmount: 5500 }));

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('price-changed');
    expect(res.body).toEqual(PRICE_CHANGED_409);
    expectNothingOrdered();
  });

  it('без expectedAmount (відкрита стара вкладка) — price-changed, без резерву й заявки', async () => {
    const res = await checkout(form({ sizes }));

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('price-changed');
    expect(res.body.amount).toBe(5500);
    expectNothingOrdered();
  });

  it('база недоступна — 503, без резерву, заявки й Telegram', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.mocked(getDb).mockRejectedValue(new Error('down'));

    const res = await checkout(form({ sizes, expectedAmount: 5500 }));

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'inventory-unavailable' });
    expectNothingOrdered();
  });

  it.each([
    ['відʼємна', -1],
    ['дробова', 5500.5],
    ['рядок', '5500'],
    ['null', null],
  ])('зіпсована сума (%s) — 400', async (_label, expectedAmount) => {
    const res = await checkout(form({ sizes, expectedAmount }));

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid');
    expectNothingOrdered();
  });

  // Акцію вимикають, коли ціни вже прочитані: друге читання дало б іншу суму.
  it('ціну змінили після читання: заявка, підпис і Telegram мають одну суму 5500', async () => {
    const real = db();
    vi.mocked(getDb).mockResolvedValue({
      collection: (name: string) => {
        // Перше звернення до складу чи заявок — це вже після читання цін.
        if (name !== 'prices') {
          switchSale('DROP02-TEE', false);
          switchSale('DROP02-LONG', false);
        }
        return real.collection(name);
      },
    } as unknown as Db);

    const res = await checkout(form({ sizes, expectedAmount: 5500 }));

    expect(res.status).toBe(200);
    expect(res.body.amount).toBe(5500);
    expect(res.body.productPrice).toEqual([2500, 3000]);
    expect(orderDocs[0]).toMatchObject({ amount: 5500 });
    expect(telegramText()).toContain('<b>Сума:</b> 5500 ₴');
    const signed =
      `merchant;shop.test;${res.body.orderReference};${res.body.orderDate};5500;UAH;` +
      'Футболка «Димна Суміш 2017» (M);Лонгслів «ОБожеМій» (L);1;1;2500;3000';
    expect(res.body.merchantSignature).toBe(
      createHmac('md5', 'secret').update(signed, 'utf8').digest('hex'),
    );
  });
});

describe('POST /api/checkout — чогось не вистачає', () => {
  it('missing називає позицію, а футболки з того самого кошика не резервуються', async () => {
    stock().LONG_L = 2;

    const res = await checkout(
      form({ sizes: cart({ TEE_M: 1, LONG_L: 3 }), expectedAmount: 11500 }),
    );

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('out-of-stock');
    // toEqual по всьому тілу: точного залишку у відповіді немає.
    expect(res.body).toEqual(OUT_OF_STOCK_409);
    expect(stock().TEE_M).toBe(10);
    expect(stock().LONG_L).toBe(2);
    expect(orderDocs).toHaveLength(0);
    expect(sendToTelegram).not.toHaveBeenCalled();
  });
});

describe('POST /api/checkout — футболка DROP01 «too much яром»', () => {
  const tee = (sizes: Record<string, number>, expectedAmount: number) =>
    form({
      expectedAmount,
      productId: 'DROP01',
      sizes: { МАЛЕНЬКИЙ: 0, СЕРЕДНІЙ: 0, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 0, ...sizes },
    });
  const teeStock = () =>
    (inventoryDocs.find((d) => d._id === 'DROP01') as { stock: Record<string, number> }).stock;

  beforeEach(() => {
    inventoryDocs.push({
      _id: 'DROP01',
      stock: { МАЛЕНЬКИЙ: 0, СЕРЕДНІЙ: 0, 'СЕРЕДНІЙ ЛОНГ': 0, ВЕЛИКИЙ: 0, МАШИНА: 2 },
    });
  });

  it('продається за 2600 і списує залишок', async () => {
    const res = await checkout(tee({ МАШИНА: 2 }, 5200));

    expect(res.status).toBe(200);
    expect(res.body.amount).toBe(5200);
    expect(res.body.productName).toEqual(['Футболка - too much яром too much долиною (МАШИНА)']);
    expect(teeStock().МАШИНА).toBe(0);
  });

  it('СЕРЕДНІЙ ЛОНГ: остання штука продається, другу вже не купити', async () => {
    teeStock()['СЕРЕДНІЙ ЛОНГ'] = 1;

    expect((await checkout(tee({ 'СЕРЕДНІЙ ЛОНГ': 1 }, 2600))).status).toBe(200);
    const second = await checkout(tee({ 'СЕРЕДНІЙ ЛОНГ': 1 }, 2600));
    expect(second.status).toBe(409);
    expect(second.body.error).toBe('out-of-stock');
    expect(teeStock()['СЕРЕДНІЙ ЛОНГ']).toBe(0);
  });

  it('понад залишок — 409 з назвою розміру, склад не міняється', async () => {
    const res = await checkout(tee({ МАШИНА: 3 }, 7800));

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('out-of-stock');
    expect(res.body.missing).toEqual(['МАШИНА']);
    expect(teeStock().МАШИНА).toBe(2);
    expect(orderDocs).toHaveLength(0);
  });
});
