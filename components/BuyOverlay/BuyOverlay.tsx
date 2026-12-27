'use client';

import { useCheckout } from '@/components/Checkout/CheckoutProvider';
import { saleLabel } from '@/lib/pricing';
import type { DropItem } from '@/lib/products';
import styles from './BuyOverlay.module.css';

export function BuyOverlay({ item }: { item: DropItem }) {
  const { open, prices, available } = useCheckout();
  // Як useSoldOut, але лише за розмірами цієї речі.
  const soldOut = available !== null && item.variantKeys.every((key) => available[key] === false);
  // Усі розміри речі коштують однаково.
  const price = prices[item.variantKeys[0]];
  const label = price.sale && saleLabel(price.sale);

  return (
    <div className={styles.overlay}>
      <div className={styles.stack}>
        {/* Над розпроданою кнопкою ціна нічого не обіцяє. */}
        {label && !soldOut && (
          <p className={styles.sale}>
            <span className={styles.saleTitle}>{label[0].toUpperCase() + label.slice(1)}</span>
            <b className={styles.salePrice}>{price.current} грн</b>
            {/* Закреслення скрінрідер не озвучує, тому є приховане «замість». */}
            <span className={styles.srOnly}> замість </span>
            <s className={styles.saleOld}>{price.regular}</s>
          </p>
        )}
        <button className={styles.buy} onClick={() => open(item.key)} disabled={soldOut}>
          {soldOut ? 'Розпродано' : 'Забрати'}
          <span className={styles.srOnly}>: {item.title}</span>
        </button>
      </div>
    </div>
  );
}
