import { describe, it, expect, vi, afterEach } from 'vitest';
import { createHash, createHmac } from 'node:crypto';
import {
  ADMIN_COOKIE,
  ADMIN_PATH,
  SESSION_SECONDS,
  adminPassword,
  createSession,
  passwordMatches,
  verifySession,
} from '../adminAuth';

const PASSWORD = 'довгий-пароль-власника';
const SECRET = 'секрет-сервера';
const issued = new Date('2027-01-01T12:00:00.000Z');
/** Рівно 30 днів по тому. */
const end = new Date('2027-01-31T12:00:00.000Z');

describe('сталі адмінки', () => {
  it('адреса, назва cookie і строк входу', () => {
    expect(ADMIN_PATH).toBe('/administration-chemerov-land');
    expect(ADMIN_COOKIE).toBe('admin');
    expect(SESSION_SECONDS).toBe(2592000);
  });
});

describe('passwordMatches', () => {
  it('той самий пароль', () => {
    expect(passwordMatches(PASSWORD, PASSWORD)).toBe(true);
  });

  it('пробіли на краях вписаного відкидаються', () => {
    expect(passwordMatches(`  ${PASSWORD} \n`, PASSWORD)).toBe(true);
  });

  it.each(['інший', '', 'довгий-пароль', `${PASSWORD}1`, PASSWORD.toUpperCase()])(
    'не той пароль (%j)',
    (input) => {
      expect(passwordMatches(input, PASSWORD)).toBe(false);
    },
  );

  it.each([undefined, ''])('пароль на сервері %j — не підходить ніщо', (password) => {
    expect(passwordMatches('', password)).toBe(false);
    expect(passwordMatches(PASSWORD, password)).toBe(false);
  });
});

describe('adminPassword', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ['пароль', 'пароль'],
    ['  пароль \n', 'пароль'],
    ['два слова', 'два слова'],
    ['   ', undefined],
    ['', undefined],
    [undefined, undefined],
  ])('ADMIN_PASSWORD %j дає %j', (value, expected) => {
    vi.stubEnv('ADMIN_PASSWORD', value);

    expect(adminPassword()).toBe(expected);
  });
});

describe('сесія', () => {
  const token = createSession(PASSWORD, SECRET, issued);
  const [expires, signature] = token.split('.');

  it('містить строк дії й не містить ні пароля, ні секрету', () => {
    expect(expires).toBe(String(end.getTime()));
    expect(token).not.toContain(PASSWORD);
    expect(token).not.toContain(SECRET);
  });

  it('чинна одразу й за секунду до кінця 30 днів', () => {
    expect(verifySession(token, PASSWORD, SECRET, issued)).toBe(true);
    expect(verifySession(token, PASSWORD, SECRET, new Date('2027-01-31T11:59:59.000Z'))).toBe(true);
  });

  it('нечинна в момент завершення і пізніше', () => {
    expect(verifySession(token, PASSWORD, SECRET, end)).toBe(false);
    expect(verifySession(token, PASSWORD, SECRET, new Date('2027-03-01T00:00:00.000Z'))).toBe(false);
  });

  it('інший пароль на сервері скасовує вхід', () => {
    expect(verifySession(token, 'новий-пароль', SECRET, issued)).toBe(false);
  });

  it('змінений строк дії', () => {
    expect(verifySession(`${Number(expires) + 1000}.${signature}`, PASSWORD, SECRET, issued)).toBe(false);
  });

  it('чужий підпис', () => {
    const foreign = createSession('чужий-пароль', SECRET, issued).split('.')[1];
    expect(verifySession(`${expires}.${foreign}`, PASSWORD, SECRET, issued)).toBe(false);
  });

  it.each([
    '',
    'сміття',
    '.',
    `${expires}.`,
    `.${signature}`,
    `${expires}.${signature}.x`,
    `${expires}.${signature}x`,
    `Infinity.${signature}`,
    // Стільки ж символів, але більше байтів.
    `${expires}.${'ї'.repeat(signature.length)}`,
  ])('сміття замість токена (%j)', (garbage) => {
    expect(verifySession(garbage, PASSWORD, SECRET, issued)).toBe(false);
  });

  it('без токена', () => {
    expect(verifySession(undefined, PASSWORD, SECRET, issued)).toBe(false);
  });

  it.each([undefined, ''])('пароль на сервері %j — вхід закритий', (password) => {
    expect(verifySession(token, password, SECRET, issued)).toBe(false);
  });

  it('інший секрет на сервері скасовує вхід', () => {
    expect(verifySession(token, PASSWORD, 'новий-секрет', issued)).toBe(false);
  });

  it.each(['чужий-секрет', ''])(
    'токен із правильним паролем, але секретом %j — відхиляється',
    (secret) => {
      const forged = createSession(PASSWORD, secret, issued);

      expect(verifySession(forged, PASSWORD, SECRET, issued)).toBe(false);
    },
  );

  it.each([
    ['пароль як ключ', PASSWORD],
    ['хеш пароля як ключ', createHash('sha256').update(`admin-session:${PASSWORD}`).digest()],
  ])('підпис без секрету (%s) — відхиляється', (_name, key) => {
    const forged = createHmac('sha256', key).update(expires).digest('base64url');

    expect(verifySession(`${expires}.${forged}`, PASSWORD, SECRET, issued)).toBe(false);
  });

  it('пароль і секрет не склеюються: інший поділ тих самих символів — інший ключ', () => {
    const joined = createSession('пароль-а', 'б-секрет', issued);

    expect(verifySession(joined, 'пароль-', 'аб-секрет', issued)).toBe(false);
  });

  it.each([undefined, ''])('секрет на сервері %j — вхід закритий', (secret) => {
    expect(verifySession(token, PASSWORD, secret, issued)).toBe(false);
    expect(verifySession(createSession(PASSWORD, '', issued), PASSWORD, secret, issued)).toBe(false);
  });
});
