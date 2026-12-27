// Головна з двома відео у справжньому браузері: чотири розміри, один жест - один
// екран, футер і дорога назад, кнопка кожної речі, знижка й без неї, розпродана
// річ, перетини наліпки, стрілки й кнопки, пауза відео, якорі, зменшений рух.
//
// Запуск (потрібні Chrome і глобальний playwright, близько хвилини):
//   node openspec/changes/add-thermo-drop/checks/home.mjs              усі групи
//   node openspec/changes/add-thermo-drop/checks/home.mjs sizes clock  лише названі
// Коди виходу: 0 - усе збіглося, 1 - є провали, 2 - перевірку запустити не вдалося.
//
// Скрипт щоразу сам збирає проєкт і піднімає два next start з різним годинником:
// під час знижки й після неї, тому результат не залежить від сьогоднішньої дати.
// База, Telegram і ключ оплати підмінені (перекривають .env), відповіді API й
// платіжний віджет фальшиві, зовнішні хости заблоковані.
import { createRequire } from 'node:module';
import { execSync, spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const nextBin = path.join(root, 'node_modules/next/dist/bin/next');

const env = {
  ...process.env,
  MONGODB_URI: 'mongodb://127.0.0.1:1',
  TELEGRAM_BOT_TOKEN: 'test',
  TELEGRAM_CHAT_ID: 'test',
  WAYFORPAY_SECRET_KEY: 'test',
};

/** Зсуває годинник сервера так, ніби зараз `iso`. */
function clockAt(iso) {
  const code = `const R=Date,d=${Date.parse(iso)}-R.now();function D(...a){if(!new.target)return new R(R.now()+d).toString();return Reflect.construct(R,a.length?a:[R.now()+d],new.target)}D.prototype=R.prototype;D.now=()=>R.now()+d;D.parse=R.parse;D.UTC=R.UTC;globalThis.Date=D;`;
  return `${process.env.NODE_OPTIONS ?? ''} --import=data:text/javascript,${encodeURIComponent(code)}`.trim();
}

function loadPlaywright() {
  const globalRoot = execSync('npm root -g').toString().trim();
  const req = createRequire(path.join(globalRoot, 'x.js'));
  for (const c of ['playwright', '@playwright/mcp/node_modules/playwright', '@playwright/mcp/node_modules/playwright-core']) {
    try {
      return req(path.join(globalRoot, c));
    } catch {
      /* шукаємо далі */
    }
  }
  throw new Error('Не знайдено глобальний playwright');
}

const freePort = () =>
  new Promise((resolve) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

async function startServer(now) {
  const port = await freePort();
  const server = spawn(process.execPath, [nextBin, 'start', '-H', '127.0.0.1', '-p', String(port)], {
    cwd: root,
    env: { ...env, NODE_OPTIONS: clockAt(now) },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let errors = '';
  server.stderr.setEncoding('utf8').on('data', (chunk) => (errors = (errors + chunk).slice(-4000)));
  const closed = new Promise((r) => server.once('close', r));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) break;
    try {
      if ((await fetch(`${base}/offer`)).ok) return { server, base };
    } catch {
      /* ще не слухає */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  server.kill();
  await closed;
  throw new Error(`next start не відповів:\n${errors}`);
}

const TEE_NAME = 'Футболка «Димна Суміш 2017»';
const LONG_NAME = 'Лонгслів «ОБожеМій»';
const SIZES = [
  { width: 390, height: 844, phone: true },
  { width: 375, height: 667, phone: true },
  // Тут під кнопкою немає місця для стрілки.
  { width: 375, height: 553, phone: true, noArrow: true },
  { width: 1440, height: 900 },
];

let browser;
let saleBase;
let afterBase;
let failed = 0;

const checker = (group) => (name, got, want) => {
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a !== b) failed++;
  console.log(`${a === b ? 'ok  ' : 'FAIL'} [${group}] ${name}: ${a}${a === b ? '' : ` (треба ${b})`}`);
};

async function pool(limit, jobs) {
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < jobs.length) await jobs[next++]();
    }),
  );
}

