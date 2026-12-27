# Термохромний дроп: план реалізації

> Виконується скілом lcd-spec, етап 6. Прогрес живе в tasks.md і ledger.md.

**Goal:** до 31.12.2026 запустити продаж футболки «Димна Суміш 2017» і лонгсліва «ОБожеМій» на одній головній зі спільним кошиком і знижкою, що завершується сама.

**Architecture:** Обидві речі є однією одиницею продажу `DROP02` з шістьма варіантами в одному документі складу, тому логіка резерву, оплати й повернень не змінюється. Ціни рахує сервер з урахуванням часу й передає сторінці готовими. Кошиком володіє `CheckoutProvider`, його читають обидва блоки товару й вікно замовлення.

**Tech Stack:** Next.js 16.2.6, React 19.2.4, TypeScript, CSS Modules, MongoDB, zod 3, vitest 4, sharp (вже встановлений разом із Next), ffmpeg на комп'ютері розробника.

**Spec:** proposal.md, specs/, design.md, grilling.md у цій зміні.

## Global Constraints

- Ідентифікатор одиниці продажу `DROP02`, ключі варіантів `TEE_M`, `TEE_L`, `TEE_XL`, `LONG_M`, `LONG_L`, `LONG_XL`, саме в такому порядку.
- Назви: «Футболка «Димна Суміш 2017»», «Лонгслів «ОБожеМій»». Матеріал: «коттон термохром». Рядок у блоці: «Коттон термохром · сіра, від тепла світлішає» для футболки, «Коттон термохром · сірий, від тепла світлішає» для лонгсліва. Якорі: `futbolka`, `longsliv`.
- Ціни: футболка 2600, зі знижкою 2500; лонгслів 3200, зі знижкою 3000. Валюта UAH, у тексті «грн».
- Знижка діє, коли `startsAt <= now < endsAt`; `endsAt` = `2027-01-01T00:00:00+02:00`; `startsAt` = початок дня запуску за Києвом, до запуску `2026-12-28T00:00:00+02:00`.
- Ліміт 10 штук на весь кошик.
- Фон `#081564`, другорядний текст `#AEB8E6`, акцент і помилки `#FF8A7A`, основний текст `#FFFFFF`. Контраст тексту не менше 4.5:1, елементів керування й фокуса не менше 3:1.
- Вигляд `/pedal`, її вікна замовлення й екрана подяки не змінюється.
- `lib/inventory.ts`: наявні функції не змінюються, дозволено лише додати нову функцію читання.
- Перед роботою з API Next.js читати відповідний файл у `node_modules/next/dist/docs/`: ця версія відрізняється від звичної.
- Файл у `public/` ніколи не перезаписується новим вмістом: нове фото, відео чи лого отримує нове ім'я.
- Папки `new/` і `source-assets/` не комітяться.
- Нових npm-пакетів немає.
- Локальний `.env` може вести на справжню базу, WayForPay і Telegram. Сервер для перевірок запускається лише з підміненими `MONGODB_URI`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `WAYFORPAY_SECRET_KEY`. Відповіді `/api/stock` і `/api/checkout` у браузерних перевірках підміняються, крім окремих проходів «форма → сервер» у 3.1 і 4.2: там `/api/checkout` справжній, а `MONGODB_URI` є `mongodb://127.0.0.1:1`, тож резерву, заявки й Telegram не буде. `window.Wayforpay` завжди замінено фальшивим класом, який лише записує параметри.
- Робота йде в гілці `feat/thermo-drop`. У `main` нічого не потрапляє до дозволу власника.
- Коміти: Conventional Commits англійською, 1-2 речення про суть, без номерів рішень, без статусів перевірок і без `Co-Authored-By`.

## Verification

Перші три команди незалежні й запускаються одночасно, збірка йде після них:

- `npm test`
- `npx tsc --noEmit`
- `npm run lint`
- `npm run build`
- `openspec validate add-thermo-drop --strict`
- `node openspec/changes/add-thermo-drop/checks/home.mjs` від задачі 3.2: браузерні перевірки, до хвилини
- Знімки головної, `/pedal`, `/offer`, `/returns` і 404 на 1440×900 і 390×844, а також головної на 375×667 і 375×553.

Початковий стан на 27.12.2026: 181 тест проходить, типи й лінтер чисті.

## Review Focus

1. Safari на iPhone з видимими панелями лишає близько 553 px висоти: кнопка «Забрати» має лишитися на екрані. Власник: 3.2.
2. У браузері лежить пошкоджений або старий кошик: невідомі ключі, дробові чи від'ємні числа, більше 10 штук. Власник: 1.3.
3. Покупець хоче 3 штуки, а лишилося 2: наявність каже «є», але резерв не проходить. Покупець має побачити назву й розмір. Власник: 1.2.
4. Годинник на телефоні покупця відстає або поспішає: ціна береться лише із сервера. Власник: 1.1.
5. Швидкі натискання «+» у двох блоках біля ліміту 10. Власник: 1.3.

## File Structure

| Файл | Відповідальність |
|---|---|
| `lib/products.ts` | Реєстр: `DROP02`, його дві речі, варіанти, ціни, ознака продажу |
| `lib/pricing.ts` (новий) | Чинна ціна варіанта, сума кошика, прайс для показу |
| `lib/cart.ts` (новий) | Чиста логіка кошика: зміна кількості, ліміт, відновлення, наявність |
| `lib/checkoutSchema.ts` | Перевірка замовлення, поле побаченої суми |
| `lib/inventory.ts` | Додається лише читання варіантів, яких не вистачає |
| `lib/ordersSheet.ts`, `lib/telegram.ts` | Назви речей для менеджерів |
| `lib/structuredData.ts` | Розмітка окремо для кожної речі |
| `app/api/checkout/route.ts`, `app/api/stock/route.ts` | Правила продажу, суми й наявності |
| `components/Checkout/CheckoutProvider.tsx` | Володіє кошиком, прайсом і наявністю |
| `components/Checkout/CartLines.tsx` (новий) | Рядки кошика у вікні замовлення |
| `components/DropItem/*` (новий) | Один екран товару: ціна, розміри, кнопка |
| `components/Gallery/*` (новий) | Горизонтальна карусель фото й відео |
| `components/ScrollHint/*` (новий) | Стрілка вниз |
| `components/WheelSnap/*`, `lib/wheelSnap.ts` (нові) | Перехід колесом миші на сусідній блок |
| `scripts/prepare-thermo-assets.mjs` (новий) | Фото, відео, лого й картинка для соцмереж |
| `scripts/stock-variants.json` (новий) | Порядок і назви варіантів для команди залишків |
| `lib/__tests__/helpers/fakeMongo.ts` (новий) | Спільна фальшива база для тестів |
| `openspec/changes/add-thermo-drop/checks/*` (нові) | Браузерні перевірки й порівняння знімків |
| `DESIGN.md` (новий) | Кольори, шрифти, відступи й компоненти синьої теми |

