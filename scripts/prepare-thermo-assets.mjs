/**
 * Фото, відео, лого й картинка для соцмереж дропу термохром.
 *
 * Читає матеріали замовника з `new/` (у git не йде) і пише готові файли в
 * `public/`. Потрібен ffmpeg у PATH.
 *
 * Run:  npm run assets:thermo
 * `public/` кешується на рік, тому якщо змінився матеріал чи налаштування —
 * давай файлам нові імена.
 */
import sharp from "sharp";
import path from "node:path";
import { existsSync, readFileSync, statSync } from "node:fs";
import { execFile, spawnSync } from "node:child_process";
import { promisify } from "node:util";

const root = process.cwd();
const src = (name) => path.join(root, "new", name);
const pub = (name) => path.join(root, "public", name);
const run = promisify(execFile);

// Порядок у списку — це номер файлу, а отже й порядок у каруселі.
const ITEMS = [
  {
    slug: "tee",
    photos: ["01_sira", "02_dolonia", "04_prynt", "05_slid_doloni", "06_komir", "03_bila"],
    video: "Dymna_reel_v7_1.mp4",
    maxrate: 1100,
  },
  {
    slug: "long",
    photos: [
      "01_pered_siryi",
      "03_pered_dym",
      "04_spyna_sira",
      "06_spyna_dym",
      "07_rukav",
      "02_pered_bilyi",
      "05_spyna_bila",
    ],
    video: "Dymna_reel_v7.mp4",
    // Ролик довший за футболчин, тому бітрейт нижчий — щоб вкластися в межу.
    maxrate: 900,
  },
];

const PHOTO_LIMIT = 350_000;
const VIDEO_LIMIT = 2_500_000;
const LOGO_LAYER = "Layer 1";

function fail(message) {
  console.error(`Помилка: ${message}`);
  process.exit(1);
}

function report(name, limit) {
  const { size } = statSync(pub(name));
  console.log(`public/${name.padEnd(24)} ${(size / 1000).toFixed(0).padStart(5)} KB`);
  if (limit && size > limit) fail(`public/${name} більший за ${limit / 1000} KB`);
}

/* ---------- Лого ---------- */

// Зведена картинка header.tif повністю біла, тому лого беремо із шару
// Photoshop. Шари лежать у тегу 37724 (ImageSourceData) каталогу TIFF.
function photoshopData(tif) {
  if (tif.toString("latin1", 0, 2) !== "II") fail("header.tif: очікується TIFF із порядком байтів little-endian");
  const ifd = tif.readUInt32LE(4);
  for (let i = 0; i < tif.readUInt16LE(ifd); i++) {
    const entry = ifd + 2 + i * 12;
    if (tif.readUInt16LE(entry) !== 37724) continue;
    const length = tif.readUInt32LE(entry + 4);
    const offset = tif.readUInt32LE(entry + 8);
    return tif.subarray(offset, offset + length);
  }
  return null;
}

// Після заголовка з нульовим байтом ідуть блоки «підпис, ключ, довжина,
// дані». У little-endian файлі ключ «Layr» записаний задом наперед.
function layerBlock(data) {
  let p = data.indexOf(0) + 1;
  while (p > 0 && p + 12 <= data.length) {
    const key = data.toString("latin1", p + 4, p + 8);
    const length = data.readUInt32LE(p + 8);
    if (key === "ryaL") return data.subarray(p + 12, p + 12 + length);
    p += 12 + Math.ceil(length / 4) * 4;
  }
  return null;
}

function unpackBits(packed, out, offset, width) {
  let i = 0;
  let o = offset;
  while (i < packed.length && o < offset + width) {
    const n = packed[i++];
    if (n < 128) {
      o += packed.copy(out, o, i, i + n + 1);
      i += n + 1;
    } else if (n > 128) {
      out.fill(packed[i++], o, o + 257 - n);
      o += 257 - n;
    }
  }
}

function decodeChannel(channel, width, height) {
  const compression = channel.readUInt16LE(0);
  if (compression === 0) return channel.subarray(2, 2 + width * height);
  if (compression !== 1) fail(`header.tif: невідоме стиснення шару (${compression})`);
  const out = Buffer.alloc(width * height);
  // Спершу довжини всіх стиснутих рядків, потім самі рядки.
  let p = 2 + height * 2;
  for (let y = 0; y < height; y++) {
    const length = channel.readUInt16LE(2 + y * 2);
    unpackBits(channel.subarray(p, p + length), out, y * width, width);
    p += length;
  }
  return out;
}

