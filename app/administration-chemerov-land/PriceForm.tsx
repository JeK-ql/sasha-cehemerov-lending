'use client';

import Image from 'next/image';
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

/** Натиснута кнопка зникла разом із фокусом: віддаємо його новому блоку. Якщо
    власник уже в іншому полі, не чіпаємо. Стабільна, тож React кличе її раз. */
const focusOnMount = (el: HTMLElement | null) => {
  if (document.activeElement === document.body) el?.focus();
};

export function PriceForm({
  unitId,
  title,
  photo,
  initial,
  saleHint,
}: {
  unitId: string;
  title: string;
  photo: string | null;
  initial: StoredPrice;
  saleHint: boolean;
}) {
  // Значення, з якими форму відкрили. Свіжі дані сторінки (збереження іншого
  // блока) їх не міняють, бо поля теж лишаються старими.
  const [saved, setSaved] = useState(initial);
  const [fields, setFields] = useState(() => fieldsOf(initial));
  const [open, setOpen] = useState(false);
  /** Форму вже відкривали: лише тоді кнопці, що повернулась, дістається фокус. */
  const [used, setUsed] = useState(false);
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

  const show = (opened: boolean) => {
    setOpen(opened);
    setUsed(true);
    setNext(null);
    setFields(fieldsOf(saved));
    // Про невідомий результат кажемо й далі: «Зараз на сайті» може бути неправдою.
    setMessage((m) => (m?.text.includes('Онови сторінку') ? m : null));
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
        setOpen(false);
        setMessage({ text: 'Збережено', ok: true });
      });
    });

  return (
    <form onSubmit={review} className={styles.form}>
      <div className={styles.head}>
        {/* Назва поруч, тож фото для читання з екрана зайве. */}
        {photo && <Image src={photo} alt="" width={104} height={104} className={styles.photo} />}
        <div>
          <h2 className={styles.itemTitle}>{title}</h2>
          <p className={styles.now}>
            <span className={styles.label}>Зараз на сайті: </span>
            <strong>{payable(saved)} грн</strong>
            {saved.saleOn && (
              <>
                {' '}
                <s>
                  <span className={styles.srOnly}>замість </span>
                  {saved.regular}
                </s>{' '}
                <span className={styles.sale}>Акція</span>
              </>
            )}
          </p>
        </div>
      </div>
      {!open ? (
        <button
          ref={used ? focusOnMount : undefined}
          type="button"
          onClick={() => show(true)}
          className={`${styles.button} ${styles.secondary}`}
        >
          Змінити ціну чи акцію
        </button>
      ) : (
        <div ref={focusOnMount} tabIndex={-1} className={styles.edit}>
          <div className={styles.prices}>
            <div>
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
            </div>
            <div>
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
            </div>
          </div>
          <label className={styles.switch}>
            Акція
            <input
              type="checkbox"
              role="switch"
              checked={fields.saleOn}
              disabled={locked}
              onChange={(e) => change({ saleOn: e.target.checked })}
            />
          </label>
          {saleHint && (
            <p className={styles.label}>
              На сторінці товару акції не видно, лише у вікні замовлення
            </p>
          )}
          {/* Після обриву це невідомо, тож поруч із LOST такого не кажемо. */}
          {dirty && message?.text !== LOST && <p className={styles.label}>Ще не збережено</p>}
          {next ? (
            <div ref={focusOnMount} tabIndex={-1} className={styles.confirm}>
              <ul className={styles.changes}>
                {changes(saved, next).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <div className={styles.pair}>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setNext(null)}
                  className={`${styles.button} ${styles.secondary}`}
                >
                  Назад
                </button>
                <button type="button" disabled={pending} onClick={save} className={styles.button}>
                  Зберегти
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.pair}>
              <button
                type="button"
                onClick={() => show(false)}
                className={`${styles.button} ${styles.secondary}`}
              >
                Скасувати
              </button>
              <button type="submit" disabled={!dirty} className={styles.button}>
                Далі
              </button>
            </div>
          )}
        </div>
      )}
      <p role="status" className={styles.done}>
        {message?.ok && message.text}
      </p>
      <p role="alert" className={styles.error}>
        {message?.ok === false && message.text}
      </p>
      {message?.text.includes('Онови сторінку') && <ReloadButton />}
    </form>
  );
}
