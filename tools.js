// Fonctions « intelligentes », sans IA ni réseau. Pures, testées par test.mjs.
import { clamp, toLinear, curveLut } from './math.js';
import { ARTS } from './arts.js';

const lumAt = (d, i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
function oklab(r, g, b) {
  [r, g, b] = [r, g, b].map(v => toLinear(v / 255));
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
}

// Angle (degrés) dont tourner la photo pour redresser horizon et verticales, ou null si rien de net.
export function horizon({ data, width: w, height: h }) {
  const pts = [], soft = new Float32Array(w * h); // moyenne 3×3, sinon le crénelage fausse la direction des bords
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { let q = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) q += lumAt(data, ((y + j) * w + x + i) * 4); soft[y * w + x] = q / 9; }
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, gx = soft[i + 1] - soft[i - 1], gy = soft[i + w] - soft[i - w], m = Math.hypot(gx, gy);
    if (m < .04) continue;
    const t = Math.atan2(gy, gx) * 180 / Math.PI, d = ((t + 405) % 90) - 45;
    if (Math.abs(d) <= 20) pts.push([x - w / 2, y - h / 2, Math.min(m, .3), Math.abs(Math.abs(t) - 90) < 45]);
  }
  if (pts.length < 60) return null;
  const R = Math.ceil(Math.hypot(w, h) / 2) + 1, score = a => {
    const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180), bins = new Float32Array(4 * R + 1);
    for (const [x, y, m, flat] of pts) { const q = (flat ? y * c - x * s : x * c + y * s) + R + (flat ? 0 : 2 * R), k = Math.floor(q); bins[k] += m * (k + 1 - q); bins[k + 1] += m * (q - k); }
    return bins.reduce((q, v) => q + v * v, 0);
  };
  const best = (from, to, step) => { const all = []; for (let a = from; a <= to + 1e-9; a += step) all.push([score(a), a]); return all.sort((p, q) => q[0] - p[0]); };
  const coarse = best(-10, 10, .25), [top, a] = coarse[0], mid = coarse[coarse.length >> 1][0];
  if (top < mid * 2 || Math.abs(a) > 9.8) return null;
  return -Math.round(best(a - .3, a + .3, .05)[0][1] * 10) / 10 || 0;
}

// Cadrages proposés, du meilleur au moins bon : garde ce qui attire l'œil, coupe le vide, vise les tiers.
// ratio = largeur / hauteur voulue. Rectangles en fraction de l'image.
export function suggestCrops({ data, width: w, height: h }, ratio) {
  const n = w * h, lab = [], mean = [0, 0, 0];
  for (let i = 0; i < n; i++) { const q = oklab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]); lab.push(q); q.forEach((v, k) => { mean[k] += v / n; }); }
  const S = [0, 1, 2].map(() => new Float64Array((w + 1) * (h + 1))); // images intégrales : s, s·x, s·y
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const q = lab[y * w + x], a = lab[y * w + Math.min(w - 1, x + 1)], b = lab[Math.min(h - 1, y + 1) * w + x], hue = Math.atan2(q[2], q[1]) * 57.3, chroma = Math.hypot(q[1], q[2]);
    const skin = hue > 30 && hue < 75 && chroma > .04 && chroma < .14 && q[0] > .35 && q[0] < .9 ? .06 : 0;
    const s = Math.max(0, Math.hypot(q[0] - mean[0], 2 * (q[1] - mean[1]), 2 * (q[2] - mean[2])) * .6 + Math.hypot(a[0] - q[0], b[0] - q[0]) * 1.5 + skin - .05);
    [s, s * x, s * y].forEach((v, k) => { const I = S[k], W = w + 1; I[(y + 1) * W + x + 1] = v + I[y * W + x + 1] + I[(y + 1) * W + x] - I[y * W + x]; });
  }
  const sum = (I, x, y, cw, ch) => { const W = w + 1; return I[(y + ch) * W + x + cw] - I[y * W + x + cw] - I[(y + ch) * W + x] + I[y * W + x]; };
  const total = sum(S[0], 0, 0, w, h) || 1, bw = Math.min(w, h * ratio), all = [];
  for (const k of [1, .92, .84, .76, .68, .6]) {
    const cw = Math.max(4, Math.round(bw * k)), ch = Math.max(4, Math.min(h, Math.round(bw * k / ratio))), e = Math.max(1, Math.round(Math.min(cw, ch) * .05));
    for (let y = 0; y <= h - ch; y += 2) for (let x = 0; x <= w - cw; x += 2) {
      const s = sum(S[0], x, y, cw, ch), edge = s - sum(S[0], x + e, y + e, cw - 2 * e, ch - 2 * e), area = cw * ch / n;
      const px = s ? (sum(S[1], x, y, cw, ch) / s - x) / cw : .5, py = s ? (sum(S[2], x, y, cw, ch) / s - y) / ch : .5;
      const near = v => Math.min(Math.abs(v - 1 / 3), Math.abs(v - 2 / 3), Math.abs(v - .5));
      all.push({ score: s / total - .62 * area - .35 * edge / total - .5 * (near(px) + near(py)), x: x / w, y: y / h, w: cw / w, h: ch / h });
    }
  }
  all.sort((a, b) => b.score - a.score);
  const out = [];
  for (const c of all) if (out.every(o => Math.abs(o.x - c.x) + Math.abs(o.y - c.y) + Math.abs(o.w - c.w) + Math.abs(o.h - c.h) > .16)) { out.push(c); if (out.length === 3) break; }
  return out;
}

