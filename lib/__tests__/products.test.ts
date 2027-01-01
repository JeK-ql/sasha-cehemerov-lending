import { existsSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  PRODUCTS,
  PRODUCT_IDS,
  getProduct,
  isProductId,
  itemOfVariant,
  positionName,
  priceUnits,
  variantKeys,
  variantTitle,
  DEFAULT_PRODUCT_ID,
} from '../products';
import stockVariants from '../../scripts/stock-variants.json';

describe('реєстр товарів', () => {
  it('містить три одиниці продажу, шляхи унікальні серед тих, що в продажу', () => {
    expect(PRODUCT_IDS).toEqual(['DROP01', 'PEDAL01', 'DROP02']);
    const paths = PRODUCT_IDS.map((id) => PRODUCTS[id]).filter((p) => p.forSale).map((p) => p.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('стара футболка, педаль і новий дроп продаються', () => {
    expect(PRODUCTS.DROP01.forSale).toBe(true);
    expect(PRODUCTS.PEDAL01.forSale).toBe(true);
    expect(PRODUCTS.DROP02.forSale).toBe(true);
  });

  it('кожен товар має щонайменше один варіант і додатний ліміт', () => {
    for (const id of PRODUCT_IDS) {
      const p = PRODUCTS[id];
      expect(p.id).toBe(id);
      expect(p.variants.length).toBeGreaterThanOrEqual(1);
      expect(p.maxPerOrder).toBeGreaterThanOrEqual(1);
      expect(p.price).toBeGreaterThan(0);
      expect(new Set(variantKeys(p)).size).toBe(p.variants.length);
    }
  });

  it('футболка: пʼять розмірів від маленького до машини, до 10 шт., пікер варіантів увімкнено', () => {
    const p = PRODUCTS.DROP01;
    expect(variantKeys(p)).toEqual(['МАЛЕНЬКИЙ', 'СЕРЕДНІЙ', 'СЕРЕДНІЙ ЛОНГ', 'ВЕЛИКИЙ', 'МАШИНА']);
    expect(p.maxPerOrder).toBe(10);
    expect(p.showVariantPicker).toBe(true);
    expect(p.path).toBe('/too-much-yarom');
  });

  it('педаль: один варіант, рівно 1 шт. на замовлення, пікер вимкнено', () => {
    const p = PRODUCTS.PEDAL01;
    expect(variantKeys(p)).toEqual(['STANDARD']);
    expect(p.maxPerOrder).toBe(1);
    expect(p.showVariantPicker).toBe(false);
    expect(p.path).toBe('/pedal');
    expect(p.price).toBe(13000);
    // Модалка — крок оплати: без опису, лише компактна таблиця характеристик.
    // expect(p.description).toBeUndefined();
    expect(p.specs?.map((s) => s.label)).toEqual([
      'Тип ефекту',
      'Схема',
      'Живлення',
      'Тип байпасу',
      'Органи керування',
      'Розміри',
      'Корпус',
      'Тираж',
      'Особливості',
    ]);
  });

  it('getProduct повертає null на невідомому id, не кидає', () => {
    expect(getProduct('DROP01')).toBe(PRODUCTS.DROP01);
    expect(getProduct('НЕМАЄ')).toBeNull();
    expect(getProduct('')).toBeNull();
    expect(isProductId('PEDAL01')).toBe(true);
    expect(isProductId('__proto__')).toBe(false);
  });

  it('positionName: багатоваріантний товар отримує суфікс варіанта, одноваріантний — ні', () => {
    expect(positionName(PRODUCTS.DROP01, 'СЕРЕДНІЙ')).toBe(
      'Футболка - too much яром too much долиною (СЕРЕДНІЙ)',
    );
    expect(positionName(PRODUCTS.PEDAL01, 'STANDARD')).toBe(
      'Педаль Kosko FX × Саша Чемеров - Димна Суміш',
    );
  });

  it('DEFAULT_PRODUCT_ID — футболка (сумісність зі старими замовленнями)', () => {
    expect(DEFAULT_PRODUCT_ID).toBe('DROP01');
  });

  it('metaLabel: у футболки задано "OVERSIZE", у педалі — не задано', () => {
    expect(PRODUCTS.DROP01.metaLabel).toBe('OVERSIZE');
    expect(PRODUCTS.PEDAL01.metaLabel).toBeUndefined();
  });

  it('тема чекауту: футболка — чорнильна, педаль — кислотна (айдентика сторінки)', () => {
    expect(PRODUCTS.DROP01.checkoutTheme).toBe('ink');
    expect(PRODUCTS.PEDAL01.checkoutTheme).toBe('acid');
  });

  it('назва педалі в підсумку замовлення — леттеринг з зін-макета, у футболки — текст', () => {
    expect(PRODUCTS.PEDAL01.nameImage).toEqual({
      src: '/zine-title.png',
      width: 1440,
      height: 338,
    });
    expect(PRODUCTS.DROP01.nameImage).toBeUndefined();
  });
});

describe('DROP02: футболка й лонгслів в одному кошику', () => {
  const p = PRODUCTS.DROP02;
  const [tee, long] = p.items ?? [];

  it('шість варіантів у сталому порядку з мітками розмірів, ліміт 10 на кошик', () => {
    expect(variantKeys(p)).toEqual(['TEE_M', 'TEE_L', 'TEE_XL', 'LONG_M', 'LONG_L', 'LONG_XL']);
    expect(p.variants.map((v) => v.label)).toEqual(['M', 'L', 'XL', 'M', 'L', 'XL']);
    expect(p.maxPerOrder).toBe(10);
    expect(p.showVariantPicker).toBe(true);
    expect(p.path).toBe('/');
    expect(p.currency).toBe('UAH');
    expect(p.checkoutTheme).toBe('smoke');
  });

  it('два товари: футболка, під нею лонгслів', () => {
    expect(p.items).toHaveLength(2);
    expect(tee).toMatchObject({
      key: 'tee',
      anchor: 'futbolka',
      name: 'Димна Суміш 2017',
      title: 'Футболка «Димна Суміш 2017»',
      addLabel: 'Додати футболку',
      material: 'коттон термохром',
      warmthNote: 'сіра, від тепла світлішає',
      variantKeys: ['TEE_M', 'TEE_L', 'TEE_XL'],
      thumb: '/thermo-tee-1.webp',
      ogImage: '/thermo-tee-1.webp',
    });
    expect(long).toMatchObject({
      key: 'long',
      anchor: 'longsliv',
      name: 'ОБожеМій',
      title: 'Лонгслів «ОБожеМій»',
      addLabel: 'Додати лонгслів',
      material: 'коттон термохром',
      warmthNote: 'сірий, від тепла світлішає',
      variantKeys: ['LONG_M', 'LONG_L', 'LONG_XL'],
      thumb: '/thermo-long-1.webp',
      ogImage: '/thermo-long-1.webp',
    });
    expect(p.ogImage).toBe('/og-thermo.jpg');
  });

  it('порядок кадрів: перше фото, відео, решта фото', () => {
    expect(tee.slides.map((s) => s.src)).toEqual([
      '/thermo-tee-1.webp',
      '/thermo-tee.mp4',
      '/thermo-tee-2.webp',
      '/thermo-tee-3.webp',
      '/thermo-tee-4.webp',
      '/thermo-tee-5.webp',
      '/thermo-tee-6.webp',
    ]);
    expect(long.slides.map((s) => s.src)).toEqual([
      '/thermo-long-1.webp',
      '/thermo-long.mp4',
      '/thermo-long-2.webp',
      '/thermo-long-3.webp',
      '/thermo-long-4.webp',
      '/thermo-long-5.webp',
      '/thermo-long-6.webp',
      '/thermo-long-7.webp',
    ]);
    expect(tee.slides[1]).toMatchObject({ kind: 'video', poster: '/thermo-tee-poster.webp' });
    expect(long.slides[1]).toMatchObject({ kind: 'video', poster: '/thermo-long-poster.webp' });
  });

  it('кожен кадр має власний опис', () => {
    const alts = [...tee.slides, ...long.slides].map((s) => s.alt);
    expect(alts.every((a) => a.trim().length > 0)).toBe(true);
    expect(new Set(alts).size).toBe(alts.length);
  });

  // Реєстр посилається на файли рядками: без цієї перевірки пропущене фото
  // видно лише покупцеві.
  it('кожен файл кадрів, постерів, мініатюр і картинок для соцмереж лежить у public/', () => {
    const files = [p.thumb, p.ogImage].concat(
      [tee, long].flatMap((item) => [
        item.thumb,
        item.ogImage,
        ...item.slides.flatMap((s) => (s.kind === 'video' ? [s.src, s.poster] : [s.src])),
      ]),
    );
    const missing = [...new Set(files)].filter(
      (file) => !file || !existsSync(path.join(__dirname, '../../public', file)),
    );
    expect(missing).toEqual([]);
  });

  it('itemOfVariant знаходить товар за ключем варіанта', () => {
    expect(itemOfVariant(p, 'TEE_XL')?.key).toBe('tee');
    expect(itemOfVariant(p, 'LONG_M')?.key).toBe('long');
    expect(itemOfVariant(p, 'НЕМАЄ')).toBeNull();
    expect(itemOfVariant(PRODUCTS.PEDAL01, 'STANDARD')).toBeNull();
  });

  it('назви позицій несуть назву речі, а не технічний ключ', () => {
    expect(variantTitle(p, 'TEE_L')).toBe('Футболка «Димна Суміш 2017» L');
    expect(variantTitle(p, 'LONG_XL')).toBe('Лонгслів «ОБожеМій» XL');
    expect(positionName(p, 'TEE_L')).toBe('Футболка «Димна Суміш 2017» (L)');
    expect(positionName(p, 'LONG_M')).toBe('Лонгслів «ОБожеМій» (M)');
  });

  it('variantTitle для товару без items — мітка варіанта', () => {
    expect(variantTitle(PRODUCTS.DROP01, 'СЕРЕДНІЙ')).toBe('СЕРЕДНІЙ');
  });
});

describe('priceUnits: чому задають ціну разом', () => {
  it('у дропу — кожна річ зі своєю початковою ціною', () => {
    expect(priceUnits(PRODUCTS.DROP02)).toEqual([
      {
        id: 'DROP02-TEE',
        title: 'Футболка «Димна Суміш 2017»',
        thumb: '/thermo-tee-1.webp',
        variantKeys: ['TEE_M', 'TEE_L', 'TEE_XL'],
        regular: 2600,
        salePrice: 2500,
      },
      {
        id: 'DROP02-LONG',
        title: 'Лонгслів «ОБожеМій»',
        thumb: '/thermo-long-1.webp',
        variantKeys: ['LONG_M', 'LONG_L', 'LONG_XL'],
        regular: 3200,
        salePrice: 3000,
      },
    ]);
  });

  it('товар без поділу на речі — одна одиниця без акційної ціни', () => {
    expect(priceUnits(PRODUCTS.DROP01)).toEqual([
      {
        id: 'DROP01-OVERSIZE',
        title: 'Футболка - too much яром too much долиною',
        thumb: '/too-much-яром-too-much-долиною.webp',
        variantKeys: ['МАЛЕНЬКИЙ', 'СЕРЕДНІЙ', 'СЕРЕДНІЙ ЛОНГ', 'ВЕЛИКИЙ', 'МАШИНА'],
        regular: 2600,
        salePrice: null,
      },
    ]);
    expect(priceUnits(PRODUCTS.PEDAL01)).toEqual([
      {
        id: 'PEDAL01-DYMNA-SUMISH',
        title: 'Педаль Kosko FX × Саша Чемеров - Димна Суміш',
        thumb: '/pedal-kit.webp',
        variantKeys: ['STANDARD'],
        regular: 13000,
        salePrice: null,
      },
    ]);
  });
});

describe('stock-variants.json (порядок чисел для seed:stock)', () => {
  it('має ті самі товари, ключі, порядок і назви, що й реєстр', () => {
    const expected = PRODUCT_IDS.map((id) => [
      id,
      variantKeys(PRODUCTS[id]).map((key) => [key, variantTitle(PRODUCTS[id], key)]),
    ]);
    const actual = Object.entries(stockVariants).map(([id, names]) => [id, Object.entries(names)]);
    expect(actual).toEqual(expected);
  });
});

describe('медіа педалі', () => {
  it('героєм сторінки є фронтальне фото, а не плейсхолдер', () => {
    expect(PRODUCTS.PEDAL01.media).toEqual({
      kind: 'image',
      src: '/pedal-front.webp',
    });
  });

  it('мініатюра в модалці та OG-картинка задані', () => {
    expect(PRODUCTS.PEDAL01.thumb).toBe('/pedal-kit.webp');
    // JSON-LD і OpenGraph: jpg, бо частина скраперів не читає webp.
    expect(PRODUCTS.PEDAL01.ogImage).toBe('/pedal-front.jpg');
  });

  it('мініатюра модалки не повторює хіро сторінки', () => {
    const p = PRODUCTS.PEDAL01;
    expect(p.media.kind).toBe('image');
    expect(p.thumb).not.toBe(p.media.kind === 'image' ? p.media.src : null);
  });

  it('непрямокутне фото має власні пропорції рамки, інакше cover зріже кадр', () => {
    expect(PRODUCTS.PEDAL01.thumbAspect).toBe('4 / 5');
  });

  it('галереї в педалі немає — у модалці рівно одне фото', () => {
    expect(PRODUCTS.PEDAL01.gallery).toBeUndefined();
  });

  it('футболка галереї не має — у неї своє відео', () => {
    expect(PRODUCTS.DROP01.gallery).toBeUndefined();
  });
});

describe('бренд товару', () => {
  it('у кожного товару свій бренд: футболку випускає артист, педаль зібрала Kosko FX', () => {
    expect(PRODUCTS.DROP01.brandName).toBe('Sasha Chemerov × Димна Суміш');
    expect(PRODUCTS.PEDAL01.brandName).toBe('Kosko FX × Саша Чемеров');
  });
});
