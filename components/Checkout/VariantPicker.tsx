'use client';

import type { DropItem, Product } from '@/lib/products';
import { totalQuantity } from '@/lib/checkoutSchema';
import styles from './CheckoutModal.module.css';

/**
 * Вибір розмірів і кількості: однієї речі дропу (кошик і ліміт спільні) або
 * всього товару, якщо на речі він не поділений.
 */
export function VariantPicker({
  product,
  item,
  sizes,
  available,
  missing,
  error,
  onChange,
}: {
  product: Product;
  item?: DropItem;
  /** Увесь кошик, не лише ця річ: за ним рахується ліміт. */
  sizes: Record<string, number>;
  /** null — наявність ще не завантажена, усе вважається доступним. */
  available: Record<string, boolean> | null;
  /** Варіанти, яких не вистачило на складі під час оплати. */
  missing: string[];
  error?: string;
  onChange: (key: string, delta: 1 | -1) => void;
}) {
  const canAdd = totalQuantity(sizes) < product.maxPerOrder;
  const variants = item
    ? product.variants.filter((v) => item.variantKeys.includes(v.key))
    : product.variants;
  const title = item?.title ?? product.name;
  const chosen = variants.filter((v) => (sizes[v.key] ?? 0) > 0);

  return (
    <fieldset className={`${styles.block} ${styles.blockVariant}`}>
      <span className={`${styles.fieldLabel} ${styles.segLabel} mono`}>РОЗМІР</span>
      <div
        className={`${styles.segRow} ${item ? '' : styles.sizeGrid}`}
        role="group"
        aria-label={`Розмір: ${title}`}
      >
        {variants.map((v) => {
          const soldOut = available?.[v.key] === false;
          const count = sizes[v.key] ?? 0;
          return (
            <button
              key={v.key}
              type="button"
              className={styles.segBtn}
              data-active={count > 0 ? 'true' : undefined}
              aria-pressed={count > 0}
              disabled={soldOut}
              onClick={() => onChange(v.key, 1)}
            >
              {v.label}
              {soldOut ? (
                <span className={styles.soldOut}>РОЗПРОДАНО</span>
              ) : (
                count > 0 ? ` ×${count}` : ''
              )}
            </button>
          );
        })}
      </div>
      {chosen.map((v) => {
        const count = sizes[v.key];
        const name = `${title} ${v.label}`;
        return (
          <div
            key={v.key}
            className={styles.chosenSize}
            data-missing={missing.includes(v.key) ? 'true' : undefined}
          >
            {available?.[v.key] === false ? (
              // Розпродане лишається в кошику, але не в сумі: мовчки прибрана
              // річ могла б бути останньою, яку тримає власний резерв покупця.
              <>
                <div className={styles.sizeQtyRow}>
                  <span className={`${styles.sizeQtyLabel} mono`}>
                    {v.label} ×{count}
                  </span>
                  <button
                    type="button"
                    className={styles.removeBtn}
                    aria-label={`Прибрати: ${name}`}
                    onClick={() => {
                      for (let i = 0; i < count; i++) onChange(v.key, -1);
                    }}
                  >
                    Прибрати
                  </button>
                </div>
                <p className={styles.unavailableNote}>
                  Зараз немає в наявності. Якщо ви щойно скасували оплату, річ звільниться
                  протягом 10 хвилин
                </p>
              </>
            ) : (
              <div className={styles.sizeQtyRow}>
                <span className={`${styles.sizeQtyLabel} mono`}>{v.label}</span>
                <button
                  type="button"
                  className={`${styles.qtyBtn} ${styles.qtyBtnSmall}`}
                  onClick={() => onChange(v.key, -1)}
                  aria-label={`Менше: ${name}`}
                >
                  −
                </button>
                <span className={`${styles.sizeQtyCount} mono`}>{count}</span>
                <button
                  type="button"
                  className={`${styles.qtyBtn} ${styles.qtyBtnSmall}`}
                  aria-disabled={!canAdd}
                  onClick={() => onChange(v.key, 1)}
                  aria-label={`Більше: ${name}`}
                >
                  +
                </button>
              </div>
            )}
          </div>
        );
      })}
      {error && <span className={`${styles.fieldError} mono`}>{error}</span>}
    </fieldset>
  );
}
