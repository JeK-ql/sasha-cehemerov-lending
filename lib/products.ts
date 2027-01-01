/**
 * Реєстр товарів. Єдине джерело правди про назви й варіанти.
 *
 * Ціни тут початкові: чинну звичайну й акційну задає колекція `prices`
 * (lib/prices.ts), а ці діють, поки документа там немає. `id` товару збігається
 * з `_id` його документа в колекції `inventory`.
 */

export const PRODUCT_IDS = ['DROP01', 'PEDAL01', 'DROP02'] as const;
export type ProductId = (typeof PRODUCT_IDS)[number];

export interface ProductVariant {
  key: string;
  label: string;
  /** Звичайна ціна варіанта; не задана — діє Product.price. */
  price?: number;
  /** Акційна ціна; діє лише з увімкненою акцією (lib/pricing.ts). */
  salePrice?: number;
  /** Заміри виробу в см; undefined — заміри ще не отримані від команди. */
  widthCm?: number;
  lengthCm?: number;
}

export interface ProductSpec {
  label: string;
  value: string;
}

/**
 * Кольорова тема чекаут-модалки і ThankYou-екрана. 'ink' — чорнильна тема
 * сторінки «too much яром»; 'acid' — кислотно-лаймова айдентика сторінки педалі; 'smoke' —
 * синя тема дропу термохром. Живе в реєстрі, бо айдентика — властивість
 * товару, а не сторінки, що відкрила модалку.
 */
export type CheckoutTheme = 'ink' | 'acid' | 'smoke';

/** Головне медіа сторінки товару. */
export type ProductMedia =
  | { kind: 'video'; src: string; poster: string }
  | { kind: 'image'; src: string }
  /** Файлів ще немає — рендериться напис, який видно в код-ревʼю і в проді. */
  | { kind: 'placeholder'; caption: string };

/** Кадр каруселі товару. */
export type Slide =
  | { kind: 'image'; src: string; alt: string }
  | { kind: 'video'; src: string; poster: string; alt: string };

/**
 * Одна річ усередині одиниці продажу. Футболка й лонгслів мають спільний
 * кошик і склад, але кожна — свій блок на сторінці й свою назву в замовленні.
 */
export interface DropItem {
  key: 'tee' | 'long';
  /** id блоку на сторінці. */
  anchor: 'futbolka' | 'longsliv';
  /** Назва без виду речі: «Димна Суміш 2017». */
  name: string;
  /** Вид речі з назвою — те, що бачать покупець і менеджер. */
  title: string;
  /** Підпис переходу з кошика до цієї речі. */
  addLabel: string;
  material: string;
  /** Продовжує рядок матеріалу: що річ робить від тепла. */
  warmthNote: string;
  sku: string;
  variantKeys: string[];
  slides: Slide[];
  thumb: string;
  ogImage: string;
  schemaDescription: string;
}

export interface Product {
  id: ProductId;
  /** false — знято з продажу; лишається в реєстрі заради старих замовлень. */
  forSale: boolean;
  /** Речі одиниці продажу з кількох товарів; не задано — товар один. */
  items?: DropItem[];
  /** Роут сторінки товару. Використовується і для returnUrl після оплати. */
  path: string;
  /** Назва для UI. */
  name: string;
  /** Бренд для schema.org. Педаль зібрала інша компанія, ніж футболку. */
  brandName: string;
  /** Назва позиції у платежі й фіскальному чеку WayForPay. */
  paymentName: string;
  price: number;
  currency: 'UAH';
  sku: string;
  variants: ProductVariant[];
  /** Сумарний ліміт штук в одному замовленні. */
  maxPerOrder: number;
  /** false — варіант один, вибирати нічого, блок у формі не рендериться. */
  showVariantPicker: boolean;
  media: ProductMedia;
  checkoutTheme: CheckoutTheme;
  /**
   * Леттеринг замість текстової назви в підсумку замовлення (айдентика
   * сторінки педалі). Не заданий — рендериться текст `name`.
   */
  nameImage?: { src: string; width: number; height: number };
  /** Фото в модалці замовлення; null — файлу ще немає. */
  thumb: string | null;
  /**
   * CSS aspect-ratio рамки під `thumb`. Не заданий — рамка квадратна
   * (значення з .thumbBtn). Задавай, коли фото не квадратне і кроп по
   * центру зрізав би композицію.
   */
  thumbAspect?: string;
  /** Додаткові фото товару для модалки замовлення. */
  gallery?: string[];
  /** Картинка для JSON-LD і OpenGraph; null — файлу ще немає. */
  ogImage: string | null;
  /** Опис для schema.org. */
  schemaDescription: string;
  /** Абзаци опису в модалці. Порожньо — блок не рендериться. */
  description?: string[];
  /** Таблиця «ключ — значення» в модалці. */
  specs?: ProductSpec[];
  /**
   * Категорійний лейбл у рядку підсумку замовлення (напр. «OVERSIZE»).
   * Показується перед обраними варіантами; не заданий — рядок починається
   * одразу з варіантів (або, для одноваріантного товару, з ціни).
   */
  metaLabel?: string;
}

