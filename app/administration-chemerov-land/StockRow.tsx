'use client';

import { useId, useState, useTransition } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { changeStockAction } from './actions';
import { BAD_AMOUNT, STOCK_UNSURE } from './messages';
import { ReloadButton } from './ReloadButton';
import styles from './admin.module.css';

export function StockRow({
  productId,
  variantKey,
  label,
  name,
  initial,
}: {
  productId: string;
  variantKey: string;
  label: string | null;
  name: string;
  initial: number;
}) {
  const id = useId();
  // Як і в PriceForm, перемальовування сторінки рядок не скидає.
  const [stock, setStock] = useState(initial);
  const [amount, setAmount] = useState('1');
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  /** Замок після невідомого результату: знімає лише оновлення сторінки. */
  const [unsure, setUnsure] = useState(false);

  const shown = unsure ? { text: STOCK_UNSURE, ok: false } : message;

  const change = (sign: 1 | -1) => {
    const typed = amount.trim();
    const count = /^\d+$/.test(typed) ? Number(typed) : 0;
    if (count < 1 || count > 1000) {
      setMessage({ text: BAD_AMOUNT, ok: false });
      return;
    }
    setMessage(null);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof changeStockAction>>;
      try {
        result = await changeStockAction(productId, variantKey, sign * count);
      } catch (err) {
        unstable_rethrow(err); // redirect/notFound обробляє Next
        result = { ok: false, message: STOCK_UNSURE };
      }
      // Замок — поза переходом: перехід React притримує, доки не скінчаться
      // всі запити, а тим часом повідомлення встигли б стерти.
      if (result.ok === false && result.message === STOCK_UNSURE) setUnsure(true);
      // Після await оновлення стану треба знову позначати переходом.
      startTransition(() => {
        if (result.ok === false) {
          if (result.stock !== undefined) setStock(result.stock);
          setMessage({ text: result.message, ok: false });
          return;
        }
        setStock(result.stock);
        setAmount('1');
        // «Було» рахуємо від відповіді: поки сторінка відкрита, могли купити.
        setMessage({ text: `Було ${result.stock - sign * count}, стало ${result.stock}`, ok: true });
      });
    });
  };

  return (
    // Поля всіх розмірів підписані однаково: з екрана їх розрізняє назва групи.
    <div role="group" aria-label={name} className={styles.stock}>
      {label && <h3>{label}</h3>}
      <p>Залишок: {stock}</p>
      <label htmlFor={id} className={styles.label}>
        Скільки додати чи відняти
      </label>
      <div className={styles.amount}>
        <button
          type="button"
          aria-label={`Відняти, ${name}`}
          disabled={pending || unsure}
          onClick={() => change(-1)}
          className={`${styles.button} ${styles.secondary}`}
        >
          −
        </button>
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          value={amount}
          // Інакше набране під час запиту стерло б повернення до 1.
          readOnly={pending}
          onChange={(e) => {
            setAmount(e.target.value);
            setMessage(null);
          }}
          className={styles.input}
        />
        <button
          type="button"
          aria-label={`Додати, ${name}`}
          disabled={pending || unsure}
          onClick={() => change(1)}
          className={styles.button}
        >
          +
        </button>
      </div>
      <p role="status">{shown?.ok && shown.text}</p>
      <p role="alert" className={styles.error}>
        {shown?.ok === false && shown.text}
      </p>
      {shown?.text.includes('Онови сторінку') && <ReloadButton />}
    </div>
  );
}
