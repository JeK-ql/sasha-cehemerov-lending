import styles from './Header.module.css';

export function Header() {
  return (
    <header className={styles.header}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo-dymna.png"
        alt="Димна Суміш"
        width={944}
        height={183}
        className={styles.logo}
      />
    </header>
  );
}
