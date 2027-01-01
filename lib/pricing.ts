/**
 * Єдине місце, де вирішується, скільки зараз коштує варіант. Ціни й перемикач
 * акції приходять із бази, дат в акції немає: її вмикає й вимикає власник.
 * Файл іде і в браузер, тому тут нічого серверного.
 */
import { priceUnits, type PriceUnit, type Product } from './products';

export interface VariantPrice {
  regular: number;
  /** Скільки брати зараз. */
  current: number;
}

export type PriceList = Record<string, VariantPrice>;

/** Ціна однієї одиниці (priceUnits), як її задано в базі. */
export interface StoredPrice {
  regular: number;
  salePrice: number | null;
  saleOn: boolean;
}

export type StoredPrices = Record<string, StoredPrice>;

const isAmount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1;

/**
 * Чинні налаштування одиниці. Документ із бази не довіряється: зіпсоване поле
 * не має ні зламати сторінку, ні ввімкнути акцію.
 */
export function unitPrice(unit: PriceUnit, stored: StoredPrices): StoredPrice {
  const doc = stored[unit.id];
  if (!doc) return { regular: unit.regular, salePrice: unit.salePrice, saleOn: false };
  const regular = isAmount(doc.regular) ? doc.regular : unit.regular;
  const salePrice = isAmount(doc.salePrice) ? doc.salePrice : null;
  const saleOn = doc.saleOn === true && salePrice !== null && salePrice < regular;
  return { regular, salePrice, saleOn };
}

export function priceList(product: Product, stored: StoredPrices): PriceList {
  return Object.fromEntries(
    priceUnits(product).flatMap((unit) => {
      const { regular, salePrice, saleOn } = unitPrice(unit, stored);
      const price: VariantPrice = { regular, current: saleOn ? salePrice! : regular };
      return unit.variantKeys.map((key) => [key, price] as const);
    }),
  );
}

export function isOnSale(price: VariantPrice): boolean {
  return price.current < price.regular;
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
