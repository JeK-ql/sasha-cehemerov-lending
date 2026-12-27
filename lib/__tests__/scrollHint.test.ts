import { describe, expect, it } from 'vitest';
import { hintVisible } from '../scrollHint';

describe('hintVisible: коли видно стрілку', () => {
  it.each([
    [0, false],
    [1999, false],
    [2000, true],
    [5999, true],
    [6000, false],
    [11999, false],
    [12000, true],
    [16000, false],
  ])('після %i мс бездіяльності — %s', (idleMs, visible) => {
    expect(hintVisible(idleMs, false)).toBe(visible);
  });

  it('після появи другого товару не показується вже ніколи', () => {
    expect([2000, 5999, 12000].map((idleMs) => hintVisible(idleMs, true))).toEqual([false, false, false]);
  });
});
