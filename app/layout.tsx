import type { Metadata, Viewport } from 'next';
import { Inter, Montserrat, Oswald, IBM_Plex_Mono } from 'next/font/google';
import Script from 'next/script';
import { GoogleAnalytics } from '@next/third-parties/google';
import './globals.css';
import { organizationLd } from '@/lib/structuredData';
import { PRODUCTS } from '@/lib/products';
// import { GameEgg } from '@/components/GameEgg/GameEgg';
// import { MAINTENANCE_MODE } from '@/lib/maintenance';

const inter = Inter({ subsets: ['latin', 'cyrillic'], variable: '--font-inter' });
const display = Montserrat({ subsets: ['latin', 'cyrillic'], weight: ['900'], variable: '--font-display' });
const oswald = Oswald({ subsets: ['latin', 'cyrillic'], weight: ['600', '700'], variable: '--font-oswald' });
const mono = IBM_Plex_Mono({ subsets: ['latin', 'cyrillic'], weight: ['400'], variable: '--font-mono' });

const title = 'Футболка «Димна Суміш 2017» і лонгслів «ОБожеМій» - мерч Sasha Chemerov × Димна Суміш';
// Без ціни: цей опис не перебудовується під час запиту.
const description = PRODUCTS.DROP02.schemaDescription;

export const metadata: Metadata = {
  title,
  description,
  metadataBase: new URL('https://isusneisus.com'),
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title,
    description,
    url: 'https://isusneisus.com/',
    siteName: 'isusneisus.com',
    locale: 'uk_UA',
    type: 'website',
    images: [PRODUCTS.DROP02.ogImage!],
  },
};

export const viewport: Viewport = {
  themeColor: '#081564',
  colorScheme: 'light',
  // edge-to-edge: дозволяє env(safe-area-inset-*), щоб футер і хедер
  // заповнювали home-indicator і чубчик на iPhone.
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const gaId = process.env.NEXT_PUBLIC_GA_ID;

  return (
    <html
      lang="uk"
      data-scroll-behavior="smooth"
      className={`${inter.variable} ${display.variable} ${oswald.variable} ${mono.variable}`}
    >
      <body>
        {children}
        {/* Яйце-посилання на гру поки сховане. Щоб повернути, розкоментувати
            цей рядок і два імпорти вгорі. Поки сайт закритий, закрита й гра.
        {!MAINTENANCE_MODE && <GameEgg />} */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationLd) }}
        />
        {/* afterInteractive, не lazyOnload: віджет потрібен рівно в момент
            сабміту чекауту, а lazyOnload ставив його в кінець черги — швидкий
            користувач устигав натиснути «оплатити» раніше, ніж скрипт доїде.
            Форма все одно чекає на window.Wayforpay (див. CheckoutForm), це
            лише прибирає саму гонку. */}
        <Script src="https://secure.wayforpay.com/server/pay-widget.js" strategy="afterInteractive" />
        {gaId && <GoogleAnalytics gaId={gaId} />}
      </body>
    </html>
  );
}
