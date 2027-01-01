import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { revalidateTag, updateTag } from 'next/cache';
import { cookies, headers } from 'next/headers';
import type { Db } from 'mongodb';
import { createSession } from '@/lib/adminAuth';
import { getDb } from '@/lib/mongo';
import { isLoggedIn } from '@/lib/adminSession';
import { readPrices } from '@/lib/prices';
import { priceList, type StoredPrice } from '@/lib/pricing';
import { PRODUCTS } from '@/lib/products';
import { fakeDb } from '@/lib/__tests__/helpers/fakeMongo';
import { changeStockAction, loginAction, savePriceAction } from './actions';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock('next/cache', () => ({
  unstable_cache: (load: unknown) => load,
  updateTag: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock('@/lib/mongo', () => ({ getDb: vi.fn() }));

const PASSWORD = 'довгий-пароль-власника';
const SECRET = 'секрет-сервера';
const WRONG = { message: 'Неправильний пароль' };
const PAUSE = { message: 'Забагато спроб. Спробуй через 15 хвилин' };
const FAILED = { message: 'Не вдалося увійти. Спробуй ще раз' };

/** Двійник cookie запиту: що поставили, те й читається. */
const jar = new Map<string, string>();
const setCookie = vi.fn((name: string, value: string, _options: object) => {
  jar.set(name, value);
});

const from = (forwardedFor: string) =>
  vi.mocked(headers).mockResolvedValue(new Headers({ 'x-forwarded-for': forwardedFor }));

const login = (password?: string) => {
  const form = new FormData();
  if (password !== undefined) form.set('password', password);
  return loginAction({ message: null }, form);
};

beforeEach(() => {
  jar.clear();
  setCookie.mockClear();
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: setCookie,
  } as unknown as Awaited<ReturnType<typeof cookies>>);
  from('203.0.113.7');
  vi.mocked(getDb).mockReset().mockResolvedValue(fakeDb([], []));
  vi.stubEnv('ADMIN_PASSWORD', PASSWORD);
  vi.stubEnv('WAYFORPAY_SECRET_KEY', SECRET);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('loginAction', () => {
  it('правильний пароль ставить cookie на 30 днів лише для адмінки', async () => {
    expect(await isLoggedIn()).toBe(false);

    expect(await login(PASSWORD)).toEqual({ message: null });

    expect(setCookie).toHaveBeenCalledTimes(1);
    expect(setCookie).toHaveBeenCalledWith('admin', expect.any(String), {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/administration-chemerov-land',
      maxAge: 2592000,
    });
    expect(await isLoggedIn()).toBe(true);
  });

  it('у production cookie лише по https', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    await login(PASSWORD);

    expect(setCookie.mock.calls[0][2]).toMatchObject({ secure: true });
  });

  it('пробіли на краях пароля не заважають', async () => {
    expect(await login(`  ${PASSWORD}  `)).toEqual({ message: null });
    expect(await isLoggedIn()).toBe(true);
  });

  it.each(['не той', '', undefined])('неправильний пароль (%j)', async (password) => {
    expect(await login(password)).toEqual(WRONG);
    expect(setCookie).not.toHaveBeenCalled();
  });

  it('шоста спроба — пауза, навіть із правильним паролем', async () => {
    for (let i = 0; i < 5; i++) expect(await login('не той')).toEqual(WRONG);

    expect(await login(PASSWORD)).toEqual(PAUSE);
    expect(setCookie).not.toHaveBeenCalled();
  });

  it('десять одночасних спроб — не більше пʼяти порівнянь', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => login('не той')));

    expect(results.filter((r) => r.message === WRONG.message)).toHaveLength(5);
    expect(results.filter((r) => r.message === PAUSE.message)).toHaveLength(5);
  });

  it('успішний вхід стирає лічильник', async () => {
    for (let i = 0; i < 4; i++) await login('не той');
    await login(PASSWORD);

    for (let i = 0; i < 5; i++) expect(await login('не той')).toEqual(WRONG);
  });

  it('лічильник за першою адресою з x-forwarded-for', async () => {
    from('203.0.113.7, 10.0.0.1');
    for (let i = 0; i < 5; i++) await login('не той');

    from('203.0.113.7, 10.0.0.2');
    expect(await login('не той')).toEqual(PAUSE);

    from('198.51.100.1, 10.0.0.1');
    expect(await login('не той')).toEqual(WRONG);
  });

  it('база недоступна — увійти не можна, пароль і секрет у лог не потрапляють', async () => {
    vi.mocked(getDb).mockRejectedValue(new Error('db down'));

    expect(await login(PASSWORD)).toEqual(FAILED);
    expect(setCookie).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
    expect(String(vi.mocked(console.error).mock.calls)).not.toContain(PASSWORD);
    expect(String(vi.mocked(console.error).mock.calls)).not.toContain(SECRET);
  });

  it('збій під час стирання лічильника — теж без cookie', async () => {
    let deletes = 0;
    vi.mocked(getDb).mockResolvedValue({
      collection: () => ({
        createIndex: async () => 'ttl',
        // Перший delete прибирає прострочене, другий стирає лічильник.
        deleteOne: async () => {
          if (++deletes === 2) throw new Error('db down');
          return { deletedCount: 0 };
        },
        findOneAndUpdate: async () => ({ count: 1 }),
      }),
    } as unknown as Db);

    expect(await login(PASSWORD)).toEqual(FAILED);
    expect(setCookie).not.toHaveBeenCalled();
  });

  it.each(['', '   ', undefined])('пароль на сервері %j — спроба не рахується', async (value) => {
    vi.stubEnv('ADMIN_PASSWORD', value);

    expect(await login('')).toEqual({ message: 'Пароль на сервері ще не заданий' });
    expect(getDb).not.toHaveBeenCalled();
    expect(setCookie).not.toHaveBeenCalled();
    expect(await isLoggedIn()).toBe(false);
  });

  it.each(['', undefined])('секрет на сервері %j — увійти не можна', async (value) => {
    vi.stubEnv('WAYFORPAY_SECRET_KEY', value);

    // Відповідь однакова: без секрету пароль не перевіряється й не вгадується.
    expect(await login(PASSWORD)).toEqual(FAILED);
    expect(await login('не той')).toEqual(FAILED);
    expect(getDb).not.toHaveBeenCalled();
    expect(setCookie).not.toHaveBeenCalled();
    expect(String(vi.mocked(console.error).mock.calls)).not.toContain(PASSWORD);
  });

  it('пробіли на краях ADMIN_PASSWORD не заважають увійти', async () => {
    vi.stubEnv('ADMIN_PASSWORD', `  ${PASSWORD} \n`);

    expect(await login(PASSWORD)).toEqual({ message: null });
    expect(await isLoggedIn()).toBe(true);
  });
});

