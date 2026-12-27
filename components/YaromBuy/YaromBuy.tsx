'use client';

import { useCheckout } from '@/components/Checkout/CheckoutProvider';
import { useSoldOut } from '@/components/Checkout/useSoldOut';
import styles from './YaromBuy.module.css';

/** Кнопка купівлі поверх відео на /too-much-yarom. */
export function YaromBuy() {
  const { open, product } = useCheckout();
  const soldOut = useSoldOut(product);

  return (
    <div className={styles.overlay}>
      <button
        className={styles.buy}
        onClick={() => open()}
        disabled={soldOut}
        data-sold-out={soldOut ? 'true' : undefined}
      >
        {soldOut ? 'Розпродано' : 'Забрати'}
      </button>
    </div>
  );
}
