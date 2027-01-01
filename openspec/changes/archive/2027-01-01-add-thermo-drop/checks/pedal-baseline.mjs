// Еталон педалі: чи не змінився вигляд /pedal, її вікна замовлення й екрана подяки?
//
// Запуск (потрібні Chrome і глобальний playwright, близько хвилини):
//   node openspec/changes/add-thermo-drop/checks/pedal-baseline.mjs capture   зняти еталон у ../.work/pedal-before/
//   node openspec/changes/add-thermo-drop/checks/pedal-baseline.mjs compare   зняти ще раз у ../.work/pedal-after/ і порівняти
// Коди виходу: 0 - збіг (або еталон знято), 1 - є різниця, 2 - знімки зняти не вдалося.
// Наявний еталон capture не перезаписує без --force: інакше зміни стали б «еталоном».
//
// Скрипт щоразу сам збирає проєкт і піднімає next start, щоб не порівнювати стару
// збірку. База, Telegram і ключ оплати підмінені (перекривають .env), відповіді API
// й платіжний віджет фальшиві, зовнішні хости заблоковані.
import { createRequire } from 'node:module';
import { execSync, spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const beforeDir = path.resolve(here, '../.work/pedal-before');
const afterDir = path.resolve(here, '../.work/pedal-after');

const SAFE_ENV = {
  MONGODB_URI: 'mongodb://127.0.0.1:1',
  TELEGRAM_BOT_TOKEN: 'test',
  TELEGRAM_CHAT_ID: 'test',
  WAYFORPAY_SECRET_KEY: 'test',
};

const VIEWPORTS = [
  { name: '1440x900', viewport: { width: 1440, height: 900 } },
  { name: '390x844', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
];

const API_STUBS = {
  '/api/stock': { status: 200, json: { STANDARD: true } },
  '/api/checkout': { status: 503, json: { error: 'intercepted' } },
  '/api/novaposhta': { status: 200, json: { items: [] } },
  '/api/order-status': { status: 200, json: { status: 'unknown' } },
};

const [mode, flag] = process.argv.slice(2);
if (mode !== 'capture' && mode !== 'compare') {
  console.error('Використання: node pedal-baseline.mjs <capture [--force] | compare>');
  process.exit(2);
}
const pngs = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.png')) : []);
if (mode === 'capture' && pngs(beforeDir).length && flag !== '--force') {
  console.error(`Еталон уже є в ${beforeDir}. Перезняти: capture --force`);
  process.exit(2);
}
if (mode === 'compare' && !pngs(beforeDir).length) {
  console.error(`Немає еталона в ${beforeDir}. Спершу: capture`);
  process.exit(2);
}

const nextBin = path.join(root, 'node_modules/next/dist/bin/next');
const env = { ...process.env, ...SAFE_ENV };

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

async function startServer() {
  const build = spawnSync(process.execPath, [nextBin, 'build'], { cwd: root, env, encoding: 'utf8' });
  if (build.status !== 0) throw new Error(`next build впав:\n${build.stdout}\n${build.stderr}`);

  const port = await freePort();
  const server = spawn(process.execPath, [nextBin, 'start', '-H', '127.0.0.1', '-p', String(port)], {
    cwd: root,
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  // Хвіст stderr пояснить невдалий старт; читати треба весь час, інакше сервер упреться в повний буфер.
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

/**
 * Чекає картинки, шрифти й кінець анімацій. Анімації чекаємо самі: вікно
 * замовлення виїжджає навіть із reduced motion, а самого animations: 'disabled'
 * у screenshot не вистачало - знімок ловив панель на півдорозі.
 */
const settle = (page) =>
  page.evaluate(async () => {
    for (const img of document.images) img.loading = 'eager';
    await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
    await document.fonts.ready;
    const finite = document.getAnimations().filter((a) => a.effect.getComputedTiming().endTime !== Infinity);
    await Promise.all(finite.map((a) => a.finished.catch(() => {})));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });

/** Чиста вкладка з фальшивими API та віджетом; інші хости заблоковані. */
async function openPage(browser, base, options) {
  const context = await browser.newContext({
    ...options,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    locale: 'uk-UA',
    timezoneId: 'Europe/Kyiv',
    serviceWorkers: 'block',
  });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    const stub = API_STUBS[url.pathname];
    return stub ? route.fulfill(stub) : route.continue();
  });
  await context.addInitScript(() => {
    window.Wayforpay = class {
      run(params) {
        (window.__wayforpay ||= []).push(params);
      }
    };
  });
  return context.newPage();
}

async function shoot(browser, base) {
  const shots = new Map();
  for (const { name, ...options } of VIEWPORTS) {
    let page = await openPage(browser, base, options);
    const snap = async (label, extra) => {
      await settle(page);
      shots.set(`${label}-${name}.png`, await page.screenshot({ animations: 'disabled', caret: 'hide', ...extra }));
    };

    await page.goto(`${base}/pedal`, { waitUntil: 'networkidle' });
    await snap('page-top');
    await snap('page-full', { fullPage: true });

    // Друга «Забрати» - липка: вона на першому екрані, тож сторінка під вікном не зсувається.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.getByRole('button', { name: 'Забрати' }).last().click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    await page.mouse.move(0, 0);
    await page.waitForLoadState('networkidle');
    // Вікно вище за екран: знімаємо його частинами згори донизу.
    for (let part = 1; ; part++) {
      await snap(`order-${part}`);
      const moved = await dialog.evaluate((el) => {
        const box = [...el.querySelectorAll('*')].find(
          (n) => n.scrollHeight > n.clientHeight && /auto|scroll/.test(getComputedStyle(n).overflowY),
        );
        if (!box) return false;
        const from = box.scrollTop;
        box.scrollTo({ top: from + box.clientHeight, behavior: 'instant' });
        return box.scrollTop > from;
      });
      if (!moved) break;
    }

    await page.context().close();

    // Окрема чиста вкладка: після сторінки педалі те саме тло вже декодоване,
    // і браузер малював його трохи інакше від запуску до запуску.
    page = await openPage(browser, base, options);
    await page.goto(`${base}/pedal?paid=1`, { waitUntil: 'networkidle' });
    await page.getByText('Дякуємо').waitFor();
    await snap('thanks');
    await page.context().close();
  }
  return shots;
}

function write(dir, shots) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [file, png] of shots) writeFileSync(path.join(dir, file), png);
}

/** null - пікселі однакові; інакше опис різниці. */
async function difference(sharp, a, b) {
  const raw = (file) => sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const [x, y] = await Promise.all([raw(a), raw(b)]);
  if (x.info.width !== y.info.width || x.info.height !== y.info.height) {
    return `розмір ${x.info.width}x${x.info.height} → ${y.info.width}x${y.info.height}`;
  }
  let count = 0;
  let [left, top, right, bottom] = [Infinity, Infinity, 0, 0];
  for (let i = 0; i < x.data.length; i += 4) {
    if (x.data.readUInt32LE(i) === y.data.readUInt32LE(i)) continue;
    const px = (i / 4) % x.info.width;
    const py = Math.floor(i / 4 / x.info.width);
    count++;
    left = Math.min(left, px);
    top = Math.min(top, py);
    right = Math.max(right, px);
    bottom = Math.max(bottom, py);
  }
  return count ? `${count} пікс. в області (${left},${top})-(${right},${bottom})` : null;
}

async function main() {
  const { chromium } = loadPlaywright();
  const { server, base } = await startServer();
  let shots;
  try {
    // Без GPU растеризація не залежить від драйвера відеокарти.
    const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu'] });
    try {
      shots = await shoot(browser, base);
    } finally {
      await browser.close();
    }
  } finally {
    server.kill();
  }

  if (mode === 'capture') {
    write(beforeDir, shots);
    console.log(`Еталон: ${shots.size} знімків у ${beforeDir}`);
    return 0;
  }

  write(afterDir, shots);
  const sharp = createRequire(path.join(root, 'package.json'))('sharp');
  const names = [...new Set([...pngs(beforeDir), ...shots.keys()])].sort();
  let failed = 0;
  for (const file of names) {
    const a = path.join(beforeDir, file);
    const b = path.join(afterDir, file);
    const diff = !existsSync(a) ? 'немає в еталоні' : !existsSync(b) ? 'немає серед нових' : await difference(sharp, a, b);
    if (diff) failed++;
    console.log(`${diff ? 'РІЗНИЦЯ' : 'збіг   '} ${file}${diff ? `: ${diff}` : ''}`);
  }
  console.log(failed ? `Відрізняються: ${failed} з ${names.length}. Нові знімки: ${afterDir}` : `Усі ${names.length} знімків збігаються.`);
  return failed ? 1 : 0;
}

process.exit(
  await main().catch((err) => {
    console.error(err);
    return 2;
  }),
);