async function open({
  width = 390,
  height = 844,
  phone = true,
  url = '/',
  base = saleBase,
  stock = {},
  reducedMotion = 'no-preference',
  noAutoplay = false,
  clock = false,
} = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: phone,
    hasTouch: phone,
    reducedMotion,
    serviceWorkers: 'block',
  });
  context.setDefaultTimeout(60_000);
  const state = { errors: [], videos: [] };
  await context.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return route.abort();
    if (u.pathname === '/api/stock') return route.fulfill({ json: stock });
    if (u.pathname === '/api/checkout') return route.fulfill({ status: 503, json: { error: 'intercepted' } });
    if (u.pathname === '/api/order-status') return route.fulfill({ json: { status: 'unknown' } });
    if (u.pathname === '/api/novaposhta') return route.fulfill({ json: { items: [] } });
    return route.continue();
  });
  await context.addInitScript((noPlay) => {
    window.Wayforpay = class {
      run() {}
    };
    if (noPlay) {
      HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
    }
  }, noAutoplay);
  const page = await context.newPage();
  page.on('pageerror', (e) => state.errors.push(e.message));
  page.on('console', (m) => {
    // Заблоковані зовнішні хости - не помилка сторінки.
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) state.errors.push(m.text());
  });
  page.on('request', (r) => {
    if (r.url().endsWith('.mp4')) state.videos.push(new URL(r.url()).pathname);
  });
  if (clock) await page.clock.install();
  await page.goto(base + url, { waitUntil: 'networkidle' });
  return { context, page, state };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Де зупинилася сторінка, коли скрол затих. */
async function where(page) {
  await sleep(250);
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        let last = -1;
        let same = 0;
        const timer = setInterval(() => {
          same = scrollY === last ? same + 1 : 0;
          last = scrollY;
          if (same < 5) return;
          clearInterval(timer);
          const near = (a, b) => Math.abs(a - b) < 2;
          const long = document.getElementById('longsliv').getBoundingClientRect();
          const footer = document.querySelector('footer').getBoundingClientRect();
          if (near(scrollY, 0)) resolve('TEE');
          else if (near(long.top, 0)) resolve('LONG');
          else if (near(footer.bottom, innerHeight)) resolve('FOOTER');
          else resolve(`між: ${Math.round(scrollY)}`);
        }, 60);
      }),
  );
}

const jump = (page, id) =>
  page.evaluate((i) => {
    const top = i ? document.getElementById(i).getBoundingClientRect().top + scrollY : 0;
    scrollTo({ top, behavior: 'instant' });
  }, id);

/** Коробки елементів екрана; схований або відсутній - null. */
const boxes = (page, id) =>
  page.evaluate((id) => {
    const box = (el) => {
      if (!el || !el.getClientRects().length) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom };
    };
    const section = document.getElementById(id);
    const q = (s) => section.querySelector(s);
    return {
      header: box(document.querySelector('header')),
      section: box(section),
      video: box(q('video')),
      button: box(q('button')),
      sale: box(q('p')),
      sticker: box(q('a[href="/pedal"]')),
      arrow: box(q('a[href="#longsliv"]')),
      overflowX: document.documentElement.scrollWidth > innerWidth,
    };
  }, id);

const overlap = (a, b) => !!a && !!b && a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b;
const video = (page, id) =>
  page.evaluate((i) => {
    const v = document.querySelector(`#${i} video`);
    return { paused: v.paused, started: v.currentTime > 0, fit: getComputedStyle(v).objectFit };
  }, id);
const playing = (page, id) =>
  page
    .waitForFunction(
      (i) => {
        const v = document.querySelector(`#${i} video`);
        return !v.paused && v.currentTime > 0;
      },
      id,
      { timeout: 20_000 },
    )
    .then(() => true, () => false);
const stopped = (page, id) =>
  page
    .waitForFunction((i) => document.querySelector(`#${i} video`).paused, id, { timeout: 5000 })
    .then(() => true, () => false);

