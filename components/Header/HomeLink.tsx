import Link from 'next/link';
import styles from './HomeLink.module.css';

/** «← Головна» у хедері внутрішніх сторінок. Колір бере в хедера. */
export function HomeLink({ transitionTypes }: { transitionTypes?: string[] }) {
  return (
    <Link href="/" className={styles.home} transitionTypes={transitionTypes}>
      <span aria-hidden="true">←</span> Головна
    </Link>
  );
}
