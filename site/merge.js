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

// Suit nx × ny morceaux de la zone commune, chacun affiné seul, autour du décalage d : [x, y, dx, dy].
function follow(as, bs, d, [x0, y0, x1, y1], nx, ny) {
  const lv = Math.min(1, as.length - 1), a = as[lv], b = bs[lv], [f, g] = [as[0], bs[0]], k = 2 ** lv, pts = []; // douze morceaux, chacun affiné seul
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const cut = z => [i, j, i + 1, j + 1].map((n, q) => Math.round((q & 1 ? y0 + (y1 - y0) * n / ny : x0 + (x1 - x0) * n / nx) * (q & 1 ? z.h / f.h : z.w / f.w))), r1 = best(a, b, cut(a), d.map(v => Math.round(v / k)), 9, 2); if (r1.sure < .06) continue; // ciel uni : rien à suivre
    const area = cut(f), r2 = best(f, g, area, r1.at.map(v => v * k), 2, 2), [x, y] = r2.at, v = (u, w) => gap(f, g, ...area, x + u, y + w, 1), m = v(0, 0);
    pts.push([(area[0] + area[2]) / 2, (area[1] + area[3]) / 2, x + vertex(v(-1, 0), m, v(1, 0)), y + vertex(v(0, -1), m, v(0, 1))]);
  }
  return pts;
}
// Décalage, rotation et échelle entre deux petites versions (environ 1400 px) de même taille.
export function align(A, B) {
  const as = [detail(A)], bs = [detail(B)]; let p = A, q = B; while (Math.max(p.w, p.h) > 120) { p = half(p); q = half(q); as.push(detail(p)); bs.push(detail(q)); }
  let d = [0, 0]; for (let i = as.length - 1; i >= 0; i--) { const a = as[i], top = i === as.length - 1; d = best(a, bs[i], [0, 0, a.w, a.h], d.map(v => v * 2), top ? Math.round(Math.max(a.w, a.h) * .14) : 2, Math.max(1, Math.round(a.w / 300))).at; }
  const pts = follow(as, bs, d, [0, 0, A.w, A.h], 4, 3);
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

// ---------- Panorama : des photos prises en tournant sur place, posées sur un cylindre ----------
// Déroule une photo de focale f (en pixels) sur le cylindre et garde le rectangle plein.
function unroll({ data, w, h }, f) {
  const half = Math.atan(w / 2 / f), W = Math.floor(2 * f * half), H = Math.floor(h * Math.cos(half)), out = new Uint8ClampedArray(W * H * 4);
  for (let x = 0; x < W; x++) { const t = (x + .5 - W / 2) / f, sx = clamp(f * Math.tan(t) + w / 2 - .5, 0, w - 1.001), i = sx | 0, u = sx - i, k = 1 / Math.cos(t); for (let y = 0; y < H; y++) { const sy = clamp((y + .5 - H / 2) * k + h / 2 - .5, 0, h - 1.001), j = sy | 0, v = sy - j, q = (j * w + i) * 4, o = (y * W + x) * 4; for (let c = 0; c < 3; c++) out[o + c] = (data[q + c] * (1 - u) + data[q + 4 + c] * u) * (1 - v) + (data[q + w * 4 + c] * (1 - u) + data[q + w * 4 + 4 + c] * u) * v; out[o + 3] = 255; } }
  return { data: out, w: W, h: H };
}
const levels = (p, min) => { const l = [detail(p)]; while (Math.max(p.w, p.h) > min) { p = half(p); l.push(detail(p)); } return l; };
// Ressemblance (corrélation) de A et de B décalé de (dx, dy), sur leur partie commune.
function alike(A, B, dx, dy, step) {
  let ab = 0, aa = 0, bb = 0, n = 0; for (let y = Math.max(0, -dy); y < Math.min(A.h, B.h - dy); y += step) for (let x = Math.max(0, -dx); x < Math.min(A.w, B.w - dx); x += step) { const p = A.g[y * A.w + x], q = B.g[(y + dy) * B.w + x + dx]; ab += p * q; aa += p * p; bb += q * q; n++; }
  return { c: ab / Math.sqrt(aa * bb + 1e-9), n: n * step * step };
}
function meet(A, B) { // où B se raccorde à A, sans rien savoir de l'ordre des photos
  let top = { z: 0 }; const look = (dx, dy, step) => { const { c, n } = alike(A, B, dx, dy, step), z = c * Math.sqrt(n); if (n > A.w * A.h * .1 && z > top.z) top = { z, c, dx, dy }; }, X = Math.round(A.w * .88), Y = Math.round(A.h * .22);
  for (let dy = -Y; dy <= Y; dy += 2) for (let dx = -X; dx <= X; dx += 2) look(dx, dy, 3); if (!top.z) return top; const { dx, dy } = top; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) look(dx + u, dy + v, 1); return top;
}
const common = (A, B, [dx, dy]) => [Math.max(0, -dx), Math.max(0, -dy), Math.min(A.w, B.w - dx), Math.min(A.h, B.h - dy)];
function join(as, bs, d) { // du décalage grossier (étage le plus petit) aux points communs
  for (let i = as.length - 1; i >= 0; i--) { if (i < as.length - 1) d = d.map(v => v * 2); d = best(as[i], bs[i], common(as[i], bs[i], d), d, i === as.length - 1 ? 4 : 2, Math.max(1, Math.round(as[i].w / 300))).at; }
  return { d, pts: follow(as, bs, d, common(as[0], bs[0], d), 5, 5) };
}
// Rotations : tableaux de 9, ligne par ligne. Une photo prise en tournant sur place n'est qu'une rotation de l'appareil.
const spin = (R, [x, y, z]) => [R[0] * x + R[1] * y + R[2] * z, R[3] * x + R[4] * y + R[5] * z, R[6] * x + R[7] * y + R[8] * z], flip = R => [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]], times = (A, B) => { const c = [0, 1, 2].map(j => spin(A, [B[j], B[j + 3], B[j + 6]])); return [0, 1, 2].flatMap(i => c.map(v => v[i])); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = v => { const n = Math.hypot(...v) || 1; return v.map(q => q / n); }, SAME = [1, 0, 0, 0, 1, 0, 0, 0, 1];
function around(w) { const t = Math.hypot(...w); if (t < 1e-9) return SAME; const [x, y, z] = w.map(v => v / t), c = Math.cos(t), s = Math.sin(t), k = 1 - c; return [c + x * x * k, x * y * k - z * s, x * z * k + y * s, y * x * k + z * s, c + y * y * k, y * z * k - x * s, z * x * k - y * s, z * y * k + x * s, c + z * z * k]; }
function turn(pairs, R = SAME) { // la rotation qui envoie chaque b sur son a, par petits pas
  for (let n = 0; n < 8; n++) { const M = [1e-9, 0, 0, 0, 1e-9, 0, 0, 0, 1e-9], v = [0, 0, 0]; for (const [a, b] of pairs) { const p = spin(R, b), c = cross(p, a); for (let i = 0; i < 3; i++) { v[i] += c[i]; for (let j = 0; j < 3; j++) M[i * 3 + j] += (i === j) - p[i] * p[j]; } }
    const [A, B, C] = [M.slice(0, 3), M.slice(3, 6), M.slice(6)], D = dot(A, cross(B, C)); if (!(Math.abs(D) > 1e-15)) break; const w = [dot(v, cross(B, C)) / D, dot(A, cross(v, C)) / D, dot(A, cross(B, v)) / D]; R = times(around(w), R); if (Math.hypot(...w) < 1e-7) break; } // M est symétrique : règle de Cramer
  return R;
}
const ray = (p, f) => unit([p[0], p[1], f]);
function relate(pts, f, R = SAME, cap = .025) { // points communs → rotation de la seconde photo vers la première. Les points qui ne suivent pas (passants, vagues) sont écartés.
  let keep = pts, err = 1, mean = 1; const off = q => { const a = ray(q[0], f), b = spin(R, ray(q[1], f)); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * f; }; if (R !== SAME) keep = pts.filter(q => off(q) < cap);
  for (let n = 0; n < 5; n++) { R = turn(keep.map(([a, b]) => [ray(a, f), ray(b, f)]), R); const l = pts.map(off).sort((a, b) => a - b); err = l[l.length >> 1]; mean = l.reduce((s, v) => s + Math.min(v, .012), 0) / l.length; const lim = clamp(2.5 * err, .0015, cap); keep = pts.filter(q => off(q) <= lim); }
  return { R, n: keep.length, err, mean, keep };
}

// Cherche l'ordre des photos, la focale et l'angle de chacune. pics : petites versions de même taille (environ 1200 px). Rend aussi le plus grand rectangle sans vide.
export function panorama(pics) {
  const { w, h } = pics[0], long = Math.max(w, h), N = pics.length, tiny = pics.map(p => { while (Math.max(p.w, p.h) > 700) p = half(p); return p; }), k = tiny[0].w / w, L = Math.max(tiny[0].w, tiny[0].h), apart = l => { throw Object.assign(new Error('apart'), { apart: l }); };
  const flat = (pts, A, B, g, s) => pts.map(([x, y, dx, dy]) => [[x - A.w / 2, y - A.h / 2], [x + dx - B.w / 2, y + dy - B.h / 2]].map(([X, Y]) => [g * Math.tan(X / g) / s, Y / Math.cos(X / g) / s])); // du cylindre à la photo, en parts du grand côté
  const wide = [.85, 3].map(t => [t * L, tiny.map(p => levels(unroll(p, t * L), 180))]), pairs = []; for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) for (const [g, l] of wide) { const m = meet(l[i].at(-1), l[j].at(-1)); if (m.c > .2) pairs.push({ i, j, g, l, ...m }); } // grand-angle ou zoom : deux essais
  const group = pics.map((_, i) => i), links = []; // les raccords les plus sûrs d'abord, sans boucle
  for (const p of pairs.sort((a, b) => b.z - a.z)) { if (group[p.i] === group[p.j]) continue; const A = p.l[p.i], B = p.l[p.j], q = join(A, B, [p.dx, p.dy]); p.d = q.d; p.pts = flat(q.pts, A[0], B[0], p.g, L); if (p.pts.length < 6) continue; const T = relate(p.pts, p.g / L); if (T.n < Math.max(5, p.pts.length * .5) || T.err > .01) continue; links.push(p); const g = group[p.j]; group.forEach((v, i) => { if (v === g) group[i] = group[p.i]; }); }
  if (new Set(group).size > 1) { const size = g => group.filter(q => q === g).length, main = group.reduce((a, b) => (size(b) > size(a) ? b : a)); apart(size(main) > 1 ? group.flatMap((g, i) => (g === main ? [] : [i])) : []); }
  // La bonne focale est celle où toutes les rotations tombent juste. Mêmes points, donc essais presque gratuits.
  const focal = (a, b, step) => { const t = []; for (let f = a; f <= b; f *= step) t.push([f, links.reduce((s, p) => s + relate(p.pts, f).mean, 0)]); return t.reduce((p, q) => (q[1] < p[1] ? q : p))[0]; }, search = () => { const f = focal(.4, 5, 1.08); return focal(f / 1.08, f * 1.081, 1.01); };
  let f = search(), full, deep; for (let n = 0; n < 2; n++) { // points repris en plus grand avec la bonne focale, puis focale affinée
    full = pics.map(p => unroll(p, f * long)); deep = full.map(p => levels(p, 180)); for (const p of links) { const q = 2 ** (deep[p.i].length - 1), { R, keep: good } = relate(p.pts, f, p.T?.R), to = ([x, y]) => [f * Math.atan(x / f), y / Math.hypot(1, x / f)], mean = i => good.reduce((s, [a, b]) => s + to(b)[i] - to(a)[i], 0) / (good.length || 1), T = join(deep[p.i], deep[p.j], [0, 1].map(i => Math.round(mean(i) * long / q))); p.pts = flat(T.pts, full[p.i], full[p.j], f * long, long); p.d = T.d; p.T = relate(p.pts, f, R, .006); if (p.T.n < 5) apart([]); }
    if (!n) f = search();
  }
  const next = pics.map(() => []);
  for (const p of links) { const [x0, y0, x1, y1] = common(full[p.i], full[p.j], p.d), a = [1, 1, 1], b = [1, 1, 1]; for (let y = y0; y < y1; y += 3) for (let x = x0; x < x1; x += 3) { const u = (y * full[p.i].w + x) * 4, v = ((y + p.d[1]) * full[p.j].w + x + p.d[0]) * 4, A = full[p.i].data, B = full[p.j].data; if (Math.max(A[u], A[u + 1], A[u + 2], B[v], B[v + 1], B[v + 2]) < 248) for (let c = 0; c < 3; c++) { a[c] += A[u + c]; b[c] += B[v + c]; } }
    const g = a.map((v, c) => clamp(v / b[c], .4, 2.5)); next[p.i].push([p.j, p.T.R, g]); next[p.j].push([p.i, flip(p.T.R), g.map(v => 1 / v)]); }
  const walk = r => { const at = [], gain = [], deepth = []; at[r] = SAME; gain[r] = [1, 1, 1]; deepth[r] = 0; const todo = [r]; while (todo.length) { const i = todo.shift(); for (const [j, T, g] of next[i]) if (!at[j]) { at[j] = times(at[i], T); gain[j] = gain[i].map((v, c) => v * g[c]); deepth[j] = deepth[i] + 1; todo.push(j); } } return { at, gain, far: Math.max(...deepth) }; };
  let { at, gain } = pics.map((_, i) => walk(i)).reduce((a, b) => (b.far < a.far ? b : a)); // photo de repère : celle du milieu
  const mid = [0, 1, 2].map(c => Math.exp(gain.reduce((s, g) => s + Math.log(g[c]), 0) / N)); gain = gain.map(g => g.map((v, c) => v / mid[c]));
  // Remettre droit : les bords bas des photos sont à peu près horizontaux, donc la verticale est perpendiculaire à tous. Avec peu d'angle, on suit surtout la verticale moyenne des photos.
  const sum = v => unit(at.reduce((s, R) => { const q = spin(R, v); return s.map((n, i) => n + q[i]); }, [0, 0, 0])), Y = sum([0, 1, 0]); let down = Y; for (let n = 0; n < 200; n++) { const v = [0, 1, 2].map(i => down[i] * 1.2 + .03 * Y[i] * dot(Y, down) - at.reduce((s, R) => s + R[i * 3] * (R[0] * down[0] + R[3] * down[1] + R[6] * down[2]), 0) / N); down = unit(v); }
  const ahead = sum([0, 0, 1]), side = unit(cross(down, ahead)), Q = [...side, ...down, ...cross(side, down)]; at = at.map(R => times(Q, R));
  const F = f * long, plan = { f: F, w, h, at, gain, back: at.map(flip) }, edge = at.flatMap(R => Array.from({ length: 21 }, (_, i) => i / 20 - .5).flatMap(t => [[t * w, -h / 2], [t * w, h / 2], [-w / 2, t * h], [w / 2, t * h]]).map(p => { const [x, y, z] = spin(R, [...p, F]); return [F * Math.atan2(x, z), F * y / Math.hypot(x, z)]; })), xs = edge.map(q => q[0]), ys = edge.map(q => q[1]), X0 = Math.min(...xs), Y0 = Math.min(...ys), cell = Math.max(Math.max(...xs) - X0, Math.max(...ys) - Y0) / 600, gw = Math.ceil((Math.max(...xs) - X0) / cell), gh = Math.ceil((Math.max(...ys) - Y0) / cell);
  let r = [0, 0, 0, 0], area = 0; const tall = new Int32Array(gw + 1), hit = [0, 0, 0]; // plus grand rectangle entièrement couvert
  for (let y = 0; y < gh; y++) { for (let x = 0; x < gw; x++) { const t = (X0 + (x + .5) * cell) / F, d = [Math.sin(t), (Y0 + (y + .5) * cell) / F, Math.cos(t)]; tall[x] = at.some((_, i) => place(plan, i, d, hit) > cell) ? tall[x] + 1 : 0; } const st = []; for (let x = 0; x <= gw; x++) { while (st.length && tall[st.at(-1)] >= tall[x]) { const t = tall[st.pop()], l = st.length ? st.at(-1) + 1 : 0; if (t * (x - l) > area) { area = t * (x - l); r = [l, y - t + 1, x, y + 1]; } } st.push(x); } }
  return { ...plan, x: X0 + (r[0] + .5) * cell, y: Y0 + (r[1] + .5) * cell, width: (r[2] - r[0] - 1) * cell, height: (r[3] - r[1] - 1) * cell };
}
// Direction du panorama → point de la photo i, compté depuis son coin. Rend la distance au bord le plus proche, 0 hors de la photo.
function place({ f, w, h, back }, i, [x, y, z], o) {
  const R = back[i], Z = R[6] * x + R[7] * y + R[8] * z; if (Z < .1) return 0; const X = o[0] = f * (R[0] * x + R[1] * y + R[2] * z) / Z + w / 2, Y = o[1] = f * (R[3] * x + R[4] * y + R[5] * z) / Z + h / 2; return Math.max(0, Math.min(X, Y, w - X, h - Y));
}
const lift = (v, g) => { const t = v / 255; return g < 1 ? v * (g + (1 - g) * t * t * t * t) : v * g; }; // un blanc brûlé reste blanc, même dans une photo à assombrir
// Les grandes masses d'une photo, à la bonne lumière : petite et très floue, pareille quel que soit le cadrage.
export function soften(p, gain) {
  while (Math.max(p.w, p.h) > 400) p = half(p); const n = p.w * p.h, r = Math.max(1, Math.round(Math.max(p.w, p.h) * .02)), out = new Float32Array(n * 4);
  for (let c = 0; c < 3; c++) { let a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = lift(p.data[i * 4 + c], gain[c]); for (let i = 0; i < 3; i++) a = box(a, p.w, p.h, r); for (let i = 0; i < n; i++) out[i * 4 + c] = a[i]; } return { data: out, w: p.w, h: p.h };
}
// Dessine les lignes top à top + rows du panorama W×H. Deux couches (Brown et Lowe 2007) : les grandes masses se fondent sur toute la partie commune, les détails changent de photo presque d'un coup, sans dédoublement.
// photos : { data, w, h } en grand, rough : les mêmes passées par soften.
export function drawPanorama(plan, photos, rough, W, H, out, top = 0, rows = H) {
  const s = plan.width / W, k = photos[0].w / plan.w, q = rough[0].w / plan.w, soft = plan.w * .004, N = photos.length, at = photos.map(() => [0, 0]), away = new Float64Array(N), low1 = [0, 0, 0], px = [0, 0, 0], low = [0, 0, 0], high = [0, 0, 0], d = [0, 0, 0];
  const read = ({ data, w, h }, x, y, o) => { x = clamp(x - .5, 0, w - 1.001); y = clamp(y - .5, 0, h - 1.001); const i = x | 0, j = y | 0, u = x - i, v = y - j, p = (j * w + i) * 4, r = p + w * 4; for (let c = 0; c < 3; c++) o[c] = (data[p + c] * (1 - u) + data[p + 4 + c] * u) * (1 - v) + (data[r + c] * (1 - u) + data[r + 4 + c] * u) * v; };
  for (let x = 0; x < W; x++) { const t = (plan.x + (x + .5) * s) / plan.f; d[0] = Math.sin(t); d[2] = Math.cos(t);
    for (let y = 0; y < rows; y++) { d[1] = (plan.y + (top + y + .5) * s) / plan.f; let far = 0, a = 0, b = 0, only = 0, seen = 0; for (let i = 0; i < N; i++) { away[i] = place(plan, i, d, at[i]); if (away[i]) { seen++; only = i; } if (away[i] > far) far = away[i]; }
      if (seen === 1) { const o = (y * W + x) * 4, g = plan.gain[only]; read(photos[only], at[only][0] * k, at[only][1] * k, px); for (let c = 0; c < 3; c++) out[o + c] = lift(px[c], g[c]); out[o + 3] = 255; continue; } low.fill(0); high.fill(0);
      for (let i = 0; i < N; i++) { const e = away[i]; if (!e) continue; const g = plan.gain[i], m = e * e, n = Math.max(0, e - far + soft); read(rough[i], at[i][0] * q, at[i][1] * q, low1); a += m; for (let c = 0; c < 3; c++) low[c] += m * low1[c]; if (n) { read(photos[i], at[i][0] * k, at[i][1] * k, px); b += n; for (let c = 0; c < 3; c++) high[c] += n * (lift(px[c], g[c]) - low1[c]); } }
      const o = (y * W + x) * 4; if (a) for (let c = 0; c < 3; c++) out[o + c] = low[c] / a + high[c] / b; out[o + 3] = 255; }
  }
  return out;
}
