// Таблиця лідерів: розмітка #board в index.html, дані — /api/game/* (lib/game.ts).
const KEY = 'artyst-board';
const box = document.getElementById('board');
const $ = (selector) => box.querySelector(selector);

const newId = () =>
  [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

// id — секрет гравця, queue — закінчені забіги, які ще не дійшли до сервера.
const state = { id: newId(), name: '', queue: [] };
try {
  Object.assign(state, JSON.parse(localStorage.getItem(KEY)));
} catch {}
const persist = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
};
persist();

export const clock = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Помилка несе status; retry — варто повторити пізніше (мережа або збій сервера). */
async function api(method, path, body) {
  let res, data;
  try {
    res = await fetch(`/api/game/${path}`, {
      method,
      body: body && JSON.stringify({ playerId: state.id, ...body }),
      headers: { 'Content-Type': 'application/json', 'X-Player': state.id },
      signal: AbortSignal.timeout(15e3),
    });
    data = await res.json();
  } catch {
    throw Object.assign(new Error('offline'), { retry: true });
  }
  if (res.ok) return data;
  throw Object.assign(new Error(data.error ?? data.outcome), {
    status: res.status,
    retry: res.status === 429 || res.status >= 500,
  });
}

/** Квиток забігу або null, якщо немає зв'язку: грати це не заважає. */
export const startRun = () =>
  api('POST', 'run', {}).then(
    (data) => data.runId,
    () => null,
  );

export function finishRun(runId, result) {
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
        await api('PUT', 'run', item);
      } catch (err) {
        if (err.retry) return;
        console.warn('board', err.message);
      }
      state.queue = state.queue.filter((q) => q !== item);
      persist();
    }
  })().finally(() => {
    flushing = null;
  }));
flush();

/* ---------- екран ---------- */
let text = (key) => key;
let opened = 0; // відповідь, що прийшла після закриття екрана, відкидаємо

const el = (tag, className, content = '') =>
  Object.assign(document.createElement(tag), { className, textContent: content });
const cells = (row) => [
  el('b', 'name', row.name),
  el('i', 'time', clock(row.seconds)),
  el('b', 'points', row.points.toLocaleString('uk')),
];

function render(top, me) {
  $('.top').replaceChildren(
    ...top.slice(0, 3).map((row) => {
      const place = el('div', `p${row.rank}${row.me ? ' me' : ''}`);
      const disc = el('span', 'disc');
      disc.append(el('b', '', row.rank));
      place.append(disc, ...cells(row));
      return place;
    }),
  );
  $('.list').replaceChildren(
    ...top.slice(3).map((row) => {
      const li = el('li', row.me ? 'me' : '');
      li.append(el('b', 'rank', row.rank), ...cells(row));
      return li;
    }),
  );
  $('.list .me')?.scrollIntoView({ block: 'center' });
  const own = $('.own');
  own.hidden = !me || top.some((row) => row.me);
  if (!own.hidden) own.replaceChildren(el('b', 'rank', me.rank), ...cells(me));
}

async function load() {
  const session = opened;
  const note = $('.note');
  note.textContent = '…';
  note.onclick = null;
  try {
    await flush();
    const { top, me } = await api('GET', 'board');
    if (session !== opened) return;
    render(top, me);
    note.textContent = top.length ? '' : text('first');
  } catch (err) {
    if (session !== opened) return;
    console.warn('board', err.message);
    note.textContent = `${text('offline')} ↻`;
    note.onclick = load;
  }
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('input');
  const hint = $('.hint');
  input.blur();
  hint.textContent = '…';
  try {
    state.name = (await api('PUT', 'board', { name: input.value })).name;
    persist();
    input.value = state.name;
    hint.textContent = '✓';
    await load();
  } catch (err) {
    hint.textContent = text(err.status === 409 ? 'taken' : err.status === 422 ? 'badName' : 'offline');
  }
});
// Літери ніка не мають керувати грою під таблицею.
box.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') e.stopPropagation();
});

export function openBoard(translate, onBack) {
  text = translate;
  opened++;
  for (const node of box.querySelectorAll('[data-t]')) node.textContent = text(node.dataset.t);
  $('input').placeholder = text('name');
  $('input').value = state.name;
  $('.back').onclick = onBack;
  $('.hint').textContent = '';
  render([], null);
  box.hidden = false;
  load();
}

export function closeBoard() {
  opened++;
  box.hidden = true;
}
