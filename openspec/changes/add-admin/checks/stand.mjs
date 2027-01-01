// Спільне для admin.mjs і cart.mjs: безпечні змінні, збірка, next start,
// браузер і друк перевірок. Сам по собі нічого не запускає.
//
// .env у корені веде на СПРАВЖНЮ базу, і Next.js читає його сам. Тому імпорт
// цього файлу одразу перекриває кожну змінну з файлів .env* у process.env:
// звідти її беруть усі процеси, які запускають скрипти.
import { createRequire } from 'node:module';
import { execSync, spawn, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const nextBin = path.join(root, 'node_modules/next/dist/bin/next');

export const PASSWORD = 'check-password';
/** Порожніх значень немає навмисно: порожнє легко сплутати з незаданим. */
const SAFE_ENV = {
  MONGODB_URI: 'mongodb://127.0.0.1:1',
  ADMIN_PASSWORD: PASSWORD,
  WAYFORPAY_MERCHANT_ACCOUNT: 'check',
  WAYFORPAY_MERCHANT_DOMAIN: 'check',
  WAYFORPAY_SECRET_KEY: 'check',
  TELEGRAM_BOT_TOKEN: 'check',
  TELEGRAM_CHAT_ID: 'check',
  NOVAPOSHTA_API_KEY: 'check',
  GOOGLE_SHEETS_CLIENT_EMAIL: 'check',
  GOOGLE_SHEETS_PRIVATE_KEY: 'check',
  GOOGLE_SHEETS_SPREADSHEET_ID: 'check',
  NEXT_PUBLIC_SITE_URL: 'https://isusneisus.com',
  NEXT_TELEMETRY_DISABLED: '1',
};
// Змінна, яку додали в .env пізніше й забули тут, теж не має потрапити на сервер.
// Беремо лише назви; значення нікуди не йдуть.
for (const file of readdirSync(root).filter((name) => name.startsWith('.env'))) {
  for (const [, name] of readFileSync(path.join(root, file), 'utf8').matchAll(/^\s*(?:export\s+)?(\w+)\s*=/gm)) {
    SAFE_ENV[name] ??= 'check';
  }
}
Object.assign(process.env, SAFE_ENV);

/** Остання перевірка перед стартом сервера: лише база на цьому комп'ютері. */
function assertLocalDb(uri) {
  if (!/^mongodb:\/\/127\.0\.0\.1:\d+(\/|$)/.test(uri)) {
    throw new Error('Адреса бази не 127.0.0.1, сервер не запущено');
  }
}

/** Сервер не дістане ні Telegram, ні інших сервісів: зʼєднання лише з цим комп'ютером. */
const BLOCKED = 'заблоковано вихід на ';
const BLOCK_OUTSIDE = `data:text/javascript,${encodeURIComponent(`
  import net from 'node:net';
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (...args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const named = typeof first === 'object' ? first.host : args[1];
    const host = typeof named === 'string' ? named : 'localhost';
    if (first?.path || ['127.0.0.1', '::1', 'localhost'].includes(host)) return connect.apply(this, args);
    console.error('${BLOCKED}' + host);
    process.nextTick(() => this.destroy(new Error('blocked')));
    return this;
  };
`)}`;

export function loadPlaywright() {
  const globalRoot = execSync('npm root -g').toString().trim();
  const req = createRequire(path.join(globalRoot, 'x.js'));
  for (const c of ['playwright', '@playwright/mcp/node_modules/playwright', '@playwright/mcp/node_modules/playwright-core']) {
    try {
      return req(path.join(globalRoot, c));
    } catch {
      /* шукаємо далі */
    }
  }
  throw new Error('Не знайдено глобальний playwright: npm i -g playwright');
}

export function build() {
  const res = spawnSync(process.execPath, [nextBin, 'build'], { cwd: root, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`next build впав:\n${res.stdout}\n${res.stderr}`);
}

/** Кеш цін на диску переживає і збірку, і сервер. */
export const clearPriceCache = () =>
  rmSync(path.join(root, '.next/cache/fetch-cache'), { recursive: true, force: true });

const freePort = () =>
  new Promise((resolve) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

/** next start готової збірки. outside() — куди сервер намагався вийти назовні. */
export async function startServer(mongoUri) {
  assertLocalDb(mongoUri);
  const port = await freePort();
  const server = spawn(
    process.execPath,
    ['--import', BLOCK_OUTSIDE, nextBin, 'start', '-H', '127.0.0.1', '-p', String(port)],
    {
      cwd: root,
      env: { ...process.env, MONGODB_URI: mongoUri },
      stdio: ['ignore', 'ignore', 'pipe'],
    },
  );
  process.once('exit', () => server.kill());
  // Читати треба весь час, інакше сервер упреться в повний буфер.
  let errors = '';
  server.stderr.setEncoding('utf8').on('data', (chunk) => (errors += chunk));
  const closed = new Promise((r) => server.once('close', r));
  const stop = async () => {
    server.kill();
    await closed;
  };
  const outside = () => [
    ...new Set([...errors.matchAll(new RegExp(`${BLOCKED}(\\S+)`, 'g'))].map((m) => m[1])),
  ];
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) break;
    try {
      if ((await fetch(`${base}/offer`)).ok) return { base, stop, outside };
    } catch {
      /* ще не слухає */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  await stop();
  throw new Error(`next start не відповів:\n${errors.slice(-4000)}`);
}

let failed = 0;

/** Перевірка з назвою групи: групи йдуть і паралельно, рядки перемішуються. */
export const checker = (group) => (name, got, want) => {
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a !== b) failed++;
  console.log(`${a === b ? 'ok  ' : 'FAIL'} [${group}] ${name}: ${a}${a === b ? '' : ` (треба ${b})`}`);
};

/** Підсумок і код виходу: 0 - усе збіглося, 1 - є провали. */
export function verdict() {
  console.log(failed ? `Провалів: ${failed}` : 'Усе збіглося.');
  return failed ? 1 : 0;
}

/**
 * Чекає (до 10 с), поки значення стане очікуваним, і віддає останнє прочитане:
 * повільна машина не дає хибних провалів, а справжній лишається видним.
 */
export async function until(read, want) {
  const deadline = Date.now() + 10_000;
  let got = await read();
  while (JSON.stringify(got) !== JSON.stringify(want) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
    got = await read();
  }
  return got;
}

/** Помилки сторінки, крім відсутніх картинок і заблокованих хостів. */
export function collectErrors(page, errors) {
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) {
      errors.push(m.text().slice(0, 300));
    }
  });
}

/** Клік мишею по місцю елемента: працює так само, як палець, і на неактивному. */
export async function tap(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

export const CONTACTS = {
  fullName: 'Тест Покупець',
  phone: '+380671234567',
  email: 't@example.com',
  deliveryMode: 'other',
  country: 'Україна',
  city: 'Київ',
  street: 'Хрещатик',
  building: '1',
  flat: '',
  zip: '01001',
};
