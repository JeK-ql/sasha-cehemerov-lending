'use client';

import { useEffect } from 'react';
import { nextStop, wheelGesture, type WheelState } from '@/lib/wheelSnap';

/** Скільки триває плавний скрол: стільки віримо цілі, а не теперішній позиції. */
const SCROLL_MS = 700;

/**
 * Один поштовх колеса — один екран. CSS scroll-snap сам цього не вміє: короткий
 * поштовх він повертає назад (prototypes/scroll-snap.mjs). Дотик і клавіатура
 * лишаються рідними. Екрани — елементи з data-screen, перший починається з
 * верху сторінки, а нижче останнього досяжний футер.
 */
export function WheelSnap() {
  useEffect(() => {
    let gesture: WheelState | null = null;
    let target = 0;
    let targetAt = -Infinity;

    const onWheel = (e: WheelEvent) => {
      // Масштабування й горизонтальний рух — не наші.
      if (e.ctrlKey || e.deltaY === 0 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      // Прив'язку вимикає CSS (низький екран), а вікно замовлення й екран
      // подяки гортаються самі.
      if (getComputedStyle(document.documentElement).scrollSnapType === 'none') return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      e.preventDefault();

      const step = wheelGesture(gesture, { t: e.timeStamp, deltaY: e.deltaY });
      gesture = step.state;
      if (!step.isNew) return;

      const screens = [...document.querySelectorAll('[data-screen]')].slice(1);
      const stops = [
        0,
        ...screens.map((s) => Math.round(s.getBoundingClientRect().top + window.scrollY)),
        document.documentElement.scrollHeight - window.innerHeight,
      ];
      const from = e.timeStamp - targetAt < SCROLL_MS ? target : window.scrollY;
      const to = nextStop(stops, from, e.deltaY > 0 ? 1 : -1);
      if (to === null) return;
      target = to;
      targetAt = e.timeStamp;
      window.scrollTo({ top: to, behavior: 'smooth' });
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  }, []);

  return null;
}
