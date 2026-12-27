/**
 * Коли стрілка «До лонгсліва» нагадує про себе: людина 2 секунди нічого не
 * робить — стрілка на 4 секунди з'являється, потім 6 секунд мовчить і так по
 * колу. Хто вже бачив лонгслів, тому підказувати нема чого.
 */
const DELAY_MS = 2000;
const SHOWN_MS = 4000;
const PERIOD_MS = 10_000;

export function hintVisible(idleMs: number, seenSecond: boolean): boolean {
  return !seenSecond && idleMs >= DELAY_MS && (idleMs - DELAY_MS) % PERIOD_MS < SHOWN_MS;
}
