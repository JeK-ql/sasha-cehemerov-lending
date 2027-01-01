import { cookies } from 'next/headers';
import { ADMIN_COOKIE, verifySession } from './adminAuth';

/**
 * Чи має запит чинний вхід. Кличуть і сторінка, і кожна дія адмінки. Окремо
 * від actions.ts: експорт із файлу 'use server' став би публічною дією.
 */
export async function isLoggedIn(): Promise<boolean> {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  return verifySession(token, process.env.ADMIN_PASSWORD, new Date());
}
