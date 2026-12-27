import Link from 'next/link';
import styles from './PedalSticker.module.css';

/**
 * Наліпка з вінком у кутку другого екрана: веде на сторінку футболки «too much
 * яром». Та сама поведінка й той самий перехід, що в наліпки педалі.
 */
export function YaromSticker() {
  return (
    <Link
      href="/too-much-yarom"
      className={styles.sticker}
      aria-label="Футболка «too much яром too much долиною»"
      transitionTypes={['pedal-open']}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/link-yarom.webp"
        alt=""
        width={260}
        height={260}
        decoding="async"
        className={styles.image}
      />
    </Link>
  );
}
