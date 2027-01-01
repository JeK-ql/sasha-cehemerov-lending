'use server';

import { cookies, headers } from 'next/headers';
import {
  ADMIN_COOKIE,
  ADMIN_PATH,
  SESSION_SECONDS,
  adminPassword,
  createSession,
  passwordMatches,
} from '@/lib/adminAuth';
import { clearAttempts, registerAttempt } from '@/lib/adminLogin';
import { getDb } from '@/lib/mongo';

/* Кожен експорт тут — публічна дія, яку можна викликати в обхід сторінки. */

export async function loginAction(
  _prev: { message: string | null },
  formData: FormData,
): Promise<{ message: string | null }> {
  const password = adminPassword();
  if (!password) return { message: 'Пароль на сервері ще не заданий' };
  // Без секрету не підписати cookie. Перевіряємо до пароля, щоб відповідь не
  // залежала від того, чи його вгадано.
  const secret = process.env.WAYFORPAY_SECRET_KEY;
  if (!secret) {
    console.error('admin login failed: WAYFORPAY_SECRET_KEY is not set');
    return { message: 'Не вдалося увійти. Спробуй ще раз' };
  }

  try {
    const typed = String(formData.get('password') ?? '');
    const ip = (await headers()).get('x-forwarded-for')?.split(',')[0].trim() || 'local';
    const db = await getDb();
    if (!(await registerAttempt(db, ip, new Date()))) {
      return { message: 'Забагато спроб. Спробуй через 15 хвилин' };
    }
    if (!passwordMatches(typed, password)) return { message: 'Неправильний пароль' };
    await clearAttempts(db, ip);
    (await cookies()).set(ADMIN_COOKIE, createSession(password, secret, new Date()), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: ADMIN_PATH,
      maxAge: SESSION_SECONDS,
    });
    return { message: null };
  } catch (err) {
    console.error('admin login failed', err);
    return { message: 'Не вдалося увійти. Спробуй ще раз' };
  }
}
