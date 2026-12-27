// Кошик у справжньому браузері: обидві речі у вікні замовлення, ліміт,
// недоступний розмір, відповіді 409, оплата й повернення, повторні запити наявності, нові
// ціни, дві вкладки, педаль, прохід «форма → сервер».
//
// Запуск (потрібні Chrome і глобальний playwright, близько хвилини):
//   node openspec/changes/add-thermo-drop/checks/cart.mjs            усі групи
//   node openspec/changes/add-thermo-drop/checks/cart.mjs retry tabs лише названі
// Коди виходу: 0 - усе збіглося, 1 - є провали, 2 - перевірку запустити не вдалося.
//
// Скрипт щоразу сам збирає проєкт і піднімає next start. База, Telegram і ключ
// оплати підмінені (перекривають .env), відповіді API й платіжний віджет
// фальшиві, зовнішні хости заблоковані. Лише група server пускає /api/checkout
// до справжнього маршруту з недосяжною базою.
//
// Елементи вікна замовлення шукаються за роллю й назвою в кількох помічниках
// нижче: коли вікно зміниться, міняти треба тільки їх.
import { createRequire } from 'node:module';
import { execSync, spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');

const SAFE_ENV = {
  MONGODB_URI: 'mongodb://127.0.0.1:1',
  TELEGRAM_BOT_TOKEN: 'test',
  TELEGRAM_CHAT_ID: 'test',
  WAYFORPAY_SECRET_KEY: 'test',
  // Без них справжній маршрут у групі server не дійшов би до бази.
  WAYFORPAY_MERCHANT_ACCOUNT: 'test',
  WAYFORPAY_MERCHANT_DOMAIN: 'test',
};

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

// Ціни залежать від дня запуску перевірки, тому обидва прайси вписані руками.
const ON_SALE =
  Date.now() >= Date.parse('2026-12-28T00:00:00+02:00') &&
  Date.now() < Date.parse('2027-01-01T00:00:00+02:00');
const TEE = ON_SALE ? 2500 : 2600;
const LONG = ON_SALE ? 3000 : 3200;

const EMPTY = { TEE_M: 0, TEE_L: 0, TEE_XL: 0, LONG_M: 0, LONG_L: 0, LONG_XL: 0 };
const cartWith = (part) => ({ ...EMPTY, ...part });
const CART = 'isus-cart-v1:DROP02';
const DRAFT = 'isus-checkout-draft-v2:DROP02';
const CONTACTS = {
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
const NAME_FIELD = "ІМ'Я І ПРІЗВИЩЕ";
const REF = '&ref=DROP02-1798000000000abcd';

let browser;
let base;
let failed = 0;

/** Перевірка з назвою групи: групи йдуть паралельно, рядки перемішуються. */
const checker = (group) => (name, got, want) => {
  const a = JSON.stringify(got);
  const b = JSON.stringify(want);
  if (a !== b) failed++;
  console.log(`${a === b ? 'ok  ' : 'FAIL'} [${group}] ${name}: ${a}${a === b ? '' : ` (треба ${b})`}`);
};

/** Чистий контекст із фальшивими API та віджетом. */
async function open({ stock = {}, status = 'paid', realCheckout = false } = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
  });
  // Щедро: на зайнятій машині сторінка вантажиться довго, і це не провал.
  context.setDefaultTimeout(60_000);
  const state = {
    stock,
    status,
    stockHits: 0,
    holdStock: false,
    releaseStock: null,
    checkout: null,
    posts: [],
    errors: [],
    holdNav: false,
    newPrice: null,
    rewritten: 0,
    /** Для realCheckout: чим підмінити тіло перед відправкою на сервер. */
    tamper: null,
  };
  await context.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== base) return route.abort();
    if (url.pathname === '/api/stock') {
      state.stockHits++;
      const answer = state.stock; // на мить запиту: затримана відповідь лишається старою
      if (state.holdStock) {
        state.holdStock = false;
        await new Promise((r) => (state.releaseStock = r));
      }
      return route.fulfill({ json: answer });
    }
    if (url.pathname === '/api/order-status') return route.fulfill({ json: { status: state.status } });
    if (url.pathname === '/api/novaposhta') return route.fulfill({ json: { items: [] } });
    if (url.pathname === '/api/checkout') {
      state.posts.push(request.postDataJSON());
      if (realCheckout) {
        return route.continue(
          state.tamper ? { postData: JSON.stringify(state.tamper(request.postDataJSON())) } : {},
        );
      }
      return route.fulfill(state.checkout ?? { json: { orderReference: 'DROP02-1798000000000abcd' } });
    }
    if (state.holdNav && request.isNavigationRequest()) return route.abort('aborted');
    // Переходи всередині сайту: підміняємо ціни, які «надіслав сервер».
    if (state.newPrice && url.pathname === '/' && request.headers().rsc) {
      const response = await route.fetch();
      const body = (await response.text()).replace(/"current":\d+/g, () => {
        state.rewritten++;
        return `"current":${state.newPrice}`;
      });
      return route.fulfill({ response, body });
    }
    return route.continue();
  });
  await context.addInitScript(() => {
    window.Wayforpay = class {
      run(params, approved, declined) {
        window.__pay = { params, approved, declined };
      }
    };
    // Скільки разів ця вкладка писала кошик: так видно перекидання між вкладками.
    window.__cartWrites = 0;
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('isus-cart')) window.__cartWrites++;
      return setItem.call(this, key, value);
    };
  });
  const newPage = async () => {
    const page = await context.newPage();
    page.on('pageerror', (e) => state.errors.push(e.message));
    page.on('console', (m) => {
      // Відсутні картинки, заблоковані хости й навмисний 409 — не помилки коду.
      if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) {
        state.errors.push(m.text().slice(0, 300));
      }
    });
    return page;
  };
  return { context, page: await newPage(), newPage, state };
}

