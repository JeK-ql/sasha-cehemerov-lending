import Link from 'next/link';
import { HomeLink } from './HomeLink';
import styles from './YaromHeader.module.css';

/** Хедер сторінки «too much яром» — той, що був на головній до синьої теми. */
export function YaromHeader() {
  return (
    <header className={styles.header}>
      <div className={styles.back}>
        <HomeLink />
      </div>
      <Link href="/" className={styles.logoLink} aria-label="Саша Чемеров — на головну">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" width={495} height={140} className={styles.logo} />
      </Link>
      {/* Пʼять розмірів переліком не влазять, тому діапазон. */}
      <span className={`${styles.drop} mono`}>DROP 01 // МАЛЕНЬКИЙ — МАШИНА</span>
    </header>
  );
}
