import { describe, it, expect, beforeEach } from 'vitest';
import type { Db } from 'mongodb';
import {
  RESERVATION_TTL_MS,
  reserveFilter,
  stockInc,
  reserveStock,
  releaseExpiredReservations,
  stockAvailability,
  currentAvailability,
  missingVariants,
  stockCount,
  createPendingOrder,
  findOrder,
  markOrderPaid,
  releaseOrder,
  markOrderRefunded,
  stockLevels,
  adjustStock,
  type SizeCounts,
} from '../inventory';
import { fakeDb } from './helpers/fakeMongo';

// Локальна копія розмірів DROP01, а не імпорт з реєстру: тест фіксує
// поведінку lib/inventory незалежно від lib/products, інакше перевірка
// стала б тавтологічною.
const SIZES = ['МАЛЕНЬКИЙ', 'СЕРЕДНІЙ', 'ВЕЛИКИЙ'] as const;
const NP = { mode: 'np' as const, city: 'Львів', warehouse: 'Відділення №1' };

const counts = (m = 0, s = 0, v = 0): SizeCounts => ({
  МАЛЕНЬКИЙ: m,
  СЕРЕДНІЙ: s,
  ВЕЛИКИЙ: v,
});

let inventoryDocs: Record<string, unknown>[];
let orderDocs: Record<string, unknown>[];
let db: Db;

const stock = () =>
  (inventoryDocs[0] as { stock: SizeCounts }).stock;

beforeEach(() => {
  inventoryDocs = [{ _id: 'DROP01', stock: counts(18, 11, 15) }];
  orderDocs = [];
  db = fakeDb(inventoryDocs, orderDocs);
});

describe('reserveFilter / stockInc', () => {
  it('обмежує лише замовлені розміри', () => {
    expect(reserveFilter('DROP01', counts(0, 2, 1))).toEqual({
      _id: 'DROP01',
      'stock.СЕРЕДНІЙ': { $gte: 2 },
      'stock.ВЕЛИКИЙ': { $gte: 1 },
    });
    expect(stockInc(counts(0, 2, 1), -1)).toEqual({
      'stock.СЕРЕДНІЙ': -2,
      'stock.ВЕЛИКИЙ': -1,
    });
  });
});

describe('reserveStock', () => {
  it('списує при достатньому складі', async () => {
    expect(await reserveStock(db, 'DROP01', counts(1, 2, 0))).toBe(true);
    expect(stock()).toEqual(counts(17, 9, 15));
  });

  it('відмовляє, якщо хоч одного розміру не вистачає, і нічого не списує', async () => {
    expect(await reserveStock(db, 'DROP01', counts(0, 12, 1))).toBe(false);
    expect(stock()).toEqual(counts(18, 11, 15));
  });

  it('відмовляє, коли документа складу ще нема', async () => {
    inventoryDocs.length = 0;
    expect(await reserveStock(db, 'DROP01', counts(1, 0, 0))).toBe(false);
  });
});

