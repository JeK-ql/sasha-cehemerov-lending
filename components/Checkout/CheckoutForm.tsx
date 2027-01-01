'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { variantKeys, variantTitle, type Product } from '@/lib/products';
import type { CheckoutFormState } from '@/lib/types';
import { draftKey, payableSizes } from '@/lib/cart';
import {
  checkoutErrorMessage,
  missingText,
  PAY_FAILED_MSG,
  type CheckoutError,
} from '@/lib/checkoutErrors';
import { validateCheckout } from '@/lib/validateCheckout';
import styles from './CheckoutModal.module.css';
import { useCheckout } from './CheckoutProvider';
import { NovaPoshtaPicker } from './NovaPoshtaPicker';
import { OtherDeliveryFields } from './OtherDeliveryFields';
import { ItemSummary, ProductSummary } from './ProductSummary';
import { VariantPicker } from './VariantPicker';

type FieldKey = keyof CheckoutFormState;

/** Власний стан форми: контакти й доставка. Кількості тримає кошик. */
type Contacts = Omit<CheckoutFormState, 'sizes'>;

/** Опитування window.Wayforpay: крок і поріг, після якого це вже не «повільно». */
const WIDGET_POLL_MS = 200;
const WIDGET_WAIT_MS = 8000;

const WIDGET_BLOCKED_MSG =
  'Платіжний віджет не завантажився. Найчастіше його ріже блокувальник реклами ' +
  'або антитрекер - вимкніть його для цього сайту й перезавантажте сторінку.';
const WIDGET_LOADING_MSG = 'Платіжний віджет ще вантажиться - секунду.';

const emptyForm = (product: Product): Contacts => ({
  productId: product.id,
  fullName: '',
  phone: '',
  email: '',
  deliveryMode: 'np',
  city: '',
  cityRef: '',
  deliveryType: 'warehouse',
  warehouse: '',
  country: 'Україна',
  street: '',
  building: '',
  flat: '',
  zip: '',
});

/** Повідомлення на 409 разом із кошиком, про який воно говорить. */
type Notice = CheckoutError & {
  id: number;
  sizes: Record<string, number>;
  payable: Record<string, number>;
};

const sameCart = (a: Record<string, number>, b: Record<string, number>) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Що лишається від повідомлення, коли кошик чи наявність змінилися:
 * той самий обʼєкт — воно й досі правда, null — уже ні.
 */
function stillTrue(
  product: Product,
  notice: Notice,
  sizes: Record<string, number>,
  payable: Record<string, number>,
  available: Record<string, boolean> | null,
): Notice | null {
  // Педаль, як і раніше, тримає повідомлення до наступної відповіді.
  if (!product.showVariantPicker) return notice;
  if (notice.missing?.length) {
    // Річ блокує оплату, доки покупець не змінив її кількість. Якщо її не було
    // зовсім, а тепер є — склад повернувся, і повідомлення вже неправда.
    const missing = notice.missing.filter(
      (key) =>
        sizes[key] === notice.sizes[key] &&
        !(notice.availability?.[key] === false && available?.[key] !== false),
    );
    if (missing.length === notice.missing.length) return notice;
    return missing.length ? { ...notice, missing, text: missingText(product, missing) } : null;
  }
  return sameCart(sizes, notice.sizes) && sameCart(payable, notice.payable) ? notice : null;
}