const TEE_PRICE = { price: 2600, salePrice: 2500 };
const LONG_PRICE = { price: 3200, salePrice: 3000 };

export const PRODUCTS: Record<ProductId, Product> = {
  DROP01: {
    id: 'DROP01',
    forSale: true,
    path: '/too-much-yarom',
    name: 'too much яром too much долиною',
    brandName: 'Sasha Chemerov × Димна Суміш',
    paymentName: 'Футболка - too much яром too much долиною',
    price: 2600,
    currency: 'UAH',
    sku: 'DROP01-OVERSIZE',
    // Власні назви розмірів замість S/M/L — свідоме рішення команди
    // (розміри не збігаються зі стандартними). Порядок — від меншого до
    // більшого: ЛОНГ — подовжений середній, МАШИНА — найбільший, наш XXL.
    variants: [
      { key: 'МАЛЕНЬКИЙ', label: 'МАЛЕНЬКИЙ' },
      { key: 'СЕРЕДНІЙ', label: 'СЕРЕДНІЙ' },
      { key: 'СЕРЕДНІЙ ЛОНГ', label: 'СЕРЕДНІЙ ЛОНГ' },
      { key: 'ВЕЛИКИЙ', label: 'ВЕЛИКИЙ' },
      { key: 'МАШИНА', label: 'МАШИНА' },
    ],
    maxPerOrder: 10,
    showVariantPicker: true,
    metaLabel: 'OVERSIZE',
    media: { kind: 'video', src: '/tshirt.mp4', poster: '/video.jpg' },
    checkoutTheme: 'ink',
    thumb: '/too-much-яром-too-much-долиною.webp',
    ogImage: '/too-much-yarom-dolynoyu.jpg',
    schemaDescription:
      'Чорна оверсайз-футболка "too much яром too much долиною": терновий вінок спереду, готичний напис у колючій рамці на спині. Лімітований дроп Sasha Chemerov × Димна Суміш.',
  },
  PEDAL01: {
    id: 'PEDAL01',
    forSale: true,
    path: '/pedal',
    name: 'Димна Суміш',
    brandName: 'Kosko FX × Саша Чемеров',
    paymentName: 'Педаль Kosko FX × Саша Чемеров - Димна Суміш',
    price: 13000,
    currency: 'UAH',
    sku: 'PEDAL01-DYMNA-SUMISH',
    variants: [{ key: 'STANDARD', label: 'STANDARD' }],
    maxPerOrder: 1,
    showVariantPicker: false,
    media: { kind: 'image', src: '/pedal-front.webp' },
    checkoutTheme: 'acid',
    // Той самий файл, що в хедері сторінки — назва в чекауті лишається
    // намальованою, як усе на /pedal.
    nameImage: { src: '/zine-title.png', width: 1440, height: 338 },
    // Одне фото в модалці — і свідомо НЕ те, що вже стоїть хіро сторінки:
    // покупець щойно прогорнув фронтальний кадр, повторювати його немає сенсу.
    // Комплектний кадр показує, що саме приїде в коробці. Галереї немає: три
    // ракурси однієї педалі відсували форму замовлення за екран.
    thumb: '/pedal-kit.webp',
    thumbAspect: '4 / 5',
    ogImage: '/pedal-front.jpg',
    schemaDescription:
      'Фузз-дисторшн "Димна Суміш" — лімітована колаборація Kosko FX × Саша Чемеров на основі схеми EarthQuaker Devices Hizumitas. Ручна робота, тираж 10 штук.',
    // Модалка замовлення — крок оплати, а не сторінка каталогу: опис тут
    // зайвий (покупець щойно прочитав його на самій сторінці), лишаємо
    // тільки характеристики.
    specs: [
      { label: 'Тип ефекту', value: 'Distortion / Sustainer' },
      { label: 'Схема', value: 'На основі EarthQuaker Devices Hizumitas Fuzz' },
      { label: 'Живлення', value: '9V DC, center negative' },
      { label: 'Тип байпасу', value: 'True Bypass' },
      { label: 'Органи керування', value: 'Volume, Tone, Sustain' },
      { label: 'Розміри', value: '112 × 60.5 × 31 мм' },
      { label: 'Корпус', value: 'Алюміній (формат 1590B)' },
      { label: 'Тираж', value: '10 штук' },
      { label: 'Особливості', value: 'Ручна робота (Handmade), Limited Edition' },
    ],
  },
  DROP02: {
    id: 'DROP02',
    forSale: true,
    path: '/',
    name: 'Футболка й лонгслів «Димна Суміш»',
    brandName: 'Sasha Chemerov × Димна Суміш',
    paymentName: 'Мерч Димна Суміш',
    // Кожен варіант має власну ціну; це поле лише вимагає тип Product.
    price: 2600,
    currency: 'UAH',
    sku: 'DROP02-THERMO',
    variants: [
      { key: 'TEE_M', label: 'M', ...TEE_PRICE },
      { key: 'TEE_L', label: 'L', ...TEE_PRICE },
      { key: 'TEE_XL', label: 'XL', ...TEE_PRICE },
      { key: 'LONG_M', label: 'M', ...LONG_PRICE },
      { key: 'LONG_L', label: 'L', ...LONG_PRICE },
      { key: 'LONG_XL', label: 'XL', ...LONG_PRICE },
    ],
    maxPerOrder: 10,
    showVariantPicker: true,
    media: { kind: 'image', src: '/thermo-tee-1.webp' },
    checkoutTheme: 'smoke',
    thumb: '/thermo-tee-1.webp',
    ogImage: '/og-thermo.jpg',
    schemaDescription:
      'Футболка «Димна Суміш 2017» і лонгслів «ОБожеМій» з коттону термохром: сірі, від тепла світлішають.',
    items: [
      {
        key: 'tee',
        anchor: 'futbolka',
        name: 'Димна Суміш 2017',
        title: 'Футболка «Димна Суміш 2017»',
        addLabel: 'Додати футболку',
        material: 'коттон термохром',
        warmthNote: 'сіра, від тепла світлішає',
        sku: 'DROP02-TEE',
        variantKeys: ['TEE_M', 'TEE_L', 'TEE_XL'],
        slides: [
          {
            kind: 'image',
            src: '/thermo-tee-1.webp',
            alt: 'Сіра футболка спереду: чорний напис «Димна Суміш», під ним кобра в кубку, дві зірки й ланцюг',
          },
          {
            kind: 'video',
            src: '/thermo-tee.mp4',
            poster: '/thermo-tee-poster.webp',
            alt: 'Відео: футболка обертається на тлі синього неба, сіра тканина плямами світлішає від тепла',
          },
          {
            kind: 'image',
            src: '/thermo-tee-2.webp',
            alt: 'Сіра футболка з білим слідом долоні внизу: тканина посвітлішала від тепла руки',
          },
          {
            kind: 'image',
            src: '/thermo-tee-3.webp',
            alt: 'Принт футболки зблизька: напис «Димна Суміш», кобра в кубку з полум’ям, зірки й ланцюг',
          },
          {
            kind: 'image',
            src: '/thermo-tee-4.webp',
            alt: 'Білий слід долоні на сірій тканині зблизька, поруч кубок і ланцюг із принта',
          },
          {
            kind: 'image',
            src: '/thermo-tee-5.webp',
            alt: 'Комір футболки зблизька: біла вставка з двома намальованими очима, нижче напис «Димна Суміш»',
          },
          {
            kind: 'image',
            src: '/thermo-tee-6.webp',
            alt: 'Футболка, що посвітліла від тепла: тканина майже біла, чорний принт спереду',
          },
        ],
        thumb: '/thermo-tee-1.webp',
        ogImage: '/thermo-tee-1.webp',
        schemaDescription:
          'Футболка «Димна Суміш 2017» з коттону термохром: сіра, від тепла світлішає. Мерч Sasha Chemerov × Димна Суміш.',
      },
      {
        key: 'long',
        anchor: 'longsliv',
        name: 'ОБожеМій',
        title: 'Лонгслів «ОБожеМій»',
        addLabel: 'Додати лонгслів',
        material: 'коттон термохром',
        warmthNote: 'сірий, від тепла світлішає',
        sku: 'DROP02-LONG',
        variantKeys: ['LONG_M', 'LONG_L', 'LONG_XL'],
        slides: [
          {
            kind: 'image',
            src: '/thermo-long-1.webp',
            alt: 'Сірий лонгслів спереду: чорний напис «Димна Суміш» на грудях і ряди очей уздовж рукавів',
          },
          {
            kind: 'video',
            src: '/thermo-long.mp4',
            poster: '/thermo-long-poster.webp',
            alt: 'Відео: лонгслів обертається на тлі синього неба, видно перед, спину й рукави, тканина світлішає від тепла',
          },
          {
            kind: 'image',
            src: '/thermo-long-2.webp',
            alt: 'Лонгслів спереду: верх посвітлів від тепла, низ іще сірий, межа між ними розмита, як дим',
          },
          {
            kind: 'image',
            src: '/thermo-long-3.webp',
            alt: 'Спина сірого лонгсліва: обличчя з півмісяцем на чолі, обабіч кобри у вазах із черепами, нижче напис «гранж помер»',
          },
          {
            kind: 'image',
            src: '/thermo-long-4.webp',
            alt: 'Принт на спині зблизька: тканина навколо посвітліла від тепла, нижче лишилися сірі плями',
          },
          {
            kind: 'image',
            src: '/thermo-long-5.webp',
            alt: 'Рукав сірого лонгсліва зблизька: вертикальний ряд намальованих очей, поруч частина напису «Димна Суміш»',
          },
          {
            kind: 'image',
            src: '/thermo-long-6.webp',
            alt: 'Лонгслів спереду, посвітлілий від тепла: тканина майже біла, той самий напис і очі на рукавах',
          },
          {
            kind: 'image',
            src: '/thermo-long-7.webp',
            alt: 'Спина лонгсліва, посвітлілого від тепла: принт з обличчям і кобрами на майже білій тканині',
          },
        ],
        thumb: '/thermo-long-1.webp',
        ogImage: '/thermo-long-1.webp',
        schemaDescription:
          'Лонгслів «ОБожеМій» з коттону термохром: сірий, від тепла світлішає. Мерч Sasha Chemerov × Димна Суміш.',
      },
    ],
  },
};

