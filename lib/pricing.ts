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

/** Чи ті самі налаштування. `b` приходить і з клієнта, тому може бути чим завгодно. */
export function sameStoredPrice(a: StoredPrice, b: StoredPrice): boolean {
  return a.regular === b?.regular && a.salePrice === b.salePrice && a.saleOn === b.saleOn;
}

/** Поля форми ціни такими, як їх вписали. */
export interface PriceInput {
  regular: string;
  salePrice: string;
  saleOn: boolean;
}

const MAX_PRICE = 1_000_000;
const BAD_PRICE = { message: 'Ціна має бути цілим числом від 1 до 1 000 000' };

/** Лише цифри, пробіли між ними (і нерозривні) не заважають; null — не ціна. */
function parseAmount(text: string): number | null {
  const digits = text.replace(/\s/g, '');
  const value = Number(digits);
  return /^\d+$/.test(digits) && value >= 1 && value <= MAX_PRICE ? value : null;
}

/**
 * Перевірка вводу, спільна для форми й сервера. На сервері типам вірити не
 * можна: усе, що не два рядки й прапорець, — відмова.
 */
export function parsePriceInput(input: PriceInput): { price: StoredPrice } | { message: string } {
  const { regular, salePrice, saleOn } = input ?? ({} as PriceInput);
  if (typeof regular !== 'string' || typeof salePrice !== 'string' || typeof saleOn !== 'boolean') {
    return BAD_PRICE;
  }

  const full = parseAmount(regular);
  const empty = salePrice.trim() === '';
  const sale = empty ? null : parseAmount(salePrice);
  if (full === null || (!empty && sale === null)) return BAD_PRICE;
  if (saleOn && (sale === null || sale >= full)) {
    return { message: 'Акційна ціна має бути меншою за звичайну' };
  }
  return { price: { regular: full, salePrice: sale, saleOn } };
}
