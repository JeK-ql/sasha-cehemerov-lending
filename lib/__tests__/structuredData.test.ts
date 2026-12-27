import { describe, expect, it } from 'vitest';
import { dropItemLd, organizationLd, productLd } from '../structuredData';
import { priceList } from '../pricing';
import { SITE_URL } from '../config';
import { SOCIAL_LINKS } from '../socials';
import { PRODUCTS, type DropItem } from '../products';

const LAST_SECOND = new Date('2026-12-31T23:59:59+02:00');
const AFTER = new Date('2027-01-01T00:00:00+02:00');
const [tee, long] = PRODUCTS.DROP02.items!;
const itemLd = (item: DropItem, now: Date) =>
  dropItemLd(PRODUCTS.DROP02, item, priceList(PRODUCTS.DROP02, now));

describe('structuredData', () => {
  it('усі URL зображень Product — тільки ASCII (без сирої кирилиці)', () => {
    for (const url of productLd(PRODUCTS.DROP01).image ?? []) {
      expect(url).toMatch(/^https:\/\/[\x21-\x7E]+$/);
    }
  });

  it('shippingDetails не бреше про безкоштовну доставку', () => {
    expect(productLd(PRODUCTS.DROP01).offers.shippingDetails).not.toHaveProperty('shippingRate');
  });

  it('Organization має sameAs з усіх соцпрофілів', () => {
    expect(organizationLd.sameAs).toEqual(SOCIAL_LINKS.map((s) => s.url));
    expect(organizationLd.sameAs.length).toBeGreaterThan(0);
  });

  it('Product.size відповідає SIZES з конфігу', () => {
    expect(productLd(PRODUCTS.DROP01).size).toEqual(['МАЛЕНЬКИЙ', 'СЕРЕДНІЙ', 'СЕРЕДНІЙ ЛОНГ', 'ВЕЛИКИЙ', 'МАШИНА']);
  });

  it('return policy does not falsely claim free returns', () => {
    expect(productLd(PRODUCTS.DROP01).offers.hasMerchantReturnPolicy.returnFees).toBe(
      'https://schema.org/ReturnShippingFees',
    );
  });

  describe('productLd', () => {
    it('будує розмітку під конкретний товар', () => {
      const ld = productLd(PRODUCTS.PEDAL01);
      expect(ld.name).toBe('Димна Суміш');
      expect(ld.sku).toBe('PEDAL01-DYMNA-SUMISH');
      expect(ld.offers.price).toBe(String(PRODUCTS.PEDAL01.price));
      expect(ld.offers.url).toContain('/pedal');
      expect(ld['@id']).toContain('#product-PEDAL01');
    });

    it('одноваріантний товар не декларує розмірів', () => {
      expect(productLd(PRODUCTS.PEDAL01).size).toBeUndefined();
      expect(productLd(PRODUCTS.DROP01).size).toEqual([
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
      expect(productLd(productWithoutImage).image).toBeUndefined();
    });
  });

  describe('dropItemLd', () => {
    it('під час знижки футболка 2500, лонгслів 3000, ціна дійсна до 31.12', () => {
      expect(itemLd(tee, LAST_SECOND).offers.price).toBe('2500');
      expect(itemLd(tee, LAST_SECOND).offers.priceValidUntil).toBe('2026-12-31');
      expect(itemLd(long, LAST_SECOND).offers.price).toBe('3000');
      expect(itemLd(long, LAST_SECOND).offers.priceValidUntil).toBe('2026-12-31');
    });

    it('після знижки 2600 і 3200 без priceValidUntil', () => {
      expect(itemLd(tee, AFTER).offers.price).toBe('2600');
      expect(itemLd(tee, AFTER).offers.priceValidUntil).toBeUndefined();
      expect(itemLd(long, AFTER).offers.price).toBe('3200');
      expect(itemLd(long, AFTER).offers.priceValidUntil).toBeUndefined();
    });

    it('кожна річ — окремий товар зі своїм блоком, фото й розмірами', () => {
      const teeLd = itemLd(tee, AFTER);
      expect(teeLd.name).toBe('Футболка «Димна Суміш 2017»');
      expect(teeLd.sku).toBe('DROP02-TEE');
      expect(teeLd.offers.url).toBe(`${SITE_URL}/#futbolka`);
      expect(teeLd.image).toEqual([`${SITE_URL}/thermo-tee-1.webp`]);
      expect(teeLd.size).toEqual(['M', 'L', 'XL']);

      const longLd = itemLd(long, AFTER);
      expect(longLd.name).toBe('Лонгслів «ОБожеМій»');
      expect(longLd.sku).toBe('DROP02-LONG');
      expect(longLd.offers.url).toBe(`${SITE_URL}/#longsliv`);
      expect(longLd.image).toEqual([`${SITE_URL}/thermo-long-1.webp`]);
      expect(longLd.size).toEqual(['M', 'L', 'XL']);

      expect(teeLd['@id']).not.toBe(longLd['@id']);
    });
  });

  it('педаль коштує 13000 без priceValidUntil', () => {
    const { offers } = productLd(PRODUCTS.PEDAL01);
    expect(offers.price).toBe('13000');
    expect(offers.priceValidUntil).toBeUndefined();
  });
});
