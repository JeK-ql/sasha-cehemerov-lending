// Статистика забігів у нашій базі: /api/game/run (lib/game.ts).
const KEY = 'artyst-board';

const newId = () =>
  [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

// queue — закінчені забіги, які ще не дійшли до сервера.
const state = { id: newId(), queue: [] };
try {
  Object.assign(state, JSON.parse(localStorage.getItem(KEY)));
} catch {}
const persist = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
};
persist();

/** Нік із часів, коли таблиця була в нас: його підхоплює board.js. */
export const oldName = state.name ?? '';

/** Помилка з retry — варто повторити пізніше (мережа або збій сервера). */
async function api(method, body) {
  let res, data;
  try {
    res = await fetch('/api/game/run', {
      method,
      body: JSON.stringify({ playerId: state.id, ...body }),
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15e3),
    });
    data = await res.json();
  } catch {
    throw Object.assign(new Error('offline'), { retry: true });
  }
  if (res.ok) return data;
  throw Object.assign(new Error(data.error ?? data.outcome), {
    retry: res.status === 429 || res.status >= 500,
  });
}

/** Номер забігу або null, якщо немає зв'язку. */
export const startStats = () =>
  api('POST', {}).then(
    (data) => data.runId,
    () => null,
  );

export function finishStats(runId, result) {
  if (!runId) return;
  state.queue.push({ runId, result });
  persist();
  flush();
}

let flushing = null;
const flush = () =>
  (flushing ??= (async () => {
    while (state.queue.length) {
      const item = state.queue[0];
      try {
        await api('PUT', item);
      } catch (err) {
        if (err.retry) return;
        console.warn('stats', err.message);
      }
      state.queue = state.queue.filter((q) => q !== item);
      persist();
    }
  })().finally(() => {
    flushing = null;
  }));
flush();
