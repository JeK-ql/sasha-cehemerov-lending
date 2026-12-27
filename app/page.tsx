import type { Metadata } from 'next';
import { ViewTransition, type CSSProperties } from 'react';
import { preload } from 'react-dom';
import { CheckoutProvider } from '@/components/Checkout/CheckoutProvider';
import { Header } from '@/components/Header/Header';
import { ProductHero, type VideoSlide } from '@/components/ProductHero/ProductHero';
import { BuyOverlay } from '@/components/BuyOverlay/BuyOverlay';
import { PedalSticker } from '@/components/PedalSticker/PedalSticker';
import { YaromSticker } from '@/components/PedalSticker/YaromSticker';
import { ScrollHint } from '@/components/ScrollHint/ScrollHint';
import { WheelSnap } from '@/components/WheelSnap/WheelSnap';
import { Snow } from '@/components/Snow/Snow';
import { GameEgg } from '@/components/GameEgg/GameEgg';
import { Footer } from '@/components/Footer/Footer';
import { ThankYou } from '@/components/ThankYou/ThankYou';
import { PRODUCTS } from '@/lib/products';
import { iceDown } from '@/lib/icicles';
import { priceList, saleLabel } from '@/lib/pricing';
import { dropItemLd } from '@/lib/structuredData';
import { SITE_URL } from '@/lib/config';
import { ORDER_REF_RE } from '@/lib/orderReference';
import styles from './page.module.css';

const product = PRODUCTS.DROP02;
// Екран на кожну річ: перший — футболка, під ним лонгслів.
const screens = product.items!.map((item) => ({
  item,
  video: item.slides.find((s): s is VideoSlide => s.kind === 'video')!,
}));

// Нижній край першого екрана: рівний, а під час скролу — з бурульками.
const flat = iceDown(0);
const ice = iceDown(0.22);
const ICE = {
  '--edge-flat': flat.shape,
  '--edge-ice': ice.shape,
  '--rim-flat': flat.rim,
  '--rim-ice': ice.rim,
} as CSSProperties;

/** Після свят сніг зникає сам. */
const SNOW_UNTIL = Date.parse('2027-01-16T00:00:00+02:00');

/**
 * Функція, а не обʼєкт metadata: сторінка рендериться під час запиту (читає
 * searchParams), тож і опис з ціною щоразу новий — після кінця знижки в ньому
 * не лишиться стара. Заголовок приходить із layout.
 */
export function generateMetadata(): Metadata {
  const prices = priceList(product, new Date());
  const [tee, long] = product.items!.map((item) => prices[item.variantKeys[0]]);
  const sale = tee.sale ? ` (${saleLabel(tee.sale)})` : '';
  const description = `${product.schemaDescription} Футболка ${tee.current} грн, лонгслів ${long.current} грн${sale}. Доставка Новою Поштою по Україні, оплата карткою через WayForPay.`;

  return {
    description,
    // openGraph сторінки заміняє батьківський повністю, тому поля повторені;
    // og:title Next підставляє із заголовка.
    openGraph: {
      description,
      url: `${SITE_URL}${product.path}`,
      siteName: 'isusneisus.com',
      locale: 'uk_UA',
      type: 'website',
      images: [product.ogImage!],
    },
  };
}

type SearchParams = Promise<{ paid?: string; ref?: string }>;

export default async function Home({ searchParams }: { searchParams: SearchParams }) {
  preload(screens[0].video.poster, { as: 'image', fetchPriority: 'high' });
  const { paid, ref } = await searchParams;
  const thankState = paid === '1' ? 'ok' : paid === '0' ? 'fail' : null;
  const orderRef = ref && ORDER_REF_RE.test(ref) ? ref : undefined;
  const now = new Date();
  const prices = priceList(product, now);

  return (
    <CheckoutProvider product={product} prices={prices}>
      {/* Перехід «зін-флаєр» (див. globals.css): коли педаль накриває екран,
          головна лишається видимою під нею і ледь відступає вглиб; на
          зворотному шляху — чекає під флаєром, що падає. Для решти навігацій
          default="none" вимикає анімацію. */}
      <ViewTransition
        exit={{ 'pedal-open': 'page-under-hold', default: 'none' }}
        enter={{ 'pedal-close': 'page-under-reveal', default: 'none' }}
        default="none"
      >
        <main className={styles.page}>
          <h1 className={styles.srOnly}>
            Футболка «Димна Суміш 2017» і лонгслів «ОБожеМій» — мерч Sasha Chemerov × Димна Суміш
          </h1>
          <Header />
          {screens.map(({ item, video }, index) => (
            <section
              key={item.key}
              id={item.anchor}
              className={styles.screen}
              style={index === 0 ? ICE : undefined}
              aria-labelledby={`${item.anchor}-title`}
              data-screen
            >
              <h2 id={`${item.anchor}-title`} className={styles.srOnly}>
                {item.title}
              </h2>
              <ProductHero item={item.key} video={video} eager={index === 0} />
              <BuyOverlay item={item} />
              {index === 0 && (
                <>
                  <ScrollHint target={screens[1].item.anchor} label="До лонгсліва" />
                  <PedalSticker />
                </>
              )}
              {index === 1 && <YaromSticker />}
            </section>
          ))}
          <WheelSnap />
          {!thankState && <GameEgg />}
          {!thankState && now.getTime() < SNOW_UNTIL && <Snow />}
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
      {product.items!.map((item) => (
        <script
          key={item.key}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(dropItemLd(product, item, prices)) }}
        />
      ))}
    </CheckoutProvider>
  );
}
