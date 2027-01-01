# Ledger - change: add-admin

Workspace: гілка `feat/admin` від `feat/thermo-drop` (c1b6b5d), дозвіл власника 01.01.2027: «Так, починай». GitHub, main і сайт лише з окремим дозволом.

## Pre-flight

| Пара | Дає | Бере | Збіг |
|---|---|---|---|
| 1.1 → 1.2 | `shopPrices`, `isOnSale`, `PriceList` | `productLd`, `ProductSummary`, `generateMetadata` | так; до 1.2 `productLd` і описи беруть `product.price` з реєстру |
| 1.1 → 2.2 | `priceUnits`, `unitPrice`, `readPrices`, `PRICES_TAG` | `savePrice`, форма | так |
| 1.1 → 2.1 → 2.2 | `fakeDb(…, extra)`, далі upsert, E11000 | запис цін | 2.2 потребує ще `matchedCount`, див. Ruling |
| 2.1 → 2.2, 2.3 | `isLoggedIn`, сторінка, стилі | дії й блоки | так |
| 2.2 → 2.3 | блок речі, `ReloadButton` | рядки залишку | так |
| усі → 3.1 | готова сторінка | браузерні перевірки | так |

| Задача | Чи узгоджена з собою |
|---|---|
| 1.1 | так |
| 1.2 | так |
| 2.1 | так |
| 2.2 | так |
| 2.3 | так |
| 3.1 | так; обидва скрипти збирають проєкт, тому йдуть один за одним |