---

### Task 1.1: Реєстр DROP02 і ціни за часом

**Files:**
- Modify: `lib/products.ts:9-191`
- Create: `lib/pricing.ts`
- Modify: `scripts/seed-stock.mjs:1-60`
- Create: `scripts/stock-variants.json`, `openspec/changes/add-thermo-drop/checks/pedal-baseline.mjs`
- Test: `lib/__tests__/products.test.ts`, `lib/__tests__/pricing.test.ts`, `lib/__tests__/orderReference.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `PRODUCT_IDS = ['DROP01', 'PEDAL01', 'DROP02']`
  - `Product.forSale: boolean`; `Product.items?: DropItem[]`
  - `Sale { price: number; startsAt: string; endsAt: string }`; `ProductVariant.price?: number`; `ProductVariant.sale?: Sale`
  - `DropItem { key: 'tee' | 'long'; anchor: 'futbolka' | 'longsliv'; name: string; title: string; addLabel: string; material: string; warmthNote: string; sku: string; variantKeys: string[]; slides: Slide[]; thumb: string; ogImage: string; schemaDescription: string }`, де `name` є «Димна Суміш 2017», а `title` є «Футболка «Димна Суміш 2017»»
  - `Slide = { kind: 'image'; src: string; alt: string } | { kind: 'video'; src: string; poster: string; alt: string }`
  - `CheckoutTheme = 'ink' | 'acid' | 'smoke'`, у `DROP02` стоїть `'smoke'`
  - `itemOfVariant(product: Product, key: string): DropItem | null`
  - `variantTitle(product: Product, key: string): string`, наприклад «Футболка «Димна Суміш 2017» L»; для товарів без `items` повертає мітку варіанта
  - `VariantPrice { regular: number; current: number; sale: { startsAt: string; endsAt: string } | null }`; `PriceList = Record<string, VariantPrice>`
  - `priceList(product: Product, now: Date): PriceList`; `cartTotal(prices: PriceList, sizes: Record<string, number>): number`
  - `saleLabel(sale: { startsAt: string; endsAt: string }): string`, дає «знижка 28.12–31.12»; `saleLastDay(endsAt: string): string`, дає `2026-12-31`
- Integration points: `getProduct`, `variantKeys`, `positionName`, `ORDER_REF_RE` (будується з `PRODUCT_IDS`), `VARIANTS` у `seed-stock.mjs`.

**Behavior:**
- 31.12.2026 23:59:59 за Києвом футболка коштує 2500, лонгслів 3000. 01.01.2027 00:00:00 вони коштують 2600 і 3200, а `sale` дорівнює `null`.
- До `startsAt` діє звичайна ціна.
- `saleLabel` дає «знижка 28.12–31.12», а `saleLastDay` `2026-12-31` і на комп'ютері з поясом UTC, і з київським.
- Футболка M ×1, футболка L ×1 і лонгслів XL ×1 під час знижки дають 8000.
- Педаль коштує 13000 без знижки в будь-який час. Товар без ціни варіанта бере `Product.price`.
- `positionName` для `TEE_L` дає «Футболка «Димна Суміш 2017» (L)».
- `DROP01.forSale` є `false`, у педалі й `DROP02` стоїть `true`. `DEFAULT_PRODUCT_ID` лишається `DROP01`.
- Номер `DROP02-` з часом і суфіксом розпізнається як товар `DROP02`.
- `npm run seed:stock -- DROP02` без чисел показує стан, із шістьма числами друкує назву речі й розмір біля кожного числа до запису в базу. Ключі зі `stock-variants.json` збігаються з `variantKeys` кожного товару реєстру. Інша кількість чисел дає помилку з переліком очікуваного порядку.

**Boundaries:** API, сторінки й компоненти не змінюються. Слайди посилаються на імена файлів із задачі 2.1. Команда `seed:stock` у цій задачі до бази не запускається.

**Verify:**
- `npx vitest run lib/__tests__/products.test.ts lib/__tests__/pricing.test.ts lib/__tests__/orderReference.test.ts` проходить
- та сама команда з `TZ=UTC` і з `TZ=Europe/Kyiv` проходить
- `MONGODB_URI=mongodb://127.0.0.1:1 node scripts/seed-stock.mjs DROP02 1 2 3 4 5 6` друкує шість назв із числами й завершується помилкою з'єднання
- `MONGODB_URI=mongodb://127.0.0.1:1 node scripts/seed-stock.mjs DROP02 1 2` завершується з кодом 1 і переліком шести позицій до звернення в базу

**Step 0: Еталон педалі.** До будь-яких змін коду зняти скриптом `pedal-baseline.mjs` сторінку `/pedal`, її вікно замовлення й екран подяки `/pedal?paid=1` на 1440×900 і 390×844 у `.work/pedal-before/`. Анімації вимкнені, `MONGODB_URI` той самий недосяжний, що й у пізніших порівняннях. Скрипт уміє й порівняти нові знімки з еталоном за пікселями через `sharp`. Два запуски поспіль на незміненому коді мають збігтися.

