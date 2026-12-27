import * as Phaser from './phaser-4.2.1.esm.min.js';
import { openBoard, closeBoard, startRun, finishRun, clock } from './board.js';
const { AUTO, Game, GameObjects, Geom, Math: PMath, Scale, Scene, TintModes, Utils } = Phaser;
const ASSETS = '/game/assets/';
const SAVE_KEY = 'artyst-save';
var LOOK = {
    grain: 0.2,
    ground: 734,
    hitY: 680,
    hitH: 21,
    heroX: 240,
    heroY: 400,
    heroS: 0.41,
    alleyBlink: 1,
    parallax: 18,
    fluidSpeed: 1,
    fluidTwist: 2.2,
    fluidBump: 1,
    fluidDark: `#17042a`,
    fluidLight: `#470b17`,
  },
  NOISE_GLSL = `
precision highp float;
varying vec2 outTexCoord;
float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float noise(vec2 p, float n) { // період n по x
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float x0 = floor(mod(i.x + 0.5, n)), x1 = floor(mod(i.x + 1.5, n)); // +0.5: mod від цілого через похибку може дати n замість 0
  return mix(mix(hash(vec2(x0, i.y)), hash(vec2(x1, i.y)), f.x), mix(hash(vec2(x0, i.y + 1.0)), hash(vec2(x1, i.y + 1.0)), f.x), f.y);
}
`,
  RULES = {
    hearts: 3,
    safeMs: 1e3,
    eggChance: 0.16,
    noteChance: 0.3,
    noteChanceMax: 0.5,
    fallSpeed: 285,
    fallGrowth: 1.1,
    throwMs: 750,
    throwGrowth: 0.91,
    throwMsMin: 200,
    doubleFrom: 3,
    doubleStep: 0.08,
    doubleMax: 0.6,
    bossHp: 6,
    bossHpGrowth: 1.6,
    upDamage: 0.2,
    upSlow: 0.93,
    upNotes: 0.03,
    upTomato: 0.93,
    heartChance: 0.25,
    firstGoal: 3,
    goalStep: 1,
    comboNotes: 3,
    comboMax: 5,
    comboSeconds: 4,
    pedalDamage: 0.25,
    pointsBoss: 100,
    pointsEgg: 1,
    pointsPedal: 7,
  },
  NO_UPS = { dmg: 0, slow: 0, notes: 0, tomato: 0 };
function levelConfig(e, t) {
  let n = e - 1;
  return {
    bossHp: Math.round(RULES.bossHp * RULES.bossHpGrowth ** n),
    fall: RULES.fallSpeed * RULES.fallGrowth ** n * RULES.upSlow ** t.slow,
    spawnMs: Math.max(RULES.throwMsMin, RULES.throwMs * RULES.throwGrowth ** n),
    noteChance: Math.min(RULES.noteChanceMax, RULES.noteChance + RULES.upNotes * t.notes),
    tomatoChance: RULES.upTomato ** t.tomato,
    doubleChance: Math.min(RULES.doubleMax, RULES.doubleStep * Math.max(0, e - RULES.doubleFrom + 1)),
    dmg: 1 + RULES.upDamage * t.dmg,
  };
}
for (
  var pickBonuses = (e, t, n) =>
      e < RULES.hearts && t < RULES.heartChance ? [...n.slice(0, 2), `heart`] : n.slice(0, 3),
    LANES = [0.27, 0.5, 0.73].map((e) => e * 480),
    RANGE_X = [100, 380],
    pickThrow = (e, t) => (e < RULES.eggChance ? `egg` : e < RULES.eggChance + t ? `note` : `tomato`),
    touchesHero = (e, t, n, r, i, a, o, s) =>
      Math.abs(t) < 45 &&
      (e === `tomato` ? Math.hypot(t, Math.max(n, Math.min(r, i)) - i) < a : r > o && n < s),
    PHOTO_GOALS = [1, 3];
  PHOTO_GOALS.length < 15;
)
  PHOTO_GOALS.push(PHOTO_GOALS.at(-1) + PHOTO_GOALS.at(-2));
var comboTier = (e) => Math.min(RULES.comboMax, 1 + Math.floor(e / RULES.comboNotes)),
  noteDamage = (e, t, n) => comboTier(e) * t + n * RULES.pedalDamage,
  nextGoal = ([e, t]) => [t, t + (t - e) + RULES.goalStep],
  totalPoints = (e, t, n) => e * RULES.pointsBoss + t * RULES.pointsEgg + n * RULES.pointsPedal;
var VOICE = {
    hello: [0.3, 0.8],
    nice: [1.4, 0.93],
    again: [2.63, 1.38],
    damn: [4.31, 1.5],
    ohDamn: [6.11, 1.24],
    oh: [7.65, 0.35],
    ohDamn2: [8.3, 0.75],
    oh2: [9.35, 0.26],
    yoben: [9.91, 1.56],
    sraka: [11.77, 1.32],
    srakaClean: [13.39, 0.74],
    halepa: [14.43, 2.12],
    retry: [16.85, 1.88],
    zaibis: [19.03, 1.36],
    super: [20.69, 0.92],
    awesome: [21.91, 1.27],
    class: [23.48, 0.76],
    victory: [24.54, 0.82],
    kick: [25.66, 0.55],
    kick2: [26.51, 0.6],
    smash: [27.41, 1],
  },
  MENU_LAYERS = [
    { key: `egg1`, x: 550, y: 890, depth: 0.6 },
    { key: `tomR`, x: 1725, y: 950, depth: 0.6 },
    { key: `egg3`, x: 1420, y: 1335, depth: 0.7 },
    { key: `tomL`, x: 370, y: 1280, depth: 0.8 },
    { key: `egg2`, x: 325, y: 1775, depth: 1 },
    { key: `tomB`, x: 1750, y: 1760, depth: 1 },
    { key: `tomato`, x: 1222, y: 775, depth: 0.7 },
    { key: `hero`, x: 975, y: 1265, depth: 0.3 },
    { key: `name`, x: 1021, y: 111, depth: 0.12 },
    { key: `artist`, x: 1013, y: 328, depth: 0.18 },
  ],
  WIDTH = 480,
  HEIGHT = 800,
  COLORS = {
    night: `#0c0203`,
    wine: `#3a0a0d`,
    dim: `#6e4a46`,
    red: `#F0281E`,
    gold: `#F2B23A`,
    cream: `#F6EADB`,
  },
  hex = (e) => parseInt(e.slice(1), 16),
  TEXTS = {
    en: {
      dmg: `More damage`,
      slow: `Slower fall`,
      notes: `More notes`,
      tomato: `Fewer tomatoes`,
      heart: `+1 heart`,
      motto: `Be the creator of your life — you are the Artist.`,
      listen: `Listen`,
      shop: `Shop`,
      newPhoto: `New photo`,
      swear: `Swearing`,
      feast: `Time to refuel!`,
      again: `Play again`,
      home: `Main menu`,
      site: `← To the site`,
      settings: `Settings`,
      leaders: `Leaders`,
      name: `Your name`,
      badName: `2–16 letters, one alphabet, one space, no emoji`,
      login: `Sign in`,
      logout: `Sign out`,
      sync: `One profile on the web and on your phone`,
      open: `Open`,
      privacy: `CheddaBoards stores your name, score and, after sign-in, email`,
      offline: `No connection`,
      first: `Be the first!`,
      guide: `Dodge tomatoes
Collect eggs
Hit back notes!`,
    },
    uk: {
      dmg: `Більше шкоди`,
      slow: `Повільніше падіння`,
      notes: `Більше нот`,
      tomato: `Менше томатів`,
      heart: `+1 серце`,
      motto: `Будь митцем свого життя — ти Артист.`,
      listen: `Слухати`,
      shop: `Шоп`,
      newPhoto: `Нове фото`,
      swear: `Мат`,
      feast: `Час підкріпитися!`,
      again: `Ще раз`,
      home: `Меню`,
      site: `← На сайт`,
      settings: `Налаштування`,
      leaders: `Лідери`,
      name: `Твоє ім’я`,
      badName: `2–16 літер, одна абетка, один пробіл, без емодзі`,
      login: `Увійти`,
      logout: `Вийти`,
      sync: `Один профіль на сайті й у телефоні`,
      open: `Відкрити`,
      privacy: `CheddaBoards зберігає ім’я, рекорд, а після входу й email`,
      offline: `Немає зв’язку`,
      first: `Стань першим!`,
      guide: `Уникай томатів
Збирай яйця
Відбивай ноти!`,
    },
    de: {
      dmg: `Mehr Schaden`,
      slow: `Fällt langsamer`,
      notes: `Mehr Noten`,
      tomato: `Weniger Tomaten`,
      heart: `+1 Herz`,
      motto: `Sei der Schöpfer deines Lebens — du bist der Künstler.`,
      listen: `Anhören`,
      shop: `Shop`,
      newPhoto: `Neues Foto`,
      swear: `Fluchen`,
      feast: `Zeit für eine Stärkung!`,
      again: `Nochmal`,
      home: `Hauptmenü`,
      site: `← Zur Website`,
      settings: `Einstellungen`,
      leaders: `Bestenliste`,
      name: `Dein Name`,
      badName: `2–16 Buchstaben, ein Alphabet, ein Leerzeichen, keine Emojis`,
      login: `Anmelden`,
      logout: `Abmelden`,
      sync: `Ein Profil im Web und auf dem Handy`,
      open: `Öffnen`,
      privacy: `CheddaBoards speichert Name, Rekord und nach der Anmeldung die E-Mail`,
      offline: `Keine Verbindung`,
      first: `Sei der Erste!`,
      guide: `Weiche Tomaten aus
Sammle Eier
Wehre Noten ab!`,
    },
  },
  UP_ICONS = { dmg: ``, slow: `⏳`, notes: `🎵▲`, tomato: `🍅▼`, heart: `❤️` },
  readSave = () => {
    try {
      return JSON.parse(localStorage.getItem(SAVE_KEY));
    } catch {
      return null;
    }
  },
  saved = readSave() || {},
  save = {
    top: saved.top | 0,
    kills: saved.kills | 0,
    lang: TEXTS[saved.lang] ? saved.lang : `uk`,
    sound: saved.sound !== !1,
    vol: saved.vol >= 0 && saved.vol <= 1 ? saved.vol : 0.6,
    voice: saved.voice >= 0 && saved.voice <= 1 ? saved.voice : 1,
    talk: saved.talk !== !1,
    swear: saved.swear !== !1,
    run: saved.run?.ups ? saved.run : null,
    bg: saved.bg >>> 0,
  },
  persist = () => {
    let e = readSave() || {};
    ((save.top = Math.max(save.top, e.top | 0)), (save.kills = Math.max(save.kills, e.kills | 0)));
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save));
    } catch {}
  },
  text = (e) => TEXTS[save.lang][e],
  LISTEN_URL = `https://bfan.link/artyst-release`,
  SHOP_URL = `/`,
  rgb = (e) => [1, 3, 5].map((t) => parseInt(e.slice(t, t + 2), 16) / 255),
  FLUID_GLSL =
    NOISE_GLSL +
    `
uniform float uTime, uSpeed, uTwist, uBump, uAspect, uTop, uDim;
uniform vec2 uCenter;
uniform vec3 uDark, uLight;
float height(vec2 p) {
  float l = log(length(p) + 1e-3), t = uTime * uSpeed * 0.45;
  float a = atan(p.y, p.x) / 6.2831853 - uTwist * l / 6.2831853 + t * 0.12; // обертів; лійка крутиться
  float y = l * 1.3 + t * 0.35 + 50.0; // і затягує всередину
  vec2 w = vec2(noise(vec2(a * 4.0, y * 1.5), 4.0), noise(vec2(a * 4.0 + 2.0, y * 1.5 + 17.0 - t * 0.3), 4.0)) - 0.5;
  a += w.x * 0.22; y += w.y * 1.6;
  w = vec2(noise(vec2(a * 9.0, y * 2.6 + 31.0 + t * 0.2), 9.0), noise(vec2(a * 9.0, y * 2.6 + 71.0), 9.0)) - 0.5;
  a += w.x * 0.07; y += w.y * 0.5;
  return 0.62 * noise(vec2(a * 6.0, y * 0.9), 6.0) + 0.27 * noise(vec2(a * 13.0, y * 1.7 + 9.0), 13.0) + 0.11 * noise(vec2(a * 29.0, y * 3.4 + 23.0), 29.0);
}
void main() {
  vec2 p = (outTexCoord - uCenter) * vec2(uAspect, 1.0);
  float r = length(p), e = 0.004 + r * 0.006;
  float h = height(p);
  vec2 g = vec2(height(p + vec2(e, 0.0)) - h, height(p + vec2(0.0, e)) - h) / e * (r + 0.05); // *r — однаковий рельєф на будь-якій глибині
  vec3 n = normalize(vec3(-g * uBump, 1.0));
  float dif = max(dot(n, normalize(vec3(-0.45, 0.6, 0.65))), 0.0);
  float spec = pow(max(dot(n, normalize(vec3(-0.3, 0.42, 1.0))), 0.0), 48.0);
  float rim = pow(max(dot(n, normalize(vec3(0.7, -0.35, 0.55))), 0.0), 10.0); // тепле світло збоку
  float body = smoothstep(0.25, 0.75, h);
  vec3 col = mix(uDark, uLight, body * body) * (0.25 + 1.0 * dif);
  col += uLight * rim * 0.35 + vec3(1.0, 0.72, 0.55) * spec * 0.55 * (0.3 + body);
  col += vec3(0.85, 0.2, 0.05) * exp(-r * r * 9.0) * 0.45; // світіння за героєм, як на обкладинці
  vec2 v = outTexCoord - 0.5;
  col *= 1.0 - smoothstep(0.25, 0.75, length(v * vec2(0.9, 1.1))) * 0.75; // віньєтка
  col *= 1.0 - smoothstep(0.7, 0.88, outTexCoord.y) * uTop; // під лого темніше
  col *= uDim;
  gl_FragColor = vec4(col, 1.0);
}`;
function addFluid(e, t, n = 0, r = 1) {
  return e.add.shader(
    {
      name: `fluid`,
      fragmentSource: FLUID_GLSL,
      setupUniforms: (i) => {
        let [a, o] = t();
        (i(`uTime`, e.game.loop.time / 1e3),
          i(`uSpeed`, LOOK.fluidSpeed),
          i(`uTwist`, LOOK.fluidTwist),
          i(`uBump`, LOOK.fluidBump),
          i(`uAspect`, WIDTH / HEIGHT),
          i(`uTop`, n),
          i(`uDim`, r),
          i(`uCenter`, [a / WIDTH, 1 - o / HEIGHT]),
          i(`uDark`, rgb(LOOK.fluidDark)),
          i(`uLight`, rgb(LOOK.fluidLight)));
      },
    },
    WIDTH / 2,
    HEIGHT / 2,
    WIDTH,
    HEIGHT,
  );
}
var LIQUID_GLSL =
    NOISE_GLSL +
    `
float fbm(vec2 p) { return 0.5 * noise(p, 4096.0) + 0.25 * noise(p * 2.1, 4096.0) + 0.125 * noise(p * 4.3, 4096.0); }
uniform float uTime, uSeed, uAlpha, uGloss, uWave, uFill, uHit, uRound, uShade;
uniform vec2 uSize, uBox;
uniform vec3 uCol;
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
void main() {
  vec2 p = (outTexCoord - 0.5) * uSize;
  float t = uTime + uSeed * 10.0;
  p.x += uBox.x * (1.0 - uFill); // заповнено лише ліву частину
  vec2 box = vec2(uBox.x * uFill, uBox.y);
  float cr = min(uRound, uBox.y), wave = uWave * (1.0 + 2.0 * uHit);
  vec2 q = abs(p) - box + cr;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - cr;
  d += (fbm(p * 2.2 + uSeed * 7.0 + vec2(t * 0.4, -t * 0.3)) - 0.5) * 0.16 * wave; // край тече
  for (int i = 0; i < 5; i++) { // краплі повзають уздовж краю і зливаються з плямою
    float fi = float(i), a = fi * 1.257 + uSeed * 3.0 + t * (0.15 + 0.05 * fi) * (mod(fi, 2.0) * 2.0 - 1.0);
    vec2 c = vec2(cos(a), sin(a)) * (box + 0.06 * wave);
    d = smin(d, length(p - c) - (0.05 + 0.03 * sin(t * 1.3 + fi * 2.0)) * wave, 0.14 * wave);
  }
  float aa = 0.006, al = 1.0 - smoothstep(-aa, aa, d);
  vec3 col = uCol * mix(1.0 - 0.28 * uShade, 1.0, smoothstep(0.0, min(0.22, uBox.y), -d));
  col = mix(col, vec3(1.0, 0.86, 0.7), uHit * 0.8); // спалах від удару
  float gl = (1.0 - smoothstep(0.0, min(0.035, uBox.y * 0.4), abs(d + min(0.09, uBox.y * 0.5)))) * smoothstep(0.5, 1.0, dot(normalize(p + 1e-4), vec2(-0.45, 0.89)));
  gl_FragColor = vec4(mix(col, vec3(1.0, 0.95, 0.8), gl * 0.7 * uGloss) * al, al) * uAlpha;
}`,
  LIQUID_PAD = 30;
