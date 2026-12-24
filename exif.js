// Infos de prise de vue : relues dans la photo d'origine (JPEG, HEIC, RAW à base de TIFF), réécrites dans le JPEG exporté.
// On ne recopie que des champs connus, jamais le bloc entier : ni miniature d'origine, ni notes cachées du fabricant.
import { crc } from './zip.js';
const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }, MAIN = [0x10f, 0x110, 0x13b, 0x8298], SHOT = [0x829a, 0x829d, 0x8822, 0x8827, 0x9003, 0x9010, 0x9011, 0x9204, 0x9207, 0x9209, 0x920a, 0xa403, 0xa405, 0xa433, 0xa434], GPS = [1, 2, 3, 4, 5, 6, 7, 29];

function start(b) { // début du bloc TIFF
  const tiff = i => (b[i] === 0x49 && b[i + 1] === 0x49 && b[i + 2] === 42) || (b[i] === 0x4d && b[i + 1] === 0x4d && b[i + 3] === 42); if (tiff(0)) return 0;
  for (let i = 0; i < b.length - 14; i++) if (b[i] === 0x45 && b[i + 1] === 0x78 && b[i + 2] === 0x69 && b[i + 3] === 0x66 && !b[i + 4] && !b[i + 5] && tiff(i + 6)) return i + 6; return -1;
}
// Rend { main, shot, gps } : des listes de [numéro, type, nombre, octets en petit-boutiste], ou null.
export function readExif(b) {
  const at = start(b); if (at < 0) return null; const v = new DataView(b.buffer, b.byteOffset + at, b.length - at), le = b[at] === 0x49;
  const dir = (o, want, links = {}) => { const out = []; if (!(o > 0) || o + 2 > v.byteLength) return out; const n = Math.min(200, v.getUint16(o, le));
    for (let i = 0; i < n && o + 14 + i * 12 <= v.byteLength; i++) { const p = o + 2 + i * 12, id = v.getUint16(p, le), type = v.getUint16(p + 2, le), count = v.getUint32(p + 4, le); if (id in links) { links[id] = v.getUint32(p + 8, le); continue; } if (!want.includes(id) || !SIZE[type] || !count || count > 400) continue;
      const len = SIZE[type] * count, q = len > 4 ? v.getUint32(p + 8, le) : p + 8; if (q + len > v.byteLength) continue; const raw = new Uint8Array(len), w = new DataView(raw.buffer), unit = type === 5 || type === 10 ? 4 : SIZE[type]; for (let k = 0; k < len; k += unit) unit === 1 ? w.setUint8(k, v.getUint8(q + k)) : unit === 2 ? w.setUint16(k, v.getUint16(q + k, le), true) : w.setUint32(k, v.getUint32(q + k, le), true); out.push([id, type, count, raw]); }
    return out.sort((a, z) => a[0] - z[0]); };
  try { const links = { 0x8769: 0, 0x8825: 0 }, main = dir(v.getUint32(4, le), MAIN, links), shot = dir(links[0x8769], SHOT), gps = dir(links[0x8825], GPS); return main.length + shot.length + gps.length ? { main, shot, gps } : null; } catch { return null; }
}
// Un JPEG avec ces infos. L'image exportée est déjà droite : l'orientation d'origine n'est pas recopiée.
export function writeExif(jpeg, x, gps) {
  const u32 = n => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; }, lists = [[...x.main], [...x.shot], gps ? [...x.gps] : []], links = [0x8769, 0x8825]; links.forEach((id, i) => { if (lists[i + 1].length) lists[0].push([id, 4, 1, null, i + 1]); }); lists[0].sort((a, b) => a[0] - b[0]);
  const starts = []; let end = 8; for (const l of lists) { starts.push(end); if (l.length) end += 6 + 12 * l.length + l.reduce((s, q) => s + (q[3]?.length > 4 ? q[3].length + (q[3].length & 1) : 0), 0); }
  const out = new Uint8Array(end), v = new DataView(out.buffer); out.set([0x49, 0x49, 42, 0, 8]);
  lists.forEach((l, i) => { if (!l.length) return; let p = starts[i], far = p + 6 + 12 * l.length; v.setUint16(p, l.length, true); p += 2; for (const [id, type, count, raw, to] of l) { const b = raw ?? u32(starts[to]); v.setUint16(p, id, true); v.setUint16(p + 2, type, true); v.setUint32(p + 4, count, true); if (b.length > 4) { v.setUint32(p + 8, far, true); out.set(b, far); far += b.length + (b.length & 1); } else out.set(b, p + 8); p += 12; } });
  if (end + 8 > 65535) return jpeg; let i = 2; if (jpeg[2] === 0xff && jpeg[3] === 0xe0) i += 2 + (jpeg[4] << 8 | jpeg[5]); // après l'en-tête JFIF
  const n = end + 8, r = new Uint8Array(jpeg.length + n + 2); r.set(jpeg.subarray(0, i)); r.set([0xff, 0xe1, n >> 8, n & 255, 0x45, 0x78, 0x69, 0x66, 0, 0], i); r.set(out, i + 10); r.set(jpeg.subarray(i), i + 10 + end); return r;
}

