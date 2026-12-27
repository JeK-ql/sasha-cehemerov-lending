import { SITE_URL } from './config';
import { saleLastDay, type PriceList } from './pricing';
import { variantKeys, type DropItem, type Product } from './products';
import { SOCIAL_LINKS } from './socials';

export const organizationLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  '@id': `${SITE_URL}/#organization`,
  name: 'Sasha Chemerov × Димна Суміш',
  url: `${SITE_URL}/`,
  logo: `${SITE_URL}/logo.png`,
  sameAs: SOCIAL_LINKS.map((s) => s.url),
};

interface ProductLdFields {
  id: string;
  name: string;
  sku: string;
  brandName: string;
  image: string | null;
  description: string;
  size?: string[];
  path: string;
  currency: Product['currency'];
  price: number;
  /** Останній день цієї ціни; не задано — ціна безстрокова. */
  priceValidUntil?: string;
}

function offerLd(f: ProductLdFields) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${SITE_URL}/#product-${f.id}`,
    name: f.name,
    sku: f.sku,
    // Бренд у товару свій: мерч випускає артист, педаль зібрала Kosko FX.
    brand: { '@type': 'Brand', name: f.brandName },
    image: f.image ? [`${SITE_URL}${f.image}`] : undefined,
    description: f.description,
    size: f.size,
    offers: {
      '@type': 'Offer',
      url: `${SITE_URL}${f.path}`,
      priceCurrency: f.currency,
      price: String(f.price),
      priceValidUntil: f.priceValidUntil,
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@id': `${SITE_URL}/#organization` },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'UA',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: 14,
        returnMethod: 'https://schema.org/ReturnByMail',
        returnFees: 'https://schema.org/ReturnShippingFees',
      },
      // Вартість доставки платить покупець за тарифами перевізника (оферта §5.3,
      // §6.2) — тому shippingRate тут свідомо відсутній.
      shippingDetails: {
        '@type': 'OfferShippingDetails',
        shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'UA' },
        deliveryTime: {
          '@type': 'ShippingDeliveryTime',
          handlingTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 3, unitCode: 'DAY' },
          transitTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 3, unitCode: 'DAY' },
        },
      },
    },
  };
}

/** Товар з однією ціною (педаль). */
export function productLd(product: Product) {
  return offerLd({
    id: product.id,
    name: product.name,
    sku: product.sku,
    brandName: product.brandName,
    image: product.ogImage,
    description: product.schemaDescription,
    // Розміри декларуємо лише там, де вибір справді є.
    size: product.showVariantPicker ? variantKeys(product) : undefined,
    path: product.path,
    currency: product.currency,
    price: product.price,
  });
}

/** Одна річ дропу: ціна та її строк — з того самого прайсу, що й у вікні замовлення. */
export function dropItemLd(product: Product, item: DropItem, prices: PriceList) {
  // Усі розміри речі коштують однаково.
  const { current, sale } = prices[item.variantKeys[0]];
  return offerLd({
    id: item.sku,
    name: item.title,
    sku: item.sku,
    brandName: product.brandName,
    image: item.ogImage,
    description: item.schemaDescription,
    size: product.variants.filter((v) => item.variantKeys.includes(v.key)).map((v) => v.label),
    path: `${product.path}#${item.anchor}`,
    currency: product.currency,
    price: current,
    priceValidUntil: sale ? saleLastDay(sale.endsAt) : undefined,
  });
}
