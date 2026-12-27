'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import type { DropItem, Slide } from '@/lib/products';
import styles from './CheckoutModal.module.css';

const AUTO_MS = 3000;

/**
 * Фото речі у вікні замовлення. Гортаються самі, доки покупець не погортав
 * пальцем, тачпадом чи стрілкою: далі ця карусель стоїть там, де він лишив.
 * Рух пальцем — рідний горизонтальний скрол, тому сторінка гортається вниз і з
 * фото.
 */
export function PhotoCarousel({ item }: { item: DropItem }) {
  const photos = item.slides.filter(
    (s): s is Extract<Slide, { kind: 'image' }> => s.kind === 'image',
  );
  const track = useRef<HTMLDivElement>(null);
  const touching = useRef(false);
  const [index, setIndex] = useState(0);
  const [manual, setManual] = useState(false);

  const show = (i: number, behavior: ScrollBehavior = 'smooth') => {
    const el = track.current;
    el?.scrollTo({ left: ((i + photos.length) % photos.length) * el.clientWidth, behavior });
  };

  useEffect(() => {
    if (manual || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => {
      const el = track.current;
      if (!el || touching.current || document.hidden) return;
      // Поза екраном не гортаємо: покупець уже заповнює форму.
      const { top, bottom } = el.getBoundingClientRect();
      if (bottom < 0 || top > window.innerHeight) return;
      const next = (Math.round(el.scrollLeft / el.clientWidth) + 1) % el.children.length;
      el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' });
    }, AUTO_MS);
    return () => clearInterval(timer);
  }, [manual]);

  const step = (delta: 1 | -1) => {
    setManual(true);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    show(index + delta, still ? 'instant' : 'smooth');
  };

  return (
    <div className={styles.carousel} role="group" aria-label={`Фото: ${item.title}`}>
      <div
        ref={track}
        className={styles.carouselTrack}
        onTouchStart={() => { touching.current = true; }}
        onTouchEnd={() => { touching.current = false; }}
        onTouchCancel={() => { touching.current = false; }}
        onWheel={(e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) setManual(true); }}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (touching.current) setManual(true);
          setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
      >
        {photos.map((photo) => (
          <Image
            key={photo.src}
            src={photo.src}
            alt={photo.alt}
            width={260}
            height={260}
            draggable={false}
            className={styles.itemPhoto}
          />
        ))}
      </div>
      <button
        type="button"
        className={styles.carouselArrow}
        data-side="prev"
        aria-label={`Попереднє фото: ${item.title}`}
        onClick={() => step(-1)}
      >
        ‹
      </button>
      <button
        type="button"
        className={styles.carouselArrow}
        data-side="next"
        aria-label={`Наступне фото: ${item.title}`}
        onClick={() => step(1)}
      >
        ›
      </button>
      <div className={styles.carouselDots} aria-hidden="true">
        {photos.map((photo, i) => (
          <span key={photo.src} data-active={i === index ? 'true' : undefined} />
        ))}
      </div>
    </div>
  );
}
