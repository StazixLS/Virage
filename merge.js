// Fusion de plusieurs photos de la même scène, prises à la suite. Calcul pur : tourne dans merge.worker.js et dans les tests.
// Une photo : { data: RGBA, w, h }. `at` : passage du repère de la première vers une autre, { a, b, x, y } avec X = a·x − b·y + x0, Y = b·x + a·y + y0.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function box(src, w, h, r) { // flou carré, en deux passes
  const out = new Float32Array(w * h), mid = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0, n = 0; for (let x = -r; x < w; x++) { if (x + r < w) { s += src[y * w + x + r]; n++; } if (x - r > 0) { s -= src[y * w + x - r - 1]; n--; } if (x >= 0) mid[y * w + x] = s / n; } }
  for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = -r; y < h; y++) { if (y + r < h) { s += mid[(y + r) * w + x]; n++; } if (y - r > 0) { s -= mid[(y - r - 1) * w + x]; n--; } if (y >= 0) out[y * w + x] = s / n; } }
  return out;
}
// Les détails seuls, à force égale : deux photos plus ou moins claires de la même scène donnent presque la même image.
function detail({ data, w, h }) {
  const g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = .3 * data[i * 4] + .59 * data[i * 4 + 1] + .11 * data[i * 4 + 2];
  const b = box(g, w, h, 6); for (let i = 0; i < g.length; i++) g[i] -= b[i]; const e = box(g.map(Math.abs), w, h, 12);
  for (let i = 0; i < g.length; i++) g[i] = clamp(g[i] / (e[i] + 1.5), -2, 2); return { g, w, h };
}
const half = ({ data, w, h }) => { const W = w >> 1, H = h >> 1, out = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 4; k++) { const i = (y * 2 * w + x * 2) * 4 + k; out[(y * W + x) * 4 + k] = (data[i] + data[i + 4] + data[i + w * 4] + data[i + w * 4 + 4]) / 4; } return { data: out, w: W, h: H }; };
// Écart moyen entre un morceau de A et B décalé de (dx, dy).
function gap(A, B, x0, y0, x1, y1, dx, dy, step) {
  let s = 0, n = 0; for (let y = Math.max(y0, -dy); y < Math.min(y1, B.h - dy); y += step) for (let x = Math.max(x0, -dx); x < Math.min(x1, B.w - dx); x += step) { s += Math.abs(A.g[y * A.w + x] - B.g[(y + dy) * B.w + x + dx]); n++; }
  return n > (x1 - x0) * (y1 - y0) / step / step / 4 ? s / n : 9;
}
function best(A, B, area, [cx, cy], r, step) { let m = 9, all = 0, n = 0, at = [cx, cy]; for (let dy = cy - r; dy <= cy + r; dy++) for (let dx = cx - r; dx <= cx + r; dx++) { const v = gap(A, B, ...area, dx, dy, step); if (v === 9) continue; all += v; n++; if (v < m) { m = v; at = [dx, dy]; } } return { at, sure: n ? 1 - m / (all / n) : 0 }; }
const vertex = (a, b, c) => { const d = a - 2 * b + c; return d > 1e-6 ? clamp((a - c) / 2 / d, -.5, .5) : 0; };