function addLiquid(
  e,
  t,
  n,
  r,
  i,
  a,
  o,
  { alpha: s = 1, gloss: c = 1, wave: l = 1, round: u = 12, shade: d = 1 } = {},
) {
  let f = { fill: 1, hit: 0 },
    p = r + 60,
    m = i + 60;
  return Object.assign(
    e.add.shader(
      {
        name: `liquid`,
        fragmentSource: LIQUID_GLSL,
        setupUniforms: (t) => {
          (t(`uTime`, e.game.loop.time / 1e3),
            t(`uSeed`, o),
            t(`uSize`, [p / 100, m / 100]),
            t(`uBox`, [r / 200, i / 200]),
            t(`uCol`, rgb(a)),
            t(`uAlpha`, s),
            t(`uGloss`, c),
            t(`uWave`, l),
            t(`uRound`, u / 100),
            t(`uShade`, d),
            t(`uFill`, f.fill),
            t(`uHit`, f.hit));
        },
      },
      t,
      n,
      p,
      m,
    ),
    { live: f },
  );
}
var FONT = { fontFamily: `Arial Black, sans-serif`, fontStyle: `900` },
  renderText = GameObjects.Text.prototype.renderWebGL;
function letterBoxes(e) {
  let { style: t, padding: n, context: r } = e,
    i = [];
  t.syncFont(e.canvas, r);
  let a = t.wordWrapWidth ? e.runWordWrap(e.text).split(e.splitRegExp) : e.text.split(e.splitRegExp),
    o = (e.height - n.top - n.bottom) / a.length,
    s = (e) => r.measureText(e).width,
    c = e.width - n.left - n.right;
  return (
    a.forEach((r, l) => {
      let u = n.left + (t.align === `center` ? Math.round((c - s(r)) / 2) : 0),
        d = [...r],
        f = l ? n.top + l * o : 0,
        p = l < a.length - 1 ? n.top + (l + 1) * o : e.height;
      d.forEach((t, n) => {
        let r = n ? u + s(d.slice(0, n).join(``)) : 0,
          a = n < d.length - 1 ? u + s(d.slice(0, n + 1).join(``)) : e.width;
        t.trim() && i.push([r, f, a - r, p - f]);
      });
    }),
    i
  );
}
GameObjects.Text.prototype.renderWebGL = function (e, t, n, r) {
  if (!/\p{L}/u.test(t.text)) return renderText(e, t, n, r);
  t.lettersOf !== t.text && ((t.letters = letterBoxes(t)), (t.lettersOf = t.text));
  let {
      x: i,
      y: a,
      rotation: o,
      originX: s,
      originY: c,
      displayOriginX: l,
      displayOriginY: u,
      scaleX: d,
      scaleY: f,
    } = t,
    p = Math.cos(o),
    m = Math.sin(o),
    h = parseInt(t.style.fontSize) * 0.028,
    g = performance.now() / 1e3;
  ((t.isCropped = !0),
    t.letters.forEach(([s, c, _, v], y) => {
      let b = s + _ / 2,
        x = c + v / 2,
        S = (b - l + h * 0.5 * Math.sin(g * 0.9 + y * 2.1)) * d,
        C = (x - u + h * Math.sin(g * 1.3 + y * 1.3)) * f;
      (t.frame.setCropUVs(t._crop, s, c, _, v, t.flipX, t.flipY),
        (t.displayOriginX = b),
        (t.displayOriginY = x),
        (t.x = i + S * p - C * m),
        (t.y = a + S * m + C * p),
        (t.rotation = o + 0.035 * Math.sin(g * 1.05 + y * 1.7)),
        renderText(e, t, n, r));
    }),
    (t.isCropped = !1),
    Object.assign(t, {
      x: i,
      y: a,
      rotation: o,
      originX: s,
      originY: c,
      displayOriginX: l,
      displayOriginY: u,
    }));
};
var tint = (e, t) => e.setTint(hex(t)).setTintMode(TintModes.FILL);
function addButton(e, t, n, r, i, a = 26) {
  return tint(e.add.text(t, n, r, { ...FONT, fontSize: a, padding: { y: 10 } }), COLORS.cream)
    .setOrigin(0.5)
    .setInteractive({ useHandCursor: !0 })
    .on(`pointerdown`, i);
}
function onTap(e, t) {
  let n = !1;
  return e
    .setInteractive({ useHandCursor: !0 })
    .on(`pointerdown`, () => {
      n = !0;
    })
    .on(`pointerout`, () => {
      n = !1;
    })
    .on(`pointerup`, () => {
      n && ((n = !1), t());
    });
}
function addPills(e, t, n, ...r) {
  let i = r.map(([r, i, a, o]) => {
    let s = a === LISTEN_URL,
      c = s
        ? () => {
            window.open(a, `_blank`, `noopener`);
          }
        : a === SHOP_URL
          ? () => location.assign(a)
          : a,
      l = [e.add.text(0, 0, r, { ...FONT, fontSize: n, color: COLORS.cream }).setOrigin(0.5)],
      u = n * 2.1;
    (o && l.unshift(tint(e.add.image(0, 0, o).setDisplaySize(n * 1.1, n * 1.1), COLORS.cream)),
      layoutRow(0, 8, ...l));
    let d = l.reduce((e, t) => e + t.displayWidth, 0) + (o ? 8 : 0) + n * 2;
    return e.add
      .container(0, t, [
        onTap(e.add.rectangle(0, 0, d, u, hex(i)).setRounded(u / 2), c),
        ...l,
        ...(s
          ? [
              e.add.circle(d / 2 - 7, 4 - u / 2, 10, hex(COLORS.cream)),
              tint(e.add.image(d / 2 - 7, 4 - u / 2, `out`).setDisplaySize(12, 12), COLORS.night),
            ]
          : []),
      ])
      .setSize(d, u);
  });
  return (layoutRow(WIDTH / 2, 16, ...i), i);
}
function addPhoto(e, t, n, r, i, a, o, s = !0) {
  let c = e.add.image(t, n, `photo-${r}-${s ? `s` : `b`}`).setAngle(o);
  return (
    c.setScale(Math.min(i / c.width, a / c.height)),
    s ? onTap(c, () => openPhoto(r)) : c.setTint(0xa0a0a0)
  );
}
var photoDialog = document.getElementById(`photo`);
photoDialog.addEventListener(`click`, () => photoDialog.close());
function openPhoto(e) {
  let t = photoDialog.querySelector(`img`);
  ((t.src = `${ASSETS}photos/${e}.webp`),
    (t.style.backgroundImage = `url(${ASSETS}photos/${e}-s.webp)`),
    photoDialog.showModal(),
    photoDialog.focus());
}
function layoutRow(e, t, ...n) {
  let r = e - (n.reduce((e, t) => e + t.displayWidth, 0) + t * (n.length - 1)) / 2;
  for (let e of n) ((e.x = r + e.displayWidth * e.originX), (r += e.displayWidth + t));
}
function addBossCount(e, t, n, r, i, a) {
  let o = tint(
      e.add
        .image(0, n, `ufo-icon`)
        .setDisplaySize(i * 1.2, i * 0.825)
        .setOrigin(0, 0.5),
      a,
    ),
    s = tint(e.add.text(0, n, r, { ...FONT, fontSize: i }).setOrigin(0, 0.5), a);
  return (layoutRow(t, i * 0.3, o, s), [o, s]);
}
var HERO_ANIMS = { idle: [0, 4, 4, -1], guitar: [4, 4, 12, 1], raise: [12, 4, 8, 2], glide: [17, 2, 5, -1] };
function loadHero(e) {
  e.load.spritesheet(`hero`, `hero/hero.webp`, { frameWidth: 190, frameHeight: 190 });
}
function addHero(e, t, n, r, i) {
  for (let [t, [n, r, i, a]] of Object.entries(HERO_ANIMS))
    e.anims.exists(t) ||
      e.anims.create({
        key: t,
        frameRate: i,
        repeat: a,
        frames: e.anims.generateFrameNumbers(`hero`, { start: n, end: n + r - 1 }),
      });
  return e.add.sprite(t, n, `hero`).setOrigin(0.5, 1).setScale(r).play(i);
}
var UFO_GLSL =
  NOISE_GLSL +
  `
uniform float uTime, uGlow;
const vec3 WARM = vec3(1.0, 0.78, 0.42);
float ell(vec3 p, vec3 r) { float a = length(p / r), b = length(p / (r * r)); return a * (a - 1.0) / max(b, 1e-3); }
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
float dome(vec3 p) { return ell(p - vec3(0.0, 0.2, 0.0), vec3(0.36, 0.33, 0.36)); }
float hull(vec3 p) {
  float r = length(p.xz), d = ell(p, vec3(1.0, 0.17, 1.0));
  d = smin(d, ell(p - vec3(0.0, 0.11, 0.0), vec3(0.6, 0.15, 0.6)), 0.05);
  d = smin(d, ell(p + vec3(0.0, 0.10, 0.0), vec3(0.55, 0.15, 0.55)), 0.05);
  return min(d, length(vec2(r - 0.98, p.y)) - 0.035);
}
float map(vec3 p) { return min(hull(p), dome(p)); }
vec3 env(vec3 d) { // лійка згори, темна вулиця знизу
  float n = noise(vec2(d.x * 3.0 + 40.0, d.y * 5.0 + d.z * 2.0 + 40.0), 4096.0);
  vec3 c = mix(vec3(0.03, 0.03, 0.045), vec3(0.85, 0.16, 0.08) * (0.35 + n), smoothstep(-0.25, 0.8, d.y));
  return c + vec3(1.0, 0.86, 0.7) * 1.6 * pow(max(dot(d, normalize(vec3(-0.55, 0.7, -0.45))), 0.0), 18.0);
}
void main() {
  vec2 q = vec2((outTexCoord.x - 0.5) * 2.6, (outTexCoord.y - 1.0) * 3.4 + ${(0.75).toFixed(2)});
  float tilt = 0.07 * sin(uTime * 1.3);
  vec2 v = mat2(cos(tilt), -sin(tilt), sin(tilt), cos(tilt)) * q;
  vec3 rd = vec3(0.0, 0.33, 0.944), ro = vec3(v.x, 0.0, 0.0) + v.y * vec3(0.0, 0.944, -0.33) - rd * 2.0;
  float t = 0.6, near = 1.0; bool hit = false; vec3 p = ro;
  if (abs(v.x) < 1.1 && v.y > -0.55) for (int i = 0; i < 70; i++) {
    p = ro + rd * t; float d = map(p);
    near = min(near, d);
    if (d < 0.002) { hit = true; break; }
    t += d * 0.8; if (t > 3.4) break;
  }
  // промінь: конус від дна донизу, пил у ньому пливе; додається до фону (альфа 0)
  float y = -v.y - 0.12, wd = 0.27 + 0.24 * max(y, 0.0), e = abs(v.x) / wd;
  float beam = uGlow * smoothstep(0.0, 0.1, y) * exp(-max(y, 0.0) * 0.8) * smoothstep(2.6, 1.6, y) * (1.0 - smoothstep(0.35, 1.0, e))
    * (0.75 + 0.5 * noise(vec2(v.x * 7.0 + 50.0, y * 3.0 + 50.0 - uTime * 2.0), 4096.0));
  vec4 bg = vec4(WARM * beam * 0.75, beam * 0.15);
  bg.rgb += WARM * uGlow * 0.35 * exp(-dot(q + vec2(0.0, 0.2), (q + vec2(0.0, 0.2)) * vec2(3.0, 9.0))); // ореол
  float cov = hit ? 1.0 : 1.0 - smoothstep(0.002, 0.012, near);
  if (cov <= 0.0) { gl_FragColor = bg; return; }
  vec2 h = vec2(0.003, 0.0);
  vec3 n = normalize(vec3(map(p + h.xyy) - map(p - h.xyy), map(p + h.yxy) - map(p - h.yxy), map(p + h.yyx) - map(p - h.yyx)));
  float r = length(p.xz), a = atan(p.z, p.x) / 6.2831853 + uTime * 0.22, fres = pow(1.0 - max(dot(n, -rd), 0.0), 3.0);
  vec3 col;
  if (dome(p) < hull(p)) { // скляний купол із теплим світлом усередині
    float ribs = smoothstep(0.035, 0.015, abs(fract(a * 8.0) - 0.5) * r);
    col = vec3(0.10, 0.02, 0.015) + vec3(1.0, 0.42, 0.12) * 0.5 * exp(-pow((p.y - 0.24) * 6.0, 2.0)) + env(reflect(rd, n)) * (0.35 + 0.8 * fres);
    col = mix(col, vec3(0.06, 0.05, 0.05), ribs * 0.8);
  } else {
    float cell = floor(a * 16.0), seg = abs(fract(a * 16.0) - 0.5), seam = smoothstep(0.012, 0.004, (0.5 - seg) * r * 0.39);
    seam = max(seam, max(smoothstep(0.012, 0.004, abs(r - 0.9)), smoothstep(0.012, 0.004, abs(r - 0.6))));
    float plate = 0.8 + 0.4 * hash(vec2(mod(cell, 16.0) + 3.0, floor(r * 3.3) + 7.0));
    float scr = noise(vec2(fract(a) * 90.0, r * 60.0 + 9.0), 90.0) * 0.5 + noise(vec2(fract(a) * 12.0, r * 7.0 + 3.0), 12.0) * 0.5; // подряпини й плями
    vec3 metal = vec3(0.50, 0.47, 0.46) * plate * (0.55 + 0.7 * scr);
    float dif = max(dot(n, normalize(vec3(-0.5, 0.75, -0.45))), 0.0), under = max(-n.y, 0.0);
    col = metal * (vec3(1.0, 0.62, 0.5) * dif * 0.9 + vec3(0.10, 0.11, 0.16) + vec3(0.12, 0.13, 0.2) * under);
    col += env(reflect(rd, n)) * (0.30 + 0.7 * fres) * (0.5 + 0.6 * scr);
    col *= 1.0 - 0.7 * seam;
    if (p.y < 0.02) {
      col += metal * WARM * uGlow * 2.2 * exp(-max(r - 0.28, 0.0) * 4.0); // світло розтікається по дну
      float la = (fract(a * 14.0) - 0.5) / 14.0 * 6.2831853 * r, b = length(vec2(la, (r - 0.77) * 1.0)), on = 0.45 + 0.55 * step(0.5, fract(floor(a * 14.0) * 0.5 + floor(uTime * 3.0) * 0.5));
      vec3 lamp = mix(vec3(1.0, 0.24, 0.10), WARM, on);
      col = mix(col, vec3(0.03), smoothstep(0.066, 0.056, b));
      col = mix(col, lamp * (0.7 + 0.9 * on) + 0.35 * on, smoothstep(0.05, 0.036, b)) + lamp * on * 0.35 * exp(-b * 14.0);
      float rings = 0.75 + 0.25 * sin(r * 90.0), core = smoothstep(0.31, 0.285, r); // випромінювач
      col = mix(col, vec3(0.02), smoothstep(0.35, 0.335, r));
      col = mix(col, WARM * rings * (0.22 + 1.5 * uGlow) + vec3(1.0, 0.95, 0.85) * uGlow * smoothstep(0.3, 0.0, r), core);
    }
  }
  gl_FragColor = mix(bg, vec4(max(col, 0.0), 1.0), cov);
}`;
function addUfo(e, t = { v: 0 }) {
  return e.add.shader(
    {
      name: `ufo`,
      fragmentSource: UFO_GLSL,
      setupUniforms: (n) => {
        (n(`uTime`, e.game.loop.time / 1e3), n(`uGlow`, t.v));
      },
    },
    0,
    95,
    260,
    340,
  );
}
var PLACES = { street: [0, 1, 2], forest: [0], overlook: [0], stage: [0], cliff: [0] },
  WINDOWS_GLSL = `
precision highp float;
varying vec2 outTexCoord;
uniform sampler2D uA, uB, uPhase;
uniform float uT;
void main() {
  float on = step(0.5, fract(uT + texture2D(uPhase, outTexCoord).r * 4.5));
  gl_FragColor = mix(texture2D(uA, outTexCoord), texture2D(uB, outTexCoord), on);
}`;
function addPlace(e, t) {
  let n = PLACES[t].map((e) => `bg-${t}-${e}`);
  if (n.length < 3) return e.add.image(WIDTH / 2, HEIGHT / 2, n[0]);
  e.add.shader(
    {
      name: `windows`,
      fragmentSource: WINDOWS_GLSL,
      initialUniforms: { uA: 0, uB: 1, uPhase: 2 },
      setupUniforms: (t) => t(`uT`, ((e.game.loop.time / 1e3) * LOOK.alleyBlink) / 120),
    },
    WIDTH / 2,
    HEIGHT / 2,
    WIDTH,
    HEIGHT,
    n,
  );
}
var FLY_W = 150,
  FLY_H = 420,
  FLYING_GLSL = `
precision highp float;
varying vec2 outTexCoord;
uniform sampler2D uTex;
uniform vec2 uSize;
uniform float uAng, uDir, uTrail, uAlpha, uGlow;
vec4 item(vec2 p) { // p — від центру предмета, вісь y назад по руху
  p.y *= uDir;
  vec2 uv = mat2(cos(uAng), sin(uAng), -sin(uAng), cos(uAng)) * p / uSize + 0.5;
  vec2 in01 = step(vec2(0.0), uv) * step(uv, vec2(1.0));
  return texture2D(uTex, uv) * in01.x * in01.y;
}
void main() {
  vec2 p = (outTexCoord - 0.5) * vec2(${FLY_W}.0, ${FLY_H}.0);
  p.y *= uDir;
  float jit = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.99, 78.23))) * 43758.5); // розмиває сходинки між копіями
  vec4 tr = vec4(0.0);
  for (int i = 0; i < 14; i++) {
    float k = (float(i) + jit) / 14.0;
    tr += item(vec2(p.x * (1.0 + 0.35 * k), p.y - 14.0 - 130.0 * k)) * (1.0 - k) * (1.0 - k);
  }
  tr *= 0.085 * uTrail;
  vec4 c = item(vec2(p.x, p.y / (1.0 + 0.16 * uTrail * smoothstep(0.0, uSize.y * 0.5, p.y))));
  gl_FragColor = (c + tr * (1.0 - c.a)) * uAlpha;
  gl_FragColor.rgb += uGlow * (vec3(0.05, 0.32, 1.0) * exp(-dot(p, p) / 1300.0) * 0.75 + c.rgb * c.a * 0.35); // альфа та сама, тож світло додається
}`;
function addFlying(e, t, n, r) {
  let { width: i, height: a } = e.textures.get(r).getSourceImage(),
    o = { spin: 0, dir: 1, trail: 0, alpha: 1, glow: 0 };
  return Object.assign(
    e.add.shader(
      {
        name: `flying`,
        fragmentSource: FLYING_GLSL,
        initialUniforms: { uTex: 0, uSize: [i, a] },
        setupUniforms: (e) => {
          (e(`uAng`, (o.spin * Math.PI) / 180),
            e(`uDir`, o.dir),
            e(`uTrail`, o.trail),
            e(`uAlpha`, o.alpha),
            e(`uGlow`, o.glow));
        },
      },
      t,
      n,
      FLY_W,
      FLY_H,
      [r],
    ),
    { fly: o },
  );
}
var GRAIN_GLSL = `
precision highp float;
uniform float uGrain, uSeed;
void main() {
  vec2 p = fract(floor(gl_FragCoord.xy) * vec2(0.1031, 0.1137) + uSeed);
  p += dot(p, p.yx + 33.33);
  float n = (fract((p.x + p.y) * p.x * 7.13) - 0.5) * uGrain;
  gl_FragColor = vec4(vec3(max(n, 0.0)), max(-n, 0.0) * 2.0);
}`;
function addGrain(e) {
  e.add
    .shader(
      {
        name: `grain`,
        fragmentSource: GRAIN_GLSL,
        setupUniforms: (e) => {
          (e(`uGrain`, LOOK.grain), e(`uSeed`, Math.random()));
        },
      },
      WIDTH / 2,
      HEIGHT / 2,
      WIDTH,
      HEIGHT,
    )
    .setDepth(1e9);
}
function addSettings(e, { onLang: t = () => e.scene.restart({ settings: !0 }), onClose: n = () => {} } = {}) {
  let r = Object.keys(TEXTS),
    i = e.add.container(0, 0).setDepth(11).setVisible(!1),
    a = (t, n) => {
      let r = e.add.rectangle(150, t, 260, 8, hex(COLORS.gold)).setOrigin(0, 0.5),
        i = e.add.circle(150, t, 16, hex(COLORS.cream)),
        a = (e) => {
          (n(PMath.Clamp((e.x - 150) / 260, 0, 1)), persist(), f());
        },
        o = e.add
          .zone(280, t, 310, 60)
          .setInteractive({ useHandCursor: !0, draggable: !0 })
          .on(`pointerdown`, a)
          .on(`drag`, a);
      return {
        grab: o,
        parts: [e.add.rectangle(150, t, 260, 8, hex(COLORS.dim)).setOrigin(0, 0.5), r, i, o],
        show(e, t) {
          ((i.x = 150 + 260 * e), (r.width = 260 * e), r.setAlpha(t ? 1 : 0.3), i.setAlpha(t ? 1 : 0.5));
        },
      };
    },
    o = addButton(
      e,
      78,
      210,
      `🎵`,
      () => {
        ((save.sound = !(save.sound && save.vol)), (save.vol ||= 0.6), persist(), f());
      },
      56,
    ),
    s = a(210, (e) => {
      ((save.vol = e), (save.sound = !0));
    }),
    c = addButton(
      e,
      78,
      320,
      `🗣️`,
      () => {
        ((save.talk = !(save.talk && save.voice)), (save.voice ||= 1), persist(), f(), shout(`good`));
      },
      56,
    ),
    l = a(320, (e) => {
      ((save.voice = e), (save.talk = !0));
    });
  l.grab.on(`pointerup`, () => shout(`good`)).on(`dragend`, () => shout(`good`));
  let u = addButton(
      e,
      WIDTH / 2,
      410,
      ``,
      () => {
        ((save.swear = !save.swear), persist(), f(), shout(`hurt`));
      },
      30,
    ),
    d = r.map((n, r) =>
      addButton(
        e,
        WIDTH / 2 + (r - 1) * 120,
        600,
        n.toUpperCase(),
        () => {
          ((save.lang = n), persist(), f(), t());
        },
        36,
      ),
    ),
    f = () => {
      (applyVolume(),
        o.setAlpha(save.sound && save.vol ? 1 : 0.4),
        s.show(save.vol, save.sound),
        l.show(save.voice, save.talk),
        c.setAlpha(save.talk && save.voice ? 1 : 0.4),
        tint(
          u.setText(`${text(`swear`)} ${save.swear ? `✓` : `✕`}`).setAlpha(save.talk && save.voice ? 1 : 0.4),
          save.swear ? COLORS.gold : COLORS.cream,
        ),
        d.forEach((e, t) => tint(e, r[t] === save.lang ? COLORS.gold : COLORS.cream)));
    };
  (f(),
    i.add([
      e.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, hex(COLORS.night), 0.82).setInteractive(),
      o,
      ...s.parts,
      c,
      ...l.parts,
      u,
      tint(e.add.image(WIDTH / 2, 525, `globe`).setScale(0.7), COLORS.cream),
      ...d,
      addButton(e, 436, 44, `✕`, () => h(!1), 40),
      ...addPills(e, 700, 22, [text(`site`), COLORS.dim, SHOP_URL]),
    ]));
  let p = e.cameras.main,
    m = e.cameras.add(0, 0, WIDTH, HEIGHT);
  (p.ignore(i), m.setVisible(!1));
  let h = (t) => {
    (m.ignore(e.children.list.filter((e) => e !== i)),
      i.setVisible(t),
      m.setVisible(t),
      t ? p.filters.internal.addBlur(1, 2, 2, 1, 0xffffff, 6) : p.filters.internal.clear(),
      t || n());
  };
  return Object.assign(h, { box: i });
}
var MenuScene = class extends Scene {
    constructor() {
      super(`menu`);
    }
    preload() {
      (this.load.setPath(ASSETS),
        this.load.on(`progress`, (e) => loadBox.style.setProperty(`--p`, `${e * 100}%`)));
      for (let e of MENU_LAYERS) this.load.image(`menu-` + e.key, `menu/${e.key}.webp`);
      loadHero(this);
      for (let e of [
        `egg`,
        `tomato`,
        `note`,
        `trident`,
        `pedal`,
        `splat-tomato`,
        `splat-egg`,
        `splat-screen`,
      ])
        this.load.image(e, `run/${e}.webp`);
      for (let [e, t] of Object.entries(PLACES))
        for (let n of t) this.load.image(`bg-${e}-${n}`, `run/bg-${e}-${n}.webp`);
      (PHOTO_GOALS.forEach((e, t) => {
        for (let e of `sb`) this.load.image(`photo-${t + 1}-${e}`, `photos/${t + 1}-${e}.webp`);
      }),
        this.load.svg(`globe`, `run/globe.svg`, { width: 64, height: 64 }));
      for (let e of [`cup`, `listen`, `shop`, `out`, `clock`, `pick`, `pause`])
        this.load.svg(e, `run/${e}.svg`, { width: 64, height: 64 });
      (this.load.svg(`ufo-icon`, `run/ufo.svg`, { width: 128, height: 88 }),
        this.load.svg(`hand`, `run/hand.svg`, { width: 128, height: 128 }),
        this.load.svg(`swipe`, `run/swipe.svg`, { width: 192, height: 48 }));
      for (let e of [`no`, `yes`]) this.load.svg(e, `run/${e}.svg`, { width: 96, height: 96 });
    }
    create(e) {
      for (let e of [addUfo(this), addFlying(this, 0, 0, `egg`)]) e.setRenderToTexture().destroy();
      (addGrain(this),
        (document.documentElement.lang = save.lang),
        addFluid(
          this,
          () => [LOOK.heroX - this.par.x * LOOK.parallax * 0.05, LOOK.heroY - 200 * LOOK.heroS],
          0.55,
        ),
        (this.layers = [...MENU_LAYERS]
          .sort((e, t) => e.depth - t.depth)
          .map((e) => ({ ...e, img: this.add.image(0, 0, `menu-` + e.key) }))),
        (this.par = { x: 0, y: 0 }),
        (this.lastMove = -1e9),
        this.input.on(`pointermove`, () => {
          this.lastMove = this.time.now;
        }));
      let t = () => {
          !a.visible && loadBox.hidden && curtain().go(this, `run`);
        },
        n = (e, t, n, r, i) =>
          addLiquid(this, e, 680, t * 2, t * 2, n, r, { gloss: 0, shade: 0, round: t, wave: t / 60 })
            .setDepth(3)
            .setInteractive({
              hitArea: new Geom.Circle(t + LIQUID_PAD, t + LIQUID_PAD, t),
              hitAreaCallback: Geom.Circle.Contains,
              useHandCursor: !0,
            })
            .on(`pointerdown`, i);
      (n(WIDTH / 2, 58, `#db2410`, 0.3, t),
        tint(this.add.text(246, 680, `▶`, { fontSize: 56 }).setOrigin(0.5), `#f6eadb`).setDepth(3),
        this.input.keyboard.on(`keydown-SPACE`, t),
        this.input.keyboard.on(`keydown-ENTER`, t),
        addButton(this, 436, 44, `⚙️`, () => i(!0), 40).setDepth(3));
      let r = addButton(
        this,
        63,
        44,
        `❤️`,
        () => {
          a.visible || this.scene.start(`gallery`);
        },
        40,
      ).setDepth(3);
      (this.tweens.add({ targets: r, scale: 1.12, duration: 550, ease: `Sine.inOut`, yoyo: !0, repeat: -1 }),
        n(362, 36, COLORS.gold, 0.7, () => {
          a.visible || this.scene.start(`board`);
        }),
        tint(this.add.image(362, 680, `cup`).setDisplaySize(36, 36), `#ffffff`).setDepth(3));
      addPills(this, 771, 17, [text(`site`), COLORS.dim, SHOP_URL]).forEach((e) => e.setDepth(3));
      let i = addSettings(this),
        a = i.box;
      i(!!e?.settings);
    }
    update(e) {
      let t = this.input.activePointer,
        n = e - this.lastMove > 2e3,
        r = e / 1e3,
        i = n ? Math.sin(r * 0.6) * 0.6 : (t.x / WIDTH - 0.5) * 2,
        a = n ? Math.sin(r * 0.43) * 0.4 : (t.y / HEIGHT - 0.5) * 2;
      ((this.par.x += (i - this.par.x) * 0.06), (this.par.y += (a - this.par.y) * 0.06));
      let o = LOOK.parallax,
        s = this.par.x * o,
        c = this.par.y * o,
        l = LOOK.heroS;
      for (let e of this.layers) {
        let t = PMath.Clamp(LOOK.heroX + (e.x - 1e3) * l, 55, 425),
          n = LOOK.heroY + (e.y - 1e3) * l,
          r = Math.min(1, 456 / (e.img.width * l * 2));
        e.img.setPosition(t - s * e.depth, n - c * e.depth).setScale(l * 2 * r);
      }
    }
  },
  GalleryScene = class extends Scene {
    constructor() {
      super(`gallery`);
    }
    create() {
      (addGrain(this), addFluid(this, () => [WIDTH / 2, HEIGHT / 2], 0, 0.3));
      let e = () => {
        photoDialog.open || this.scene.start(`menu`, {});
      };
      (addButton(this, 36, 40, `<`, e, 44).setFontFamily(`Arial, sans-serif`).setFontStyle(``),
        this.input.keyboard.on(`keydown-ESC`, e),
        addBossCount(this, WIDTH / 2, 40, save.kills, 32, COLORS.red));
      let t = this.add
        .text(WIDTH / 2, 86, text(`motto`), { ...FONT, fontSize: 18, color: COLORS.cream })
        .setOrigin(0.5);
      (t.setScale(Math.min(1, 456 / t.width)),
        addPills(
          this,
          766,
          18,
          [text(`listen`), COLORS.red, LISTEN_URL, `listen`],
          [text(`shop`), COLORS.dim, SHOP_URL, `shop`],
        ));
      let n = 0,
        r = this.add.renderTexture(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT),
        i = (e) => {
          (r.draw(e).render(), e.destroy());
        },
        a = () => this.scene.restart();
      (this.renderer.once(`restorewebgl`, a),
        this.events.once(`shutdown`, () => this.renderer.off(`restorewebgl`, a)),
        PHOTO_GOALS.forEach((e, t) => {
          let r = t + 1,
            a = this.textures.get(`photo-${r}-s`).getSourceImage(),
            o = a.width > a.height ? 2 : 1,
            s = save.kills >= e,
            c = 8 + ((n % 4) + o / 2) * 116 + 6 * Math.sin(r * 2.4),
            l = 108 + (Math.floor(n / 4) + 0.5) * 156 + 7 * Math.sin(r * 4.1),
            u = addPhoto(this, c, l, r, 116 * o - 10, 154, 5 * Math.sin(r * 1.9 + 1), s);
          (s &&
            onTap(this.add.zone(c, l, u.displayWidth, u.displayHeight).setAngle(u.angle), () => openPhoto(r)),
            i(u),
            s ||
              (i(
                this.add.rectangle(c, l, 40 + 13 * `${e}`.length, 30, hex(COLORS.night), 0.7).setRounded(15),
              ),
              addBossCount(this, c, l, e, 20, COLORS.cream).forEach(i)),
            (n += o));
        }));
    }
  },
  BoardScene = class extends Scene {
    constructor() {
      super(`board`);
    }
    create() {
      (addGrain(this), addFluid(this, () => [WIDTH / 2, 190], 0, 0.35));
      let e = () => this.scene.start(`menu`, {});
      (this.input.keyboard.on(`keydown-ESC`, e),
        openBoard(text, e),
        this.events.once(`shutdown`, closeBoard));
    }
  },
  RunScene = class extends Scene {
    constructor() {
      super(`run`);
    }
    create(e) {
      ((this.time.paused = !1), this.tweens.resumeAll(), addGrain(this));
      let t = save.run,
        n = t;
      ((this.ups = { ...NO_UPS, ...n?.ups }),
        (this.level = n?.level || 1),
        (this.cfg = levelConfig(this.level, this.ups)),
        (this.hp = t?.hp ?? RULES.hearts),
        (this.eggs = t?.eggs ?? 0),
        (this.pending = t?.pending ?? 0),
        (this.goal = t?.goal ?? [0, RULES.firstGoal]),
        (this.beaten = t?.beaten ?? 0),
        (this.lived = t?.lived ?? 0),
        (this.started = !1),
        (this.ticket = t ? (t.ticket ?? !1) : null),
        (this.offered = t?.offered),
        (this.items = []),
        (this.pool = { egg: [], note: [], trident: [], tomato: [], pedal: [] }),
        (this.pedals = n?.pedals || 0),
        (this.combo = 0),
        (this.comboLeft = 0),
        (this.over = !1),
        (this.paused = !1),
        addFluid(this, () => [WIDTH / 2, 140], 0, 0.55));
      let r = Object.keys(PLACES),
        i = (this.place = PLACES[n?.place] ? n.place : (e?.place ?? r[save.bg++ % r.length]));
      (persist(),
        (this.glow = { v: 0 }),
        addPlace(this, i),
        (this.splats = this.add.container(0, 0)),
        (this.invUntil = 0),
        (this.ufo = addUfo(this, this.glow)),
        (this.boss = this.add.container(WIDTH / 2, 140, [this.ufo]).setScale(0)),
        t ? (this.bossAlive = !1) : this.newBoss(),
        addLiquid(this, WIDTH / 2, 8, 540, 120, COLORS.night, 0.6, { alpha: 0.75, gloss: 0 }),
        (this.bossBar = addLiquid(this, WIDTH / 2, 15, 452, 13, COLORS.red, 0.9, { wave: 0.3 })),
        (this.bossBar.live.fill = 0));
      let a = { fontSize: 22, color: COLORS.cream };
      ((this.hpText = tint(this.add.text(12, 44, ``, a).setOrigin(0, 0.5), COLORS.red)),
        (this.hpLost = tint(this.add.text(12, 44, ``, a).setOrigin(0, 0.5), COLORS.dim)),
        tint(this.add.image(WIDTH / 2 - 18, 44, `ufo-icon`).setScale(0.25), COLORS.cream),
        (this.levelText = tint(this.add.text(246, 44, ``, a).setOrigin(0, 0.5), COLORS.cream)),
        tint(this.add.image(456, 44, `pause`).setDisplaySize(24, 24), COLORS.cream),
        this.add
          .zone(452, 40, 56, 72)
          .setInteractive({ useHandCursor: !0 })
          .on(`pointerdown`, () => this.pause()),
        (this.eggText = tint(this.add.text(430, 44, ``, a).setOrigin(1, 0.5), COLORS.cream)),
        (this.pedalIcon = this.add.image(0, 44, `pedal`).setScale(0.3).setVisible(!1)),
        (this.pedalText = tint(this.add.text(0, 44, ``, a).setOrigin(0, 0.5), COLORS.cream)),
        (this.eggIcon = this.add.image(0, 44, `egg`).setScale(0.27)),
        (this.comboText = this.add.text(WIDTH / 2, 770, ``, { ...FONT, fontSize: 30 }).setOrigin(0.5)),
        (this.player = addHero(this, LANES[1], LOOK.ground, 0.5, `idle`)),
        (this.shadow = this.add.ellipse(0, 0, 46, 8, 0, 0.5)),
        (this.refl = this.add
          .sprite(0, 0, `hero`)
          .setOrigin(0.5, 0)
          .setFlipY(!0)
          .setScale(0.5)
          .setAlpha(0.22)
          .setVisible(i !== `cliff`)),
        (this.ghost = this.add.sprite(0, 0, `hero`).setOrigin(0.5, 1).setAlpha(0)),
        (this.heroFrame = this.player.frame.name),
        (this.trail = [0.28, 0.18, 0.1].map((e) => {
          let t = this.add.sprite(LANES[1], 0, `hero`).setOrigin(0.5, 1).setAlpha(0);
          return ((t.max = e), this.children.moveBelow(t, this.player), t);
        })),
        this.children.moveBelow(this.shadow, this.trail[2]),
        this.children.moveBelow(this.refl, this.shadow),
        this.player.on(`animationcomplete`, () => this.player.play(`idle`)),
        this.refreshHud(),
        (this.targetX = LANES[1]),
        (this.keys = this.input.keyboard.addKeys(`LEFT,RIGHT,A,D,ONE,TWO,THREE`)));
      let o = null;
      (this.input.on(`pointerdown`, (e, t) => {
        o = t.length ? null : e.x;
      }),
        this.input.on(`pointermove`, (e) => {
          o !== null &&
            e.isDown &&
            (!this.over && !this.paused && (this.targetX = PMath.Clamp(this.targetX + e.x - o, ...RANGE_X)),
            (o = e.x));
        }),
        this.input.on(`pointerup`, () => {
          o = null;
        }),
        (this.menuPause = !1),
        (this.settings = addSettings(this, {
          onLang: () =>
            this.menuPause && this.started
              ? (document.documentElement.lang = save.lang)
              : this.scene.restart({ settings: !0, place: this.place, again: e?.again }),
          onClose: () => {
            this.menuPause && ((this.menuPause = !1), this.hold(!1));
          },
        })),
        t
          ? (this.chooseUp(() => {
              (this.nextBoss(), this.scheduleSpawn());
            }),
            e?.settings && this.settings(!0))
          : e?.again
            ? (e.settings || shout(`again`), this.countdown())
            : this.showGuide(),
        !t && e?.settings && this.pause());
      let s = () => {
        this.started && this.pause();
      };
      (this.game.events.on(`hidden`, s),
        this.events.once(`shutdown`, () => this.game.events.off(`hidden`, s)));
    }
    hold(e) {
      ((this.paused = this.time.paused = e),
        e
          ? (this.tweens.pauseAll(), (this.heldAt = this.time.now))
          : (this.tweens.resumeAll(), (this.invUntil += this.time.now - this.heldAt)));
    }
    pause() {
      this.paused || this.over || ((this.menuPause = !0), this.hold(!0), this.settings(!0));
    }
    countdown(e = 1) {
      if (e > 3) return this.scheduleSpawn();
      let t = this.add
        .text(WIDTH / 2, HEIGHT / 2, e, { ...FONT, fontSize: 140, color: COLORS.cream })
        .setOrigin(0.5)
        .setDepth(10);
      this.tweens.add({
        targets: t,
        scale: { from: 1.4, to: 0.8 },
        alpha: { from: 1, to: 0 },
        duration: 700,
        ease: `Quad.in`,
        onComplete: () => {
          (t.destroy(), this.countdown(e + 1));
        },
      });
    }
    showGuide() {
      let e = WIDTH / 2,
        t = this.add.image(212, 690, `hand`).setScale(0.6),
        n = text(`guide`)
          .split(
            `
`,
          )
          .map((e, t) => {
            let n = HEIGHT / 2 + (t - 1) * 58,
              r = this.add.image(0, n, [`tomato`, `egg`, `note`][t]);
            return [
              this.add.image(0, n, t ? `yes` : `no`).setScale(0.36),
              r.setScale(48 / Math.max(r.width, r.height)),
              this.add
                .text(0, n, e, {
                  ...FONT,
                  fontSize: 28,
                  color: t ? COLORS.cream : COLORS.red,
                  padding: { y: 6 },
                })
                .setOrigin(0, 0.5),
            ];
          }),
        r = (368 - Math.max(...n.map((e) => e[2].width))) / 2;
      for (let [e, t, i] of n) ((e.x = r + 18), (t.x = r + 72), (i.x = r + 112));
      let i = this.add
        .container(0, 0, [
          addLiquid(this, WIDTH / 2, HEIGHT / 2, 454, 214, COLORS.night, 0.2, { alpha: 0.75, gloss: 0 }),
          ...n.flat(),
          this.add.image(e, 632, `swipe`).setScale(0.6),
          t,
        ])
        .setDepth(10);
      this.tweens.add({ targets: t, x: 268, duration: 600, ease: `Sine.inOut`, yoyo: !0, repeat: -1 });
      let a = performance.now(),
        o = (e, n) => {
          e.repeat ||
            this.paused ||
            n?.length ||
            curtain().busy ||
            performance.now() - a < 400 ||
            (this.input.off(`pointerdown`, o),
            this.input.keyboard.off(`keydown`, o),
            this.tweens.killTweensOf(t),
            i.destroy(),
            this.scheduleSpawn());
        };
      (this.input.on(`pointerdown`, o), this.input.keyboard.on(`keydown`, o));
    }
    newBoss() {
      ((this.bossMax = this.bossHp = levelConfig(this.level, this.ups).bossHp),
        (this.bossAlive = !0),
        this.ticket === null &&
          startRun().then((e) => {
            this.ticket ??= e;
          }),
        (this.pedalLeft = !0),
        (this.bossScale = Math.min(1.5, 1 + 0.07 * (this.level - 1))),
        this.boss
          .setPosition(WIDTH / 2, 140)
          .setScale(0)
          .setAngle(0));
      this.tweens.add({ targets: this.boss, scale: this.bossScale, duration: 500, ease: `Back.out` });
    }
    dropTomatoes() {
      for (let e of this.items) e.kind === `tomato` && (e.dead = !0);
    }
    killBoss() {
      ((this.bossAlive = !1),
        this.beaten++,
        save.kills++,
        persist(),
        this.player.play(`raise`),
        shout(`win`),
        this.dropTomatoes(),
        this.tweens.killTweensOf(this.boss),
        this.tweens.add({ targets: this.boss, scale: 0, angle: 360, duration: 600 }),
        this.cameras.main.flash(250, 255, 190, 120),
        this.time.delayedCall(1800, () =>
          this.over ? null : this.pending ? this.chooseUp(() => this.nextBoss()) : this.nextBoss(),
        ));
    }
    nextBoss() {
      (this.level++, (this.cfg = levelConfig(this.level, this.ups)), this.newBoss());
    }
    scheduleSpawn() {
      ((this.started = !0),
        this.time.delayedCall(this.cfg.spawnMs, () => {
          (this.spawn(), this.over || this.scheduleSpawn());
        }));
    }
    spawn() {
      if (this.over || !this.bossAlive || this.boss.y !== 140) return;
      let e = PMath.Between(0, 2);
      if (this.pedalLeft && this.bossHp <= this.bossMax / 2)
        return ((this.pedalLeft = !1), this.throwAt(e, `pedal`));
      (this.throwAt(e), Math.random() < this.cfg.doubleChance && this.throwAt((e + PMath.Between(1, 2)) % 3));
    }
    throwAt(e, t = pickThrow(Math.random(), this.cfg.noteChance)) {
      if (t === `tomato` && Math.random() >= this.cfg.tomatoChance) return;
      let n = this.take(t, this.boss.x, 180);
      (this.tweens.add({
        targets: n,
        x: PMath.Clamp(LANES[e] + PMath.Between(-50, 50), ...RANGE_X),
        duration: 200,
      }),
        this.tweens.killTweensOf(this.glow),
        this.tweens.add({
          targets: this.glow,
          v: { from: this.glow.v, to: 0.25 },
          duration: 90,
          hold: 160,
          yoyo: !0,
          onComplete: () => {
            this.glow.v = 0;
          },
        }),
        this.items.push({ obj: n, kind: t, size: 0.5, vy: this.cfg.fall, spin: PMath.Between(-160, 160) }));
    }
    take(e, t, n) {
      let r = (this.pool[e].pop() ?? addFlying(this, 0, 0, e)).setPosition(t, n).setScale(0.5).setVisible(!0);
      return (Object.assign(r.fly, { spin: 0, dir: 1, trail: 0, alpha: 1 }), r);
    }
    release({ obj: e, kind: t }) {
      (this.tweens.killTweensOf([e, e.fly]), this.pool[t].push(e.setVisible(!1)));
    }
    update(e, t) {
      let n = this.player,
        r = LOOK.ground - n.y;
      (this.shadow.setPosition(n.x, LOOK.ground - 2).setScale(Math.max(0, 1 - r / 90)),
        this.refl
          .setTexture(`hero`, n.frame.name)
          .setFlipX(n.flipX)
          .setAngle(-n.angle)
          .setScale(n.scale)
          .setAlpha(0.22 * n.alpha)
          .setPosition(n.x, LOOK.ground + r - 3),
        n.frame.name !== this.heroFrame &&
          ((this.ghost.setFrame(this.heroFrame).setFlipX(this.heroFlip).fade = 1),
          (this.ghost.ms = Math.max(this.heroFrame, n.frame.name) < 4 ? 240 : 60),
          (this.heroFrame = n.frame.name)),
        (this.heroFlip = n.flipX),
        (this.ghost.fade = Math.max(0, (this.ghost.fade ?? 0) - t / (this.ghost.ms ?? 60))),
        this.ghost
          .setPosition(n.x, n.y)
          .setScale(n.scale)
          .setAngle(n.angle)
          .setAlpha(this.ghost.fade * n.alpha));
      let i = n;
      for (let e of this.trail)
        ((e.x += (i.x - e.x) * (1 - Math.exp(-t / 45))),
          (e
            .setFrame(n.frame.name)
            .setFlipX(n.flipX)
            .setScale(n.scale)
            .setAngle(n.angle)
            .setAlpha(e.max * n.alpha * Math.min(1, Math.abs(n.x - e.x) / 25)).y = n.y),
          (i = e));
      if (this.paused) {
        this.upIcons?.forEach(([e, t]) => t.setAngle(5 * Math.sin(performance.now() / 600 + e * 1.8)));
        return;
      }
      let a = t / 1e3;
      if (!this.over) {
        this.started && (this.lived += a);
        let e = this.keys,
          t = (e.RIGHT.isDown || e.D.isDown) - (e.LEFT.isDown || e.A.isDown);
        this.targetX = PMath.Clamp(this.targetX + t * 420 * a, ...RANGE_X);
        let r = this.targetX - n.x,
          i = n.anims.getName();
        ((n.x += r * (1 - Math.exp(-a / 0.05))),
          Math.abs(r) > 6
            ? (n.setFlipX(r < 0), i === `idle` && n.play(`glide`))
            : Math.abs(r) < 2 && i === `glide` && n.play(`idle`));
      }
      let o = this.player.getBounds(),
        s = this.player.y - LOOK.ground + LOOK.hitY;
      for (let e of this.items) {
        if (e.dead) continue;
        let t = e.obj.y,
          r = (e.obj.y += e.vy * a),
          i = e.obj.fly;
        if (
          ((i.dir = Math.sign(e.vy)),
          (i.trail = e.vy < 0 ? 1 : PMath.Clamp((e.obj.y - 140 - 40) / 140, 0, 1)),
          e.kind === `note`
            ? e.obj.setScale(e.size * (1 + 0.07 * Math.sin(this.time.now / 110)))
            : e.kind === `trident`
              ? (e.obj.setScale(e.size), (i.glow = 0.8 + 0.2 * Math.sin(this.time.now / 60)))
              : (i.spin += e.spin * a),
          !this.over && e.vy > 0 && touchesHero(e.kind, e.obj.x - n.x, t, r, s, LOOK.hitH, o.top, o.bottom))
        ) {
          if (e.kind === `note`) {
            (this.combo++, (this.comboLeft = RULES.comboSeconds));
            let t = comboTier(this.combo);
            ((e.dmg = noteDamage(this.combo, this.cfg.dmg, this.pedals)),
              (e.vy = -700),
              (e.size = 0.6 + 0.1 * t),
              (i.alpha = 0.5),
              this.combo % RULES.comboNotes === 0 &&
                (shout(`good`),
                this.release(e),
                Object.assign(e, { kind: `trident`, obj: this.take(`trident`, e.obj.x, e.obj.y) })),
              this.player.play(`guitar`),
              this.tweens.add({ targets: this.comboText, scale: { from: 1.5, to: 1 }, duration: 150 }));
          } else
            e.kind === `egg`
              ? ((e.dead = !0), this.collectEgg())
              : e.kind === `pedal`
                ? ((e.dead = !0),
                  this.pedals++,
                  shout(`pedal`),
                  this.player.play(`raise`),
                  this.tweens.add({
                    targets: this.pedalIcon,
                    scale: { from: 0.6, to: 0.3 },
                    duration: 300,
                    ease: `Back.out`,
                  }))
                : this.time.now >= this.invUntil && ((e.dead = !0), this.hurt());
        }
        (e.vy < 0 &&
          e.obj.y < 170 &&
          ((e.dead = !0),
          this.bossAlive &&
            !this.over &&
            (this.splashBar(e.dmg),
            (this.bossHp -= e.dmg),
            this.bossHp <= 0
              ? this.killBoss()
              : (this.tweens.killTweensOf(this.boss),
                this.tweens.add({
                  targets: this.boss,
                  scale: { from: this.bossScale, to: this.bossScale * 1.2 },
                  y: { from: 140, to: 140 },
                  duration: 80,
                  yoyo: !0,
                })))),
          !e.dead &&
            e.vy > 0 &&
            e.obj.y >= LOOK.ground &&
            ((e.dead = !0),
            e.kind === `note` ? (this.combo = 0) : e.kind !== `pedal` && this.splat(e.obj.x, e.kind)));
      }
      ((this.items = this.items.filter((e) => !e.dead || this.release(e))),
        (this.comboLeft -= a) <= 0 && (this.combo = 0));
      let c = this.bossBar,
        l = this.bossAlive ? Math.max(0, this.bossHp / this.bossMax) : 0;
      ((c.live.fill += (l - c.live.fill) * (1 - Math.exp(-a / 0.12))),
        c.setVisible(c.live.fill > 0.01),
        this.refreshHud(),
        this.hp <= 0 && !this.over && this.gameOver());
    }
    splashBar(e) {
      let { live: t } = this.bossBar,
        n = 14 + 452 * t.fill;
      (this.tweens.killTweensOf(t),
        this.tweens.add({ targets: t, hit: { from: 1, to: 0 }, duration: 450, ease: `Quad.out` }));
      for (let t = 0, r = Math.min(12, 4 + 2 * Math.round(e)); t < r; t++) {
        let e = PMath.FloatBetween(2, 5),
          t = this.add.circle(n - Math.random() * 14, 15, e, hex(COLORS.red));
        (this.tweens.add({ targets: t, x: `+=${PMath.Between(-45, 45)}`, duration: 550 }),
          this.tweens.add({
            targets: t,
            y: PMath.Between(50, 95),
            scale: 0.3,
            alpha: { value: 0, ease: `Expo.in` },
            duration: 550,
            ease: `Back.in`,
            onComplete: () => t.destroy(),
          }));
      }
    }
    hurt() {
      (this.hp--,
        (this.combo = 0),
        this.hp > 0 && shout(`hurt`),
        (this.invUntil = this.time.now + RULES.safeMs),
        this.cameras.main.shake(150, 0.01),
        this.splatScreen(),
        this.tweens.add({
          targets: this.player,
          alpha: 0.3,
          duration: RULES.safeMs / 10,
          yoyo: !0,
          repeat: 4,
          onComplete: () => this.player.setAlpha(1),
        }));
    }
    splatScreen() {
      let e = PMath.Between,
        t = e(0, 1);
      for (let n = 0, r = e(3, 4); n < r; n++) {
        let i = e(95, 135) / 100,
          a = this.add
            .image(
              (n + t) % 2 ? e(-30, 5) : WIDTH + e(-5, 30),
              130 + (580 * n) / (r - 1) + e(-40, 40),
              `splat-screen`,
            )
            .setScale(i * 0.4)
            .setAngle(e(-12, 12))
            .setFlipX(e(0, 1) === 1)
            .setAlpha(0.35)
            .setDepth(5);
        (this.tweens.add({ targets: a, scaleX: i, scaleY: i * 0.8, duration: 120, ease: `Back.out` }),
          this.tweens.add({
            targets: a,
            scaleY: i * 1.15,
            y: `+=45`,
            delay: 120,
            duration: 1900,
            ease: `Sine.out`,
          }),
          this.tweens.add({
            targets: a,
            alpha: 0,
            delay: 700,
            duration: 1300,
            ease: `Sine.in`,
            onComplete: () => a.destroy(),
          }));
      }
    }
    splat(e, t) {
      let n = 0.55 + Math.random() * 0.15,
        r = this.add
          .image(e, LOOK.ground, `splat-` + t)
          .setScale(n * 0.3)
          .setFlipX(Math.random() < 0.5);
      (this.splats.add(r),
        this.tweens.add({ targets: r, scale: n, duration: 120, ease: `Back.out` }),
        this.tweens.add({ targets: r, alpha: 0, delay: 2500, duration: 1e3, onComplete: () => r.destroy() }));
    }
    collectEgg() {
      (this.eggs++, this.eggs >= this.goal[1] && ((this.goal = nextGoal(this.goal)), this.pending++));
    }
    chooseUp(e) {
      (this.refreshHud(), this.hold(!0));
      let t = this.offered ?? pickBonuses(this.hp, Math.random(), Utils.Array.Shuffle(Object.keys(NO_UPS)));
      this.offered = null;
      let {
        place: n,
        level: r,
        hp: i,
        ups: a,
        eggs: o,
        goal: s,
        pending: c,
        pedals: l,
        beaten: u,
        lived: d,
        ticket: f,
      } = this;
      ((save.run = {
        place: n,
        level: r,
        hp: i,
        ups: a,
        eggs: o,
        goal: s,
        pending: c,
        pedals: l,
        beaten: u,
        lived: d,
        ticket: f,
        offered: t,
      }),
        persist());
      let p = this.add.container(0, 0).setDepth(10),
        m = (e, t) => e.setTint(t).setTintMode(TintModes.FILL),
        h = (e) => p.add([m(e(1.5, 2), 7025152), m(e(0, 0), 0xffffff)]);
      (p.add(
        this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, hex(COLORS.night), 0.75).setInteractive(),
      ),
        p.add(this.add.image(WIDTH / 2 - (this.pending > 1 ? 40 : 0), 150, `egg`)),
        this.pending > 1 &&
          p.add(
            this.add
              .text(250, 150, `×${this.pending}`, { ...FONT, fontSize: 48, color: `#fff` })
              .setOrigin(0, 0.5),
          ));
      let g = this.add
        .text(WIDTH / 2, 234, text(`feast`), {
          ...FONT,
          fontSize: 32,
          color: COLORS.cream,
          padding: { y: 8 },
        })
        .setOrigin(0.5);
      (p.add(g.setScale(Math.min(1, 440 / g.width))),
        p.add(addPills(this, 754, 24, [text(`home`), COLORS.dim, () => curtain().go(this, `menu`)])),
        p.add(addPills(this, 692, 24, [text(`settings`), COLORS.dim, () => this.settings(!0)])));
      let _ = performance.now(),
        v = (t) => {
          if (!(curtain().busy || this.settings.box.visible || performance.now() - _ < 400)) {
            if (
              (this.input.keyboard.off(`keydown`, y),
              t === `heart` ? this.hp++ : this.ups[t]++,
              (this.cfg = levelConfig(this.level, this.ups)),
              this.pending--,
              p.destroy(),
              this.pending)
            )
              return this.chooseUp(e);
            ((save.run = null), persist(), this.hold(!1), e());
          }
        },
        y = (e) => {
          let n = `123`.indexOf(e.key);
          t[n] && v(t[n]);
        };
      (this.input.keyboard.on(`keydown`, y),
        (this.upIcons = []),
        t.forEach((e, n) => {
          let r = WIDTH / 2 + (n - (t.length - 1) / 2) * 146;
          (p.add(addLiquid(this, r, 450, 112, 200, `#ee990c`, n * 0.37)),
            p.add(
              this.add
                .zone(r, 450, 112, 200)
                .setInteractive({ useHandCursor: !0 })
                .on(`pointerdown`, () => v(e)),
            ),
            h((t, i) => {
              let a = [r + t, 420 + i],
                o =
                  e === `dmg`
                    ? this.add.image(...a, `pick`).setDisplaySize(46, 46)
                    : this.add
                        .text(...a, UP_ICONS[e], { ...FONT, fontSize: 40, padding: { y: 8 } })
                        .setOrigin(0.5);
              return (this.upIcons.push([n, o]), o);
            }),
            h((t, n) =>
              this.add
                .text(
                  r + t,
                  500 + n,
                  text(e).replace(
                    ` `,
                    `
`,
                  ),
                  { ...FONT, fontSize: 14, align: `center` },
                )
                .setOrigin(0.5),
            ));
        }));
    }
    refreshHud() {
      (this.hpText.setText(`❤️`.repeat(Math.max(0, this.hp))),
        this.hpLost
          .setText(`❤️`.repeat(Math.max(0, RULES.hearts - this.hp)))
          .setX(this.hpText.x + this.hpText.width),
        this.levelText.setText(this.level),
        (this.pedalIcon.setVisible(this.pedals > 0).x = this.hpLost.x + this.hpLost.width + 25),
        (this.pedalText.x = this.pedalIcon.x + 14),
        this.pedalText.setText(this.pedals ? `×${this.pedals}` : ``),
        this.eggText.setText(`${this.eggs}/${this.goal[1]}${this.pending ? ` +${this.pending}` : ``}`),
        (this.eggIcon.x = this.eggText.x - this.eggText.width - 16));
      let e = comboTier(this.combo);
      (this.comboText
        .setText(
          this.combo > 1 ? `🔥${this.combo}${e > 1 ? `  ⚔️×${+(e * this.cfg.dmg).toFixed(1)}` : ``}` : ``,
        )
        .setAlpha(Math.max(0.3, this.comboLeft / RULES.comboSeconds)),
        tint(this.comboText, e > 1 ? COLORS.gold : COLORS.cream));
    }
    gameOver() {
      ((this.over = !0), (this.points = totalPoints(this.beaten, this.eggs, this.pedals)));
      let e = this.points > save.top;
      (e && ((save.top = this.points), persist()),
        finishRun(
          this.ticket,
          {
            bosses: this.beaten,
            eggs: this.eggs,
            pedals: this.pedals,
            seconds: Math.floor(this.lived),
          },
          this.points,
        ),
        shout(`dead`),
        this.dropTomatoes());
      let { player: t, boss: n, glow: r } = this;
      this.tweens.killTweensOf([t, n, r]);
      t.stop().setFrame(0).setAlpha(1);
      let i = LOOK.ground - 230;
      this.tweens.chain({
        tweens: [
          { targets: n, x: t.x, y: i, scale: this.bossScale, angle: 0, duration: 500, ease: `Sine.inOut` },
          { targets: r, v: 1, duration: 150 },
          {
            targets: t,
            y: i + 45,
            scale: { value: 0.15, ease: `Expo.in` },
            angle: t.flipX ? -25 : 25,
            duration: 1100,
            ease: `Quad.in`,
            onStart: () => t.setFrame(10),
          },
          { targets: t, alpha: 0, duration: 80 },
          { targets: r, v: 0, duration: 150 },
          { targets: n, x: WIDTH / 2, y: 140, scale: 0, duration: 900, ease: `Cubic.in` },
        ],
        onComplete: () => this.showResults(e),
      });
    }
    showResults(e) {
      (shout(`retry`), this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, hex(COLORS.night), 0.8));
      let t = { ...FONT, fontSize: 44, color: COLORS.cream };
      (addBossCount(this, WIDTH / 2, 215, this.beaten, 72, COLORS.red),
        layoutRow(
          WIDTH / 2,
          14,
          tint(this.add.image(0, 305, `clock`).setDisplaySize(46, 46), COLORS.cream),
          tint(this.add.text(0, 305, clock(this.lived), t).setOrigin(0.5), COLORS.cream),
        ),
        layoutRow(
          WIDTH / 2,
          14,
          this.add.image(0, 375, `egg`).setScale(0.5),
          tint(this.add.text(0, 375, `${this.eggs}`, t).setOrigin(0.5), COLORS.cream),
        ),
        addPills(this, 455, 30, [
          `${this.points}${e ? ` ✨` : ``}`,
          COLORS.wine,
          () => this.scene.start(`board`),
          `cup`,
        ]),
        addPills(
          this,
          540,
          24,
          [text(`again`), COLORS.red, () => this.scene.restart({ again: !0 })],
          [text(`home`), COLORS.dim, () => curtain().go(this, `menu`)],
        ));
      let n = PHOTO_GOALS.map((e, t) => [e, t + 1])
        .filter(([e]) => e <= save.kills && e > save.kills - this.beaten)
        .slice(-4);
      (n.length &&
        layoutRow(
          WIDTH / 2,
          14,
          tint(
            this.add.text(0, 672, text(`newPhoto`), { ...FONT, fontSize: 18 }).setOrigin(0.5),
            COLORS.gold,
          ),
          ...n.map(([, e], t) => addPhoto(this, 0, 672, e, 64, 92, t % 2 ? 5 : -5)),
        ),
        addPills(
          this,
          762,
          18,
          [text(`listen`), COLORS.red, LISTEN_URL, `listen`],
          [text(`shop`), COLORS.dim, SHOP_URL, `shop`],
        ));
    }
  },
  loadBox = document.getElementById(`load`),
  CURTAIN_GLSL =
    NOISE_GLSL +
    `
uniform float uOpen, uSag, uGrain, uSeed;
void main() {
  vec2 p = vec2(outTexCoord.x * ${WIDTH}.0, (1.0 - outTexCoord.y) * ${HEIGHT}.0);
  float side = step(${WIDTH / 2}.0, p.x), d = min(p.x, ${WIDTH}.0 - p.x), yn = p.y / ${HEIGHT}.0; // d — від свого краю екрана
  float edge = 264.0 * (1.0 - uOpen) + uSag * yn * sqrt(yn), u = d / max(edge, 1.0), tight = clamp(1.0 - edge / 264.0, 0.0, 1.0);
  // складки: їх кількість стала, тож розсунута тканина збирається густіше
  float w = u * 6.5 + side * 0.37 + (noise(vec2(u * 5.0 + side * 40.0, yn * 1.6 + 5.0), 4096.0) - 0.5) * 0.7;
  float a = w * 6.2831853, h = 0.5 + 0.5 * sin(a) * (0.8 + 0.2 * sin(a * 0.5 + 1.0));
  vec3 n = normalize(vec3(-cos(a) * (0.9 + 0.8 * tight) * (side > 0.5 ? -1.0 : 1.0), 0.12, 1.0));
  float dif = max(dot(n, normalize(vec3(-0.5, 0.45, 0.75))), 0.0), rim = pow(1.0 - n.z, 2.0); // оксамит світліший на зламі складки
  float nap = 0.85 + 0.3 * noise(vec2(u * 90.0, p.y * 0.05), 4096.0) * noise(vec2(p.x * 0.6, p.y * 0.6), 4096.0) * 2.0;
  float hem = 742.0 + 7.0 * h, fringe = smoothstep(hem, hem + 2.0, p.y), band = smoothstep(hem - 16.0, hem - 14.0, p.y) * (1.0 - fringe);
  float thread = 0.45 + 0.55 * abs(sin(u * 260.0 + 2.0 * noise(vec2(u * 60.0, p.y * 0.08), 4096.0)));
  vec3 gold = vec3(0.86, 0.56, 0.18), cloth = mix(vec3(0.50, 0.022, 0.028) * nap, gold * (0.8 + 0.2 * sin(p.y * 1.6)), band);
  cloth = mix(cloth, gold * thread, fringe);
  vec3 col = cloth * (0.10 + 1.05 * dif) * (0.25 + 0.75 * h) + vec3(0.75, 0.10, 0.07) * rim * 0.5 * h * (1.0 - fringe);
  col *= 0.55 + 0.6 * exp(-dot((outTexCoord - vec2(0.5, 0.6)) * vec2(1.1, 1.5), (outTexCoord - vec2(0.5, 0.6)) * vec2(1.1, 1.5)) * 2.5); // світло рампи посередині
  col *= mix(0.35, 1.0, smoothstep(0.0, 10.0, min(edge, ${WIDTH / 2}.0) - d)); // підгин краю
  vec2 g = fract(floor(gl_FragCoord.xy) * vec2(0.1031, 0.1137) + uSeed); g += dot(g, g.yx + 33.33);
  col += (fract((g.x + g.y) * g.x * 7.13) - 0.5) * uGrain * 0.7; // те саме зерно, що й на сценах
  float cov = 1.0 - smoothstep(-1.0, 0.5, d - edge), shade = 0.55 * exp(-max(d - edge, 0.0) / 14.0) * step(1.0, edge); // тінь від краю на сцену
  gl_FragColor = vec4(max(col, 0.0) * cov, mix(shade, 1.0, cov));
}`,
  CurtainScene = class extends Scene {
    constructor() {
      super({ key: `curtain`, active: !0 });
    }
    create() {
      ((this.pos = { open: 1 }),
        (this.last = 1),
        (this.sag = 0),
        (this.view = this.add.shader(
          {
            name: `curtain`,
            fragmentSource: CURTAIN_GLSL,
            setupUniforms: (e) => {
              (e(`uOpen`, this.pos.open),
                e(`uSag`, this.sag),
                e(`uGrain`, LOOK.grain),
                e(`uSeed`, Math.random()));
            },
          },
          WIDTH / 2,
          HEIGHT / 2,
          WIDTH,
          HEIGHT,
        )),
        this.time.delayedCall(100, () => this.view.setVisible(!1)));
    }
    get busy() {
      return this.view.visible;
    }
    update(e, t) {
      let n = ((this.pos.open - this.last) / t) * 1e3;
      ((this.last = this.pos.open), (this.sag += (n * 60 - this.sag) * Math.min(1, t / 120)));
    }
    go(e, t) {
      this.busy ||
        (this.view.setVisible(!0).setInteractive(),
        this.tweens.add({
          targets: this.pos,
          open: 0,
          duration: 750,
          ease: `Sine.inOut`,
          completeDelay: 250,
          onComplete: () => {
            (this.openAfter(t), e.scene.start(t, {}));
          },
        }));
    }
    openAfter(e) {
      this.scene
        .get(e)
        .events.once(`create`, () =>
          this.tweens.add({
            targets: this.pos,
            open: 1,
            delay: 200,
            duration: 1e3,
            ease: `Sine.inOut`,
            completeDelay: 200,
            onComplete: () => this.view.setVisible(!1).disableInteractive(),
          }),
        );
    }
  },
  curtain = () => game.scene.getScene(`curtain`),
  game = new Game({
    type: AUTO,
    width: WIDTH,
    height: HEIGHT,
    backgroundColor: COLORS.night,
    audio: { context: new AudioContext({ latencyHint: `playback` }) },
    scale: { mode: Scale.FIT, autoCenter: Scale.CENTER_BOTH },
    scene: [MenuScene, GalleryScene, BoardScene, RunScene, CurtainScene],
  }),
  VOICE_LINES = {
    hello: [`hello`],
    again: [`again`],
    good: [`nice`, `super`, `class`],
    pedal: [`smash`],
    win: [`victory`, `awesome`, `zaibis`],
    hurt: [`damn`, `ohDamn`, `ohDamn2`, `yoben`],
    dead: [`halepa`, `sraka`],
    retry: [`retry`],
  },
  CLEAN_LINES = { pedal: [`kick2`], win: [`victory`], hurt: [`oh`, `oh2`], dead: [`halepa`, `srakaClean`] },
  shout = () => {},
  applyVolume = () => {},
  VOICE_GAIN = 0.6,
  MUSIC = { loop: 9600 / 124, fade: 120 / 124, vol: 0.5 };
