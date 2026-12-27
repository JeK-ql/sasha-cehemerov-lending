import { Header } from '@/components/Header/Header';
import styles from './LegalPage.module.css';

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <Header back />
      <main className={styles.page}>
        <h1 className={`${styles.title} display`}>{title}</h1>
        <article className={styles.body}>{children}</article>
      </main>
    </>
  );
}