// --- помічники ---

/** Задачі по кілька за раз: два десятки вкладок разом кладуть звичайну машину. */
async function pool(size, tasks) {
  const queue = [...tasks];
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (queue.length) await queue.shift()();
    }),
  );
}

/**
 * Чекає (до 10 с), поки значення стане очікуваним, і віддає останнє прочитане:
 * повільна машина не дає хибних провалів, а справжній лишається видним.
 */
async function until(read, want) {
  const deadline = Date.now() + 10_000;
  let got = await read();
  while (JSON.stringify(got) !== JSON.stringify(want) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
    got = await read();
  }
  return got;
}

const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);

/** Наповнює сховище до відкриття сторінки з кошиком. */
async function seed(page, entries) {
  await page.goto(`${base}/offer`);
  await page.evaluate((e) => {
    localStorage.clear();
    for (const [k, v] of Object.entries(e)) {
      localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
  }, entries);
}

const go = (page, url = '/') => page.goto(base + url, { waitUntil: 'networkidle' });
const settle = (page, ms = 300) => page.waitForTimeout(ms);
const dialog = (page) => page.getByRole('dialog');

async function openWindow(page) {
  await page.getByRole('button', { name: 'Забрати' }).last().click();
  await dialog(page).waitFor();
  await page.waitForLoadState('networkidle');
}

async function closeWindow(page) {
  await dialog(page).getByRole('button', { name: 'Закрити', exact: true }).click();
  await dialog(page).waitFor({ state: 'detached' });
}

const payButton = (page) => dialog(page).locator('button[type=submit]');
const payText = async (page) => (await payButton(page).innerText()).replace(/\s+/g, ' ');

/** Ярлик на кнопці великими літерами: innerText враховує text-transform. */
const sum = (total, count) => `${total} ГРН (×${count})`;
const TEE_NAME = 'Футболка «Димна Суміш 2017»';
const LONG_NAME = 'Лонгслів «ОБожеМій»';
const itemName = (key) => (key.startsWith('TEE') ? TEE_NAME : LONG_NAME);
const title = (key) => `${itemName(key)} ${key.split('_')[1]}`;
const inWindow = (page, name) => dialog(page).getByRole('button', { name, exact: true });
const plus = (page, key) => inWindow(page, `Більше: ${title(key)}`);
const minus = (page, key) => inWindow(page, `Менше: ${title(key)}`);
const add = (page, key) => plus(page, key).click();
/** Комірка розміру серед кнопок своєї речі. */
const sizeButton = (page, key) =>
  dialog(page)
    .getByRole('group', { name: `Розмір: ${itemName(key)}` })
    .getByRole('button', { name: new RegExp(`^${key.split('_')[1]}`) });
/** Обрані розміри: по рядку на кожен, хоч із «−», хоч із «Прибрати». */
const rows = (page) => dialog(page).getByRole('button', { name: /^(Менше|Прибрати):/ });
/** У якому порядку речі стоять у вікні. */
const order = (page) =>
  dialog(page)
    .getByRole('group', { name: /^Розмір:/ })
    .evaluateAll((all) => all.map((el) => el.getAttribute('aria-label').replace('Розмір: ', '')));
const alerts = (page) => dialog(page).getByRole('alert').allInnerTexts();
const blocked = (page) => payButton(page).getAttribute('aria-disabled');
const shortage = (key) =>
  `${title(key)}: такої кількості вже немає. Зменште кількість або приберіть річ. ` +
  'Якщо ви щойно скасували оплату, річ звільниться протягом 10 хвилин';
/** Рядок під кнопкою про обране, якого зараз немає. */
const leftOut = (key) => `${title(key)} зараз немає в наявності, у суму не входить`;
const PAY_FAILED = 'Не вдалося почати оплату. Спробуйте ще раз.';

/** Чи елемент цілком на екрані телефона (390×844). */
async function onScreen(locator) {
  // Вікно виїжджає навіть із reduced motion: спершу чекаємо кінця анімацій.
  await locator.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect.getComputedTiming().endTime !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  const box = await locator.boundingBox();
  return !!box && box.y >= 0 && box.y + box.height <= 844;
}
const bothOnScreen = async (page) => [
  await onScreen(dialog(page).getByRole('alert')),
  await onScreen(payButton(page)),
];

/**
 * Відкриває вікно з блока речі. Кнопок із ключем на головній ще немає, тому
 * open() провайдера дістається через внутрішнє дерево React; щойно кнопки
 * зʼявляться, тиснути треба їх.
 */
async function openFrom(page, item) {
  await page.evaluate((key) => {
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Забрати');
    let fiber = button[Object.keys(button).find((n) => n.startsWith('__reactFiber'))];
    while (fiber && !fiber.memoizedProps?.value?.open) fiber = fiber.return;
    fiber.memoizedProps.value.open(key);
  }, item);
  await dialog(page).waitFor();
  await page.waitForLoadState('networkidle');
}

async function submit(page, state) {
  const n = state.posts.length;
  await payButton(page).click();
  await page.waitForFunction(() => !!window.__pay, null, { timeout: 5000 });
  return state.posts[n];
}

/** Хвилини фальшивого годинника; після кожної даємо відповіді дійти. */
async function tick(page, minutes) {
  for (let i = 0; i < minutes; i++) {
    await page.clock.runFor(60_000);
    await page.waitForTimeout(40);
  }
  await settle(page);
}

const setVisibility = (page, value) =>
  page.evaluate((v) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
    document.dispatchEvent(new Event('visibilitychange'));
  }, value);

