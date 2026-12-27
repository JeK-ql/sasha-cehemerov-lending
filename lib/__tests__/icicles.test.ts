import { describe, expect, it } from 'vitest';
import { icicleEdge } from '@/lib/icicles';

describe('icicleEdge', () => {
  const edge = icicleEdge();

  it('йде зліва направо через увесь край', () => {
    expect(edge[0][0]).toBe(0);
    expect(edge[edge.length - 1][0]).toBeCloseTo(1);
    for (let i = 1; i < edge.length; i++) expect(edge[i][0]).toBeGreaterThan(edge[i - 1][0]);
  });

  it('має 14 вістер, і жодне не виходить за межі', () => {
    const tips = edge.filter(([, y], i) => y > (edge[i - 1]?.[1] ?? 1) && y > (edge[i + 1]?.[1] ?? 1));
    expect(tips).toHaveLength(14);
    for (const [, y] of edge) {
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(1);
    }
  });
});
