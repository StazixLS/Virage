// Pinceaux à colorier. Le trait est dessiné sur une feuille à part (ink, et core pour l'aquarelle), puis fini d'un coup : c'est ce qui permet au feutre
// de garder la même force quand il repasse sur lui-même dans un seul trait.
export const NIBS = { // nom, force au plus, écart entre deux empreintes (part du rayon)
  brush: ['Doux', 1, .16], felt: ['Feutre', .9, .08], mark: ['Surligneur', .5, .05], pen: ['Plume', 1, .04], pencil: ['Crayon', .95, .08], chalk: ['Craie', 1, .1], spray: ['Aérosol', 1, .22], water: ['Aquarelle', .7, .08] };
const dabs = new Map();
export function dab(color, hard) { // tampon rond ; hard : 0 bord fondu, 1 bord net
  const key = color + hard; if (dabs.has(key)) return dabs.get(key); if (dabs.size > 60) dabs.clear();
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, color + 'ff'); g.addColorStop(hard * .94, color + 'ff'); g.addColorStop(hard * .94 + (1 - hard * .94) * .5, color + '70'); g.addColorStop(1, color + '00');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); dabs.set(key, c); return c;
}
// Hasard rejouable : le même trait redonne toujours le même dessin, après « Annuler » ou sur un autre appareil.
export const chance = n => { n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); n = Math.imul(n ^ (n >>> 12), 0x297a2d39); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
const papers = {};
function paper(kind) { // grain du papier, en carré qui se répète
  if (papers[kind]) return papers[kind]; const N = 256, c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d'), im = x.createImageData(N, N), at = (i, j, s) => chance(((j + N) % N) * N + (i + N) % N + s);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const fine = at(i, j, 7), wide = (at(i >> 1, j >> 1, 9e5) + at((i + 1) >> 1, j >> 1, 9e5) + at(i >> 2, j >> 2, 5e6)) / 3;
    im.data[(j * N + i) * 4 + 3] = 255 * Math.min(1, Math.max(0, kind === 'pencil' ? (fine * .55 + wide * .45 - .3) * 3.2 : (wide * .8 + fine * .2 - .36) * 5));
  }
  x.putImageData(im, 0, 0); return papers[kind] = c;
}
// Une empreinte en (px, py). seed change à chaque empreinte.
export function print(x, core, t, color, px, py, r, seed) {
  if (t === 'mark') { x.fillStyle = color; return x.fillRect(px - r * .28, py - r, r * .56, r * 2); }
  if (t === 'pen') { x.fillStyle = color; x.beginPath(); x.ellipse(px, py, r, Math.max(.5, r * .16), -Math.PI / 4, 0, 7); return x.fill(); }
  if (t === 'spray') { x.fillStyle = color; for (let i = 0; i < 9; i++) { const a = chance(seed * 31 + i) * 7, d = r * chance(seed * 57 + i + 1e6) ** .8, s = Math.max(.5, r * .022 * (1 + chance(seed * 13 + i + 2e6))); x.beginPath(); x.arc(px + Math.cos(a) * d, py + Math.sin(a) * d, s, 0, 7); x.fill(); } return; }
  const k = t === 'pencil' ? Math.max(.7, r * .4) : r; x.drawImage(dab(color, { felt: .95, water: .88 }[t] ?? .8), px - k, py - k, 2 * k, 2 * k);
  if (t === 'water') core.drawImage(dab('#ffffff', .4), px - r * .92, py - r * .92, r * 1.84, r * 1.84);
}
// Dernière main sur la feuille sèche : grain du papier, ou bords plus chargés de l'aquarelle.
export function finish(x, core, t, w, h) {
  if (t === 'pencil' || t === 'chalk') { x.globalCompositeOperation = 'destination-in'; x.fillStyle = x.createPattern(paper(t), 'repeat'); x.fillRect(0, 0, w, h); }
  if (t === 'water') { x.globalCompositeOperation = 'destination-out'; x.globalAlpha = .45; x.drawImage(core, 0, 0); x.globalAlpha = 1; }
  x.globalCompositeOperation = 'source-over';
}
// Aperçu pour le bouton : un petit trait en vague.
export function sample(t, color, w = 116, h = 40) {
  const sheet = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d'); }, x = sheet(), core = sheet(), r = h * .24;
  for (let i = 0; i <= 90; i++) { const u = i / 90, px = r + u * (w - 2 * r), py = h / 2 + Math.sin(u * 6.3) * h * .2; if (t === 'brush') { x.globalAlpha = .3; x.drawImage(dab(color, .2), px - r, py - r, 2 * r, 2 * r); } else if (t !== 'spray' || i % 2) print(x, core, t, color, px, py, r, i); }
  x.globalAlpha = 1; finish(x, core.canvas, t, w, h); x.globalCompositeOperation = 'destination-in'; x.fillStyle = `rgba(0,0,0,${NIBS[t][1]})`; x.fillRect(0, 0, w, h); return x.canvas;
}