describe('резерв і оплата', () => {
  const order = {
    orderReference: 'DROP01-1',
    productId: 'DROP01',
    sizes: counts(0, 2, 0),
    amount: 5200,
    customer: { name: 'Тест Тестовий', phone: '0670000000', email: 't@t.ua' },
    delivery: NP,
  };

  it('заявка зберігає доставку — її читає запис у таблицю після оплати', async () => {
    await createPendingOrder(db, order);
    expect((await findOrder(db, 'DROP01-1'))?.delivery).toEqual({
      mode: 'np',
      city: 'Львів',
      warehouse: 'Відділення №1',
    });
    expect(await findOrder(db, 'НЕМАЄ')).toBeNull();
  });

  it('pending → paid: склад лишається списаним', async () => {
    await reserveStock(db, 'DROP01', order.sizes);
    await createPendingOrder(db, order);
    expect(await markOrderPaid(db, order.orderReference)).toBe('paid');
    expect(stock()).toEqual(counts(18, 9, 15));
  });

  it('повторний колбек → already-paid, без подвійного списання', async () => {
    await reserveStock(db, 'DROP01', order.sizes);
    await createPendingOrder(db, order);
    await markOrderPaid(db, order.orderReference);
    expect(await markOrderPaid(db, order.orderReference)).toBe('already-paid');
    expect(stock()).toEqual(counts(18, 9, 15));
  });

  it('невідоме замовлення (до впровадження обліку) → unknown', async () => {
    expect(await markOrderPaid(db, 'DROP01-legacy')).toBe('unknown');
  });

  it('оплата після звільнення резерву списує знову, якщо склад є', async () => {
    await reserveStock(db, 'DROP01', order.sizes);
    await createPendingOrder(db, order);
    await releaseOrder(db, order.orderReference); // резерв повернувся
    expect(stock()).toEqual(counts(18, 11, 15));
    expect(await markOrderPaid(db, order.orderReference)).toBe('paid-after-release');
    expect(stock()).toEqual(counts(18, 9, 15));
  });

  it('оплата після звільнення без складу → oversold, склад не йде в мінус', async () => {
    await reserveStock(db, 'DROP01', order.sizes);
    await createPendingOrder(db, order);
    await releaseOrder(db, order.orderReference);
    stock().СЕРЕДНІЙ = 1; // хтось викупив майже все
    expect(
      await markOrderPaid(db, order.orderReference, new Date(), { retries: 0 }),
    ).toBe('oversold');
    expect(stock().СЕРЕДНІЙ).toBe(1);
    expect(orderDocs[0]).toMatchObject({ status: 'paid', oversold: true });
  });

  it('раса зі звільненням: retry дочікується повернення складу, oversold не хибить', async () => {
    await reserveStock(db, 'DROP01', order.sizes);
    await createPendingOrder(db, order);
    // Стан гонки: release claim-нув статус, але $inc складу ще «в польоті».
    orderDocs[0].status = 'released';
    stock().СЕРЕДНІЙ = 1; // менше, ніж треба (2)
    // «Долітаючий» $inc конкурентного release: спрацює на першому ж
    // await setTimeout усередині retry-циклу.
    setTimeout(() => {
      stock().СЕРЕДНІЙ += 2;
    }, 0);
    expect(
      await markOrderPaid(db, order.orderReference, new Date(), {
        retries: 2,
        retryDelayMs: 0,
      }),
    ).toBe('paid-after-release');
    expect(stock().СЕРЕДНІЙ).toBe(1); // 1 + 2 (повернення) - 2 (списання)
  });

  it('releaseOrder ідемпотентний — повторний виклик не повертає склад двічі', async () => {
    await reserveStock(db, 'DROP01', order.sizes);
    await createPendingOrder(db, order);
    await releaseOrder(db, order.orderReference);
    await releaseOrder(db, order.orderReference);
    expect(stock()).toEqual(counts(18, 11, 15));
  });
});

describe('releaseExpiredReservations', () => {
  it('повертає лише прострочені pending-резерви, один раз', async () => {
    const past = new Date(Date.now() - RESERVATION_TTL_MS - 1000);
    await reserveStock(db, 'DROP01', counts(1, 0, 0));
    await createPendingOrder(
      db,
      {
        orderReference: 'DROP01-old',
        productId: 'DROP01',
        sizes: counts(1, 0, 0),
        amount: 2600,
        customer: { name: 'А Б', phone: '0', email: 'a@b.c' },
        delivery: NP,
      },
      past,
    );
    await reserveStock(db, 'DROP01', counts(0, 1, 0));
    await createPendingOrder(db, {
      orderReference: 'DROP01-fresh',
      productId: 'DROP01',
      sizes: counts(0, 1, 0),
      amount: 2600,
      customer: { name: 'В Г', phone: '0', email: 'v@g.d' },
      delivery: NP,
    });

    await releaseExpiredReservations(db);
    await releaseExpiredReservations(db); // повторний виклик — no-op
    expect(stock()).toEqual(counts(18, 10, 15)); // свіжий резерв лишився
    expect(orderDocs.map((o) => o.status)).toEqual(['released', 'pending']);
  });
});

