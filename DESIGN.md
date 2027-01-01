# Дизайн-система адмінки

Описує лише `/administration-chemerov-land`. Вигляд магазину живе в `app/globals.css` і стилях
його сторінок, цей файл його не змінює.

## How to read this file

This file is the single source of truth for the visual design of the admin page. It works for any person
or coding agent, with no special tool.

1. Before any visual work, read `Rules` and the JSON block in `Tokens`.
2. Take every colour, font, size, spacing, radius, shadow and timing from `Tokens`. Tokens beat prose.
3. Use roles (`color.<mode>.<role>`) and `component.*`. Palette entries are raw material for roles.
4. `{path.to.token}` is a reference. `{color.x}` means role `x` in the active mode.
5. If no token fits, add one here with its reason in the same change, then use it, and report it.
6. `Rules` are hard constraints. If code disagrees with this file, report the mismatch and follow
   this file unless the person says otherwise.
7. In media without CSS variables (email, PDF, native), write the resolved literal values and use
   each font's `fallback` when the webfont cannot load.

## Direction

Проста CRM на телефоні власника: упізнав товар за фото, побачив ціну й залишок, змінив одним-двома
дотиками. Зрозумілість важливіша за настрій, тому тут немає відео, ефектів і графіків.

## Color

Сторінка світла: фото, поля й кнопки так розрізняються краще, зокрема надворі. Синій магазину
(`night`) став кольором тексту й головних дій, кораловий (`coral`) лишився тільки для акції.

## Typography

Inter, той самий шрифт, що на сайті. Найбільші на картці числа: ціна й залишок.

## Layout

Одна колонка карток на телефоні, дві від 900px. Картка: фото, назва, ціна, кнопка зміни, розміри.

## Depth and Shape

Картка відділена кольором тла, без рамки й тіні. Рамку мають лише поля й другорядні кнопки, тож усе,
що в рамці, можна натиснути або заповнити.

## Motion

Лише поява форми ціни й рух перемикача. З `prefers-reduced-motion` руху немає.

## Components

- **Головна кнопка** (`button-primary`): далі, зберегти, увійти.
- **Друга кнопка** (`button-secondary`): відкрити форму, «−», «+», скасувати, оновити.
- **Розмір:** назва й залишок ліворуч, поле і «−», «+» поруч праворуч. Поле не стоїть між «−» і «+»,
  бо тоді число в ньому читається як залишок.

## Rules

- Do: ціль дотику щонайменше 44px, текст поля щонайменше 16px (інакше iPhone збільшує сторінку).
- Do: стан передають і словом, не лише кольором.
- Don't: `sale` поза позначкою акції та ввімкненим перемикачем.
- Don't: більше однієї головної кнопки в картці одночасно.

## Tokens

```json
{
  "format": "design-system/1",
  "name": "Адмінка isusneisus.com",
  "palette": {
    "night": "#081564",
    "night-deep": "#050D42",
    "haze": "#ECEFF8",
    "paper": "#FFFFFF",
    "slate": "#525B85",
    "steel": "#8088AC",
    "coral": "#FF8A7A",
    "brick": "#B3261E",
    "moss": "#17693B"
  },
  "color": {
    "light": {
      "bg": "{palette.haze}",
      "surface": "{palette.paper}",
      "text": "{palette.night}",
      "text-muted": "{palette.slate}",
      "border": "{palette.steel}",
      "accent": "{palette.night}",
      "accent-hover": "{palette.night-deep}",
      "on-accent": "{palette.paper}",
      "focus": "{palette.night}",
      "sale": "{palette.coral}",
      "danger": "{palette.brick}",
      "success": "{palette.moss}"
    }
  },
  "contrast": [
    ["text", "surface", 4.5],
    ["text", "sale", 4.5],
    ["text-muted", "bg", 4.5],
    ["text-muted", "surface", 4.5],
    ["on-accent", "accent-hover", 4.5],
    ["danger", "surface", 4.5],
    ["danger", "bg", 4.5],
    ["success", "surface", 4.5],
    ["border", "surface", 3]
  ],
  "font": {
    "body": { "family": "Inter", "fallback": "system-ui, sans-serif", "cyrillic": true }
  },
  "type": {
    "title": { "font": "{font.body}", "size": "28px", "weight": 700, "lineHeight": 1.2 },
    "number": { "font": "{font.body}", "size": "24px", "weight": 700, "lineHeight": 1.2 },
    "item": { "font": "{font.body}", "size": "17px", "weight": 600, "lineHeight": 1.3 },
    "body": { "font": "{font.body}", "size": "16px", "weight": 400, "lineHeight": 1.5 },
    "small": { "font": "{font.body}", "size": "14px", "weight": 400, "lineHeight": 1.4 }
  },
  "space": {
    "xs": "4px",
    "sm": "8px",
    "md": "16px",
    "lg": "24px",
    "xl": "40px",
    "content-max": "1040px"
  },
  "radius": { "control": "10px", "card": "16px" },
  "motion": { "fast": "160ms", "ease": "cubic-bezier(0.23, 1, 0.32, 1)" },
  "breakpoint": { "wide": "900px" },
  "component": {
    "button-primary": {
      "bg": "{color.accent}",
      "text": "{color.on-accent}",
      "radius": "{radius.control}",
      "minHeight": "48px",
      "hover": { "bg": "{color.accent-hover}" },
      "focus": { "outline": "2px solid {color.focus}", "outlineOffset": "2px" },
      "disabled": { "opacity": "0.45" }
    },
    "button-secondary": {
      "bg": "{color.surface}",
      "text": "{color.text}",
      "border": "1px solid {color.border}",
      "radius": "{radius.control}",
      "minHeight": "48px",
      "hover": { "bg": "{color.bg}" }
    },
    "card": {
      "bg": "{color.surface}",
      "text": "{color.text}",
      "radius": "{radius.card}",
      "padding": "{space.md}"
    }
  }
}
```

## Після кожної зміни

Токени стоять змінними на `.page` в `app/administration-chemerov-land/admin.module.css`, а не в
`globals.css`: магазин їх не бачить. Порядок зміни: цей файл, потім стилі.
