/**
 * Зразки обох відповідей 409 з /api/checkout. Тести маршруту звіряють із ними
 * справжню відповідь, а тести форми беруть їх замість вигаданих тіл, тому
 * розійтися сервер і клієнт мовчки не можуть.
 */
import type { PriceList } from '../../pricing';

const TEE_REGULAR = { regular: 2600, current: 2600, sale: null };
const LONG_REGULAR = { regular: 3200, current: 3200, sale: null };

/**
 * Форму відкрили 31.12 з футболкою і лонгслівом на 5500, а оплату натиснули
 * 01.01: знижка скінчилась, сума вже 5800.
 */
export const PRICE_CHANGED_409: { error: 'price-changed'; amount: number; prices: PriceList } = {
  error: 'price-changed',
  amount: 5800,
  prices: {
    TEE_M: TEE_REGULAR,
    TEE_L: TEE_REGULAR,
    TEE_XL: TEE_REGULAR,
    LONG_M: LONG_REGULAR,
    LONG_L: LONG_REGULAR,
    LONG_XL: LONG_REGULAR,
  },
};

/**
 * Хотіли три лонгсліви L, а є два: LONG_L лишається «в наявності», бо дві
 * штуки ще можна купити, і тому причину називає саме missing.
 */
export const OUT_OF_STOCK_409: {
  error: 'out-of-stock';
  availability: Record<string, boolean>;
  missing: string[];
} = {
  error: 'out-of-stock',
  availability: {
    TEE_M: true,
    TEE_L: true,
    TEE_XL: true,
    LONG_M: true,
    LONG_L: true,
    LONG_XL: true,
  },
  missing: ['LONG_L'],
};
