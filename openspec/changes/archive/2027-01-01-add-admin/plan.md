# Адмінка: Implementation Plan

> Executed by the lcd-spec skill, stage 6: one implementer subagent per task, a task
> review after each, a whole-branch review at the end. Progress lives in tasks.md and
> ledger.md, not here.

**Goal:** власник сам, з телефона й без деплою, міняє ціну, акцію й залишок на `/administration-chemerov-land`.

**Architecture:** ціни переїжджають у колекцію `prices`, реєстр дає початкові значення. Сторінки магазину читають ціни через кеш із тегом, `/api/checkout` і адмінка читають базу напряму. Адмінка є однією серверною сторінкою з Server Actions, які перевіряють підписаний cookie.

**Tech Stack:** Next.js 16.2.6, React 19.2.4, TypeScript, MongoDB 7.5 (драйвер), zod 3, vitest 4.

**Spec:** proposal.md, specs/, design.md, grilling.md in this change

## Global Constraints

- Перед кодом прочитати потрібний розділ у `node_modules/next/dist/docs/`: ця версія Next.js відрізняється від звичної.
- Нових npm-пакетів немає. Cache Components не вмикати.
- Адреса сторінки рівно `/administration-chemerov-land`.
- Ціна: ціле число гривень від 1 до 1 000 000. Увімкнена акція вимагає акційної ціни, меншої за звичайну.
- Кількість за одну дію: ціле число від 1 до 1000. Залишок не менший за 0.
- Вхід діє 30 днів. 5 неправильних паролів з однієї адреси дають паузу 15 хвилин.
- Слово для покупця: «Знижка». Перемикач в адмінці: «Акція». Дат акції ніде немає.
- Сторінки магазину не отримують нових видимих блоків. Зміни лише ті, що названі в задачах.
- `.env` (а якщо є, то й `.env.local`) містить ключі й адресу СПРАВЖНЬОЇ бази. Жоден тест, скрипт чи локальний запуск не пише в неї: для запуску застосунку `MONGODB_URI` завжди перекривають змінною процесу. Значення з цих файлів не виводити.
- `npm run build` локально завжди запускається з `MONGODB_URI=mongodb://127.0.0.1:1`.
- У `tsconfig.json` `strict: false`: результат дії звужувати через `res.ok === false`, бо `!res.ok` не проходить `tsc`.
- Телеграм, WayForPay і Google-таблиця в перевірках підмінені або недосяжні.
- Коментарі в коді українською, як у проєкті. Коміти: Conventional Commits англійською, 1-2 речення, без трейлерів.

## Verification

- `npm test`
- `npx tsc --noEmit`
- `npm run lint`
- `MONGODB_URI=mongodb://127.0.0.1:1 npm run build`
- `node openspec/changes/add-admin/checks/admin.mjs`
- `node openspec/changes/add-admin/checks/cart.mjs`

Перші три не залежать одна від одної й запускаються одночасно. Збірка йде після `tsc`, бо обидві працюють із `.next`.

## Review Focus

1. Багато спроб пароля одночасно: усі встигли б пройти перевірку до запису помилки. Тест у 2.1.
2. Ціну вписали як `3 200`, `3200.5`, порожньо або з літерою. Тест у 2.2.
3. Подвійний дотик до «+»: друге натискання не має додати ще раз, поки триває перше. Перевірка в 3.1.
4. У базі зіпсований документ ціни (немає поля, акційна не менша за звичайну). Тест у 1.1.
5. Товар без документа в `inventory`: перший «+» має його створити, а «−» має відмовити. Тест у 2.3.

## File Structure

- `lib/products.ts`: реєстр; початкові ціни й поділ товару на речі з власною ціною.
- `lib/pricing.ts`: чистий розрахунок чинної ціни, працює і в браузері.
- `lib/prices.ts` (новий): читання й запис колекції `prices`, кеш для сторінок.
- `lib/adminAuth.ts` (новий): пароль і підписаний вхід, без бази.
- `lib/adminSession.ts` (новий): чи є чинний вхід у цьому запиті (читає cookie).
- `lib/adminLogin.ts` (новий): лічильник невдалих спроб у базі.
- `lib/inventory.ts`: додаються читання чисел і зміна залишку.
- `app/administration-chemerov-land/` (нова папка): `page.tsx`, `actions.ts`, `LoginForm.tsx`, `PriceForm.tsx`, `StockRow.tsx`, `admin.module.css`.
- `openspec/changes/add-admin/checks/admin.mjs` (новий): перевірка в браузері.

---

### Task 1.1: Ціни з бази й акція без дат

