# Sasha Chemerov Merch v4.2

Односторінковий лендинг продажу футболки Sasha Chemerov. Стек: Next.js + Vercel.

## Встановлення

```bash
npm install
```

## Змінні оточення

Скопіювати `.env.local.example` у `.env.local` і заповнити значення:
112
```bash
cp .env.local.example .env.local
```

| Змінна | Де взяти |
|--------|----------|
| `WAYFORPAY_MERCHANT_ACCOUNT` | Кабінет WayForPay — розділ "Мерчанти" |
| `WAYFORPAY_SECRET_KEY` | Кабінет WayForPay — секретний ключ мерчанта |
| `WAYFORPAY_MERCHANT_DOMAIN` | Домен сайту (за замовчуванням `isusneisus.com`) |
| `NOVAPOSHTA_API_KEY` | Кабінет Нової Пошти → Налаштування / Безпека / API |
| `TELEGRAM_BOT_TOKEN` | Створити бота через [@BotFather](https://t.me/BotFather) |
| `TELEGRAM_CHAT_ID` | Додати бота в чат менеджерів, відкрити `https://api.telegram.org/bot<TOKEN>/getUpdates`, узяти `chat.id` |
| `ADMIN_PASSWORD` | Пароль входу в адмінку: придумати самому, щонайменше 12 символів. Порожньо — увійти не можна |
| `NEXT_PUBLIC_SITE_URL` | Публічний URL сайту (`https://isusneisus.com`) |

## Команди

```bash
npm run dev    # локальна розробка
npm test       # запуск тестів
npm run build  # продакшн-збірка

npm run seed:stock -- DROP01 18 11 2 15 3 # залишки футболки по розмірах
npm run seed:stock -- PEDAL01 10        # залишок педалі
npm run seed:stock -- PEDAL01           # показати поточний стан
```

`seed:stock` із числами перезаписує залишки цілком, разом із продажами, які
сталися тим часом. На живому сайті залишок міняти в адмінці.

## Адмінка

`/administration-chemerov-land` — вхід за паролем, діє 30 днів на пристрої.

- Ціна: звичайна, акційна й перемикач «Акція» для кожної речі, одразу для всіх
  розмірів. Сайт показує нову ціну з наступного відкриття сторінки.
- Залишок: «+» і «−» додають до поточного числа або віднімають від нього.

Пароль — змінна `ADMIN_PASSWORD` на Vercel, краще довгий і випадковий. Новий
деплой потрібен і коли її задають уперше, і після кожної зміни. Після зміни всюди
треба ввійти знову. Для входу потрібен і `WAYFORPAY_SECRET_KEY`: його зміна теж
завершує всі входи.

Користуватися адмінкою лише на isusneisus.com: preview чи старий деплой Vercel із
тією самою базою теж міняє справжні ціни.

## Деплой

Проєкт деплоїться на Vercel. Усі змінні з `.env.local.example` треба додати в налаштуваннях проєкту Vercel (Settings → Environment Variables).

У кабінеті WayForPay вказати:
- `serviceUrl = https://isusneisus.com/api/wayforpay-callback`
- Увімкнути фіскалізацію (пРРО)

## Кеш медіа

Медіа і шрифти з `public/` (відео, картинки, `.ttf`/`.woff2`) віддаються з
`Cache-Control: public, max-age=31536000, immutable` — браузер рік не робить
повторних запитів (див. `next.config.ts` → `headers()`).

**Правило: заміняєш файл — міняєш імʼя.** `tshirt.mp4` → `tshirt-v2.mp4`
плюс онови посилання в коді. Інакше відвідувачі, які вже були на сайті,
рік бачитимуть стару версію. Це стосується і `npm run optimize:images` —
він пише у фіксовані імена (`front.webp`, `back.webp`, `logo.png`…), тож
після перегенерації з новими вихідниками перейменуй результат.

## Гра «Артист» (`/game`)

Статична сторінка поза Next: `public/game` (`game.js` — гра на Phaser,
`board.js` — таблиця лідерів і вхід, `stats.js` — статистика, `assets/` —
картинки й музика). Посилання на гру — яйце `components/GameEgg` в
`app/layout.tsx`, воно є на всіх сторінках.

Таблицю лідерів, імена й вхід через Google/Apple веде сторонній сервіс
CheddaBoards, гра `artyst-run`: та сама таблиця, що й в інших версіях гри.
Результат там — одне число: очки × 10000 + секунди.

Статистика — у MongoDB, база `shop` (`lib/game.ts`):
- `game_runs` — кожен забіг: початок, кінець, боси, яйця, педалі, очки. Без `finishedAt` — гру покинули.

Файли в `assets/` теж кешуються на рік: заміняєш файл — міняєш імʼя. Ціни очок
є у двох місцях, `RULES` у `game.js` і `runPoints` у `lib/game.ts`, міняти разом.
