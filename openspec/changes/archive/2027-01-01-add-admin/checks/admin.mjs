// Адмінка й магазин разом у справжньому браузері: вхід, ціни й акція, залишок,
// покупка зі зміненою ціною, обриви зв'язку й лежача база.
//
// Запуск (потрібні Docker, Chrome і глобальний playwright; близько хвилини без
// збірки й завантаження образу mongo:8):
//   node openspec/changes/archive/2027-01-01-add-admin/checks/admin.mjs
// Коди виходу: 0 - усе збіглося, 1 - є провали, 2 - перевірку запустити не вдалося.
// Не запускати разом з cart.mjs: обидва збирають проєкт.
//
// Скрипт сам збирає проєкт, піднімає власну MongoDB у Docker і next start, а
// наприкінці прибирає лише їх. Усі змінні з .env підмінені (stand.mjs).
//
// Групи йдуть одна за одною, бо ціни мають спільний кеш, і кожна спирається на
// стан після попередньої. Тому після обірваної групи решта не запускається:
// це друкується й рахується провалом.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';
import {
  CONTACTS,
  PASSWORD,
  build,
  checker,
  clearPriceCache,
  collectErrors,
  loadPlaywright,
  proveErrorsSeen,
  startServer,
  tap,
  until,
  verdict,
} from './stand.mjs';

const shots = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.work');
const shot = (name) => path.join(shots, `${name}.png`);

const ADMIN = '/administration-chemerov-land';
const TEE = 'Футболка «Димна Суміш 2017»';
const LONG = 'Лонгслів «ОБожеМій»';
const PEDAL = 'Педаль Kosko FX × Саша Чемеров - Димна Суміш';
const YAROM = 'Футболка - too much яром too much долиною';

const WRONG_PASSWORD = 'Неправильний пароль';
const PAUSED = 'Забагато спроб. Спробуй через 15 хвилин';
const EXPIRED = 'Вхід завершився. Онови сторінку й увійди знову';
const PRICE_UNSURE = 'Невідомо, чи збережено. Онови сторінку й перевір ціну';
const STOCK_UNSURE = 'Невідомо, чи змінилося. Онови сторінку й звір залишок';
const NOT_ENOUGH = 'Стільки немає';

let browser;
let base;
let db;
/** Cookie входу, спільне для пізніших вікон власника. */
let session;

// --- база ---

const container = `admin-check-${process.pid}`;
const docker = (...args) => spawnSync('docker', args, { encoding: 'utf8' });
const removeDb = () => docker('rm', '-f', '-v', container);

function startDb() {
  const run = docker('run', '-d', '--name', container, '-p', '127.0.0.1::27017', 'mongo:8');
  process.once('exit', removeDb);
  if (run.status !== 0) {
    throw new Error(`Docker не запустив MongoDB: ${run.error?.message ?? run.stderr}`);
  }
  const port = docker('port', container, '27017/tcp').stdout.trim().split(':').at(-1);
  return `mongodb://127.0.0.1:${port}`;
}

const pricesInDb = () => db.collection('prices').find().sort({ _id: 1 }).toArray();
const stockInDb = async (id) => (await db.collection('inventory').findOne({ _id: id }))?.stock ?? null;
const setStock = (id, stock) =>
  db.collection('inventory').replaceOne({ _id: id }, { stock }, { upsert: true });
const ordersInDb = () => db.collection('orders').find().sort({ createdAt: 1 }).toArray();

// --- вікна браузера ---

const freshState = () => ({ actions: [], onAction: [], errors: [] });

/** Окремий «пристрій». state.onAction — що зробити з наступними діями адмінки. */
async function open({ ip = '10.0.0.1', cookies = [], storage = {}, height = 844, width = 390 } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    serviceWorkers: 'block',
    reducedMotion: 'reduce',
    extraHTTPHeaders: { 'X-Forwarded-For': ip },
    storageState: {
      cookies,
      origins: [
        {
          origin: base,
          localStorage: Object.entries(storage).map(([name, v]) => ({ name, value: JSON.stringify(v) })),
        },
      ],
    },
  });
  // Щедро: на зайнятій машині сторінка вантажиться довго, і це не провал.
  context.setDefaultTimeout(30_000);
  const state = freshState();
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== base) return route.abort();
    if (url.pathname === '/api/novaposhta') return route.fulfill({ json: { items: [] } });
    if (url.pathname === ADMIN && request.method() === 'POST') {
      state.actions.push({ headers: request.headers(), body: request.postDataBuffer() });
      const handler = state.onAction.shift();
      if (handler) return handler(route);
    }
    return route.continue();
  });
  await context.addInitScript(() => {
    window.Wayforpay = class {
      run(params) {
        window.__pay = params;
      }
    };
  });
  const newPage = async () => {
    const page = await context.newPage();
    collectErrors(page, state.errors);
    return page;
  };
  return { context, page: await newPage(), newPage, state };
}

