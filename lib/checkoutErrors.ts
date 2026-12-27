/**
 * Що сказати покупцеві на 409 з /api/checkout і що з відповіді взяти в стан.
 * Тіло приходить із мережі, тому все незнайоме чи неповне дає загальну помилку
 * й нічого не міняє: зіпсований прайс зламав би суму в кошику.
 */
import type { PriceList } from './pricing';
import { variantKeys, variantTitle, type Product } from './products';

export const PAY_FAILED_MSG = 'Не вдалося почати оплату. Спробуйте ще раз.';
const SOLD_OUT_MSG = 'На жаль, товар щойно розібрали. Оновили наявність.';
const JUST_TAKEN_MSG = 'Речі щойно розібрали. Перевірте кошик і спробуйте ще раз.';

export interface CheckoutError {
  text: string;
  prices?: PriceList;
  availability?: Record<string, boolean>;
  /** Варіанти, яких не вистачило; порожньо — склад повернувся між двома читаннями. */
  missing?: string[];
}

/** По рядку на кожну річ: саме «M» не каже, футболка це чи лонгслів. */
export function missingText(product: Product, keys: string[]): string {
  return keys
    .map(
      (key) =>
        `${variantTitle(product, key)}: такої кількості вже немає. Зменште кількість або приберіть річ. ` +
        'Якщо ви щойно скасували оплату, річ звільниться протягом 10 хвилин',
    )
    .join('\n');
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

const isPriceList = (product: Product, v: unknown): v is PriceList =>
  isObject(v) &&
  variantKeys(product).every((key) => {
    const price = v[key];
    return isObject(price) && Number.isFinite(price.regular) && Number.isFinite(price.current);
  });

const isFlags = (v: unknown): v is Record<string, boolean> =>
  isObject(v) && Object.values(v).every((flag) => typeof flag === 'boolean');

/** seenAmount — сума, яку покупець бачив, коли тиснув оплату. */
export function checkoutErrorMessage(
  product: Product,
  body: unknown,
  seenAmount: number,
): CheckoutError {
  const failed = { text: PAY_FAILED_MSG };
  if (!isObject(body)) return failed;

  if (body.error === 'price-changed') {
    const { amount, prices } = body;
    if (typeof amount !== 'number' || !isPriceList(product, prices)) return failed;
    // Дорожче, ніж бачив покупець, стає лише коли скінчилась знижка.
    const reason = amount > seenAmount ? 'Знижка завершилася' : 'Ціна змінилася';
    return { text: `${reason}. Нова сума: ${amount} грн`, prices };
  }

  if (body.error === 'out-of-stock') {
    const { availability, missing } = body;
    if (!isFlags(availability)) return failed;
    // Товар без вибору (педаль): кількості там не міняють.
    if (!product.showVariantPicker) return { text: SOLD_OUT_MSG, availability };
    if (!Array.isArray(missing)) return failed;
    const known = variantKeys(product).filter((key) => missing.includes(key));
    return {
      text: known.length ? missingText(product, known) : JUST_TAKEN_MSG,
      availability,
      missing: known,
    };
  }

  return failed;
}
