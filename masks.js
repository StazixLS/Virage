// Masques et images posés sur la photo par un outil : sujet détouré, baguette, seau, couleurs trouvées par l'IA, morceau effacé.
// Chacun est gardé dans le navigateur : { w, h, n, d } ; n : 1 masque, 3 couleurs, 4 couleurs et opacité ; d : octets, ligne par ligne.
import * as disk from './disk.js';
import { clamp } from './math.js';
const kept = new Map(), shapes = new Map();
export async function keep(m) { const id = disk.newId(); kept.set(id, m); let ok = true; try { await disk.put('m:' + id, m); } catch { ok = false; } return { id, ok }; }
export const get = id => kept.get(id);
export async function load(ids) { let lost = 0; for (const id of new Set(ids)) if (!kept.has(id)) { const m = await disk.get('m:' + id).catch(() => null); m ? kept.set(id, m) : lost++; } return lost; }

// Distance de chaque point au plus proche point voulu (deux passages, à 5 % près).
function distance(on, w, h) {
  const d = Float32Array.from(on, v => (v ? 0 : 1e9)), D = Math.SQRT2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let v = d[i]; if (x) v = Math.min(v, d[i - 1] + 1); if (y) { v = Math.min(v, d[i - w] + 1); if (x) v = Math.min(v, d[i - w - 1] + D); if (x < w - 1) v = Math.min(v, d[i - w + 1] + D); } d[i] = v; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; let v = d[i]; if (x < w - 1) v = Math.min(v, d[i + 1] + 1); if (y < h - 1) { v = Math.min(v, d[i + w] + 1); if (x < w - 1) v = Math.min(v, d[i + w + 1] + D); if (x) v = Math.min(v, d[i + w - 1] + D); } d[i] = v; }
  return d;
}
export function blur(a, w, h, r) { // moyenne glissante, dans les deux sens
  r = Math.round(r); if (r < 1) return a; const t = new Float32Array(a.length), o = new Float32Array(a.length), n = 2 * r + 1;
  for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += a[y * w + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { t[y * w + x] = s / n; s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[clamp(y, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { o[y * w + x] = s / n; s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
  return o;
}
// Marge (points, moins : rétrécit) et douceur du bord. Sans l'une ni l'autre, le bord d'origine est gardé, cheveux compris.
export function grow(a, w, h, margin, soft) {
  let o = a;
  if (margin) { const out = margin > 0, d = distance(Uint8Array.from(a, v => (out ? v > 127 : v < 128)), w, h), g = Math.abs(margin); o = Float32Array.from(a, (v, i) => { const k = 255 * clamp(g + 1 - d[i], 0, 1); return out ? Math.max(v, k) : Math.min(v, 255 - k); }); }
  return soft ? blur(blur(o, w, h, soft), w, h, soft / 2) : o;
}
// Garde seulement le morceau du masque touché en (x, y), ou null si on est tombé à côté.
export function part(a, w, h, x, y) {
  const s = Math.round(y) * w + Math.round(x); if (!(a[s] > 100)) return null; const o = new Uint8Array(a.length), q = [s]; o[s] = a[s];
  while (q.length) { const i = q.pop(), X = i % w; for (const j of [X ? i - 1 : -1, X < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < a.length && !o[j] && a[j] > 24) { o[j] = a[j]; q.push(j); } }
  return o;
}
// Baguette et seau : tout ce qui ressemble au point touché. near : seulement ce qui lui est relié. tol : 0 à 100.
export function flood({ data: d, width: w, height: h }, x, y, tol, near = true) {
  const s = clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1), c = [0, 1, 2].map(k => d[s * 4 + k]), T = (4 + tol * 1.6) ** 2, o = new Uint8Array(w * h);
  const like = i => (d[i * 4] - c[0]) ** 2 * .9 + (d[i * 4 + 1] - c[1]) ** 2 * 1.4 + (d[i * 4 + 2] - c[2]) ** 2 * .7 < T;
  if (!near) for (let i = 0; i < o.length; i++) o[i] = like(i) ? 255 : 0;
  else { const q = [s]; o[s] = 255; while (q.length) { const i = q.pop(), X = i % w; for (const j of [X ? i - 1 : -1, X < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < o.length && !o[j] && like(j)) { o[j] = 255; q.push(j); } } }
  return Uint8Array.from(grow(grow(o, w, h, 1, 0), w, h, 0, 1)); // bouche les petits trous et adoucit l'escalier
}
// Ciel : part du haut de l'image et descend tant que la couleur change doucement. Sans IA, donc sans téléchargement ; null si rien n'y ressemble.
// shortcut: un ciel de nuit, ou vu à travers un feuillage dense, n'est pas pris en entier ; passer à une IA de segmentation si ça gêne.
export function sky({ data: d, width: w, height: h }) {
  const lum = i => .3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2], fits = i => { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], l = lum(i); return l > 60 && !(g > r + 6 && g > b + 6) && (b >= r - 12 || l > 135); };
  const step = (i, j) => Math.max(...[0, 1, 2].map(c => Math.abs(d[i * 4 + c] - d[j * 4 + c]))), pale = i => lum(i) > 165 && d[i * 4 + 2] >= d[i * 4] - 12, calm = j => { const X = j % w; return [X ? j - 1 : j, X < w - 1 ? j + 1 : j, j >= w ? j - w : j, j + w < w * h ? j + w : j].every(i => step(i, j) < 24); }, o = new Uint8Array(w * h), ref = new Float32Array(w * h * 3), q = []; let n = 0; // ref : la couleur moyenne du ciel en chemin, pour qu'un pixel de bord flou n'ouvre pas la porte au visage
  for (let x = 0; x < w; x++) if (fits(x)) { o[x] = 255; q.push(x); for (let c = 0; c < 3; c++) ref[x * 3 + c] = d[x * 4 + c]; }
  if (q.length < w * .15) return null;
  for (; n < q.length; n++) { const i = q[n], X = i % w; for (const j of [X ? i - 1 : -1, X < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < o.length && !o[j] && fits(j) && step(i, j) < (pale(i) && pale(j) ? 34 : 13) && (pale(j) || calm(j) && [0, 1, 2].every(c => Math.abs(d[j * 4 + c] - ref[i * 3 + c]) < 38))) { o[j] = 255; q.push(j); for (let c = 0; c < 3; c++) ref[j * 3 + c] = ref[i * 3 + c] * .95 + d[j * 4 + c] * .05; } }
  return n < w * h * .03 ? null : Uint8Array.from(grow(grow(grow(o, w, h, 4, 0), w, h, -3, 0), w, h, 0, 1)); // bouche les fils et les oiseaux
}
// Colle un masque a (w × h) dans une fenêtre d'un masque plus grand.
export function placeIn(a, w, h, W, H, x0, y0, bw, bh) {
  const o = new Uint8Array(W * H); for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, y0 + bh); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, x0 + bw); x++) o[y * W + x] = a[Math.min(h - 1, Math.floor((y - y0) / bh * h)) * w + clamp(Math.floor((x - x0) / bw * w), 0, w - 1)] ?? 0;
  return o;
}
// Ajoute (add) ou enlève (cut) b à la sélection a, qui garde sa taille.
export function mix(a, b, how) {
  const d = new Uint8Array(a.d.length); for (let y = 0, i = 0; y < a.h; y++) { const r = Math.floor((y + .5) / a.h * b.h) * b.w; for (let x = 0; x < a.w; x++, i++) { const v = b.d[r + Math.floor((x + .5) / a.w * b.w)]; d[i] = how === 'add' ? Math.max(a.d[i], v) : Math.min(a.d[i], 255 - v); } }
  return { w: a.w, h: a.h, n: 1, d };
}
export function shift(m, dx, dy) { // décale la sélection ; ce qui sort de la photo est perdu
  const d = new Uint8Array(m.d.length); for (let y = Math.max(0, dy); y < Math.min(m.h, m.h + dy); y++) { const from = (y - dy) * m.w, a = Math.max(0, -dx), b = Math.min(m.w, m.w - dx); if (b > a) d.set(m.d.subarray(from + a, from + b), y * m.w + a + dx); }
  return { ...m, d };
}
export function bounds(a, w, h) { let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let i = 0; i < a.length; i++) if (a[i] > 127) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h]; }

