// QR code et carte polaroïd à montrer ou à envoyer. Le QR est écrit ici, sans bibliothèque : octets seulement, correction maximale (30 %), pour que le logo posé au centre ne gêne pas.
const ECC = [17, 28, 22, 16, 22, 28, 26, 26, 24, 28], BLOCKS = [1, 1, 2, 4, 4, 4, 5, 6, 8, 8], WORDS = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346], ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]]; // versions 1 à 10, niveau H
const mul = (a, b) => { let r = 0; for (let i = 7; i >= 0; i--) r = (r << 1) ^ ((r >> 7) * 0x11d) ^ (((b >> i) & 1) * a); return r; };
function remainder(data, n) { // Reed-Solomon
  const g = new Uint8Array(n); g[n - 1] = 1; for (let i = 0, root = 1; i < n; i++, root = mul(root, 2)) for (let j = 0; j < n; j++) g[j] = mul(g[j], root) ^ (j + 1 < n ? g[j + 1] : 0);
  const r = new Uint8Array(n); for (const b of data) { const f = b ^ r[0]; r.copyWithin(0, 1); r[n - 1] = 0; g.forEach((v, i) => { r[i] ^= mul(v, f); }); } return r;
}
const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => ((x / 3 | 0) + (y / 2 | 0)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
// Rend une grille de 0 et de 1 (1 : noir).
export function qr(text) {
  const src = new TextEncoder().encode(text), v = WORDS.findIndex((w, i) => src.length + (i > 8 ? 3 : 2) <= w - ECC[i] * BLOCKS[i]) + 1; if (!v) throw new Error('Texte trop long pour un QR code'); const k = v - 1, room = WORDS[k] - ECC[k] * BLOCKS[k], bits = [], push = (n, len) => { for (let i = len - 1; i >= 0; i--) bits.push(n >> i & 1); };
  push(4, 4); push(src.length, v > 9 ? 16 : 8); src.forEach(b => push(b, 8)); push(0, Math.min(4, room * 8 - bits.length)); while (bits.length % 8) bits.push(0); const data = Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((a, b) => a << 1 | b, 0)); for (let p = 0xec; data.length < room; p ^= 0xfd) data.push(p);
  const short = Math.floor(room / BLOCKS[k]), longs = room % BLOCKS[k], blocks = []; for (let i = 0, at = 0; i < BLOCKS[k]; i++) { const n = short + (i >= BLOCKS[k] - longs ? 1 : 0), d = data.slice(at, at += n); blocks.push([d, remainder(d, ECC[k])]); }
  const out = []; for (let i = 0; i <= short; i++) for (const [d] of blocks) if (i < d.length) out.push(d[i]); for (let i = 0; i < ECC[k]; i++) for (const [, e] of blocks) out.push(e[i]);
  const N = 17 + 4 * v, m = Array.from({ length: N }, () => new Uint8Array(N)), fixed = Array.from({ length: N }, () => new Uint8Array(N)), set = (x, y, on) => { if (x >= 0 && y >= 0 && x < N && y < N) { m[y][x] = on ? 1 : 0; fixed[y][x] = 1; } };
  for (let i = 0; i < N; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } const eye = (cx, cy, r) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, r === 4 ? d !== 2 && d !== 4 : d !== 1); } }; eye(3, 3, 4); eye(N - 4, 3, 4); eye(3, N - 4, 4);
  const A = ALIGN[k], z = A.length - 1; A.forEach((x, i) => A.forEach((y, j) => { if (!((i === 0 && j === 0) || (i === 0 && j === z) || (i === z && j === 0))) eye(x, y, 2); }));
  if (v > 6) { let r = v; for (let i = 0; i < 12; i++) r = r << 1 ^ (r >> 11) * 0x1f25; const b = v << 12 | r; for (let i = 0; i < 18; i++) { const a = N - 11 + i % 3, c = i / 3 | 0; set(a, c, b >> i & 1); set(c, a, b >> i & 1); } }
  const format = mask => { const d = 2 << 3 | mask; let r = d; for (let i = 0; i < 10; i++) r = r << 1 ^ (r >> 9) * 0x537; const b = (d << 10 | r) ^ 0x5412, bit = i => b >> i & 1; for (let i = 0; i < 6; i++) set(8, i, bit(i)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i)); for (let i = 0; i < 8; i++) set(N - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) set(8, N - 15 + i, bit(i)); set(8, N - 8, 1); };
  format(0); let at = 0; for (let right = N - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let q = 0; q < N; q++) for (let j = 0; j < 2; j++) { const x = right - j, y = (right + 1) & 2 ? q : N - 1 - q; if (!fixed[y][x] && at < out.length * 8) { m[y][x] = out[at >> 3] >> (7 - (at & 7)) & 1; at++; } } }
  const flip = f => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!fixed[y][x] && !f(x, y)) m[y][x] ^= 1; };
  const score = () => { let s = 0, dark = 0; for (let t = 0; t < 2; t++) for (let i = 0; i < N; i++) { const line = Array.from({ length: N }, (_, j) => (t ? m[j][i] : m[i][j])).join(''); for (const r of line.match(/0{5,}|1{5,}/g) ?? []) s += r.length - 2; s += 40 * [...line.matchAll(/(?=10111010000|00001011101)/g)].length; } for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { dark += m[y][x]; if (x && y && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x] && m[y][x] === m[y - 1][x - 1]) s += 3; } return s + 10 * Math.floor(Math.abs(dark * 20 - N * N * 10) / (N * N)); };
  const best = MASKS.map((f, i) => { format(i); flip(f); const s = score(); flip(f); return [s, i]; }).sort((a, b) => a[0] - b[0])[0][1]; format(best); flip(MASKS[best]); return m;
}
// Dessine le QR dans un carré de côté s, logo compris. Marge claire de 4 cases, comme la norme le demande. look : { dots: '' carrés, 'round' points, 'soft' cases arrondies qui se touchent ; ink, ink2 : couleur ou dégradé ; bg }.
export function drawQr(x, text, X, Y, s, logo, { dots = '', ink = '#171717', ink2, bg = '#fff', badge } = {}) {
  const m = qr(text), N = m.length, c = Math.floor(s / (N + 8)), o = Math.floor((s - c * N) / 2), at = (i, j) => m[j]?.[i] || 0, eye = (i, j) => (i < 7 && j < 7) || (i > N - 8 && j < 7) || (i < 7 && j > N - 8);
  x.fillStyle = bg; x.fillRect(X, Y, s, s); if (ink2) { x.fillStyle = x.createLinearGradient(X + o, Y + o, X + s - o, Y + s - o); x.fillStyle.addColorStop(0, ink); x.fillStyle.addColorStop(1, ink2); } else x.fillStyle = ink;
  const box = (i, j, n, r) => x.roundRect(X + o + i * c, Y + o + j * c, n * c, n * c, r); x.beginPath();
  m.forEach((l, j) => l.forEach((on, i) => { if (!on || (dots && eye(i, j))) return; if (!dots) x.rect(X + o + i * c, Y + o + j * c, c, c); else if (dots === 'round') { x.moveTo(X + o + (i + .96) * c, Y + o + (j + .5) * c); x.arc(X + o + (i + .5) * c, Y + o + (j + .5) * c, c * .46, 0, 7); } else { const [u, d, g, r] = [at(i, j - 1), at(i, j + 1), at(i - 1, j), at(i + 1, j)]; box(i, j, 1, [u || g, u || r, d || r, d || g].map(q => (q ? 0 : c / 2))); } }));
  x.fill(); if (dots) for (const [i, j] of [[0, 0], [N - 7, 0], [0, N - 7]]) { x.beginPath(); box(i, j, 7, 0); box(i + 1, j + 1, 5, 1.4 * c); x.fill('evenodd'); x.beginPath(); box(i + 2, j + 2, 3, (dots === 'round' ? 1.5 : .9) * c); x.fill(); } // les trois repères. Leur bord extérieur reste droit : arrondi, les lecteurs stricts ne les trouvent plus (essayé avec quirc)
  if (logo) { const w = c * (Math.floor(N * .2) | 1), p = X + o + (N * c - w) / 2, q = Y + o + (N * c - w) / 2, W = logo.naturalWidth || logo.width || 1, H = logo.naturalHeight || logo.height || 1, k = w / Math.max(W, H); x.fillStyle = bg; x.fillRect(p - c, q - c, w + 2 * c, w + 2 * c); x.drawImage(logo, p + (w - W * k) / 2, q + (w - H * k) / 2, W * k, H * k);
    if (badge) { const z = Math.round(w * .46), a = p + w + c - z, b = q + w + c - z, r = z * .12; x.fillStyle = bg; x.beginPath(); x.roundRect(a - r, b - r, z + r, z + r, z * .3); x.fill(); x.drawImage(badge, a, b, z, z); } // le logo Virage, dans le coin du leur
  }
}
// Styles tout prêts. frame : '' rien, 'tag' étiquette de couleur, 'pola' polaroïd, 'film' pellicule.
export const QRS = {
  Classique: { dots: '', frame: '', ink: '#111111' }, Points: { dots: 'round', frame: '', ink: '#111111' }, Doux: { dots: 'soft', frame: '', ink: '#5b2fc4' }, 'Dégradé': { dots: 'soft', frame: '', ink: '#c2294a', ink2: '#5b2fc4' },
  'Étiquette': { dots: 'soft', frame: 'tag', ink: '#5b2fc4' }, Nuit: { dots: 'round', frame: 'tag', ink: '#171717' }, 'Polaroïd': { dots: 'soft', frame: 'pola', ink: '#1f4f7a' }, Pellicule: { dots: '', frame: 'film', ink: '#111111' },
};
// Une couleur trop claire empêche les téléphones de lire : on la fonce jusqu'à un contraste de 7 pour 1 sur le blanc.
export function readable(hex) { let v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); const lum = () => v.reduce((n, q, i) => n + [.2126, .7152, .0722][i] * ((q /= 255) <= .04045 ? q / 12.92 : ((q + .055) / 1.055) ** 2.4), 0); while (1.05 / (lum() + .05) < 7) v = v.map(q => Math.floor(q * .94)); return '#' + v.map(q => q.toString(16).padStart(2, '0')).join(''); }
// Le QR code habillé, sur un canvas à sa taille. Fond transparent autour du cadre. badge : le logo Virage, dans le coin de celui du centre quand ce n'est pas le sien.
export async function styledQr(text, look, words = '', logo, badge) {
  const N = qr(text).length + 8, s = N * Math.ceil(900 / N), { frame } = look, ink = readable(look.ink), side = { tag: 60, pola: 56, film: 0 }[frame] ?? 0, top = frame === 'film' ? 96 : side, foot = !frame ? 0 : frame === 'film' ? 96 : words ? 190 : frame === 'pola' ? 150 : side;
  const c = Object.assign(document.createElement('canvas'), { width: s + 2 * side, height: s + top + foot }), x = c.getContext('2d'), W = c.width, H = c.height; c.cell = s / N; await document.fonts.load('800 60px Archivo').catch(() => {});
  { x.fillStyle = { tag: ink, pola: '#fafafa', film: '#0d0d0d' }[frame] ?? '#fff'; x.beginPath(); x.roundRect(0, 0, W, H, frame === 'tag' ? 70 : frame === 'pola' ? 10 : 0); x.fill(); }
  if (frame === 'film') { x.globalCompositeOperation = 'destination-out'; x.beginPath(); for (let i = 0, n = Math.round(W / 84); i < n; i++) for (const y of [26, H - 70]) x.roundRect((i + .5) * W / n - 20, y, 40, 44, 9); x.fill(); x.globalCompositeOperation = 'source-over'; } // vrais trous : on voit la photo à travers
  x.save(); if (frame === 'tag') { x.beginPath(); x.roundRect(side, top, s, s, 34); x.clip(); } drawQr(x, text, side, top, s, logo, { ...look, ink, ink2: look.ink2 && readable(look.ink2), bg: frame === 'pola' ? '#e9eff4' : '#ffffff', badge }); x.restore();
  if (words && foot > 100) { x.fillStyle = frame === 'pola' ? '#171717' : '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; let z = 84; do x.font = `800 ${z -= 4}px Archivo, sans-serif`; while (z > 24 && x.measureText(words).width > s - 40); x.fillText(words, W / 2, H - foot / 2 + 4, s - 20); }
  return c;
}
// La carte : une pile de polaroïds, et sur la bande blanche du premier, le QR code. pics : une à trois images. words : { title, hint, until }.
export async function card(url, pics, words) {
  const W = 1080, H = 1440, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d'), logo = new Image(); logo.src = 'icons/logo.svg'; await Promise.all([logo.decode(), document.fonts.load('800 60px Archivo')]);
  x.fillStyle = '#202020'; x.fillRect(0, 0, W, H); ['#d9d9d9', '#b48b64', '#96637a', '#6f9c86', '#4a9ad0'].forEach((k, i) => { x.fillStyle = k; x.fillRect(i * W / 5, H - 28, W / 5 + 1, 28); }); x.imageSmoothingQuality = 'high';
  const w = 840, h = 1240, side = 768, fit = (im, X, Y, s) => { const k = Math.max(s / im.width, s / im.height), a = s / k; x.drawImage(im, (im.width - a) / 2, (im.height - a) / 2, a, a, X, Y, s, s); };
  const sheet = (im, turn) => { x.save(); x.translate(W / 2, (H - 28) / 2); x.rotate(turn * Math.PI / 180); x.shadowColor = '#0009'; x.shadowBlur = 44; x.shadowOffsetY = 14; x.fillStyle = '#fff'; x.fillRect(-w / 2, -h / 2, w, h); x.shadowColor = 'transparent'; if (im) fit(im, -side / 2, -h / 2 + 36, side); x.restore(); };
  if (pics[2]) sheet(pics[2], 7); if (pics[1]) sheet(pics[1], -6); sheet(pics[0], 0); const L = (W - side) / 2, T = (H - 28 - h) / 2 + 36 + side, s = 399; drawQr(x, url, W - L - s + 28, T + 24, s, logo);
  x.fillStyle = '#171717'; x.font = '800 62px Archivo, sans-serif'; x.textBaseline = 'top'; const room = side - s + 8, lines = (t, y, gap) => { let l = ''; for (const q of t.split(' ')) { if (l && x.measureText(l + ' ' + q).width > room) { x.fillText(l, L, y); y += gap; l = q; } else l += (l ? ' ' : '') + q; } x.fillText(l, L, y); return y + gap; };
  let y = lines(words.title, T + 60, 66); x.font = '500 34px Archivo, sans-serif'; y = lines(words.hint, y + 14, 44); x.fillStyle = '#5a5a5a'; lines(words.until, y + 10, 44); return c;
}
