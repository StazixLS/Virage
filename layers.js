// Textes, images et formes posés sur la photo, non touchés par les réglages.
// x, y : centre, en part du cadre (0 : milieu). s : largeur ou taille du texte, s2 : hauteur d'une forme, en part du grand côté. a : angle, o : opacité.
// Image : ar : proportions de sa case (elle est coupée pour la remplir), px, py : partie montrée, bd : bordure, rd : coins ronds, mx : miroir.
import { oriented } from './math.js';
import * as disk from './disk.js';

export const FONTS = { Moderne: 'Archivo, system-ui, sans-serif', Classique: 'Georgia, "Times New Roman", serif', Affiche: 'Impact, "Arial Narrow", sans-serif-condensed, sans-serif', Machine: '"Courier New", monospace', Manuscrit: '"Segoe Script", "Snell Roundhand", "Dancing Script", cursive' };
const images = new Map(); // id -> ImageBitmap

export function measure(x, l, big) {
  if (l.t === 'img') return [l.s * big, l.s * big / (l.ar ?? l.w / l.h)];
  if (l.t !== 'text') return [l.s * big, l.s2 * big];
  const px = l.s * big, lines = l.text.split('\n'); x.font = `${l.it ? 'italic ' : ''}${l.b ? 800 : 400} ${px}px ${FONTS[l.f] ?? FONTS.Moderne}`;
  return [Math.max(px * .3, ...lines.map(t => x.measureText(t).width)), lines.length * px * 1.15];
}
// Dessine la liste ; (0, 0) du cadre tombe en (tx, ty), k : pixels de sortie par pixel de photo.
export function drawLayers(x, list, ow, oh, k, tx, ty) {
  const big = Math.max(ow, oh) * k;
  for (const l of list) {
    if (l.off) continue;
    x.save(); x.translate(l.x * ow * k + tx, l.y * oh * k + ty); x.rotate(l.a * Math.PI / 180); x.globalAlpha = l.o / 100;
    const [w, h] = measure(x, l, big);
    if (l.sh) { x.shadowColor = '#000a'; x.shadowBlur = (l.t === 'text' ? l.s * .18 : .012) * big; x.shadowOffsetY = x.shadowBlur * .25; }
    x.fillStyle = l.c;
    if (l.t === 'img') {
      const b = images.get(l.id), m = l.bd ? Math.min(w, h) * .045 : 0, rd = (l.rd ?? 0) / 100 * Math.min(w, h) / 2, box = d => { x.beginPath(); x.roundRect(-w / 2 - d, -h / 2 - d, w + 2 * d, h + 2 * d, rd && rd + d); };
      if (b) {
        if (l.bd || (l.sh && rd)) { box(m); x.fillStyle = l.bd ?? '#000'; x.fill(); x.shadowColor = 'transparent'; } if (rd) { box(0); x.clip(); } if (l.mx) x.scale(-1, 1);
        const ar = w / h, sw = Math.min(b.width, b.height * ar), sh = sw / ar; x.imageSmoothingQuality = 'high'; x.drawImage(b, (b.width - sw) * (l.px ?? 50) / 100, (b.height - sh) * (l.py ?? 50) / 100, sw, sh, -w / 2, -h / 2, w, h);
      }
    }
    else if (l.t === 'rect') x.fillRect(-w / 2, -h / 2, w, h);
    else if (l.t === 'disc') { x.beginPath(); x.ellipse(0, 0, w / 2, h / 2, 0, 0, 7); x.fill(); }
    else {
      const px = l.s * big, lines = l.text.split('\n'); x.textAlign = l.al ?? 'center'; x.textBaseline = 'middle'; const at = { left: -w / 2, right: w / 2 }[l.al] ?? 0;
      lines.forEach((t, i) => { const y = (i - (lines.length - 1) / 2) * px * 1.15; if (l.out) { x.lineJoin = 'round'; x.lineWidth = px * .12; x.strokeStyle = l.out; x.strokeText(t, at, y); x.shadowColor = 'transparent'; } x.fillText(t, at, y); });
    }
    x.restore();
  }
}
// Même dessin dans une image finie de W × H px, placée en (ox, oy).
export function stamp(x, e, size, W, H, ox = 0, oy = 0) {
  if (!e.layers?.length) return;
  const c = e.crop, [ow, oh] = oriented(c, ...size), k = W / (c.w * ow);
  x.save(); x.beginPath(); x.rect(ox, oy, W, H); x.clip(); drawLayers(x, e.layers, ow, oh, k, ox - (c.cx - c.w / 2) * ow * k, oy - (c.cy - c.h / 2) * oh * k); x.restore();
}

// Dispositions d'un montage : place n images dans un cadre W × H. Renvoie de quoi compléter chaque calque.
export const LAYOUTS = { grid: 'Grille', cols: 'Côte à côte', rows: 'Empilées', hero: 'Une grande', loose: 'En vrac' };
export function arrange(kind, n, W, H) {
  const big = Math.max(W, H), gap = .014 * big, cells = [], fill = (x, y, w, h, count, across) => { for (let i = 0; i < count; i++) cells.push(across ? [x + w * i / count, y, w / count, h] : [x, y + h * i / count, w, h / count]); };
  if (kind === 'cols' || kind === 'rows') fill(0, 0, 1, 1, n, kind === 'cols');
  else if (kind === 'hero' && n > 1) { const wide = W >= H; cells.push(wide ? [0, 0, .64, 1] : [0, 0, 1, .64]); wide ? fill(.64, 0, .36, 1, n - 1, false) : fill(0, .64, 1, .36, n - 1, true); }
  else { const rows = Math.max(1, Math.round(Math.sqrt(n * H / W))), r = Math.min(rows, n); for (let i = 0, left = n; i < r; i++) { const c = Math.ceil(left / (r - i)); fill(0, i / r, 1, 1 / r, c, true); left -= c; } }
  return cells.map(([x, y, w, h], i) => {
    const cw = w * W - gap, ch = h * H - gap, at = { x: x + w / 2 - .5, y: y + h / 2 - .5, bd: undefined, sh: undefined, rd: undefined };
    if (kind !== 'loose') return { ...at, s: cw / big, ar: cw / ch, a: 0 };
    const side = Math.min(cw, ch * 1.15) * .94; return { ...at, x: at.x * .88, y: at.y * .88, s: side / big, ar: 1.15, a: [-7, 5, -3, 8, -5, 4][i % 6], bd: '#ffffff', sh: true };
  });
}

// Les images ajoutées sont gardées dans le navigateur, pour être retrouvées à la prochaine ouverture.
// shortcut: une image retirée d'une photo reste stockée ; à nettoyer si le stockage devient un problème.
// Renvoie le calque et dit s'il pourra être retrouvé plus tard.
export async function addImage(file, bitmap) {
  const id = disk.newId(); images.set(id, bitmap); let kept = true;
  try { await disk.put(id, file); } catch { kept = false; }
  return { layer: { t: 'img', id, w: bitmap.width, h: bitmap.height, s: .5 }, kept };
}
// open : fichier -> ImageBitmap. Renvoie le nombre d'images introuvables.
export async function loadImages(list, open) {
  let lost = 0;
  for (const l of list) if (l.t === 'img' && !images.has(l.id)) try { images.set(l.id, await open(await disk.get(l.id))); } catch { lost++; }
  return lost;
}
