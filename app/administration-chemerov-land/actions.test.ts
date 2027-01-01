import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cookies, headers } from 'next/headers';
import type { Db } from 'mongodb';
import { createSession } from '@/lib/adminAuth';
import { getDb } from '@/lib/mongo';
import { isLoggedIn } from '@/lib/adminSession';
import { fakeDb } from '@/lib/__tests__/helpers/fakeMongo';
import { loginAction } from './actions';

vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));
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
