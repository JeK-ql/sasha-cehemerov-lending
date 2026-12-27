import Link from 'next/link';
import { HomeLink } from './HomeLink';
import styles from './Header.module.css';

/** back — показати «← Головна»; на самій головній вистачає логотипа. */
export function Header({ back = false }: { back?: boolean }) {
  return (
    <header className={styles.header}>
      {back && (
        <div className={styles.back}>
          <HomeLink />
        </div>
      )}
      <Link href="/" className={styles.logoLink} aria-label="Димна Суміш — на головну">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-dymna.png" alt="" width={944} height={183} className={styles.logo} />
      </Link>
    </header>
  );
}