describe('isLoggedIn', () => {
  const signed = (password: string, secret = SECRET) =>
    jar.set('admin', createSession(password, secret, new Date()));

  it('звіряє cookie з паролем без пробілів на краях', async () => {
    vi.stubEnv('ADMIN_PASSWORD', `  ${PASSWORD} \n`);
    signed(PASSWORD);

    expect(await isLoggedIn()).toBe(true);
  });

  it('пароль із самих пробілів — те саме, що порожній', async () => {
    vi.stubEnv('ADMIN_PASSWORD', '   ');
    signed('   ');

    expect(await isLoggedIn()).toBe(false);
  });

  it.each([
    ['ADMIN_PASSWORD', 'новий-пароль'],
    ['WAYFORPAY_SECRET_KEY', 'новий-секрет'],
    ['WAYFORPAY_SECRET_KEY', ''],
    ['WAYFORPAY_SECRET_KEY', undefined],
  ])('зміна %s на %j скасовує вхід', async (name, value) => {
    await login(PASSWORD);
    expect(await isLoggedIn()).toBe(true);

    vi.stubEnv(name, value);

    expect(await isLoggedIn()).toBe(false);
  });
});

describe('savePriceAction', () => {
  const SESSION_ENDED = 'Вхід завершився. Онови сторінку й увійди знову';
  const UNKNOWN_ITEM = 'Невідома річ. Онови сторінку';
  const CHANGED = 'Ціну вже змінили. Онови сторінку';
  const UNSURE = 'Невідомо, чи збережено. Онови сторінку й перевір ціну';
  const BAD_PRICE = 'Ціна має бути цілим числом від 1 до 1 000 000';
  const BAD_SALE = 'Акційна ціна має бути меншою за звичайну';

  /** Лонгслів без документа в базі: ціни з реєстру, акція вимкнена. */
  const SEEN: StoredPrice = { regular: 3200, salePrice: 3000, saleOn: false };
  const SALE = { regular: '3 200', salePrice: '3000', saleOn: true };

  let docs: Record<string, unknown>[];

  const save = (input: unknown = SALE, seen: unknown = SEEN, unitId: unknown = 'DROP02-LONG') =>
    savePriceAction(unitId as string, input as typeof SALE, seen as StoredPrice);

  const refused = (message: string) => ({ ok: false, message });

  beforeEach(() => {
    docs = [];
    vi.mocked(getDb).mockResolvedValue(fakeDb([], [], { prices: docs }));
    vi.mocked(updateTag).mockClear();
    vi.mocked(revalidateTag).mockClear();
    jar.set('admin', createSession(PASSWORD, SECRET, new Date()));
  });

  it('успіх створює документ і одразу скидає кеш цін', async () => {
    expect(await save()).toEqual({
      ok: true,
      price: { regular: 3200, salePrice: 3000, saleOn: true },
    });

    expect(docs).toEqual([{ _id: 'DROP02-LONG', regular: 3200, salePrice: 3000, saleOn: true }]);
    expect(updateTag).toHaveBeenCalledTimes(1);
    expect(updateTag).toHaveBeenCalledWith('prices');
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('після запису всі розміри лонгсліва коштують 3000', async () => {
    await save();

    const prices = priceList(PRODUCTS.DROP02, await readPrices(await getDb()));
    for (const key of ['LONG_M', 'LONG_L', 'LONG_XL']) {
      expect(prices[key]).toEqual({ regular: 3200, current: 3000 });
    }
    expect(prices.TEE_M).toEqual({ regular: 2600, current: 2600 });
  });

  it('повторний запис оновлює той самий документ', async () => {
    await save();
    await save(
      { regular: '3400', salePrice: '', saleOn: false },
      { regular: 3200, salePrice: 3000, saleOn: true },
    );

    expect(docs).toEqual([{ _id: 'DROP02-LONG', regular: 3400, salePrice: null, saleOn: false }]);
  });

  it.each([undefined, 'підроблена'])('без входу (%j) — ні читання, ні запису', async (token) => {
    jar.clear();
    if (token) jar.set('admin', token);

    expect(await save()).toEqual(refused(SESSION_ENDED));
    // Вхід перевіряється першим: навіть сміття замість аргументів нічого не розповідає.
    expect(await save(null, null, null)).toEqual(refused(SESSION_ENDED));
    expect(getDb).not.toHaveBeenCalled();
    expect(docs).toEqual([]);
    expect(updateTag).not.toHaveBeenCalled();
  });

  it.each(['NOPE', 'DROP02', '', null, { $ne: null }, ['DROP02-LONG']])(
    'невідома річ %j — без запису',
    async (unitId) => {
      expect(await save(SALE, SEEN, unitId)).toEqual(refused(UNKNOWN_ITEM));
      expect(getDb).not.toHaveBeenCalled();
      expect(docs).toEqual([]);
      expect(updateTag).not.toHaveBeenCalled();
    },
  );

  it('звичайна ціна 2900 з увімкненою акційною 3000 відхиляється', async () => {
    expect(await save({ regular: '2900', salePrice: '3000', saleOn: true })).toEqual(
      refused(BAD_SALE),
    );
    expect(docs).toEqual([]);
    expect(updateTag).not.toHaveBeenCalled();
  });

  it.each(['1', '1000000'])('межа %s приймається', async (regular) => {
    expect((await save({ regular, salePrice: '', saleOn: false })).ok).toBe(true);
    expect(docs).toMatchObject([{ regular: Number(regular) }]);
  });

  it.each([
    { regular: '1000001', salePrice: '', saleOn: false },
    { regular: 3200, salePrice: '', saleOn: false },
    null,
  ])('негодящий ввід %j — без запису', async (input) => {
    expect(await save(input)).toEqual(refused(BAD_PRICE));
    expect(docs).toEqual([]);
    expect(updateTag).not.toHaveBeenCalled();
  });

  it('застарілі значення форми нічого не міняють', async () => {
    const current = { _id: 'DROP02-LONG', regular: 3300, salePrice: 3000, saleOn: false };
    docs.push({ ...current });

    // SEEN — з того часу, коли документа ще не було: інший пристрій його створив.
    expect(await save()).toEqual(refused(CHANGED));
    expect(docs).toEqual([current]);
    expect(updateTag).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it.each([undefined, null, 'seen', {}, { ...SEEN, regular: '3200' }])(
    'значення форми %j — без запису й без винятку',
    async (seen) => {
      expect(await savePriceAction('DROP02-LONG', SALE, seen as StoredPrice)).toEqual(
        refused(CHANGED),
      );
      expect(docs).toEqual([]);
      expect(updateTag).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['помилка запису', async () => ({ collection: () => ({
      findOne: async () => null,
      insertOne: async () => {
        throw new Error('db down');
      },
    }) }) as unknown as Db],
    ['немає зв’язку з базою', async (): Promise<Db> => {
      throw new Error('db down');
    }],
  ])('%s — невідомо, чи збережено', async (_name, db) => {
    vi.mocked(getDb).mockImplementation(db);

    expect(await save()).toEqual(refused(UNSURE));
    expect(revalidateTag).toHaveBeenCalledTimes(1);
    expect(revalidateTag).toHaveBeenCalledWith('prices', 'max');
    expect(updateTag).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });
});

describe('changeStockAction', () => {
  const SESSION_ENDED = 'Вхід завершився. Онови сторінку й увійди знову';
  const UNKNOWN_ITEM = 'Невідома річ. Онови сторінку';
  const BAD_AMOUNT = 'Кількість має бути цілим числом від 1 до 1000';
  const NOT_ENOUGH = 'Стільки немає';
  const UNSURE = 'Невідомо, чи змінилося. Онови сторінку й звір залишок';

  let inventory: Record<string, unknown>[];
  let orders: Record<string, unknown>[];

  const change = (delta: unknown, key: unknown = 'TEE_M', productId: unknown = 'DROP02') =>
    changeStockAction(productId as string, key as string, delta as number);

  const refused = (message: string) => ({ ok: false, message });
  const drop02 = () => ({ _id: 'DROP02', stock: { TEE_M: 3, TEE_L: 7 } });

  /** Неоплачена заявка на дві TEE_M, час якої минув. */
  const expired = () => ({
    _id: 'DROP02-old',
    productId: 'DROP02',
    sizes: { TEE_M: 2 },
    status: 'pending',
    expiresAt: new Date(Date.now() - 1000),
  });

  beforeEach(() => {
    inventory = [drop02()];
    orders = [];
    vi.mocked(getDb).mockResolvedValue(fakeDb(inventory, orders));
    vi.mocked(updateTag).mockClear();
    vi.mocked(revalidateTag).mockClear();
    jar.set('admin', createSession(PASSWORD, SECRET, new Date()));
  });

  it('«+» 10 за залишку 3 дає 13, інші розміри не чіпає', async () => {
    expect(await change(10)).toEqual({ ok: true, stock: 13 });
    expect(inventory).toEqual([{ _id: 'DROP02', stock: { TEE_M: 13, TEE_L: 7 } }]);
    // Сторінки читають склад щоразу з бази, скидати нічого.
    expect(updateTag).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('«−» 5 за залишку 3 — «Стільки немає» і поточний залишок', async () => {
    expect(await change(-5)).toEqual({ ok: false, message: NOT_ENOUGH, stock: 3 });
    expect(inventory).toEqual([drop02()]);
  });

  it('прострочені резерви звільняються перед зміною', async () => {
    orders.push(expired());

    // Без двох звільнених одиниць відняти 5 не вийшло б.
    expect(await change(-5)).toEqual({ ok: true, stock: 0 });
    expect(orders[0].status).toBe('released');
  });

  it.each([1000, -1000])('межа %s приймається', async (delta) => {
    inventory[0] = { _id: 'DROP02', stock: { TEE_M: 1000 } };

    expect(await change(delta)).toEqual({ ok: true, stock: 1000 + delta });
  });

  it('педаль без документа: «−» не створює його, «+» створює', async () => {
    inventory.length = 0;

    expect(await change(-1, 'STANDARD', 'PEDAL01')).toEqual({
      ok: false,
      message: NOT_ENOUGH,
      stock: 0,
    });
    expect(inventory).toEqual([]);
    expect(await change(2, 'STANDARD', 'PEDAL01')).toEqual({ ok: true, stock: 2 });
    expect(inventory).toEqual([{ _id: 'PEDAL01', stock: { STANDARD: 2 } }]);
  });

  it.each([undefined, 'підроблена'])('без входу (%j) — база не чіпається', async (token) => {
    jar.clear();
    if (token) jar.set('admin', token);

    expect(await change(1)).toEqual(refused(SESSION_ENDED));
    expect(await change(null, null, null)).toEqual(refused(SESSION_ENDED));
    expect(getDb).not.toHaveBeenCalled();
    expect(inventory).toEqual([drop02()]);
  });

  it.each([
    ['NOPE', 'TEE_M'],
    ['constructor', 'TEE_M'],
    ['__proto__', 'TEE_M'],
    [null, 'TEE_M'],
    [['DROP02'], 'TEE_M'],
    ['DROP02', 'МАЛЕНЬКИЙ'],
    ['DROP02', 'constructor'],
    ['DROP02', '__proto__'],
    ['DROP02', 'TEE_M.x'],
    ['DROP02', ['TEE_M']],
    ['DROP02', { $ne: null }],
    ['DROP02', undefined],
  ])('товар %j, розмір %j — без запису', async (productId, key) => {
    expect(await changeStockAction(productId as string, key as string, 1)).toEqual(
      refused(UNKNOWN_ITEM),
    );
    expect(getDb).not.toHaveBeenCalled();
    expect(inventory).toEqual([drop02()]);
  });

  it('товар, знятий із продажу, — без запису', async () => {
    const product = PRODUCTS.DROP01 as { forSale: boolean };
    product.forSale = false;
    try {
      expect(await change(1, 'МАЛЕНЬКИЙ', 'DROP01')).toEqual(refused(UNKNOWN_ITEM));
    } finally {
      product.forSale = true;
    }
    expect(getDb).not.toHaveBeenCalled();
  });

  it.each([0, 1001, -1001, 1.5, NaN, Infinity, '10', null, undefined, [10]])(
    'кількість %j — без запису',
    async (delta) => {
      expect(await change(delta)).toEqual(refused(BAD_AMOUNT));
      expect(getDb).not.toHaveBeenCalled();
      expect(inventory).toEqual([drop02()]);
    },
  );

  it('немає зв’язку з базою — невідомо, чи змінилося', async () => {
    vi.mocked(getDb).mockRejectedValue(new Error('db down'));

    expect(await change(1)).toEqual(refused(UNSURE));
    expect(console.error).toHaveBeenCalled();
  });

  it('не вдалося звільнити резерви — залишок не чіпаємо', async () => {
    const db = fakeDb(inventory, orders);
    vi.mocked(getDb).mockResolvedValue({
      collection: (name: string) =>
        name === 'orders'
          ? {
              find: () => {
                throw new Error('db down');
              },
            }
          : db.collection(name),
    } as unknown as Db);

    expect(await change(1)).toEqual(refused(UNSURE));
    expect(inventory).toEqual([drop02()]);
  });

  it('помилка запису — невідомо, чи змінилося, і без повтору', async () => {
    const write = vi.fn().mockRejectedValue(new Error('connection reset'));
    vi.mocked(getDb).mockResolvedValue({
      collection: () => ({
        find: () => ({ toArray: async () => [] }),
        findOneAndUpdate: write,
      }),
    } as unknown as Db);

    expect(await change(1)).toEqual(refused(UNSURE));
    expect(write).toHaveBeenCalledTimes(1);
  });
});