// n couleurs dominantes en hexadécimal, de la plus sombre à la plus claire.
export function palette({ data }, n = 5) {
  const px = []; for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 127) px.push([data[i], data[i + 1], data[i + 2]]);
  if (!px.length) return [];
  const lum = q => .2126 * q[0] + .7152 * q[1] + .0722 * q[2]; px.sort((a, b) => lum(a) - lum(b));
  let c = Array.from({ length: n }, (_, i) => px[Math.floor((i + .5) / n * px.length)]);
  for (let k = 0; k < 10; k++) {
    const s = c.map(() => [0, 0, 0, 0]);
    for (const q of px) { let b = 0, bd = Infinity; c.forEach((m, i) => { const d = (q[0] - m[0]) ** 2 + (q[1] - m[1]) ** 2 + (q[2] - m[2]) ** 2; if (d < bd) { bd = d; b = i; } }); s[b][0] += q[0]; s[b][1] += q[1]; s[b][2] += q[2]; s[b][3]++; }
    c = c.map((m, i) => (s[i][3] ? s[i].slice(0, 3).map(v => v / s[i][3]) : m));
  }
  return [...new Set(c.sort((a, b) => lum(a) - lum(b)).map(m => '#' + m.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')))];
}
// ---------- Ambiance : résumé d'une image, puis recherche des curseurs qui s'en rapprochent ----------
export function mood({ data }) {
  const px = []; for (let i = 0; i < data.length; i += 4) px.push(oklab(data[i], data[i + 1], data[i + 2]));
  px.sort((p, q) => p[0] - q[0]);
  const n = px.length, third = [0, 1, 2].map(z => { const s = px.slice(Math.floor(z * n / 3), Math.floor((z + 1) * n / 3)); return [1, 2].map(k => s.reduce((a, q) => a + q[k], 0) / Math.max(1, s.length)); });
  return { tone: [.05, .25, .5, .75, .95].map(q => px[Math.floor(q * (n - 1))][0]), tint: third.flat(), chroma: px.reduce((a, q) => a + Math.hypot(q[1], q[2]), 0) / n };
}
const gap = (a, b) => 2 * a.tone.reduce((s, v, i) => s + Math.abs(v - b.tone[i]), 0) + 8 * a.tint.reduce((s, v, i) => s + Math.abs(v - b.tint[i]), 0) + 6 * Math.abs(a.chroma - b.chroma);
const KNOBS = { exp: 2, con: 60, hi: 80, sh: 80, wh: 50, bl: 50, temp: 80, tint: 80, sat: 50, sx: 40, sy: 40, hx: 40, hy: 40 };
// render(réglages) -> image ; renvoie les réglages trouvés. Des curseurs normaux, donc tout reste modifiable.
export function matchMood(render, target) {
  const x = Object.fromEntries(Object.keys(KNOBS).map(k => [k, 0]));
  const polar = (a, b) => [Math.round((Math.atan2(b, a) * 180 / Math.PI + 360) % 360), Math.round(Math.min(100, Math.hypot(a, b)))];
  const look = v => { const { sx, sy, hx, hy, ...o } = v, [gsH, gsS] = polar(sx, sy), [ghH, ghS] = polar(hx, hy); for (const k in o) o[k] = k === 'exp' ? Math.round(o[k] * 20) / 20 : Math.round(o[k]); return { ...o, gsH, gsS, ghH, ghS }; };
  const cost = v => gap(mood(render(look(v))), target) + .03 * Object.keys(KNOBS).reduce((s, k) => s + Math.abs(v[k]) / KNOBS[k], 0);
  let best = cost(x);
  for (let step = .4; step > .02; step /= 2) for (const k in KNOBS) for (const dir of [1, -1]) {
    const v = { ...x, [k]: clamp(x[k] + dir * step * KNOBS[k], -KNOBS[k], KNOBS[k]) }, c = cost(v);
    if (c < best) { best = c; x[k] = v[k]; break; }
  }
  return look(x);
}

// ---------- Styles : dosage et partage ----------
// Mélange deux jeux de réglages complets. t = 0 : a, t = 1 : b.
export function blend(a, b, t) {
  const out = {};
  for (const k in b) if (typeof b[k] === 'number') out[k] = a[k] + (b[k] - a[k]) * t;
  for (const z of ['gs', 'gm', 'gh', 'ga']) if (!a[z + 'S']) out[z + 'H'] = b[z + 'H']; else if (!b[z + 'S']) out[z + 'H'] = a[z + 'H'];
  const A8 = a.points ?? [], B8 = b.points ?? [], dim = (l, k) => l.map(q => ({ ...q, h: q.h * k, s: q.s * k, l: q.l * k })).filter(q => q.h || q.s || q.l);
  out.points = t === 1 || JSON.stringify(A8) === JSON.stringify(B8) ? B8 : [...dim(B8, t), ...dim(A8, 1 - t)].slice(0, 8); // shortcut: huit couleurs en tout pendant un dosage, à fusionner par teinte si ça gêne
  out.curve = Object.fromEntries(Object.keys(b.curve).map(c => {
    const xs = [...new Set([...a.curve[c], ...b.curve[c]].map(p => p[0]))].sort((p, q) => p - q), [A, B] = [a.curve[c], b.curve[c]].map(p => curveLut(p, 1001)), at = (L, x) => L[Math.round(x * 1000)];
    return [c, xs.map(x => [x, at(A, x) + (at(B, x) - at(A, x)) * t])];
  }));
  return out;
}
// Un style reçu par lien vient de n'importe qui : seuls les réglages connus passent, bornés.
export function cleanLook(raw, def) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const k in def) if (Object.hasOwn(raw, k) && Number.isFinite(raw[k])) out[k] = clamp(raw[k], def[k][1], def[k][2]);
  if (Object.hasOwn(ARTS, raw.art ?? '')) { out.art = raw.art; if (['back', 'front'].includes(raw.artOn)) out.artOn = raw.artOn; }
  const pts = Array.isArray(raw.points) ? raw.points.filter(q => q && /^#[0-9a-f]{6}$/i.test(q.c)).slice(0, 8).map(q => ({ c: q.c, ...Object.fromEntries(['h', 's', 'l'].map(k => [k, Number.isFinite(q[k]) ? clamp(q[k], -100, 100) : 0])), w: Number.isFinite(q.w) ? clamp(q.w, 0, 100) : 40 })) : []; if (pts.length) out.points = pts;
  const ok = c => Array.isArray(c) && c.length > 1 && c.length <= 32 && c.every((p, i) => Array.isArray(p) && p.length === 2 && p.every(v => Number.isFinite(v) && v >= 0 && v <= 1) && (!i || p[0] > c[i - 1][0]));
  if (raw.curve && ['rgb', 'r', 'g', 'b'].every(k => ok(raw.curve[k]))) out.curve = Object.fromEntries(['rgb', 'r', 'g', 'b'].map(k => [k, raw.curve[k].map(p => [...p])]));
  return out;
}

// Balance des blancs automatique : cherche la couleur moyenne des zones presque grises. Renvoie le pixel linéaire à neutraliser, ou null.
export function cast({ data }) {
  const s = [0, 0, 0]; let w = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [L, a, b] = oklab(data[i], data[i + 1], data[i + 2]); if (L < .2 || L > .97) continue;
    const k = L * L * L * Math.exp(-((a * a + b * b) / .004)), // les tons clairs révèlent la lumière, le feuillage sombre trompe
      rgb = [0, 1, 2].map(c => toLinear(data[i + c] / 255)), y = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
    rgb.forEach((v, c) => { s[c] += k * v / y; }); w += k;
  }
  const share = w / (data.length / 4); // 80 % au plus : garde un peu de la lumière du moment, et corrige moins quand la photo a peu de gris pour juger
  return share < .04 ? null : s.map(v => 1 + (v / w - 1) * .8 * Math.min(1, share / .15));
}

