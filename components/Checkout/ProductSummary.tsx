'use client';

import Image from 'next/image';
import type { DropItem, Product } from '@/lib/products';
import { variantKeys } from '@/lib/products';
import { isOnSale, type VariantPrice } from '@/lib/pricing';
import { PhotoCarousel } from './PhotoCarousel';
import styles from './CheckoutModal.module.css';

/** Рядок ціни; з акцією — ще й закреслена стара та «Знижка». */
function PriceRow({ price, currency }: { price: VariantPrice; currency: 'грн' | '₴' }) {
  const onSale = isOnSale(price);

  return (
    <div className={styles.itemPrice}>
      {onSale && (
        <s className={styles.itemRegular}>
          <span className={styles.srOnly}>Стара ціна: </span>
          {price.regular} {currency}
        </s>
      )}
      <span>
        {onSale && <span className={styles.srOnly}>Ціна зі знижкою: </span>}
        {price.current} {currency}
      </span>
      {onSale && <span className={styles.saleNote}>Знижка</span>}
    </div>
  );
}

/** Та сама шапка для однієї речі дропу: карусель фото, назва, матеріал і ціна. */
export function ItemSummary({ item, price }: { item: DropItem; price: VariantPrice }) {
  return (
    <div className={`${styles.order} ${styles.itemOrder}`}>
      <PhotoCarousel item={item} />
      <div className={styles.orderInfo}>
        <div className={styles.orderName}>{item.title}</div>
        <div className={`${styles.orderMeta} mono`}>
          {item.material[0].toUpperCase() + item.material.slice(1)} · {item.warmthNote}
        </div>
        <PriceRow price={price} currency="грн" />
      </div>
    </div>
  );
}

/**
 * Шапка замовлення: фото, назва, обрані варіанти. Для товарів з описом і
 * специфікаціями (педаль) — ще й вони: сторінка товару мовчазна, тому це
 * єдине місце, де покупець бачить характеристики.
 */
export function ProductSummary({
  product,
  sizes,
  price,
}: {
  product: Product;
  sizes: Record<string, number>;
  price: VariantPrice;
}) {
  const onSale = isOnSale(price);
  const chosen = variantKeys(product).filter((k) => (sizes[k] ?? 0) > 0);
  // metaLabel («OVERSIZE» тощо) завжди йде першим, навіть коли ще нічого
  // не обрано — так само, як робив нерозрізаний CheckoutForm.
  const metaParts = [product.metaLabel, ...chosen.map((k) => `${k} ×${sizes[k]}`)].filter(
    Boolean,
  );

  return (
    <>
      <div className={styles.order}>
        {/* aspectRatio — з реєстру: рамка підганяється під пропорції фото,
            щоб cover не зрізав композицію. Не задано — лишається квадрат із CSS. */}
        <div className={styles.thumbBtn} style={{ aspectRatio: product.thumbAspect }}>
          {product.thumb ? (
            <Image
              src={product.thumb}
              alt=""
              fill
              // Рамка тягнеться на всю ширину колонки (до 450px), а не на 220px:
              // зі старим sizes браузер тягнув 256px-варіант і мазав його на
              // ~350px слот.
              sizes="(min-width: 768px) 450px, 100vw"
              className={styles.thumb}
            />
          ) : (
            <span className={`${styles.thumbPlaceholder} mono`}>【ФОТО】</span>
          )}
        </div>

        <div className={styles.orderInfo}>
          <div className={styles.orderName}>
            {product.nameImage ? (
              // Леттеринг замість тексту (педаль). alt несе назву — для
              // скрінрідера це і є назва товару в замовленні.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.nameImage.src}
                alt={product.name}
                width={product.nameImage.width}
                height={product.nameImage.height}
                decoding="async"
                className={styles.orderNameImg}
              />
            ) : (
              <span>{product.name.toUpperCase()}</span>
            )}
          </div>
          {/* Без вибору розміру ціна стоїть у цьому рядку; з акцією замість
              нього — рядок ціни нижче. */}
          {(product.showVariantPicker || !onSale) && (
            <div className={`${styles.orderMeta} mono`}>
              {product.showVariantPicker ? metaParts.join(' · ') : `${price.current} ₴`}
            </div>
          )}
          {onSale && <PriceRow price={price} currency="₴" />}
        </div>
      </div>

      {/* {product.description && (
        <div className={styles.productCopy}>
          {product.description.map((p) => (
            <p key={p.slice(0, 32)}>{p}</p>
          ))}
        </div>
      )} */}

      {product.specs && (
        <dl className={`${styles.specs} mono`}>
          {product.specs.map((s) => (
            <div key={s.label} className={styles.specRow}>
              <dt>{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {/* Решта ракурсів. Перше фото галереї — те саме, що мініатюра вище,
          тому воно пропускається: показувати його двічі немає сенсу. */}
      {product.gallery && product.gallery.length > 1 && (
        <div className={styles.gallery}>
          {product.gallery.slice(1).map((src) => (
            <Image
              key={src}
              src={src}
              alt={product.name}
              width={800}
              height={1000}
              sizes="(min-width: 768px) 520px, 90vw"
              className={styles.galleryImage}
            />
          ))}
        </div>
      )}
    </>
  );
}
