// Export : mise en page, encodage, écriture des formats que le navigateur ne sait pas faire.
import * as M from './math.js';
import { tr } from './i18n.js';
import { remote } from './formats.js';
import { fonts, stamp } from './layers.js';
import { pack } from './project.js';
import { readExif, writeExif } from './exif.js';

export const FORMATS = {
  jpg: { name: 'JPEG', mime: 'image/jpeg', lossy: true, about: 'Lisible partout.' },
  png: { name: 'PNG', mime: 'image/png', about: 'Sans perte, garde la transparence. Fichier lourd.' },
  webp: { name: 'WebP', mime: 'image/webp', lossy: true, about: 'Plus léger que le JPEG, bien pour le web.' },
  avif: { name: 'AVIF', mime: 'image/avif', lossy: true, about: 'Très léger, mais long à créer.' },
  jxl: { name: 'JPEG XL', mime: 'image/jxl', lossy: true, about: 'Léger et fidèle, encore peu de logiciels le lisent.' },
  tif: { name: 'TIFF 16 bits', mime: 'image/tiff', about: "Pour l'impression ou un autre logiciel. Très lourd." },
  bmp: { name: 'BMP', mime: 'image/bmp', about: 'Sans compression, pour de vieux logiciels.' },
  virage: { name: 'Projet Virage', mime: 'application/x-virage', about: "Garde la photo d'origine et chaque réglage. Rouvre-le ici, ou sur un autre appareil, pour continuer la retouche." },
  pdf: { name: 'PDF', mime: 'application/pdf', lossy: true, about: 'Une page par photo, prête à imprimer à 300 ppp.' },
};

// Taille de la photo et du fond. frame : largeur / hauteur voulue (0 : aucune), margin : part du grand côté, size : grand côté maximum, up : agrandissement (2, 4).
export function layout(w, h, { size = 0, frame = 0, margin = 0, up = 0 }) {
  const m = margin * Math.max(w, h); let tw = w + 2 * m, th = h + 2 * m;
  if (frame) tw / th < frame ? tw = th * frame : th = tw / frame;
  const s = up || (size ? Math.min(1, size / Math.max(tw, th)) : 1), r = v => Math.max(1, Math.round(v * s));
  const W = r(w), H = r(h), TW = Math.max(W, r(tw)), TH = Math.max(H, r(th));
  return { W, H, TW, TH, x: (TW - W) >> 1, y: (TH - H) >> 1 };
}