**Step 1: Тести.** У `pricing.test.ts` описати межі знижки, підпис дат, змішану суму 8000, суму після знижки 8400 для того самого кошика й незмінну педаль. Очікувані числа вписати руками. У `products.test.ts` замінити тест «рівно два товари з унікальними шляхами» на перевірку унікальності шляхів лише серед `forSale`, додати склад `DROP02`, назви, позиції та збіг `stock-variants.json` з реєстром.

**Step 2: Побачити падіння.** Запустити першу команду з Verify, очікується FAIL через відсутні `DROP02` і `lib/pricing.ts`.

**Step 3: Реалізація.** Розширити типи реєстру, додати `DROP02` за D1, D6 і D8 та `lib/pricing.ts`. Порядок слайдів узяти з D4. Додати порядок і назви в `seed-stock.mjs`.

**Step 4: Побачити успіх.** Повторити обидві команди з Verify, потім `npx tsc --noEmit`.

**Step 5: Commit**

`git commit -m "feat(catalog): add the thermo tee and longsleeve with a dated discount"`

### Task 1.2: Прийом спільного замовлення на сервері

**Files:**
- Modify: `lib/checkoutSchema.ts:33-85`, `app/api/checkout/route.ts:20-188`, `app/api/stock/route.ts:15-36`
- Modify: `lib/inventory.ts` (нова функція після `currentAvailability`), `lib/ordersSheet.ts:61-90`, `lib/telegram.ts:38-65`
- Create: `lib/__tests__/helpers/fakeMongo.ts` (винести з `lib/__tests__/inventory.test.ts:69`), `lib/__tests__/helpers/checkoutResponses.ts` (зразки обох `409`)
- Test: `app/api/checkout/route.test.ts`, `app/api/stock/route.test.ts`, `app/api/wayforpay-callback/route.test.ts`, `lib/__tests__/inventory.test.ts`, `lib/__tests__/ordersSheet.test.ts`, `lib/__tests__/telegram.test.ts`, `lib/__tests__/checkout-schema.test.ts`

**Interfaces:**
- Consumes: `priceList`, `cartTotal`, `PriceList`, `variantTitle`, `Product.forSale` із 1.1
- Produces:
  - необов'язкове поле запиту `expectedAmount?: number`
  - `409 { error: 'price-changed', amount: number, prices: PriceList }`
  - `409 { error: 'out-of-stock', availability: Record<string, boolean>, missing: string[] }`, де `missing` є ключами варіантів, яких не вистачає
  - `missingVariants(db: Db, productId: string, counts: VariantCounts): Promise<string[]>`
- Integration points: `POST /api/checkout`, `GET /api/stock`, `paidOrderRow` з колбека WayForPay, `formatPendingOrderMessage`.

**Behavior:**
- Порядок перевірок: формат, товар, `forSale`, сума, резерв. До резерву база не змінюється.
- Футболка M ×1, L ×1 і лонгслів XL ×1 під час знижки: сума 8000, три позиції з цінами 2500, 2500, 3000, один резерв і одна заявка.
- `expectedAmount` 5500 після півночі 1 січня дає `price-changed` із сумою 5800, без резерву, заявки й Telegram. Без цього поля замовлення працює як раніше.
- Замовлення `DROP01` дає `409 out-of-stock`, де всі розміри `false`, без звернення до складу. `/api/stock` для `DROP01` і без параметра повертає всі `false`, навіть коли база недоступна.
- Якщо хочуть 3 лонгсліви L, а є 2, `missing` містить `LONG_L`, `availability.LONG_L` лишається `true`, футболки з того самого кошика не резервуються. Точний залишок у відповідь не потрапляє.
- Момент часу береться один раз на запит: перевірка суми, заявка, підпис і позиції WayForPay мають ту саму ціну навіть опівночі. Якщо годинник переходить на 01.01 00:00:01 під час роботи з базою, усюди лишається 5500 і ціни 2500 та 3000.
- 11 штук разом відхиляються, 10 приймаються.
- Рядок таблиці: «Футболка «Димна Суміш 2017» L ×2 + Лонгслів «ОБожеМій» M ×1», кількість 3. Для `DROP01` і педалі рядок не змінюється.
- Telegram для `DROP02` показує назви з розмірами без технічних ключів. Для педалі текст не змінюється.
- Замовлення `DROP02`, створене 31.12 о 23:55 і оплачене 01.01 о 00:02, приймається зі старою сумою. Колбек з хибним підписом нічого не змінює.
- Оплата й повернення старого замовлення `DROP01` дають ті самі повідомлення, що й раніше.

**Boundaries:** наявні функції `lib/inventory.ts`, колбек WayForPay і підписи не змінюються. Клієнтський код не змінюється.

**Verify:**
- `npx vitest run app/api/checkout app/api/stock app/api/wayforpay-callback lib/__tests__/inventory.test.ts lib/__tests__/ordersSheet.test.ts lib/__tests__/telegram.test.ts lib/__tests__/checkout-schema.test.ts` проходить

**Step 1: Тести.** Створити тести маршрутів за зразком `app/api/novaposhta/route.test.ts`: підмінити `getDb`, Telegram і змінні середовища, а час зафіксувати через `vi.setSystemTime`. Для переходу через північ перевести годинник усередині підміненого `getDb`: зупинений годинник не помітить подвійного читання часу. Колбек перевірити підписаним тілом. Описати кожен пункт Behavior. Додати до тестів таблиці й Telegram змішане замовлення і старе `DROP01`.

**Step 2: Побачити падіння.** Запустити команду з Verify, очікується FAIL на `price-changed`, `missing`, `DROP01` і назвах.

**Step 3: Реалізація.** Замінити `product.price * totalCount` на `cartTotal`, а однакову `productPrice` на ціну кожної позиції. Додати перевірки `forSale` та `expectedAmount` до резерву. Назви для менеджерів брати з `variantTitle`.

**Step 4: Побачити успіх.** Повторити команду з Verify, потім увесь `npm test`.

**Step 5: Commit**

`git commit -m "feat(checkout): accept tees and longsleeves in one order"`

### Task 1.3: Кошик у CheckoutProvider

