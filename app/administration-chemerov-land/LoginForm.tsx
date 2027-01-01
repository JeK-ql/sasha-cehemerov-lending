'use client';

import { useActionState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { loginAction } from './actions';
import styles from './admin.module.css';

type State = { message: string | null };

/** Обрив зв'язку відхиляє сам виклик дії — без catch було б вікно помилки. */
async function submit(prev: State, formData: FormData): Promise<State> {
  try {
    return await loginAction(prev, formData);
  } catch (err) {
    unstable_rethrow(err); // redirect/notFound обробляє Next
    return { message: 'Не вдалося увійти. Спробуй ще раз' };
  }
}

export function LoginForm() {
  const [state, action, pending] = useActionState(submit, { message: null });
  // Порожньо на час запиту, щоб та сама помилка озвучилась і вдруге.
  const error = pending ? null : state.message;

  return (
    <form action={action} className={`${styles.card} ${styles.login}`}>
      <h1 className={styles.title}>Вхід для власника</h1>
      <label htmlFor="password" className={styles.label}>
        Пароль
      </label>
      <input
        id="password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        aria-describedby="password-error"
        aria-invalid={Boolean(error)}
        className={styles.input}
      />
      <p id="password-error" role="alert" className={styles.error}>
        {error}
      </p>
      <button type="submit" disabled={pending} className={styles.button}>
        Увійти
      </button>
    </form>
  );
}
