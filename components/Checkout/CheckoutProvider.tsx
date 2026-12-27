'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  cartKey,
  changeQuantity,
  draftKey,
  hasUnavailable,
  latestOnly,
  parseCart,
  payableSizes,
  STOCK_RETRY_LIMIT,
  STOCK_RETRY_MS,
} from '@/lib/cart';
import { emptySizes, totalQuantity } from '@/lib/checkoutSchema';
import { cartTotal, samePrices, type PriceList } from '@/lib/pricing';
import type { DropItem, Product } from '@/lib/products';
import { CheckoutModal } from './CheckoutModal';

interface CheckoutContextValue {
  isOpen: boolean;
  /** first — річ, з блока якої відкривають вікно: вона стоїть там першою. */
  open: (first?: DropItem['key']) => void;
  first?: DropItem['key'];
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

const isTabVisible = () => document.visibilityState === 'visible';
const onVisibilityChange = (listener: () => void) => {
  document.addEventListener('visibilitychange', listener);
  return () => document.removeEventListener('visibilitychange', listener);
};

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
  const [first, setFirst] = useState<DropItem['key']>();
  const [prices, setPrices] = useState(serverPrices);
  // Провайдер переживає router.replace. Інші ціни з сервера беремо, а
  // виставлені через setPrices не чіпаємо, поки сервер шле те саме.
  const [lastServerPrices, setLastServerPrices] = useState(serverPrices);
  if (!samePrices(lastServerPrices, serverPrices)) {
    setLastServerPrices(serverPrices);
    setPrices(serverPrices);
  }
  const [sizes, setSizes] = useState(() => emptySizes(product));
  // Поки сховище не прочитане, писати в нього не можна: порожній кошик
  // першого рендера затер би збережений.
  const [restored, setRestored] = useState(false);
  const [available, setAvailable] = useState<Record<string, boolean> | null>(null);
  const [claimStock] = useState(latestOnly);
  const visible = useSyncExternalStore(onVisibilityChange, isTabVisible, () => true);
  // Кошик, прийнятий з іншої вкладки: він уже в сховищі.
  const adopted = useRef<Record<string, number> | null>(null);

  // Свіжіша відповідь (зокрема 409) знецінює запити, розпочаті до неї.
  const applyAvailability = useCallback(
    (next: Record<string, boolean>) => {
      claimStock();
      setAvailable(next);
    },
    [claimStock],
  );

  // Помилка запиту нічого не блокує — checkout переперевірить резервом.
  const refreshStock = useCallback(() => {
    const isLatest = claimStock();
    fetch(`/api/stock?product=${product.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((avail: Record<string, boolean> | null) => {
        if (avail && isLatest()) setAvailable(avail);
      })
      .catch(() => {});
  }, [product.id, claimStock]);

  const open = useCallback((item?: DropItem['key']) => {
    setFirst(item);
    setIsOpen(true);
    setOpenCount((n) => n + 1);
    refreshStock();
  }, [refreshStock]);
  const close = useCallback(() => setIsOpen(false), []);

  // Кошик читаємо після монтування: на сервері сховища немає, а перший показ
  // там і в браузері мусить збігатися.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(cartKey(product.id));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage доступний лише після монтування
      if (raw !== null) setSizes(parseCart(product, raw));
    } catch {
      /* сховище недоступне — лишається порожній кошик */
    }
    setRestored(true);
  }, [product]);

  useEffect(() => {
    // Прийняте з іншої вкладки назад не пишемо: інакше вкладки перекидалися б
    // кошиком, а прибраний після оплати ключ зʼявлявся б знову.
    if (!restored || sizes === adopted.current) return;
    try {
      localStorage.setItem(cartKey(product.id), JSON.stringify(sizes));
    } catch {
      /* сховище недоступне (приватний режим) — не критично */
    }
  }, [sizes, restored, product.id]);

  // Інша вкладка змінила кошик (зокрема оплатила його) — беремо її стан.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      // key === null — сховище очистили повністю.
      if (e.key !== null && e.key !== cartKey(product.id)) return;
      try {
        // Читаємо поточне значення, а не e.newValue: подія могла запізнитися.
        const next = parseCart(product, localStorage.getItem(cartKey(product.id)));
        adopted.current = next;
        setSizes(next);
      } catch {
        /* сховище недоступне */
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [product]);

  // Товару обмежена кількість: питаємо сервер, що ще в наявності, під час
  // завантаження сторінки, відкриття вікна (open) і повернення на вкладку.
  useEffect(() => {
    refreshStock();
  }, [refreshStock]);

  useEffect(
    () =>
      onVisibilityChange(() => {
        if (isTabVisible()) refreshStock();
      }),
    [refreshStock],
  );

  // Поки чогось немає, перепитуємо: чужий чи власний резерв може звільнитися,
  // а заблокована кнопка «Розпродано» сама вікно не відкриє. openCount і
  // visible у залежностях, щоб відлік починався знову.
  const missing = hasUnavailable(available);
  useEffect(() => {
    if (!visible || !missing) return;
    let left = STOCK_RETRY_LIMIT;
    const timer = setInterval(() => {
      refreshStock();
      left -= 1;
      if (left === 0) clearInterval(timer);
    }, STOCK_RETRY_MS);
    return () => clearInterval(timer);
  }, [visible, missing, openCount, refreshStock]);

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
        first,
        close,
        product,
        prices,
        setPrices,
        sizes,
        changeSize,
        clearCart,
        available,
        applyAvailability,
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