**Files:**
- Create: `lib/cart.ts`
- Modify: `components/Checkout/CheckoutProvider.tsx:1-38`, `components/Checkout/CheckoutForm.tsx:50-215`, `components/Checkout/useSoldOut.ts:16-37`, `components/ThankYou/ThankYou.tsx:20-65`, `app/pedal/page.tsx:102-105`, `app/page.tsx:15-32`
- Test: `lib/__tests__/cart.test.ts`

**Interfaces:**
- Consumes: `PriceList`, `cartTotal`, `priceList` із 1.1; `emptySizes`, `restoreDraftSizes`, `totalQuantity` з `lib/checkoutSchema.ts`
- Produces:
  - `changeQuantity(product: Product, sizes: Record<string, number>, key: string, delta: 1 | -1): Record<string, number>`
  - `restoreCart(product: Product, raw: unknown): Record<string, number>`
  - `payableSizes(sizes: Record<string, number>, available: Record<string, boolean>): Record<string, number>`, де недоступні варіанти мають 0
  - `CheckoutProvider({ product, prices, children }: { product: Product; prices: PriceList; children: ReactNode })`
  - `useCheckout()` повертає `{ isOpen, open, close, product, prices, setPrices, sizes, changeSize, clearCart, available, applyAvailability, payable, total, count }`, де `payable`, `total` і `count` рахують лише доступне
- Integration points: `CheckoutForm` перестає володіти кількостями й читає їх із контексту. `useSoldOut` читає `available` із контексту. Запит `/api/stock` робить лише провайдер: під час завантаження сторінки, кожного відкриття вікна й повернення на вкладку, а поки хоч один варіант недоступний, ще раз на хвилину, не більше 15 разів поспіль і лише на видимій вкладці. Так кнопка «Розпродано» оживає, коли чужий або власний резерв звільниться. Викликають `BuyOverlay`, `PedalBuy`, `CheckoutForm`. `ThankYou` очищує кошик і чернетку, коли показує успіх. `validateCheckout` і тіло запиту беруть `payable` як `sizes`; позначка торкання розмірів і пульс ціни працюють далі.

**Behavior:**
- Кошик зберігається під ключем `isus-cart-v1:<id товару>`, контакти лишаються в чернетці `isus-checkout-draft-v2:<id товару>`. Перший показ на сервері й у браузері однаковий: кошик читається після монтування.
- Невідомі ключі, дробові й від'ємні числа відкидаються. Збережений кошик понад 10 штук обрізається до 10 у порядку варіантів.
- Одинадцята річ не додається, хоч би в якому блоці натиснули «+». Швидкі натискання не гублять кількості.
- Розпродана річ лишається в кошику, але не входить у `payable`, суму й кількість. Коли вона знову в наявності, вона знову рахується.
- Перший запис після монтування не затирає збережений кошик.
- Педаль завжди має 1 штуку, її чернетка й поведінка не змінюються.
- Кошик і чернетка очищуються рівно тоді, коли покупець бачить екран успіху, або коли віджет підтвердив оплату. Поки статус перевіряється й на екрані невдачі вони зберігаються. Для `paid=1` успіхом є `paid`, `unknown` і `pending` після всіх спроб, для `paid=0` лише `paid`.
- Прайс приходить із сервера. Клієнт не обчислює ціну за власним годинником.
- Головна з цієї задачі продає `DROP02`: наявна кнопка відкриває вікно, де до 3.1 всі шість позицій вибираються через наявний `VariantPicker`. Так гілка лишається робочою після кожної задачі.

**Boundaries:** вигляд вікна замовлення не змінюється. Відповіді `price-changed` і `missing` обробляє 3.1.

**Verify:**
- `npx vitest run lib/__tests__/cart.test.ts` проходить
- `npx tsc --noEmit` і `npm run lint` чисті

**Step 1: Тести.** У `cart.test.ts` описати ліміт на два товари разом, зменшення до нуля, пошкоджене сховище, обрізання 12 штук до 10, недоступну річ поза сумою, її повернення в суму й незмінну педаль.

**Step 2: Побачити падіння.** Запустити першу команду з Verify, очікується FAIL через відсутній `lib/cart.ts`.

**Step 3: Реалізація.** Винести логіку в `lib/cart.ts`, перенести стан кошика й наявності в `CheckoutProvider`, передати `prices` з обох сторінок.

**Step 4: Побачити успіх.** Повторити команди з Verify. У браузері з підміненими ключами відкрити `/pedal`: вікно показує 1 педаль і 13000, форма зберігає контакти після перезавантаження, `pedal-baseline.mjs` не бачить різниці з еталоном.

**Step 5: Commit**

`git commit -m "refactor(checkout): move the cart into the checkout provider"`

### Task 2.1: Фото, відео й лого

**Files:**
- Create: `scripts/prepare-thermo-assets.mjs`
- Modify: `package.json:5-14`, `.gitignore:3-6`
- Create: `public/thermo-tee-1.webp` … `public/thermo-tee-6.webp`, `public/thermo-long-1.webp` … `public/thermo-long-7.webp`, `public/thermo-tee.mp4`, `public/thermo-long.mp4`, `public/thermo-tee-poster.webp`, `public/thermo-long-poster.webp`, `public/logo-dymna.png`, `public/og-thermo.jpg`, `public/og-thermo-tee.jpg`, `public/og-thermo-long.jpg`

**Interfaces:**
- Consumes: назви файлів у `Slide.src`, `poster`, `DropItem.thumb`, `DropItem.ogImage` із 1.1
- Produces: файли, перелічені вище; команда `npm run assets:thermo`
- Integration points: `lib/products.ts`, `components/Header/Header.tsx`, `app/page.tsx`, `app/layout.tsx`.

