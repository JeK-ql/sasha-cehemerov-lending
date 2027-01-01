'use client';

import styles from './admin.module.css';

/** Жест потягування на сайті вимкнено, тож без кнопки з телефона не оновити. */
export function ReloadButton() {
  return (
    <button
      type="button"
      className={`${styles.button} ${styles.secondary}`}
      onClick={() => window.location.reload()}
    >
      Оновити сторінку
    </button>
  );
}
