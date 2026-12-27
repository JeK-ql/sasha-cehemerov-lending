import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getDb } from '@/lib/mongo';
import { allowRequest, setName } from '@/lib/game';
import { PUT } from './route';

vi.mock('@/lib/mongo', () => ({ getDb: vi.fn() }));
vi.mock('@/lib/game', async (original) => ({
  ...(await original<typeof import('@/lib/game')>()),
  allowRequest: vi.fn(),
  setName: vi.fn(),
}));

const playerId = 'a'.repeat(32);
const put = async (body: unknown) => {
  const res = await PUT(
    new NextRequest('http://localhost/api/game/board', { method: 'PUT', body: JSON.stringify(body) }),
  );
  return { status: res.status, body: await res.json() };
};

describe('PUT /api/game/board', () => {
  beforeEach(() => {
    vi.mocked(getDb).mockReset().mockResolvedValue({} as never);
    vi.mocked(allowRequest).mockReset().mockResolvedValue(true);
    vi.mocked(setName).mockReset().mockResolvedValue('saved');
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('повертає очищений нік', async () => {
    expect(await put({ playerId, name: ' Саша ' })).toEqual({ status: 200, body: { name: 'Саша' } });
  });

  it('зайнятий нік — 409', async () => {
    vi.mocked(setName).mockResolvedValue('taken');
    expect((await put({ playerId, name: 'Саша' })).status).toBe(409);
  });

  it('поганий нік до бази не доходить', async () => {
    expect((await put({ playerId, name: 'x' })).status).toBe(422);
    expect(setName).not.toHaveBeenCalled();
  });

  it('чужий формат гравця — 400', async () => {
    expect((await put({ playerId: { $ne: null }, name: 'Саша' })).status).toBe(400);
  });

  it('ліміт — 429, збій бази — 503', async () => {
    vi.mocked(allowRequest).mockResolvedValue(false);
    expect((await put({ playerId, name: 'Саша' })).status).toBe(429);
    vi.mocked(getDb).mockRejectedValue(new Error('db down'));
    expect((await put({ playerId, name: 'Саша' })).status).toBe(503);
  });
});
