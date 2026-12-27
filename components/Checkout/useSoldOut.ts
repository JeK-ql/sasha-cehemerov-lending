'use client';

import { variantKeys, type Product } from '@/lib/products';
import { useCheckout } from './CheckoutProvider';

/**
 * Чи розпродані всі варіанти товару.
 *
 * Поки наявність не завантажена, відповідь false: до відповіді /api/stock
 * кнопка лишається активною. Хибне «розпродано» коштує продажу, а чекаут
 * однаково перевірить наявність реальним резервом.
 *
 * Логіка живе окремо від кнопки, бо кнопок дві й виглядають вони по-різному
 * (YaromBuy на /too-much-yarom, PedalBuy на /pedal), а правило наявності одне.
 */
export function useSoldOut(product: Product): boolean {
  const { available } = useCheckout();
  return available !== null && variantKeys(product).every((k) => available[k] === false);
}
