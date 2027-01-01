# Perspective review: add-admin

Verdict: PASS

Perspectives: tester, user

Reviewed: 2027-01-01, HEAD c1b6b5d

## Must fix

- [x] [user] Підтвердження могло не показати суму, яку платитиме покупець - evidence: plan 2.2, specs/timed-discount «Перший запуск» - fix: specs/admin-panel «Сума в підтвердженні», plan 2.2
- [x] [tester] `updateTag` після невдалого запису перемальовує сторінку й стирає форму - evidence: `node_modules/next/dist/server/web/spec-extension/revalidate.js:208`, `server/app-render/action-handler.js:891` - fix: design D2, plan 2.2, 3.1

## Should fix

Рішення власника 01.01.2027: «Так, усі».

- [x] [user] «Зараз на сайті», «Не збережено», підказка біля педалі й «too much яром» - decision: plan 2.2
- [x] [user] Кнопка «Оновити сторінку» біля помилок - decision: plan 2.2, 2.3
- [x] [user] Блокування кнопок після непевного «+» - decision: specs/admin-panel, plan 2.3
- [x] [user] Підписи залишку, тексти поганої кількості, незаданого пароля й обриву входу - decision: plan 2.1, 2.3
- [x] [tester] Повторне повідомлення про повернення не має вести до подвійного додавання - decision: specs/drop-catalog, plan 2.3
- [x] [tester, user] Форма пам'ятає значення, з якими її відкрили - decision: plan 2.2
- [x] [tester] Поля заблоковані під час підтвердження - decision: plan 2.2
- [x] [tester] Перевірка кошика в браузері, послідовні групи, порожній кеш, затримка для подвійного дотику - decision: plan 3.1
- [x] [tester] Тести checkout перевіряють `body.error` - decision: plan 1.1
- [x] [tester] Справжні ключі лежать у `.env` - decision: plan Global Constraints

## Consider

- Посилання на «too much яром» на сайті немає, після поповнення його має повернути програміст. Власника повідомлено.
- Оновлювати залишок при поверненні на вкладку; читати ціну й залишок педалі одночасно; назва речі в повідомленні про повернення.
- Попередні версії сайту на Vercel, якщо мають ту саму базу, міняли б справжні ціни.

## Where the perspectives disagreed

Не розходились.

## Not verified

- `revalidateTag(..., 'max')` з `unstable_cache` на Vercel.
- Жест оновлення на справжньому iPhone.
