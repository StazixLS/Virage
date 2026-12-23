// Fonctions pures : géométrie, courbes, balance des blancs, auto. Testées par test.mjs.
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Matrices affines [a,b,c,d,e,f] : x' = a·x + c·y + e, y' = b·x + d·y + f. mul(m, n) applique n puis m.
export const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

// Recadrage : centre et taille en fraction de l'image orientée, a = angle en degrés, r = quarts de tour horaires, f = miroir.
// ratio 0 = libre. auto = l'utilisateur n'a pas touché au cadre, il peut donc être recalculé.
export const newCrop = () => ({ cx: 0, cy: 0, w: 1, h: 1, a: 0, r: 0, f: 0, ratio: 0, auto: true });
export const oriented = (c, sw, sh) => (c.r % 2 ? [sh, sw] : [sw, sh]);
export const cropSize = (c, sw, sh) => {
  const [w, h] = oriented(c, sw, sh);
  return [Math.max(1, Math.round(c.w * w)), Math.max(1, Math.round(c.h * h))];
};

// Repère « cadre » : pixels de l'image orientée, origine au centre, y vers le bas.
export function frameToSrc(c, sw, sh) {
  const t = c.a * Math.PI / 180, C = Math.cos(t), S = Math.sin(t);
  let m = [C, -S, S, C, 0, 0];
  if (c.f) m = mul([-1, 0, 0, 1, 0, 0], m);
  for (let i = 0; i < c.r; i++) m = mul([0, -1, 1, 0, 0, 0], m);
  return mul([1 / sw, 0, 0, 1 / sh, 0.5, 0.5], m);
}
export function frameToCrop(c, sw, sh) {
  const [ow, oh] = oriented(c, sw, sh);
  return [1 / (c.w * ow), 0, 0, 1 / (c.h * oh), 0.5 - c.cx / c.w, 0.5 - c.cy / c.h];
}

// Réduit le cadre autour de son centre jusqu'à ce qu'aucun coin ne sorte de l'image redressée.
export function constrain(c, ow, oh) {
  const t = c.a * Math.PI / 180, C = Math.cos(t), S = Math.sin(t);
  const rot = (x, y) => [C * x + S * y, C * y - S * x];
  let [u, v] = rot(c.cx * ow, c.cy * oh);
  u = clamp(u, -ow * 0.49, ow * 0.49);
  v = clamp(v, -oh * 0.49, oh * 0.49);
  let s = 1;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const [dx, dy] = rot(sx * c.w * ow / 2, sy * c.h * oh / 2);
    if (dx) s = Math.min(s, (ow / 2 - Math.sign(dx) * u) / Math.abs(dx));
    if (dy) s = Math.min(s, (oh / 2 - Math.sign(dy) * v) / Math.abs(dy));
  }
  return { ...c, cx: (C * u - S * v) / ow, cy: (S * u + C * v) / oh, w: c.w * s, h: c.h * s };
}
const fits = (c, ow, oh) => constrain(c, ow, oh).w > c.w * (1 - 1e-9);

// Va de a vers b aussi loin que possible sans sortir de l'image (l'ensemble des cadres valides est convexe).
export function slide(a, b, ow, oh) {
  if (fits(b, ow, oh)) return constrain(b, ow, oh); // pile dans l'image : un cadre qui dépasse d'un rien bloquerait le geste suivant
  const at = t => ({ ...b, ...Object.fromEntries(['cx', 'cy', 'w', 'h'].map(k => [k, a[k] + (b[k] - a[k]) * t])) });
  let lo = 0, hi = 1;
  for (let i = 0; i < 34; i++) { const m = (lo + hi) / 2; fits(at(m), ow, oh) ? lo = m : hi = m; }
  return constrain(at(lo), ow, oh);
}
// Cadre dont on tire un bord (sx) ou un coin (sx, sy) de dw, dh, en parts de l'image ; le côté opposé ne bouge pas.
// Sans format imposé, largeur et hauteur avancent chacune de leur côté : buter à droite ne bloque pas le bas.
export function pull(c, sx, sy, dw, dh, ow, oh) {
  let w = Math.max(.03, c.w + sx * dw), h = Math.max(.03, c.h + sy * dh);
  if (c.ratio) { const q = c.ratio * oh / ow; w = Math.max(.03, c.w + (sx && sy ? (w - c.w + (h - c.h) * q) / 2 : sx ? w - c.w : (h - c.h) * q)); h = w / q; }
  const wide = { w, cx: c.cx + sx * (w - c.w) / 2 }, tall = { h, cy: c.cy + sy * (h - c.h) / 2 };
  if (c.ratio) return slide(c, { ...c, ...wide, ...tall }, ow, oh);
  const a = slide(c, { ...c, ...wide }, ow, oh); return slide(a, { ...a, ...tall }, ow, oh);
}
// Plus grand cadre centré au bon format.
export function autoCrop(c, ow, oh) {
  const k = c.ratio ? c.ratio * oh / ow : 1;
  return constrain({ ...c, cx: 0, cy: 0, w: Math.min(1, k), h: Math.min(1, 1 / k), auto: true }, ow, oh);
}

