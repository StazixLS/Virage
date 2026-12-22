// Fichier .virage : la photo d'origine, les réglages et tout ce qu'il faut pour reprendre ailleurs. Sert aussi à sauvegarder les préférences.
// 8 octets « VIRAGE01 », longueur de l'en-tête (4 octets), en-tête JSON, puis les morceaux bout à bout.
import * as disk from './disk.js';
import * as M from './math.js';
import { cleanLook } from './tools.js';
const MAGIC = 'VIRAGE01', ID = /^[a-z0-9]{1,40}$/, HEX = /^#[0-9a-f]{6}$/i, MIME = 'application/x-virage';
export const isProject = f => /\.virage$/i.test(f.name);

function write(head, parts) { // parts : [{ kind, id, blob }]
  const h = new TextEncoder().encode(JSON.stringify({ v: 1, ...head, parts: parts.map(p => ({ kind: p.kind, id: p.id, type: p.blob.type, size: p.blob.size })) }));
  return new Blob([MAGIC, new Uint32Array([h.length]), h, ...parts.map(p => p.blob)], { type: MIME });
}
export async function read(file) {
  const top = await file.slice(0, 12).arrayBuffer(), n = top.byteLength === 12 && new TextDecoder().decode(top.slice(0, 8)) === MAGIC ? new DataView(top).getUint32(8, true) : 0;
  if (!n || n > 64e6 || 12 + n > file.size) throw new Error('pas un fichier Virage');
  const head = JSON.parse(await file.slice(12, 12 + n).text()); if (head.v !== 1 || !Array.isArray(head.parts)) throw new Error('version inconnue');
  let at = 12 + n; const parts = head.parts.map(p => { if (!Number.isInteger(p.size) || p.size < 0 || at + p.size > file.size) throw new Error('fichier coupé'); const blob = file.slice(at, at += p.size, String(p.type ?? '')); return { kind: p.kind, id: String(p.id ?? ''), blob }; });
  return { head, parts };
}
// Range dans le navigateur les morceaux reçus, sans jamais remplacer ce qui y est déjà.
async function store(parts) {
  for (const { kind, id, blob } of parts) {
    if (!ID.test(id) || !['heal', 'image', 'lut'].includes(kind)) continue; const key = { heal: 'h:', image: '', lut: 'l:' }[kind] + id; if (await disk.get(key)) continue;
    if (kind === 'image') await disk.put(key, blob); else if (kind === 'heal' && blob.size % 4 === 0) await disk.put(key, new Int16Array(await blob.arrayBuffer()));
    else if (kind === 'lut') { const data = new Float32Array(await blob.arrayBuffer()), n = Math.round(Math.cbrt(data.length / 3)); if (n > 1 && n <= 65 && n ** 3 * 3 === data.length && data.every(Number.isFinite)) await disk.put(key, { n, data }); }
  }
}
const piece = async (kind, id, prefix) => { const v = await disk.get(prefix + id); return v && { kind, id, blob: v instanceof Blob ? v : new Blob([v.data ?? v]) }; };
const lutPiece = id => piece('lut', id, 'l:');

export async function pack(p) {
  const parts = [{ kind: 'photo', id: '', blob: p.file }];
  for (const q of p.e.heals) parts.push(await piece('heal', q.id, 'h:')); for (const id of new Set(p.e.layers.map(l => l.id).filter(Boolean))) parts.push(await piece('image', id, '')); if (p.e.lut) parts.push(await lutPiece(p.e.lut));
  if (parts.includes(undefined)) throw new Error(`« ${p.file.name} » : un morceau de la retouche est introuvable sur cet appareil. Le projet serait incomplet.`);
  return write({ kind: 'photo', name: p.file.name, e: p.e }, parts);
}
export async function unpack({ head, parts }, def) {
  const photo = parts.find(p => p.kind === 'photo'); if (!photo) throw new Error('pas de photo'); await store(parts);
  return { file: new File([photo.blob], String(head.name ?? 'photo').slice(0, 200), { type: photo.blob.type }), e: cleanEdit(head.e, def) };
}
export async function packPrefs(prefs) { return write({ kind: 'prefs', prefs }, (await Promise.all([...new Set(Object.values(prefs.presets ?? {}).map(e => e.lut).filter(Boolean))].map(lutPiece))).filter(Boolean)); }
export const unpackPrefs = async ({ head, parts }) => { await store(parts); return head.prefs ?? {}; };

