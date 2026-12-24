// Scanner un document : trouver la feuille, la remettre à plat, nettoyer le papier. Calcul pur, sans page : test.mjs s'en sert aussi.
// Coins : [[x, y] × 4], de 0 à 1, dans l'ordre haut gauche, haut droite, bas droite, bas gauche.
export const EDGE = [[.05, .05], [.95, .05], [.95, .95], [.05, .95]];
const area = c => Math.abs(c.reduce((n, [x, y], i) => { const [u, v] = c[(i + 1) % 4]; return n + x * v - u * y; }, 0)) / 2;
export const convex = c => { const s = c.map(([x, y], i) => { const [u, v] = c[(i + 1) % 4], [a, b] = c[(i + 2) % 4]; return (u - x) * (b - v) - (v - y) * (a - u); }); return s.every(v => v > 1e-4); };

// Une feuille est claire et peu colorée : on garde la plus grande tache claire, puis ses quatre points extrêmes. null si rien ne ressemble à une feuille.
// shortcut: une feuille blanche sur une table blanche n'est pas trouvée, les coins se placent alors à la main.
export function findPage({ data, width: W, height: H }) {
  const n = W * H, g = new Uint8Array(n), hist = new Uint32Array(256); for (let i = 0; i < n; i++) hist[g[i] = Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])]++;
  let cut = 128, best = 0, w0 = 0, s0 = 0; const sum = hist.reduce((a, v, i) => a + v * i, 0); for (let t = 0; t < 255; t++) { w0 += hist[t]; s0 += t * hist[t]; if (!w0 || w0 === n) continue; const d = s0 / w0 - (sum - s0) / (n - w0), v = w0 * (n - w0) * d * d; if (v > best) { best = v; cut = t; } } // seuil d'Otsu
  const seen = new Uint8Array(n), queue = new Int32Array(n); let page = null;
  for (let i = 0; i < n; i++) if (g[i] > cut && !seen[i]) {
    let head = 0, tail = 0; queue[tail++] = i; seen[i] = 1; const c = [[Infinity], [-Infinity], [-Infinity], [Infinity]];
    while (head < tail) { const p = queue[head++], x = p % W, y = p / W | 0, s = x + y, d = x - y; if (s < c[0][0]) c[0] = [s, x, y]; if (d > c[1][0]) c[1] = [d, x, y]; if (s > c[2][0]) c[2] = [s, x, y]; if (d < c[3][0]) c[3] = [d, x, y];
      for (const q of [x && p - 1, x < W - 1 && p + 1, y && p - W, y < H - 1 && p + W]) if (q !== false && q !== 0 && !seen[q] && g[q] > cut) { seen[q] = 1; queue[tail++] = q; } }
    if (tail > (page?.size ?? 0)) page = { size: tail, c: c.map(q => [(q[1] + .5) / W, (q[2] + .5) / H]) };
  }
  if (!page) return null; const a = area(page.c); return a > .12 && convex(page.c) && page.size / n > a * .6 ? page.c : null;
}
// Passe d'un point de la feuille (0 à 1) à un point de la photo (0 à 1).
export function warp([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx = x1 - x2, dy = y1 - y2, ex = x3 - x2, ey = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, k = dx * ey - ex * dy, g = (sx * ey - ex * sy) / k, h = (dx * sy - sx * dy) / k;
  return (u, v) => { const w = g * u + h * v + 1; return [((x1 - x0 + g * x1) * u + (x3 - x0 + h * x3) * v + x0) / w, ((y1 - y0 + g * y1) * u + (y3 - y0 + h * y3) * v + y0) / w]; };
}
// Taille de la feuille à plat, max pour le grand côté. Proche d'un A4, on prend exactement un A4 : vue de biais, une feuille paraît toujours un peu plus courte.
export function sizeOf(c, W, H, max) {
  const d = (a, b) => Math.hypot((c[a][0] - c[b][0]) * W, (c[a][1] - c[b][1]) * H); let w = Math.max(d(0, 1), d(3, 2)), h = Math.max(d(0, 3), d(1, 2)); const r = Math.max(w, h) / Math.min(w, h);
  const a4 = Math.abs(r / Math.SQRT2 - 1) < .14; if (a4) w > h ? h = w / Math.SQRT2 : w = h / Math.SQRT2; const k = a4 ? max / Math.max(w, h) : Math.min(1, max / Math.max(w, h)); // un A4 prend toujours toute la place : avec max = 3508, le PDF fait un vrai A4
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}
export function flatten({ data, width: W, height: H }, c, w, h) {
  const f = warp(c), out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
    const [u, v] = f((x + .5) / w, (y + .5) / h), X = Math.min(W - 1.001, Math.max(0, u * W - .5)), Y = Math.min(H - 1.001, Math.max(0, v * H - .5)), i = X | 0, j = Y | 0, a = X - i, b = Y - j, p = (j * W + i) * 4, q = p + W * 4;
    for (let k = 0; k < 3; k++) out[o + k] = (data[p + k] * (1 - a) + data[p + 4 + k] * a) * (1 - b) + (data[q + k] * (1 - a) + data[q + 4 + k] * a) * b; out[o + 3] = 255;
  }
  return { data: out, width: w, height: h };
}
// Nettoie sur place. 'color' : papier blanc, ombres effacées, couleurs gardées. 'ink' : la même chose, en noir et blanc.
export function clean({ data, width: W, height: H }, mode) {
  const cell = Math.max(8, Math.round(Math.max(W, H) / 48)), gw = Math.ceil(W / cell), gh = Math.ceil(H / cell), paper = [0, 1, 2].map(() => new Float32Array(gw * gh)), hist = new Uint32Array(256);
  for (let k = 0; k < 3; k++) for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { hist.fill(0); let n = 0; for (let y = j * cell; y < Math.min(H, (j + 1) * cell); y += 2) for (let x = i * cell; x < Math.min(W, (i + 1) * cell); x += 2) { hist[data[(y * W + x) * 4 + k]]++; n++; } let t = 255; for (let left = n * .15; t > 0 && (left -= hist[t]) > 0;) t--; paper[k][j * gw + i] = t; } // le papier de chaque case : ses points les plus clairs
  const near = (src, r, f) => src.map((_, i) => { const x = i % gw, y = i / gw | 0, l = []; for (let v = Math.max(0, y - r); v <= Math.min(gh - 1, y + r); v++) for (let u = Math.max(0, x - r); u <= Math.min(gw - 1, x + r); u++) l.push(src[v * gw + u]); return f(l); });
  const wide = paper.map(p => near(p, 3, l => l.sort((a, b) => a - b)[Math.floor(l.length * .8)])), inky = paper[0].map((_, i) => (paper.some((p, k) => p[i] < wide[k][i] * .62) ? 1 : 0)); // une case pleine d'encre ou de couleur prend le papier d'à côté ; les autres gardent le leur, sinon une ombre laisse une trace
  paper.forEach((p, k) => { const q = near(p.map((v, i) => (inky[i] ? wide[k][i] : v)), 1, l => l.reduce((a, b) => a + b) / l.length); p.set(q); });
  const ramp = Uint8ClampedArray.from({ length: 1024 }, (_, i) => { const t = i / 1023; if (mode !== 'ink') return 255 * Math.max(0, t * 1.22 - .16); const v = Math.min(1, Math.max(0, (t * 1.25 - .28) / .72)); return 255 * v * v * (3 - 2 * v); }); // couleur : contraste doux, pour ne pas dénaturer une signature ou un logo
  for (let y = 0; y < H; y++) { const v = Math.min(gh - 1.001, Math.max(0, (y + .5) / cell - .5)), j = v | 0, b = v - j, J = Math.min(gh - 1, j + 1);
    for (let x = 0; x < W; x++) { const u = Math.min(gw - 1.001, Math.max(0, (x + .5) / cell - .5)), i = Math.max(0, u | 0), a = Math.max(0, u - i), I = Math.min(gw - 1, i + 1), o = (y * W + x) * 4; let s = 0;
      for (let k = 0; k < 3; k++) { const p = paper[k], back = Math.max(24, (p[j * gw + i] * (1 - a) + p[j * gw + I] * a) * (1 - b) + (p[J * gw + i] * (1 - a) + p[J * gw + I] * a) * b), t = Math.min(1, data[o + k] / back); if (mode === 'ink') s += t * [.3, .59, .11][k]; else data[o + k] = ramp[t * 1023 | 0]; }
      if (mode === 'ink') data[o] = data[o + 1] = data[o + 2] = ramp[s * 1023 | 0]; } }
}
