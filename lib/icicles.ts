/**
 * Край із бурульок. Ширини, довжини й западини навмисно нерівні, як літери
 * логотипа.
 */

/** [ширина, глибина западини праворуч, наскільки вістря коротше за найдовше]. */
const ICICLES = [
  [7, 0.7, 0.3], [5, 0.8, 0.55], [9, 0.95, 0], [6, 0.75, 0.4], [8, 0.8, 0.12],
  [5, 0.9, 0.6], [10, 1, 0.05], [6, 0.8, 0.45], [7, 0.85, 0.2], [9, 0.75, 0],
  [5, 0.9, 0.5], [8, 0.9, 0.15], [6, 0.8, 0.38], [9, 0.8, 0.08],
] as const;

/** Точки краю: x — уздовж нього, y — від основи (0) до найдовшого вістря (1). */
export function icicleEdge(): [number, number][] {
  const total = ICICLES.reduce((sum, [width]) => sum + width, 0);
  let x = 0;
  let from = 1 - ICICLES[ICICLES.length - 1][1];
  const points: [number, number][] = [[0, from]];
  for (const [width, depth, short] of ICICLES) {
    const w = width / total;
    const tip = 1 - short;
    const to = 1 - depth;
    // Проміжні точки роблять бік увігнутим, а не прямим зубом.
    points.push(
      [x + w * 0.22, from + (tip - from) * 0.14],
      [x + w * 0.38, from + (tip - from) * 0.42],
      [x + w * 0.5, tip],
      [x + w * 0.62, to + (tip - to) * 0.42],
      [x + w * 0.78, to + (tip - to) * 0.14],
      [x + w, to],
    );
    x += w;
    from = to;
  }
  return points;
}

const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

/** Край, що стирчить угору (вікно замовлення на телефоні). */
export function iceUp(): string {
  return `polygon(${icicleEdge().map(([x, y]) => `${pct(x)} ${pct(1 - y)}`).join()},100% 100%,0 100%)`;
}

/** Край, що стирчить ліворуч (вікно замовлення на комп'ютері). */
export function iceLeft(): string {
  return `polygon(${icicleEdge().map(([x, y]) => `${pct(1 - y)} ${pct(x)}`).join()},100% 100%,100% 0)`;
}

/**
 * Екран, з нижнього краю якого звисають бурульки завдовжки `length` його
 * висоти; 0 — рівний край. Кількість точок однакова, тож CSS плавно веде одну
 * форму в іншу. rim — біла паморозь завтовшки 4px уздовж того самого краю.
 */
export function iceDown(length: number): { shape: string; rim: string } {
  const points = icicleEdge().map(([x, y]) => [pct(x), pct(1 - length * (1 - y))]);
  const edge = points.map(([x, y]) => `${x} ${y}`);
  const inner = points.map(([x, y]) => `${x} calc(${y} - 4px)`).reverse();
  return {
    shape: `polygon(100% 0,0 0,${edge.join()})`,
    rim: `polygon(${[...edge, ...inner].join()})`,
  };
}
