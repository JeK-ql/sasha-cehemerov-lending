import { describe, expect, it, vi } from 'vitest';
import { dropItemLd, organizationLd, productLd } from '../structuredData';
import { shopPrices } from '../prices';
import { priceList, type StoredPrices } from '../pricing';
import { SITE_URL } from '../config';
import { SOCIAL_LINKS } from '../socials';
import { PRODUCTS, type DropItem, type Product } from '../products';
import { generateMetadata as pedalMetadata } from '../../app/pedal/page';
import { generateMetadata as yaromMetadata } from '../../app/too-much-yarom/page';

vi.mock('../prices', () => ({ shopPrices: vi.fn() }));

const SALE: StoredPrices = {
  'DROP02-TEE': { regular: 2600, salePrice: 2500, saleOn: true },
  'DROP02-LONG': { regular: 3200, salePrice: 3000, saleOn: true },
};
const NO_SALE: StoredPrices = {};
const [tee, long] = PRODUCTS.DROP02.items!;
const itemLd = (item: DropItem, stored: StoredPrices) =>
  dropItemLd(PRODUCTS.DROP02, item, priceList(PRODUCTS.DROP02, stored));
const ldFor = (product: Product, stored: StoredPrices = NO_SALE) =>
  productLd(product, priceList(product, stored));

describe('structuredData', () => {
  it('усі URL зображень Product — тільки ASCII (без сирої кирилиці)', () => {
    for (const url of ldFor(PRODUCTS.DROP01).image ?? []) {
      expect(url).toMatch(/^https:\/\/[\x21-\x7E]+$/);
    }
  });

  it('shippingDetails не бреше про безкоштовну доставку', () => {
    expect(ldFor(PRODUCTS.DROP01).offers.shippingDetails).not.toHaveProperty('shippingRate');
  });

  it('Organization має sameAs з усіх соцпрофілів', () => {
    expect(organizationLd.sameAs).toEqual(SOCIAL_LINKS.map((s) => s.url));
    expect(organizationLd.sameAs.length).toBeGreaterThan(0);
  });

  it('Product.size відповідає SIZES з конфігу', () => {
    expect(ldFor(PRODUCTS.DROP01).size).toEqual(['МАЛЕНЬКИЙ', 'СЕРЕДНІЙ', 'СЕРЕДНІЙ ЛОНГ', 'ВЕЛИКИЙ', 'МАШИНА']);
  });

  it('return policy does not falsely claim free returns', () => {
    expect(ldFor(PRODUCTS.DROP01).offers.hasMerchantReturnPolicy.returnFees).toBe(
      'https://schema.org/ReturnShippingFees',
    );
  });

  describe('productLd', () => {
    it('будує розмітку під конкретний товар', () => {
      const ld = ldFor(PRODUCTS.PEDAL01);
      expect(ld.name).toBe('Димна Суміш');
      expect(ld.sku).toBe('PEDAL01-DYMNA-SUMISH');
      expect(ld.offers.price).toBe(String(PRODUCTS.PEDAL01.price));
      expect(ld.offers.url).toContain('/pedal');
      expect(ld['@id']).toContain('#product-PEDAL01');
    });

    it('одноваріантний товар не декларує розмірів', () => {
      expect(ldFor(PRODUCTS.PEDAL01).size).toBeUndefined();
      expect(ldFor(PRODUCTS.DROP01).size).toEqual([
        'МАЛЕНЬКИЙ',
        'СЕРЕДНІЙ',
        'СЕРЕДНІЙ ЛОНГ',
        'ВЕЛИКИЙ',
        'МАШИНА',
      ]);
    });

    it('товар без картинки не віддає порожній масив image', () => {
      // PEDAL01 на момент написання тесту вже отримав реальне ogImage
      // (комміт з фото педалі), тому тут — синтетичний товар без картинки,
      // щоб перевірити саме гілку `ogImage: null` у productLd.
      const productWithoutImage = { ...PRODUCTS.PEDAL01, ogImage: null };
      expect(ldFor(productWithoutImage).image).toBeUndefined();
    });

    it('педаль з акцією 12000 і без неї 13000, без строку дії ціни', () => {
      const onSale = ldFor(PRODUCTS.PEDAL01, {
        'PEDAL01-DYMNA-SUMISH': { regular: 13000, salePrice: 12000, saleOn: true },
      }).offers;
      expect(onSale.price).toBe('12000');
      expect(onSale).not.toHaveProperty('priceValidUntil');

      const regular = ldFor(PRODUCTS.PEDAL01).offers;
      expect(regular.price).toBe('13000');
      expect(regular).not.toHaveProperty('priceValidUntil');
    });

    it('«too much яром» з акцією коштує 2000', () => {
      const ld = ldFor(PRODUCTS.DROP01, {
        'DROP01-OVERSIZE': { regular: 2600, salePrice: 2000, saleOn: true },
      });
      expect(ld.offers.price).toBe('2000');
    });
  });

  describe('dropItemLd', () => {
    it('з акцією футболка 2500, лонгслів 3000, без строку дії ціни', () => {
      expect(itemLd(tee, SALE).offers.price).toBe('2500');
      expect(itemLd(tee, SALE).offers).not.toHaveProperty('priceValidUntil');
      expect(itemLd(long, SALE).offers.price).toBe('3000');
      expect(itemLd(long, SALE).offers).not.toHaveProperty('priceValidUntil');
    });

    it('без акції 2600 і 3200', () => {
      expect(itemLd(tee, NO_SALE).offers.price).toBe('2600');
      expect(itemLd(long, NO_SALE).offers.price).toBe('3200');
    });

    it('кожна річ — окремий товар зі своїм блоком, фото й розмірами', () => {
      const teeLd = itemLd(tee, NO_SALE);
      expect(teeLd.name).toBe('Футболка «Димна Суміш 2017»');
      expect(teeLd.sku).toBe('DROP02-TEE');
      expect(teeLd.offers.url).toBe(`${SITE_URL}/#futbolka`);
      expect(teeLd.image).toEqual([`${SITE_URL}/thermo-tee-1.webp`]);
      expect(teeLd.size).toEqual(['M', 'L', 'XL']);

      const longLd = itemLd(long, NO_SALE);
      expect(longLd.name).toBe('Лонгслів «ОБожеМій»');
      expect(longLd.sku).toBe('DROP02-LONG');
      expect(longLd.offers.url).toBe(`${SITE_URL}/#longsliv`);
      expect(longLd.image).toEqual([`${SITE_URL}/thermo-long-1.webp`]);
      expect(longLd.size).toEqual(['M', 'L', 'XL']);

      expect(teeLd['@id']).not.toBe(longLd['@id']);
    });
  });
});

