// Таблиця лідерів і вхід — сервіс CheddaBoards (docs.cheddaboards.com), спільні
// з іншими версіями гри. Розмітка — #board в index.html.
import { startStats, finishStats, oldName } from './stats.js';

const API = 'https://api.cheddaboards.com';
const GAME = 'artyst-run';
// Клієнтський ключ гри: він публічний, його бачить кожен браузер.
const API_KEY = 'cb_artyst-run_e026f294c0c6f548c7e91d5995457985';
const BOARD = `/games/${GAME}/scoreboards/all-time`;
const KEY = 'artyst-chedda';
const POLL_MS = 5000;

const box = document.getElementById('board');
const $ = (selector) => box.querySelector(selector);

const newId = () =>
  `dev_${Math.floor(Date.now() / 1000)}_${crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0')}`;

// id — гравець без входу, session — після входу через Google/Apple,
// queue — результати, які ще не дійшли до сервісу.
const state = { id: newId(), session: null, name: oldName, queue: [] };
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

/** Очки й час одним числом: за рівних очок вище той, хто протримався довше. */
const packScore = (points, seconds) => points * 1e4 + Math.min(9999, Math.floor(seconds));

/** Помилка несе status; retry — варто повторити пізніше (мережа, ліміт, збій). */
async function api(method, path, body, session = state.session) {
  let res, data;
  try {
    res = await fetch(API + path, {
      method,
      body: body && JSON.stringify(body),
      headers: {
        'Content-Type': 'application/json',
        'X-Game-ID': GAME,
        ...(session ? { 'X-Session-Token': session } : { 'X-API-Key': API_KEY }),
      },
      signal: AbortSignal.timeout(15e3),
    });
    data = await res.json();
  } catch {
    throw Object.assign(new Error('offline'), { retry: true });
  }
  if (data.ok) return data.data;
  if (session && session === state.session && (res.status === 401 || res.status === 403)) {
    state.session = null;
    persist();
  }
  throw Object.assign(new Error(data.error), {
    status: res.status,
    retry: res.status === 429 || res.status >= 500 || /wait/i.test(data.error),
  });
}

/* ---------- забіг ---------- */

/** Квиток забігу. Без зв'язку частини порожні: грати це не заважає. */
export async function startRun() {
  const { id, session } = state;
  const [runId, play] = await Promise.all([
    startStats(),
    api('POST', '/play-sessions/start', { gameId: GAME, playerId: id }).then(
      (data) => ({ token: data.ok, id, signed: !!session }),
      () => null,
    ),
  ]);
  return { runId, play };
}

export function finishRun(ticket, result, points) {
  if (!ticket) return;
  finishStats(ticket.runId, result);
  if (!ticket.play) return;
  state.queue.push({ play: ticket.play, score: packScore(points, result.seconds) });
  persist();
  flush();
}

/** Переносить результати гравця без входу в його акаунт. */
const mergeInto = (deviceId) =>
  api('POST', '/migrate-account', { deviceId }).catch((err) => {
    if (err.retry) throw err;
  });

let flushing = null;
const flush = () =>
  (flushing ??= (async () => {
    while (state.queue.length) {
      const item = state.queue[0];
      const { token, id, signed } = item.play;
      const session = signed ? state.session : null;
      try {
        await api(
          'POST',
          '/scores',
          { playerId: id, gameId: GAME, score: item.score, streak: 0, playSessionToken: token },
          session,
        );
        api('POST', '/play-sessions/end', { playSessionToken: token }, session).catch(() => {});
        if (!signed && state.session) await mergeInto(id);
      } catch (err) {
        if (err.retry) return;
        console.warn('board', err.message);
      }
      state.queue = state.queue.filter((q) => q !== item);
      persist();
      // Сервіс приймає один результат на 2 секунди.
      if (state.queue.length) await new Promise((done) => setTimeout(done, 2200));
    }
  })().finally(() => {
    flushing = null;
  }));
flush();

/* ---------- гравець ---------- */

async function saveName(name) {
  const path = state.session ? '/profile/display-name' : `/players/${state.id}/display-name`;
  state.name = (await api('PUT', path, { displayName: name })).displayName ?? name;
  persist();
}

/** Рядок самого гравця або null, якщо він ще не грав. */
async function loadMe() {
  let profile;
  try {
    profile = await api('GET', state.session ? '/auth/profile' : `/players/${state.id}/profile`);
  } catch (err) {
    if (err.retry) throw err;
    return null;
  }
  if (profile.displayName) {
    state.name = profile.displayName;
    persist();
  } else if (state.name) {
    await saveName(state.name).catch(() => {});
  }
  const score = profile.gameProfile?.score;
  return score ? { nickname: profile.nickname, displayName: state.name || undefined, score } : null;
}

const loadRank = async () =>
  (await api('GET', state.session ? `${BOARD}/rank` : `/players/${state.id}/rank?sort=score`)).rank;