describe('stockAvailability', () => {
  it('true/false по розмірах, з попереднім звільненням прострочених', async () => {
    stock().СЕРЕДНІЙ = 0;
    expect(await stockAvailability(db, 'DROP01', [...SIZES])).toEqual({
      МАЛЕНЬКИЙ: true,
      СЕРЕДНІЙ: false,
      ВЕЛИКИЙ: true,
    });
  });

  it('без документа складу все недоступне', async () => {
    inventoryDocs.length = 0;
    expect(await stockAvailability(db, 'DROP01', [...SIZES])).toEqual({
      МАЛЕНЬКИЙ: false,
      СЕРЕДНІЙ: false,
      ВЕЛИКИЙ: false,
    });
  });

  it('currentAvailability — чисте читання, прострочені резерви не чіпає', async () => {
    await reserveStock(db, 'DROP01', counts(1, 0, 0));
    await createPendingOrder(
      db,
      {
        orderReference: 'DROP01-stale',
        productId: 'DROP01',
        sizes: counts(1, 0, 0),
        amount: 2600,
        customer: { name: 'А Б', phone: '0', email: 'a@b.c' },
        delivery: NP,
      },
      new Date(Date.now() - RESERVATION_TTL_MS - 1000),
    );
    await currentAvailability(db, 'DROP01', [...SIZES]);
    expect(orderDocs[0].status).toBe('pending'); // не звільнила
    expect(stock()).toEqual(counts(17, 11, 15));
  });
});

describe('missingVariants', () => {
  it('називає лише замовлені варіанти, яких не вистачає', async () => {
    // МАЛЕНЬКИЙ: просять рівно стільки, скільки є; СЕРЕДНІЙ: на один більше;
    // ВЕЛИКИЙ не замовляли, тож його порожній залишок нікого не цікавить.
    stock().ВЕЛИКИЙ = 0;
    expect(await missingVariants(db, 'DROP01', counts(18, 12, 0))).toEqual(['СЕРЕДНІЙ']);
  });

  it('без документа складу бракує всього замовленого', async () => {
    inventoryDocs.length = 0;
    expect(await missingVariants(db, 'DROP01', counts(1, 0, 2))).toEqual([
      'МАЛЕНЬКИЙ',
      'ВЕЛИКИЙ',
    ]);
  });
});

describe('stockCount', () => {
  it('віддає число доступних одиниць варіанта', async () => {
    expect(await stockCount(db, 'DROP01', 'СЕРЕДНІЙ')).toBe(11);
  });

  it('активний резерв зменшує число, прострочений — повертає', async () => {
    await reserveStock(db, 'DROP01', counts(0, 2, 0));
    await createPendingOrder(
      db,
      {
        orderReference: 'DROP01-abandoned',
        productId: 'DROP01',
        sizes: counts(0, 2, 0),
        amount: 5200,
        customer: { name: 'А Б', phone: '0', email: 'a@b.c' },
        delivery: NP,
      },
      new Date(Date.now() - RESERVATION_TTL_MS + 60_000),
    );
    expect(await stockCount(db, 'DROP01', 'СЕРЕДНІЙ')).toBe(9);

    // Через дві хвилини резерв уже прострочений — одиниці повертаються.
    expect(await stockCount(db, 'DROP01', 'СЕРЕДНІЙ', new Date(Date.now() + 120_000))).toBe(11);
    expect(orderDocs[0].status).toBe('released');
  });

  it('без документа складу — 0', async () => {
    inventoryDocs.length = 0;
    expect(await stockCount(db, 'PEDAL01', 'STANDARD')).toBe(0);
  });
});

