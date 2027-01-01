import { describe, it, expect } from 'vitest';
import {
  ADMIN_COOKIE,
  ADMIN_PATH,
  SESSION_SECONDS,
  createSession,
  passwordMatches,
  verifySession,
} from '../adminAuth';

const PASSWORD = 'довгий-пароль-власника';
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

describe('сесія', () => {
  const token = createSession(PASSWORD, issued);
  const [expires, signature] = token.split('.');

  it('містить строк дії й не містить пароля', () => {
    expect(expires).toBe(String(end.getTime()));
    expect(token).not.toContain(PASSWORD);
  });

  it('чинна одразу й за секунду до кінця 30 днів', () => {
    expect(verifySession(token, PASSWORD, issued)).toBe(true);
    expect(verifySession(token, PASSWORD, new Date('2027-01-31T11:59:59.000Z'))).toBe(true);
  });

  it('нечинна в момент завершення і пізніше', () => {
    expect(verifySession(token, PASSWORD, end)).toBe(false);
    expect(verifySession(token, PASSWORD, new Date('2027-03-01T00:00:00.000Z'))).toBe(false);
  });

  it('інший пароль на сервері скасовує вхід', () => {
    expect(verifySession(token, 'новий-пароль', issued)).toBe(false);
  });

  it('змінений строк дії', () => {
    expect(verifySession(`${Number(expires) + 1000}.${signature}`, PASSWORD, issued)).toBe(false);
  });

  it('чужий підпис', () => {
    const foreign = createSession('чужий-пароль', issued).split('.')[1];
    expect(verifySession(`${expires}.${foreign}`, PASSWORD, issued)).toBe(false);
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
    expect(verifySession(garbage, PASSWORD, issued)).toBe(false);
  });

  it('без токена', () => {
    expect(verifySession(undefined, PASSWORD, issued)).toBe(false);
  });

  it.each([undefined, ''])('пароль на сервері %j — вхід закритий', (password) => {
    expect(verifySession(token, password, issued)).toBe(false);
  });
});