export function CheckoutForm({ product }: { product: Product }) {
  const {
    sizes,
    changeSize: changeCartSize,
    first,
    prices,
    clearCart,
    available,
    applyAvailability,
    setPrices,
    payable,
    total,
    count,
  } = useCheckout();
  // Щойно оплачене. Вікно живе, поки вантажиться подяка, а кошик уже порожній:
  // тоді показуємо цей знімок і нічого не приймаємо.
  const [paidOrder, setPaidOrder] = useState<{
    sizes: Record<string, number>;
    payable: Record<string, number>;
    total: number;
    count: number;
  } | null>(null);
  const shown = paidOrder ?? { sizes, payable, total, count };
  // Ленивий ініт із чернетки. Форма монтується лише на клієнті (модалка до
  // відкриття рендерить null), тож читати localStorage тут безпечно — SSR її
  // не рендерить, розбіжності гідратації немає.
  const [data, setData] = useState<Contacts>(() => {
    try {
      const raw =
        typeof window !== 'undefined' ? localStorage.getItem(draftKey(product.id)) : null;
      if (raw) {
        const draft = JSON.parse(raw) as Partial<CheckoutFormState>;
        // У чернетках, збережених до появи кошика, ще лежать кількості.
        delete draft.sizes;
        return { ...emptyForm(product), ...draft, productId: product.id };
      }
    } catch {
      /* пошкоджена чернетка — стартуємо з чистої форми */
    }
    return emptyForm(product);
  });
  const [submitting, setSubmitting] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // Готовність платіжного віджета. Перевірка синхронна, у лінивому ініті:
  // форма монтується вже після кліку по кнопці покупки, тож зазвичай скрипт
  // давно на місці й «ГОТУЄМО ОПЛАТУ…» навіть не блимне.
  const [widgetReady, setWidgetReady] = useState(
    () => typeof window !== 'undefined' && !!window.Wayforpay,
  );
  const [widgetBlocked, setWidgetBlocked] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const priceRef = useRef<HTMLSpanElement>(null);
  // Повідомлення зʼявляється під кнопкою оплати, тож докручуємо до нього, щоб
  // на телефоні було видно обох.
  const revealNotice = useCallback((el: HTMLElement | null) => {
    el?.scrollIntoView({ block: 'nearest' });
  }, []);

  // Чекаємо на скрипт WayForPay опитуванням, а не подією onLoad: тег <Script>
  // оголошений у кореневому layout, і форма може змонтуватись як до його
  // завантаження, так і після — опитування коректне в обох випадках.
  useEffect(() => {
    if (widgetReady) return;
    const startedAt = Date.now();
    const id = setInterval(() => {
      if (window.Wayforpay) {
        setWidgetReady(true);
        setWidgetBlocked(false);
        return; // зміна widgetReady перезапустить ефект, cleanup зніме інтервал
      }
      // Після порогу це вже майже напевно блокувальник, але опитування
      // свідомо НЕ спиняємо: на дуже повільній мережі скрипт може доїхати
      // пізніше — тоді кнопка просто оживе сама.
      if (Date.now() - startedAt >= WIDGET_WAIT_MS) setWidgetBlocked(true);
    }, WIDGET_POLL_MS);
    return () => clearInterval(id);
  }, [widgetReady]);

  // Зберігаємо чернетку на кожну зміну — рефреш/повторне відкриття її відновлять.
  useEffect(() => {
    // Після оплати чернетку прибрано, і повертати її не можна.
    if (paidOrder) return;
    try {
      localStorage.setItem(draftKey(product.id), JSON.stringify(data));
    } catch {
      /* сховище недоступне (приватний режим) — не критично */
    }
  }, [data, product.id, paidOrder]);

  const markTouched = (k: FieldKey) =>
    setTouched((t) => (t[k] ? t : { ...t, [k]: true }));

  // Single helper: partial-merge into data. Used by every input and by the
  // NovaPoshtaPicker's onChange contract.
  const patch = (p: Partial<Contacts>) => setData((d) => ({ ...d, ...p }));

  const set = (k: 'fullName' | 'email') => (e: React.ChangeEvent<HTMLInputElement>) =>
    patch({ [k]: e.target.value });

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Без автоформатування: міжнародний («+», код країни, 7–15 цифр) або
    // український 0XXXXXXXXX. Пробіли/дужки/дефіси схема нормалізує перед перевіркою.
    patch({ phone: e.target.value });
  };

  // Пульс ціни через Web Animations API - явний (без анімації на маунті),
  // повторні кліки замінюють анімацію в польоті.
  const pulsePrice = () => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    priceRef.current?.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.2)' }, { transform: 'scale(1)' }],
      { duration: 320, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
    );
  };

  const changeSize = (key: string, delta: 1 | -1) => {
    // Поки запит у дорозі, кошик не міняється: оплата має збігтися з тим, що
    // покупець бачить.
    if (submitting) return;
    if (changeCartSize(key, delta) && delta > 0) {
      markTouched('sizes');
      pulsePrice();
    }
  };

  // Речі дропу; та, з блока якої відкрили вікно, стоїть першою.
  const items = product.items
    ? [...product.items].sort((a, b) => Number(b.key === first) - Number(a.key === first))
    : null;

  // Замовляється лише доступне: розпродане лишається в кошику, але не тут.
  const order: CheckoutFormState = { ...data, sizes: shown.payable };
  const errors = validateCheckout(order);
  const valid = Object.keys(errors).length === 0;
  const visibleError = (k: FieldKey): string | undefined =>
    errors[k] && (touched[k] || submitAttempted) ? errors[k] : undefined;

  if (notice) {
    const kept = stillTrue(product, notice, sizes, payable, available);
    if (kept !== notice) setNotice(kept);
  }
  const blocked = Boolean(notice?.missing?.length);
  // Вікно педалі не міняється: «розібрали» лишається на старому місці, вгорі.
  const soldOutOnTop = !product.showVariantPicker && Boolean(notice?.availability);

  // Обране, але вже розпродане: сума на кнопці поменшала, а пояснення біля
  // самого розміру далеко вгорі. Названого в повідомленні 409 двічі не кажемо.
  const leftOut = product.showVariantPicker
    ? variantKeys(product).filter(
        (key) =>
          shown.sizes[key] > 0 && shown.payable[key] === 0 && !notice?.missing?.includes(key),
      )
    : [];

  // Одне місце для платіжних повідомлень під кнопкою.
  const payNotice = !widgetReady && widgetBlocked ? WIDGET_BLOCKED_MSG : payError;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || blocked) return;
    if (!valid) {
      setSubmitAttempted(true);
      // Підказка про розмір стоїть далеко вгорі від кнопки: ведемо до неї.
      if (errors.sizes && product.showVariantPicker) {
        e.currentTarget.querySelector('[role="group"]')?.scrollIntoView({ block: 'center' });
      }
      return;
    }
    // Віджет перевіряємо ДО /api/checkout: той запит резервує товар на складі
    // на 10 хвилин, і без платіжного скрипта резерв просто згорів би — оплата
    // ніколи б не почалась, а товар усе одно зник би з наявності. Конструктор
    // захоплюємо в змінну, щоб запускати саме те, що щойно перевірили.
    const Widget = window.Wayforpay;
    if (!Widget) {
      setWidgetReady(false);
      setPayError(widgetBlocked ? WIDGET_BLOCKED_MSG : WIDGET_LOADING_MSG);
      return;
    }
    setPayError(null);
    // Нова спроба: відповідь на попередню вже нічого не пояснює.
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Сума з кнопки: якщо ціна вже інша, сервер не почне оплату мовчки.
        body: JSON.stringify({ ...order, expectedAmount: shown.total }),
      });
      if (res.status === 409) {
        // Ціна чи склад змінилися, поки заповнювали форму: беремо нові з
        // відповіді й кажемо про це біля кнопки. Оплата не починається.
        const reply = checkoutErrorMessage(product, await res.json().catch(() => null));
        if (reply.prices) setPrices(reply.prices);
        if (reply.availability) applyAvailability(reply.availability);
        setNotice({
          ...reply,
          id: (notice?.id ?? 0) + 1,
          sizes,
          payable: reply.availability ? payableSizes(sizes, reply.availability) : payable,
        });
        return;
      }
      if (!res.ok) throw new Error('checkout failed');
      const params = await res.json();
      // ref у редіректі: сторінка подяки перепитає фактичний статус у базі
      // (вердикт віджета — попередній, 3DS може підтвердитись пізніше).
      const ref = `&ref=${params.orderReference}`;
      new Widget().run(
        params,
        () => {
          // Оплату прийнято: заморожуємо вікно, чистимо кошик і чернетку,
          // ведемо на подяку.
          setPaidOrder({ sizes, payable, total, count });
          clearCart();
          window.location.assign(`${product.path}?paid=1${ref}`);
        },
        () => {
          // Відхилено: кошик і чернетку лишаємо, щоб можна було спробувати ще раз.
          window.location.assign(`${product.path}?paid=0${ref}`);
        },
        () => {
          /* pending (для карток рідко) — віджет сам покаже статус */
        },
      );
    } catch {
      // Раніше тут був нативний alert — тепер помилка живе в самій формі,
      // поруч із кнопкою, у стилістиці модалки й доступна скрінрідеру.
      setPayError(PAY_FAILED_MSG);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit} inert={paidOrder !== null}>
      {items ? (
        items.map((item, i) => (
          <div key={item.key} className={styles.dropItem}>
            <ItemSummary item={item} price={prices[item.variantKeys[0]]} />
            <VariantPicker
              product={product}
              item={item}
              sizes={shown.sizes}
              available={available}
              missing={notice?.missing ?? []}
              error={i === 0 ? visibleError('sizes') : undefined}
              onChange={changeSize}
            />
          </div>
        ))
      ) : (
        <>
          <ProductSummary
            product={product}
            sizes={shown.payable}
            price={prices[product.variants[0].key]}
          />
          {product.showVariantPicker && (
            <VariantPicker
              product={product}
              sizes={shown.sizes}
              available={available}
              missing={notice?.missing ?? []}
              error={visibleError('sizes')}
              onChange={changeSize}
            />
          )}
        </>
      )}
      {soldOutOnTop && (
        <span className={`${styles.fieldError} mono`} role="alert">
          {notice?.text}
        </span>
      )}

      <fieldset className={`${styles.block} ${styles.blockContact}`}>
        <Field
          label="ІМ'Я І ПРІЗВИЩЕ"
          value={data.fullName}
          onChange={set('fullName')}
          onBlur={() => markTouched('fullName')}
          autoComplete="name"
          autoCapitalize="words"
          error={visibleError('fullName')}
          hint={data.deliveryMode === 'other' ? 'для закордону - латиницею, як у паспорті' : undefined}
        />

        {/* Phone - inlined to cap length, set autoComplete and show the
            international placeholder; validation lives in checkoutSchema. */}
        <label className={styles.field}>
          <span className={`${styles.fieldLabel} mono`}>Телефон</span>
          <input
            className={styles.input}
            data-invalid={visibleError('phone') ? 'true' : undefined}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={data.phone}
            onChange={handlePhoneChange}
            onBlur={() => markTouched('phone')}
            maxLength={20}
            placeholder="ваш номер"
          />
          {visibleError('phone') && (
            <span className={`${styles.fieldError} mono`}>{visibleError('phone')}</span>
          )}
        </label>

        <Field
          label="ЕМЕЙЛ"
          value={data.email}
          onChange={set('email')}
          onBlur={() => markTouched('email')}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          error={visibleError('email')}
        />
      </fieldset>

      <fieldset className={`${styles.block} ${styles.blockDelivery}`}>
        <span className={`${styles.fieldLabel} ${styles.segLabel} mono`}>ДОСТАВКА</span>
        <div className={styles.segRow} role="radiogroup" aria-label="Спосіб доставки">
          <button
            type="button"
            className={styles.segBtn}
            data-active={data.deliveryMode === 'np' ? 'true' : undefined}
            aria-pressed={data.deliveryMode === 'np'}
            onClick={() => patch({ deliveryMode: 'np' })}
          >
            НОВА ПОШТА
          </button>
          <button
            type="button"
            className={styles.segBtn}
            data-active={data.deliveryMode === 'other' ? 'true' : undefined}
            aria-pressed={data.deliveryMode === 'other'}
            onClick={() => patch({ deliveryMode: 'other' })}
          >
            ІНШЕ
          </button>
        </div>
        <span className={`${styles.fieldHint} mono`}>
          Інше - Укрпошта: по Україні та за кордон
        </span>
        {data.deliveryMode === 'np' ? (
          <NovaPoshtaPicker
            value={data}
            onChange={patch}
            onBlur={markTouched}
            errors={{ city: visibleError('city'), warehouse: visibleError('warehouse') }}
          />
        ) : (
          <OtherDeliveryFields
            value={data}
            onChange={patch}
            onBlur={markTouched}
            errors={{
              country: visibleError('country'),
              city: visibleError('city'),
              street: visibleError('street'),
              building: visibleError('building'),
              zip: visibleError('zip'),
            }}
          />
        )}
      </fieldset>

      <div className={styles.payRow}>
        <button
          type="submit"
          className={styles.pay}
          aria-disabled={!valid || submitting || !widgetReady || blocked}
        >
          {submitting ? 'ЗАЧЕКАЙТЕ…' : !widgetReady ? 'ГОТУЄМО ОПЛАТУ…' : (
            <span ref={priceRef} className={styles.payAmount}>
              {shown.total} {product.items ? 'грн' : '₴'}
              {product.showVariantPicker && ` (×${shown.count})`}
            </span>
          )}
        </button>
      </div>

      {/* key: кожна нова відповідь — новий alert, його озвучать і до нього
          докрутить ще раз. */}
      {notice && !soldOutOnTop && (
        <p key={notice.id} ref={revealNotice} className={styles.payError} role="alert">
          {notice.text}
        </p>
      )}
      {leftOut.length > 0 && (
        <p className={styles.payError} role="alert">
          {leftOut
            .map((key) => `${variantTitle(product, key)} зараз немає в наявності, у суму не входить`)
            .join('\n')}
        </p>
      )}

      {/* Пояснення про заблокований віджет має пріоритет над помилкою сабміту:
          воно каже, ЧОМУ кнопка неактивна, ще до того як у неї тицьнули. */}
      {payNotice && (
        <p className={styles.payError} role="alert">
          {payNotice}
        </p>
      )}

      <p className={`${styles.deliveryNote} mono`}>
        Доставка - за рахунок отримувача, за тарифами перевізника
      </p>
    </form>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
  type?: string;
  inputMode?: 'tel' | 'email' | 'text';
  autoComplete?: string;
  autoCapitalize?: 'none' | 'words' | 'sentences';
  spellCheck?: boolean;
  error?: string;
  hint?: string;
}) {
  return (
    <label className={styles.field}>
      <span className={`${styles.fieldLabel} mono`}>{props.label}</span>
      <input
        className={styles.input}
        data-invalid={props.error ? 'true' : undefined}
        type={props.type ?? 'text'}
        inputMode={props.inputMode}
        autoComplete={props.autoComplete}
        autoCapitalize={props.autoCapitalize}
        spellCheck={props.spellCheck}
        value={props.value}
        onChange={props.onChange}
        onBlur={props.onBlur}
      />
      {props.error
        ? <span className={`${styles.fieldError} mono`}>{props.error}</span>
        : props.hint && <span className={`${styles.fieldHint} mono`}>{props.hint}</span>}
    </label>
  );
}