const str = s => new TextEncoder().encode(s), raw = s => Uint8Array.from(s, c => c.charCodeAt(0)), be = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255], join = (...l) => { const r = new Uint8Array(l.reduce((n, q) => n + q.length, 0)); let i = 0; for (const q of l) { r.set(q, i); i += q.length; } return r; };
// Ce que Virage a fait à l'image, en XMP. what : 'made' ou 'edited' (IA, avec les mots de la norme IPTC), 'ai' (le fichier de départ portait la trace d'une IA). who : le nom de cette IA de départ, gardé, 'touched' (retouchée sans IA : juste le nom du logiciel). Vide : rien à écrire.
export function packet(what, who = '') {
  const kind = { made: 'trainedAlgorithmicMedia', edited: 'compositeWithTrainedAlgorithmicMedia' }[what], safe = who.replace(/[&"<>]/g, ' '); if (!kind && !['ai', 'touched'].includes(what)) return null;
  return str(`<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmp:CreatorTool="Virage"${kind ? ` Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/${kind}"` : ''}${safe && what !== 'touched' ? ` Iptc4xmpExt:AISystemUsed="${safe}"` : ''}/></rdf:RDF></x:xmpmeta><?xpacket end="r"?>`);
}
// Pose ce texte dans un JPEG, PNG, WebP, AVIF ou JPEG XL ; tout autre fichier ressort tel quel (le TIFF le reçoit à l'écriture).
// shortcut: BMP et PDF ne portent pas la marque : le premier n'a pas de place pour, le second n'est pas une photo.
export function mark(b, what, who) {
  const x = packet(what, who); if (!x) return b; const le = n => be(n).reverse(), at = (i, s) => raw(s).every((v, k) => b[i + k] === v), box = (t, ...d) => { const l = join(...d); return join(be(l.length + 8), raw(t), l); };
  if (b[0] === 0xff && b[1] === 0xd8) { let i = 2; while (b[i] === 0xff && (b[i + 1] === 0xe0 || b[i + 1] === 0xe1)) i += 2 + (b[i + 2] << 8 | b[i + 3]); const d = join(raw('http://ns.adobe.com/xap/1.0/\0'), x), n = d.length + 2; return join(b.subarray(0, i), [0xff, 0xe1, n >> 8, n & 255], d, b.subarray(i)); } // après l'EXIF, qui doit rester le premier
  if (at(1, 'PNG')) { const d = join(raw('iTXtXML:com.adobe.xmp\0\0\0\0\0'), x); return join(b.subarray(0, 33), be(d.length - 4), d, be(crc(d)), b.subarray(33)); } // juste après l'en-tête, toujours long de 33 octets
  if (at(0, 'RIFF') && at(8, 'WEBP')) {
    let head = b.slice(0, 12), rest = b.subarray(12);
    if (at(12, 'VP8X')) { rest = rest.slice(); rest[8] |= 4; }
    else { const p = 20, lossless = at(12, 'VP8L'), q = lossless ? (b[p + 1] | b[p + 2] << 8 | b[p + 3] << 16 | b[p + 4] << 24) >>> 0 : 0, w = lossless ? q & 0x3fff : ((b[p + 6] | b[p + 7] << 8) & 0x3fff) - 1, h = lossless ? q >>> 14 & 0x3fff : ((b[p + 8] | b[p + 9] << 8) & 0x3fff) - 1; if (!lossless && !at(12, 'VP8 ')) return b;
      head = join(head, raw('VP8X'), le(10), [4 | (q >>> 28 & 1) << 4, 0, 0, 0], le(w).slice(0, 3), le(h).slice(0, 3)); } // la forme simple du WebP n'a pas de place pour des infos : on passe à la forme étendue
    const r = join(head, rest, rest.length & 1 ? [0] : [], raw('XMP '), le(x.length), x, x.length & 1 ? [0] : []); r.set(le(r.length - 8), 4); return r;
  }
  if (at(4, 'ftypavif')) return join(b, box('uuid', raw('\xbe\x7a\xcf\xcb\x97\xa9\x42\xe8\x9c\x71\x99\x94\x91\xe3\xaf\xac'), x)); // à la fin : aucune adresse du fichier ne bouge
  if (b[0] === 0xff && b[1] === 0x0a) return join(raw('\0\0\0\x0cJXL \r\n\x87\n'), box('ftyp', raw('jxl \0\0\0\0jxl ')), box('xml ', x), box('jxlc', b)); // le JPEG XL nu n'a pas de place pour des infos : on passe à la forme en boîtes
  return b;
}

const num = ([, type, count, raw], i = 0) => { const v = new DataView(raw.buffer, raw.byteOffset); return type === 5 ? v.getUint32(i * 8, true) / v.getUint32(i * 8 + 4, true) : type === 10 ? v.getInt32(i * 8, true) / v.getInt32(i * 8 + 4, true) : type === 3 ? v.getUint16(i * 2, true) : type === 4 ? v.getUint32(i * 4, true) : raw[i]; }, txt = q => new TextDecoder().decode(q[3]).replace(/\0.*$/s, '').trim();
// En clair : { camera, lens, date, speed, open, iso, zoom, lat, lon }, seulement ce qui est connu.
export function facts(x) {
  if (!x) return {}; const get = (l, id) => l.find(q => q[0] === id), out = {}, put = (k, v) => { if (v) out[k] = v; }, m = id => get(x.main, id), s = id => get(x.shot, id), g = id => get(x.gps, id), n = (q, f) => { const v = q && num(q); return Number.isFinite(v) && v > 0 ? f(v) : ''; };
  const brand = m(0x10f) ? txt(m(0x10f)) : '', model = m(0x110) ? txt(m(0x110)) : ''; put('camera', model.toLowerCase().startsWith(brand.split(' ')[0].toLowerCase()) ? model : `${brand} ${model}`.trim()); if (s(0xa434)) put('lens', txt(s(0xa434)));
  const d = s(0x9003) && /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d)/.exec(txt(s(0x9003))); if (d) put('date', new Date(+d[1], d[2] - 1, +d[3], +d[4], +d[5]));
  put('speed', n(s(0x829a), v => (v < .4 ? `1/${Math.round(1 / v)} s` : `${Math.round(v * 10) / 10} s`))); put('open', n(s(0x829d), v => `f/${Math.round(v * 10) / 10}`)); put('iso', n(s(0x8827), v => `ISO ${v}`)); put('zoom', n(s(0x920a), v => `${Math.round(v)} mm`));
  if (g(2)?.[2] === 3 && g(4)?.[2] === 3) { const deg = (q, ref, neg) => (num(q) + num(q, 1) / 60 + num(q, 2) / 3600) * (ref && txt(ref) === neg ? -1 : 1), a = deg(g(2), g(1), 'S'), b = deg(g(4), g(3), 'W'); if (Number.isFinite(a + b)) { out.lat = a; out.lon = b; } }
  return out;
}
