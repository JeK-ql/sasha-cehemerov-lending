import type { Metadata } from 'next';
import { ADMIN_PATH } from '@/lib/adminAuth';
import { isLoggedIn } from '@/lib/adminSession';
import { getDb } from '@/lib/mongo';
import { readPrices } from '@/lib/prices';
import { unitPrice, type StoredPrices } from '@/lib/pricing';
import { PRODUCT_IDS, PRODUCTS, priceUnits } from '@/lib/products';
import { LoginForm } from './LoginForm';
import { PriceForm } from './PriceForm';
import { ReloadButton } from './ReloadButton';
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

/** Блок на кожну річ у продажу, новіші товари вгорі. */
async function Items() {
  // Прямо з бази, а не з кешу магазину: власнику потрібні чинні значення.
  let stored: StoredPrices;
  try {
    stored = await readPrices(await getDb());
  } catch (err) {
    console.error('admin price read failed', err);
    return (
      <>
        <p role="alert" className={styles.error}>
          База не відповідає. Онови сторінку
        </p>
        <ReloadButton />
      </>
    );
  }

  return [...PRODUCT_IDS]
    .reverse()
    .map((id) => PRODUCTS[id])
    .filter((product) => product.forSale)
    .flatMap((product) =>
      priceUnits(product).map((unit) => (
        <section key={unit.id} className={styles.item}>
          <h2 className={styles.itemTitle}>{unit.title}</h2>
          <PriceForm
            unitId={unit.id}
            initial={unitPrice(unit, stored)}
            // Без блоків речей сторінка товару ціни не показує.
            saleHint={!product.items}
          />
        </section>
      )),
    );
}

export default async function AdminPage() {
  const loggedIn = await isLoggedIn();

  // data-admin ховає яйце гри, див. GameEgg.module.css.
  return (
    <main data-admin className={styles.page}>
      {loggedIn ? (
        <>
          <h1 className={styles.title}>Адмінка</h1>
          <Items />
        </>
      ) : (
        <LoginForm />
      )}
    </main>
  );
}