/** Ворота між тестом і перехопленим запитом. wait() не висне: за 30 с каже, чого не дочекався. */
const gate = (name) => {
  let pass;
  const passed = new Promise((r) => (pass = r));
  const wait = async () => {
    let timer;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Не дочекалися за 30 с: ${name}`)), 30_000);
    });
    await Promise.race([passed, late]).finally(() => clearTimeout(timer));
  };
  return { pass, passed, wait };
};

/** Сервер наступну дію виконує, а його відповідь чекає на release(). */
function holdAnswer(state, name) {
  const answered = gate(`відповідь сервера, ${name}`);
  const held = gate();
  state.onAction.push(async (route) => {
    const response = await route.fetch();
    answered.pass();
    await held.passed;
    await route.fulfill({ response });
  });
  return { answered: answered.wait, release: held.pass };
}

/** Наступна дія обривається, коли скажуть: до сервера вона не доходить. */
function holdFailure(state, name) {
  const sent = gate(`запит сторінки, ${name}`);
  const held = gate();
  state.onAction.push(async (route) => {
    sent.pass();
    await held.passed;
    await route.abort();
  });
  return { sent: sent.wait, fail: held.pass };
}

/** Той самий запит, який надіслала сторінка, але поза браузером. */
const replay = ({ headers, body }, extra = {}) =>
  fetch(base + ADMIN, {
    method: 'POST',
    headers: {
      accept: headers.accept,
      'content-type': headers['content-type'],
      'next-action': headers['next-action'],
      'next-router-state-tree': headers['next-router-state-tree'],
      origin: base,
      ...extra,
    },
    body,
    signal: AbortSignal.timeout(30_000),
  }).then((res) => res.text());

const go = (page, url) => page.goto(base + url, { waitUntil: 'networkidle' });
const heading = (page) => page.getByRole('heading', { name: 'Адмінка', level: 1 });
/** Зайва ширина й чи є на сторінці хоч щось: порожня теж не мала б скролу. */
const sidewaysScroll = (page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    return [scrollWidth - clientWidth, document.querySelectorAll('main button').length > 0];
  });

// --- адмінка ---

const passwordError = (page) => page.locator('#password-error').innerText();

async function enter(page, password) {
  await page.getByLabel('Пароль').fill(password);
  await page.getByRole('button', { name: 'Увійти' }).click();
}

/** Відкрита адмінка з уже чинним входом. */
async function openAdmin(options) {
  const owner = await open({ cookies: session, ...options });
  await go(owner.page, ADMIN);
  await heading(owner.page).waitFor();
  return owner;
}

/** Форма ціни однієї речі. */
function priceForm(page, title) {
  const form = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: title, exact: true, level: 2 }) })
    .locator('form');
  const regular = form.getByLabel('Звичайна ціна', { exact: true });
  const sale = form.getByLabel('Акційна ціна', { exact: true });
  const toggle = form.getByRole('switch', { name: 'Акція' });
  const button = (name) => form.getByRole('button', { name, exact: true });
  /** Поля сховані, доки не натиснуто «Змінити ціну чи акцію», і ховаються після збереження. */
  const edit = async () => {
    if (!(await regular.count())) await button('Змінити ціну чи акцію').click();
  };
  return {
    form,
    edit,
    discard: button('Скасувати'),
    regular,
    sale,
    toggle,
    save: button('Далі'),
    confirm: button('Зберегти'),
    cancel: button('Назад'),
    reload: button('Оновити сторінку'),
    values: async () => {
      await edit();
      return [await regular.inputValue(), await sale.inputValue(), await toggle.isChecked()];
    },
    now: async () =>
      (await form.locator('p', { hasText: /^Зараз на сайті:/ }).innerText()).replace(/\s+/g, ' ').trim(),
    unsaved: () => form.getByText('Ще не збережено', { exact: true }).count(),
    error: () => form.getByRole('alert').innerText(),
    done: () => form.getByRole('status').innerText(),
    /** Рядки підтвердження. */
    lines: () => form.getByRole('listitem').allInnerTexts(),
  };
}

/** «Далі», звірка тексту підтвердження рядок у рядок, «Зберегти». */
async function saveAs(ok, name, unit, lines) {
  await unit.save.click();
  ok(`${name}: підтвердження`, await unit.lines(), lines);
  await unit.confirm.click();
  ok(`${name}: збережено`, await until(unit.done, 'Збережено'), 'Збережено');
}

/** Рядок залишку одного розміру. */
function stockRow(page, name) {
  const row = page.getByRole('group', { name, exact: true });
  return {
    row,
    minus: row.getByRole('button', { name: `Відняти, ${name}` }),
    plus: row.getByRole('button', { name: `Додати, ${name}` }),
    amount: row.getByLabel('Скільки додати чи відняти'),
    reload: row.getByRole('button', { name: 'Оновити сторінку' }),
    left: () => row.getByText(/^Залишок:/).innerText(),
    error: () => row.getByRole('alert').innerText(),
    done: () => row.getByRole('status').innerText(),
  };
}
const locked = async (...buttons) => Promise.all(buttons.map((b) => b.isDisabled()));

// --- магазин ---

const dialog = (page) => page.getByRole('dialog');
const payButton = (page) => dialog(page).locator('button[type=submit]');
const payText = async (page) => (await payButton(page).innerText()).replace(/\s+/g, ' ');
/** Плашки «Знижка» на головній разом із прихованими словами для читання з екрана. */
const badges = (page) => page.locator('main section p').filter({ hasText: 'Знижка' }).allTextContents();
/** Рядки ціни у вікні замовлення, теж із прихованими словами. */
const windowPrices = (page) => dialog(page).locator('[class*="itemPrice"]').allTextContents();
const sizeButton = (page, title, label) =>
  dialog(page)
    .getByRole('group', { name: `Розмір: ${title}` })
    .getByRole('button', { name: new RegExp(`^${label}`) });
const description = (page) => page.locator('meta[name="description"]').getAttribute('content');

async function openWindow(page) {
  await page.getByRole('button', { name: 'Забрати' }).first().click();
  await dialog(page).waitFor();
  await page.waitForLoadState('networkidle');
}

const buyer = (productId = 'DROP02') =>
  open({ storage: { [`isus-checkout-draft-v2:${productId}`]: CONTACTS } });

/**
 * Відкриває головну в нового покупця: статус, скільки кнопок «Забрати», плашки.
 * Саме разом: порожня сторінка чи 500 теж не мали б плашок.
 */
async function openHome() {
  const { context, page } = await open();
  const res = await page.goto(`${base}/`);
  const buttons = await page.getByRole('button', { name: /^Забрати/ }).count();
  const found = [res.status(), buttons, await badges(page)];
  await context.close();
  return found;
}

/** «Оплатити»; віддає статус відповіді справжнього /api/checkout. */
async function pay(page) {
  const [res] = await Promise.all([
    page.waitForResponse('**/api/checkout'),
    payButton(page).click(),
  ]);
  return res.status();
}

/** Оплата до кінця: віджет WayForPay і заявка в базі мають ту саму суму. */
async function buy(ok, name, page, amount) {
  ok(`${name}: оплата почалася`, await pay(page), 200);
  const inWidget = () => page.evaluate(() => window.__pay?.amount ?? null);
  ok(`${name}: сума у WayForPay`, await until(inWidget, amount), amount);
  const ref = await page.evaluate(() => window.__pay?.orderReference ?? null);
  const order = (await ordersInDb()).find((o) => o._id === ref);
  ok(`${name}: заявка в базі`, [order?.status, order?.amount], ['pending', amount]);
}

// --- групи ---

/** Вхід цін не читає й не міняє, тому ці групи йдуть одночасно, кожна зі своєю адресою. */
const loginGroups = {
  async 'вхід'(ok) {
    const { context, page, newPage, state } = await open({ ip: '10.0.1.1' });
    await go(page, ADMIN);
    const robots = () => page.locator('meta[name="robots"]').getAttribute('content');
    ok('noindex на сторінці входу', await robots(), 'noindex, nofollow');
    ok('немає горизонтального скролу', await sidewaysScroll(page), [0, true]);
    await enter(page, 'не той пароль');
    ok('неправильний пароль', await until(() => passwordError(page), WRONG_PASSWORD), WRONG_PASSWORD);
    await page.screenshot({ path: shot('admin-login') });
    ok(
      'поле пароля є, товарів немає',
      [await page.getByLabel('Пароль').count(), await heading(page).count(), await page.locator('section').count()],
      [1, 0, 0],
    );
    await enter(page, PASSWORD);
    await heading(page).waitFor();
    ok('правильний: чотири речі', await page.locator('section').count(), 4);
    ok('noindex після входу', await robots(), 'noindex, nofollow');
    session = await context.cookies();
    const [cookie] = session;
    ok(
      'cookie: лише одна, недоступна скриптам, для цієї сторінки, на 30 днів',
      [session.length, cookie.httpOnly, cookie.secure, cookie.path, Math.round((cookie.expires - Date.now() / 1000) / 86400)],
      [1, true, true, ADMIN, 30],
    );
    const again = await newPage();
    await go(again, ADMIN);
    ok('друге відкриття без пароля', await heading(again).count(), 1);
    ok('помилки', state.errors, []);
    await proveErrorsSeen(ok, page, state.errors);
    await context.close();
  },

  async '10 спроб одночасно'(ok) {
    const ip = '10.0.1.2';
    const inside = await open({ ip });
    await go(inside.page, ADMIN);
    await enter(inside.page, PASSWORD);
    await heading(inside.page).waitFor();

    const { context, page, state } = await open({ ip });
    await go(page, ADMIN);
    // Запит із неправильним паролем беремо в сторінки, але самої спроби не робимо.
    state.onAction.push((route) => route.abort());
    await enter(page, 'не той пароль');
    const failed = 'Не вдалося увійти. Спробуй ще раз';
    ok('обрив зв’язку під час входу', await until(() => passwordError(page), failed), failed);

    const answers = await Promise.all(
      Array.from({ length: 10 }, () => replay(state.actions[0], { 'x-forwarded-for': ip })),
    );
    const count = (text) => answers.filter((a) => a.includes(text)).length;
    ok('пароль перевірено 5 разів, далі пауза', [count(WRONG_PASSWORD), count(PAUSED)], [5, 5]);
    await enter(page, PASSWORD);
    ok('під час паузи не пускає і правильний', await until(() => passwordError(page), PAUSED), PAUSED);
    await inside.page.reload({ waitUntil: 'networkidle' });
    ok('хто вже увійшов, працює далі', await heading(inside.page).count(), 1);
    ok('помилки', [...state.errors, ...inside.state.errors], []);
    await context.close();
    await inside.context.close();
  },
};

/** Вікно власника, відкрите від першої до останньої зміни ціни. */
let owner;

const groups = {
  async 'порожня база'(ok) {
    owner = await openAdmin();
    const { page } = owner;
    ok(
      'речі згори вниз',
      await page.getByRole('heading', { level: 2 }).allInnerTexts(),
      [TEE, LONG, PEDAL, YAROM],
    );
    const photos = () =>
      page.locator('section img').evaluateAll((all) =>
        all.map((img) => [new URL(img.src).searchParams.get('url'), img.naturalWidth > 0]),
      );
    const want = [
      ['/thermo-tee-1.webp', true],
      ['/thermo-long-1.webp', true],
      ['/pedal-kit.webp', true],
      ['/too-much-яром-too-much-долиною.webp', true],
    ];
    await page.locator('section img').last().scrollIntoViewIfNeeded();
    ok('у кожної речі своє фото', await until(photos, want), want);
    ok('форми ціни закриті', await page.locator('section form input').count(), 0);
    for (const [title, values, now] of [
      [TEE, ['2600', '2500', false], '2600'],
      [LONG, ['3200', '3000', false], '3200'],
      [PEDAL, ['13000', '', false], '13000'],
      [YAROM, ['2600', '', false], '2600'],
    ]) {
      const unit = priceForm(page, title);
      ok(
        title,
        [await unit.values(), await unit.now(), await unit.unsaved(), await unit.save.isDisabled()],
        [values, `Зараз на сайті: ${now} грн`, 0, true],
      );
    }
    ok(
      'залишок 0 у всіх 12 розмірів',
      await page.getByText(/^Залишок: \d+$/).allInnerTexts(),
      Array(12).fill('Залишок: 0'),
    );
    const row = stockRow(page, `${TEE} M`);
    await row.minus.click();
    ok('«−» від нуля', await until(row.error, NOT_ENOUGH), NOT_ENOUGH);
    ok('у базі нічого не з’явилося', [await pricesInDb(), await stockInDb('DROP02')], [[], null]);

    const shop = await open();
    await go(shop.page, '/');
    ok('усе розпродано', await shop.page.getByRole('button', { name: /^Розпродано/ }).count(), 2);
    await shop.context.close();
  },

  async 'розмір повернувся'(ok) {
    await setStock('DROP02', { TEE_M: 5, TEE_L: 3, TEE_XL: 2, LONG_M: 5, LONG_L: 0, LONG_XL: 5 });
    await setStock('PEDAL01', { STANDARD: 10 });
    const shop = await buyer();
    await go(shop.page, '/');
    // Обидві речі вже є в наявності: над розпроданою плашки не було б і з акцією.
    ok(
      'ціни з коду, акції немає',
      [await shop.page.getByRole('button', { name: /^Забрати/ }).count(), await badges(shop.page)],
      [2, []],
    );
    await openWindow(shop.page);
    const size = sizeButton(shop.page, LONG, 'L');
    ok('L розпроданий', await size.isDisabled(), true);

    const row = stockRow(owner.page, `${LONG} L`);
    await row.plus.click();
    ok('«+» в адмінці', await until(row.done, 'Збережено: було 0, стало 1'), 'Збережено: було 0, стало 1');
    await dialog(shop.page).getByRole('button', { name: 'Закрити', exact: true }).click();
    await dialog(shop.page).waitFor({ state: 'detached' });
    await openWindow(shop.page);
    ok('покупець може вибрати L', await until(() => size.isDisabled(), false), false);
    await size.click();
    ok('сума', await payText(shop.page), '3200 ГРН (×1)');
    await buy(ok, 'звичайна ціна', shop.page, 3200);
    ok('останню штуку зарезервовано', (await stockInDb('DROP02')).LONG_L, 0);

    // На екрані власника досі 1, а штуку вже зарезервовано.
    await row.amount.fill('10');
    await row.plus.click();
    ok('«+» 10 не затирає продаж', await until(row.done, 'Збережено: було 0, стало 10'), 'Збережено: було 0, стало 10');
    ok('помилки', shop.state.errors, []);
    await shop.context.close();
  },

  async 'підтвердження'(ok) {
    const long = priceForm(owner.page, LONG);
    await long.regular.fill('320');
    ok('є «Ще не збережено»', await long.unsaved(), 1);
    await long.save.click();
    ok('320 замість 3200: рядки', await long.lines(), [
      'Звичайна ціна: 3200 → 320',
      'Покупець платитиме: 3200 → 320 грн',
    ]);
    ok('і досі «Ще не збережено», а кнопка відмови одна', [await long.unsaved(), await long.discard.count()], [1, 0]);
    ok('поля на час підтвердження закриті', await locked(long.regular, long.sale, long.toggle), [true, true, true]);
    await long.cancel.click();
    ok('скасовано: вписане лишається', await long.values(), ['320', '3000', false]);
    ok('і нічого не записано', [await long.now(), await pricesInDb()], ['Зараз на сайті: 3200 грн', []]);
    await long.discard.click();
    ok('«Скасувати» закриває форму', [await long.regular.count(), await long.unsaved()], [0, 0]);
    ok('фокус повернувся на кнопку', await owner.page.evaluate(() => document.activeElement.textContent), 'Змінити ціну чи акцію');
    ok('і повертає старі ціни', await long.values(), ['3200', '3000', false]);

    await long.regular.fill('3200.5');
    await long.save.click();
    const bad = 'Ціна має бути цілим числом від 1 до 1 000 000';
    ok('неціла ціна', [await long.error(), await long.confirm.count()], [bad, 0]);
    await long.regular.fill('3200');
    await long.sale.fill('3200');
    await long.toggle.click();
    await long.save.click();
    const notLess = 'Акційна ціна має бути меншою за звичайну';
    ok('акційна не менша', [await long.error(), await long.confirm.count()], [notLess, 0]);
    ok('і досі нічого не записано', await pricesInDb(), []);
    await long.sale.fill('3000');
  },

  async 'акція на лонгслів'(ok) {
    // Поля вже такі, як їх відкрили, увімкнено лише «Акція».
    const long = priceForm(owner.page, LONG);
    await long.save.click();
    ok('рядки', await long.lines(), ['Акція: вимкнена → увімкнена', 'Покупець платитиме: 3200 → 3000 грн']);
    const held = holdAnswer(owner.state, 'збереження акції');
    await long.confirm.click();
    await held.answered();
    ok('поки триває запит, обидві кнопки неактивні', await locked(long.confirm, long.cancel), [true, true]);
    held.release();
    ok('збережено', await until(long.done, 'Збережено'), 'Збережено');
    ok('на сайті 3000', [await long.now(), await long.unsaved()], ['Зараз на сайті: 3000 грн замість 3200 Акція', 0]);
    ok('форма закрилась', await long.regular.count(), 0);
    await long.form.evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
    await owner.page.screenshot({ path: shot('admin-sale') });
    ok('у базі', await pricesInDb(), [{ _id: 'DROP02-LONG', regular: 3200, salePrice: 3000, saleOn: true }]);

    const shop = await buyer();
    await go(shop.page, '/');
    ok('наступне відкриття головної: лише лонгслів', await badges(shop.page), ['Знижка3000 грн замість 3200']);
    ok(
      'опис для пошуку',
      (await description(shop.page)).includes('Футболка 2600 грн, лонгслів 3000 грн.'),
      true,
    );
    await openWindow(shop.page);
    ok('вікно замовлення', await windowPrices(shop.page), [
      '2600 грн',
      'Стара ціна: 3200 грнЦіна зі знижкою: 3000 грнЗнижка',
    ]);
    await sizeButton(shop.page, LONG, 'XL').click();
    ok('сума на кнопці', await payText(shop.page), '3000 ГРН (×1)');
    await buy(ok, 'акційна ціна', shop.page, 3000);

    /** Статус, кнопка футболки, кнопка лонгсліва, плашки: усе з одного відкриття. */
    const look = async (want) => {
      const res = await shop.page.goto(`${base}/`, { waitUntil: 'networkidle' });
      const button = (id) => shop.page.locator(`#${id}`).getByRole('button').first().innerText();
      const word = async (id) => (await button(id)).match(/Забрати|Розпродано/i)?.[0].toLowerCase();
      const read = async () => [
        res.status(),
        await word('futbolka'),
        await word('longsliv'),
        await badges(shop.page),
      ];
      return until(read, want);
    };
    const stock = await stockInDb('DROP02');
    await setStock('DROP02', { ...stock, LONG_M: 0, LONG_L: 0, LONG_XL: 0 });
    const soldOut = [200, 'забрати', 'розпродано', []];
    ok('розпроданий лонгслів без плашки', await look(soldOut), soldOut);
    await setStock('DROP02', stock);
    const back = [200, 'забрати', 'забрати', ['Знижка3000 грн замість 3200']];
    ok('знову є в наявності: плашка повернулась', await look(back), back);
    ok('помилки', shop.state.errors, []);
    await shop.context.close();
  },

  /** Покупець заповнив форму, а власник вимкнув акцію. */
  async 'ціна змінилася при відкритій формі'(ok) {
    const shop = await buyer();
    await go(shop.page, '/');
    await openWindow(shop.page);
    await sizeButton(shop.page, TEE, 'M').click();
    await sizeButton(shop.page, LONG, 'M').click();
    ok('покупець бачить', await payText(shop.page), '5600 ГРН (×2)');

    const long = priceForm(owner.page, LONG);
    await long.edit();
    await long.toggle.click();
    await saveAs(ok, 'акцію вимкнено', long, ['Акція: увімкнена → вимкнена', 'Покупець платитиме: 3000 → 3200 грн']);
    ok('акційна ціна лишилась вписаною', await long.values(), ['3200', '3000', false]);

    const before = [(await ordersInDb()).length, await stockInDb('DROP02')];
    ok('оплата не починається', await pay(shop.page), 409);
    const text = 'Ціна змінилася. Нова сума: 5800 грн';
    const alert = dialog(shop.page).getByRole('alert');
    ok('повідомлення', await until(() => alert.allInnerTexts(), [text]), [text]);
    ok('нова сума на кнопці', await payText(shop.page), '5800 ГРН (×2)');
    ok('віджет не відкрився', await shop.page.evaluate(() => !!window.__pay), false);
    ok('ні заявки, ні резерву', [(await ordersInDb()).length, await stockInDb('DROP02')], before);
    await buy(ok, 'друге натискання', shop.page, 5800);
    ok('головна є, плашки більше немає', await openHome(), [200, 2, []]);
    ok('помилки', shop.state.errors, []);
    await shop.context.close();
  },

  async 'та сама сума й застаріла форма'(ok) {
    const late = await openAdmin();
    const old = priceForm(late.page, LONG);
    await old.edit();

    // Третє збереження поспіль із тієї самої форми, без оновлення сторінки.
    const long = priceForm(owner.page, LONG);
    await long.edit();
    await long.sale.fill('2900');
    await saveAs(ok, 'сума для покупця та сама', long, [
      'Акційна ціна: 3000 → 2900',
      'Покупець платитиме, як і зараз, 3200 грн',
    ]);
    const saved = await pricesInDb();

    await old.regular.fill('3100');
    await old.save.click();
    await old.confirm.click();
    const changed = 'Ціну вже змінили. Онови сторінку';
    ok('форма, відкрита раніше', await until(old.error, changed), changed);
    ok('вписане на місці', await old.values(), ['3100', '3000', false]);
    ok('у базі без змін', await pricesInDb(), saved);
    await Promise.all([late.page.waitForEvent('load'), old.reload.click()]);
    await heading(late.page).waitFor();
    ok('«Оновити сторінку» показує чинне', await old.values(), ['3200', '2900', false]);
    ok('помилки', late.state.errors, []);
    await late.context.close();
  },

  /** Ціна, якої немає в коді: до оплати вона може дійти лише з бази. */
  async 'нова звичайна ціна'(ok) {
    const long = priceForm(owner.page, LONG);
    await long.edit();
    await long.regular.fill('3300');
    await saveAs(ok, '3200 → 3300', long, ['Звичайна ціна: 3200 → 3300', 'Покупець платитиме: 3200 → 3300 грн']);
    ok('у базі', await pricesInDb(), [{ _id: 'DROP02-LONG', regular: 3300, salePrice: 2900, saleOn: false }]);

    const shop = await buyer();
    await go(shop.page, '/');
    ok(
      'опис для пошуку',
      (await description(shop.page)).includes('Футболка 2600 грн, лонгслів 3300 грн.'),
      true,
    );
    await openWindow(shop.page);
    ok('вікно замовлення', await windowPrices(shop.page), ['2600 грн', '3300 грн']);
    await sizeButton(shop.page, LONG, 'M').click();
    ok('сума на кнопці', await payText(shop.page), '3300 ГРН (×1)');
    await buy(ok, 'нова ціна', shop.page, 3300);
    ok('помилки', shop.state.errors, []);
    await shop.context.close();

    await long.edit();
    await long.regular.fill('3200');
    await saveAs(ok, 'назад', long, ['Звичайна ціна: 3300 → 3200', 'Покупець платитиме: 3300 → 3200 грн']);
  },

  /** Сторінки цих двох товарів ціни не показують, лише вікно. */
  async 'акція на педаль і «too much яром»'(ok) {
    await setStock('DROP01', { МАЛЕНЬКИЙ: 5, СЕРЕДНІЙ: 5, 'СЕРЕДНІЙ ЛОНГ': 5, ВЕЛИКИЙ: 5, МАШИНА: 5 });
    const cases = [
      {
        title: PEDAL,
        url: '/pedal',
        plain: '13000 ₴',
        pays: '13000 ₴',
        sale: '12000',
        lines: ['Акційна ціна: немає → 12000', 'Акція: вимкнена → увімкнена', 'Покупець платитиме: 13000 → 12000 грн'],
        row: 'Стара ціна: 13000 ₴Ціна зі знижкою: 12000 ₴Знижка',
        salePays: '12000 ₴',
        file: 'window-pedal-sale',
      },
      {
        title: YAROM,
        url: '/too-much-yarom',
        plain: 'OVERSIZE',
        pick: 'ВЕЛИКИЙ',
        pays: '2600 ₴ (×1)',
        sale: '2000',
        lines: ['Акційна ціна: немає → 2000', 'Акція: вимкнена → увімкнена', 'Покупець платитиме: 2600 → 2000 грн'],
        row: 'Стара ціна: 2600 ₴Ціна зі знижкою: 2000 ₴Знижка',
        salePays: '2000 ₴ (×1)',
        file: 'window-yarom-sale',
      },
    ];
    for (const { title, url, plain, pick, pays, sale, lines, row, salePays, file } of cases) {
      /** Сторінка й вікно замовлення очима нового покупця. */
      const look = async (screenshot) => {
        const shop = await open();
        const { page } = shop;
        await go(page, url);
        const html = await page.locator('main').innerHTML();
        await openWindow(page);
        const meta = await dialog(page).locator('[class*="orderMeta"]').allInnerTexts();
        const prices = await windowPrices(page);
        const crossed = await dialog(page)
          .locator('s')
          .evaluateAll((all) => all.map((el) => getComputedStyle(el).textDecorationLine));
        if (pick) await dialog(page).getByRole('button', { name: pick, exact: true }).click();
        const button = await payText(page);
        if (screenshot) {
          // Вище за телефон, щоб і ціна, і кнопка оплати були на одному знімку.
          await page.setViewportSize({ width: 390, height: 1600 });
          await page.screenshot({ path: shot(screenshot), animations: 'disabled' });
        }
        const about = await description(page);
        ok(`${url}: помилки`, shop.state.errors, []);
        await shop.context.close();
        return { html, meta, prices, crossed, button, about };
      };
      const before = await look();
      ok(
        `${url}: вікно без акції`,
        [before.meta, before.prices, before.crossed, before.button],
        [[plain], [], [], pays],
      );
      const unit = priceForm(owner.page, title);
      await unit.edit();
      await unit.sale.fill(sale);
      await unit.toggle.click();
      await saveAs(ok, `${url} з «немає»`, unit, lines);
      const after = await look(file);
      ok(
        `${url}: сторінка та сама й не порожня`,
        [after.html === before.html, before.html.includes('Забрати')],
        [true, true],
      );
      ok(
        `${url}: вікно з акцією`,
        [after.prices, after.crossed, after.button],
        [[row], ['line-through'], salePays],
      );
      ok(`${url}: чинна ціна в описі`, after.about.includes(`${sale} ₴`), true);
      // Назад, щоб звірити вікно після акції.
      await unit.edit();
      await unit.toggle.click();
      await saveAs(ok, `${url} акцію вимкнено`, unit, [
        'Акція: увімкнена → вимкнена',
        `Покупець платитиме: ${sale} → ${title === PEDAL ? 13000 : 2600} грн`,
      ]);
      const off = await look();
      ok(
        `${url}: вікно після акції`,
        [off.meta, off.prices, off.crossed, off.button],
        [before.meta, before.prices, before.crossed, before.button],
      );
    }
    ok('помилки адмінки', owner.state.errors, []);
    await owner.context.close();
  },

  async 'залишок'(ok) {
    await setStock('DROP02', { TEE_M: 3, TEE_L: 7, TEE_XL: 2, LONG_M: 5, LONG_L: 3, LONG_XL: 5 });
    const { context, page, state } = await openAdmin();
    const long = stockRow(page, `${LONG} L`);
    await long.amount.fill('10');
    await long.plus.click();
    ok('«+» 10', await until(long.done, 'Збережено: було 3, стало 13'), 'Збережено: було 3, стало 13');
    ok('число й поле', [await long.left(), await long.amount.inputValue()], ['Залишок: 13', '1']);
    await long.amount.fill('5');
    await long.minus.click();
    ok('«−» 5', await until(long.done, 'Збережено: було 13, стало 8'), 'Збережено: було 13, стало 8');
    await long.amount.fill('9');
    await long.minus.click();
    ok('«−» більше, ніж є', await until(long.error, NOT_ENOUGH), NOT_ENOUGH);
    ok('залишок той самий', await long.left(), 'Залишок: 8');
    await long.amount.fill('1001');
    await long.plus.click();
    const bad = 'Кількість має бути цілим числом від 1 до 1000';
    ok('понад 1000', await until(long.error, bad), bad);

    const sent = state.actions.length;
    const held = holdAnswer(state, 'подвійний дотик');
    const tee = stockRow(page, `${TEE} M`);
    await tee.plus.scrollIntoViewIfNeeded();
    const box = await tee.plus.boundingBox();
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
    await held.answered();
    ok('подвійний дотик: кнопки неактивні', await locked(tee.minus, tee.plus), [true, true]);
    await tap(page, tee.plus);
    held.release();
    ok('і додано раз', await until(tee.done, 'Збережено: було 3, стало 4'), 'Збережено: було 3, стало 4');
    ok('один запит', state.actions.length - sent, 1);
    ok(
      'у базі змінено лише два розміри',
      await stockInDb('DROP02'),
      { TEE_M: 4, TEE_L: 7, TEE_XL: 2, LONG_M: 5, LONG_L: 8, LONG_XL: 5 },
    );
    ok('помилки', state.errors, []);
    await context.close();
  },

  /** Запит рядка А обривається, поки запит рядка Б ще триває. */
  async 'два рядки одночасно'(ok) {
    const { context, page, state } = await openAdmin();
    const a = stockRow(page, `${TEE} M`);
    const b = stockRow(page, `${TEE} L`);
    const lost = holdFailure(state, 'рядок А');
    const slow = holdAnswer(state, 'рядок Б');
    await a.plus.click();
    await lost.sent();
    await b.plus.click();
    ok('обидва чекають', [...(await locked(a.plus, b.plus))], [true, true]);
    lost.fail();
    await slow.answered();
    ok('А попереджає, поки Б триває', await until(a.error, STOCK_UNSURE), STOCK_UNSURE);
    ok('Б іще триває', [await b.done(), ...(await locked(b.plus))], ['', true]);
    await tap(page, a.amount);
    await page.keyboard.type('2');
    slow.release();
    ok('Б завершився звичайно', await until(b.done, 'Збережено: було 7, стало 8'), 'Збережено: було 7, стало 8');
    ok('кнопки Б знову активні', await until(() => locked(b.minus, b.plus), [false, false]), [false, false]);
    ok('А лишається заблокованим із попередженням', [await a.error(), ...(await locked(a.minus, a.plus))], [
      STOCK_UNSURE,
      true,
      true,
    ]);
    const { TEE_M, TEE_L } = await stockInDb('DROP02');
    ok('у базі змінився лише Б', [TEE_M, TEE_L], [4, 8]);
    await Promise.all([page.waitForEvent('load'), a.reload.click()]);
    await heading(page).waitFor();
    ok('після оновлення А працює', [await a.left(), ...(await locked(a.plus))], ['Залишок: 4', false]);
    ok('помилки', state.errors, []);
    await context.close();
  },

  async 'без входу'(ok) {
    const { context, page, state } = await openAdmin();
    const row = stockRow(page, `${TEE} XL`);
    const snapshot = async () => [await pricesInDb(), await stockInDb('DROP02')];
    await row.plus.click();
    ok('«+» із входом', await until(row.done, 'Збережено: було 2, стало 3'), 'Збережено: було 2, стало 3');
    const before = await snapshot();

    await context.clearCookies();
    const tee = priceForm(page, TEE);
    await tee.edit();
    await tee.regular.fill('1');
    await tee.sale.fill('');
    await tee.save.click();
    await tee.confirm.click();
    ok('вхід завершився: ціна', await until(tee.error, EXPIRED), EXPIRED);
    ok('вписане на місці', await tee.values(), ['1', '', false]);
    await row.plus.click();
    ok('вхід завершився: «+»', await until(row.error, EXPIRED), EXPIRED);
    ok('у базі без змін', await snapshot(), before);

    const [stockAction, priceAction] = state.actions;
    for (const [name, action] of [['ціна', priceAction], ['«+»', stockAction]]) {
      ok(`запит без cookie, ${name}`, (await replay(action)).includes(EXPIRED), true);
    }
    ok('і знову без змін', await snapshot(), before);
    // Ті самі запити із входом працюють, отже відмовило саме через вхід.
    const cookie = `${session[0].name}=${session[0].value}`;
    await replay(stockAction, { cookie });
    ok('той самий «+» із cookie', (await stockInDb('DROP02')).TEE_XL, 4);
    await replay(priceAction, { cookie });
    const teePrice = { _id: 'DROP02-TEE' };
    ok('та сама ціна із cookie', (await db.collection('prices').findOne(teePrice))?.regular, 1);
    await db.collection('prices').deleteOne(teePrice);

    await Promise.all([page.waitForEvent('load'), row.reload.click()]);
    ok('«Оновити сторінку» веде на вхід', await page.getByLabel('Пароль').count(), 1);
    ok('помилки', state.errors, []);
    await context.close();
  },

  async 'вигляд'(ok) {
    const { context, page, state } = await openAdmin({ width: 360, height: 740 });
    ok('360px: немає горизонтального скролу', await sidewaysScroll(page), [0, true]);
    const rows = await page.getByRole('group').evaluateAll((all) =>
      all.map((group) => {
        const boxes = [...group.querySelectorAll('button, input')].map((el) => el.getBoundingClientRect());
        return {
          line: boxes.length === 3 && boxes.every((b) => b.top === boxes[0].top),
          order: boxes[0].right <= boxes[1].left && boxes[1].right <= boxes[2].left,
          inside: boxes[0].left >= 0 && boxes[2].right <= innerWidth,
        };
      }),
    );
    ok(
      'поле, «−» і «+» в один рядок',
      [rows.length, rows.every((r) => r.line && r.order && r.inside)],
      [12, true],
    );
    /** Скільки цілей виміряно і які з них замалі. */
    const small = () =>
      page.locator('main').evaluate((main) => {
        const targets = [...main.querySelectorAll('button, input')]
          // Перемикач натискають за весь його рядок.
          .map((el) => (el.type === 'checkbox' ? el.closest('label') : el))
          .map((el) => [el.textContent || el.id, el.getBoundingClientRect()]);
        const bad = targets
          .filter(([, { width, height }]) => width < 44 || height < 44)
          .map(([name, { width, height }]) => `${name}: ${width}×${height}`);
        return [targets.length, bad];
      });
    // «Змінити ціну чи акцію» на кожній із 4 речей і по 3 цілі на кожен із 12 розмірів.
    ok('цілі дотику щонайменше 44px', await small(), [40, []]);

    const tee = priceForm(page, TEE);
    await tee.edit();
    ok('і у відкритій формі', await small(), [44, []]);
    ok('360px з формою: немає горизонтального скролу', await sidewaysScroll(page), [0, true]);
    const ring = () =>
      tee.toggle.evaluate((el) => {
        const { outlineStyle, outlineWidth } = getComputedStyle(el);
        return [document.activeElement === el, outlineStyle, outlineWidth];
      });
    const idle = await ring();
    await tee.sale.focus();
    await page.keyboard.press('Tab');
    ok('фокус перемикача видно', [idle[1], await ring()], ['none', [true, 'solid', '2px']]);

    await page.keyboard.press('Space');
    await tee.save.click();
    ok('і в підтвердженні цілі не менші', await small(), [44, []]);
    await page.setViewportSize({ width: 390, height: 844 });
    ok('390px: немає горизонтального скролу', await sidewaysScroll(page), [0, true]);
    await page.screenshot({ path: shot('admin-confirm-390x844') });
    await tee.cancel.click();
    await page.screenshot({ path: shot('admin-edit-390x844') });
    await page.reload({ waitUntil: 'networkidle' });
    await page.screenshot({ path: shot('admin-390x844') });
    // Фото нижче екрана вантажаться ліниво: до знімка всієї сторінки їх треба прогорнути.
    for (const img of await page.locator('section img').all()) await img.scrollIntoViewIfNeeded();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: shot('admin-390-full'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });
    ok('1280px: немає горизонтального скролу', await sidewaysScroll(page), [0, true]);
    await page.screenshot({ path: shot('admin-1280x800') });
    await page.screenshot({ path: shot('admin-1280-full'), fullPage: true });
    ok('помилки', state.errors, []);
    await context.close();
  },

  async 'база зупинена'(ok) {
    const { context, page, newPage, state } = await openAdmin();
    const long = priceForm(page, LONG);
    await long.edit();
    await long.toggle.click();
    await saveAs(ok, 'акція перед зупинкою', long, [
      'Акція: вимкнена → увімкнена',
      'Покупець платитиме: 3200 → 2900 грн',
    ]);
    const sale = [200, 2, ['Знижка2900 грн замість 3200']];
    ok('головна', await openHome(), sale);

    await long.edit();
    await long.regular.fill('3300');
    await long.save.click();
    const second = await newPage();
    await go(second, ADMIN);
    const row = stockRow(second, `${LONG} L`);
    await row.amount.fill('7');

    const killed = docker('kill', container);
    if (killed.status !== 0) throw new Error(`База не зупинилась: ${killed.stderr}`);
    const [answer] = await Promise.all([
      second.waitForResponse((res) => res.request().method() === 'POST'),
      long.confirm.click(),
      row.plus.click(),
    ]);
    ok('ціна: повідомлення', await until(long.error, PRICE_UNSURE), PRICE_UNSURE);
    ok('ціна: вписане на місці', [await long.values(), await long.unsaved()], [['3300', '2900', true], 0]);
    ok('ціна: є «Оновити сторінку»', await long.reload.count(), 1);
    // Обрив не дав би відповіді зовсім. Кирилицю тут не звірити: тип відповіді
    // без кодування, і Chrome віддає її літери зіпсованими.
    ok(
      '«+»: відмовив сам сервер, а не обрив',
      [answer.status(), (await answer.text()).includes('"ok":false')],
      [200, true],
    );
    ok('«+»: повідомлення', await until(row.error, STOCK_UNSURE), STOCK_UNSURE);
    ok('«+»: вписане на місці', await row.amount.inputValue(), '7');
    await row.amount.fill('8');
    ok('«+»: рядок заблоковано', [await row.error(), ...(await locked(row.minus, row.plus))], [
      STOCK_UNSURE,
      true,
      true,
    ]);

    ok('головна відкривається з кешем', await openHome(), sale);
    await Promise.all([second.waitForEvent('load'), row.reload.click()]);
    const down = second.locator('main').getByRole('alert');
    ok('адмінка каже про базу', await down.allInnerTexts(), ['База не відповідає. Онови сторінку']);
    ok('і не показує вигаданих цін', await second.locator('section').count(), 0);
    ok('помилки', state.errors, []);
    await context.close();
  },
};