**Files:**
- Modify: `lib/products.ts` (тип `Sale`, `ProductVariant`, `DROP02_SALE_DATES`, `TEE_PRICE`, `LONG_PRICE`, коментар на початку файлу)
- Modify: `lib/pricing.ts`, `lib/checkoutErrors.ts`, `lib/structuredData.ts` (лише `dropItemLd`)
- Create: `lib/prices.ts`
- Modify: `app/api/checkout/route.ts`, `app/page.tsx`, `app/pedal/page.tsx`, `app/too-much-yarom/page.tsx`
- Modify: `components/BuyOverlay/BuyOverlay.tsx`, `components/Checkout/ProductSummary.tsx` (лише `ItemSummary`), `components/Checkout/CheckoutForm.tsx` (виклик `checkoutErrorMessage`)
- Modify: `lib/__tests__/helpers/fakeMongo.ts`, `lib/__tests__/helpers/checkoutResponses.ts`
- Test: `lib/__tests__/pricing.test.ts`, `lib/__tests__/products.test.ts`, `lib/__tests__/structuredData.test.ts`, `lib/__tests__/cart.test.ts`, `lib/__tests__/checkoutErrors.test.ts`, `app/api/checkout/route.test.ts`, новий `lib/__tests__/prices.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `lib/products.ts`: `ProductVariant.salePrice?: number` замість `sale`; `interface PriceUnit { id: string; title: string; variantKeys: string[]; regular: number; salePrice: number | null }`; `priceUnits(product: Product): PriceUnit[]`. Для товару з `items` це кожна річ (`id` є `item.sku`, `title` є `item.title`), інакше один елемент (`id` є `product.sku`, `title` є `product.paymentName`).
  - `lib/pricing.ts`: `interface VariantPrice { regular: number; current: number }`; `interface StoredPrice { regular: number; salePrice: number | null; saleOn: boolean }`; `type StoredPrices = Record<string, StoredPrice>`; `unitPrice(unit: PriceUnit, stored: StoredPrices): StoredPrice`; `priceList(product: Product, stored: StoredPrices): PriceList`; `isOnSale(price: VariantPrice): boolean`. `cartTotal` і `samePrices` не змінюються. `saleLabel`, `saleLastDay`, `kyivDate` зникають.
  - `lib/prices.ts`: `PRICES_TAG = 'prices'`; `readPrices(db: Db): Promise<StoredPrices>`; `shopPrices(product: Product): Promise<PriceList>`.
  - `fakeDb(inventory, orders, extra?)`: третій необов'язковий аргумент є об'єктом «назва колекції → масив документів»; колекція, якої не передали, порожня.
- Integration points: `priceList` зараз кличуть `app/page.tsx` (двічі, у `generateMetadata` й `Home`), `app/pedal/page.tsx`, `app/too-much-yarom/page.tsx`, `app/api/checkout/route.ts` і тести. Поле `price.sale` читають `BuyOverlay`, `ItemSummary`, `dropItemLd`, `app/page.tsx`.

**Behavior:**
- Без документів у `prices` футболка коштує 2600, лонгслів 3200, «too much яром» 2600, педаль 13000, акції немає. `unitPrice` для футболки віддає акційну 2500, для лонгсліва 3000, обидві з `saleOn: false`.
- З документом `DROP02-LONG` `{ regular: 3200, salePrice: 3000, saleOn: true }` усі три розміри лонгсліва мають `{ regular: 3200, current: 3000 }`, футболка лишається 2600.
- Зіпсований документ не ламає сторінку: якщо `regular` не є цілим числом від 1, береться ціна з реєстру; акція діє лише тоді, коли `saleOn === true`, а акційна ціна є цілим числом від 1 і меншим за звичайну.
- `shopPrices` спершу чекає `connection()`, щоб збірка не читала базу, потім бере документи через `unstable_cache` з тегом `PRICES_TAG` і `revalidate: 300`, загорнутий у `cache` з React: одне читання на запит. Кешується результат `readPrices`, а не прайс. Помилка бази записується в `console.error` і дає ціни з реєстру. Помилка не потрапляє в кеш.
- `/api/checkout` читає ціни з бази без кешу, один раз на запит. База недоступна: `503 inventory-unavailable`, без резерву, заявки й Telegram. Сума не збіглася або її немає в запиті: наявна відповідь `409 price-changed` без резерву, заявки й Telegram.
- Текст для покупця на `price-changed` завжди «Ціна змінилася. Нова сума: N грн», згадки про завершення знижки немає. Зайвий параметр `seenAmount` прибрано.
- Плашка на головній і рядок у вікні мають слово «Знижка» без дат. Без акції немає ні слова, ні закресленої ціни.
- Опис головної для пошуку має чинні ціни без дат. `priceValidUntil` у розмітці немає.

**Boundaries:** шапка вікна для педалі й «too much яром», `productLd`, описи цих сторінок і `llms.txt` належать задачі 1.2. Запис цін належить 2.2. Логіка резерву не змінюється.

**Verify:**
- `npm test` - усі тести проходять
- `npx tsc --noEmit` і `npm run lint` - без помилок

**Step 1: Write the failing test in the working branch**

`pricing.test.ts`: замінити тести меж дат на випадки з Behavior (без документів, акція на одну річ, зіпсовані документи, «too much яром» і педаль). Суми кошика з двох футболок і лонгсліва вписати числами: 8400 без акції, 8000 з акцією 2500 і 3000. `prices.test.ts`: `readPrices` перетворює документи на `StoredPrices`; `shopPrices` із помилкою бази дає ціни з реєстру (`next/cache` і `connection` з `next/server` підмінені). `route.test.ts`: замість зміни годинника змінювати документи `prices`; додати випадки «база недоступна дає 503» і «акція на лонгслів»; випадок без `expectedAmount` тепер чекає 409 без резерву й заявки. Решта тестів цього файлу шле правильну `expectedAmount`, а кожен тест на 409 перевіряє ще й `body.error`. Замість «`getDb` не викликано» перевіряти незмінний склад і відсутність заявки. Зіпсовані акційні ціни для `pricing.test.ts`: 0, -5, 2999.5, рядок `"2500"`, `saleOn: "true"`. Тест про північ посеред запиту замінити на «ціну змінили після читання: заявка, підпис і Telegram мають одну суму 5500». `structuredData.test.ts`: акційна ціна без `priceValidUntil`.

**Step 2: Run it and watch it fail**

Run: `npx vitest run lib/__tests__/pricing.test.ts lib/__tests__/prices.test.ts app/api/checkout/route.test.ts` - expected: FAIL, бо немає `lib/prices.ts` і `priceUnits`, а `priceList` чекає дату.

**Step 3: Implement in the working branch**

Переробити типи й розрахунок, потім підключити всіх, хто названий в Integration points. У `app/page.tsx` `generateMetadata` стає асинхронною. Оновити коментар на початку `lib/products.ts`: ціна в коді тепер початкова. У `checkoutResponses.ts` прибрати `sale` зі зразка відповіді.

**Step 4: Run it and watch it pass**

Run: `npm test`, `npx tsc --noEmit`, `npm run lint` одночасно - expected: PASS. `grep -rnE "saleLabel|saleLastDay|startsAt|endsAt" lib app components` нічого не знаходить. Збірка із закритим портом бази проходить і не пише в консоль помилок читання цін. Коментарі про дати й північ у `app/page.tsx`, `app/api/checkout/route.ts`, `lib/pricing.ts` і `lib/checkoutSchema.ts` оновлено.

**Step 5: Commit**

`git commit -m "feat(pricing): read prices and the sale switch from the database"`

### Task 1.2: Чинна ціна на педалі, «too much яром» і для пошуку

**Files:**
- Modify: `components/Checkout/ProductSummary.tsx` (`ProductSummary`), за потреби `components/Checkout/CheckoutModal.module.css`, місце виклику в `components/Checkout/CheckoutForm.tsx`
- Modify: `lib/structuredData.ts` (`productLd`), `app/pedal/page.tsx`, `app/too-much-yarom/page.tsx`
- Modify: `public/llms.txt`
- Test: `lib/__tests__/structuredData.test.ts`

**Interfaces:**
- Consumes: `shopPrices`, `isOnSale`, `VariantPrice`, `PriceList` з 1.1
- Produces: `productLd(product: Product, prices: PriceList)`
- Integration points: `productLd` кличуть `app/pedal/page.tsx` і `app/too-much-yarom/page.tsx`; `ProductSummary` кличе `CheckoutForm`, ціни там уже є з `useCheckout`.

**Behavior:**
- Педаль без акції: вікно має «13000 ₴», як зараз. З акцією 12000: закреслені 13000, поруч 12000 і слово «Знижка», на кнопці оплати 12000. Програма для читання з екрана чує «Стара ціна» і «Ціна зі знижкою», як у `ItemSummary`.
- «too much яром» без акції: шапка вікна така сама, як зараз, без ціни. З акцією з'являється один рядок: закреслена стара ціна, нова, слово «Знижка» і ті самі приховані підписи для читання з екрана.
- Описи обох сторінок для пошуку й соцмереж і структуровані дані містять чинну ціну. Сторінки самі по собі не змінюють вигляду.
- `llms.txt` не містить цін і дат знижки, замість них один рядок на товар: чинна ціна є на сайті.

**Boundaries:** без змін у розмітці сторінок поза метаданими й JSON-LD. Вікно футболки й лонгсліва вже готове з 1.1.

**Verify:**
- `npx vitest run lib/__tests__/structuredData.test.ts` - PASS
- `grep -nE "UAH|2026-12" public/llms.txt` - нічого не знаходить

**Step 1: Write the failing test in the working branch**

`productLd` педалі з акцією 12000 має ціну `12000`, без акції `13000`, в обох випадках без `priceValidUntil`. «too much яром» з акцією 2000 має `2000`. `generateMetadata` педалі з ціною 14000 має 14000 в обох описах (`shopPrices` підмінено).

**Step 2: Run it and watch it fail**

Run: `npx vitest run lib/__tests__/structuredData.test.ts` - expected: FAIL, ціна 13000 замість 12000.

**Step 3: Implement in the working branch**

Сталі `metadata` обох сторінок стають `generateMetadata`, яка бере ціну з `shopPrices`. Решта полів метаданих не змінюється. Рядок ціни у вікні повторює розмітку й класи `ItemSummary`.

**Step 4: Run it and watch it pass**

Run: `npm test`, `npx tsc --noEmit`, `npm run lint` одночасно - expected: PASS.

**Step 5: Commit**

`git commit -m "feat(checkout): show the current price of the pedal and the old tee everywhere"`

### Task 2.1: Вхід за паролем

**Files:**
- Create: `lib/adminAuth.ts`, `lib/adminSession.ts`, `lib/adminLogin.ts`
- Create: `app/administration-chemerov-land/page.tsx`, `actions.ts`, `LoginForm.tsx`, `admin.module.css`
- Modify: `components/GameEgg/GameEgg.module.css`, `lib/__tests__/helpers/fakeMongo.ts`, `.env.local.example`, `README.md` (таблиця змінних)
- Test: `lib/__tests__/adminAuth.test.ts`, `lib/__tests__/adminLogin.test.ts`, `app/administration-chemerov-land/actions.test.ts`

**Interfaces:**
- Consumes: `getDb` з `lib/mongo.ts`, `fakeDb` з 1.1
- Produces:
  - `lib/adminAuth.ts`: `ADMIN_PATH = '/administration-chemerov-land'`, `ADMIN_COOKIE = 'admin'`, `SESSION_SECONDS = 2592000`, `passwordMatches(input: string, password: string | undefined): boolean`, `adminPassword(): string | undefined` (`ADMIN_PASSWORD` без пробілів на краях; порожній дає `undefined`), `createSession(password: string, secret: string, now: Date): string`, `verifySession(token: string | undefined, password: string | undefined, secret: string | undefined, now: Date): boolean`. `secret` є значенням `WAYFORPAY_SECRET_KEY`
  - `lib/adminLogin.ts`: `registerAttempt(db: Db, ip: string, now: Date): Promise<boolean>` (false означає паузу), `clearAttempts(db: Db, ip: string): Promise<void>`
  - `actions.ts`: `loginAction(prev: { message: string | null }, formData: FormData): Promise<{ message: string | null }>`
  - `lib/adminSession.ts`: `isLoggedIn(): Promise<boolean>`. Окремий файл, бо її кличе і сторінка, а експорт із файлу `'use server'` став би публічною дією
- Integration points: зразок лічильника за адресою є в `lib/game.ts` (`allowRequest`, TTL-індекс), зразок читання адреси в `lib/gameApi.ts` (`x-forwarded-for`).

**Behavior:**
- Без чинного cookie сторінка показує лише поле пароля й кнопку «Увійти». Правильний пароль ставить cookie `HttpOnly`, `SameSite=Lax`, `Secure` у production, шлях `ADMIN_PATH`, на 30 днів, і відкриває сторінку. До задач 2.2 і 2.3 на ній є лише заголовок «Адмінка».
- Неправильний пароль: «Неправильний пароль». Шоста спроба: «Забагато спроб. Спробуй через 15 хвилин», навіть із правильним паролем. База недоступна: «Не вдалося увійти. Спробуй ще раз».
- Спроба записується атомарно ДО порівняння пароля. Десять одночасних спроб дають не більше 5 порівнянь. Порядок: видалити документ цієї адреси з простроченим `expiresAt`; одним `findOneAndUpdate` з умовою `count < 5` і `upsert` додати 1 й поставити `expiresAt` на 15 хвилин уперед; помилка дубліката ключа (E11000) після одного повтору означає паузу. Тому паузу рахують від п'ятої спроби, а заблоковані її не продовжують. Успішний вхід стирає лічильник. `_id` є хешем адреси, TTL-індекс прибирає старі документи, як у `lib/game.ts`.
- Порожній або відсутній `ADMIN_PASSWORD`: увійти не можна, `verifySession` завжди `false`, видно «Пароль на сервері ще не заданий», спроба не рахується. Пароль із самих пробілів те саме, що порожній.
- Ключ підпису cookie виводиться з пароля й `WAYFORPAY_SECRET_KEY` разом. Токен, складений із правильного пароля без секрету, відхиляється. Немає секрету: `verifySession` дає `false`, вхід дає «Не вдалося увійти. Спробуй ще раз», cookie не ставиться.
- Пробіли на краях вписаного пароля відкидаються. Обрив зв'язку дає «Не вдалося увійти. Спробуй ще раз», а не сторінку помилки. Поле має підпис, `autocomplete="current-password"`, помилка озвучується й прив'язана до поля через `aria-describedby`.
- Токен містить строк дії й HMAC-SHA256. Змінений строк, чужий підпис, сміття, прострочений токен або інший пароль дають `false`, без винятку. Порівняння за сталий час.
- Сторінка має `noindex, nofollow` і власний canonical, її немає в `sitemap.ts` і `robots.ts`. Заголовок вкладки «Адмінка», картинки й опису магазину в метаданих немає. Яйце гри сховане через `<main data-admin>` і `:global(html:has([data-admin])) .stage` у `GameEgg.module.css`, і на вході, і після нього. Не `data-page`: він вмикає стару світлу тему.

**Boundaries:** без кнопки виходу, без ролей, без змін у `proxy.ts`. Адреса не згадується в жодному публічному файлі.

**Verify:**
- `npx vitest run lib/__tests__/adminAuth.test.ts lib/__tests__/adminLogin.test.ts app/administration-chemerov-land/actions.test.ts` - PASS
- `grep -rn "administration-chemerov-land" public app/sitemap.ts app/robots.ts` - нічого не знаходить

**Step 1: Write the failing test in the working branch**

Токени: чинний зараз і за секунду до кінця 30 днів, нечинний у момент завершення, з іншим паролем, зі зміненим строком, порожній рядок, `undefined`, порожній пароль на сервері. Лічильник: 5 спроб дозволено, шосту ні, через 15 хвилин знову можна, інша адреса не зачеплена, десять паралельних дають рівно 5 дозволів, успіх стирає. Дія входу з підміненими `next/headers` і `getDb`: кожне повідомлення з Behavior і поставлений cookie.

**Step 2: Run it and watch it fail**

Run: `npx vitest run lib/__tests__/adminAuth.test.ts` - expected: FAIL, модуля немає.

**Step 3: Implement in the working branch**

Двійнику бази додати `upsert`, `returnDocument: 'after'`, `$setOnInsert`, `$lte`, `deleteOne`, `createIndex` і створення вкладених полів, помилку E11000 при вставці наявного `_id` і виняток на невідомий оператор, не змінюючи поведінки наявних тестів. Вигляд: синій фон і шрифт сайту зі змінних `app/globals.css`, одна колонка, поля зі шрифтом від 16px, щоб iPhone не збільшував сторінку. `ADMIN_PASSWORD` додати в `.env.local.example` і в таблицю README з порадою взяти щонайменше 12 символів.

**Step 4: Run it and watch it pass**

Run: `npm test`, `npx tsc --noEmit`, `npm run lint` одночасно - expected: PASS.

**Step 5: Commit**

`git commit -m "feat(admin): add a password-protected admin page"`

### Task 2.2: Зміна ціни й акції

**Files:**
- Modify: `lib/prices.ts`, `app/administration-chemerov-land/page.tsx`, `actions.ts`, `admin.module.css`
- Create: `app/administration-chemerov-land/PriceForm.tsx`, `ReloadButton.tsx`
- Test: `lib/__tests__/prices.test.ts`, `app/administration-chemerov-land/actions.test.ts`

**Interfaces:**
- Consumes: `PriceUnit`, `priceUnits`, `StoredPrice`, `unitPrice`, `readPrices`, `PRICES_TAG` з 1.1; `isLoggedIn` з 2.1
- Produces:
  - `lib/prices.ts`: `savePrice(db: Db, unit: PriceUnit, price: StoredPrice, seen: StoredPrice): Promise<'saved' | 'changed'>`
  - `lib/pricing.ts`: `parsePriceInput(input: { regular: string; salePrice: string; saleOn: boolean }): { price: StoredPrice } | { message: string }`
  - `actions.ts`: `savePriceAction(unitId: string, input: { regular: string; salePrice: string; saleOn: boolean }, seen: StoredPrice): Promise<{ ok: true; price: StoredPrice } | { ok: false; message: string }>`
- Integration points: сторінка проходить `PRODUCT_IDS` з кінця, щоб новіші товари були вгорі, бере товари з `forSale` і для кожного малює `priceUnits`.

**Behavior:**
- Після запуску вигляд змінено на прохання власника: фото речі, форма за кнопкою «Змінити ціну чи акцію», далі «Далі» і «Зберегти». Назви кнопок і тексти нижче описують першу версію, чинні стоять у `specs/admin-panel/spec.md`.
- Блок на кожну річ: назва, «Звичайна ціна», «Акційна ціна», перемикач «Акція», кнопка «Зберегти». Кнопка неактивна, доки нічого не змінено. Початкові значення дає `unitPrice`. Угорі блока рядок зі збережених значень: «Зараз на сайті: 3200 грн» або «Зараз на сайті: 3000 грн, акція». Поки форма відрізняється від збереженого, видно «Не збережено». У педалі й «too much яром» є підказка «Акцію видно у вікні замовлення».
- «Зберегти» спершу показує, що зміниться, наприклад «Звичайна ціна: 3200 → 320», «Акція: вимкнена → увімкнена», завжди рядок «Покупець платитиме: 3200 → 3000 грн» (без зміни: «Покупець платитиме, як і зараз, 3000 грн») і кнопки «Підтвердити» та «Скасувати». Поки відкрите підтвердження, поля заблоковані; під час запиту неактивні й обидві кнопки. «Скасувати» нічого не записує й лишає вписане.
- `3 200`, також із нерозривним пробілом, читається як 3200. `3200.5`, `1e3`, `0x10`, порожня звичайна ціна, літери, 0 і число понад 1 000 000 дають «Ціна має бути цілим числом від 1 до 1 000 000». Увімкнена акція без меншої акційної ціни дає «Акційна ціна має бути меншою за звичайну». Без акції порожня акційна ціна зберігається як `null`, а вписана може бути будь-яким допустимим числом.
- Сервер повторює всі перевірки. Без входу: «Вхід завершився. Онови сторінку й увійди знову», у базі без змін. Невідома річ: відмова без запису. Помилка бази або зв'язку під час запису: «Невідомо, чи збережено. Онови сторінку й перевір ціну», вписане лишається, сторінка помилки не з'являється.
- Форма надсилає значення, з якими її відкрили. Вона запам'ятовує їх разом із полями й міняє лише після власного успішного збереження: сторінка може отримати свіжі дані через збереження іншого блока, а поля лишаться старими. Якщо чинні в базі вже інші: «Ціну вже змінили. Онови сторінку», без запису. Порівняння входить в умову самого запису, а перша вставка з дублікатом ключа теж означає «вже змінили».
- Після успіху викликається `updateTag(PRICES_TAG)`. Після помилки запису `revalidateTag(PRICES_TAG, 'max')`: запис міг дійти, але `updateTag` перемалював би сторінку й стер вписане. Після успіху видно «Збережено», а форма має збережені значення.
- База недоступна під час відкриття сторінки: «База не відповідає. Онови сторінку», без форм.
- Біля кожного повідомлення, яке просить оновити сторінку, є кнопка «Оновити сторінку»: жест потягування на сайті вимкнено (`app/globals.css:38`). Це один спільний компонент `ReloadButton.tsx`, його використовує й 2.3.
- Зіпсований документ ціни можна виправити через форму.

**Boundaries:** залишки належать 2.3. Без історії змін.

**Verify:**
- `npx vitest run lib/__tests__/prices.test.ts app/administration-chemerov-land/actions.test.ts` - PASS

**Step 1: Write the failing test in the working branch**

Розбір вводу: усі випадки з Behavior. Дія: успіх створює документ `DROP02-LONG` і викликає `updateTag('prices')`; повторний запис оновлює той самий документ; без входу й з невідомою річчю документів немає і `updateTag` не викликано; помилка запису дає своє повідомлення, викликає `revalidateTag('prices', 'max')` і не викликає `updateTag`; звичайна ціна 2900 з увімкненою акційною 3000 відхиляється; межі 1, 1 000 000 і 1 000 001; застарілі `seen` нічого не міняють, зокрема коли документа ще не було, а інший пристрій його створив. Після запису `priceList` із прочитаними цінами дає 3000 усім розмірам лонгсліва.

**Step 2: Run it and watch it fail**

Run: `npx vitest run app/administration-chemerov-land/actions.test.ts` - expected: FAIL, `savePriceAction` немає.

**Step 3: Implement in the working branch**

Перевірка вводу є однією функцією для форми й сервера. Запис робить `updateOne` з умовою на поточні поля документа або `insertOne`, якщо документа ще немає. Поля мають `inputMode="numeric"`, підписи прив'язані до полів, повідомлення озвучуються через `role="status"` або `role="alert"`.

**Step 4: Run it and watch it pass**

Run: `npm test`, `npx tsc --noEmit`, `npm run lint` одночасно - expected: PASS.

**Step 5: Commit**

`git commit -m "feat(admin): edit prices and switch the sale on or off"`

### Task 2.3: Зміна залишку

**Files:**
- Modify: `lib/inventory.ts`, `app/administration-chemerov-land/page.tsx`, `actions.ts`, `admin.module.css`, `lib/telegram.ts` (рядок про `npm run seed:stock`)
- Create: `app/administration-chemerov-land/StockRow.tsx`
- Test: `lib/__tests__/inventory.test.ts`, `app/administration-chemerov-land/actions.test.ts`, `lib/__tests__/telegram.test.ts`, `app/api/wayforpay-callback/route.test.ts`

**Interfaces:**
- Consumes: `isLoggedIn` з 2.1, блоки речей на сторінці й `ReloadButton` з 2.2, `releaseExpiredReservations` з `lib/inventory.ts`
- Produces:
  - `lib/inventory.ts`: `stockLevels(db: Db, productId: string, keys: string[]): Promise<Record<string, number>>`; `adjustStock(db: Db, productId: string, key: string, delta: number): Promise<{ ok: boolean; stock: number }>`
  - `actions.ts`: `changeStockAction(productId: string, key: string, delta: number): Promise<{ ok: true; stock: number } | { ok: false; message: string; stock?: number }>`
- Integration points: сторінка й `changeStockAction` звільняють прострочені резерви перед читанням чи зміною.

**Behavior:**
- Після запуску порядок у рядку змінено: поле, «−», «+», а повідомлення починається з «Збережено:».
- Під ціною кожної речі є рядок на кожен її розмір: мітка, текст «Залишок: 3», «−», поле з підписом «Скільки додати чи відняти» (спочатку 1), «+». У педалі мітки `STANDARD` немає. Кнопки мають повні назви для читання з екрана: «Додати, Лонгслів «ОБожеМій» L», «Відняти, …». Угорі сторінки: «Залишок: скільки ще можна продати. Оплачені, але не відправлені, сюди вже не входять».
- «+» із числом 10 за залишку 3 дає 13. Якщо тим часом 1 зарезервували, виходить 12, і видно 12. Решта розмірів не змінюється.
- «−» із числом 5 за залишку 2 нічого не змінює: «Стільки немає», і видно поточний залишок 2.
- Товар без документа в `inventory`: усі залишки 0, перший «+» створює документ, «−» дає відмову й не створює його.
- Поки триває запит, обидві кнопки цього розміру неактивні. Після успіху видно «Було 3, стало 13», поле повертається до 1.
- Порожня кількість, 0, 1.5 чи 1001 дають «Кількість має бути цілим числом від 1 до 1000», у формі й на сервері.
- Сервер приймає лише товар у продажу, його власний розмір і ціле число від 1 до 1000 за модулем. Без входу або з поганими даними база не змінюється. Помилка зв'язку чи бази: «Невідомо, чи змінилося. Онови сторінку й звір залишок», кнопка «Оновити сторінку», а обидві кнопки цього розміру лишаються неактивними до оновлення.
- Повідомлення Telegram про повернення коштів замість команди каже: «додайте його в адмінці». Повторне повідомлення (`already-refunded`) додає: «Якщо ви вже додали його після першого повідомлення, нічого не робіть». Адреси адмінки в ньому немає.

**Boundaries:** резерв, оплата, повернення й `seed:stock` працюють як раніше.

**Verify:**
- `npx vitest run lib/__tests__/inventory.test.ts app/administration-chemerov-land/actions.test.ts lib/__tests__/telegram.test.ts app/api/wayforpay-callback/route.test.ts` - PASS

**Step 1: Write the failing test in the working branch**

`adjustStock`: додати, відняти до рівно 0, відняти більше, ніж є, товар без документа в обидва боки, розмір «СЕРЕДНІЙ ЛОНГ» із пробілом, резерв між читанням і зміною. `changeStockAction`: без входу, чужий розмір, 0, 1001, 1.5, `NaN`. Тести Telegram чекають нового тексту й відсутності `seed:stock`.

**Step 2: Run it and watch it fail**

Run: `npx vitest run lib/__tests__/inventory.test.ts` - expected: FAIL, `adjustStock` немає.

**Step 3: Implement in the working branch**

Одна атомарна операція `$inc` на дію: для «+» з `upsert`, для «−» з умовою `$gte`. Новий залишок повертає та сама операція; лише після відмови «−» поточне число читається окремо. Коментарі в `lib/inventory.ts` про `seed:stock` для менеджера оновити.

**Step 4: Run it and watch it pass**

Run: `npm test`, `npx tsc --noEmit`, `npm run lint` одночасно - expected: PASS.

**Step 5: Commit**

`git commit -m "feat(admin): add and remove stock without overwriting sales"`

### Task 3.1: Перевірка в браузері й документація

**Files:**
- Create: `openspec/changes/add-admin/checks/admin.mjs`, `openspec/changes/add-admin/checks/cart.mjs`
- Modify: `README.md` (короткий розділ «Адмінка»)

**Interfaces:**
- Consumes: усе з попередніх задач
- Produces: none
- Integration points: зразок запуску `next start`, пошуку глобального playwright і підмінених змінних є в `openspec/changes/archive/2027-01-01-add-thermo-drop/checks/cart.mjs`.

**Behavior:**
- Скрипт сам збирає проєкт, піднімає тимчасову MongoDB у Docker на вільному порту й `next start` із підміненими змінними, наприкінці прибирає лише свій контейнер і свої процеси. Без Docker або playwright завершується кодом 2 із поясненням. Провал дає код 1.
- Скрипт відмовляється працювати, якщо адреса бази не `127.0.0.1`. Він явно перекриває всі змінні з `.env.local.example`, зокрема `GOOGLE_SHEETS_*`, `NOVAPOSHTA_API_KEY` і `ADMIN_PASSWORD`.
- Один сервер і одна база на всі групи: кілька серверів з однієї збірки ділять кеш цін на диску. Перед стартом видаляється `.next/cache/fetch-cache`. Усе, що міняє ціну або відкриває сторінку магазину, іде одне за одним: ціни мають спільний кеш. Одночасно йдуть лише групи входу, кожна зі своєю адресою в `X-Forwarded-For`. Зупинка бази остання; для порожнього кешу сервер зупиняють, видаляють `fetch-cache` і стартують ту саму збірку знову. Без збірки й завантаження образу все триває близько хвилини.
- Перевіряється на 390×844: вхід і неправильний пароль; зміна ціни з підтвердженням і скасуванням; акція на лонгслів видна на головній при наступному відкритті, а футболка без змін; вимкнення акції прибирає плашку; акція на педаль видна у вікні, а сторінка та сама; ціна змінилася при відкритій формі, покупець бачить нову суму, у базі немає заявки; «+» і «−»; подвійний дотик додає один раз (відповідь на перший запит затримати, натиснути вдруге, відпустити); ціну вписано, базу зупинено, «Підтвердити»: повідомлення й вписане на місці, те саме для «+»; збереження ціни А, потім застарілої форми Б дає «Ціну вже змінили», а два збереження поспіль однієї форми проходять; перший запуск на порожній базі; розпроданий розмір після «+» можна купити; запит дії без cookie нічого не змінює; база зупинена: головна відкривається з кешем і з порожнім кешем, адмінка показує помилку; 10 одночасних спроб пароля на справжній MongoDB; немає горизонтального скролу; `noindex` на місці.
- Знімки адмінки на 390×844 і 1280×800 лягають у `.work/`.
- README: адреса, що вміє адмінка, як змінити пароль (змінна на Vercel і новий деплой), що `seed:stock` перезаписує залишки.

- `cart.mjs` є копією перевірки кошика з архіву: ціни без акції, нові тексти, без дат; випадок `price-changed` через справжній сервер переходить у `admin.mjs`, бо без бази checkout тепер відповідає 503. Обидва скрипти запускаються один за одним, бо обидва збирають проєкт.

**Boundaries:** `home.mjs` з архіву не переноситься: він перевіряє дати минулої акції. Знайдені помилки коду виправляються в цій задачі з тестом.

**Verify:**
- `node openspec/changes/add-admin/checks/admin.mjs`, потім `cart.mjs` звідти ж - код 0
- усі команди з розділу Verification - без помилок

**Step 1: Write the failing test in the working branch**

Написати скрипт за списком із Behavior.

**Step 2: Run it and watch it fail**

Run: скрипт із навмисно хибним очікуванням в одній перевірці - expected: код 1 і назва провалу. Потім повернути правильне очікування.

**Step 3: Implement in the working branch**

Виправити те, що знайшов скрипт, додати розділ у README.

**Step 4: Run it and watch it pass**

Run: команди з Verification - expected: PASS. Переглянути обидва знімки.

**Step 5: Commit**

`git commit -m "test(admin): check the admin page and the shop in a real browser"`
