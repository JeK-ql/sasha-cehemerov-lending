'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { parsePriceInput, sameStoredPrice, type StoredPrice } from '@/lib/pricing';
import { savePriceAction } from './actions';
import { ReloadButton } from './ReloadButton';
import styles from './admin.module.css';

const LOST = 'Невідомо, чи збережено. Онови сторінку й перевір ціну';

const fieldsOf = ({ regular, salePrice, saleOn }: StoredPrice) => ({
  regular: String(regular),
  salePrice: salePrice === null ? '' : String(salePrice),
  saleOn,
});

const payable = (p: StoredPrice) => (p.saleOn ? p.salePrice : p.regular);
const saleWord = (on: boolean) => (on ? 'увімкнена' : 'вимкнена');

/** Рядки «було → стане» для підтвердження. */
function changes(from: StoredPrice, to: StoredPrice): string[] {
  const lines: string[] = [];
  if (from.regular !== to.regular) {
    lines.push(`Звичайна ціна: ${from.regular} → ${to.regular}`);
  }
  if (from.salePrice !== to.salePrice) {
    lines.push(`Акційна ціна: ${from.salePrice ?? 'немає'} → ${to.salePrice ?? 'немає'}`);
  }
  if (from.saleOn !== to.saleOn) {
    lines.push(`Акція: ${saleWord(from.saleOn)} → ${saleWord(to.saleOn)}`);
  }
  lines.push(
    payable(from) === payable(to)
      ? `Покупець платитиме, як і зараз, ${payable(to)} грн`
      : `Покупець платитиме: ${payable(from)} → ${payable(to)} грн`,
  );
  return lines;
}

export function PriceForm({
  unitId,
  initial,
  saleHint,
}: {
  unitId: string;
  initial: StoredPrice;
  saleHint: boolean;
}) {
  // Значення, з якими форму відкрили. Свіжі дані сторінки (збереження іншого
  // блока) їх не міняють, бо поля теж лишаються старими.
  const [saved, setSaved] = useState(initial);
  const [fields, setFields] = useState(() => fieldsOf(initial));
  /** Ціна, що чекає на підтвердження. */
  const [next, setNext] = useState<StoredPrice | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  const parsed = parsePriceInput(fields);
  const dirty = !('price' in parsed && sameStoredPrice(saved, parsed.price));
  const locked = next !== null;

  const change = (patch: Partial<typeof fields>) => {
    setFields({ ...fields, ...patch });
    setMessage(null);
  };

  const review = (event: FormEvent) => {
    event.preventDefault();
    if ('price' in parsed) {
      setNext(parsed.price);
      setMessage(null);
    } else {
      setMessage({ text: parsed.message, ok: false });
    }
  };

  const save = () =>
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof savePriceAction>>;
      try {
        result = await savePriceAction(unitId, fields, saved);
      } catch (err) {
        unstable_rethrow(err); // redirect/notFound обробляє Next
        result = { ok: false, message: LOST };
      }
      // Після await оновлення стану треба знову позначати переходом.
      startTransition(() => {
        setNext(null);
        if (result.ok === false) {
          setMessage({ text: result.message, ok: false });
          return;
        }
        setSaved(result.price);
        setFields(fieldsOf(result.price));
        setMessage({ text: 'Збережено', ok: true });
      });
    });

  return (
    <form onSubmit={review} className={styles.form}>
      <p>
        Зараз на сайті: {payable(saved)} грн{saved.saleOn && ', акція'}
      </p>
      <label htmlFor={`${unitId}-regular`} className={styles.label}>
        Звичайна ціна
      </label>
      <input
        id={`${unitId}-regular`}
        inputMode="numeric"
        autoComplete="off"
        value={fields.regular}
        disabled={locked}
        onChange={(e) => change({ regular: e.target.value })}
        className={styles.input}
      />
      <label htmlFor={`${unitId}-sale`} className={styles.label}>
        Акційна ціна
      </label>
      <input
        id={`${unitId}-sale`}
        inputMode="numeric"
        autoComplete="off"
        value={fields.salePrice}
        disabled={locked}
        onChange={(e) => change({ salePrice: e.target.value })}
        className={styles.input}
      />
      <label className={styles.switch}>
        <input
          type="checkbox"
          role="switch"
          checked={fields.saleOn}
          disabled={locked}
          onChange={(e) => change({ saleOn: e.target.checked })}
        />
        Акція
      </label>
      {saleHint && <p className={styles.label}>Акцію видно у вікні замовлення</p>}
      {dirty && <p className={styles.unsaved}>Не збережено</p>}
      {next ? (
        <div className={styles.form}>
          <ul className={styles.changes}>
            {changes(saved, next).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <button type="button" disabled={pending} onClick={save} className={styles.button}>
            Підтвердити
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => setNext(null)}
            className={`${styles.button} ${styles.secondary}`}
          >
            Скасувати
          </button>
        </div>
      ) : (
        <button type="submit" disabled={!dirty} className={styles.button}>
          Зберегти
        </button>
      )}
      <p role="status">{message?.ok && message.text}</p>
      <p role="alert" className={styles.error}>
        {message?.ok === false && message.text}
      </p>
      {message?.text.includes('Онови сторінку') && <ReloadButton />}
    </form>
  );
}