// Un projet peut venir de n'importe qui : on ne garde que ce qu'on connaît, borné.
const num = (v, a, b, d) => (Number.isFinite(v) ? M.clamp(v, a, b) : d), list = (v, n) => (Array.isArray(v) ? v.slice(0, n).filter(q => q && typeof q === 'object') : []), int = (v, a, b) => Math.round(num(v, a, b, a));
export const cleanLut = v => (typeof v === 'string' && ID.test(v) ? v : '');
export function cleanEdit(raw, def) {
  raw = raw && typeof raw === 'object' ? raw : {}; const e = cleanLook(raw, def), c = raw.crop ?? {}; e.lut = cleanLut(raw.lut); e.spread = raw.spread === true;
  e.crop = { ...M.newCrop(), cx: num(c.cx, -1, 1, 0), cy: num(c.cy, -1, 1, 0), w: num(c.w, .001, 1, 1), h: num(c.h, .001, 1, 1), a: num(c.a, -45, 45, 0), r: int(c.r, 0, 3), f: c.f ? 1 : 0, ratio: num(c.ratio, 0, 100, 0), auto: c.auto !== false };
  e.strokes = list(raw.strokes, 5000).filter(s => Array.isArray(s.p) && s.p.length >= 3 && s.p.length % 3 === 0 && s.p.length < 3e5 && s.p.every(v => Number.isFinite(v) && Math.abs(v) < 100) && (!s.g || s.p.length === 6)).map(s => ({ r: num(s.r, 0, 2, .05), h: num(s.h, 0, 1, 0), o: num(s.o, 0, 1, 1), ...(s.x ? { x: 1 } : {}), ...(HEX.test(s.c) ? { c: s.c } : { z: int(s.z, 0, 5) }), ...(['line', 'disc'].includes(s.g) ? { g: s.g } : {}), p: s.p }));
  e.zones = list(raw.zones, 6).map(z => ({ exp: num(z.exp, -3, 3, 0), ...Object.fromEntries(['con', 'hi', 'sh', 'temp', 'sat', 'cla', 'dark', 'pale'].map(k => [k, num(z[k], -100, 100, 0)])), inv: z.inv ? 1 : 0, col: HEX.test(z.col) ? z.col : 0 })); if (!e.zones.length) delete e.zones;
  e.layers = list(raw.layers, 200).filter(l => ['text', 'img', 'rect', 'disc'].includes(l.t) && (l.t !== 'img' || ID.test(l.id))).map(l => ({ t: l.t, x: num(l.x, -5, 5, 0), y: num(l.y, -5, 5, 0), s: num(l.s, .001, 5, .1), a: num(l.a, -360, 360, 0), o: num(l.o, 0, 100, 100), c: HEX.test(l.c) ? l.c : '#ffffff',
    ...(l.s2 ? { s2: num(l.s2, .001, 5, .1) } : {}), ...Object.fromEntries(['b', 'it', 'sh', 'off'].filter(k => l[k]).map(k => [k, true])), ...(HEX.test(l.out) ? { out: l.out } : {}), ...(['left', 'center', 'right'].includes(l.al) ? { al: l.al } : {}),
    ...(l.t === 'text' ? { text: String(l.text ?? '').slice(0, 2000), f: String(l.f ?? '').slice(0, 40) } : {}), ...(l.t === 'img' ? { id: l.id, w: int(l.w, 1, 1e5), h: int(l.h, 1, 1e5), ...(l.ar ? { ar: num(l.ar, .02, 50, 1) } : {}), ...(HEX.test(l.bd) ? { bd: l.bd } : {}), ...(l.mx ? { mx: true } : {}), ...Object.fromEntries(['px', 'py', 'rd'].filter(k => Number.isFinite(l[k])).map(k => [k, num(l[k], 0, 100, 50)])) } : {}) }));
  e.heals = list(raw.heals, 500).filter(q => ID.test(q.id) && ['x', 'y', 'w', 'h', 'gw', 'gh'].every(k => Number.isInteger(q[k]) && q[k] >= 0 && q[k] <= 1024) && q.x + q.w <= q.gw && q.y + q.h <= q.gh).map(({ id, x, y, w, h, gw, gh, seed }) => ({ id, x, y, w, h, gw, gh, seed: int(seed, 1, 1e6) }));
  return e;
}