describe('метадані сторінок', () => {
  const shopHas = (product: Product, stored: StoredPrices) =>
    vi.mocked(shopPrices).mockResolvedValue(priceList(product, stored));

  it('педаль з ціною 14000: вона в обох описах', async () => {
    shopHas(PRODUCTS.PEDAL01, {
      'PEDAL01-DYMNA-SUMISH': { regular: 14000, salePrice: null, saleOn: false },
    });

    const meta = await pedalMetadata();

    expect(meta.description).toBe(
      'Фузз-дисторшн «Димна Суміш» на основі схеми EarthQuaker Devices Hizumitas. Ручна робота, тираж 10 екземплярів. 14000 ₴, доставка по Україні та за кордон.',
    );
    expect(meta.openGraph!.description).toBe(
      'Лімітована серія 10 екземплярів. Ручна робота. 14000 ₴.',
    );
  });

  it('«too much яром» з акцією 2000: вона в обох описах', async () => {
    shopHas(PRODUCTS.DROP01, {
      'DROP01-OVERSIZE': { regular: 2600, salePrice: 2000, saleOn: true },
    });

    const meta = await yaromMetadata();

    const expected =
      'Чорна оверсайз-футболка: терновий вінок спереду, готичний напис на спині. 2000 ₴, доставка Новою Поштою по Україні.';
    expect(meta.description).toBe(expected);
    expect(meta.openGraph!.description).toBe(expected);
  });
});