// Courbe cubique monotone (Fritsch-Carlson) : ne dépasse jamais entre deux points.
export function curveLut(pts, n = 1024) {
  const m = pts.length, d = [], t = [];
  for (let i = 0; i < m - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  t[0] = d[0]; t[m - 1] = d[m - 2];
  for (let i = 1; i < m - 1; i++) t[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < m - 1; i++) {
    if (!d[i]) { t[i] = t[i + 1] = 0; continue; }
    const a = t[i] / d[i], b = t[i + 1] / d[i], q = a * a + b * b;
    if (q > 9) { t[i] *= 3 / Math.sqrt(q); t[i + 1] *= 3 / Math.sqrt(q); }
  }
  const out = new Float32Array(n);
  for (let j = 0, i = 0; j < n; j++) {
    const x = j / (n - 1);
    if (x <= pts[0][0]) { out[j] = pts[0][1]; continue; }
    if (x >= pts[m - 1][0]) { out[j] = pts[m - 1][1]; continue; }
    while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], u = (x - pts[i][0]) / h, u2 = u * u, u3 = u2 * u;
    out[j] = clamp((2 * u3 - 3 * u2 + 1) * pts[i][1] + (u3 - 2 * u2 + u) * h * t[i]
      + (3 * u2 - 2 * u3) * pts[i + 1][1] + (u3 - u2) * h * t[i + 1], 0, 1);
  }
  return out;
}

export const luma = q => 0.2126 * q[0] + 0.7152 * q[1] + 0.0722 * q[2];
export const toGamma = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
// Demi-flottant (16 bits) vers nombre.
export const half = v => { const e = v >> 10 & 31, m = v & 1023; return (v >> 15 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); };
export const toLinear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

// Balance des blancs relative (un JPEG n'a plus de température absolue). Gains à luminance constante.
export function wbGains(temp, tint) {
  const g = [2 ** (temp / 200), 2 ** (-0.35 * tint / 100), 2 ** (-temp / 200)];
  const y = luma(g);
  return g.map(x => x / y);
}
// Réglages qui rendent neutre le pixel linéaire donné.
export function wbFromPixel([r, g, b]) {
  const e = 1e-4, t = Math.log2((b + e) / (r + e));
  const i = -(Math.log2((r + e) / (g + e)) + t / 2) / 0.35;
  return { temp: Math.round(clamp(t * 100, -100, 100)), tint: Math.round(clamp(i * 100, -100, 100)) };
}

// Réglage auto à partir des luminances triées (0..1, gamma).
export function autoTone(lum) {
  const p = q => lum[Math.floor(q * (lum.length - 1))];
  const r = (x, a, b) => Math.round(clamp(x, a, b));
  const ev = clamp(Math.log2((0.46 / Math.max(p(0.5), 0.03)) ** 2.2) * 0.45, -1.2, 1.5);
  return {
    exp: Math.round(ev * 20) / 20, con: r((0.75 - (p(0.95) - p(0.05))) * 50, 0, 30),
    hi: r(-(p(0.95) - 0.75) * 200, -60, 0), sh: r((0.25 - p(0.15)) * 160, 0, 45),
    wh: r((0.97 - p(0.995)) * 200, 0, 40), bl: r(-p(0.005) * 400, -40, 0), vib: 12, sat: 0,
  };
}

// Empreinte FNV-1a : reconnaît une photo rouverte même si son nom ou sa date a changé.
export function hash(bytes) {
  let h = 0x811c9dc5;
  for (const b of bytes) h = Math.imul(h ^ b, 0x01000193);
  return (h >>> 0).toString(36);
}

// Perspective et distorsion d'objectif, sur une position 0..1 de la photo. Le résultat reste toujours dans la photo : aucun bord vide. Même calcul que warp() dans engine.js.
export function warp(e, [u, v], sw, sh) {
  const px = (e.persH ?? 0) / 100 * .6, py = (e.persV ?? 0) / 100 * .6, k = (e.dist ?? 0) / 100 * .25, d = 2 / Math.hypot(sw, sh); let x = u - .5, y = v - .5;
  const w = (1 - (Math.abs(px) + Math.abs(py)) / 2) / (1 + px * x + py * y); x *= w; y *= w;
  const q = (1 + k * ((x * sw * d) ** 2 + (y * sh * d) ** 2)) / (1 + Math.max(k, 0)); return [x * q + .5, y * q + .5];
}

// Netteté d'une photo : force des détails dans les 10 % de carrés les plus nets, pour qu'un fond flou voulu ne compte pas contre elle.
export function sharpness(d, w, h) {
  const g = (x, y) => { const i = (y * w + x) * 4; return .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2]; }, out = [], B = 24;
  for (let Y = 1; Y + B < h; Y += B) for (let X = 1; X + B < w; X += B) { let s = 0; for (let y = Y; y < Y + B; y++) for (let x = X; x < X + B; x++) s += Math.abs(4 * g(x, y) - g(x - 1, y) - g(x + 1, y) - g(x, y - 1) - g(x, y + 1)); out.push(s / B / B); }
  out.sort((a, b) => b - a); const n = Math.max(1, Math.ceil(out.length / 10)); return out.slice(0, n).reduce((a, b) => a + b, 0) / n;
}

// Couleur #rrggbb vers OKLab, mêmes coefficients que lab() dans engine.js.
export function toLab(hex) {
  const [r, g, b] = [1, 3, 5].map(k => toLinear(parseInt(hex.slice(k, k + 2), 16) / 255)), m = [[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005]].map(([x, y, z]) => Math.cbrt(x * r + y * g + z * b)), dot = (...k) => k[0] * m[0] + k[1] * m[1] + k[2] * m[2];
  return [dot(.2104542553, .793617785, -.0040720468), dot(1.9779984951, -2.428592205, .4505937099), dot(.0259040371, .7827717662, -.808675766)];
}
