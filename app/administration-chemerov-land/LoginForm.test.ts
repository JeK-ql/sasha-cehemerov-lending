import { describe, it, expect, vi } from 'vitest';
import { createElement, useActionState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LoginForm } from './LoginForm';

// Стан форми підмінений: статичний рендер сам до помилки не дійде.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useActionState: vi.fn(),
}));
vi.mock('./actions', () => ({ loginAction: vi.fn() }));

const render = (message: string | null, pending = false) => {
  vi.mocked(useActionState).mockReturnValue([{ message }, () => {}, pending]);
  const html = renderToStaticMarkup(createElement(LoginForm));
  return {
    input: html.match(/<input[^>]*>/)![0],
    alert: html.match(/<p[^>]*role="alert"[^>]*>(.*?)<\/p>/)!,
  };
};

describe('форма входу', () => {
  it('помилка прив’язана до поля пароля', () => {
    const { input, alert } = render('Неправильний пароль');

    expect(input).toContain('aria-describedby="password-error"');
    expect(input).toContain('aria-invalid="true"');
    expect(alert[0]).toContain('id="password-error"');
    expect(alert[1]).toBe('Неправильний пароль');
  });

  it.each([
    ['без помилки', null, false],
    ['поки триває запит', 'Неправильний пароль', true],
  ])('%s поле не позначене помилковим', (_name, message, pending) => {
    const { input, alert } = render(message, pending);

    expect(input).toContain('aria-invalid="false"');
    expect(alert[1]).toBe('');
  });
});