/** Чи стоїть кнопка з плашкою по центру позначки 75% висоти екрана. */
const centred = ({ section, button, sale }) =>
  Math.abs(((sale ?? button).y + button.b) / 2 - (section.y + section.h * 0.75)) <= 2;

/** Тисне кнопку речі й повертає порядок речей у вікні. */
async function order(page, name) {
  await page.getByRole('button', { name: new RegExp(`^Забрати\\s*: ${name}`) }).click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  const names = await dialog
    .getByRole('group', { name: /^Розмір:/ })
    .evaluateAll((all) => all.map((el) => el.getAttribute('aria-label').replace('Розмір: ', '')));
  return { names, dialog };
}

async function close(dialog) {
  await dialog.getByRole('button', { name: 'Закрити', exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
}

async function wheel(page, deltaY) {
  await page.mouse.wheel(0, deltaY);
  return where(page);
}

/** Жест тачпада: розгін і згасання інерції, події кожні 14 мс (вони синтетичні). */
async function swipe(page, ms, direction = 1) {
  await page.evaluate(
    async ({ ms, direction }) => {
      const t0 = performance.now();
      let t;
      while ((t = performance.now() - t0) < ms) {
        const force = t < 80 ? t / 80 : Math.exp(-(t - 80) / (ms / 3.5));
        const init = { deltaY: direction * Math.max(1, 90 * force), bubbles: true, cancelable: true };
        document.body.dispatchEvent(new WheelEvent('wheel', init));
        await new Promise((r) => setTimeout(r, 14));
      }
    },
    { ms, direction },
  );
  return where(page);
}

/** Чи помічник забрав подію колеса собі. */
const taken = (page, init) =>
  page.evaluate(
    (i) => !document.body.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ...i })),
    init,
  );

/**
 * Ривок пальцем: direction 1 - униз по сторінці. Типово на 60% екрана, бо
 * короткий ривок синтетичними подіями не завжди розпізнається як жест з інерцією.
 */
async function flick(context, page, direction, length = page.viewportSize().height * 0.6) {
  const cdp = await context.newCDPSession(page);
  const { width, height } = page.viewportSize();
  const x = width / 4;
  let y = height * (direction > 0 ? 0.8 : 0.2);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 0; i < 8; i++) {
    y -= (direction * length) / 8;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
    await sleep(10);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(600);
  await cdp.detach();
  return where(page);
}

// --- групи ---

