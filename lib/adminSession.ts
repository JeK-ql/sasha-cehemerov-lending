import { cookies } from 'next/headers';
import { ADMIN_COOKIE, adminPassword, verifySession } from './adminAuth';

/**
 * Чи має запит чинний вхід. Кличуть і сторінка, і кожна дія адмінки. Окремо
 * від actions.ts: експорт із файлу 'use server' став би публічною дією.
 */
export async function isLoggedIn(): Promise<boolean> {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  return verifySession(token, adminPassword(), process.env.WAYFORPAY_SECRET_KEY, new Date());
}
