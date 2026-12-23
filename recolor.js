// Couleurs d'une image grise, sans IA : retrouvées dans les traces qui restent, ou reprises d'un modèle en couleur.
// Résultat au format de masks.js : { w, h, n: 3, d }, une teinte par point à clarté constante. La photo garde sa propre clarté.
import { blur } from './masks.js';
const lin = v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), gam = v => 255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055), f = t => (t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), cube = t => (t > .2069 ? t ** 3 : (t - 16 / 116) / 7.787);
const LIN = Float32Array.from({ length: 256 }, (_, i) => lin(i / 255)), SIDE = 384;

// Image (RGBA, n'importe quelle taille) vers une grille de S points de côté, moyennée en lumière puis passée en Lab.
function grid({ data: d, width: w, height: h }, S = SIDE) {
  const L = new Float32Array(S * S), a = new Float32Array(S * S), b = new Float32Array(S * S);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
    const x0 = Math.floor(x * w / S), x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / S)), y0 = Math.floor(y * h / S), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / S)); let r = 0, g = 0, B = 0, n = 0;
    for (let Y = y0; Y < y1; Y++) for (let X = x0; X < x1; X++) { const k = (Math.min(h - 1, Y) * w + Math.min(w - 1, X)) * 4; r += LIN[d[k]]; g += LIN[d[k + 1]]; B += LIN[d[k + 2]]; n++; }
    r /= n; g /= n; B /= n; const X = f((.4124 * r + .3576 * g + .1805 * B) / .9505), Y = f(.2126 * r + .7152 * g + .0722 * B), Z = f((.0193 * r + .1192 * g + .9505 * B) / 1.089); L[i] = 116 * Y - 16; a[i] = 500 * (X - Y); b[i] = 200 * (Y - Z);
  }
  return { L, a, b, S };
}
// Lisse les couleurs sans passer par-dessus les contours de la photo (filtre guidé par la clarté).
function hug(p, I, S, r, eps) {
  const mul = (u, v) => Float32Array.from(u, (q, i) => q * v[i]), mi = blur(I, S, S, r), mp = blur(p, S, S, r), ii = blur(mul(I, I), S, S, r), ip = blur(mul(I, p), S, S, r), A = new Float32Array(p.length), B = new Float32Array(p.length);
  for (let i = 0; i < p.length; i++) { A[i] = (ip[i] - mi[i] * mp[i]) / (ii[i] - mi[i] * mi[i] + eps); B[i] = mp[i] - A[i] * mi[i]; }
  const a = blur(A, S, S, r), b = blur(B, S, S, r); return Float32Array.from(I, (v, i) => a[i] * v + b[i]);
}
function pack({ a, b, S }) {
  const d = new Uint8Array(3 * S * S), fy = (66 + 16) / 116, Y = cube(fy);
  for (let i = 0; i < S * S; i++) { const X = .9505 * cube(fy + a[i] / 500), Z = 1.089 * cube(fy - b[i] / 200); [3.2406 * X - 1.5372 * Y - .4986 * Z, -.9689 * X + 1.8758 * Y + .0415 * Z, .0557 * X - .204 * Y + 1.057 * Z].forEach((v, k) => { d[i * 3 + k] = Math.max(0, Math.min(255, Math.round(gam(Math.max(0, v))))); }); }
  return { w: S, h: S, n: 3, d };
}
// Enlève le bruit des traces sans baver : chaque point fait la moyenne des voisins de même couleur et de même clarté.
function clean(g) {
  const { S, L } = g, a = blur(g.a, S, S, 1), b = blur(g.b, S, S, 1), top = at(Float32Array.from(a, (v, i) => Math.hypot(v, b[i])), .95), T = 1 / (.35 * top + .05) ** 2, A = new Float32Array(S * S), B = new Float32Array(S * S);
  for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
    let s = 0, u = 0, v = 0; for (let Y = Math.max(0, y - 5); Y <= Math.min(S - 1, y + 5); Y++) for (let X = Math.max(0, x - 5); X <= Math.min(S - 1, x + 5); X++) { const j = Y * S + X, w = 1 / (1 + (((a[i] - a[j]) ** 2 + (b[i] - b[j]) ** 2) * T) ** 2 * 4 + ((L[i] - L[j]) / 9) ** 4); s += w; u += w * g.a[j]; v += w * g.b[j]; }
    A[i] = u / s; B[i] = v / s;
  } g.a = A; g.b = B;
}
const at = (v, q) => Float32Array.from(v).sort()[Math.floor(q * (v.length - 1))];