async function size(ok, { width, height, phone = false, noArrow = false }) {
  const { context, page, state } = await open({ width, height, phone });
  const header = width < 768 ? 64 : 84;

  ok('перше відео грає', await playing(page, 'futbolka'), true);
  ok('друге стоїть', (await video(page, 'longsliv')).paused, true);
  ok('і ще не качається', state.videos.includes('/thermo-long.mp4'), false);

  const top = await boxes(page, 'futbolka');
  const long = await boxes(page, 'longsliv');
  ok('хедер', [top.header.y, top.header.h], [0, header]);
  ok('перший екран - усе під хедером', [top.section.y, top.section.b], [header, height]);
  ok('другий - цілий екран', long.section.h, height);
  ok('відео від краю до краю', [top.video.w, top.video.h, (await video(page, 'futbolka')).fit], [width, height - header, 'cover']);
  ok('немає горизонтального скролу', top.overflowX, false);
  ok('кнопка з плашкою на 75%', [centred(top), centred(long)], [true, true]);
  ok('і цілком на екрані', [top.sale.y >= header, top.button.b <= height], [true, true]);
  ok('плашка завширшки з кнопку', Math.round(top.sale.w - top.button.w), 0);
  ok(
    'ціни речей',
    await page.locator('section p').allTextContents(),
    ['Знижка 28.12–31.122500 грн замість 2600', 'Знижка 28.12–31.123000 грн замість 3200'],
  );
  ok(
    'кольори кнопки',
    await page.locator('#futbolka button').evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color]),
    ['rgba(8, 21, 100, 0.92)', 'rgb(255, 255, 255)'],
  );

  // Наліпка «наліплюється» з затримкою: міряємо після.
  await sleep(1600);
  const stuck = await boxes(page, 'futbolka');
  const image = await page.locator('#futbolka a[href="/pedal"] img').evaluate((el) => el.offsetWidth);
  ok('наліпка маленька', image, width < 768 ? 52 : 72);
  ok('біля самого краю внизу', [width - stuck.sticker.r <= 10, height - stuck.sticker.b <= 14], [true, true]);
  ok('під палець не менша за 44', Math.min(stuck.sticker.w, stuck.sticker.h) >= 44, true);
  ok('не торкається кнопки', overlap(stuck.sticker, stuck.button), false);

  if (noArrow) {
    ok('стрілки на низькому телефоні немає', stuck.arrow, null);
  } else {
    await page.locator('a[href="#longsliv"][data-visible="true"]').waitFor();
    const { arrow, button, sticker, section } = await boxes(page, 'futbolka');
    // Стрілка погойдується на 10px униз.
    const swing = { ...arrow, b: arrow.b + 10 };
    ok('стрілка під кнопкою', [arrow.y > button.b, swing.b <= section.b], [true, true]);
    ok('і не торкається наліпки', overlap(swing, sticker), false);
  }

  let { names, dialog } = await order(page, TEE_NAME);
  ok('кнопка футболки: вона перша', names, [TEE_NAME, LONG_NAME]);
  const before = await page.evaluate(() => scrollY);
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.wheel(0, 300);
  await sleep(500);
  ok('під вікном сторінка не гортається', await page.evaluate(() => scrollY), before);
  await close(dialog);

  await page.mouse.move(width / 4, height / 2);
  ok('поштовх колеса - лонгслів', await wheel(page, 100), 'LONG');
  ok('там грає його відео', await playing(page, 'longsliv'), true);
  ok('а перше стоїть', await stopped(page, 'futbolka'), true);
  ({ names, dialog } = await order(page, LONG_NAME));
  ok('кнопка лонгсліва: він перший', names, [LONG_NAME, TEE_NAME]);
  await close(dialog);

  await page.mouse.move(width / 4, height / 2);
  ok('ще поштовх - футер', await wheel(page, 100), 'FOOTER');
  ok('нижче нікуди', await wheel(page, 100), 'FOOTER');
  ok('назад - лонгслів', await wheel(page, -100), 'LONG');
  ok('і знову футболка', await wheel(page, -100), 'TEE');
  ok('перше відео знову грає', await playing(page, 'futbolka'), true);
  ok('а друге стоїть', await stopped(page, 'longsliv'), true);
  ok('побачили лонгслів - стрілки більше немає', await page.locator('a[href="#longsliv"]').count(), 0);

  if (phone) {
    ok('палець: лонгслів', await flick(context, page, 1), 'LONG');
    ok('палець: футер', await flick(context, page, 1), 'FOOTER');
    // Від футера тягнемо коротше за сам футер: довшим пальцем лонгслів проїжджають.
    ok('палець назад: лонгслів', await flick(context, page, -1, 100), 'LONG');
    ok('палець назад: футболка', await flick(context, page, -1), 'TEE');
  } else {
    const press = async (key) => {
      await page.keyboard.press(key);
      return where(page);
    };
    ok('PageDown: лонгслів', await press('PageDown'), 'LONG');
    ok('PageDown: футер', await press('PageDown'), 'FOOTER');
    ok('PageUp: лонгслів', await press('PageUp'), 'LONG');
    ok('PageUp: футболка', await press('PageUp'), 'TEE');
  }

  await page.goto(`${saleBase}/offer`);
  await page.goto(`${saleBase}/#longsliv`, { waitUntil: 'networkidle' });
  ok('якір #longsliv', await where(page), 'LONG');
  await page.goto(`${saleBase}/offer`);
  await page.goto(`${saleBase}/#futbolka`, { waitUntil: 'networkidle' });
  ok('якір #futbolka', await where(page), 'TEE');

  ok('помилки', state.errors, []);
  await context.close();
}

