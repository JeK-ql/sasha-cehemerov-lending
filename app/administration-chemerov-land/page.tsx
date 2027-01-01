import type { Metadata } from 'next';
import { ADMIN_PATH } from '@/lib/adminAuth';
import { isLoggedIn } from '@/lib/adminSession';
import { LoginForm } from './LoginForm';
import styles from './admin.module.css';

/* null прибирає успадковані від layout опис і картинку магазину. */
export const metadata: Metadata = {
  title: 'Адмінка',
  description: null,
  openGraph: null,
  twitter: null,
  robots: { index: false, follow: false },
  alternates: { canonical: ADMIN_PATH },
};

export default async function AdminPage() {
  const loggedIn = await isLoggedIn();

  // data-admin ховає яйце гри, див. GameEgg.module.css.
  return (
    <main data-admin className={styles.page}>
      {loggedIn ? <h1 className={styles.title}>Адмінка</h1> : <LoginForm />}
    </main>
  );
}
