import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { getDb } from '@/lib/mongo';
import { allowRequest, finishRun } from '@/lib/game';
import { PUT } from './route';

vi.mock('@/lib/mongo', () => ({ getDb: vi.fn() }));
vi.mock('@/lib/game', async (original) => ({
  ...(await original<typeof import('@/lib/game')>()),
  allowRequest: vi.fn(),
  finishRun: vi.fn(),
}));

const run = {
  playerId: 'a'.repeat(32),
  runId: '3f2b8c1e-5d47-4a9b-8e21-0c6d7f9a1b34',
  result: { bosses: 3, eggs: 12, pedals: 2, seconds: 90 },
};
const put = async (body: unknown) =>
  (
    await PUT(new NextRequest('http://localhost/api/game/run', { method: 'PUT', body: JSON.stringify(body) }))
  ).status;

describe('PUT /api/game/run', () => {
  beforeEach(() => {
    vi.mocked(getDb).mockReset().mockResolvedValue({} as never);
    vi.mocked(allowRequest).mockReset().mockResolvedValue(true);
    vi.mocked(finishRun).mockReset().mockResolvedValue('saved');
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('збережений забіг — 200, невідомий — 404, неможливий — 422', async () => {
    expect(await put(run)).toBe(200);
    vi.mocked(finishRun).mockResolvedValue('unknown');
    expect(await put(run)).toBe(404);
    vi.mocked(finishRun).mockResolvedValue('invalid');
    expect(await put(run)).toBe(422);
  });

  it('чужий формат гравця чи результату — 400, до бази не доходить', async () => {
    expect(await put({ ...run, playerId: { $ne: null } })).toBe(400);
    expect(await put({ ...run, result: { ...run.result, eggs: -1 } })).toBe(400);
    expect(finishRun).not.toHaveBeenCalled();
  });

  it('ліміт — 429, збій бази — 503', async () => {
    vi.mocked(allowRequest).mockResolvedValue(false);
    expect(await put(run)).toBe(429);
    vi.mocked(getDb).mockRejectedValue(new Error('db down'));
    expect(await put(run)).toBe(503);
  });
});