const groups = {
  async sizes(ok) {
    await pool(
      2,
      SIZES.map((s) => () => size((name, ...rest) => ok(`${s.width}×${s.height} ${name}`, ...rest), s)),
    );
  },

  /** Ритм стрілки за фальшивим годинником і перехід за нею. */
  async clock(ok) {
    const { context, page, state } = await open({ clock: true });
    const arrow = page.getByRole('link', { name: 'До лонгсліва' });
    const shown = () => arrow.getAttribute('data-visible');
    // Будь-яка дія починає відлік знову.
    await page.keyboard.press('Shift');
    const rhythm = [];
    for (const ms of [1500, 1000, 3000, 1000, 5000, 1000]) {
      await page.clock.runFor(ms);
      rhythm.push(await shown());
    }
    ok('1.5 с, 2.5, 5.5, 6.5, 11.5, 12.5', rhythm, ['false', 'true', 'true', 'false', 'false', 'true']);
    await page.keyboard.press('Shift');
    await page.clock.runFor(100);
    ok('дія ховає', await shown(), 'false');
    await arrow.focus();
    // Проявлення і плавний скрол ідуть справжнім часом, а не фальшивим.
    ok(
      'під фокусом видно',
      await page
        .locator('a[href="#longsliv"]')
        .evaluate(async (el) => {
          await Promise.all(el.getAnimations().map((a) => a.finished));
          return getComputedStyle(el).opacity;
        }),
      '1',
    );
    await page.keyboard.press('Enter');
    await sleep(1200);
    ok('веде до лонгсліва', await page.evaluate(() => Math.round(document.getElementById('longsliv').getBoundingClientRect().top)), 0);
    ok('помилки', state.errors, []);
    await context.close();
  },

  async touchpad(ok) {
    const { context, page, state } = await open({ width: 1440, height: 900, phone: false });
    ok('жест 1500 мс - один екран', await swipe(page, 1500), 'LONG');
    await jump(page);
    ok('жест 2500 мс - теж один', await swipe(page, 2500), 'LONG');
    ok('і назад один', await swipe(page, 1500, -1), 'TEE');
    ok('масштабування з Ctrl не чіпає', await taken(page, { deltaY: 100, ctrlKey: true }), false);
    ok('горизонтальний рух не чіпає', await taken(page, { deltaX: 100, deltaY: 20 }), false);
    ok('звичайне колесо забирає', await taken(page, { deltaY: 100 }), true);
    ok('помилки', state.errors, []);
    await context.close();
  },

  async quiet(ok) {
    const low = await open({ width: 844, height: 390 });
    ok(
      'низький екран: без прив’язки й помічника',
      [await low.page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType), await taken(low.page, { deltaY: 100 })],
      ['none', false],
    );
    const { button, sale, section } = await boxes(low.page, 'futbolka');
    ok('і плашка з кнопкою вміщаються', [sale.y >= section.y, button.b <= section.b], [true, true]);
    await low.context.close();

    // На /pedal прив'язка й помічник не переїжджають.
    const pedal = await open();
    await pedal.page.getByRole('link', { name: /^Тут сюрприз/ }).click();
    await pedal.page.waitForURL('**/pedal');
    await pedal.page.locator('[data-page="pedal"]').waitFor();
    await sleep(600);
    ok(
      'наліпка веде на /pedal, там без прив’язки й помічника',
      [await pedal.page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType), await taken(pedal.page, { deltaY: 100 })],
      ['none', false],
    );
    ok('і без помилок', pedal.state.errors, []);
    await pedal.context.close();

    const thanks = await open({ url: '/?paid=1' });
    await thanks.page.getByRole('dialog').waitFor();
    ok('екран подяки: помічник мовчить', await taken(thanks.page, { deltaY: 100 }), false);
    ok('помилки', thanks.state.errors, []);
    await thanks.context.close();
  },

  async still(ok) {
    for (const [label, options] of [
      ['зменшений рух', { reducedMotion: 'reduce' }],
      ['без автозапуску', { noAutoplay: true }],
    ]) {
      const { context, page, state } = await open(options);
      await sleep(1000);
      ok(`${label}: заставка`, await video(page, 'futbolka'), { paused: true, started: false, fit: 'cover' });
      await jump(page, 'longsliv');
      await sleep(500);
      ok(`${label}: і на лонгсліві`, (await video(page, 'longsliv')).paused, true);
      if (options.reducedMotion) {
        ok(`${label}: друге відео не качається`, state.videos.includes('/thermo-long.mp4'), false);
      }
      const { names, dialog } = await order(page, LONG_NAME);
      ok(`${label}: кнопка працює`, names[0], LONG_NAME);
      await close(dialog);
      await page.reload({ waitUntil: 'networkidle' });
      await jump(page);
      const arrow = page.locator('a[href="#longsliv"]');
      if (options.reducedMotion && (await arrow.count())) {
        await page.locator('a[href="#longsliv"][data-visible="true"]').waitFor();
        ok(
          `${label}: стрілка без анімації`,
          await arrow.evaluate((el) => [getComputedStyle(el).transitionDuration, getComputedStyle(el.firstElementChild).animationName]),
          ['0s', 'none'],
        );
      }
      ok(`${label}: помилки`, state.errors, []);
      await context.close();
    }
  },

  async soldout(ok) {
    const { context, page, state } = await open({ stock: { TEE_M: false, TEE_L: false, TEE_XL: false, LONG_M: false } });
    const tee = page.locator('#futbolka button');
    await page.locator('#futbolka button:disabled').waitFor();
    ok('футболка розпродана', (await tee.textContent()).startsWith('Розпродано'), true);
    ok('над нею плашки немає', await page.locator('#futbolka p').count(), 0);
    ok('кнопка й тоді на 75%', centred(await boxes(page, 'futbolka')), true);
    ok('лонгслів без одного розміру продається', await page.locator('#longsliv button').isEnabled(), true);
    ok('і з плашкою', await page.locator('#longsliv p').count(), 1);
    ok('помилки', state.errors, []);
    await context.close();
  },

  async after(ok) {
    for (const { width, height, phone = false } of [SIZES[2], SIZES[3]]) {
      const { context, page, state } = await open({ width, height, phone, base: afterBase });
      const top = await boxes(page, 'futbolka');
      ok(`${width}: після знижки плашки немає`, await page.locator('section p').count(), 0);
      ok(`${width}: кнопка на 75%`, centred(top), true);
      ok(`${width}: помилки`, state.errors, []);
      await context.close();
    }
  },
};

