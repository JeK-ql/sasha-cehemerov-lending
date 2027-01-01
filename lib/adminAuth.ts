import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Вхід в адмінку за одним паролем (ADMIN_PASSWORD). Сесій у базі немає:
 * cookie несе строк дії та його підпис ключем, виведеним із пароля, тож
 * зміна пароля скасовує всі входи.
 */

export const ADMIN_PATH = '/administration-chemerov-land';
export const ADMIN_COOKIE = 'admin';
/** 30 днів. */
export const SESSION_SECONDS = 2592000;

const sha256 = (value: string) => createHash('sha256').update(value).digest();

/** Порівнює хеші: час не залежить ні від довжини пароля, ні від того, де різниця. */
export function passwordMatches(input: string, password: string | undefined): boolean {
  if (!password) return false;
  return timingSafeEqual(sha256(input.trim()), sha256(password));
}

const sign = (expires: string, password: string) =>
  createHmac('sha256', sha256(`admin-session:${password}`)).update(expires).digest('base64url');

/** Токен «кінець_у_мілісекундах.підпис». */
export function createSession(password: string, now: Date): string {
  const expires = String(now.getTime() + SESSION_SECONDS * 1000);
  return `${expires}.${sign(expires, password)}`;
}

export function verifySession(
  token: string | undefined,
  password: string | undefined,
  now: Date,
): boolean {
  if (!token || !password) return false;
  // Лише цифри й base64url: тоді довжина в символах дорівнює довжині в байтах.
  const parts = /^(\d+)\.([A-Za-z0-9_-]+)$/.exec(token);
  if (!parts) return false;
  const [, expires, signature] = parts;
  const expected = sign(expires, password);
  if (signature.length !== expected.length) return false;
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return false;
  return now.getTime() < Number(expires);
}
