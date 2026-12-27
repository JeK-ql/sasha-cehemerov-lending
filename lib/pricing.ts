/**
 * Єдине місце, де вирішується, скільки зараз коштує варіант і до якої дати.
 * Знижка вмикається й вимикається за часом сама: ручний перемикач довелося б
 * чіпати опівночі 1 січня.
 */
import type { Product } from './products';

export interface VariantPrice {
  regular: number;
  /** Скільки брати зараз. */
  current: number;
  /** null — зараз знижки немає. */
  sale: { startsAt: string; endsAt: string } | null;
}

export type PriceList = Record<string, VariantPrice>;

export function priceList(product: Product, now: Date): PriceList {
  const time = now.getTime();
  return Object.fromEntries(
    product.variants.map((v) => {
      const regular = v.price ?? product.price;
      const sale =
        v.sale && Date.parse(v.sale.startsAt) <= time && time < Date.parse(v.sale.endsAt)
          ? v.sale
          : null;
      const price: VariantPrice = {
        regular,
        current: sale ? sale.price : regular,
        sale: sale ? { startsAt: sale.startsAt, endsAt: sale.endsAt } : null,
      };
      return [v.key, price];
    }),
  );
}

/** Чи ті самі ціни. Прайс із сервера щоразу новий обʼєкт, тому порівнюється вміст. */
export function samePrices(a: PriceList, b: PriceList): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function cartTotal(prices: PriceList, sizes: Record<string, number>): number {
  return Object.entries(sizes).reduce(
    (sum, [key, n]) => sum + (n ? n * prices[key].current : 0),
    0,
  );
}

/**
 * РРРР-ММ-ДД за Києвом. Пояс заданий явно: інакше на сервері (UTC) і в
 * покупця та сама мить давала б різні дати.
 */
function kyivDate(ms: number): string {
  const parts = new Intl.DateTimeFormat('uk-UA', {
    // Той самий пояс, що Europe/Kyiv: старі браузери не знають нового id і кидають RangeError.
    timeZone: 'Europe/Kiev',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(ms);
  const t = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${t.year}-${t.month}-${t.day}`;
}

/** Останній день знижки: endsAt — це вже перша мить без неї. */
export function saleLastDay(endsAt: string): string {
  return kyivDate(Date.parse(endsAt) - 1);
}

/** «знижка 27.12–31.12» */
export function saleLabel(sale: { startsAt: string; endsAt: string }): string {
  const dayMonth = (date: string) => `${date.slice(8)}.${date.slice(5, 7)}`;
  return `знижка ${dayMonth(kyivDate(Date.parse(sale.startsAt)))}–${dayMonth(saleLastDay(sale.endsAt))}`;
}