/** Канал прозорості шару: саме він і є формою лого. */
function layerAlpha(tif, wanted) {
  const data = photoshopData(tif);
  const block = data && layerBlock(data);
  if (!block) fail(`header.tif: шар «${wanted}» не знайдено (у файлі немає шарів)`);

  let p = 0;
  const u8 = () => block[p++];
  const u16 = () => ((p += 2), block.readUInt16LE(p - 2));
  const i16 = () => ((p += 2), block.readInt16LE(p - 2));
  const i32 = () => ((p += 4), block.readInt32LE(p - 4));
  const u32 = () => ((p += 4), block.readUInt32LE(p - 4));

  const layers = [];
  const count = Math.abs(i16());
  for (let i = 0; i < count; i++) {
    const [top, left, bottom, right] = [i32(), i32(), i32(), i32()];
    const channels = Array.from({ length: u16() }, () => ({ id: i16(), length: u32() }));
    p += 12; // режим накладання, прозорість шару, прапорці
    const extraLength = u32();
    const end = p + extraLength;
    // Дві секції з власною довжиною: маска й діапазони накладання.
    // (p += u32() не годиться: JS бере старе p ще до читання довжини.)
    for (let skip = 0; skip < 2; skip++) {
      const bytes = u32();
      p += bytes;
    }
    const nameLength = u8();
    const name = block.toString("latin1", p, p + nameLength);
    p = end;
    layers.push({ name, width: right - left, height: bottom - top, channels });
  }

  // Пікселі всіх шарів лежать підряд після всіх описів.
  for (const { name, width, height, channels } of layers) {
    for (const { id, length } of channels) {
      if (name === wanted && id === -1) {
        const alpha = width * height > 0 && decodeChannel(block.subarray(p, p + length), width, height);
        if (!alpha || !alpha.some(Boolean)) fail(`header.tif: картинка шару «${wanted}» порожня`);
        return { alpha, width, height };
      }
      p += length;
    }
  }
  const found = layers.some((layer) => layer.name === wanted);
  fail(
    found
      ? `header.tif: картинка шару «${wanted}» порожня (немає каналу прозорості)`
      : `header.tif: шар «${wanted}» не знайдено`,
  );
}

/* ---------- Відео ---------- */

async function encodeVideo({ slug, video, maxrate }) {
  await run("ffmpeg", [
    "-v", "error", "-y",
    "-i", src(video),
    "-map", "0:v:0", "-an",
    "-map_metadata", "-1", "-map_chapters", "-1",
    "-c:v", "libx264", "-preset", "medium", "-crf", "28", "-pix_fmt", "yuv420p",
    "-maxrate", `${maxrate}k`, "-bufsize", `${maxrate * 2}k`,
    // Один потік: із чотирма два прогони підряд дали різні байти.
    "-threads", "1",
    "-fflags", "+bitexact", "-flags:v", "+bitexact",
    "-movflags", "+faststart",
    pub(`thermo-${slug}.mp4`),
  ]);
}

// Постер — перший кадр уже стиснутого ролика: коли відео стартує, картинка
// не стрибає. Матрицю bt709 задаємо явно, інакше кольори можуть поплисти.
async function writePoster({ slug }) {
  const { stdout } = await run(
    "ffmpeg",
    [
      "-v", "error",
      "-i", pub(`thermo-${slug}.mp4`),
      "-frames:v", "1",
      "-vf", "scale=in_color_matrix=bt709:in_range=tv,format=rgb24",
      "-f", "image2pipe", "-c:v", "png", "pipe:1",
    ],
    { encoding: "buffer", maxBuffer: 32 * 1024 * 1024 },
  );
  await sharp(stdout).webp({ quality: 80 }).toFile(pub(`thermo-${slug}-poster.webp`));
}

/* ---------- Картинка для соцмереж ---------- */

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
const OG_PHOTO = 590; // сторона кожного з двох квадратних фото
const FEATHER = 18; // менше за відступ речі від краю фото, тож її не зачіпає

// Колір неба вздовж лівого чи правого краю фото, по рядку на піксель.
function edgeColumn(pixels, size, fromX) {
  const rows = Array.from({ length: size }, (_, y) => {
    const sum = [0, 0, 0];
    for (let x = fromX; x < fromX + 4; x++) {
      for (let c = 0; c < 3; c++) sum[c] += pixels[(y * size + x) * 3 + c];
    }
    return sum.map((v) => v / 4);
  });
  // Згладжування по вертикалі, щоб хмари не тяглися смугами.
  return rows.map((_, y) => {
    const near = rows.slice(Math.max(0, y - 6), y + 7);
    return [0, 1, 2].map((c) => near.reduce((s, row) => s + row[c], 0) / near.length);
  });
}

