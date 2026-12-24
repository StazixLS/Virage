// Textes, images et formes posés sur la photo, non touchés par les réglages.
// x, y : centre, en part du cadre (0 : milieu). s : largeur ou taille du texte, s2 : hauteur d'une forme, en part du grand côté. a : angle, o : opacité.
// bg : fond entier, derrière tout. bh : glissé derrière le sujet détouré. bm : mode de fusion. lk : verrouillé.
// Image : ar : proportions de sa case (elle est coupée pour la remplir), px, py : partie montrée, bd : bordure, rd : coins ronds, mx : miroir.
import { clamp, oriented } from './math.js';
import * as disk from './disk.js';

export const FONTS = { Moderne: 'Archivo, system-ui, sans-serif', Classique: 'Georgia, "Times New Roman", serif', Affiche: 'Impact, "Arial Narrow", sans-serif-condensed, sans-serif', Machine: '"Courier New", monospace', Manuscrit: '"Segoe Script", "Snell Roundhand", "Dancing Script", cursive' };
const images = new Map(); // id -> ImageBitmap

// Polices ajoutées par l'utilisateur : id -> nom. Dans un calque, f vaut alors « p:id ».
export const fonts = new Map();
export const fontOf = f => FONTS[f] ?? (f?.startsWith('p:') && fonts.has(f.slice(2)) ? `"vf-${f.slice(2)}", ` : '') + FONTS.Moderne;
const chars = t => (self.Intl?.Segmenter ? Array.from(new Intl.Segmenter().segment(t), q => q.segment) : Array.from(t)), long = (x, l, px, t) => x.measureText(t).width + (l.ls ? (chars(t).length - 1) * l.ls / 100 * px : 0);
function flat(x, l, big) { const px = l.s * big, lines = l.text.split('\n'); x.font = `${l.it ? 'italic ' : ''}${l.b ? 800 : 400} ${px}px ${fontOf(l.f)}`; return [Math.max(px * .3, ...lines.map(t => long(x, l, px, t))), lines.length * px * 1.15]; }
const arc = (l, w) => { const th = l.cv / 100 * Math.PI * 1.6, R = w / th; return { R, th, sag: R - R * Math.cos(th / 2) }; }; // texte courbé : rayon du cercle et hauteur de l'arche
export function measure(x, l, big) {
  if (l.t === 'img') return [l.s * big, l.s * big / (l.ar ?? l.w / l.h)];
  if (l.t !== 'text') return [l.s * big, l.s2 * big];
  const [w, h] = flat(x, l, big); if (!l.cv) return [w, h]; const { R, th, sag } = arc(l, w); return [Math.abs(2 * R * Math.sin(Math.min(Math.abs(th) / 2, Math.PI / 2))) + h * Math.min(1, Math.abs(th) / 2), h + Math.abs(sag)];
}
const mixHex = (a, b, t) => '#' + [1, 3, 5].map(k => Math.round(parseInt(a.substr(k, 2), 16) * (1 - t) + parseInt(b.substr(k, 2), 16) * t).toString(16).padStart(2, '0')).join('');
export const side = l => l.dc ?? mixHex(l.c, '#000000', .55); // côtés du relief
// Écrit une ligne, d'un trait ou lettre par lettre (espacée, courbée). shortcut: lettre par lettre, un dégradé donne une couleur par lettre et l'arabe perd ses liaisons.
function line(x, l, t, y, px, at, fw, stroke, ink) {
  const put = (c, X, Y) => (stroke ? x.strokeText(c, X, Y) : x.fillText(c, X, Y)); if (!l.cv && !l.ls) return put(t, at, y);
  const w = long(x, l, px, t); let s = l.cv ? -w / 2 : { left: -fw / 2, right: fw / 2 - w }[l.al] ?? -w / 2; const al = x.textAlign; x.textAlign = 'center';
  for (const c of chars(t)) {
    const cw = x.measureText(c).width, m = s + cw / 2; s += cw + (l.ls ?? 0) / 100 * px;
    if (ink && l.c2 && !stroke) { const p = Math.min(100, Math.max(0, (m / fw + .5) * 100)), g = stops(l), i = Math.max(1, g.findIndex(q => q[0] >= p)), [a, b] = [g[i - 1], g[i]]; x.fillStyle = mixHex(a[1], b[1], Math.min(1, Math.max(0, (p - a[0]) / Math.max(1, b[0] - a[0])))); }
    if (!l.cv) { put(c, m, y); continue; } const { R, sag } = arc(l, fw), a = m / R; x.save(); x.translate((R - y) * Math.sin(a), R - (R - y) * Math.cos(a) - sag / 2); x.rotate(a); put(c, 0, 0); x.restore();
  } x.textAlign = al;
}
// Relief : la forme répétée vers l'arrière. put(couleur) dessine une tranche. L'ombre n'est portée que par la plus lointaine.
function relief(x, l, size, plain, put) {
  if (!l.d3 || l.nf) return; const d = l.d3 / 100 * size, a = (l.da ?? 45) * Math.PI / 180, n = Math.min(240, Math.max(1, Math.ceil(d))), c = side(l);
  for (let i = n; i > 0; i--) { x.save(); x.translate(Math.cos(a) * d * i / n, Math.sin(a) * d * i / n); put(c); x.restore(); plain(); }
}
const lean = v => Math.tan((v ?? 0) * Math.PI / 180);
// Formes dans un carré de -1 à 1. line et arrow : traits, épaisseur tk.
const poly = n => Array.from({ length: n * 2 }, (_, i) => { const r = i % 2 ? .42 : 1, a = i * Math.PI / n - Math.PI / 2; return [r * Math.cos(a), r * Math.sin(a)]; });
// Lettrages tout faits. Chacun remplace les réglages de WEAR.
export const WEAR = ['d3', 'da', 'dc', 'out', 'nf', 'sh', 'sb', 'so', 'sd', 'sc', 'c2', 'gs', 'ga', 'gr', 'gz', 'gd'];
export const LETTERS = {
  Simple: { c: '#ffffff', sh: true }, '3D': { c: '#ffd23f', d3: 45, da: 45, dc: '#b3541e' }, Rétro: { c: '#ff5d8f', out: '#fff3d6', d3: 60, da: 125, dc: '#2b2d6e' }, Bulle: { c: '#ffffff', out: '#111111', d3: 24, da: 90, dc: '#111111' },
  Or: { c: '#fff3b0', c2: '#ffe28a', gs: [[0, '#fff3b0'], [45, '#e0a52e'], [55, '#a8650f'], [100, '#ffe28a']], ga: 90, d3: 18, da: 90, dc: '#5c3406', sh: true, sb: 30, so: 50, sd: 15 }, Chrome: { c: '#fdfdfd', c2: '#e8eef5', gs: [[0, '#fdfdfd'], [48, '#8fa3b8'], [52, '#3d4a5c'], [100, '#e8eef5']], ga: 90, d3: 14, da: 90, dc: '#20262e' },
  Néon: { c: '#ffffff', out: '#ff2fb3', sh: true, sb: 55, so: 100, sd: 0, sc: '#ff2fb3' }, Contour: { c: '#ffffff', nf: true, out: '#ffffff' },
};
export const SHAPES = { rect: 'Rectangle', disc: 'Rond', tri: 'Triangle', star: 'Étoile', heart: 'Cœur', bubble: 'Bulle', hexa: 'Hexagone', line: 'Trait', arrow: 'Flèche' };
export const MODES = { '': 'Normal', multiply: 'Produit', screen: 'Superposition claire', overlay: 'Incrustation', 'soft-light': 'Lumière douce', darken: 'Obscurcir', lighten: 'Éclaircir', color: 'Couleur', luminosity: 'Luminosité', difference: 'Différence' };
function outline(x, l, w, h) {
  const W = w / 2, H = h / 2, path = pts => { x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a * W, b * H) : x.moveTo(a * W, b * H))); x.closePath(); };
  if (l.t === 'disc') { x.beginPath(); x.ellipse(0, 0, W, H, 0, 0, 7); }
  else if (l.t === 'tri') path([[0, -1], [1, 1], [-1, 1]]); else if (l.t === 'star') path(poly(5)); else if (l.t === 'hexa') path([[-.5, -1], [.5, -1], [1, 0], [.5, 1], [-.5, 1], [-1, 0]]);
  else if (l.t === 'heart') { x.beginPath(); x.moveTo(0, H); x.bezierCurveTo(-1.5 * W, -.1 * H, -.85 * W, -1.35 * H, 0, -.55 * H); x.bezierCurveTo(.85 * W, -1.35 * H, 1.5 * W, -.1 * H, 0, H); x.closePath(); }
  else if (l.t === 'bubble') { const r = Math.min(W, H) * .45, b = H * .62; x.beginPath(); x.roundRect(-W, -H, w, H + b, r); x.moveTo(-W * .5, b - 1); x.lineTo(-W * .62, H); x.lineTo(-W * .08, b - 1); }
  else if (l.t === 'line' || l.t === 'arrow') { const e = l.t === 'arrow' ? Math.min(W, H * 2.2) : 0, t = l.t === 'arrow' ? H * .34 : H; x.beginPath(); x.rect(-W, -t, w - e, 2 * t); if (e) { x.moveTo(W - e - 1, -H); x.lineTo(W, 0); x.lineTo(W - e - 1, H); x.closePath(); } }
  else { x.beginPath(); const r = (l.rd ?? 0) / 100 * Math.min(W, H); r ? x.roundRect(-W, -H, w, h, r) : x.rect(-W, -H, w, h); }
}
// Couleur unie, ou dégradé : ga angle, gz étendue, gd décalage, gr en cercle (centre gx, gy).
function ink(x, l, w, h) {
  if (!l.c2) return l.c; const a = (l.ga ?? 90) * Math.PI / 180, z = (l.gz ?? 100) / 100, r = Math.abs(w / 2 * Math.cos(a)) + Math.abs(h / 2 * Math.sin(a)), d = (l.gd ?? 0) / 100 * r, C = Math.cos(a), S = Math.sin(a), g = l.gr ? x.createRadialGradient((l.gx ?? 0) / 200 * w, (l.gy ?? 0) / 200 * h, 0, (l.gx ?? 0) / 200 * w, (l.gy ?? 0) / 200 * h, Math.hypot(w, h) / 2 * z) : x.createLinearGradient((d - r * z) * C, (d - r * z) * S, (d + r * z) * C, (d + r * z) * S);
  for (const [p, c, o] of stops(l)) g.addColorStop(p / 100, o === undefined ? c : veil(c, o)); return g;
}
// Dossiers : un calque { t: 'dir', id, nm } posé juste au-dessus de son contenu dans la liste. Chaque calque rangé porte g : son dossier.
export const parents = (list, l) => { const out = []; for (let q = l; q?.g && (q = list.find(p => p.t === 'dir' && p.id === q.g)) && !out.includes(q);) out.push(q); return out; };
export const is = (list, l, k) => !!l[k] || parents(list, l).some(q => q[k]); // caché ou verrouillé, lui ou un dossier qui le contient
export const low = (list, i) => { let a = i; if (list[i].t === 'dir') while (a > 0 && parents(list, list[a - 1]).includes(list[i])) a--; return a; }; // début du bloc : le dossier et tout son contenu
export const block = (list, i) => (list[i] ? list.slice(low(list, i), i + 1) : []);
// Déplace un calque, ou un dossier entier : dans un dossier (into), juste sous un autre calque (below), ou tout en haut.
export function put(list, i, { into, below } = {}) {
  const b = block(list, i), head = list[i], dest = list[into ?? below]; if (b.includes(dest)) return list;
  const rest = list.filter(q => !b.includes(q)), at = !dest ? rest.length : into !== undefined ? rest.indexOf(dest) : low(rest, rest.indexOf(dest)), g = into !== undefined ? dest.id : dest?.g;
  if (g) head.g = g; else delete head.g; rest.splice(at, 0, ...b); return rest;
}
// Remet chaque contenu sous son dossier (après un ajout, une copie ou l'ouverture d'un projet), et sort ce qui vise un dossier absent ou en boucle.
export function tidy(list) { for (const l of list) if (l.g && (!list.some(q => q.t === 'dir' && q.id === l.g) || parents(list, l).includes(l))) delete l.g; const from = g => list.filter(q => q.g === g).flatMap(q => (q.t === 'dir' ? [...from(q.id), q] : [q])); return from(undefined); }
export const rows = list => list.map((l, i) => ({ l, i, up: parents(list, l) })).filter(r => !r.up.some(q => q.cl)).reverse(); // lignes à montrer, du dessus vers le dessous
export function copy(list, i) { const b = structuredClone(block(list, i)), ids = new Map(b.filter(q => q.t === 'dir').map(q => [q.id, disk.newId()])); for (const q of b) { if (q.t === 'dir') q.id = ids.get(q.id); if (ids.has(q.g)) q.g = ids.get(q.g); } return b; }
// Dégradé : gs, ses couleurs [place de 0 à 100, couleur, opacité] ; sinon de c vers c2.
export const stops = l => l.gs ?? [[0, l.c], [100, l.c2 ?? l.c]];
const veil = (hex, o) => hex + Math.round(o * 2.55).toString(16).padStart(2, '0');
function one(x, l, ow, oh, k, tx, ty) {
  const big = Math.max(ow, oh) * k; x.save(); x.globalAlpha = l.o / 100;
  if (l.bg) { x.translate(tx, ty); x.fillStyle = ink(x, l, ow * k, oh * k); x.fillRect(-ow * k / 2 - 1, -oh * k / 2 - 1, ow * k + 2, oh * k + 2); return x.restore(); }
  x.translate(l.x * ow * k + tx, l.y * oh * k + ty); x.rotate(l.a * Math.PI / 180); if (l.kx || l.ky) x.transform(1, lean(l.ky), lean(l.kx), 1, 0, 0);
  const [w, h] = measure(x, l, big);
  // sb : flou de l'ombre, sd : décalage, so : force. Sans réglage, l'ombre d'origine.
  if (l.sh) { x.shadowColor = veil(l.sc ?? '#000000', l.so ?? 67); x.shadowBlur = l.sb === undefined ? (l.t === 'text' ? l.s * .18 : .012) * big : l.sb / 100 * .08 * big; const d = l.sd === undefined ? x.shadowBlur * .25 : l.sd / 100 * .06 * big; x.shadowOffsetX = l.sd === undefined ? 0 : d * .7; x.shadowOffsetY = d; }
  const plain = () => { x.shadowColor = 'transparent'; };
  if (l.t === 'img') {
    const b = images.get(l.id), m = l.bd ? Math.min(w, h) * (l.bw ?? 4.5) / 100 : 0, foot = l.bd && l.pola ? m * 3 : 0, rd = (l.rd ?? 0) / 100 * Math.min(w, h) / 2, box = d => { x.beginPath(); x.roundRect(-w / 2 - d, -h / 2 - d, w + 2 * d, h + 2 * d + (d ? foot : 0), rd ? rd + d : d && foot ? m * .2 : 0); };
    if (b) {
      if (l.bd || (l.sh && rd)) { box(m); x.fillStyle = l.bd ?? '#000'; x.fill(); plain(); } if (rd) { box(0); x.clip(); } x.scale(l.mx ? -1 : 1, l.my ? -1 : 1);
      const ar = w / h, sw = Math.min(b.width, b.height * ar), sh = sw / ar; x.imageSmoothingQuality = 'high'; x.drawImage(b, (b.width - sw) * (l.px ?? 50) / 100, (b.height - sh) * (l.py ?? 50) / 100, sw, sh, -w / 2, -h / 2, w, h); if (foot && !rd) { x.strokeStyle = '#0003'; x.lineWidth = m * .07; x.strokeRect(-w / 2, -h / 2, w, h); } // le creux de la photo dans le carton : une photo blanche s'en détache
    }
  } else if (l.t === 'text') {
    const px = l.s * big, lines = l.text.split('\n'), fw = flat(x, l, big)[0]; x.textAlign = l.al ?? 'center'; x.textBaseline = 'middle'; const at = { left: -w / 2, right: w / 2 }[l.al] ?? 0;
    if (l.bx) { x.fillStyle = l.bx; x.beginPath(); x.roundRect(-w / 2 - px * .3, -h / 2 - px * .08, w + px * .6, h + px * .16, px * .18); x.fill(); plain(); }
    x.lineJoin = 'round'; x.lineWidth = px * .12; const all = f => lines.forEach((t, i) => f(t, (i - (lines.length - 1) / 2) * px * 1.15));
    relief(x, l, px * .6, plain, c => { x.fillStyle = x.strokeStyle = c; all((t, y) => { if (l.out) line(x, l, t, y, px, at, fw, true); line(x, l, t, y, px, at, fw); }); });
    if (l.out) { x.strokeStyle = l.out; all((t, y) => line(x, l, t, y, px, at, fw, true)); if (!l.nf) plain(); } if (!l.nf) { x.fillStyle = ink(x, l, w, h); all((t, y) => line(x, l, t, y, px, at, fw, false, true)); }
  } else {
    relief(x, l, Math.min(w, h) * .6, plain, c => { outline(x, l, w, h); x.fillStyle = x.strokeStyle = c; x.fill(); if (l.st) { x.lineWidth = Math.min(w, h) * (l.sw ?? 6) / 100; x.lineJoin = 'round'; x.stroke(); } });
    outline(x, l, w, h); if (!l.nf) { x.fillStyle = ink(x, l, w, h); x.fill(); if (l.st) plain(); } if (l.st) { x.lineWidth = Math.min(w, h) * (l.sw ?? 6) / 100; x.lineJoin = 'round'; x.strokeStyle = l.st; x.stroke(); }
  }
  x.restore();
}
// Un texte, une forme ou un fond changé en image, pour y peindre et y mettre des effets. Renvoie le canvas et le calque image à compléter. L'ombre reste un réglage du calque.
export function raster(l, ow, oh) {
  const big = Math.max(ow, oh), x0 = document.createElement('canvas').getContext('2d'), [w, h] = l.bg ? [ow, oh] : measure(x0, l, big), deep = l.bg || !l.d3 ? 0 : l.d3 / 100 * .6 * (l.t === 'text' ? l.s * big : Math.min(w, h)), pad = l.bg ? 0 : (l.t === 'text' ? l.s * big * .4 : l.st ? Math.min(w, h) * (l.sw ?? 6) / 100 + 2 : 2) + deep + Math.max(Math.abs(lean(l.kx)) * h, Math.abs(lean(l.ky)) * w) / 2;
  const W = w + 2 * pad, H = h + 2 * pad, k = Math.min(3, 2400 / Math.max(W, H)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
  const x = c.getContext('2d'); one(x, { ...l, x: 0, y: 0, a: 0, o: 100, sh: false }, ow, oh, k, c.width / 2, c.height / 2);
  return { c, layer: { t: 'img', x: l.x, y: l.y, a: l.a, o: l.o, s: W / big, ...Object.fromEntries(['nm', 'g', 'bm', 'bh', 'lk', 'off', ...(l.bg ? [] : ['sh', 'sc', 'sb', 'so', 'sd'])].filter(q => l[q] !== undefined).map(q => [q, l[q]])) } };
}
// Dessine la liste ; (0, 0) du cadre tombe en (tx, ty), k : pixels de sortie par pixel de photo.
// matte : { c, x, y, w, h }, la forme du sujet : les calques « derrière le sujet » (bh) y sont percés, ceux « dans le sujet » (in) s'y limitent.
// shortcut: l'opacité d'un dossier s'applique calque par calque ; fusionner le dossier pour un vrai fondu d'ensemble.
export function drawLayers(x, list, ow, oh, k, tx, ty, matte) {
  for (const q of list) {
    if (q.t === 'dir' || is(list, q, 'off')) continue; const up = parents(list, q), l = up.length ? { ...q, o: up.reduce((o, d) => o * d.o / 100, q.o) } : q; x.save(); if (l.bm) x.globalCompositeOperation = l.bm;
    if ((l.bh || l.in) && matte?.c) {
      const T = 1024, c = document.createElement('canvas'), y = c.getContext('2d'); c.width = c.height = T; // par morceaux : un export entier en double ne tient pas sur un téléphone
      const x0 = Math.max(0, Math.floor(matte.x)), y0 = Math.max(0, Math.floor(matte.y)); for (let j = y0; j < Math.min(x.canvas.height, matte.y + matte.h); j += T) for (let i = x0; i < Math.min(x.canvas.width, matte.x + matte.w); i += T) {
        y.globalCompositeOperation = 'source-over'; y.clearRect(0, 0, T, T); one(y, l, ow, oh, k, tx - i, ty - j); y.globalCompositeOperation = l.in ? 'destination-in' : 'destination-out'; y.imageSmoothingQuality = 'high'; y.drawImage(matte.c, matte.x - i, matte.y - j, matte.w, matte.h); x.drawImage(c, i, j);
      } c.width = 0;
    } else one(x, l, ow, oh, k, tx, ty);
    x.restore();
  }
}
// Même dessin dans une image finie de W × H px, placée en (ox, oy). shortcut: dans un TIFF 16 bits, les modes de fusion sont rendus en normal (le fond y est écrit à part).
export function stamp(x, e, engine, W, H, ox = 0, oy = 0) {
  if (!e.layers?.length) return;
  const c = e.crop, [ow, oh] = oriented(c, ...engine.size), k = W / (c.w * ow), m = e.layers.some(l => l.bh || l.in) && engine.matte(e);
  x.save(); x.beginPath(); x.rect(ox, oy, W, H); x.clip(); drawLayers(x, e.layers, ow, oh, k, ox - (c.cx - c.w / 2) * ow * k, oy - (c.cy - c.h / 2) * oh * k, m && { c: m, x: ox, y: oy, w: W, h: H }); x.restore();
}

// Dispositions d'un montage : place n images dans un cadre W × H. Renvoie de quoi compléter chaque calque.
export const LAYOUTS = { grid: 'Grille', cols: 'Côte à côte', rows: 'Empilées', hero: 'Une grande', mosaic: 'Mosaïque', center: 'Au centre', film: 'Pellicule', whole: 'Sans recadrer', stack: 'En pile', ring: 'En cercle', loose: 'En vrac', fan: 'En éventail', mine: 'La tienne' };
// Habillages : ce que chaque photo porte, l'écart entre elles et le fond.
export const SKINS = {
  plain: { n: 'Simple' }, none: { n: 'Bord à bord', gap: 0 }, wide: { n: 'Aéré', gap: .05, bg: ['#f4f4f4'] }, modern: { n: 'Moderne', gap: .03, o: { rd: 16, sh: true, sb: 35, so: 45 }, bg: ['#8ec5fc', '#e0c3fc', 45] },
  pola: { n: 'Polaroïd', gap: .045, ar: 1, o: { bd: '#fbf9f4', bw: 6, pola: true, sh: true, sb: 30, so: 50 }, bg: ['#d9d2c5', '#b9ad98', 60] }, night: { n: 'Nuit', gap: .02, o: { rd: 8, sh: true, sb: 60, sc: '#7a5cff', so: 80 }, bg: ['#0d0b1e', '#2a1a4a', 120] },
  bubble: { n: 'Bulles', gap: .035, o: { rd: 100, bd: '#ffffff', bw: 3 }, bg: ['#ff9a9e', '#fecfef', 90], ar: 1 }, sunset: { n: 'Coucher de soleil', gap: .035, o: { rd: 10, sh: true, sb: 40 }, bg: ['#ff7e5f', '#feb47b', 100] },
  mag: { n: 'Magazine', gap: .012, bg: ['#ffffff'], o: { bd: undefined } }, noir: { n: 'Galerie noire', gap: .06, o: { bd: '#f5f5f5', bw: 2 }, bg: ['#141414'] }, mint: { n: 'Menthe', gap: .03, o: { rd: 22 }, bg: ['#a8edea', '#fed6e3', 45] }, scrap: { n: 'Carnet', gap: .05, o: { bd: '#ffffff', bw: 3, sh: true, sb: 22, so: 45 }, tilt: 3, bg: ['#efe3cf', '#e2cfa9', 30] },
  kraft: { n: 'Kraft', gap: .045, o: { bd: '#fffdf8', bw: 3, sh: true, sb: 25, so: 50 }, tilt: 2, bg: ['#c9a27a', '#a87f55', 45] }, cine: { n: 'Cinéma', gap: .02, ar: 16 / 9, bg: ['#000000'] }, neon: { n: 'Néon', gap: .05, o: { rd: 8, bd: '#39f3d0', bw: 1.5, sh: true, sb: 55, sc: '#39f3d0', so: 90, sd: 0 }, bg: ['#05060f', '#160a33', 120] },
  pastel: { n: 'Pastel', gap: .035, o: { rd: 40 }, bg: ['#fde2ff', '#d7f0ff', 60] }, gold: { n: 'Doré', gap: .05, o: { bd: '#d6b25e', bw: 2 }, bg: ['#1c1a17', '#322c22', 90] },
};
// Disposition faite à la main : un arbre de coupes. { v: vrai si côte à côte, r: part de a, a, b } ; une case vaut null (une photo qui remplit), 'pile' (plusieurs) ou 'void' (vide).
// Un format peut s'y ajouter : 'v' vertical, 'h' horizontal, 's' carré, 'o' celui de la photo ; 'pile-v' pour une pile verticale.
export const RATIO = { v: .75, h: 4 / 3, s: 1 }, isPile = k => /^pile/.test(k ?? ''), shapeOf = k => /(?:^|-)([vhso])$/.exec(k ?? '')?.[1] ?? '', kindOf = (pile, s) => (pile ? 'pile' + (s && '-' + s) : s || null);
const isCut = t => !!t && typeof t === 'object';
export const leaves = (t, x = 0, y = 0, w = 1, h = 1, path = '') => (isCut(t) ? (t.v ? [...leaves(t.a, x, y, w * t.r, h, path + 'a'), ...leaves(t.b, x + w * t.r, y, w * (1 - t.r), h, path + 'b')] : [...leaves(t.a, x, y, w, h * t.r, path + 'a'), ...leaves(t.b, x, y + h * t.r, w, h * (1 - t.r), path + 'b')]) : [[x, y, w, h, path, t]]);
export const edit = (t, path, f) => (path ? { ...t, [path[0]]: edit(t[path[0]], path.slice(1), f) } : f(t));
export const removeLeaf = (t, path) => (path ? edit(t, path.slice(0, -1), q => q[path.at(-1) === 'a' ? 'b' : 'a']) : null); // la voisine prend la place
// Coupe des cases tant que les n photos n'ont pas toutes leur place. Les cases en trop restent vides.
export function fit(t, n, ar = 1) {
  for (;;) {
    const l = leaves(t), open = l.filter(q => q[5] !== 'void'); if (open.length >= n || open.some(q => isPile(q[5]))) return t;
    const [, , w, h, p] = (open.length ? open : l).reduce((a, b) => (b[2] * b[3] > a[2] * a[3] + 1e-9 ? b : a)); t = edit(t, p, k => (open.length ? { v: w * ar >= h, r: .5, a: k, b: k } : null));
  }
}
// Photos qu'il faut pour bien remplir la disposition : trois par pile, une par case.
export const wanted = (t, pile = 3) => leaves(t).reduce((s, q) => s + (isPile(q[5]) ? pile : q[5] === 'void' ? 0 : 1), 0);
// Nombre de photos dans chaque case. Une dans chaque pile avant d'en mettre deux : aucune pile ne reste vide tant qu'il y a des photos.
export function seats(t, n) {
  const l = leaves(t), out = l.map(() => 0), piles = l.flatMap((q, i) => (isPile(q[5]) ? [i] : [])), put = (i, c) => { c = Math.min(c, n); out[i] += c; n -= c; };
  piles.forEach(i => put(i, 1)); piles.forEach(i => put(i, 1)); l.forEach((q, i) => { if (q[5] !== 'void' && !isPile(q[5])) put(i, 1); }); for (let i = 0; n > 0 && piles.length; i++) put(piles[i % piles.length], 1); return out;
}
export const cleanTree = (t, d = 0) => (typeof t === 'string' && /^(void|pile|(pile-)?[vhso])$/.test(t) ? t : isCut(t) && d < 8 ? { v: !!t.v, r: clamp(+t.r || .5, .1, .9), a: cleanTree(t.a, d + 1), b: cleanTree(t.b, d + 1) } : null);
// Quelle photo dans quelle case : les plus larges ensemble, les plus hautes ensemble. À cases égales, l'ordre d'origine reste.
export function match(ars, cells) {
  const by = v => v.map((_, i) => i).sort((a, b) => v[a] - v[b] || a - b), z = cells.map(q => +q.toFixed(3)), p = by(ars), c = by(z), out = [];
  for (let i = 0, j; i < c.length; i = j) { for (j = i; j < c.length && z[c[j]] === z[c[i]];) j++; p.slice(i, j).sort((a, b) => a - b).forEach((q, k) => { out[c[i + k]] = q; }); }
  return out;
}
// Rangées où chaque photo garde sa forme. Le nombre de rangées retenu est celui qui remplit le mieux le cadre.
function whole(ars, W, H) {
  const sum = ars.reduce((a, b) => a + b, 0); let best, top = 0;
  for (let n = 1; n <= ars.length; n++) {
    const rows = []; let at = 0; for (const a of ars) { (rows[Math.min(n - 1, Math.floor((at + a / 2) / sum * n))] ??= []).push(a); at += a; }
    const full = rows.filter(Boolean).map(r => ({ r, h: W / r.reduce((a, b) => a + b, 0) })), T = full.reduce((t, q) => t + q.h, 0), k = Math.min(1, H / T); if (k * k * T <= top) continue;
    top = k * k * T; let y = (H - T * k) / 2; best = full.flatMap(({ r, h }) => { let x = (W - W * k) / 2; const out = r.map(a => { const q = [x / W, y / H, a * h * k / W, h * k / H, 0, 1, a]; x += a * h * k; return q; }); y += h * k; return out; });
  }
  return best ?? [];
}
export const LOOSE = ['loose', 'fan', 'ring', 'stack']; // photos libres : ni écart ni marge
export function arrange(kind, n, W, H, skin = 'plain', tree = null, { gap: space, pad = 0, ars = [], own: { ar: form, tilt, bg, ...wear } = {} } = {}) { // own : ce que la personne a changé dans l'habillage. ar à 0 : la forme des cases
  const big = Math.max(W, H), base_ = SKINS[skin] ?? SKINS.plain, K = { ...base_, ar: form === undefined ? base_.ar : form || undefined, tilt: tilt ?? base_.tilt, o: { ...base_.o, ...wear } }, free = LOOSE.includes(kind), gap = (space ?? K.gap ?? .014) * big, cells = [], fill = (x, y, w, h, count, across) => { for (let i = 0; i < count; i++) cells.push(across ? [x + w * i / count, y, w / count, h] : [x, y + h * i / count, w, h / count]); };
  const grid = (x, y, w, h, m) => { const rows = Math.max(1, Math.round(Math.sqrt(m * (h * H) / (w * W)))), r = Math.min(rows, m); for (let i = 0, left = m; i < r; i++) { const c = Math.ceil(left / (r - i)); fill(x, y + h * i / r, w, h / r, c, true); left -= c; } }, wide = W >= H;
  if (kind === 'mine') { const t = fit(tree, n, W / H), l = leaves(t); seats(t, n).forEach((c, i) => { for (let j = 0; j < c; j++) cells.push([...l[i].slice(0, 4), j, c, shapeOf(l[i][5]) === 'o' ? ars[cells.length] : RATIO[shapeOf(l[i][5])]]); }); }
  else if (kind === 'whole') cells.push(...whole(Array.from({ length: n }, (_, i) => ars[i] ?? [1.5, .75, 1][i % 3]), W, H));
  else if (kind === 'stack') for (let i = 0; i < n; i++) cells.push([0, 0, 1, 1, i, n]);
  else if (kind === 'cols' || kind === 'rows') fill(0, 0, 1, 1, n, kind === 'cols');
  else if (kind === 'hero' && n > 1) { cells.push(wide ? [0, 0, .64, 1] : [0, 0, 1, .64]); wide ? fill(.64, 0, .36, 1, n - 1, false) : fill(0, .64, 1, .36, n - 1, true); }
  else if (kind === 'mosaic' && n > 2) { // rangées de deux et d'une, en alternance
    const rows = []; for (let left = n; left > 0; left -= rows.at(-1)) rows.push(Math.min(left, rows.length % 2 ? 1 : 2));
    rows.forEach((c, i) => { const t = i / rows.length, z = 1 / rows.length, a = i % 4 ? .4 : .6; for (const [o, q] of c === 2 ? [[0, a], [a, 1 - a]] : [[0, 1]]) cells.push(wide ? [t, o, z, q] : [o, t, q, z]); });
  }
  else if (kind === 'center' && n > 2) { const side = n - 1, a = Math.ceil(side / 2); cells.push(wide ? [.27, 0, .46, 1] : [0, .27, 1, .46]); wide ? (fill(0, 0, .27, 1, a, false), fill(.73, 0, .27, 1, side - a, false)) : (fill(0, 0, 1, .27, a, true), fill(0, .73, 1, .27, side - a, true)); }
  else if (kind === 'film') wide ? fill(0, .14, 1, .72, n, true) : fill(.14, 0, .72, 1, n, false);
  else if (kind === 'fan' || kind === 'ring') for (let i = 0; i < n; i++) cells.push([0, 0, 1, 1]); else grid(0, 0, 1, 1, n);
  const px = free ? 0 : Math.min(.4, pad * big / W), py = free ? 0 : Math.min(.4, pad * big / H);
  return cells.map(([x, y, w, h, rank = 0, of = 1, own], i) => {
    x = px + x * (1 - 2 * px); y = py + y * (1 - 2 * py); w *= 1 - 2 * px; h *= 1 - 2 * py;
    const cw = Math.max(w * W - gap, w * W * .2), ch = Math.max(h * H - gap, h * H * .2), look = { bd: undefined, bw: undefined, sh: undefined, sb: undefined, so: undefined, sc: undefined, sd: undefined, rd: undefined, pola: undefined, ...K.o }, m = look.bd ? (look.bw ?? 4.5) / 100 : 0, up = look.pola ? 1.5 * m / H : 0, tight = look.pola ? .86 : 1; let at = { x: x + w / 2 - .5, y: y + h / 2 - .5, ...look };
    if (of > 1 || kind === 'stack') { // posées l'une sur l'autre, un peu de travers, la dernière presque droite
      const ar = own ?? K.ar ?? clamp(ars[i] ?? cw / ch, .7, 1.4), z = Math.min(cw, ch * ar) * .76 * tight, last = rank === of - 1; return { ...at, bd: at.bd ?? '#ffffff', sh: at.sh ?? true, x: at.x + (last ? 0 : [-.05, .05, .02][rank % 3] * z / W), y: at.y - up * Math.min(z, z / ar) + (last ? 0 : [.02, -.03, .04][rank % 3] * z / H), s: z / big, ar, a: last ? -2 : [-9, 7, 13, -5][rank % 4] };
    }
    if (!free) { const inW = cw / (1 + 2 * m), inH = ch / (1 + (look.pola ? 5 : 2) * m), ar = own ?? K.ar ?? inW / inH, a = K.tilt ? [-1, 1, -.5, .8][i % 4] * K.tilt : 0, t = Math.abs(a) * Math.PI / 180, s = Math.min(inW, inH * ar) / (Math.cos(t) + Math.sin(t) * Math.max(ar, 1 / ar)); return { ...at, y: at.y - up * Math.min(s, s / ar), s: s / big, ar, a }; }
    const base = { bd: at.bd ?? (skin === 'plain' ? '#ffffff' : undefined), sh: at.sh ?? true };
    if (kind === 'fan') { const t = n > 1 ? i / (n - 1) - .5 : 0, side = Math.min(W, H) * (n > 4 ? .5 : .58) * tight ** 2; return { ...at, ...base, x: t * .52 * tight, y: Math.abs(t) * .16 - .02 - up * side, s: side / big, ar: K.ar ?? .8, a: t * 34 }; }
    if (kind === 'ring') { const a = i / n * 2 * Math.PI - Math.PI / 2, side = Math.min(W, H) * Math.min(.42, 1.5 / n + .08) * tight, rx = (W - side * 1.15) / 2 / W, ry = (H - side * (look.pola ? 1.36 : 1.15)) / 2 / H; return { ...at, ...base, x: Math.cos(a) * rx, y: Math.sin(a) * ry - up * side, s: side / big, ar: 1, a: 0 }; }
    const ar = K.ar ?? 1.15, side = Math.min(cw, ch * ar) * .94 * (look.pola ? .74 : 1); return { ...at, ...base, x: at.x * .88, y: at.y * .88 - up * side, s: side / big, ar, a: [-7, 5, -3, 8, -5, 4][i % 6] };
  });
}
export const backdrop = (skin, bg) => { const b = bg ?? SKINS[skin]?.bg; return b && { t: 'rect', bg: true, x: 0, y: 0, a: 0, o: 100, s: 1, s2: 1, c: b[0], ...(b[1] ? { c2: b[1], ga: b[2] } : {}) }; };

// La signature : un calque de plus, posé seulement à l'export. sg : { on, text, f, c, at (0 à 8, ou 9 : partout), s : % du petit côté, o, id, w, h (logo) }
export function signed(e, sg, size) {
  if (!sg?.on || !(sg.id ? images.has(sg.id) : sg.text?.trim())) return e;
  const c = e.crop, [ow, oh] = oriented(c, ...size), big = Math.max(ow, oh), cw = c.w * ow, ch = c.h * oh, m = Math.min(cw, ch), look = { a: 0, o: sg.o, s: m * sg.s / 100 / big, x: 0, y: 0, ...(sg.id ? { t: 'img', id: sg.id, w: sg.w, h: sg.h } : { t: 'text', text: sg.text.trim(), f: sg.f, b: true, c: sg.c, sh: true, sb: 8, so: 45, sd: 4 }) };
  if (sg.id) look.s *= 2.5; const [w, h] = measure(document.createElement('canvas').getContext('2d'), look, big), put = (u, v, more) => ({ ...look, x: c.cx + u * c.w, y: c.cy + v * c.h, ...more }), list = [];
  if (sg.at === 9) for (let j = 0; j < 5; j++) for (let i = 0; i < 4; i++) list.push(put((i + (j % 2 ? .75 : .25)) / 4 - .5, (j + .5) / 5 - .5, { a: -28, sh: false }));
  else { const px = Math.max(0, .5 - (w / 2 + m * .035) / cw), py = Math.max(0, .5 - (h / 2 + m * .035) / ch); list.push(put((sg.at % 3 - 1) * px, (Math.floor(sg.at / 3) - 1) * py)); }
  return { ...e, layers: [...(e.layers ?? []), ...list] };
}
export const picture = id => images.get(id);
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
