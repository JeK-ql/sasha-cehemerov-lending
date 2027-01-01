# Perspective review: add-thermo-drop

Verdict: PASS

Perspectives: tester, user (покупець)

Reviewed: 2026-12-27, HEAD 82334be. Кожне зауваження звірено з кодом перед прийняттям.

## Must fix

- [x] [user] Ніде не сказано, що річ світлішає від тепла, а в каруселі є сірі й білі фото - `plan.md` Global Constraints, `design.md:5` - fix: власник погодив напис, specs/home-showcase, plan 3.2, 3.3, 4.1
- [x] [user, tester] Остання річ зникала б з кошика через власний резерв після невдалої оплати - `lib/inventory.ts:15`, `components/Checkout/CheckoutForm.tsx:93` - fix: design D14, specs/home-showcase, plan 1.3 і 3.1
- [x] [user] Помилки ціни й залишків стояли б угорі форми дрібним шрифтом, далеко від кнопки оплати - `components/Checkout/CheckoutForm.tsx:292`, `CheckoutModal.module.css` `.fieldError` - fix: specs/home-showcase, plan 3.1
- [x] [tester] Жодна перевірка не з'єднувала справжню форму зі справжнім сервером - `plan.md` Global Constraints - fix: plan 3.1 і 4.2
- [x] [tester] Перехід через північ перевірявся із зупиненим годинником - `app/api/checkout/route.ts:79`, `:122` - fix: plan 1.2 і 4.2
- [x] [tester] Дати знижки виходили б «27.12–31.12» у UTC і «28.12–01.01» у Києві - перевірено `Intl.DateTimeFormat` - fix: design D6, specs/timed-discount, plan 1.1
- [x] [tester] Довгий жест тачпада перестрибував лонгслів - `prototypes/wheel-gesture.mjs`, `[fixed-lock] 1 жест 900 мс: FOOTER`, з виправленням `[gesture]: LONG` - fix: design D3, specs/home-showcase, plan 3.2

## Should fix

- [x] [user] «Забрати» на лонгсліві могло відкрити замовлення самої футболки - specs/home-showcase - decision: виправлено, напис «Оформити кошик»
- [x] [user] «Стільки вже немає» не казало, що робити - plan 3.1 - decision: виправлено
- [x] [user] Натискання на літеру розміру нічого не додавало б, хоча зараз додає - `components/Checkout/VariantPicker.tsx:39` - decision: виправлено, design D2
- [x] [user] Стрілка могла накрити кнопку купівлі - decision: виправлено, specs/home-showcase, plan 3.2
- [x] [user] Не визначено, чи обрізаються фото й відео - decision: виправлено, design D4, plan 3.3
- [x] [tester] Не описано, коли очищується кошик за невідомого статусу - `components/ThankYou/ThankYou.tsx:46` - decision: виправлено, specs/drop-catalog, plan 1.3
- [x] [tester] Колбек оплати не мав тесту маршруту - decision: виправлено, plan 1.2
- [x] [tester] Еталон педалі знімали б після її зміни - decision: виправлено, plan 1.1
- [x] [tester] Команда залишків уперше спрацювала б на справжній базі - `scripts/seed-stock.mjs:18` - decision: виправлено, plan 1.1
- [x] [tester] Коли перевіряти справжній iPhone - decision: до запуску (власник), plan 4.2
- [x] [tester] Чи робити одну справжню змішану оплату з поверненням - decision: так, одну після запуску (власник), plan 4.2

## Consider

- Заміри M, L, XL, правила прання й графік відправлення 28.12-02.01 спитати в замовника. Запуск від них не залежить.
- Месенджери можуть показувати стару ціну в картці посилання через власний кеш.

## Where the perspectives disagreed

Суперечностей між ролями немає.

## Not verified

- Справжній тачпад, Safari на iPhone, Firefox, вбудовані браузери Instagram і Telegram.
- Чи повертає WayForPay покупця раніше за колбек відмови і чи надсилає колбек, коли віджет просто закрито.
- Чи приймає WayForPay назви з «» у підписі.
