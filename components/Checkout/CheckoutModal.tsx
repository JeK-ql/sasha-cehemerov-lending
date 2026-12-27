'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { useCheckout } from './CheckoutProvider';
import { icicleEdge } from '@/lib/icicles';
import { CheckoutForm } from './CheckoutForm';
import styles from './CheckoutModal.module.css';

/* Тривалість close-анімації панелі (300ms у CheckoutModal.module.css)
   + запас на кадр: анмаунт має відбутись ПІСЛЯ того, як шторка поїхала. */
const EXIT_MS = 340;

/* Крижаний край вікна: на телефоні вістрями вгору, на комп'ютері ліворуч. */
const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
const edge = icicleEdge();
const ICE = {
  '--ice-up': `polygon(${edge.map(([x, y]) => `${pct(x)} ${pct(1 - y)}`).join()},100% 100%,0 100%)`,
  '--ice-left': `polygon(${edge.map(([x, y]) => `${pct(1 - y)} ${pct(x)}`).join()},100% 100%,100% 0)`,
} as CSSProperties;

export function CheckoutModal() {
  const { isOpen, close, product } = useCheckout();
  const [mounted, setMounted] = useState(false);

  // Mount on open; keep mounted through the exit animation, then unmount.
  useEffect(() => {
    if (isOpen) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional mount trigger when opening
      setMounted(true);
      return;
    }
    if (mounted) {
      const t = setTimeout(() => setMounted(false), EXIT_MS);
      return () => clearTimeout(t);
    }
  }, [isOpen, mounted]);

  // Lock body scroll + close on Escape while open.
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, close]);

  if (!mounted) return null;

  // The element mounts directly with data-state="open" — the keyframe
  // animation runs the moment it renders, no frame-timing trickery needed.
  const state = isOpen ? 'open' : 'closing';

  return (
    <div className={styles.overlay} data-state={state} onClick={close}>
      <div
        className={styles.panel}
        data-state={state}
        data-theme={product.checkoutTheme}
        style={ICE}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className={styles.grab} />
        <div className={styles.scroll}>
          <div className={styles.head}>
            <span className={`${styles.title} display`}>ЗАМОВЛЕННЯ</span>
            <button className={styles.x} onClick={close} aria-label="Закрити">✕</button>
          </div>
          <CheckoutForm product={product} />
        </div>
      </div>
    </div>
  );
}