// Décalage, rotation et échelle entre deux petites versions (environ 1400 px) de même taille.
export function align(A, B) {
  const as = [detail(A)], bs = [detail(B)]; let p = A, q = B; while (Math.max(p.w, p.h) > 120) { p = half(p); q = half(q); as.push(detail(p)); bs.push(detail(q)); }
  let d = [0, 0]; for (let i = as.length - 1; i >= 0; i--) { const a = as[i], top = i === as.length - 1; d = best(a, bs[i], [0, 0, a.w, a.h], d.map(v => v * 2), top ? Math.round(Math.max(a.w, a.h) * .14) : 2, Math.max(1, Math.round(a.w / 300))).at; }
  const lv = Math.min(1, as.length - 1), a = as[lv], b = bs[lv], [f, g] = [as[0], bs[0]], k = 2 ** lv, pts = [], nx = 4, ny = 3; // douze morceaux, chacun affiné seul
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cut = (z, s) => [Math.round(i * z.w / nx), Math.round(j * z.h / ny), Math.round((i + 1) * z.w / nx), Math.round((j + 1) * z.h / ny)], r1 = best(a, b, cut(a), d.map(v => Math.round(v / k)), 9, 2); if (r1.sure < .06) continue; // ciel uni : rien à suivre
    const area = cut(f), r2 = best(f, g, area, r1.at.map(v => v * k), 2, 2), [x, y] = r2.at, v = (u, w) => gap(f, g, ...area, x + u, y + w, 1), m = v(0, 0);
    pts.push([(area[0] + area[2]) / 2, (area[1] + area[3]) / 2, x + vertex(v(-1, 0), m, v(1, 0)), y + vertex(v(0, -1), m, v(0, 1))]);
  }
  let keep = pts, T = { a: 1, b: 0, x: d[0], y: d[1] };
  for (let turn = 0; turn < 3 && keep.length > 2; turn++) { // moindres carrés, puis sans les morceaux qui bougent tout seuls
    const n = keep.length, mx = keep.reduce((s, q) => s + q[0], 0) / n, my = keep.reduce((s, q) => s + q[1], 0) / n, ux = keep.reduce((s, q) => s + q[0] + q[2], 0) / n, uy = keep.reduce((s, q) => s + q[1] + q[3], 0) / n; let c = 0, s = 0, z = 0;
    for (const [x, y, dx, dy] of keep) { const px = x - mx, py = y - my, qx = x + dx - ux, qy = y + dy - uy; c += px * qx + py * qy; s += px * qy - py * qx; z += px * px + py * py; }
    const A1 = c / z, B1 = s / z; T = { a: A1, b: B1, x: ux - A1 * mx + B1 * my, y: uy - B1 * mx - A1 * my };
    const off = q => Math.hypot(T.a * q[0] - T.b * q[1] + T.x - q[0] - q[2], T.b * q[0] + T.a * q[1] + T.y - q[1] - q[3]), l = keep.map(off).sort((p, q) => p - q), lim = Math.max(.7, 2.5 * l[n >> 1]), next = keep.filter(q => off(q) <= lim); if (next.length === n) break; keep = next;
  }
  if (Math.abs(T.a - 1) > .08 || Math.abs(T.b) > .12) T = { a: 1, b: 0, x: d[0], y: d[1] }; // invraisemblable pour une rafale
  return T;
}

// Point par point. list : les pixels RGBA de la même zone dans chaque photo ; la première sert de repère. alpha 0 : hors de la photo.
export function stackPixels(kind, list, out) {
  const n = list.length, first = list[0], v = new Float32Array(n);
  for (let i = 0; i < first.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const o = i + c; let m = 0, s = 0, t = 0;
      if (kind === 'people') { for (const d of list) if (d[i + 3] > 250) { let j = m++; const u = d[o]; while (j && v[j - 1] > u) { v[j] = v[j - 1]; j--; } v[j] = u; } t = m & 1 ? v[m >> 1] : (v[m / 2 - 1] + v[m / 2]) / 2; } // la valeur du milieu : ce qui ne passe qu'une fois disparaît
      else if (kind === 'light') { for (const d of list) if (d[i + 3] > 250 && d[o] > t) t = d[o]; }
      else { for (const d of list) if (d[i + 3] > 250) { const far = (d[o] - first[o]) / 20, w = kind === 'clean' ? Math.exp(-far * far) : 1; s += w * d[o]; m += w; } t = s / m; } // « clean » : ce qui a bougé compte à peine, pas de fantôme
      out[o] = t + .5;
    }
    out[i + 3] = 255;
  }
  return out;
}

