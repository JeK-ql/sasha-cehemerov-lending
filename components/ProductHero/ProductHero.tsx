'use client';

import { useEffect, useRef } from 'react';
import type { DropItem, Slide } from '@/lib/products';
import styles from './ProductHero.module.css';

export type VideoSlide = Extract<Slide, { kind: 'video' }>;

/**
 * Відео речі на весь екран. Грає без звуку, поки його видно. Без autoPlay:
 * зі зменшеним рухом лишається заставка, а відео нижчого екрана не качається,
 * доки до нього не долистали.
 */
export function ProductHero({
  item,
  video,
  eager,
}: {
  item: DropItem['key'];
  video: VideoSlide;
  /** Перший екран: метадані відео беремо одразу. */
  eager: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(
      (entries) => {
        // Саме частка, а не isIntersecting: екран, що лише торкається краю
        // вікна, теж «перетинається», і друге відео почало б качатися одразу.
        if (entries[entries.length - 1].intersectionRatio >= 0.01) {
          // Відмова автозапуску (енергозбереження) — лишається заставка.
          el.play().catch(() => {});
        } else {
          el.pause();
        }
      },
      { threshold: 0.01 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <video
      ref={ref}
      className={styles.fill}
      data-item={item}
      src={video.src}
      poster={video.poster}
      muted
      loop
      playsInline
      preload={eager ? 'metadata' : 'none'}
      aria-hidden="true"
    />
  );
}
