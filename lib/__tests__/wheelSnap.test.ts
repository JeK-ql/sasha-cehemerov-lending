import { describe, expect, it } from 'vitest';
import { nextStop, wheelGesture, type WheelState } from '../wheelSnap';

// Початок сторінки, лонгслів, футер.
const STOPS = [0, 844, 970];

describe('nextStop: сусідня точка зупинки', () => {
  it.each([
    [0, 844],
    [844, 970],
    [970, null],
    [400, 844],
  ])('униз із %i — %s', (y, to) => {
    expect(nextStop(STOPS, y, 1)).toBe(to);
  });

  it.each([
    [970, 844],
    [844, 0],
    [0, null],
    [400, 0],
  ])('вгору з %i — %s', (y, to) => {
    expect(nextStop(STOPS, y, -1)).toBe(to);
  });

  // Після плавного скролу позиція буває дробовою й на піксель-два мимо точки.
  it('позицію біля самої точки вважає цією точкою', () => {
    expect([nextStop(STOPS, 842.5, 1), nextStop(STOPS, 846, -1)]).toEqual([970, 0]);
  });
});

/** Пропускає події через wheelGesture; повертає часи тих, що почали новий жест. */
function starts(events: [t: number, deltaY: number][]): number[] {
  let state: WheelState | null = null;
  return events.flatMap(([t, deltaY]) => {
    const step = wheelGesture(state, { t, deltaY });
    state = step.state;
    return step.isNew ? [t] : [];
  });
}

/** Жест тачпада: 80 мс розгону, далі інерція, що згасає; подія кожні 14 мс. */
function swipe(from: number, ms: number, direction: 1 | -1 = 1): [number, number][] {
  return Array.from({ length: Math.ceil(ms / 14) }, (_, i) => {
    const t = i * 14;
    const force = t < 80 ? t / 80 : Math.exp(-(t - 80) / (ms / 3.5));
    return [from + t, direction * Math.max(1, 90 * force)];
  });
}

describe('wheelGesture: де починається новий жест', () => {
  it('довгий жест з інерцією на 1500 мс — один', () => {
    expect(starts(swipe(0, 1500))).toEqual([0]);
  });

  it('жест на 2500 мс — теж один', () => {
    expect(starts(swipe(0, 2500))).toEqual([0]);
  });

  it('два жести з паузою — два', () => {
    expect(starts([...swipe(0, 600), ...swipe(900, 600)])).toEqual([0, 900]);
  });

  it('два жести без паузи — два: сила знову росте після згасання', () => {
    const found = starts([...swipe(0, 900), ...swipe(910, 900)]);
    expect(found).toHaveLength(2);
    expect(found[1]).toBeGreaterThanOrEqual(910);
    expect(found[1]).toBeLessThan(990);
  });

  it('зміна напрямку — новий жест одразу', () => {
    expect(starts([[0, 100], [14, 90], [28, -20], [42, -30]])).toEqual([0, 28]);
  });

  it('поштовхи колеса миші з паузою — кожен окремо', () => {
    expect(starts([[0, 100], [200, 100], [400, 100]])).toEqual([0, 200, 400]);
  });

  it('швидко крутнуте колесо — один жест', () => {
    expect(starts([[0, 100], [30, 100], [60, 100], [90, 100]])).toEqual([0]);
  });
});