/** Товар за замовчуванням — для замовлень, створених до появи реєстру. */
export const DEFAULT_PRODUCT_ID: ProductId = 'DROP01';

export function isProductId(id: string): id is ProductId {
  return (PRODUCT_IDS as readonly string[]).includes(id);
}

/** null замість кидка: id приходить із запиту й може бути будь-чим. */
export function getProduct(id: string): Product | null {
  return isProductId(id) ? PRODUCTS[id] : null;
}

export function variantKeys(p: Product): string[] {
  return p.variants.map((v) => v.key);
}

/** Річ, якій належить варіант; null — товар без поділу на речі. */
export function itemOfVariant(p: Product, key: string): DropItem | null {
  return p.items?.find((item) => item.variantKeys.includes(key)) ?? null;
}

function variantLabel(p: Product, key: string): string {
  return p.variants.find((v) => v.key === key)?.label ?? key;
}

/**
 * Те, чому ціну задають разом: річ дропу або весь товар. `id` — це `_id`
 * документа в колекції `prices`, ціни тут — початкові.
 */
export interface PriceUnit {
  id: string;
  title: string;
  /** Фото для адмінки; null — файлу ще немає. */
  thumb: string | null;
  variantKeys: string[];
  regular: number;
  salePrice: number | null;
}