/** Сервіс віддає таблицю з кешу, тому свій свіжий результат вставляємо самі. */
function withMe(entries, me) {
  const rows = entries.filter((row) => row.nickname !== me?.nickname);
  if (me && (entries.length < 100 || me.score > entries.at(-1).score)) rows.push({ ...me, me: true });
  return rows
    .sort((a, b) => b.score - a.score)
    .slice(0, 100)
    .map((row, i) => ({ ...row, rank: i + 1 }));
}

/* ---------- екран ---------- */
let text = (key) => key;
let opened = 0; // відповідь, що прийшла після закриття екрана, відкидаємо

const el = (tag, className, content = '') =>
  Object.assign(document.createElement(tag), { className, textContent: content });
const cells = (row) => [
  el('b', 'name', row.displayName ?? row.nickname),
  el('i', 'time', clock(row.score % 1e4)),
  el('b', 'points', Math.floor(row.score / 1e4).toLocaleString('uk')),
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
  own.hidden = !me?.rank;
  if (me?.rank) own.replaceChildren(el('b', 'rank', me.rank), ...cells(me));
}

function renderAccount() {
  $('input').value = state.name;
  $('.login').textContent = text(state.session ? 'logout' : 'login');
}

async function load() {
  const session = opened;
  const note = $('.note');
  note.textContent = '…';
  note.onclick = null;
  try {
    await flush();
    const [board, me] = await Promise.all([api('GET', `${BOARD}?limit=100`, undefined, null), loadMe()]);
    const top = withMe(board.entries, me);
    if (me && !top.some((row) => row.me)) me.rank = await loadRank();
    if (session !== opened) return;
    render(top, me);
    note.textContent = top.length ? '' : text('first');
  } catch (err) {
    if (session !== opened) return;
    console.warn('board', err.message);
    note.textContent = `${text('offline')} ↻`;
    note.onclick = load;
  }
  renderAccount();
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('input');
  const hint = $('.hint');
  input.blur();
  hint.textContent = '…';
  try {
    await saveName(input.value.trim());
    hint.textContent = '✓';
    await load();
  } catch (err) {
    hint.textContent = text(err.retry ? 'offline' : 'badName');
  }
});
// Літери ніка не мають керувати грою під таблицею.
box.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') e.stopPropagation();
});

/* ---------- вхід за кодом ---------- */
let pollTimer;
let attempt = 0; // відповідь на попередній код відкидаємо

/** Показує код і QR та чекає, поки гравець увійде на cheddaboards.com/link. */
async function openLogin() {
  const mine = ++attempt;
  const closed = () => mine !== attempt;
  clearTimeout(pollTimer);
  $('.link').hidden = false;
  $('.qr').hidden = $('.open').hidden = true;
  $('.code').textContent = '…';
  const fail = (err) => {
    if (closed()) return;
    console.warn('board', err.message);
    $('.code').textContent = text('offline');
  };
  try {
    const code = await api('POST', '/auth/device/code', { gameId: GAME }, null);
    if (closed()) return;
    const url = code.verification_url_complete ?? code.verification_url;
    if (!url.startsWith('https://cheddaboards.com/') || !code.qr_data_url.startsWith('data:image/')) {
      throw new Error('bad link');
    }
    $('.qr').src = code.qr_data_url;
    $('.open').href = url;
    $('.code').textContent = code.user_code;
    $('.qr').hidden = $('.open').hidden = false;

    const expires = Date.now() + (code.expires_in ?? 300) * 1000;
    const poll = async () => {
      if (closed()) return;
      if (Date.now() > expires) return openLogin();
      try {
        const { sessionId } = await api('POST', '/auth/device/token', { device_code: code.device_code }, null);
        state.session = sessionId;
        persist();
        await mergeInto(state.id).catch(() => {});
        if (closed()) return;
        closeLogin();
        load();
      } catch (err) {
        if (err.status === 428 || err.retry) pollTimer = setTimeout(poll, POLL_MS);
        else fail(err);
      }
    };
    pollTimer = setTimeout(poll, POLL_MS);
  } catch (err) {
    fail(err);
  }
}

function closeLogin() {
  attempt++;
  clearTimeout(pollTimer);
  $('.link').hidden = true;
}

$('.login').addEventListener('click', () => {
  if (!state.session) return openLogin();
  Object.assign(state, { session: null, name: '', id: newId() });
  persist();
  load();
});
$('.link .x').addEventListener('click', closeLogin);

export function openBoard(translate, onBack) {
  text = translate;
  opened++;
  for (const node of box.querySelectorAll('[data-t]')) node.textContent = text(node.dataset.t);
  $('input').placeholder = text('name');
  $('.back').onclick = onBack;
  $('.hint').textContent = '';
  render([], null);
  renderAccount();
  box.hidden = false;
  load();
}

export function closeBoard() {
  opened++;
  closeLogin();
  box.hidden = true;
}
