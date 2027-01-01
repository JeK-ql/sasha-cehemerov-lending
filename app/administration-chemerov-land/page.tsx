import type { Metadata, Viewport } from 'next';
import { ADMIN_PATH } from '@/lib/adminAuth';
import { isLoggedIn } from '@/lib/adminSession';
import { releaseExpiredReservations, stockLevels } from '@/lib/inventory';
import { getDb } from '@/lib/mongo';
import { readPrices } from '@/lib/prices';
import { unitPrice, type StoredPrices } from '@/lib/pricing';
import { PRODUCT_IDS, PRODUCTS, priceUnits, variantKeys } from '@/lib/products';
import { LoginForm } from './LoginForm';
import { PriceForm } from './PriceForm';
import { ReloadButton } from './ReloadButton';
import { StockRow } from './StockRow';
import styles from './admin.module.css';

/* null прибирає успадковані від layout опис і картинку магазину. */
export const metadata: Metadata = {
  title: 'Адмінка',
  description: null,
  openGraph: null,
  twitter: null,
  robots: { index: false, follow: false },
  alternates: { canonical: ADMIN_PATH },
};

/** Смуга браузера під світлу сторінку; решта налаштувань — з layout. */
export const viewport: Viewport = { themeColor: '#ECEFF8' };

/** Блок на кожну річ у продажу, новіші товари вгорі. */
async function Items() {
  const products = [...PRODUCT_IDS]
    .reverse()
    .map((id) => PRODUCTS[id])
    .filter((product) => product.forSale);

  // Прямо з бази, а не з кешу магазину: власнику потрібні чинні значення.
  let stored: StoredPrices;
  const stock: Record<string, Record<string, number>> = {};
  try {
    const db = await getDb();
    await releaseExpiredReservations(db);
    stored = await readPrices(db);
    for (const product of products) {
      stock[product.id] = await stockLevels(db, product.id, variantKeys(product));
    }
  } catch (err) {
    console.error('admin data read failed', err);
    return (
      <>
        <p role="alert" className={styles.error}>
          База не відповідає. Онови сторінку
        </p>
        <ReloadButton />
      </>
    );
  }

  const cards = products.flatMap((product) =>
    priceUnits(product).map((unit) => (
      <section key={unit.id} className={styles.card}>
        <PriceForm
          unitId={unit.id}
          title={unit.title}
          photo={unit.thumb}
          initial={unitPrice(unit, stored)}
          // Без блоків речей сторінка товару ціни не показує.
          saleHint={!product.items}
        />
        {/* Підпис для очей: з екрана поле кожного розміру має власний. */}
        <p aria-hidden className={styles.stockHead}>
          Додати чи відняти, діє одразу
        </p>
        {unit.variantKeys.map((key) => {
          // Єдиний варіант (педаль) мітки не має.
          const label = product.showVariantPicker
            ? product.variants.find((v) => v.key === key)!.label
            : null;
          return (
            <StockRow
              key={key}
              productId={product.id}
              variantKey={key}
              label={label}
              // Для читання з екрана: «Лонгслів «ОБожеМій» L».
              name={label ? `${unit.title} ${label}` : unit.title}
              initial={stock[product.id][key]}
            />
          );
        })}
      </section>
    )),
  );
  return <div className={styles.cards}>{cards}</div>;
}

export default async function AdminPage() {
  const loggedIn = await isLoggedIn();

  // data-admin ховає яйце гри, див. GameEgg.module.css.
  return (
    <main data-admin className={styles.page}>
      {loggedIn ? (
        <>
          <header className={styles.header}>
            <h1 className={styles.title}>Адмінка</h1>
            <p className={styles.label}>
              Залишок: скільки ще можна продати. Оплачені замовлення вже відняті
            </p>
          </header>
          <Items />
        </>
      ) : (
        <LoginForm />
      )}
    </main>
  );
}