**Behavior:**
- Фото: WebP шириною 1400, кожне до 350 КБ. Порядок номерів: футболка `01_sira`, `02_dolonia`, `04_prynt`, `05_slid_doloni`, `06_komir`, `03_bila`; лонгслів `01_pered_siryi`, `03_pered_dym`, `04_spyna_sira`, `06_spyna_dym`, `07_rukav`, `02_pered_bilyi`, `05_spyna_bila`.
- Відео: футболка з `Dymna_reel_v7_1.mp4`, лонгслів із `Dymna_reel_v7.mp4`. H.264, без звукової доріжки, до 2.5 МБ кожне, початок відтворення без повного завантаження.
- Лого: біле, прозоре тло, 944×183, взяте із шару `Layer 1` файлу `header.tif`. Скрипт завершується з помилкою, якщо шар не знайдено або картинка порожня.
- Картинка для соцмереж 1200×630 показує обидві речі на `#081564`, картинки товарів показують по одній речі.
- Повторний запуск дає ті самі файли й не чіпає інших у `public/`.

**Boundaries:** `new/` лишається на місці й додається в `.gitignore`. Старі файли в `public/` не видаляються, бо їх кешують браузери й використовують старі посилання.

**Verify:**
- `npm run assets:thermo` завершується з кодом 0 і друкує розмір кожного файлу
- `ffprobe -v error -show_entries stream=codec_type -of csv public/thermo-tee.mp4` показує лише `video`, так само для `thermo-long.mp4`

**Step 1: Перевірка, яка падає.** Додати в `products.test.ts` тест: кожен файл із `slides`, `poster`, `thumb` і `ogImage` товару `DROP02` існує в `public/`. Запустити, очікується FAIL з переліком відсутніх файлів.

**Step 2: Реалізація.** Написати скрипт на `sharp` і `ffmpeg`. Розбір шару TIFF: тег 37724, блок `Layr`, канали стиснуті PackBits, байти в порядку little-endian. Для лого взяти лише канал прозорості, а колір зробити білим.

**Step 3: Побачити успіх.** Виконати команди з Verify й тест із кроку 1. Переглянути всі 13 фото, два кадри з відео й лого на `#081564`.

**Step 4: Commit**

`git commit -m "feat(assets): add thermo drop photos, videos and the band logo"`

### Task 2.2: Синя тема сайту

**Files:**
- Create: `DESIGN.md`
- Modify: `AGENTS.md`, `app/globals.css:1-100`, `app/layout.tsx:38-45`, `components/Header/Header.tsx`, `components/Header/Header.module.css`, `components/Footer/Footer.module.css`, `components/Legal/LegalPage.module.css`, `app/not-found.tsx:10`, `app/maintenance/page.tsx`, `app/page.tsx`, `lib/products.ts:51`, `app/not-found.module.css`, `app/error.module.css`, `app/maintenance/maintenance.module.css`, `components/ThankYou/ThankYou.module.css`, `components/Checkout/CheckoutModal.module.css:33-95`
- Test: `lib/__tests__/theme.test.ts`

**Interfaces:**
- Consumes: `public/logo-dymna.png` із 2.1; тема `smoke` із 1.1
- Produces: CSS-змінні `--page-bg`, `--page-text`, `--page-muted`, `--page-accent`, `--page-line`, `--header-h`; стилі `[data-theme='smoke']` для вікна замовлення й екрана подяки
- Integration points: `Header` на головній, 404 і «Тимчасово не працюємо». `LegalPage` на `/offer` і `/returns`. `PedalHeader`, `PedalFooter` і `/pedal` мають власні стилі.

**Behavior:**
- Головна, `/offer`, `/returns`, 404, сторінка помилки й «Тимчасово не працюємо» мають фон `#081564` і читабельний текст. Візерунка з колючками на них немає.
- Краї сторінки під час перетягування за межу сині, смуга браузера `#081564`.
- `/pedal` на знімках до й після збігається, включно з вікном замовлення. Краї сторінки під час перетягування і колір смуги браузера на `/pedal` теж лишаються як були. Значення `--ink`, `--bg`, `--grey` і `--red` не змінюються, бо їх використовує педаль.
- Лого має текстову назву «Димна Суміш», на 390 px видно повністю. Підпису «DROP 01 // …» у хедері більше немає: `Header` не приймає `caption`, поле `headerCaption` прибрано з реєстру.
- У темі `smoke` немає тексту, дрібнішого за 11 px.
- Кожна пара кольорів тексту й фону з `DESIGN.md` має контраст не менше 4.5:1.

**Boundaries:** тексти сторінок змінює 4.1. Розмітка вікна замовлення змінюється в 3.1. Нові шрифти не додаються.

**Verify:**
- `npx vitest run lib/__tests__/theme.test.ts` проходить
- `node "$HOME/.claude/skills/design-builder/scripts/design-system.mjs" check DESIGN.md` завершується з кодом 0
- Знімки шести сторінок і `/pedal` на 1440×900 і 390×844

**Step 1: Еталон.** Переконатися, що `pedal-baseline.mjs` до змін цієї задачі не бачить різниці з еталоном із 1.1.

**Step 2: Тест.** У `theme.test.ts` прочитати змінні з `globals.css` і порахувати контраст для основного, другорядного й акцентного тексту, а також кольорів `smoke` із `CheckoutModal.module.css` і межі 3:1 для елементів керування. Очікується FAIL, бо змінних ще немає.

**Step 3: Реалізація.** Створити `DESIGN.md` за форматом скіла `design-builder`, перенести ролі в `globals.css`, замінити використання `--ink`, `--bg`, `--grey` і `--red` у перелічених файлах. Стилі `ink` та `acid` вікна не чіпати. В `AGENTS.md` додати вказівник на `DESIGN.md`.

**Step 4: Побачити успіх.** Виконати команди з Verify й порівняти знімки педалі.

**Step 5: Commit**

`git commit -m "feat(theme): switch the site to the deep blue theme and the band logo"`

### Task 3.1: Вікно замовлення зі спільним кошиком

**Files:**
- Create: `components/Checkout/CartLines.tsx`
- Modify: `components/Checkout/CheckoutForm.tsx`, `components/Checkout/CheckoutModal.tsx:45-71`, `components/Checkout/CheckoutModal.module.css`, `components/Checkout/ProductSummary.tsx`
- Create: `lib/checkoutErrors.ts`
- Delete: `components/Checkout/VariantPicker.tsx`
- Test: `lib/__tests__/checkoutErrors.test.ts`

