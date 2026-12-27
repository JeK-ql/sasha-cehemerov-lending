'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { cartKey, changeQuantity, draftKey, payableSizes, restoreCart } from '@/lib/cart';
import { emptySizes, totalQuantity } from '@/lib/checkoutSchema';
import { cartTotal, type PriceList } from '@/lib/pricing';
import type { Product } from '@/lib/products';
import { CheckoutModal } from './CheckoutModal';

interface CheckoutContextValue {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  product: Product;
  prices: PriceList;
  setPrices: (prices: PriceList) => void;
  /** Увесь кошик, разом із тим, чого зараз немає в наявності. */
  sizes: Record<string, number>;
  /** false — це натискання нічого не міняє (ліміт, нуль, розпродано). */
  changeSize: (key: string, delta: 1 | -1) => boolean;
  /** Прибирає кошик і чернетку контактів: замовлення оплачене. */
  clearCart: () => void;
  /** null — наявність ще не завантажена, усе вважається доступним. */
  available: Record<string, boolean> | null;
  applyAvailability: (available: Record<string, boolean>) => void;
  /** Те, що піде в замовлення: у недоступних варіантів 0. */
  payable: Record<string, number>;
  /** Сума й кількість — лише того, що в payable. */
  total: number;
  count: number;
}

const CheckoutContext = createContext<CheckoutContextValue | null>(null);

export function useCheckout() {
  const ctx = useContext(CheckoutContext);
  if (!ctx) throw new Error('useCheckout must be used within CheckoutProvider');
  return ctx;
}

export function CheckoutProvider({
  product,
  prices: serverPrices,
  children,
}: {
  product: Product;
  /** Рахує сервер: годиннику покупця ціну не довіряємо. */
  prices: PriceList;
  children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [openCount, setOpenCount] = useState(0);
  const [prices, setPrices] = useState(serverPrices);
  const [sizes, setSizes] = useState(() => emptySizes(product));
  // Поки сховище не прочитане, писати в нього не можна: порожній кошик
  // першого рендера затер би збережений.
  const [restored, setRestored] = useState(false);
  const [available, setAvailable] = useState<Record<string, boolean> | null>(null);

  const open = useCallback(() => {
    setIsOpen(true);
    setOpenCount((n) => n + 1);
  }, []);
  const close = useCallback(() => setIsOpen(false), []);

  // Кошик читаємо після монтування: на сервері сховища немає, а перший показ
  // там і в браузері мусить збігатися.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(cartKey(product.id));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage доступний лише після монтування
      if (raw) setSizes(restoreCart(product, JSON.parse(raw)));
    } catch {
      /* сховище недоступне або пошкоджене — лишається порожній кошик */
    }
    setRestored(true);
  }, [product]);

  useEffect(() => {
    if (!restored) return;
    try {
      localStorage.setItem(cartKey(product.id), JSON.stringify(sizes));
    } catch {
      /* сховище недоступне (приватний режим) — не критично */
    }
  }, [sizes, restored, product.id]);

  // Товару обмежена кількість: питаємо сервер, що ще в наявності, під час
  // завантаження сторінки й кожного відкриття вікна (openCount).
  // Помилка запиту нічого не блокує — checkout переперевірить резервом.
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/stock?product=${product.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((avail: Record<string, boolean> | null) => {
        if (avail && !cancelled) setAvailable(avail);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [product.id, openCount]);

  const clearCart = useCallback(() => {
    setSizes(emptySizes(product));
    try {
      localStorage.removeItem(cartKey(product.id));
      localStorage.removeItem(draftKey(product.id));
    } catch {
      /* приватний режим / вимкнене сховище — ігноруємо */
    }
  }, [product]);

  const changeSize = (key: string, delta: 1 | -1) => {
    // Розпроданий розмір не додається, але прибрати його можна.
    if (delta > 0 && available?.[key] === false) return false;
    // Саме значення рахується всередині updater: швидкі повторні тапи не
    // гублять інкременти й не пробивають ліміт.
    setSizes((s) => changeQuantity(product, s, key, delta));
    return changeQuantity(product, sizes, key, delta) !== sizes;
  };

  const payable = payableSizes(sizes, available ?? {});

  return (
    <CheckoutContext.Provider
      value={{
        isOpen,
        open,
        close,
        product,
        prices,
        setPrices,
        sizes,
        changeSize,
        clearCart,
        available,
        applyAvailability: setAvailable,
        payable,
        total: cartTotal(prices, payable),
        count: totalQuantity(payable),
      }}
    >
      {children}
      <CheckoutModal />
    </CheckoutContext.Provider>
  );
}
