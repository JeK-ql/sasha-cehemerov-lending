/**
 * Правила кошика без React і браузера: ліміт, відновлення зі сховища, що з
 * кошика зараз можна оплатити і коли його час очистити. Стан тримає
 * CheckoutProvider.
 */
import { restoreDraftSizes, totalQuantity } from './checkoutSchema';
import { variantKeys, type Product } from './products';

export const cartKey = (productId: string) => `isus-cart-v1:${productId}`;

// Чернетка контактів розводиться по товарах: інакше форма педалі підхопить
// чужу. Версія v2 — структура форми змінилась, старі чернетки несумісні.
export const draftKey = (productId: string) => `isus-checkout-draft-v2:${productId}`;

/**
 * Кошик після одного «+» чи «−». Якщо міняти нічого (ліміт, нуль, чужий
 * ключ), повертається той самий обʼєкт.
 */
export function changeQuantity(
  product: Product,
  sizes: Record<string, number>,
  key: string,
  delta: 1 | -1,
): Record<string, number> {
  if (!variantKeys(product).includes(key)) return sizes;
  // Ліміт — на весь кошик разом із тим, чого зараз немає в наявності.
  if (delta > 0 && totalQuantity(sizes) >= product.maxPerOrder) return sizes;
  const current = sizes[key] ?? 0;
  const next = Math.max(0, current + delta);
  return next === current ? sizes : { ...sizes, [key]: next };
}

/** Кошик зі сховища: сміття відкидається, зайве понад ліміт обрізається. */
export function restoreCart(product: Product, raw: unknown): Record<string, number> {
  const sizes = restoreDraftSizes(product, raw);
  let left = product.maxPerOrder;
  for (const key of variantKeys(product)) {
    sizes[key] = Math.min(sizes[key], left);
    left -= sizes[key];
  }
  return sizes;
}

/** Кошик із рядка сховища; null — ключа немає. Зіпсований рядок — порожній кошик. */
export function parseCart(product: Product, raw: string | null): Record<string, number> {
  let stored: unknown = null;
  try {
    stored = JSON.parse(raw ?? 'null');
  } catch {
    /* зіпсоване читається як порожнє */
  }
  return restoreCart(product, stored);
}

/** Як часто перепитуємо наявність, поки чогось немає. */
export const STOCK_RETRY_MS = 60_000;
/** Скільки разів поспіль: із запасом на резерв, який живе 10 хвилин. */
export const STOCK_RETRY_LIMIT = 15;

export function hasUnavailable(available: Record<string, boolean> | null): boolean {
  return available !== null && Object.values(available).includes(false);
}

/**
 * Кожна нова заявка знецінює попередні: claim() повертає перевірку «чи я ще
 * остання». Так повільна відповідь наявності не затирає свіжішу.
 */
export function latestOnly() {
  let last = 0;
  return () => {
    const mine = ++last;
    return () => mine === last;
  };
}

/**
 * Те, що піде в замовлення. Розпроданий варіант дає 0, але з кошика не
 * зникає: він повернеться сам, щойно знову буде в наявності.
 */
export function payableSizes(
  sizes: Record<string, number>,
  available: Record<string, boolean>,
): Record<string, number> {
  return Object.fromEntries(
    Object.entries(sizes).map(([key, n]) => [key, available[key] === false ? 0 : n]),
  );
}

export type PaymentVerdict = 'ok' | 'fail' | 'checking';

/**
 * Що показати після повернення з оплати. 'ok' — екран успіху, і саме тоді
 * кошик очищується.
 *
 * state — вердикт з адреси (paid=1 чи paid=0), status — відповідь нашої бази;
 * null — номера замовлення немає, тож лишається вірити адресі.
 */
export function paymentVerdict(
  state: 'ok' | 'fail',
  status: string | null,
  lastAttempt: boolean,
): PaymentVerdict {
  if (status === null) return state;
  if (status === 'paid') return 'ok';
  if (status === 'failed') return 'fail';
  // База мовчить або колбек так і не долетів — фолбек на адресу.
  if (status === 'unknown' || lastAttempt) return state;
  return 'checking';
}