**Interfaces:**
- Consumes: `useCheckout()` із 1.3; відповіді `409` із 1.2; `variantTitle`, `itemOfVariant`, `DropItem` із 1.1; тема `smoke` із 2.2
- Produces: `checkoutErrorMessage(product: Product, body: unknown, seenAmount: number): { text: string; prices?: PriceList; availability?: Record<string, boolean>; missing?: string[] }`; `CartLines({ missing }: { missing: string[] })`
- Integration points: `CheckoutForm` показує `CartLines` для товарів з `items`, а `ProductSummary` лишається для педалі. Рядок «Додати…» веде до якоря `DropItem.anchor`.

**Behavior:**
- Для кожної вибраної речі видно фото, назву, розмір, «− N +» і ціну. Під час знижки видно обидві ціни.
- У кошику лише футболка: є рядок «Додати лонгслів». Натискання закриває вікно, показує блок лонгсліва, зберігає кошик і контакти. Перехід починається після того, як вікно розблокувало скрол сторінки. Рядка немає, якщо другий товар розпродано або в кошику 10 штук.
- Зменшення до 0 прибирає річ. Порожній кошик показує «Кошик порожній» і кнопку повернення, оплата недоступна.
- `price-changed`: оновлюються ціни й сума, видно «Знижка завершилася. Нова сума: 5800 грн», оплата не починається, доки покупець не натисне ще раз. Якщо нова сума менша за побачену, текст «Ціна змінилася. Нова сума: … грн».
- `out-of-stock` з `missing: ['LONG_L']`: видно «Лонгслів «ОБожеМій» L: такої кількості вже немає. Зменште кількість або приберіть річ», рядок речі позначений, оплата недоступна до зміни кошика, решта кошика й контакти збережені.
- Повністю розпродана річ лишається рядком із текстом «Зараз немає в наявності. Якщо ви щойно скасували оплату, річ звільниться протягом 10 хвилин» і кнопкою «Прибрати». Вона не входить у суму. Якщо доступних речей немає, оплата недоступна.
- Обидва повідомлення стоять біля кнопки оплати, мають `role="alert"` і видимі на 390×844 разом із кнопкою.
- Невідома або пошкоджена відповідь `409` показує загальне повідомлення про помилку.
- Форма надсилає `expectedAmount`.
- Педаль: вікно виглядає й працює як раніше.

**Boundaries:** поля контактів і доставки, віджет WayForPay та його очікування не змінюються.

**Verify:**
- `npx vitest run lib/__tests__/checkoutErrors.test.ts` проходить
- `npx tsc --noEmit` і `npm run lint` чисті

**Step 1: Тести.** У `checkoutErrors.test.ts` описати `price-changed`, `missing` з однією й двома речами, повністю розпроданий розмір, педаль і пошкоджену відповідь.

**Step 2: Побачити падіння.** Запустити першу команду з Verify, очікується FAIL через відсутній модуль.

**Step 3: Реалізація.** Додати `CartLines` і `checkoutErrorMessage`, підключити їх у формі, прибрати `VariantPicker`.

**Step 4: Побачити успіх.** Повторити команди з Verify. У браузері з підміненими відповідями пройти: змішаний кошик, прибирання останньої речі, «Додати лонгслів», обидві помилки `409`, недоступну річ, вікно педалі й порівняння з еталоном. Окремо пройти «форма → сервер» без підміни `/api/checkout`: змінена вручну сума дає `409 price-changed`, правильний змішаний кошик дає `503`, а не `400`. Зразки відповідей для тесту брати з `lib/__tests__/helpers/checkoutResponses.ts`.

**Step 5: Commit**

`git commit -m "feat(checkout): show the shared cart in the order window"`

### Task 3.2: Головна з двома товарами

**Files:**
- Create: `components/DropItem/DropItem.tsx`, `components/DropItem/DropItem.module.css`, `components/ScrollHint/ScrollHint.tsx`, `components/ScrollHint/ScrollHint.module.css`, `components/WheelSnap/WheelSnap.tsx`, `lib/scrollHint.ts`, `lib/wheelSnap.ts`, `openspec/changes/add-thermo-drop/checks/home.mjs`
- Modify: `app/page.tsx`, `app/page.module.css`, `app/globals.css`, `components/PedalSticker/PedalSticker.module.css`, `components/ThankYou/ThankYou.tsx`
- Delete: `components/BuyOverlay/BuyOverlay.tsx`, `components/BuyOverlay/BuyOverlay.module.css`
- Test: `lib/__tests__/scrollHint.test.ts`, `lib/__tests__/wheelSnap.test.ts`

**Interfaces:**
- Consumes: `useCheckout()` із 1.3; `DropItem`, `PriceList` із 1.1; змінні теми з 2.2
- Produces: `DropItemSection({ item }: { item: DropItem })` з місцем під карусель, яке до 3.3 займає перше фото; `hintVisible(idleMs: number, seenSecond: boolean): boolean`; `nextStop(stops: number[], y: number, direction: 1 | -1): number | null`; `wheelGesture(prev: WheelState | null, event: { t: number; deltaY: number }): { state: WheelState; isNew: boolean }`
- Integration points: `app/page.tsx` обгортає обидва блоки одним `CheckoutProvider`. Шрифт `KyivTypeSans` Light оголошений у `BuyOverlay.module.css`, тому його `@font-face` переноситься до `globals.css`. `ThankYou` отримує тему `smoke`.

