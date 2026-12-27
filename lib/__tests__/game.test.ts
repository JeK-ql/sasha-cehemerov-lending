import { describe, it, expect } from 'vitest';
import { cleanName, isPlausible, nameKey, runPoints } from '../game';

describe('cleanName', () => {
  it.each([
    ['Саша', 'Саша'],
    ['  Саша   Чемеров ', 'Саша Чемеров'],
    ['Мар’яна', "Мар'яна"],
    ['Björk', 'Björk'],
    ['Їжак', 'Їжак'],
  ])('%j → %j', (raw, name) => expect(cleanName(raw)).toBe(name));

  it.each(['', 'Я', 'Саша1', 'Сaша' /* латинська a */, 'а б в', 'ДужеДовгеІмяГравця', '🔥🔥', '<b>', 'Гість 123456'])(
    'відхиляє %j',
    (raw) => expect(cleanName(raw)).toBeNull(),
  );

  it('регістр і вид апострофа не роблять нік новим', () => {
    expect(nameKey(cleanName('МАР’ЯНА')!)).toBe(nameKey(cleanName("Мар'яна")!));
  });
});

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
