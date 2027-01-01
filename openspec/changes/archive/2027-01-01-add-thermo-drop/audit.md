# Pre-apply audit: add-thermo-drop

Verdict: PASS
Artifacts-Hash: 542689e4c1d15c4d

Audited: 2026-12-27, HEAD 82334be · Auditors: одна сесія виконала обидва проходи (A: твердження проти коду, B: зміна проти себе й поведінки в роботі). Окремих агентів не залучали.

## Blockers

Блокерів не знайдено.

## Serious

- [x] Колесо миші не переводить на наступний блок лише засобами CSS - evidence: `prototypes/scroll-snap.mjs`, `[desktop css only] 1 tick:TEE | 1 more:TEE`, а з помічником `1 tick:LONG` - fix: design D3, plan 3.2
- [x] Після повернення з WayForPay кошик лишався б повним, і людина могла б купити вдруге - evidence: `components/Checkout/CheckoutForm.tsx:268`, `app/api/wayforpay-return/route.ts` - fix: specs/drop-catalog, plan 1.3
- [x] Один запит наявності на сторінку показував би застарілі залишки у вікні - evidence: `components/Checkout/CheckoutForm.tsx:112` - fix: plan 1.3
- [x] Перехід «Додати лонгслів» починався б, поки скрол `body` заблоковано вікном - evidence: `components/Checkout/CheckoutModal.tsx:32` - fix: plan 3.1
- [x] Сума в заявці й підписі рахується окремо, опівночі вони могли б розійтися - evidence: `app/api/checkout/route.ts:79`, `:122` - fix: plan 1.2

## Minor / docs

- [x] Хедер вимагає підпис зі старими розмірами - evidence: `components/Header/Header.tsx:3`, `app/not-found.tsx:10` - fix: plan 2.2
- [x] Неточні номери рядків у задачах 1.2 і 1.3 - evidence: `lib/ordersSheet.ts:61`, `lib/telegram.ts:38`, `app/pedal/page.tsx:102` - fix: plan 1.2, 1.3

## Confirmed

- Резерв, звільнення, оплата й повернення працюють за ключами варіантів і не потребують змін - `lib/inventory.ts:122`, `:232`, `:331`, `:375`.
- Швидкий жест на 390×844 і 375×553 переводить на один блок, жест убік гортає лише свою карусель - `prototypes/scroll-snap.mjs`.
- Усі 13 фото шириною 1400 мають 106-270 КБ за ліміту 350 КБ. Обидва відео стиснуто до 2.4 МБ за ліміту 2.5 МБ, без звуку - пробне кодування.
- Підмінені змінні середовища мають перевагу над `.env` - `node_modules/next/dist/docs/01-app/02-guides/environment-variables.md:266`.
- Відео з власного домену дозволяє `default-src 'self'` - `next.config.ts`.
- 181 тест, типи й лінтер чисті до початку роботи.

## Auditor disagreements

Немає: обидва проходи робила одна сесія.

## What I did NOT verify

- Поекранний скрол у Safari на iPhone і у Firefox: перевірено лише Chrome.
- Документ складу `DROP02` у справжній базі: його ще немає, остаточні залишки не отримані.
- Чи справді локальний `.env` веде на справжню базу, оплату й чат: значення не читалися, план вважає, що так.
- Справжня оплата через WayForPay зі змішаним кошиком.
- Чинний текст закону про рекламу щодо дат знижки й попередньої ціни.

## Re-checks

- 2026-12-27, після огляду ролей: без бази маршрут замовлення доходить до `getDb` і не резервує товар - `app/api/checkout/route.ts:60`; фальшива база лежить у `lib/__tests__/inventory.test.ts:69`; імпорт JSON дозволено - `tsconfig.json:17`; допоміжні файли без `.test.ts` тести не запускають - `vitest.config.ts`; нинішній вибір розміру додає одну річ одним натисканням - `components/Checkout/VariantPicker.tsx`.
- Розпізнавання жестів колеса перевірено прототипом `prototypes/wheel-gesture.mjs`: 7 з 7 випадків, стале блокування провалило 4 з 7.
- 2026-12-27: у D6 назва поясу `Europe/Kiev` замість `Europe/Kyiv`, код виправляється в задачі 1.1 - `lib/pricing.ts:50`.
- 2026-12-27, задача 1.3: кнопка купівлі блокувалася до перезавантаження, бо наявність питали лише під час завантаження й відкриття вікна - `components/Checkout/useSoldOut.ts:16`. Додано повторний запит у plan 1.3; резерв живе 10 хвилин - `lib/inventory.ts:15`.
- 2026-12-27: порядок чисел у команді залишків звірено зі `scripts/stock-variants.json`: TEE_M, TEE_L, TEE_XL, LONG_M, LONG_L, LONG_XL.
- 2026-12-27: обсяг зменшено за проханням власника, нових тверджень про код немає.
- 2026-12-27, нова головна (G9): наявні `components/ProductHero/ProductHero.tsx` і `components/BuyOverlay/BuyOverlay.tsx` уже показують відео на весь екран і кнопку; обидва відео 720×1280 без звуку, 2.5 МБ, із заставками - `lib/products.ts:261`, `lib/products.ts:314`; розміри й кількість у вікні вже дає `components/Checkout/VariantPicker.tsx`.
- 2026-12-27: уточнено лише кольори, шрифт вікна й місце наліпки; наліпка вже стоїть праворуч унизу - `components/PedalSticker/PedalSticker.module.css`.
- 2026-12-27: плашка з акційною ціною вже була в `components/BuyOverlay/BuyOverlay.tsx` у коміті `5059e2f`, дати дає `saleLabel` - `lib/pricing.ts`.
- 2026-12-27: відео на весь екран так само робить `components/ProductHero/ProductHero.module.css` (`cover`).
- 2026-12-27: хедер зараз липкий - `components/Header/Header.module.css`, це змінює задача 3.2; футер уже виводить `components/Footer/Footer.tsx`.
- 2026-12-27: змінено лише розмір наліпки, `components/PedalSticker/PedalSticker.module.css`.
