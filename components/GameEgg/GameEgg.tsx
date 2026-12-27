import styles from './GameEgg.module.css';

/**
 * Яйце з гри «Артист»: визирає то з одного, то з другого краю екрана й
 * ховається. Поки сховане, на нього не потрапити ні пальцем, ні клавіатурою.
 * Звичайний <a>, бо /game — окрема статична сторінка поза Next (public/game).
 */
export function GameEgg() {
  return (
    <div className={styles.stage}>
      <a href="/game" className={styles.egg} aria-label="Гра «Артист»">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/link-game.webp" alt="" width={200} height={256} decoding="async" className={styles.image} />
      </a>
    </div>
  );
}