game.events.once(`ready`, () => {
  let { sound: e } = game,
    t = e.context,
    n = t.createGain(),
    r = new Audio(ASSETS + `music.m4a`);
  ((n.gain.value = 0), t.createMediaElementSource(r).connect(n).connect(e.destination), (e.pauseOnBlur = !1));
  let i,
    a = !1,
    o = !1;
  applyVolume = () => n.gain.setTargetAtTime(o && save.sound ? MUSIC.vol * save.vol : 0, t.currentTime, 0.05);
  let s = () => {
    document.hidden || (t.resume(), !a && r.paused && r.play().catch(() => {}));
  };
  r.onended = () => {
    if (!i) return s();
    a = !0;
    let e = Object.assign(t.createBufferSource(), { buffer: i, loop: !0 });
    ((e.loopStart = MUSIC.fade + 0.1), (e.loopEnd = e.loopStart + MUSIC.loop), e.connect(n), e.start());
  };
  for (let e of [`pointerdown`, `pointerup`, `keydown`]) window.addEventListener(e, s);
  (document.addEventListener(`visibilitychange`, () => {
    document.hidden ? (r.pause(), t.suspend()) : s();
  }),
    s());
  let loadLoop = () =>
    fetch(ASSETS + `music-loop.m4a`)
      .then((e) => e.arrayBuffer())
      .then((e) => t.decodeAudioData(e))
      .then((e) => {
        i = e;
      })
      .catch((e) => console.warn(`music-loop`, e));
  let c = {},
    l = t.createGain();
  l.connect(e.destination);
  let u = null;
  let d = fetch(ASSETS + `voice.m4a`)
      .then((e) => e.arrayBuffer())
      .then((e) => t.decodeAudioData(e))
      .then((e) => {
        shout = (n) => {
          if (!save.talk || !save.voice || t.state !== `running` || u) return;
          let r = (!save.swear && CLEAN_LINES[n]) || VOICE_LINES[n],
            i = (c[n] = Utils.Array.GetRandom(r.filter((e, t, r) => r.length < 2 || e !== c[n]))),
            a = Object.assign(t.createBufferSource(), { buffer: e });
          return (
            (u = a),
            (l.gain.value = save.voice * VOICE_GAIN),
            a.connect(l),
            a.start(0, ...VOICE[i]),
            (a.onended = () => {
              u = null;
            }),
            a
          );
        };
      }),
    f = new Promise((e) => {
      let n = () => {
        t.state === `running` && e();
      };
      (t.addEventListener(`statechange`, n), n());
    }),
    p = new Promise((e) => {
      for (let t of [`pointerup`, `keydown`])
        window.addEventListener(t, () => setTimeout(e, 500), { once: !0 });
    }),
    m = new Promise((e) => game.scene.getScene(`menu`).events.once(`create`, e));
  Promise.all([m, d.catch((e) => console.warn(`voice`, e))])
    .then(() => (loadBox.classList.add(`tap`), Promise.race([f, p])))
    .then(() => {
      (loadBox.classList.add(`off`),
        setTimeout(() => {
          loadBox.hidden = !0;
        }, 500));
      let e = () => {
          ((r.currentTime = 0), (o = !0), applyVolume(), loadLoop());
        },
        t = shout(`hello`);
      t ? t.addEventListener(`ended`, e) : e();
    });
});
