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
import {
  priceList,
  sameStoredPrice,
  unitPrice,
  type PriceList,
  type StoredPrice,
  type StoredPrices,
} from './pricing';
import type { PriceUnit, Product } from './products';

export const PRICES_TAG = 'prices';

type PriceDoc = StoredPrice & { _id: string };

export async function readPrices(db: Db): Promise<StoredPrices> {
  const docs = await db.collection<PriceDoc>('prices').find({}).toArray();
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

/**
 * Записує ціну, лише якщо чинна досі та, яку бачила форма (`seen`). Умовою
 * запису є сирі поля прочитаного документа: чужий запис між читанням і записом
 * не затирається, а зіпсований документ усе одно виправляється.
 */
export async function savePrice(
  db: Db,
  unit: PriceUnit,
  price: StoredPrice,
  seen: StoredPrice,
): Promise<'saved' | 'changed'> {
  const prices = db.collection<PriceDoc>('prices');
  const doc = await prices.findOne({ _id: unit.id });
  const current = unitPrice(unit, doc ? { [unit.id]: doc } : {});
  if (!sameStoredPrice(current, seen)) return 'changed';

  if (!doc) {
    try {
      await prices.insertOne({ _id: unit.id, ...price });
      return 'saved';
    } catch (err) {
      // E11000: документ щойно створив хтось інший.
      if ((err as { code?: number }).code === 11000) return 'changed';
      throw err;
    }
  }

  // Рівність із null у MongoDB збігається і з відсутнім полем, тому відсутнє
  // називаємо прямо.
  const unchanged = Object.fromEntries(
    (['regular', 'salePrice', 'saleOn'] as const).map((field) => [
      field,
      field in doc ? doc[field] : { $exists: false },
    ]),
  );
  const { matchedCount } = await prices.updateOne(
    { _id: unit.id, ...unchanged },
    { $set: price },
  );
  return matchedCount ? 'saved' : 'changed';
}