// Yeux rouges : la tache rouge la plus proche du doigt. d : pixels RGBA. Rend { x, y, r } en pixels, ou null si ce n'est pas une pupille.
export function redSpot(d, w, h, tx, ty) {
  const red = i => { const r = d[i * 4], o = Math.max(d[i * 4 + 1], d[i * 4 + 2]); return r > 55 && r - o > r * .42; }, seen = new Uint8Array(w * h); let start = -1, near = (Math.min(w, h) * .3) ** 2;
  for (let i = 0; i < w * h; i++) if (red(i)) { const q = (i % w - tx) ** 2 + ((i / w | 0) - ty) ** 2; if (q < near) { near = q; start = i; } }
  if (start < 0) return null; const todo = [start]; seen[start] = 1; let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
  while (todo.length) { const i = todo.pop(), x = i % w, y = i / w | 0; n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (const [X, Y] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { const j = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && !seen[j] && red(j)) { seen[j] = 1; todo.push(j); } } }
  const W = x1 - x0 + 1, H = y1 - y0 + 1; if (n < 6 || !x0 || !y0 || x1 === w - 1 || y1 === h - 1 || W > 2.5 * H || H > 2.5 * W || n < W * H * .35) return null; // trop petite, coupée par le bord, ou pas ronde : une bouche, un pull
  return { x: (x0 + x1 + 1) / 2, y: (y0 + y1 + 1) / 2, r: Math.max(W, H) / 2 };
}