**Behavior:**
- На 1440×900, 390×844, 375×667 і 375×553 у кожному блоці без скролу видно фото, назву, матеріал із поясненням про тепло, ціну, розміри й «Забрати». Першим зменшується фото.
- Один жест, клавіша PageDown або поштовх колеса переводить на наступний цілий блок. Кілька швидких поштовхів колеса й один жест тачпада до 2.5 с теж дають один блок. Два окремі жести дають два блоки, жест назад працює одразу. Після лонгсліва досяжний футер, назад працює так само.
- Помічник для колеса не діє під час горизонтального руху, масштабування з Ctrl, на низькому екрані та коли відкрите вікно замовлення чи екран подяки. Прототипи: `prototypes/wheel-gesture.mjs` порівнює сталу паузу з розпізнаванням жесту; `prototypes/scroll-snap.mjs`, запуск `node openspec/changes/add-thermo-drop/prototypes/scroll-snap.mjs`. Питання: чи один поштовх переводить на один блок. Результат: лише CSS лишає на місці, з помічником переходить. Обмеження: перевірено тільки в Chrome, події тачпада синтетичні.
- Коли блок вищий за екран (телефон горизонтально, збільшений текст), поекранний скрол вимкнений.
- `/#longsliv` і `/#futbolka` відкривають відповідний блок, хедер його не перекриває.
- Комірка розміру з кількістю 0 є однією кнопкою з назвою «Додати: футболка M», після натискання в ній «− 1 +». Зона дотику не менша за 44×44 px, зміна кількості озвучується. Розпроданий розмір неактивний і підписаний «Розпродано».
- «Забрати» показує кількість і суму всього кошика. Якщо в цьому блоці нічого не вибрано, а кошик не порожній, напис «Оформити кошик · 1 шт. · 2500 грн». Без вибору з'являється «Оберіть розмір», вікно не відкривається. Якщо всі розміри цього товару розпродані, кнопка неактивна з написом «Розпродано».
- Ціна: закреслена звичайна, нова, «знижка 28.12–31.12». Старий і новий розміри ціни названі словами для програм читання з екрана. Без знижки видно лише звичайну ціну.
- Стрілка: видима з 2 до 6 секунди бездіяльності, далі 6 секунд схована й 4 видима по колу. Після появи лонгсліва не показується до перезавантаження. Видима під фокусом, має назву «До лонгсліва». Стоїть над нижнім краєм фото. Зі зменшеним рухом з'являється без анімації.
- Наліпка стоїть біля лівого краю над фото й не перекриває кнопок, розмірів, лічильника чи стрілок на всіх чотирьох розмірах.
- Прихований заголовок сторінки називає обидва нові товари, а назва кожного товару є заголовком другого рівня.
- Перехід до педалі з наліпки й назад працює з наявною анімацією.
- Екран подяки після `/?paid=1` синій.

**Boundaries:** карусель додає 3.3. Описи для пошуку й розмітку товарів змінює 4.1.

**Verify:**
- `npx vitest run lib/__tests__/scrollHint.test.ts lib/__tests__/wheelSnap.test.ts` проходить
- `npx tsc --noEmit` і `npm run lint` чисті
- У браузері на чотирьох розмірах межі кнопки «Забрати» лежать у межах вікна, а межі наліпки й видимої стрілки не перетинаються з елементами керування
- `checks/home.mjs` проходить: розміри, скрол, перетини, кошик після перезавантаження, 844×390 і збільшений до 200% текст

**Step 1: Тести.** У `scrollHint.test.ts` описати моменти 1999, 2000, 5999, 6000, 11999, 12000 і 16000 мс та стан після другого товару. У `wheelSnap.test.ts` описати рух униз і вгору з кожної точки, перший і останній блок та позицію між блоками, а для `wheelGesture` серію 1500 мс, два жести з паузою і без неї та зміну напрямку.

**Step 2: Побачити падіння.** Запустити першу команду з Verify, очікується FAIL через відсутній модуль.

**Step 3: Реалізація.** Скрол зробити засобами CSS із помічником для колеса за D3, лише для головної. Блок зібрати за D2, наліпку перенести за D12. Перенести шрифт до `globals.css` раніше, ніж видаляти `BuyOverlay`.

**Step 4: Побачити успіх.** Виконати команди з Verify і зняти чотири розміри. Перевірити скрол колесом, дотиком, клавішами й посиланням на якір.

**Step 5: Commit**

`git commit -m "feat(home): sell the tee and the longsleeve on one snapping page"`

### Task 3.3: Карусель фото й відео товару

**Files:**
- Create: `components/Gallery/Gallery.tsx`, `components/Gallery/Gallery.module.css`
- Modify: `components/DropItem/DropItem.tsx`
- Delete: `components/ProductHero/ProductHero.tsx`, `components/ProductHero/ProductHero.module.css`

**Interfaces:**
- Consumes: `Slide` із 1.1; файли з 2.1; `DropItemSection` із 3.2
- Produces: `Gallery({ slides, label, eager }: { slides: Slide[]; label: string; eager: boolean })`
- Integration points: `DropItemSection` передає `item.slides`. `eager` є `true` лише у футболки, бо її перше фото є найбільшим елементом першого екрана.

**Behavior:**
- Футболка має 7 кадрів, лонгслів 8. Лічильник показує «1 / 7». Каруселі незалежні.
- Жест убік гортає кадр, жест униз гортає товар. На комп'ютері працюють кнопки й клавіші вліво та вправо. На першому й останньому кадрі відповідна кнопка неактивна.
- Відео грає без звуку по колу лише тоді, коли його кадр видно. Зі зменшеним рухом воно чекає на натискання.
- Відео завантажується не раніше, ніж кадр стає сусіднім або видимим. Решта фото завантажується за потреби.
- Кожне фото має опис українською, білі кадри описані як річ, що посвітлішала від тепла. Прихована назва каруселі каже, чиї це фото.
- Якщо відео не відтворюється, видно його заставку.
- Річ на кожному фото й у відео видно повністю на всіх чотирьох розмірах, поля заповнює синій фон.

**Boundaries:** порядок і склад кадрів задає реєстр. Збільшення фото на весь екран не робиться.

**Verify:**
- `npx tsc --noEmit` і `npm run lint` чисті
- У браузері: гортання кожної каруселі до кінця й назад, пауза відео після переходу до іншого товару, відсутність запиту `.mp4` на першому показі сторінки

**Step 1: Перевірка, яка падає.** Відкрити головну й зафіксувати, що у блоці один кадр без лічильника.

