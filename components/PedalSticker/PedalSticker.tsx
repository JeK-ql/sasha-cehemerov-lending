import Link from 'next/link';
import styles from './PedalSticker.module.css';

/**
 * Стікер-тизер «тут сюрприз» — приклеєне в куток першого екрана посилання на
 * сторінку педалі. Текст запечений у картинку, тому імʼя лінка несе
 * aria-label: інтригу зберігає, але скрінрідеру каже, що це перехід на
 * окрему сторінку.
 */
export function PedalSticker() {
  return (
    <Link
      href="/pedal"
      className={styles.sticker}
      aria-label="Тут сюрприз — секретна сторінка дропу"
      // Вмикає перехід «зін-флаєр» — /pedal заїжджає знизу (див. globals.css).
      transitionTypes={['pedal-open']}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/link-pedal.webp"
        alt=""
        width={260}
        height={243}
        decoding="async"
        className={styles.image}
      />
    </Link>
  );
}
