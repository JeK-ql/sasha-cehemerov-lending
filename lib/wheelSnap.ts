/**
 * Правила помічника для колеса (components/WheelSnap): куди скролити і коли
 * події колеса — вже новий жест. Перевірено в прототипах
 * openspec/changes/add-thermo-drop/prototypes/.
 */

/** Наскільки близько до точки вважається «на ній», px. */
const NEAR_PX = 4;
/** Пауза між подіями, після якої жест вважається новим. */
const PAUSE_MS = 150;
/** Раніше за це від початку жесту сила ще сама наростає. */
const RAMP_MS = 400;

export interface WheelState {
  lastT: number;
  lastD: number;
  /** Коли почався теперішній жест. */
  stepT: number;
}

/** Сусідня точка зупинки в напрямку руху; null — далі нікуди. */
export function nextStop(stops: number[], y: number, direction: 1 | -1): number | null {
  const ahead = stops.filter((stop) => (stop - y) * direction > NEAR_PX);
  if (!ahead.length) return null;
  return direction > 0 ? Math.min(...ahead) : Math.max(...ahead);
}

/**
 * Тачпад після одного руху ще секунду-дві шле події за інерцією, тому сталий
 * замок на час не годиться. Новий жест — пауза, зміна напрямку або помітне
 * зростання сили після згасання.
 */
export function wheelGesture(
  prev: WheelState | null,
  { t, deltaY }: { t: number; deltaY: number },
): { state: WheelState; isNew: boolean } {
  const isNew =
    !prev ||
    t - prev.lastT > PAUSE_MS ||
    Math.sign(deltaY) !== Math.sign(prev.lastD) ||
    (t - prev.stepT > RAMP_MS && Math.abs(deltaY) > Math.abs(prev.lastD) * 1.5 + 8);
  return { state: { lastT: t, lastD: deltaY, stepT: isNew ? t : prev.stepT }, isNew };
}