/**
 * Речі не вирізаються з фону: квадратні фото кладуться на полотно, а небо між
 * і довкола них продовжується з кольору їхніх країв і м'яко з ними зливається.
 */
async function writeOg(name) {
  const size = OG_PHOTO;
  const top = (OG_HEIGHT - size) / 2;
  // Ліворуч футболка, праворуч лонгслів. Фото перекриваються лише небом:
  // інакше край другого квадрата з’їдає рукав футболки.
  const layers = await Promise.all(
    [
      { photo: "01_sira", left: 33 },
      { photo: "01_pered_siryi", left: 605 },
    ].map(async ({ photo, left }) => {
      const pixels = await sharp(src(`${photo}.jpg`)).resize(size, size).removeAlpha().raw().toBuffer();
      return { left, pixels };
    }),
  );
  const stops = layers.flatMap(({ left, pixels }) => [
    { x: left, column: edgeColumn(pixels, size, 0) },
    { x: left + size - 1, column: edgeColumn(pixels, size, size - 4) },
  ]);
  stops.sort((a, b) => a.x - b.x);

  const clamp = (v, max) => Math.min(Math.max(v, 0), max);
  const canvas = Buffer.alloc(OG_WIDTH * OG_HEIGHT * 3);
  for (let y = 0; y < OG_HEIGHT; y++) {
    const row = clamp(y - top, size - 1);
    for (let x = 0; x < OG_WIDTH; x++) {
      const next = stops.findIndex((s) => s.x >= x);
      const b = stops[next === -1 ? stops.length - 1 : next];
      const a = stops[next > 0 ? next - 1 : next === -1 ? stops.length - 1 : 0];
      const t = b.x === a.x ? 0 : clamp((x - a.x) / (b.x - a.x), 1);
      const color = [0, 1, 2].map((c) => a.column[row][c] * (1 - t) + b.column[row][c] * t);

      for (const { left, pixels } of layers) {
        const px = x - left;
        const py = y - top;
        if (px < 0 || px >= size || py < 0 || py >= size) continue;
        const alpha = Math.min(1, Math.min(px, size - 1 - px, py, size - 1 - py) / FEATHER);
        const i = (py * size + px) * 3;
        for (let c = 0; c < 3; c++) color[c] += (pixels[i + c] - color[c]) * alpha;
      }
      canvas.set(color.map(Math.round), (y * OG_WIDTH + x) * 3);
    }
  }
  await sharp(canvas, { raw: { width: OG_WIDTH, height: OG_HEIGHT, channels: 3 } })
    .jpeg({ quality: 85, mozjpeg: true })
    .toFile(pub(name));
}

/* ---------- Запуск ---------- */

// Усі перевірки — до першого запису, щоб не лишити public/ наполовину готовим.
if (spawnSync("ffmpeg", ["-version"]).error) {
  fail("ffmpeg не знайдено. Встанови його й додай у PATH.");
}
const sources = [
  "header.tif",
  ...ITEMS.flatMap((item) => [item.video, ...item.photos.map((photo) => `${photo}.jpg`)]),
];
const missing = sources.filter((name) => !existsSync(src(name)));
if (missing.length) fail(`немає вихідних файлів у new/: ${missing.join(", ")}`);
const logo = layerAlpha(readFileSync(src("header.tif")), LOGO_LAYER);

for (const { slug, photos } of ITEMS) {
  for (const [i, photo] of photos.entries()) {
    const name = `thermo-${slug}-${i + 1}.webp`;
    await sharp(src(`${photo}.jpg`)).resize(1400).webp({ quality: 78 }).toFile(pub(name));
    report(name, PHOTO_LIMIT);
  }
}

// Чекаємо обидва ролики, навіть якщо один упав: інакше другий лишиться без нагляду.
const encoded = await Promise.allSettled(ITEMS.map(encodeVideo));
const broken = encoded.find((result) => result.status === "rejected");
if (broken) fail(`ffmpeg: ${broken.reason.stderr || broken.reason.message}`);

for (const item of ITEMS) {
  await writePoster(item);
  report(`thermo-${item.slug}.mp4`, VIDEO_LIMIT);
  report(`thermo-${item.slug}-poster.webp`);
}

// Лого біле: колір задаємо самі, із шару беремо тільки прозорість.
const { width, height, alpha } = logo;
await sharp({ create: { width, height, channels: 3, background: "#ffffff" } })
  .joinChannel(alpha, { raw: { width, height, channels: 1 } })
  .png({ compressionLevel: 9 })
  .toFile(pub("logo-dymna.png"));
report("logo-dymna.png");

await writeOg("og-thermo.jpg");
report("og-thermo.jpg");