describe('кілька товарів в одній колекції складу', () => {
  beforeEach(() => {
    inventoryDocs.push({ _id: 'PEDAL01', stock: { STANDARD: 10 } });
  });

  const pedalStock = () =>
    (inventoryDocs.find((d) => d._id === 'PEDAL01') as { stock: Record<string, number> })
      .stock;

  it('резерв педалі не чіпає склад футболки', async () => {
    expect(await reserveStock(db, 'PEDAL01', { STANDARD: 1 })).toBe(true);
    expect(pedalStock().STANDARD).toBe(9);
    expect(stock()).toEqual(counts(18, 11, 15));
  });

  it('одинадцятий екземпляр не резервується', async () => {
    for (let i = 0; i < 10; i++) {
      expect(await reserveStock(db, 'PEDAL01', { STANDARD: 1 })).toBe(true);
    }
    expect(await reserveStock(db, 'PEDAL01', { STANDARD: 1 })).toBe(false);
    expect(pedalStock().STANDARD).toBe(0);
  });

  it('stockAvailability педалі віддає лише її варіанти', async () => {
    expect(await stockAvailability(db, 'PEDAL01', ['STANDARD'])).toEqual({
      STANDARD: true,
    });
    pedalStock().STANDARD = 0;
    expect(await stockAvailability(db, 'PEDAL01', ['STANDARD'])).toEqual({
      STANDARD: false,
    });
  });

  it('releaseExpiredReservations повертає резерви обох товарів за один прохід', async () => {
    const past = new Date(Date.now() - RESERVATION_TTL_MS - 1000);
    await reserveStock(db, 'DROP01', counts(1, 0, 0));
    await createPendingOrder(
      db,
      {
        orderReference: 'DROP01-old',
        productId: 'DROP01',
        sizes: counts(1, 0, 0),
        amount: 2600,
        customer: { name: 'А Б', phone: '0', email: 'a@b.c' },
        delivery: NP,
      },
      past,
    );
    await reserveStock(db, 'PEDAL01', { STANDARD: 1 });
    await createPendingOrder(
      db,
      {
        orderReference: 'PEDAL01-old',
        productId: 'PEDAL01',
        sizes: { STANDARD: 1 },
        amount: 3000,
        customer: { name: 'В Г', phone: '0', email: 'v@g.d' },
        delivery: NP,
      },
      past,
    );

    await releaseExpiredReservations(db);

    expect(stock()).toEqual(counts(18, 11, 15));
    expect(pedalStock().STANDARD).toBe(10);
  });

  it('замовлення без productId читається як DROP01', async () => {
    await reserveStock(db, 'DROP01', counts(0, 1, 0));
    orderDocs.push({
      _id: 'DROP01-legacy1',
      sizes: counts(0, 1, 0),
      amount: 2600,
      status: 'pending',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() - 1000),
      customer: { name: 'А Б', phone: '0', email: 'a@b.c' },
      delivery: NP,
    });
    await releaseExpiredReservations(db);
    expect(stock()).toEqual(counts(18, 11, 15));
  });

  it('оплата педалі після звільнення резерву списує саме педаль', async () => {
    await reserveStock(db, 'PEDAL01', { STANDARD: 1 });
    await createPendingOrder(db, {
      orderReference: 'PEDAL01-1',
      productId: 'PEDAL01',
      sizes: { STANDARD: 1 },
      amount: 3000,
      customer: { name: 'В Г', phone: '0', email: 'v@g.d' },
      delivery: NP,
    });
    await releaseOrder(db, 'PEDAL01-1');
    expect(pedalStock().STANDARD).toBe(10);
    expect(await markOrderPaid(db, 'PEDAL01-1')).toBe('paid-after-release');
    expect(pedalStock().STANDARD).toBe(9);
    expect(stock()).toEqual(counts(18, 11, 15));
  });
});

describe('stockLevels', () => {
  it('віддає числа по кожному з переданих ключів; чого нема — 0', async () => {
    expect(await stockLevels(db, 'DROP01', ['СЕРЕДНІЙ', 'МАШИНА'])).toEqual({
      СЕРЕДНІЙ: 11,
      МАШИНА: 0,
    });
  });

  it('без документа складу — самі нулі', async () => {
    expect(await stockLevels(db, 'PEDAL01', ['STANDARD'])).toEqual({ STANDARD: 0 });
  });
});