/** Нова копія тієї ж збірки: пам'ять порожня, кеш на диску видалено, бази немає. */
async function emptyCache(ok) {
  const { context, page } = await open();
  const res = await page.goto(`${base}/`);
  const buttons = await page.getByRole('button', { name: /^Забрати/ }).count();
  ok('головна відкривається, акції немає', [res.status(), buttons, await badges(page)], [200, 2, []]);
  ok('з цінами з коду', (await description(page)).includes('Футболка 2600 грн, лонгслів 3200 грн.'), true);
  await context.close();
}

async function main() {
  const { chromium } = loadPlaywright();
  const uri = startDb();
  await build();
  clearPriceCache();
  const client = await new MongoClient(uri).connect();
  db = client.db('shop');
  let server = await startServer(uri);
  base = server.base;
  browser = await chromium.launch({ channel: 'chrome' });

  /** false — група обірвалася. */
  const run = (name, group) =>
    group(checker(name)).then(
      () => true,
      (err) => {
        checker(name)('група обірвалася', err.message.slice(0, 600), null);
        return false;
      },
    );

  const started = Date.now();
  const entered = await Promise.all(Object.entries(loginGroups).map(([name, g]) => run(name, g)));
  let alive = entered.every(Boolean);
  const rest = {
    ...groups,
    async 'назовні'(ok) {
      // Заявки створено по-справжньому: повідомлення про них далі комп'ютера не пішли.
      ok('сервер пробував лише Telegram, і його заблоковано', server.outside(), ['api.telegram.org']);
    },
    async 'порожній кеш без бази'(ok) {
      await server.stop();
      clearPriceCache();
      server = await startServer(uri);
      base = server.base;
      await emptyCache(ok);
    },
  };
  for (const [name, group] of Object.entries(rest)) {
    if (alive) alive = await run(name, group);
    else checker(name)('група НЕ ЗАПУСКАЛАСЯ', 'обірвалася попередня', null);
  }
  console.log(`Перевірки тривали ${Math.round((Date.now() - started) / 1000)} с`);

  await browser.close();
  await server.stop();
  await client.close();
  return verdict();
}

process.exit(
  await main().catch((err) => {
    console.error(err);
    return 2;
  }),
);