Ruling: `matchedCount` і `insertOne` з E11000 у двійнику бази додає 2.1 разом з рештою — без них 2.2 не відрізнить «змінили» від «збережено» — якщо помилка, зайві рядки в тестовому помічнику
Task 1.1: implemented (fad8918..e037762), review pending
Ruling: 1.2 читає ціни й залишок педалі одночасно — інакше без бази сторінка чекала б удвічі довше за прийняті 5 с — якщо помилка, два запити до бази замість двох поспіль
Task 1.1: complete (commits fad8918..e037762, review clean)
Task 1.2: implemented (b7947b1..45534da), review pending
Task 1.2: minor (deferred): components/Checkout/ProductSummary.tsx - немає постійного тесту шапки з акцією й без; 3.1 перевіряє обидва стани в браузері
Task 1.2: note for 3.1: подивитися рядок акції в темах педалі й «too much яром», сума 12000 на кнопці
Task 1.2: complete (commits b7947b1..45534da, review clean)
Task 2.1: implemented (9d442a6..1df48c8), review pending
Task 2.1: review round 1 - Important: підпис cookie лише від пароля дозволяв підбір в обхід паузи (вада плану)
Ruling: ключ підпису = пароль + WAYFORPAY_SECRET_KEY, без нової змінної - секрет уже є на сервері й довгий - якщо помилка, зміна ключа WayForPay виведе власника з адмінки, він увійде знову
Ruling: сторонні скрипти layout і закриття адмінки разом із сайтом лишаються - прийнято в design Risks - якщо помилка, потрібен окремий layout
Ruling: null у порівняннях двійника бази виправляє 2.1 - задачі складу спираються на двійник - якщо помилка, зайві рядки в тестовому помічнику
Task 2.1: fix round 1 implemented (452160a..e4704f4), re-review pending
Task 2.1: minor (deferred to 3.1): README, рядок ADMIN_PASSWORD - вхід потребує й WAYFORPAY_SECRET_KEY, його зміна виводить з адмінки
Task 2.1: minor (deferred to 3.1): fakeMongo.ts `difference` - MongoDB порівнює й рядки; виняток або точніший коментар
Task 2.1: note for 3.1: повторити вхід у браузері після виправлення підпису
Task 2.1: complete (commits 9d442a6..e4704f4, review clean after 1 fix round)
Task 2.2: implemented (18c78fc..74d09ce), review pending
Ruling: тексти «Невідома річ. Онови сторінку» і «Акційна ціна: немає → 12000» лишаються - без них випадок без слів - якщо помилка, змінити два рядки
Task 2.2: minor (deferred to 3.1): PriceForm.tsx - текст підтвердження (`changes`, `payable`) без автотесту; 3.1 звіряє його в браузері рядок у рядок
Task 2.2: minor (deferred): PriceForm.tsx - фокус не переходить на підтвердження, однакова помилка вдруге не озвучується, поле з помилкою не позначене
Task 2.2: minor (deferred): PriceForm.tsx - ReloadButton залежить від слів «Онови сторінку» в тексті
Task 2.2: note for 3.1: завершений вхід, неактивні кнопки під час запиту, фокус перемикача, остаточні відступи
Task 2.2: complete (commits 18c78fc..74d09ce, review clean)
Task 2.3: implemented (fa06b59..5c1c0ec), review pending
Task 2.3: review round 1 - Important: блокування після непевного «+» зникало, якщо одночасно змінювали інший розмір і друкували в полі; відтворено рев'юером
Ruling: «Було X» рахується від відповіді бази, а число на відкритій сторінці не оновлюється саме - запис від нього не залежить - якщо помилка, додати оновлення при поверненні на вкладку
Task 2.3: note for 3.1: два розміри одночасно, один без зв'язку, друк у полі; ширина 360px і кнопки від 44px
Task 2.3: fix round 1 implemented (5c1c0ec..3677390), re-review pending
Task 2.3: complete (commits fa06b59..3677390, review clean after 1 fix round)
Task 3.1: implemented (dfb9c05..8f680d0), review pending
Task 3.1: controller run on 8f680d0: npm test 594/594, tsc 0, lint 0, admin.mjs 153 ok exit 0, cart.mjs 140 ok exit 0
Task 3.1: fix round 1/5 - Critical: жодне замовлення не створювалось за акційною чи зміненою ціною, звичайна ціна жодного разу не змінювалась успішно; Important: «плашки немає» проходило б на порожній сторінці
Ruling: третій файл checks/stand.mjs лишається - захист справжньої бази має бути в одному місці - якщо помилка, перенести код у два скрипти
Ruling: бліде «Знижка» у вікнах замовлення не змінюється - це наявний стиль вікна футболки й лонгсліва - якщо помилка, один рядок стилів
Task 3.1: fix round 1 implemented (8f680d0..396aa2d), mutation evidence in report; re-review and final review pending
Task 3.1: minor (deferred to final): admin.mjs:423 - «без акції» на порожній базі не може провалитися, бо все розпродано
Task 3.1: minor (deferred to final): stand.mjs:91 - помилка видалення кешу лишила б контейнер; потрібен try/catch
Task 3.1: minor (deferred): admin.mjs:446 - розміри замовлення не звіряються, лише резерв складу
Task 3.1: complete (commits dfb9c05..396aa2d, review clean after 1 fix round); final review pending
Final review (c1b6b5d..396aa2d): Critical 0, Important 0, Minor 5; Ready to archive: Yes
Verification on 396aa2d, controller run: npm test 594/594 exit 0; tsc exit 0; lint exit 0; admin.mjs 171 ok exit 0; cart.mjs 141 ok exit 0; build exit 0
Ruling: дрібниці фінального рев'ю (README, перевірка розпроданої речі з акцією, stand.mjs) виправляються одним пакетом; доступність форми ціни лишається на потім - адмінкою користується одна людина - якщо помилка, окрема дрібна зміна
Note for archive: заповнити Purpose у чотирьох живих спеках і в admin-panel; не робити git add . (.claude/ і specs/ чужі)
Final fixes: 4e02310 (README, admin.mjs, stand.mjs), diff перечитав контролер; admin.mjs 173 ok, cart.mjs 141 ok за звітом виконавця
Launch: 7ff8073 у main за згодою власника, сторінка входу й ціни на сайті звірено; вхід і збереження на сайті перевіряє власник
Redesign (feat/admin-design): на прохання власника, проста CRM із фото; admin.mjs 182 ok, cart.mjs 141 ok, npm test 594/594, tsc і lint exit 0; критик дав 7 зауважень, усі виправлено
Ruling: світла сторінка замість синьої і поле кількості перед «−» і «+» - так зрозуміліше - якщо помилка, змінити токени на .page або порядок у StockRow
Redesign launch: 951c09c у main за згодою власника; на сайті звірено сторінку входу, фото й незмінні ціни магазину
