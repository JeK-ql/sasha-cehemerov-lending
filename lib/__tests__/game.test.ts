import { describe, it, expect } from 'vitest';
import { isPlausible, runPoints } from '../game';

describe('забіг', () => {
  const run = { bosses: 3, eggs: 12, pedals: 2, seconds: 90 };

  it('очки: бос 100, яйце 1, педаль 7', () => expect(runPoints(run)).toBe(326));

  it('чесний забіг проходить', () => expect(isPlausible(run, 95)).toBe(true));

  it.each([
    ['довший за справжній час', { ...run, seconds: 300 }],
    ['забагато босів', { ...run, bosses: 80 }],
    ['забагато яєць', { ...run, eggs: 9000 }],
    ['педалей більше, ніж босів', { ...run, pedals: 9 }],
  ])('відхиляє: %s', (_, fake) => expect(isPlausible(fake, 95)).toBe(false));
});
