import type { Metadata, Viewport } from 'next';
import { ViewTransition } from 'react';
import { preload } from 'react-dom';
import { CheckoutProvider } from '@/components/Checkout/CheckoutProvider';
import { YaromHeader } from '@/components/Header/YaromHeader';
import { YaromBuy } from '@/components/YaromBuy/YaromBuy';
import { PedalStickerFixed } from '@/components/PedalSticker/PedalStickerFixed';
import { Footer } from '@/components/Footer/Footer';
import { ThankYou } from '@/components/ThankYou/ThankYou';
import { PRODUCTS } from '@/lib/products';
import { shopPrices } from '@/lib/prices';
import { productLd } from '@/lib/structuredData';
import { ORDER_REF_RE } from '@/lib/orderReference';
import { SITE_URL } from '@/lib/config';
import styles from './yarom.module.css';

const product = PRODUCTS.DROP01;
const POSTER = '/video.jpg';

const title = 'Футболка «too much яром too much долиною» - Саша Чемеров';

export async function generateMetadata(): Promise<Metadata> {
  const { current } = (await shopPrices(product))[product.variants[0].key];
  const description = `Чорна оверсайз-футболка: терновий вінок спереду, готичний напис на спині. ${current} ₴, доставка Новою Поштою по Україні.`;

  return {
    title,
    description,
    alternates: { canonical: product.path },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}${product.path}`,
      siteName: 'isusneisus.com',
      locale: 'uk_UA',
      type: 'website',
      images: [product.ogImage!],
    },
  };
}

export const viewport: Viewport = {
  themeColor: '#FAFAFA',
};

type SearchParams = Promise<{ paid?: string; ref?: string }>;

/** Стара головна з футболкою «too much яром» за власною адресою. */
export default async function YaromPage({ searchParams }: { searchParams: SearchParams }) {
  preload(POSTER, { as: 'image', fetchPriority: 'high' });
  const { paid, ref } = await searchParams;
  const thankState = paid === '1' ? 'ok' : paid === '0' ? 'fail' : null;
  const orderRef = ref && ORDER_REF_RE.test(ref) ? ref : undefined;
  const prices = await shopPrices(product);

  return (
    <CheckoutProvider product={product} prices={prices}>
      {/* Перехід «зін-флаєр» (див. globals.css): з головної сторінка заїжджає
          знизу, а коли звідси відкривають педаль, лишається під нею. */}
      <ViewTransition
        enter={{ 'pedal-open': 'zine-rise', default: 'none' }}
        exit={{ 'pedal-open': 'page-under-hold', default: 'none' }}
        default="none"
      >
        <main className={styles.page} data-page="yarom">
          <h1 className={styles.srOnly}>
            too much яром too much долиною — оверсайз-футболка Sasha Chemerov × Димна Суміш, Drop 01
          </h1>
          <YaromHeader />
          <video
            className={styles.video}
            src="/tshirt.mp4"
            poster={POSTER}
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-hidden="true"
          />
          <YaromBuy />
          <PedalStickerFixed />
          <Footer />
          {thankState && (
            <ThankYou
              state={thankState}
              orderRef={orderRef}
              homePath={product.path}
              theme={product.checkoutTheme}
            />
          )}
        </main>
      </ViewTransition>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productLd(product, prices)) }}
      />
    </CheckoutProvider>
  );
}
