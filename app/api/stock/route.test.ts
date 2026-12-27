import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getDb } from '@/lib/mongo';
import { fakeDb } from '@/lib/__tests__/helpers/fakeMongo';
import { GET } from './route';

vi.mock('@/lib/mongo', () => ({ getDb: vi.fn() }));

const stock = async (query: string) => {
  const res = await GET(new NextRequest(`http://localhost/api/stock${query}`));
  return { status: res.status, body: await res.json() };
};

const ALL_DROP01_SOLD_OUT = {
  МАЛЕНЬКИЙ: false,
  СЕРЕДНІЙ: false,
  ВЕЛИКИЙ: false,
  МАШИНА: false,
};

describe('GET /api/stock', () => {
  beforeEach(() => {
    vi.mocked(getDb).mockReset().mockRejectedValue(new Error('db down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['?product=DROP01', ''])(
    'знятий з продажу DROP01 (%j) — усе false навіть без бази',
    async (query) => {
      const res = await stock(query);

      expect(res.status).toBe(200);
      expect(res.body).toEqual(ALL_DROP01_SOLD_OUT);
      expect(getDb).not.toHaveBeenCalled();
    },
  );

  it('DROP02 — є/нема по кожному варіанту, без цифр', async () => {
    vi.mocked(getDb).mockResolvedValue(
      fakeDb(
        [{ _id: 'DROP02', stock: { TEE_M: 4, TEE_L: 0, TEE_XL: 1, LONG_M: 12, LONG_L: 2, LONG_XL: 0 } }],
        [],
      ),
    );

    expect((await stock('?product=DROP02')).body).toEqual({
      TEE_M: true,
      TEE_L: false,
      TEE_XL: true,
      LONG_M: true,
      LONG_L: true,
      LONG_XL: false,
    });
  });

  it('товар у продажу при недоступній базі — усе в наявності', async () => {
    expect((await stock('?product=PEDAL01')).body).toEqual({ STANDARD: true });
  });

  it('невідомий товар — 400', async () => {
    expect((await stock('?product=НЕМАЄ')).status).toBe(400);
  });
});