// Dessin d'un trait « masque » : blanc ou de la couleur du trait, ou avec ses propres couleurs. gr, so : marge et douceur, en millièmes du grand côté.
export function shape(s) {
  const key = [s.m, s.c, s.gr, s.so].join(); if (shapes.has(key)) return shapes.get(key); const m = kept.get(s.m); if (!m) return null; if (shapes.size > 8) shapes.clear();
  const { w, h, n, d } = m, im = new ImageData(w, h), big = Math.max(w, h) / 1000, c = s.c && n === 1 ? [1, 3, 5].map(i => parseInt(s.c.slice(i, i + 2), 16)) : [255, 255, 255];
  if (n === 1) { const a = grow(d, w, h, (s.gr ?? 0) * big, (s.so ?? 0) * big); for (let i = 0; i < w * h; i++) { im.data[i * 4] = c[0]; im.data[i * 4 + 1] = c[1]; im.data[i * 4 + 2] = c[2]; im.data[i * 4 + 3] = a[i]; } }
  else for (let i = 0; i < w * h; i++) for (let k = 0; k < 4; k++) im.data[i * 4 + k] = k < n ? d[i * n + k] : 255;
  const k = document.createElement('canvas'); k.width = w; k.height = h; k.getContext('2d').putImageData(im, 0, 0); shapes.set(key, k); return k;
}