// ---------- Formats écrits à la main ----------
// strips : tableaux Uint16 RVB, chacun de `rows` lignes (sauf le dernier).
export function tiff(w, h, rows, strips) {
  const n = strips.length, tags = 12, at = 8 + 2 + tags * 12 + 4, bits = at, res = at + 8, offs = at + 16, lens = offs + 4 * n, head = new DataView(new ArrayBuffer(lens + 4 * n));
  head.setUint32(0, 0x49492a00); head.setUint32(4, 8, true); head.setUint16(8, tags, true);
  [[256, 4, 1, w], [257, 4, 1, h], [258, 3, 3, bits], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, n, n > 1 ? offs : head.byteLength], [277, 3, 1, 3], [278, 4, 1, rows],
    [279, 4, n, n > 1 ? lens : strips[0].byteLength], [282, 5, 1, res], [283, 5, 1, res], [296, 3, 1, 2]].forEach(([t, ty, c, v], i) => {
    const o = 10 + i * 12; head.setUint16(o, t, true); head.setUint16(o + 2, ty, true); head.setUint32(o + 4, c, true); head.setUint32(o + 8, v, true);
  });
  for (let i = 0; i < 3; i++) head.setUint16(bits + 2 * i, 16, true);
  head.setUint32(res, 300, true); head.setUint32(res + 4, 1, true);
  let pos = head.byteLength;
  strips.forEach((s, i) => { head.setUint32(offs + 4 * i, pos, true); head.setUint32(lens + 4 * i, s.byteLength, true); pos += s.byteLength; });
  return new Blob([head, ...strips], { type: 'image/tiff' });
}
export function bmp({ data, width: w, height: h }) {
  const line = (w * 3 + 3) & ~3, b = new Uint8Array(54 + line * h), v = new DataView(b.buffer);
  v.setUint16(0, 0x424d); v.setUint32(2, b.length, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true); v.setInt32(18, w, true); v.setInt32(22, h, true);
  v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, line * h, true); v.setInt32(38, 11811, true); v.setInt32(42, 11811, true);
  for (let y = 0; y < h; y++) for (let x = 0, o = 54 + (h - 1 - y) * line, i = y * w * 4; x < w; x++, o += 3, i += 4) { b[o] = data[i + 2]; b[o + 1] = data[i + 1]; b[o + 2] = data[i]; }
  return new Blob([b], { type: 'image/bmp' });
}
export function pdf(jpeg, w, h, dpi = 300) {
  const [pw, ph] = [w, h].map(v => +(v * 72 / dpi).toFixed(2)), draw = `q ${pw} 0 0 ${ph} 0 0 cm /I Do Q`, enc = s => new TextEncoder().encode(s);
  const parts = [enc('%PDF-1.4\n')], at = []; let pos = parts[0].length;
  const put = (...p) => { for (const q of p) { parts.push(q); pos += q.length; } };
  [[`<</Type/Catalog/Pages 2 0 R>>`], [`<</Type/Pages/Kids[3 0 R]/Count 1>>`], [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pw} ${ph}]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>`],
    [`<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.length}>>stream\n`, jpeg, '\nendstream'],
    [`<</Length ${draw.length}>>stream\n${draw}\nendstream`]].forEach((o, i) => { at.push(pos); put(enc(`${i + 1} 0 obj`), ...o.map(q => (typeof q === 'string' ? enc(q) : q)), enc('\nendobj\n')); });
  const xref = pos;
  put(enc(`xref\n0 6\n0000000000 65535 f \n${at.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`));
  return new Blob(parts, { type: 'application/pdf' });
}

// Tous les fichiers dans un seul .zip, sans compression : les images le sont déjà. Les noms doivent être différents.
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
export async function zip(files, name) {
  // shortcut: format zip classique, limité à 4 Go. Passer à zip64 si quelqu'un l'atteint.
  if (files.reduce((n, f) => n + f.size, 0) > 4e9) throw new Error('Trop lourd pour un seul fichier .zip (4 Go au plus).');
  const d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate(), parts = [], index = []; let pos = 0;
  for (const f of files) {
    const title = new TextEncoder().encode(f.name), bytes = new Uint8Array(await f.arrayBuffer()); let c = -1; for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
    const info = new DataView(new ArrayBuffer(26)); [[0, 20], [2, 0x800], [6, time], [8, day], [22, title.length]].forEach(([o, v]) => info.setUint16(o, v, true)); [[10, ~c >>> 0], [14, f.size], [18, f.size]].forEach(([o, v]) => info.setUint32(o, v, true)); // 0x800 : noms en UTF-8
    const tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, pos, true); parts.push('PK\x03\x04', info, title, f); index.push('PK\x01\x02', new Uint8Array([20, 0]), info, tail, title); pos += 30 + title.length + f.size;
  }
  const size = new Blob(index).size, end = new DataView(new ArrayBuffer(18)); end.setUint16(4, files.length, true); end.setUint16(6, files.length, true); end.setUint32(8, size, true); end.setUint32(12, pos, true);
  return new File([...parts, ...index, 'PK\x05\x06', end], name, { type: 'application/zip' });
}

// ---------- Rendu et encodage ----------
const codec = remote(() => new Worker(new URL('codec.worker.js', import.meta.url), { type: 'module' }));
const breathe = () => new Promise(r => setTimeout(r)); // laisse respirer l'interface
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

async function deepTiff(engine, e, { W, H, TW, TH, x, y }, back, tick) {
  const rows = 256, strips = [];
  for (let top = 0; top < TH; top += rows) {
    const h = Math.min(rows, TH - top), s = new Uint16Array(TW * h * 3);
    for (let i = 0; i < s.length; i++) s[i] = back[i % 3] * 257;
    const from = Math.max(top, y), to = Math.min(top + h, y + H);
    for (let i = 0; i < W && to > from; i += 1024) {
      const w = Math.min(1024, W - i), f = engine.region(e, W, H, i, from - y, w, to - from, true);
      for (let r = 0; r < to - from; r++) for (let c = 0; c < w; c++) {
        const a = (r * w + c) * 4, o = ((from - top + r) * TW + x + i + c) * 3;
        for (let k = 0; k < 3; k++) s[o + k] = Math.round((M.clamp(f[a + k], 0, 1) * f[a + 3] + back[k] / 255 * (1 - f[a + 3])) * 65535);
      }
    }
    if (e.layers?.length) { // textes et images, posés sur la bande en cours
      const c = Object.assign(document.createElement('canvas'), { width: TW, height: h }), q = c.getContext('2d'); stamp(q, e, engine, W, H, x, y - top);
      const d = q.getImageData(0, 0, TW, h).data; for (let i = 0, o = 0; i < d.length; i += 4, o += 3) if (d[i + 3]) for (let k = 0, a = d[i + 3] / 255; k < 3; k++) s[o + k] = Math.round(s[o + k] * (1 - a) + d[i + k] * 257 * a);
    }
    strips.push(s); await breathe(); tick(top / TH);
    if (engine.lost()) throw new Error("Le GPU a lâché pendant l'export. Réessaie avec une taille plus petite.");
  }
  return tiff(TW, TH, rows, strips);
}

// Planche de 8 photos d'identité (35 × 45 mm) sur une feuille 10 × 15 cm, à 600 points par pouce, avec un trait de coupe.
export function sheet(photo, k = 1) {
  const mm = 600 / 25.4 * k, c = document.createElement('canvas'), x = c.getContext('2d'); c.width = Math.round(150 * mm); c.height = Math.round(100 * mm); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high';
  const { width: w, height: h } = photo, r = 35 / 45, sw = Math.min(w, h * r), sh = sw / r;
  for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) { const X = (2 + i * 37) * mm, Y = (10 / 3 + j * (45 + 10 / 3)) * mm; x.drawImage(photo, (w - sw) / 2, (h - sh) / 2, sw, sh, X, Y, 35 * mm, 45 * mm); x.strokeStyle = '#bbb'; x.lineWidth = Math.max(1, .15 * mm); x.strokeRect(X, Y, 35 * mm, 45 * mm); }
  return c;
}
// tick(part faite, 0 à 1) est appelé entre deux morceaux ; s'il lève une erreur, l'export s'arrête.
export async function renderFile(engine, p, opt, tick = () => {}) {
  if (opt.type === 'virage') return new File([await pack(p, Object.fromEntries(fonts))], p.file.name.replace(/\.[^.]*$/, '') + '.virage', { type: FORMATS.virage.mime });
  const { type } = opt, form = FORMATS[type], L = layout(...M.cropSize(p.e.crop, ...engine.size), opt), { W, H, TW, TH } = L, back = rgb(opt.color), framed = TW !== W || TH !== H;
  const file = blob => new File([blob], p.file.name.replace(/\.[^.]*$/, '') + '-virage.' + type, { type: form.mime });
  if (type === 'tif') return file(await deepTiff(engine, p.e, L, back, tick));
  const c = Object.assign(document.createElement('canvas'), { width: TW, height: TH }), x = c.getContext('2d');
  const fail = () => new Error(tr`${TW} × ${TH} px, c'est trop grand pour cet appareil. Choisis une taille plus petite.`);
  if (!x) throw fail();
  for (let j = 0; j < H; j += 1024) {
    for (let i = 0; i < W; i += 1024) x.putImageData(engine.region(p.e, W, H, i, j, Math.min(1024, W - i), Math.min(1024, H - j)), L.x + i, L.y + j);
    await breathe(); tick(.7 * (j + 1024) / (H + 1024));
    if (engine.lost()) throw new Error("Le GPU a lâché pendant l'export. Réessaie avec une taille plus petite.");
  }
  stamp(x, p.e, engine, W, H, L.x, L.y);
  if (framed || ['jpg', 'bmp', 'pdf'].includes(type)) { x.globalCompositeOperation = 'destination-over'; x.fillStyle = opt.color; x.fillRect(0, 0, TW, TH); }
  // Au-delà de la limite d'un appareil (iPhone surtout), le canvas reste vide sans erreur : on vérifie.
  if (engine.region(p.e, W, H, W - 1, H - 1, 1, 1).data[3] && !x.getImageData(L.x + W - 1, L.y + H - 1, 1, 1).data[3]) throw fail();
  if (opt.sheet) { const k = sheet(c); c.width = k.width; c.height = k.height; x.globalCompositeOperation = 'source-over'; x.drawImage(k, 0, 0); k.width = 0; }
  const info = type === 'jpg' && opt.meta ? readExif(new Uint8Array(await p.file.slice(0, 4e6).arrayBuffer())) : null; // l'en-tête suffit
  const encode = async (q, k = c) => {
    const { width: TW, height: TH } = k, x = k.getContext('2d');
    if (type === 'bmp') return bmp(x.getImageData(0, 0, TW, TH));
    const mime = type === 'pdf' ? 'image/jpeg' : form.mime;
    if (type !== 'avif' && type !== 'jxl') {
      const b = await new Promise(r => k.toBlob(r, mime, q / 100)); if (!b) throw fail();
      if (type === 'pdf') return pdf(new Uint8Array(await b.arrayBuffer()), TW, TH, opt.sheet ? 600 : 300);
      if (opt.sheet && b.type === 'image/jpeg') { const j = new Uint8Array(await b.arrayBuffer()); if (j[3] === 0xe0) j.set([1, 600 >> 8, 600 & 255, 600 >> 8, 600 & 255], 13); return new Blob([j], { type: mime }); } // 600 ppp écrits dans le fichier : il s'imprime à la vraie taille
      if (info && b.type === 'image/jpeg') return new Blob([writeExif(new Uint8Array(await b.arrayBuffer()), info, opt.meta === 'all')], { type: mime });
      if (b.type === mime) return b; // Safari ne sait pas écrire le WebP et rend un PNG à la place
    }
    const { data } = x.getImageData(0, 0, TW, TH);
    return new Blob([await codec({ kind: type, data, width: TW, height: TH, quality: q }, [data.buffer])], { type: mime });
  };
  if (opt.cut && type !== 'pdf') { // morceaux pour Instagram. Grille : le numéro 1 se publie en premier et finit en bas à droite. Carrousel : de gauche à droite.
    const { x: nx, y: ny, row } = opt.cut, out = [], at = (i, n, t) => Math.round(i * t / n), n = nx * ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const X = at(i, nx, TW), Y = at(j, ny, TH), k = Object.assign(document.createElement('canvas'), { width: at(i + 1, nx, TW) - X, height: at(j + 1, ny, TH) - Y }); k.getContext('2d').drawImage(c, -X, -Y); tick(.75 + .25 * out.length / n);
      const f = file(await encode(opt.quality, k)), rank = row ? i + 1 : n - (j * nx + i); out.push([rank, new File([f], f.name.replace(/(\.\w+)$/, `-${rank}$1`), { type: f.type })]); k.width = 0;
    }
    c.width = c.height = 0; return out.sort((a, b) => a[0] - b[0]).map(q => q[1]);
  }
  tick(.75); let blob = await encode(opt.quality); tick(.9);
  const max = opt.maxMb * 1e6;
  if (form.lossy && max && blob.size > max) { // la meilleure qualité qui tient dans le poids demandé
    let lo = 5, hi = opt.quality; blob = null;
    while (hi - lo > 1) { const q = (lo + hi) >> 1, b = await encode(q); tick(.9); if (b.size <= max) { blob = b; lo = q; } else hi = q; }
    if (!blob) throw new Error(tr`« ${p.file.name} » ne tient pas dans ${opt.maxMb} Mo. Choisis aussi une taille plus petite.`);
  }
  c.width = c.height = 0;
  return file(blob);
}