describe('adjustStock', () => {
  const doc = (id: string) => inventoryDocs.find((d) => d._id === id);

  it('додає й віддає новий залишок, решту розмірів не чіпає', async () => {
    expect(await adjustStock(db, 'DROP01', 'СЕРЕДНІЙ', 10)).toEqual({ ok: true, stock: 21 });
    expect(stock()).toEqual(counts(18, 21, 15));
  });

  it('віднімає рівно до нуля', async () => {
    expect(await adjustStock(db, 'DROP01', 'СЕРЕДНІЙ', -11)).toEqual({ ok: true, stock: 0 });
    expect(stock()).toEqual(counts(18, 0, 15));
  });

  it('відняти більше, ніж є, — відмова з поточним залишком', async () => {
    expect(await adjustStock(db, 'DROP01', 'СЕРЕДНІЙ', -12)).toEqual({ ok: false, stock: 11 });
    expect(stock()).toEqual(counts(18, 11, 15));
  });

  it('товар без документа: «−» відмовляє й не створює його', async () => {
    expect(await adjustStock(db, 'PEDAL01', 'STANDARD', -1)).toEqual({ ok: false, stock: 0 });
    expect(doc('PEDAL01')).toBeUndefined();
  });

  it('товар без документа: перший «+» створює його', async () => {
    expect(await adjustStock(db, 'PEDAL01', 'STANDARD', 4)).toEqual({ ok: true, stock: 4 });
    expect(doc('PEDAL01')).toEqual({ _id: 'PEDAL01', stock: { STANDARD: 4 } });
  });

  it('розмір із пробілом', async () => {
    expect(await adjustStock(db, 'DROP01', 'СЕРЕДНІЙ ЛОНГ', 5)).toEqual({ ok: true, stock: 5 });
    expect(await adjustStock(db, 'DROP01', 'СЕРЕДНІЙ ЛОНГ', -2)).toEqual({ ok: true, stock: 3 });
    expect(stock()).toEqual({ ...counts(18, 11, 15), 'СЕРЕДНІЙ ЛОНГ': 3 });
  });

  it('резерв між читанням і «+» не губиться', async () => {
    stock().СЕРЕДНІЙ = 3;
    expect((await stockLevels(db, 'DROP01', ['СЕРЕДНІЙ'])).СЕРЕДНІЙ).toBe(3);
    await reserveStock(db, 'DROP01', counts(0, 1, 0));

    expect(await adjustStock(db, 'DROP01', 'СЕРЕДНІЙ', 10)).toEqual({ ok: true, stock: 12 });
  });

  it('резерв між читанням і «−»: умова звіряється з тим, що є тепер', async () => {
    stock().СЕРЕДНІЙ = 3;
    await reserveStock(db, 'DROP01', counts(0, 1, 0));

    expect(await adjustStock(db, 'DROP01', 'СЕРЕДНІЙ', -3)).toEqual({ ok: false, stock: 2 });
    expect(stock().СЕРЕДНІЙ).toBe(2);
  });

  /** Db, чий findOneAndUpdate на складі спершу кидає передані помилки. */
  function failing(...errors: (() => unknown)[]) {
    const inventory = db.collection('inventory');
    const update = inventory.findOneAndUpdate.bind(inventory) as (
      ...args: unknown[]
    ) => Promise<unknown>;
    let calls = 0;
    const broken = {
      collection: () => ({
        findOne: inventory.findOne.bind(inventory),
        findOneAndUpdate: async (...args: unknown[]) => {
          const error = errors[calls++];
          if (error) throw error();
          return update(...args);
        },
      }),
    } as unknown as Db;
    return { broken, calls: () => calls };
  }

  const duplicate = () => Object.assign(new Error('E11000 duplicate key error'), { code: 11000 });

  it('два одночасні перші «+»: E11000 повторюється один раз', async () => {
    // Той, хто встиг першим, уже створив документ із 2.
    const { broken, calls } = failing(() => {
      inventoryDocs.push({ _id: 'PEDAL01', stock: { STANDARD: 2 } });
      return duplicate();
    });

    expect(await adjustStock(broken, 'PEDAL01', 'STANDARD', 3)).toEqual({ ok: true, stock: 5 });
    expect(calls()).toBe(2);
  });

  it('другий E11000 поспіль уже не повторюється', async () => {
    const { broken, calls } = failing(duplicate, duplicate);

    await expect(adjustStock(broken, 'PEDAL01', 'STANDARD', 3)).rejects.toThrow('E11000');
    expect(calls()).toBe(2);
  });

  it('будь-яка інша помилка не повторюється: запис міг дійти', async () => {
    const { broken, calls } = failing(() => new Error('connection reset'));

    await expect(adjustStock(broken, 'DROP01', 'СЕРЕДНІЙ', 3)).rejects.toThrow('connection reset');
    expect(calls()).toBe(1);
  });
});

