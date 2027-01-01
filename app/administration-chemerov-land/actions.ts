'use server';

import { revalidateTag, updateTag } from 'next/cache';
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
import { isLoggedIn } from '@/lib/adminSession';
import { adjustStock, releaseExpiredReservations } from '@/lib/inventory';
import { getDb } from '@/lib/mongo';
import { PRICES_TAG, savePrice } from '@/lib/prices';
import { parsePriceInput, type PriceInput, type StoredPrice } from '@/lib/pricing';
import { PRODUCT_IDS, PRODUCTS, priceUnits, variantKeys } from '@/lib/products';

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

type SaveResult = { ok: true; price: StoredPrice } | { ok: false; message: string };

const refuse = (message: string): SaveResult => ({ ok: false, message });

export async function savePriceAction(
  unitId: string,
  input: PriceInput,
  seen: StoredPrice,
): Promise<SaveResult> {
  if (!(await isLoggedIn())) return refuse('Вхід завершився. Онови сторінку й увійди знову');

  const unit = PRODUCT_IDS.filter((id) => PRODUCTS[id].forSale)
    .flatMap((id) => priceUnits(PRODUCTS[id]))
    .find((u) => u.id === unitId);
  if (!unit) return refuse('Невідома річ. Онови сторінку');

  const parsed = parsePriceInput(input);
  if (!('price' in parsed)) return refuse(parsed.message);

  let outcome: 'saved' | 'changed';
  try {
    outcome = await savePrice(await getDb(), unit, parsed.price, seen);
  } catch (err) {
    console.error('admin price save failed', err);
    // Запис міг дійти. Не updateTag: той перемалював би сторінку й стер вписане.
    revalidateTag(PRICES_TAG, 'max');
    return refuse('Невідомо, чи збережено. Онови сторінку й перевір ціну');
  }
  if (outcome === 'changed') return refuse('Ціну вже змінили. Онови сторінку');

  updateTag(PRICES_TAG);
  return { ok: true, price: parsed.price };
}

type StockResult =
  | { ok: true; stock: number }
  | { ok: false; message: string; stock?: number };

export async function changeStockAction(
  productId: string,
  key: string,
  delta: number,
): Promise<StockResult> {
  if (!(await isLoggedIn())) {
    return { ok: false, message: 'Вхід завершився. Онови сторінку й увійди знову' };
  }

  // Аргументи — з мережі: у шлях Mongo йдуть лише товар і розмір з реєстру.
  const id = PRODUCT_IDS.find((p) => p === productId && PRODUCTS[p].forSale);
  if (!id || !variantKeys(PRODUCTS[id]).includes(key)) {
    return { ok: false, message: 'Невідома річ. Онови сторінку' };
  }
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 1000) {
    return { ok: false, message: 'Кількість має бути цілим числом від 1 до 1000' };
  }

  try {
    const db = await getDb();
    await releaseExpiredReservations(db);
    const { ok, stock } = await adjustStock(db, id, key, delta);
    return ok ? { ok: true, stock } : { ok: false, message: 'Стільки немає', stock };
  } catch (err) {
    console.error('admin stock change failed', err);
    // Той самий текст чекає StockRow: після нього кнопки замикаються.
    return { ok: false, message: 'Невідомо, чи змінилося. Онови сторінку й звір залишок' };
  }
}