**Step 2: Реалізація.** Зробити рядок кадрів із горизонтальною прив'язкою за D4, стеження за видимістю через `IntersectionObserver`, кнопки й лічильник.

**Step 3: Побачити успіх.** Виконати перевірки з Verify на 390×844 і 1440×900, окремо зі зменшеним рухом. Доповнити й повторити `checks/home.mjs`: кнопка «Забрати» лишилася на екрані. Зняти всі кадри на 375×553 і переглянути.

**Step 4: Commit**

`git commit -m "feat(home): add a photo and video gallery to each product"`

### Task 4.1: Тексти, пошук і соцмережі

**Files:**
- Modify: `lib/structuredData.ts:8-70`, `app/layout.tsx:12-36`, `app/page.tsx`, `app/offer/page.tsx:17-62`, `app/returns/page.tsx:17`, `app/not-found.tsx`, `public/llms.txt`, `README.md`
- Test: `lib/__tests__/structuredData.test.ts`

**Interfaces:**
- Consumes: `priceList`, `DropItem` із 1.1; картинки з 2.1
- Produces: `dropItemLd(product: Product, item: DropItem, prices: PriceList)`; `productLd(product: Product)` для педалі; `generateMetadata()` головної
- Integration points: `app/page.tsx` виводить дві розмітки товарів, `app/pedal/page.tsx` одну.

**Behavior:**
- `priceValidUntil` береться з `saleLastDay`.
- Під час знижки розмітка футболки має ціну `2500` і `priceValidUntil` `2026-12-31`, лонгсліва `3000`. Після знижки `2600` і `3200` без `priceValidUntil`. Педаль має `13000` без `priceValidUntil`.
- Посилання в розмітці ведуть на `/#futbolka` і `/#longsliv`, розміри M, L, XL.
- Опис головної будується під час запиту, тож після півночі показує нову ціну. Загальний опис у `layout.tsx` ціни не містить.
- Картка посилання на головну показує `og-thermo.jpg`.
- В оферті товаром названі футболка «Димна Суміш 2017», лонгслів «ОБожеМій» та інша продукція на сайті.
- На 404 немає «DROP 01» і старої футболки. Описи товарів кажуть, що річ світлішає від тепла. `llms.txt` описує нові товари, звичайні ціни й дати знижки.
- README містить команду залишків для `DROP02` і команду `assets:thermo`.
- Пошук по `app`, `components` і `public/llms.txt` не знаходить «too much яром».

**Boundaries:** інші пункти оферти й умови повернення не змінюються. Записи `DROP01` у реєстрі лишаються.

**Verify:**
- `npx vitest run lib/__tests__/structuredData.test.ts` проходить
- `grep -rn "too much яром" app components public/llms.txt` нічого не знаходить

**Step 1: Тести.** Описати розмітку обох товарів до й після завершення знижки та педаль. Перевірку `priceValidUntil` для `DROP01` прибрати, бо він не продається.

**Step 2: Побачити падіння.** Запустити першу команду з Verify, очікується FAIL через відсутній `dropItemLd`.

**Step 3: Реалізація.** Додати `dropItemLd`, `generateMetadata` головної й оновити тексти.

**Step 4: Побачити успіх.** Виконати команди з Verify. Переглянути HTML головної на сервері з підміненими ключами.

**Step 5: Commit**

`git commit -m "feat(seo): describe the thermo drop in search, social and legal texts"`

### Task 4.2: Повна перевірка й підготовка запуску

**Files:**
- Modify: `lib/products.ts` (лише `startsAt`, якщо день запуску не 28.12)
- Create: `openspec/changes/add-thermo-drop/launch.md`

**Interfaces:**
- Consumes: усі попередні задачі
- Produces: none
- Integration points: `npm run seed:stock`, розгортання на Vercel, кабінет WayForPay.

**Behavior:**
- Усі команди з розділу Verification проходять на фінальному стані гілки.
- Кожен сценарій специфікацій має позначку: який тест або яка перевірка в браузері його підтверджує.
- `launch.md` містить кроки для власника: залишки від замовника (футболка M 9, L 10, XL 9; лонгслів M 11, L 12, XL 11), дата `startsAt`, команда `npm run seed:stock -- DROP02 9 10 9 11 12 11`, розгортання, перевірка трьох видів кошика до кроку оплати, відкат. Перевірка на справжньому iPhone власника стоїть до злиття в `main`, з командою для відкриття тестової збірки в домашній Wi-Fi мережі. Після запуску власник робить одну справжню оплату «футболка + лонгслів» із поверненням коштів і звіряє таблицю, Telegram та залишки.
- У `launch.md` сказано, що перевірка на справжньому сайті створить заявку в Telegram і на 10 хвилин зарезервує річ.
- `startsAt` збігається з днем запуску.

**Boundaries:** запис у справжню базу, злиття в `main` і розгортання робляться лише після окремого дозволу власника.

**Verify:**
- `npm test`, `npx tsc --noEmit`, `npm run lint` одночасно, потім `npm run build`: усі з кодом 0
- `openspec validate add-thermo-drop --strict` проходить

**Step 1: Команди.** Запустити перші три одночасно, потім збірку.

**Step 2: Браузер.** На зібраному сайті з підміненими ключами пройти шлях: футболка M ×2, лонгслів L ×1, вікно, прибирання речі, обидві помилки `409`, екран подяки. Окремо пройти «форма → сервер» без підміни `/api/checkout`. Перевірити сам перехід: локально, без коміту, поставити `endsAt` на кілька хвилин уперед, зібрати один раз, відкрити сторінку й дочекатися межі. Стара вкладка отримує `price-changed`, оновлена показує 2600 і 3200 без нової збірки. Потім повернути значення. `git diff lib/products.ts` після цього має бути порожнім. Перевірити `/pedal`.

**Step 3: Критика вигляду.** Пройти цикл завершення скіла `design-builder` на знімках 1440 і 390 px і виправити знайдене.

**Step 4: Документ запуску.** Написати `launch.md` і показати власнику.

**Step 5: Commit**

`git commit -m "docs(launch): add the thermo drop launch checklist"`
