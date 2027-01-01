# Pre-apply audit: add-admin

Verdict: PASS
Artifacts-Hash: 0c33a115ef6ff543

Audited: 2027-01-01, HEAD c1b6b5d · Auditors: A (claims vs code), B (change vs itself)

## Blockers

- [x] Запит без `expectedAmount` оплачувався б за ціною, якої покупець не бачив - evidence: `app/api/checkout/route.ts:69`, `lib/checkoutSchema.ts:78` - fix: specs/timed-discount «Запит без суми», plan 1.1
- [x] Паралельні сервери в перевірці 3.1 ділять кеш цін на диску - evidence: `node_modules/next/dist/server/lib/incremental-cache/file-system-cache.js:316`, `tags-manifest.external.js:27`, проба аудитора A - fix: plan 3.1, один сервер і чистий кеш

## Serious

- Зіпсована акційна ціна (0, рядок) ставала б чинною - plan 1.1 - fix: plan 1.1
- Лічильник входу й строк двома записами могли назавжди заблокувати адресу - design D5 - fix: design D5, plan 2.1
- Форма, відкрита зі вчора, мовчки повертала б стару ціну - design Risks - fix: specs/admin-panel, design, plan 2.2
- Непевний запис ціни показувався як «не збережено», кеш лишався старим - plan 2.2 - fix: specs/admin-panel, plan 2.2
- Головна чекає до 5 с, коли база лежить і кеш порожній - `lib/mongo.ts:18` - fix: design D2 і Risks, одне читання на запит у plan 1.1
- `next build` читав би справжню базу через `.env.local` - проба аудитора A - fix: `connection()` у plan 1.1, Global Constraints
- `isLoggedIn` у файлі дій недоступна сторінці - plan 2.1 - fix: `lib/adminSession.ts`
- `data-page` увімкнув би стару світлу тему - `app/globals.css:85` - fix: `data-admin` у plan 2.1
- `!res.ok` не звужує тип при `strict: false` - `tsconfig.json` - fix: Global Constraints
- Двійник бази пропускає невідомі оператори й не знає E11000 - `lib/__tests__/helpers/fakeMongo.ts` - fix: plan 2.1, перевірка на справжній MongoDB у plan 3.1
- Жива вимога site-theme про вікно педалі ставала хибною - `openspec/specs/site-theme/spec.md:15` - fix: specs/site-theme
- Скрипти WayForPay і Google Analytics працюють на сторінці адмінки - `app/layout.tsx` - accepted: design Risks

## Minor / docs

- Застарілі слова про завершення знижки в living specs - fix: дельти home-showcase, drop-catalog, site-theme
- Разом із правилом про `DROP01` зникала обробка старих замовлень - fix: specs/drop-catalog
- Підказка про склад у Telegram не мала вимоги - fix: specs/drop-catalog
- `seenAmount` без ужитку, застарілі коментарі, порядок товарів, метадані сторінки, змінні середовища для 3.1 - fix: plan
- Коротка гонка кешу до 5 хвилин, режим `MAINTENANCE_MODE` закриває й адмінку - accepted: design Risks

## Re-check after the perspective review

2027-01-01: виправлення 5b звірено з кодом: `updateTag` ставить `pathWasRevalidated`, а `revalidateTag` з профілем ні (`revalidate.js:204-211`); `overscroll-behavior: none` є в `app/globals.css:38`; локальні ключі лежать у `.env`, файлу `.env.local` немає; `already-refunded` має ту саму пораду, що й перше повідомлення (`lib/telegram.ts:118-121`); `cart.mjs` має ціни для обох боків дати (рядки 89-94).

2027-01-01, після рев'ю 2.1: `WAYFORPAY_SECRET_KEY` уже обов'язковий для оплати (`app/api/checkout/route.ts:86`, `app/api/wayforpay-callback/route.ts:43`), тож новий вхід не вимагає нового налаштування. Інтерфейс `createSession`/`verifySession` поза 2.1 ніхто не кличе: 2.2 і 2.3 беруть лише `isLoggedIn`.

2027-01-01, новий вигляд: у коді змінилися лише розмітка адмінки й нове поле `thumb` у `PriceUnit` (`lib/products.ts`); серверні дії, база й запити ті самі. Фото всіх чотирьох речей є в `public/`, `admin.mjs` перевіряє, що вони завантажились.

## Auditor disagreements

- Чи є блокери: A зарахував спільний кеш до серйозних, B до блокерів. Прийнято суворішу оцінку.

## What I did NOT verify

- `updateTag` разом з `unstable_cache` саме на Vercel: під `next start` проба працює, на Vercel перевіряється після викладення.
- Чи справді `connection()` не дає збірці читати базу: перевіряє 1.1.
- Cookie `Secure` на `http://127.0.0.1`, CSP із Server Actions у браузері, одночасні вставки й TTL на справжній MongoDB: перевіряє 3.1.
- Вміст справжньої бази: не підключались.
