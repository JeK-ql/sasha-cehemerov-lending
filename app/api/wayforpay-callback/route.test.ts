import { createHmac } from 'node:crypto';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getDb } from '@/lib/mongo';
import { sendToTelegram } from '@/lib/telegram';
import { appendPaidOrderRow } from '@/lib/ordersSheet';
import { createPendingOrder, reserveStock, type VariantCounts } from '@/lib/inventory';
import { PRODUCTS } from '@/lib/products';
import { fakeDb } from '@/lib/__tests__/helpers/fakeMongo';
import { POST } from './route';

vi.mock('@/lib/mongo', () => ({ getDb: vi.fn() }));
vi.mock('@/lib/telegram', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/telegram')>()),
  sendToTelegram: vi.fn(),
}));
vi.mock('@/lib/ordersSheet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ordersSheet')>()),
  appendPaidOrderRow: vi.fn(),
}));

let inventoryDocs: Record<string, unknown>[];
let orderDocs: Record<string, unknown>[];

const stockOf = (id: string) =>
  (inventoryDocs.find((d) => d._id === id) as { stock: Record<string, number> }).stock;

async function placeOrder(
  orderReference: string,
  productId: string,
  sizes: VariantCounts,
  amount: number,
) {
  const db = fakeDb(inventoryDocs, orderDocs);
  await reserveStock(db, productId, sizes);
  await createPendingOrder(
    db,
    {
      orderReference,
      productId,
      sizes,
      amount,
      customer: { name: 'Тест Тестовий', phone: '0670000000', email: 't@t.ua' },
      delivery: { mode: 'np', city: 'Львів', warehouse: 'Відділення №1' },
    },
    new Date(),
  );
}

async function callback(
  orderReference: string,
  amount: number,
  transactionStatus: string,
  signature?: string,
) {
  const signed = `merchant;${orderReference};${amount};UAH;123456;41****1111;${transactionStatus};1100`;
  await POST(
    new NextRequest('http://localhost/api/wayforpay-callback', {
      method: 'POST',
      body: JSON.stringify({
        merchantAccount: 'merchant',
        orderReference,
        amount,
        currency: 'UAH',
        authCode: '123456',
        cardPan: '41****1111',
        transactionStatus,
        reasonCode: 1100,
        merchantSignature:
          signature ?? createHmac('md5', 'secret').update(signed, 'utf8').digest('hex'),
      }),
    }),
  );
}

const telegramTexts = () => vi.mocked(sendToTelegram).mock.calls.map((c) => c[2]);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-31T23:55:00+02:00'));
  vi.stubEnv('WAYFORPAY_SECRET_KEY', 'secret');
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'token');
  vi.stubEnv('TELEGRAM_CHAT_ID', 'chat');
  vi.stubEnv('GOOGLE_SHEETS_CLIENT_EMAIL', 'bot@test');
  vi.stubEnv('GOOGLE_SHEETS_PRIVATE_KEY', 'key');
  vi.stubEnv('GOOGLE_SHEETS_SPREADSHEET_ID', 'sheet');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network is off in tests')));

  inventoryDocs = [
    { _id: 'DROP02', stock: { TEE_M: 10, TEE_L: 10, TEE_XL: 10, LONG_M: 12, LONG_L: 12, LONG_XL: 12 } },
    { _id: 'DROP01', stock: { МАЛЕНЬКИЙ: 5, СЕРЕДНІЙ: 5, ВЕЛИКИЙ: 5, МАШИНА: 5 } },
  ];
  orderDocs = [];
  vi.mocked(getDb).mockReset().mockResolvedValue(fakeDb(inventoryDocs, orderDocs));
  vi.mocked(sendToTelegram).mockReset().mockResolvedValue(undefined);
  vi.mocked(appendPaidOrderRow).mockReset().mockResolvedValue('appended');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('POST /api/wayforpay-callback', () => {
  const ref = 'DROP02-1798753700000ab3z';
  const sizes = { TEE_M: 1, TEE_L: 0, TEE_XL: 0, LONG_M: 0, LONG_L: 1, LONG_XL: 0 };

  it('замовлення 31.12 о 23:55, оплачене 01.01 о 00:02, приймається зі старою сумою', async () => {
    await placeOrder(ref, 'DROP02', sizes, 5500);
    vi.setSystemTime(new Date('2027-01-01T00:02:00+02:00'));

    await callback(ref, 5500, 'Approved');

    expect(orderDocs[0]).toMatchObject({ status: 'paid', amount: 5500 });
    expect(stockOf('DROP02')).toMatchObject({ TEE_M: 9, LONG_L: 11 });
    expect(telegramTexts()).toEqual([
      `✅ <b>Оплату підтверджено</b>\n<b>№:</b> ${ref}\n<b>Сума:</b> 5500 ₴`,
    ]);
    expect(appendPaidOrderRow).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ _id: ref, amount: 5500 }),
      PRODUCTS.DROP02,
      new Date('2027-01-01T00:02:00+02:00'),
    );
  });

  it('хибний підпис нічого не змінює', async () => {
    await placeOrder(ref, 'DROP02', sizes, 5500);

    await callback(ref, 5500, 'Approved', 'deadbeef');

    expect(orderDocs[0]).toMatchObject({ status: 'pending' });
    expect(getDb).not.toHaveBeenCalled();
    expect(sendToTelegram).not.toHaveBeenCalled();
    expect(appendPaidOrderRow).not.toHaveBeenCalled();
  });

  it('оплата й повернення старого замовлення DROP01 — ті самі повідомлення, що й раніше', async () => {
    const old = 'DROP01-1784217334721';
    await placeOrder(old, 'DROP01', { МАЛЕНЬКИЙ: 0, СЕРЕДНІЙ: 2, ВЕЛИКИЙ: 0, МАШИНА: 0 }, 5200);

    await callback(old, 5200, 'Approved');
    await callback(old, 5200, 'Refunded');

    expect(orderDocs[0]).toMatchObject({ status: 'refunded' });
    expect(appendPaidOrderRow).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ _id: old }),
      PRODUCTS.DROP01,
      expect.any(Date),
    );
    expect(telegramTexts()).toEqual([
      `✅ <b>Оплату підтверджено</b>\n<b>№:</b> ${old}\n<b>Сума:</b> 5200 ₴`,
      [
        '↩️ <b>Повернення коштів</b>',
        `<b>№:</b> ${old}`,
        '<b>Сума:</b> 5200 ₴',
        '',
        'Одиниця складу автоматично НЕ повернена.',
        'Якщо товар фізично повернувся у продаж — поверніть його командою npm run seed:stock.',
      ].join('\n'),
    ]);
  });
});
