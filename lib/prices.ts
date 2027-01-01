/**
 * Ціни з колекції `prices`: `_id` документа — id одиниці (priceUnits).
 * Лише для сервера (тягне драйвер бази): клієнтські компоненти цей файл не
 * імпортують, їм вистачає lib/pricing.
 */
import type { Db } from 'mongodb';
import { unstable_cache } from 'next/cache';
import { connection } from 'next/server';
import { cache } from 'react';
import { getDb } from './mongo';
import { priceList, type PriceList, type StoredPrice, type StoredPrices } from './pricing';
import type { Product } from './products';

export const PRICES_TAG = 'prices';

export async function readPrices(db: Db): Promise<StoredPrices> {
  const docs = await db.collection<StoredPrice & { _id: string }>('prices').find({}).toArray();
  return Object.fromEntries(
    docs.map(({ _id, regular, salePrice, saleOn }) => [_id, { regular, salePrice, saleOn }]),
  );
}

const cachedPrices = unstable_cache(async () => readPrices(await getDb()), [PRICES_TAG], {
  tags: [PRICES_TAG],
  revalidate: 300,
});

// Помилку ловимо зовні unstable_cache, щоб вона не потрапила в кеш. cache з
// React — одна спроба на запит, навіть невдала: метадані й сторінка не чекають
// на лежачу базу двічі.
const storedPrices = cache(async (): Promise<StoredPrices> => {
  try {
    return await cachedPrices();
  } catch (err) {
    console.error('Price read failed, using registry prices', err);
    return {};
  }
});

/** Прайс товару для сторінок магазину. */
export async function shopPrices(product: Product): Promise<PriceList> {
  // Спершу чекаємо на запит: збірка не має читати базу.
  await connection();
  return priceList(product, await storedPrices());
}
