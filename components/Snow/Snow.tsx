'use client';

import { useEffect, useRef } from 'react';
import { useCheckout } from '@/components/Checkout/CheckoutProvider';
import styles from './Snow.module.css';

const FLAKES = 26;

/** Восьмикутна зірка з принта футболки. */
function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number) {
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = turn + (i * Math.PI) / 8;
    const len = i % 2 ? r * 0.42 : r;
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
  }
  g.fill();
}

/**
 * Легкий сніг. Під час скролу летить назустріч рухові. Зі зменшеним рухом його
 * немає, а поки відкрите вікно замовлення — не малюється.
 */
export function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { isOpen } = useCheckout();

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g || isOpen) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let w = 0;
    let h = 0;
    const resize = () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.fillStyle = g.strokeStyle = '#fff';
      g.lineCap = 'round';
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    // near — наскільки сніжинка близько: більша, яскравіша й швидша.
    const flakes = Array.from({ length: FLAKES }, (_, i) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      near: 0.35 + Math.random() ** 2 * 0.65,
      turn: Math.random() * 6,
      star: i % 5 === 0,
    }));

    let wind = 0;
    let lastY = window.scrollY;
    let lastT = performance.now();
    let frame = requestAnimationFrame(function draw(t) {
      const dt = Math.min(3, (t - lastT) / 16.7);
      lastT = t;
      wind = Math.max(-26, Math.min(26, wind + (window.scrollY - lastY) * 0.12)) * 0.9 ** dt;
      lastY = window.scrollY;

      g.clearRect(0, 0, w, h);
      for (const f of flakes) {
        const speed = (0.9 - wind * 1.5) * f.near;
        f.turn += 0.012 * dt;
        f.y += speed * dt;
        f.x += Math.sin(f.turn) * 0.4 * f.near * dt;
        if (f.y > h + 12) {
          f.y = -10;
          f.x = Math.random() * w;
        } else if (f.y < -40) {
          f.y = h + 10;
          f.x = Math.random() * w;
        }
        const r = 1 + f.near * 2.4;
        g.globalAlpha = 0.35 + 0.5 * f.near;
        if (Math.abs(speed) > 4) {
          g.lineWidth = r;
          g.beginPath();
          g.moveTo(f.x, f.y);
          g.lineTo(f.x, f.y - speed * 1.8);
          g.stroke();
        } else if (f.star) {
          star(g, f.x, f.y, r * 2, f.turn);
        } else {
          g.beginPath();
          g.arc(f.x, f.y, r, 0, 7);
          g.fill();
        }
      }
      frame = requestAnimationFrame(draw);
    });

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [isOpen]);

  return <canvas ref={ref} className={styles.snow} aria-hidden="true" />;
}
