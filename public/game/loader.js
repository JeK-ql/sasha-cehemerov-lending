// Екран завантаження видно ще до коду гри: яйце крутиться навколо своєї осі,
// логотип заповнює game.js (--p). Ховає його теж game.js.
const box = document.getElementById('load');
const canvas = box.querySelector('canvas');
const g = canvas.getContext('2d');
const picture = (src) => Object.assign(new Image(), { src });
const egg = picture('/game/assets/run/egg-blank.webp');
const logo = picture('/game/assets/menu/artist.webp');
const { width: W, height: H } = canvas;
const R = W / 2;
const ARC = 1.9; // дуга напису, рад; написів два, з протилежних боків
const TALL = 38;

requestAnimationFrame(function draw(ms) {
  if (box.hidden) return;
  requestAnimationFrame(draw);
  if (!egg.naturalWidth || !logo.naturalWidth) return;
  g.globalCompositeOperation = 'copy';
  g.drawImage(egg, 0, 0, W, H);
  g.globalCompositeOperation = 'multiply'; // тіні фото лягають і на напис
  const at = (a) =>
    (((((Math.asin(a / R - 1) - ms / 700 + Math.PI / 2) % Math.PI) + Math.PI) % Math.PI) - Math.PI / 2) / ARC + 0.5;
  for (let x = 4; x < W - 4; x++) {
    const u = at(x);
    const du = at(x + 1) - u;
    if (u >= 0 && du > 0 && u + du <= 1)
      g.drawImage(logo, u * logo.naturalWidth, 0, du * logo.naturalWidth, logo.naturalHeight, x, H * 0.5 - TALL / 2, 1, TALL);
  }
});