// Une image « grise » garde souvent un reste de couleur. On l'amplifie. null : vrai noir et blanc, ou virage d'une seule teinte (sépia).
export function traces(im) {
  const g = grid(im); clean(g);
  const c = Float32Array.from(g.a, (v, i) => Math.hypot(v, g.b[i])), top = at(c, .95); if (top < 1.2) return null;
  let ma = 0, mb = 0, n = 0; for (let i = 0; i < c.length; i++) if (c[i] > top * .35) { ma += g.a[i] / c[i]; mb += g.b[i] / c[i]; n++; }
  if (Math.hypot(ma, mb) / n > .93) return null; // tout tire vers la même teinte
  const gain = Math.max(1, 48 / top); for (let i = 0; i < c.length; i++) { const v = c[i] * gain, k = v ? gain * Math.min(1, 62 / v) : 0; g.a[i] *= k; g.b[i] *= k; }
  return pack(g);
}

// Modèle en couleur. Même image : chaque point reprend sa couleur exacte. Autre image : chaque point prend la couleur d'un endroit aussi clair et aussi détaillé.
export function borrow(im, model) {
  const g = grid(im), m = grid(model), n = g.L.length, mean = v => v.reduce((s, q) => s + q, 0) / n, x = mean(g.L), y = mean(m.L); let xy = 0, xx = 1e-6, yy = 1e-6;
  for (let i = 0; i < n; i++) { const p = g.L[i] - x, q = m.L[i] - y; xy += p * q; xx += p * p; yy += q * q; }
  const ratio = im.width / im.height / (model.width / model.height), same = ratio > .97 && ratio < 1.03 && xy / Math.sqrt(xx * yy) > .7;
  if (same) return { ...pack(m), same };
  const S = 128, G = grid(im, S), R = grid(model, S), N = S * S, feel = ({ L }) => { const sorted = Float32Array.from(L).sort(), me = blur(L, S, S, 2), sq = blur(Float32Array.from(L, v => v * v), S, S, 2); return Float32Array.from({ length: 2 * N }, (_, i) => { if (i >= N) return Math.min(1, Math.sqrt(Math.max(0, sq[i - N] - me[i - N] ** 2)) / 20); let lo = 0, hi = N; while (lo < hi) { const k = (lo + hi) >> 1; sorted[k] < L[i] ? lo = k + 1 : hi = k; } return lo / N; }); };
  const u = feel(G), v = feel(R), a = new Float32Array(N), b = new Float32Array(N); // rang de clarté, puis relief autour du point
  for (let i = 0; i < N; i++) { let best = 1e9, k = 0; for (let j = i % 13; j < N; j += 13) { const d = (u[i] - v[j]) ** 2 + .5 * (u[N + i] - v[N + j]) ** 2 + .04 * (((i / S | 0) - (j / S | 0)) / S) ** 2 + .02 * ((i % S - j % S) / S) ** 2; if (d < best) { best = d; k = j; } } a[i] = R.a[k]; b[i] = R.b[k]; }
  const up = p => Float32Array.from({ length: n }, (_, i) => p[Math.floor((i / g.S | 0) * S / g.S) * S + Math.floor(i % g.S * S / g.S)]); return { ...pack({ a: hug(up(a), g.L, g.S, 9, 20), b: hug(up(b), g.L, g.S, 9, 20), S: g.S }), same };
}