export function priceUnits(p: Product): PriceUnit[] {
  const groups = p.items?.map((item) => ({
    id: item.sku,
    title: item.title,
    thumb: item.thumb,
    variantKeys: item.variantKeys,
  })) ?? [{ id: p.sku, title: p.paymentName, thumb: p.thumb, variantKeys: variantKeys(p) }];

  return groups.map((group) => {
    // Усі варіанти однієї одиниці коштують однаково.
    const variant = p.variants.find((v) => v.key === group.variantKeys[0])!;
    return {
      ...group,
      regular: variant.price ?? p.price,
      salePrice: variant.salePrice ?? null,
    };
  });
}

/**
 * Назва варіанта для людини. У спільному кошику саме «M» не каже, чи це
 * футболка, чи лонгслів, тому спереду стоїть назва речі.
 */
export function variantTitle(p: Product, key: string): string {
  const item = itemOfVariant(p, key);
  return item ? `${item.title} ${variantLabel(p, key)}` : variantLabel(p, key);
}

/**
 * Назва позиції в платежі. Для одноваріантного товару суфікс варіанта —
 * шум у чеку, тому додається лише коли варіантів більше одного.
 */
export function positionName(p: Product, variantKey: string): string {
  if (p.variants.length <= 1) return p.paymentName;
  const name = itemOfVariant(p, variantKey)?.title ?? p.paymentName;
  return `${name} (${variantLabel(p, variantKey)})`;
}