/** Клік мишею по місцю елемента: працює так само, як палець, і на inert. */
async function tap(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

// --- групи ---

const groups = {
  async cart(ok) {
    const { context, page, state } = await open();
    await seed(page, { [DRAFT]: { ...CONTACTS, sizes: { TEE_XL: 7, МАЛЕНЬКИЙ: 3 } } });
    await go(page);
    ok('запит наявності під час завантаження', state.stockHits, 1);
    await openWindow(page);
    ok('і ще один під час відкриття вікна', state.stockHits, 2);
    ok('обидві речі, футболка перша', await order(page), [TEE_NAME, LONG_NAME]);
    ok('розміри футболки видно без скролу', await onScreen(sizeButton(page, 'TEE_XL')), true);
    ok('нічого не вибрано', [await rows(page).count(), await payText(page)], [0, sum(0, 0)]);
    ok('кількості зі старої чернетки не читаються', await store(page, CART), EMPTY);
    ok('оплата недоступна', await blocked(page), 'true');
    ok('контакти зі старої чернетки лишаються', await page.getByLabel(NAME_FIELD).inputValue(), CONTACTS.fullName);
    const prices = await dialog(page).innerText();
    ok(
      'ціни речей',
      [/2600 грн/.test(prices), /3200 грн/.test(prices), /2500 грн/.test(prices), /3000 грн/.test(prices), /знижка 28\.12–31\.12/.test(prices)],
      [true, true, ON_SALE, ON_SALE, ON_SALE],
    );
    ok('без технічних ключів', /TEE_|LONG_/.test(prices), false);

    await sizeButton(page, 'TEE_M').click();
    await add(page, 'TEE_M');
    await sizeButton(page, 'LONG_L').click();
    ok('змішаний кошик: два рядки', await rows(page).count(), 2);
    ok('сума', await payText(page), sum(2 * TEE + LONG, 3));
    ok('чернетка без кількостей', 'sizes' in (await store(page, DRAFT)), false);
    await page.reload({ waitUntil: 'networkidle' });
    await openWindow(page);
    ok('кошик після перезавантаження', await payText(page), sum(2 * TEE + LONG, 3));
    await minus(page, 'LONG_L').click();
    ok('нуль прибирає розмір', await rows(page).count(), 1);
    await minus(page, 'TEE_M').click();
    await minus(page, 'TEE_M').click();
    ok('порожній кошик: оплата недоступна', [await payText(page), await blocked(page)], [sum(0, 0), 'true']);
    await payButton(page).click({ force: true });
    ok('і одна підказка про розмір', await dialog(page).getByText('Оберіть розмір').count(), 1);
    ok('її видно на екрані', await onScreen(dialog(page).getByText('Оберіть розмір')), true);

    await closeWindow(page);
    await openFrom(page, 'long');
    ok('з лонгсліва — він перший', await order(page), [LONG_NAME, TEE_NAME]);
    ok('і його розміри видно без скролу', await onScreen(sizeButton(page, 'LONG_XL')), true);
    ok('і теж нічого не вибрано', await rows(page).count(), 0);
    await closeWindow(page);
    await openWindow(page);
    ok('без речі — знову футболка перша', await order(page), [TEE_NAME, LONG_NAME]);
    ok('помилки', state.errors, []);
    await context.close();
  },

  async limit(ok) {
    const { context, page, state } = await open();
    await seed(page, { [CART]: { TEE_M: 5, TEE_L: 1, LONG_XL: 3, LONG_M: 1.5, NOPE: 3 } });
    await go(page);
    await openWindow(page);
    // Шість натискань в одній задачі браузера: без перемальовування між ними.
    await plus(page, 'TEE_L').evaluate((button) => {
      for (let i = 0; i < 6; i++) button.click();
    });
    const full = cartWith({ TEE_M: 5, TEE_L: 2, LONG_XL: 3 });
    ok('швидкі натискання стають на 10', await store(page, CART), full);
    await plus(page, 'TEE_M').evaluate((button) => button.click());
    ok('11-та річ не додається', await store(page, CART), full);
    await seed(page, { [CART]: { TEE_M: 8, LONG_XL: 4 } });
    await go(page);
    ok('12 збережених обрізаються до 10', await store(page, CART), cartWith({ TEE_M: 8, LONG_XL: 2 }));
    await seed(page, { [CART]: '{broken' });
    await go(page);
    ok('зіпсоване сховище — порожній кошик', await store(page, CART), EMPTY);
    ok('помилки', state.errors, []);
    await context.close();
  },

  async unavailable(ok) {
    const { context, page, state } = await open({ stock: { LONG_L: false } });
    await seed(page, { [CART]: cartWith({ TEE_M: 1, LONG_L: 2 }), [DRAFT]: CONTACTS });
    await go(page);
    await openWindow(page);
    ok('розпродане поза сумою', await payText(page), sum(TEE, 1));
    ok('але в кошику', await store(page, CART), cartWith({ TEE_M: 1, LONG_L: 2 }));
    ok(
      'рядок пояснює чому',
      await dialog(page)
        .getByText('Зараз немає в наявності. Якщо ви щойно скасували оплату, річ звільниться протягом 10 хвилин')
        .count(),
      1,
    );
    ok('і без «+»', await plus(page, 'LONG_L').count(), 0);
    ok('і біля кнопки оплати теж', await alerts(page), [leftOut('LONG_L')]);
    ok('комірка розміру неактивна', await sizeButton(page, 'LONG_L').isDisabled(), true);
    const post = await submit(page, state);
    ok('у замовленні його немає', post.sizes, cartWith({ TEE_M: 1 }));
    ok('expectedAmount — сума з кнопки', post.expectedAmount, TEE);
    state.stock = { LONG_L: true };
    await closeWindow(page);
    await openWindow(page);
    ok('повернулося в наявність — знову рахується', await payText(page), sum(TEE + 2 * LONG, 3));
    await page.evaluate(() => delete window.__pay);
    ok('і йде в замовлення', (await submit(page, state)).sizes, cartWith({ TEE_M: 1, LONG_L: 2 }));
    state.stock = { LONG_L: false };
    await closeWindow(page);
    await openWindow(page);
    await inWindow(page, `Прибрати: ${title('LONG_L')}`).click();
    ok('«Прибрати» прибирає розмір цілком', await store(page, CART), cartWith({ TEE_M: 1 }));

    // Останню футболку щойно забрали, а потім вона повернулась.
    state.checkout = {
      status: 409,
      json: { error: 'out-of-stock', availability: { TEE_M: false }, missing: ['TEE_M'] },
    };
    await payButton(page).click();
    ok('409: назва й розмір', await until(() => alerts(page), [shortage('TEE_M')]), [shortage('TEE_M')]);
    ok('409: сума без неї', await payText(page), sum(0, 0));
    ok('409: кошик цілий', await store(page, CART), cartWith({ TEE_M: 1 }));
    state.stock = {};
    await setVisibility(page, 'hidden');
    await setVisibility(page, 'visible');
    ok('склад повернувся — повідомлення зникло', await until(() => alerts(page), []), []);
    ok('і можна платити', [await payText(page), await blocked(page)], [sum(TEE, 1), 'false']);

    // Річ зникає зі складу, поки вікно відкрите.
    const comeBack = async () => {
      await setVisibility(page, 'hidden');
      await setVisibility(page, 'visible');
    };
    state.stock = { TEE_M: false };
    await comeBack();
    ok('зникла при відкритому вікні — рядок є', await until(() => alerts(page), [leftOut('TEE_M')]), [leftOut('TEE_M')]);
    const button = await payButton(page).boundingBox();
    const line = await dialog(page).getByRole('alert').boundingBox();
    const gap = line.y - (button.y + button.height);
    ok('одразу під кнопкою оплати', gap >= 0 && gap < 40, true);
    state.stock = {};
    await comeBack();
    ok('повернулась — рядка немає', await until(() => alerts(page), []), []);
    ok('помилки', state.errors, []);
    await context.close();
  },

  /** Обидві відповіді 409, порожній missing і незнайоме тіло. */
  async conflicts(ok) {
    const { context, page, state } = await open();
    await seed(page, { [CART]: cartWith({ TEE_M: 1, LONG_L: 1 }), [DRAFT]: CONTACTS });
    await go(page);
    await openWindow(page);
    const answer = (json) => (state.checkout = { status: 409, json });
    const press = () => payButton(page).click();
    const says = async (name, text) => ok(name, await until(() => alerts(page), [text]), [text]);
    const price = (value) => ({ regular: value, current: value, sale: null });
    const next = TEE + LONG + 200;

    answer({
      error: 'price-changed',
      amount: next,
      prices: Object.fromEntries(
        Object.keys(EMPTY).map((k) => [k, price((k.startsWith('TEE') ? TEE : LONG) + 100)]),
      ),
    });
    await press();
    await says('нова ціна: пояснення', `Знижка завершилася. Нова сума: ${next} грн`);
    ok('нова сума на кнопці', await payText(page), sum(next, 2));
    ok('оплата не почалась', await page.evaluate(() => !!window.__pay), false);
    ok('повідомлення й кнопка на екрані', await bothOnScreen(page), [true, true]);
    state.checkout = null;
    ok('друге натискання надсилає нову суму', (await submit(page, state)).expectedAmount, next);
    ok('і повідомлення зникло', await alerts(page), []);

    answer({
      error: 'out-of-stock',
      availability: Object.fromEntries(Object.keys(EMPTY).map((k) => [k, true])),
      missing: ['LONG_L'],
    });
    await press();
    await says('бракує: назва й розмір', shortage('LONG_L'));
    ok('повідомлення й кнопка на екрані ', await bothOnScreen(page), [true, true]);
    const marked = dialog(page).locator('[data-missing]');
    ok(
      'позначено саме цей розмір',
      [await marked.count(), await marked.getByRole('button', { name: `Менше: ${title('LONG_L')}` }).count()],
      [1, 1],
    );
    const posted = state.posts.length;
    await payButton(page).click({ force: true });
    await settle(page);
    ok('оплата недоступна', [await blocked(page), state.posts.length - posted], ['true', 0]);
    ok('контакти на місці', await page.getByLabel(NAME_FIELD).inputValue(), CONTACTS.fullName);
    await add(page, 'TEE_M');
    ok('зміна іншої речі не знімає блок', [await blocked(page), await alerts(page)], ['true', [shortage('LONG_L')]]);
    await add(page, 'LONG_L');
    ok('зміна цієї — знімає', [await blocked(page), await alerts(page)], ['false', []]);

    answer({ error: 'out-of-stock', availability: {}, missing: [] });
    await press();
    await says('порожній missing', 'Речі щойно розібрали. Перевірте кошик і спробуйте ще раз.');
    ok('не блокує', await blocked(page), 'false');
    answer({ error: 'teapot' });
    await press();
    await says('незнайома відповідь', PAY_FAILED);
    ok('помилки', state.errors, []);
    await context.close();
  },

  /** «Форма → сервер»: /api/checkout справжній, база недосяжна. */
  async server(ok) {
    const { context, page, state } = await open({ realCheckout: true });
    await seed(page, { [CART]: cartWith({ TEE_M: 1, LONG_L: 1 }), [DRAFT]: CONTACTS });
    await go(page);
    await openWindow(page);
    const press = async () => {
      const [res] = await Promise.all([
        page.waitForResponse('**/api/checkout'),
        payButton(page).click(),
      ]);
      return [res.status(), (await res.json()).error];
    };
    state.tamper = (body) => ({ ...body, expectedAmount: body.expectedAmount - 100 });
    ok('змінена сума', await press(), [409, 'price-changed']);
    const changed = `Ціна змінилася. Нова сума: ${TEE + LONG} грн`;
    ok('форма показує суму сервера', await until(() => alerts(page), [changed]), [changed]);
    state.tamper = null;
    // 503, а не 400: кошик пройшов перевірки й зупинився лише на базі.
    ok('правильний змішаний кошик', await press(), [503, 'inventory-unavailable']);
    ok('форма каже, що не вийшло', await until(() => alerts(page), [PAY_FAILED]), [PAY_FAILED]);
    ok('помилки', state.errors, []);
    await context.close();
  },

  async widget(ok) {
    for (const verdict of ['approved', 'declined']) {
      const { context, page, state } = await open();
      await seed(page, { [CART]: cartWith({ TEE_M: 1 }), [DRAFT]: CONTACTS });
      await go(page);
      await openWindow(page);
      await submit(page, state);
      const paid = await payText(page);
      state.holdNav = true; // лишаємось на сторінці: так виглядає повільний перехід
      await page.evaluate((v) => window.__pay[v](), verdict);
      await settle(page, 600);
      if (verdict === 'declined') {
        ok('відмова: кошик цілий', await store(page, CART), cartWith({ TEE_M: 1 }));
        ok('відмова: чернетка ціла', (await store(page, DRAFT)).fullName, CONTACTS.fullName);
        await context.close();
        continue;
      }
      ok('оплата: кошик порожній', await store(page, CART), EMPTY);
      ok('оплата: чернетки немає', await store(page, DRAFT), null);
      ok('вікно показує оплачену суму', await payText(page), paid);
      ok('і оплачений розмір', await rows(page).count(), 1);
      const name = page.getByLabel(NAME_FIELD);
      await tap(page, name);
      await page.keyboard.type('x');
      await tap(page, plus(page, 'TEE_M'));
      await settle(page);
      ok('набір тексту не повертає чернетку', await store(page, DRAFT), null);
      ok('поле не змінилося', await name.inputValue(), CONTACTS.fullName);
      ok('натиск не повертає кошик', await store(page, CART), EMPTY);
      await context.close();
    }
  },

  async thanks(ok) {
    const cases = [
      ['/?paid=1', 'paid', 'Дякуємо', true],
      ['/?paid=0', 'paid', 'Помилка оплати', false],
      ['/?paid=1' + REF, 'paid', 'Дякуємо', true],
      ['/?paid=1' + REF, 'unknown', 'Дякуємо', true],
      ['/?paid=1' + REF, 'failed', 'Помилка оплати', false],
      ['/?paid=1' + REF, 'pending', 'Дякуємо', true],
      ['/?paid=0' + REF, 'paid', 'Дякуємо', true],
      ['/?paid=0' + REF, 'unknown', 'Помилка оплати', false],
      ['/?paid=0' + REF, 'pending', 'Помилка оплати', false],
    ];
    await pool(
      3,
      cases.map(([url, status, heading, cleared]) => async () => {
        const { context, page, state } = await open({ status });
        await seed(page, { [CART]: cartWith({ TEE_M: 1 }), [DRAFT]: CONTACTS });
        await page.goto(base + url);
        const label = `${url.replace(REF, '&ref')} ${status}`;
        if (status === 'pending') {
          await page.getByRole('heading', { name: 'Хвилинку…' }).waitFor();
          await settle(page, 1500);
          ok(`${label}: поки перевіряємо, кошик цілий`, await store(page, CART), cartWith({ TEE_M: 1 }));
        }
        await page.getByRole('heading', { name: heading }).waitFor();
        await settle(page);
        ok(`${label}: кошик`, await store(page, CART), cleared ? EMPTY : cartWith({ TEE_M: 1 }));
        ok(`${label}: чернетку прибрано`, (await store(page, DRAFT)) === null, cleared);
        ok(`${label}: помилки`, state.errors, []);
        await context.close();
      }),
    );
  },

  async pedal(ok) {
    const { context, page, state } = await open({ stock: { STANDARD: true } });
    await seed(page, { 'isus-cart-v1:PEDAL01': { STANDARD: 0 } });
    await go(page, '/pedal');
    await openWindow(page);
    ok('13000 без лічильника', await payText(page), '13000 ₴');
    await page.getByLabel(NAME_FIELD).fill('Педаль Покупець');
    await page.reload({ waitUntil: 'networkidle' });
    await openWindow(page);
    ok('контакти після перезавантаження', await page.getByLabel(NAME_FIELD).inputValue(), 'Педаль Покупець');
    await page.evaluate(
      (draft) => localStorage.setItem('isus-checkout-draft-v2:PEDAL01', JSON.stringify(draft)),
      { ...CONTACTS, sizes: { STANDARD: 0 } },
    );
    await page.reload({ waitUntil: 'networkidle' });
    await openWindow(page);
    const order = await submit(page, state);
    ok('у замовленні 1 педаль', order.sizes, { STANDARD: 1 });
    ok('і сума з кнопки', order.expectedAmount, 13000);
    state.stock = { STANDARD: false };
    await closeWindow(page);
    await openWindow(page);
    ok('розпродана: 0 ₴ у вікні', await payText(page), '0 ₴');
    ok('помилки', state.errors, []);
    await context.close();
  },

  /** Повторні запити наявності, поки чогось немає. Час — фальшивий годинник. */
  async retry(ok) {
    const soldOut = (page) => page.getByRole('button', { name: 'Розпродано' }).count();
    const buy = (page) => page.getByRole('button', { name: 'Забрати' }).count();
    /** Скільки запитів наявності додалося; чекає, поки дійде очікувана кількість. */
    const asked = (state, since, want) => until(() => state.stockHits - since, want);

    // Власний незавершений платіж тримає останню педаль.
    const a = await open({ stock: { STANDARD: false } });
    await a.page.clock.install();
    await go(a.page, '/pedal');
    ok('педаль розпродана', (await soldOut(a.page)) > 0, true);
    let before = a.state.stockHits;
    await tick(a.page, 1);
    ok('через хвилину ще один запит', await asked(a.state, before, 1), 1);
    a.state.stock = { STANDARD: true };
    await tick(a.page, 1);
    ok('резерв звільнився — кнопка ожила без перезавантаження', await until(async () => (await buy(a.page)) > 0, true), true);
    before = a.state.stockHits;
    await tick(a.page, 10);
    ok('усе в наявності — жодних запитів', a.state.stockHits - before, 0);
    await a.context.close();

    const b = await open({ stock: { STANDARD: false } });
    await b.page.clock.install();
    await go(b.page, '/pedal');
    before = b.state.stockHits;
    await tick(b.page, 20);
    ok('не більше 15 поспіль', await asked(b.state, before, 15), 15);
    await setVisibility(b.page, 'hidden');
    before = b.state.stockHits;
    await tick(b.page, 5);
    ok('прихована вкладка не питає', b.state.stockHits - before, 0);
    await setVisibility(b.page, 'visible');
    ok('повернення на вкладку — запит одразу', await asked(b.state, before, 1), 1);
    await tick(b.page, 20);
    ok('і відлік із початку', await asked(b.state, before, 16), 16);
    ok('помилки', b.state.errors, []);
    await b.context.close();

    const c = await open({ stock: { TEE_M: false } });
    await c.page.clock.install();
    await seed(c.page, { [CART]: cartWith({ TEE_M: 1 }) });
    await go(c.page);
    await tick(c.page, 20);
    await openWindow(c.page);
    await settle(c.page);
    before = c.state.stockHits;
    await tick(c.page, 20);
    ok('відкриття вікна починає відлік знову', await asked(c.state, before, 15), 15);
    await closeWindow(c.page);
    await openWindow(c.page);
    ok('річ без наявності поза сумою', await payText(c.page), sum(0, 0));
    c.state.stock = { TEE_M: true };
    await tick(c.page, 1);
    ok('повернулася в кошик без перезавантаження', await until(() => payText(c.page), sum(TEE, 1)), sum(TEE, 1));
    ok('помилки', c.state.errors, []);
    await c.context.close();
  },

  /** Повільна відповідь наявності не скасовує свіжішу відповідь 409. */
  async stale(ok) {
    const { context, page, state } = await open();
    await seed(page, { [CART]: cartWith({ TEE_M: 1 }), [DRAFT]: CONTACTS });
    await go(page);
    state.holdStock = true;
    await page.getByRole('button', { name: 'Забрати' }).click();
    await dialog(page).waitFor();
    state.checkout = {
      status: 409,
      json: { error: 'out-of-stock', availability: { TEE_M: false }, missing: ['TEE_M'] },
    };
    await payButton(page).click();
    await page.getByText('такої кількості вже немає').waitFor();
    ok('відповідь 409 застосована', await payText(page), sum(0, 0));
    ok('старий запит іще в дорозі', typeof state.releaseStock, 'function');
    state.releaseStock?.();
    await settle(page, 600);
    ok('його відповідь нічого не скасовує', await payText(page), sum(0, 0));
    ok('помилки', state.errors, []);
    await context.close();
  },

  /** Провайдер лишається змонтованим після router.replace, а сервер прислав інші ціни. */
  async prices(ok) {
    const { context, page, state } = await open();
    await seed(page, { [CART]: cartWith({ TEE_M: 1 }) });
    await go(page, '/?paid=0');
    state.newPrice = 1111;
    await page.getByRole('button', { name: '← закрити' }).click();
    await page.waitForURL((url) => !url.search);
    await page.waitForLoadState('networkidle');
    await settle(page);
    ok('сервер надіслав нові ціни', state.rewritten > 0, true);
    await openWindow(page);
    ok('вікно рахує за ними', await payText(page), sum(1111, 1));
    ok('помилки', state.errors, []);
    await context.close();
  },

  async tabs(ok) {
    const { context, page: a, newPage, state } = await open();
    const b = await newPage();
    await seed(a, { [CART]: cartWith({ TEE_M: 1 }) });
    await go(a);
    await go(b);
    const writes = (page) => page.evaluate(() => window.__cartWrites);
    await openWindow(a);
    await openWindow(b);
    const before = await writes(a);
    await add(b, 'TEE_M');
    ok('друга вкладка підхоплює кошик', await until(() => payText(a), sum(2 * TEE, 2)), sum(2 * TEE, 2));
    ok('і не пише його назад', (await writes(a)) - before, 0);
    await go(b, '/?paid=1');
    await b.getByRole('heading', { name: 'Дякуємо' }).waitFor();
    ok('оплачений кошик зникає з відкритої вкладки', await until(() => payText(a), sum(0, 0)), sum(0, 0));
    await b.evaluate(([key, v]) => localStorage.setItem(key, v), [CART, JSON.stringify(cartWith({ LONG_M: 1 }))]);
    await until(() => payText(a), sum(LONG, 1));
    await add(a, 'LONG_M');
    await settle(a);
    ok('оплачене не повертається з наступною зміною', await store(a, CART), cartWith({ LONG_M: 2 }));
    await b.evaluate((key) => localStorage.removeItem(key), CART);
    ok('ключ прибрано — кошик порожній', await until(() => payText(a), sum(0, 0)), sum(0, 0));
    await settle(a);
    ok('прибраний ключ не записується знову', await store(a, CART), null);
    const total = (await writes(a)) + (await writes(b));
    await settle(a, 800);
    ok('вкладки не перекидаються записами', (await writes(a)) + (await writes(b)) - total, 0);
    ok('помилки', state.errors, []);
    await context.close();
  },
};

async function main() {
  const only = process.argv.slice(2);
  const names = only.length ? only : Object.keys(groups);
  const unknown = names.filter((n) => !groups[n]);
  if (unknown.length) throw new Error(`Немає груп: ${unknown.join(', ')}`);

  const { chromium } = loadPlaywright();
  const started = await startServer();
  base = started.base;
  try {
    browser = await chromium.launch({ channel: 'chrome' });
    try {
      await pool(
        3,
        names.map((name) => () => {
          const ok = checker(name);
          // Обірвана група — провал, але решта доходить до кінця.
          return groups[name](ok).catch((err) => ok('група обірвалася', err.message.slice(0, 600), null));
        }),
      );
    } finally {
      await browser.close();
    }
  } finally {
    started.server.kill();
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