const HALF = [1, 4, 6, 4, 1];
function shrink(p, w, h) { // moitié, avec un flou qui évite les marches
  const W = (w + 1) >> 1, H = (h + 1) >> 1, m = new Float32Array(W * h), o = new Float32Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = -2; k < 3; k++) s += HALF[k + 2] * p[y * w + clamp(2 * x + k, 0, w - 1)]; m[y * W + x] = s / 16; }
  for (let y = 0; y < H; y++) for (let k = -2; k < 3; k++) { const r = clamp(2 * y + k, 0, h - 1) * W, f = HALF[k + 2] / 16; for (let x = 0; x < W; x++) o[y * W + x] += f * m[r + x]; }
  return o;
}
function grow(p, W, H, w, h, f) { // retour à la taille du dessus : f(indice, valeur)
  const row = new Float32Array(W); for (let y = 0; y < h; y++) { const j = Math.min(y >> 1, H - 1), j2 = Math.min(j + (y & 1), H - 1); for (let x = 0; x < W; x++) row[x] = (p[j * W + x] + p[j2 * W + x]) / 2; for (let x = 0; x < w; x++) { const i = Math.min(x >> 1, W - 1), i2 = Math.min(i + (x & 1), W - 1); f(y * w + x, (row[i] + row[i2]) / 2); } }
}
// Fusion par étages de détail (Mertens, Kautz, Van Reeth 2007) : chaque photo donne ses meilleures zones, sans couture. next(i) rend les pixels alignés.
export async function blend(kind, count, w, h, next, out) {
  const dims = [[w, h]]; while (Math.min(...dims.at(-1)) > 8) dims.push(dims.at(-1).map(v => (v + 1) >> 1)); const deep = dims.length, zeros = () => dims.map(([a, b]) => new Float32Array(a * b)), sum = [zeros(), zeros(), zeros()], all = zeros();
  for (let i = 0; i < count; i++) {
    const d = await next(i), g = new Float32Array(w * h); let W = new Float32Array(w * h); for (let p = 0, q = 0; p < g.length; p++, q += 4) g[p] = (.3 * d[q] + .59 * d[q + 1] + .11 * d[q + 2]) / 255;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = y * w + x; W[p] = Math.abs(4 * g[p] - g[y * w + Math.max(0, x - 1)] - g[y * w + Math.min(w - 1, x + 1)] - g[Math.max(0, y - 1) * w + x] - g[Math.min(h - 1, y + 1) * w + x]); }
    if (kind === 'focus') { W = box(W, w, h, Math.max(2, Math.round(Math.max(w, h) / 300))); for (let p = 0; p < W.length; p++) W[p] = (W[p] * 40) ** 4 + 1e-9; }
    else for (let p = 0, q = 0; p < W.length; p++, q += 4) { const r = d[q] / 255, v = d[q + 1] / 255, b = d[q + 2] / 255, m = (r + v + b) / 3, sat = Math.sqrt(((r - m) ** 2 + (v - m) ** 2 + (b - m) ** 2) / 3), ok = u => Math.exp(-((u - .5) ** 2) / .08); W[p] = (W[p] + .02) * (sat + .05) * ok(r) * ok(v) * ok(b) + 1e-9; }
    for (let p = 0; p < W.length; p++) if (d[p * 4 + 3] < 250) W[p] = 0;
    const ws = [W]; for (let l = 1; l < deep; l++) ws.push(shrink(ws[l - 1], ...dims[l - 1])); ws.forEach((q, l) => { const s = all[l]; for (let p = 0; p < q.length; p++) s[p] += q[p]; });
    for (let c = 0; c < 3; c++) { let p = new Float32Array(w * h); for (let q = 0; q < p.length; q++) p[q] = d[q * 4 + c]; for (let l = 0; l < deep; l++) { const s = sum[c][l], q = ws[l]; let up = null; if (l < deep - 1) { up = shrink(p, ...dims[l]); grow(up, ...dims[l + 1], ...dims[l], (k, v) => { p[k] -= v; }); } for (let k = 0; k < p.length; k++) s[k] += p[k] * q[k]; p = up; } }
  }
  for (let c = 0; c < 3; c++) { let p = null; for (let l = deep - 1; l >= 0; l--) { const s = sum[c][l], q = all[l]; for (let k = 0; k < s.length; k++) s[k] /= q[k] || 1; if (p) grow(p, ...dims[l + 1], ...dims[l], (k, v) => { s[k] += v; }); p = s; } for (let k = 0; k < p.length; k++) out[k * 4 + c] = p[k]; }
  for (let k = 3; k < out.length; k += 4) out[k] = 255; return out;
}