describe('markOrderRefunded', () => {
  const order = {
    orderReference: 'PEDAL01-r1',
    productId: 'PEDAL01',
    sizes: { STANDARD: 1 },
    amount: 3000,
    customer: { name: 'Тест Тестовий', phone: '0670000000', email: 't@t.ua' },
    delivery: NP,
  };

  beforeEach(() => {
    inventoryDocs.push({ _id: 'PEDAL01', stock: { STANDARD: 10 } });
  });

  const pedalStock = () =>
    (inventoryDocs.find((d) => d._id === 'PEDAL01') as { stock: Record<string, number> })
      .stock;

  it('оплачене замовлення переходить у refunded, склад НЕ повертається', async () => {
    await reserveStock(db, 'PEDAL01', order.sizes);
    await createPendingOrder(db, order);
    await markOrderPaid(db, order.orderReference);
    expect(pedalStock().STANDARD).toBe(9);

    expect(await markOrderRefunded(db, order.orderReference)).toBe('refunded');
    expect(orderDocs[0]).toMatchObject({ status: 'refunded' });
    expect(orderDocs[0].refundedAt).toBeInstanceOf(Date);
    // Менеджер повертає одиницю вручну — автоповернення виставило б на
    // продаж педаль, якої фізично може не бути.
    expect(pedalStock().STANDARD).toBe(9);
  });

  it('повторний колбек про повернення → already-refunded', async () => {
    await reserveStock(db, 'PEDAL01', order.sizes);
    await createPendingOrder(db, order);
    await markOrderPaid(db, order.orderReference);
    await markOrderRefunded(db, order.orderReference);
    expect(await markOrderRefunded(db, order.orderReference)).toBe('already-refunded');
  });

  it('невідоме замовлення → unknown', async () => {
    expect(await markOrderRefunded(db, 'PEDAL01-нема')).toBe('unknown');
  });

  it('Approved після повернення не воскрешає оплату', async () => {
    await reserveStock(db, 'PEDAL01', order.sizes);
    await createPendingOrder(db, order);
    await markOrderPaid(db, order.orderReference);
    await markOrderRefunded(db, order.orderReference);
    expect(await markOrderPaid(db, order.orderReference)).toBe('refunded');
    expect(orderDocs[0].status).toBe('refunded');
    expect(pedalStock().STANDARD).toBe(9);
  });

  it('повернення неоплаченої (pending) заявки повертає резерв на склад', async () => {
    await reserveStock(db, 'PEDAL01', order.sizes);
    await createPendingOrder(db, order);
    expect(pedalStock().STANDARD).toBe(9); // резерв активний

    expect(await markOrderRefunded(db, order.orderReference)).toBe('refunded-restocked');
    expect(orderDocs[0]).toMatchObject({ status: 'refunded' });
    expect(orderDocs[0].refundedAt).toBeInstanceOf(Date);
    expect(pedalStock().STANDARD).toBe(10); // резерв повернувся
  });

  it('повернення вже звільненої (released) заявки не подвоює склад', async () => {
    await reserveStock(db, 'PEDAL01', order.sizes);
    await createPendingOrder(db, order);
    await releaseOrder(db, order.orderReference);
    expect(pedalStock().STANDARD).toBe(10); // резерв уже повернутий

    // Відмінне значення від 'refunded' (paid-гілка): тут одиницю вже
    // повернуто на склад раніше, менеджеру не треба додавати її в адмінці —
    // на відміну від paid, де це насправді потрібно.
    expect(await markOrderRefunded(db, order.orderReference)).toBe('refunded-already-back');
    expect(orderDocs[0]).toMatchObject({ status: 'refunded' });
    expect(pedalStock().STANDARD).toBe(10); // не повернувся вдруге
  });

  it('редеставлений колбек після pending-повернення каже, що склад уже повернуто', async () => {
    await reserveStock(db, 'PEDAL01', order.sizes);
    await createPendingOrder(db, order);
    expect(await markOrderRefunded(db, order.orderReference)).toBe('refunded-restocked');
    expect(pedalStock().STANDARD).toBe(10);

    // Той самий вебхук долетів удруге: markOrderRefunded не може заново
    // визначити, що сталось зі складом минулого разу — читає persisted
    // stockReturned і каже правду, а не типову «поверніть вручну».
    expect(await markOrderRefunded(db, order.orderReference)).toBe('already-refunded-restocked');
    expect(pedalStock().STANDARD).toBe(10); // не повернувся вдруге
  });

  it('редеставлений колбек після released-повернення теж каже, що склад уже повернуто', async () => {
    await reserveStock(db, 'PEDAL01', order.sizes);
    await createPendingOrder(db, order);
    await releaseOrder(db, order.orderReference);
    expect(await markOrderRefunded(db, order.orderReference)).toBe('refunded-already-back');

    expect(await markOrderRefunded(db, order.orderReference)).toBe('already-refunded-restocked');
    expect(pedalStock().STANDARD).toBe(10);
  });

  it('редеставлений колбек після paid-повернення каже, що склад НЕ повернуто', async () => {
    await reserveStock(db, 'PEDAL01', order.sizes);
    await createPendingOrder(db, order);
    await markOrderPaid(db, order.orderReference);
    expect(await markOrderRefunded(db, order.orderReference)).toBe('refunded');
    expect(pedalStock().STANDARD).toBe(9);

    // Це саме той баг, який ламав тираж: без persisted stockReturned
    // повторний колбек тут теж сказав би «поверніть вручну» — і за
    // правильної paid-гілки це так, тож текст лишається правильним, але
    // тепер це явно перевірено, а не випадковий збіг.
    expect(await markOrderRefunded(db, order.orderReference)).toBe('already-refunded');
    expect(pedalStock().STANDARD).toBe(9); // склад не змінився
  });

  it('редеставлений колбек по документі старого формату (без stockReturned) → обережний невідомий результат', async () => {
    // Документ, записаний до появи поля stockReturned: status уже
    // 'refunded', але поле відсутнє. Такий документ у продакшні неможливий
    // (markOrderRefunded завжди пише stockReturned разом з refundedAt), але
    // це саме той момент, де read-back не має мовчки трактувати "поле
    // відсутнє" як "false" — інакше менеджер отримає seed:stock наосліп.
    orderDocs.push({
      _id: 'PEDAL01-legacy',
      productId: 'PEDAL01',
      sizes: order.sizes,
      amount: order.amount,
      status: 'refunded',
      createdAt: new Date(),
      expiresAt: new Date(),
      refundedAt: new Date(),
      customer: order.customer,
      // навмисно без stockReturned
    });

    expect(await markOrderRefunded(db, 'PEDAL01-legacy')).toBe('already-refunded-unknown');
    expect(pedalStock().STANDARD).toBe(10); // склад узагалі не чіпаємо
  });
});
