# Incidents

Project-level log of what went wrong while specifying and building this project, and what
to check next time. Written by the lcd-spec skill (frustration audits, pre-apply audit
blockers, review loops that hit the cap, bugs found after archive). Read at the start of
every new change.

Keep entries short. The **Lesson** line is what future changes read - write it as an
instruction that a future spec, grill, plan or audit can act on.

## Lessons index

<!-- One line per active lesson, newest first: INC-id - lesson. Retire a lesson by moving
     its line to "Retired lessons" with the reason. -->

- INC-20261227-2 - Для сторінки, яка вже є, спершу покажи її нинішній вигляд із новим вмістом, а новий вигляд пропонуй лише на прохання.
- INC-20261227-1 - Коли на сторінці є два види гортання, називай для кожного напрямок і що саме гортається.

## Entries

<!--
### INC-YYYYMMDD-N: <short title>
- **Date:** YYYY-MM-DD
- **Change:** <change name or "none">
- **Stage:** context | brainstorm | artifacts | grill | plan | audit | apply | after-archive
- **Signal:** frustration L<n> | audit blocker | review cap | test failure | user report
- **What happened:** <one or two sentences, facts only>
- **Wrong belief:** <the assumption that turned out false, or "not established">
- **Evidence:** <path:line, command output, commit>
- **Class:** rot | stillborn | misread-request | written-not-consumed | wrong-runtime |
  syntax-roulette | scope-creep | unverified-claim | other
- **Fix:** <what changed, commit or artifact>
- **Lesson:** <imperative sentence a future stage can apply>
-->

### INC-20261227-1: Незрозуміло, яка карусель у блоці товару
- **Date:** 2026-12-27
- **Change:** add-thermo-drop
- **Stage:** brainstorm
- **Signal:** frustration L1 (без хука; аудит зроблено без субагентів)
- **What happened:** Спершу запропоновано карусель товарів, потім у новому дизайні написано просто «карусель» без пояснення, що це лише фото. Рух між товарами цілими екранами не описано.
- **Wrong belief:** Слово «карусель» буде прочитане як карусель фото всередині товару.
- **Evidence:** Замовник 27.12: «фотки просто в карусель товару»; власник: «2 товари на 1 сторінці які переміщались скролом але на 1 блок».
- **Class:** misread-request
- **Fix:** specs/home-showcase: окремі вимоги для скролу між товарами й каруселі фото.
- **Lesson:** Коли на сторінці є два види гортання, називай для кожного напрямок і що саме гортається.

### INC-20261227-2: Макет головної виглядав як кошик
- **Date:** 2026-12-27
- **Change:** add-thermo-drop
- **Stage:** apply
- **Signal:** frustration L1 (аудит без субагентів: причину назвав сам власник)
- **What happened:** На прохання зробити гарно в стилі речей намальовано новий блок покупки з розмірами й ціною замість наявної головної з відео на весь екран.
- **Wrong belief:** «Гарно» означає новий вигляд сторінки, а не наявна сторінка з новими відео.
- **Evidence:** Власник: «відео як на самій головній сторінці а те що ти показав це як кошик», «не видумуй новий юі»; у `main` головна є відео з кнопкою.
- **Class:** misread-request
- **Fix:** specs/home-showcase, design D2 і D4, plan 3.1 і 3.2; задачу 3.3 скасовано.
- **Lesson:** Для сторінки, яка вже є, спершу покажи її нинішній вигляд із новим вмістом, а новий вигляд пропонуй лише на прохання.

## Retired lessons
