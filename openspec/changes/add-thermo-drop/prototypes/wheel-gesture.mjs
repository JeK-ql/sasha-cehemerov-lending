// Питання: чи довгий жест тачпада з інерцією переводить рівно на один блок, а два жести на два?
// Запуск: node wheel-gesture.mjs (потрібні Chrome і глобальний playwright). Події колеса синтетичні.
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const g = execSync('npm root -g').toString().trim(); const req = createRequire(path.join(g, 'x.js'));
let pw; for (const c of ['playwright', '@playwright/mcp/node_modules/playwright', '@playwright/mcp/node_modules/playwright-core']) { try { pw = req(path.join(g, c)); break; } catch {} }
const url = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), 'scroll-snap.html')).href;
const b = await pw.chromium.launch({ channel: 'chrome' });
const install = (mode) => {
  const pts = () => [...[futbolka, longsliv].map((s) => s.offsetTop - 72), document.documentElement.scrollHeight - innerHeight];
  let lock = 0, lastT = -1e9, lastD = 0, stepT = -1e9, target = null;
  const go = (dir) => { const y = target !== null && performance.now() - stepT < 700 ? target : scrollY; const p = pts(); const to = dir > 0 ? p.find((v) => v > y + 4) : p.filter((v) => v < y - 4).pop(); if (to !== undefined) { target = to; scrollTo({ top: to, behavior: 'smooth' }); } };
  addEventListener('wheel', (e) => {
    e.preventDefault(); const now = performance.now();
    if (mode === 'fixed-lock') { if (now < lock) return; lock = now + 700; stepT = now; go(Math.sign(e.deltaY)); return; }
    // gesture: новий жест = пауза 150 мс, зміна напрямку або помітне зростання сили після згасання
    const d = e.deltaY, gap = now - lastT > 150, turn = Math.sign(d) !== Math.sign(lastD), surge = now - stepT > 400 && Math.abs(d) > Math.abs(lastD) * 1.5 + 8;
    lastT = now; lastD = d; if (gap || turn || surge) { stepT = now; go(Math.sign(d)); }
  }, { passive: false });
};
const run = async (mode, name, gestures) => {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); await p.goto(url); await p.evaluate(install, mode);
  await p.evaluate(async (gs) => { for (const { ms, dir, pause } of gs) { const t0 = performance.now(); let t; while ((t = performance.now() - t0) < ms) { const k = t < 80 ? t / 80 : Math.exp(-(t - 80) / (ms / 3.5)); document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: dir * Math.max(1, 90 * k), bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 14)); } await new Promise((r) => setTimeout(r, pause)); } }, gestures);
  await p.waitForTimeout(1200);
  const at = await p.evaluate(() => { const t = (e) => Math.round(e.getBoundingClientRect().top - 72); return Math.abs(t(futbolka)) < 3 ? 'TEE' : Math.abs(t(longsliv)) < 3 ? 'LONG' : Math.abs(document.querySelector('footer').getBoundingClientRect().bottom - innerHeight) < 3 ? 'FOOTER' : 'BETWEEN'; });
  await p.close(); return `[${mode}] ${name}: ${at}`;
};
const one = (ms) => [{ ms, dir: 1, pause: 0 }]; const jobs = [];
for (const m of ['fixed-lock', 'gesture']) { for (const ms of [300, 900, 1500, 2500]) jobs.push([m, `1 жест ${ms} мс (треба LONG)`, one(ms)]);
  jobs.push([m, '2 жести з паузою 300 мс (треба FOOTER)', [{ ms: 600, dir: 1, pause: 300 }, { ms: 600, dir: 1, pause: 0 }]]);
  jobs.push([m, '2 жести без паузи (треба FOOTER)', [{ ms: 900, dir: 1, pause: 0 }, { ms: 900, dir: 1, pause: 0 }]]);
  jobs.push([m, 'вниз і одразу вгору (треба TEE)', [{ ms: 900, dir: 1, pause: 0 }, { ms: 900, dir: -1, pause: 0 }]]); }
for (let i = 0; i < jobs.length; i += 4) console.log((await Promise.all(jobs.slice(i, i + 4).map((j) => run(...j)))).join('\n'));
await b.close();
