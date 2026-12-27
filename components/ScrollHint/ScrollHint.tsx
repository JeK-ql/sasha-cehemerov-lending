'use client';

import { useEffect, useRef, useState } from 'react';
import { hintVisible } from '@/lib/scrollHint';
import styles from './ScrollHint.module.css';

/** Другий екран уже бачили. Поза компонентом, щоб пережити перехід на /pedal і назад. */
let seenTarget = false;

const ACTIVITY = ['scroll', 'wheel', 'pointerdown', 'touchstart', 'keydown'] as const;

/**
 * Стрілка-шип під кнопкою першого екрана: нагадує, що нижче є ще одна річ.
 * Це звичайне посилання на якір, тому працює з клавіатури й коли його не видно.
 */
export function ScrollHint({ target, label }: { target: string; label: string }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [visible, setVisible] = useState(false);
  const [done, setDone] = useState(() => seenTarget);

  useEffect(() => {
    if (done) return;
    let activeAt = performance.now();
    const onActivity = (e: Event) => {
      // Дотик до самої стрілки її не ховає: інакше натискання пропало б.
      if (ref.current?.contains(e.target as Node)) return;
      activeAt = performance.now();
      setVisible(false);
    };
    ACTIVITY.forEach((type) => window.addEventListener(type, onActivity, { passive: true }));
    const timer = setInterval(
      () => setVisible(hintVisible(performance.now() - activeAt, seenTarget)),
      250,
    );

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.intersectionRatio >= 0.5)) {
          seenTarget = true;
          setDone(true);
        }
      },
      { threshold: 0.5 },
    );
    const section = document.getElementById(target);
    if (section) observer.observe(section);

    return () => {
      ACTIVITY.forEach((type) => window.removeEventListener(type, onActivity));
      clearInterval(timer);
      observer.disconnect();
    };
  }, [done, target]);

  if (done) return null;

  return (
    <a
      ref={ref}
      href={`#${target}`}
      className={styles.hint}
      data-visible={visible}
      aria-label={label}
    >
      <svg viewBox="0 0 44 44" aria-hidden="true">
        <path d="M22 42C20 30 14 24 5 19 12 20 16 21 18.500 24 18 16 19 9 21 2h2c2 7 3 14 2.500 22C28 21 32 20 39 19 30 24 24 30 22 42Z" />
      </svg>
    </a>
  );
}