async function main() {
  const only = process.argv.slice(2);
  const names = only.length ? only : Object.keys(groups);
  const unknown = names.filter((n) => !groups[n]);
  if (unknown.length) throw new Error(`Немає груп: ${unknown.join(', ')}`);

  const { chromium } = loadPlaywright();
  const build = spawnSync(process.execPath, [nextBin, 'build'], { cwd: root, env, encoding: 'utf8' });
  if (build.status !== 0) throw new Error(`next build впав:\n${build.stdout}\n${build.stderr}`);
  const servers = [];
  try {
    for (const now of ['2026-12-29T12:00:00+02:00', '2027-01-02T12:00:00+02:00']) servers.push(await startServer(now));
    [saleBase, afterBase] = servers.map((s) => s.base);
    browser = await chromium.launch({ channel: 'chrome' });
    try {
      await pool(
        3,
        names.map((name) => () => {
          const ok = checker(name);
          // Обірвана група - провал, але решта доходить до кінця.
          return groups[name](ok).catch((err) => ok('група обірвалася', err.message.slice(0, 600), null));
        }),
      );
    } finally {
      await browser.close();
    }
  } finally {
    for (const { server } of servers) server.kill();
  }
  console.log(failed ? `Провалів: ${failed}` : 'Усе збіглося.');
  return failed ? 1 : 0;
}

process.exit(
  await main().catch((err) => {
    console.error(err);
    return 2;
  }),
);
