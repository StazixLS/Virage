// Fichier .virage : la photo d'origine, les réglages et tout ce qu'il faut pour reprendre ailleurs. Sert aussi à sauvegarder les préférences.
// 8 octets « VIRAGE01 », longueur de l'en-tête (4 octets), en-tête JSON, puis les morceaux bout à bout.
import * as disk from './disk.js';
import { tr } from './i18n.js';
import * as M from './math.js';
import { cleanLook } from './tools.js';
import { NIBS } from './nibs.js';
import { SHAPES, MODES, tidy } from './layers.js';
const MAGIC = 'VIRAGE01', ID = /^[a-z0-9]{1,40}$/, HEX = /^#[0-9a-f]{6}$/i, MIME = 'application/x-virage';
export const isProject = f => /\.virage$/i.test(f.name);

function write(head, parts) { // parts : [{ kind, id, blob }]
  const h = new TextEncoder().encode(JSON.stringify({ v: 1, ...head, parts: parts.map(p => ({ kind: p.kind, id: p.id, type: p.blob.type, size: p.blob.size })) }));
  return new Blob([MAGIC, new Uint32Array([h.length]), h, ...parts.map(p => p.blob)], { type: MIME });
}
// Le même projet rangé dans une vraie photo JPEG, après l'image : la galerie montre la photo, Virage retrouve tout. À la fin : « VIRAGEIN », puis la longueur du projet (4 octets).
export const wrap = (jpeg, project) => new Blob([jpeg, project, 'VIRAGEIN', new Uint32Array([project.size])], { type: 'image/jpeg' });
export async function inside(file) {
  if (file.size < 24 || !(file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name))) return null; const end = await file.slice(-12).arrayBuffer(); if (new TextDecoder().decode(end.slice(0, 8)) !== 'VIRAGEIN') return null;
  const n = new DataView(end).getUint32(8, true); return n && n + 12 < file.size ? Object.assign(new File([file.slice(file.size - 12 - n, file.size - 12)], file.name.replace(/(\.virage)?\.\w+$/i, '') + '.virage', { type: MIME }), { photo: file }) : null;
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
    if (!ID.test(id) || !['heal', 'image', 'lut', 'mask', 'font'].includes(kind)) continue; const key = { heal: 'h:', image: '', lut: 'l:', mask: 'm:', font: 'p:' }[kind] + id; if (await disk.get(key)) continue;
    if (kind === 'image' || (kind === 'font' && blob.size < 4e7)) await disk.put(key, blob); else if (kind === 'heal' && blob.size % 4 === 0) await disk.put(key, new Int16Array(await blob.arrayBuffer()));
    else if (kind === 'mask') { const [w, h, n] = new Uint32Array(await blob.slice(0, 12).arrayBuffer()), d = new Uint8Array(await blob.slice(12).arrayBuffer()); if (w > 0 && h > 0 && w <= 4096 && h <= 4096 && [1, 3, 4].includes(n) && d.length === w * h * n) await disk.put(key, { w, h, n, d }); }
    else if (kind === 'lut') { const data = new Float32Array(await blob.arrayBuffer()), n = Math.round(Math.cbrt(data.length / 3)); if (n > 1 && n <= 65 && n ** 3 * 3 === data.length && data.every(Number.isFinite)) await disk.put(key, { n, data }); }
  }
}
const piece = async (kind, id, prefix) => { const v = await disk.get(prefix + id); return v && { kind, id, blob: v instanceof Blob ? v : v.d ? new Blob([new Uint32Array([v.w, v.h, v.n]), v.d]) : new Blob([v.data ?? v]) }; };
const lutPiece = id => piece('lut', id, 'l:');

// Une IA a-t-elle fabriqué des pixels ici ? Un détourage n'en crée pas : il ne compte pas. shortcut: les photos fusionnées (rafale, panorama) ne transmettent pas l'info.
export const byAI = e => e.heals.some(q => q.ai && !q.cov) || e.strokes.some(q => q.gen) || e.layers.some(l => l.gen || (l.src?.e?.heals && byAI(l.src.e)));
export const masksOf = e => new Set([e.sel, ...e.strokes.flatMap(q => [q.m, q.k]), ...e.heals.filter(q => q.ai).map(q => q.id)].filter(Boolean));
const fontPiece = async id => { const v = await piece('font', id, 'p:'); return v && [v]; }, fontsIn = (all, ids) => Object.fromEntries(Object.entries(all).filter(([id]) => ids.has(id)));
export const cleanFonts = v => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([id, n]) => ID.test(id) && typeof n === 'string').slice(0, 200).map(([id, n]) => [id, n.slice(0, 60)]));
export async function pack(p, all = {}) {
  const parts = [{ kind: 'photo', id: '', blob: p.file }];
  for (const q of p.e.heals) if (!q.ai) parts.push(await piece('heal', q.id, 'h:')); for (const id of masksOf(p.e)) parts.push(await piece('mask', id, 'm:')); for (const id of new Set(p.e.layers.map(l => l.id).filter(Boolean))) parts.push(await piece('image', id, '')); if (p.e.lut) parts.push(await lutPiece(p.e.lut));
  if (parts.includes(undefined)) throw new Error(tr`« ${p.file.name} » : un morceau de la retouche est introuvable sur cet appareil. Le projet serait incomplet.`);
  const fonts = fontsIn(all, new Set(p.e.layers.map(l => l.f?.startsWith('p:') && l.f.slice(2)))); for (const id in fonts) parts.push(...await fontPiece(id) ?? []);
  return write({ kind: 'photo', name: p.file.name, e: p.e, fonts }, parts);
}
export async function unpack({ head, parts }, def) {
  const photo = parts.find(p => p.kind === 'photo'); if (!photo) throw new Error('pas de photo'); await store(parts);
  return { file: new File([photo.blob], String(head.name ?? 'photo').slice(0, 200), { type: photo.blob.type }), e: cleanEdit(head.e, def), fonts: cleanFonts(head.fonts) };
}
export async function packPrefs(prefs) { return write({ kind: 'prefs', prefs }, (await Promise.all([...[...new Set(Object.values(prefs.presets ?? {}).map(e => e.lut).filter(Boolean))].map(lutPiece), ...Object.keys(prefs.fonts ?? {}).map(id => piece('font', id, 'p:'))])).filter(Boolean)); }
export const unpackPrefs = async ({ head, parts }) => { await store(parts); return head.prefs ?? {}; };

// Un projet peut venir de n'importe qui : on ne garde que ce qu'on connaît, borné.
const num = (v, a, b, d) => (Number.isFinite(v) ? M.clamp(v, a, b) : d), list = (v, n) => (Array.isArray(v) ? v.slice(0, n).filter(q => q && typeof q === 'object') : []), int = (v, a, b) => Math.round(num(v, a, b, a));
export const cleanLut = v => (typeof v === 'string' && ID.test(v) ? v : '');
export function cleanEdit(raw, def) {
  raw = raw && typeof raw === 'object' ? raw : {}; const e = cleanLook(raw, def), c = raw.crop ?? {}; e.lut = cleanLut(raw.lut); e.spread = raw.spread === true; e.sel = cleanLut(raw.sel);
  e.crop = { ...M.newCrop(), cx: num(c.cx, -1, 1, 0), cy: num(c.cy, -1, 1, 0), w: num(c.w, .001, 1, 1), h: num(c.h, .001, 1, 1), a: num(c.a, -45, 45, 0), r: int(c.r, 0, 3), f: c.f ? 1 : 0, ratio: num(c.ratio, 0, 100, 0), auto: c.auto !== false };
  e.strokes = list(raw.strokes, 5000).filter(s => Array.isArray(s.p) && s.p.length >= 3 && s.p.length % 3 === 0 && s.p.length < 3e5 && s.p.every(v => Number.isFinite(v) && Math.abs(v) < 100) && (!s.g || s.p.length === 6)).map(s => ({ r: num(s.r, 0, 2, .05), h: num(s.h, 0, 1, 0), o: num(s.o, 0, 1, 1), ...(s.x ? { x: 1 } : {}), ...(HEX.test(s.c) ? { c: s.c } : { z: int(s.z, 0, 5) }), ...(cleanLut(s.k) ? { k: s.k } : {}), ...(s.t !== 'brush' && Object.hasOwn(NIBS, s.t ?? '') ? { t: s.t } : {}), ...(['line', 'disc'].includes(s.g) ? { g: s.g } : {}), ...(typeof s.m === 'string' && ID.test(s.m) ? { m: s.m, ...(s.su ? { su: 1 } : {}), ...(s.ai ? { ai: 1 } : {}), ...(s.gen ? { gen: 1 } : {}), gr: num(s.gr, -100, 100, 0), so: num(s.so, 0, 100, 0) } : {}), p: s.p }));
  e.zones = list(raw.zones, 6).map(z => ({ exp: num(z.exp, -3, 3, 0), ...Object.fromEntries(['con', 'hi', 'sh', 'temp', 'sat', 'cla', 'dark', 'pale', 'flo', 'fad'].map(k => [k, num(z[k], -100, 100, 0)])), inv: z.inv ? 1 : 0, ...(z.off ? { off: 1 } : {}), col: HEX.test(z.col) ? z.col : 0, ...(typeof z.n === 'string' && z.n.trim() ? { n: z.n.trim().slice(0, 24) } : {}) })); if (!e.zones.length) delete e.zones;
  e.layers = list(raw.layers, 200).filter(l => (['text', 'img', 'dir'].includes(l.t) || Object.hasOwn(SHAPES, l.t ?? '')) && (!['img', 'dir'].includes(l.t) || ID.test(l.id))).map(l => ({ t: l.t, x: num(l.x, -5, 5, 0), y: num(l.y, -5, 5, 0), s: num(l.s, .001, 5, .1), a: num(l.a, -360, 360, 0), o: num(l.o, 0, 100, 100), c: HEX.test(l.c) ? l.c : '#ffffff',
    ...(l.s2 ? { s2: num(l.s2, .001, 5, .1) } : {}), ...Object.fromEntries(['b', 'it', 'sh', 'off', 'bg', 'bh', 'in', 'lk', 'gr', 'nf', 'gen'].filter(k => l[k]).map(k => [k, true])), ...Object.fromEntries(['out', 'c2', 'sc', 'st', 'bx', 'dc'].filter(k => HEX.test(l[k])).map(k => [k, l[k]])), ...Object.fromEntries([['sb', 0, 100], ['so', 0, 100], ['sd', 0, 100], ['ga', -360, 360], ['gz', 5, 300], ['gd', -100, 100], ['gx', -100, 100], ['gy', -100, 100], ['d3', 0, 100], ['da', -360, 360], ['kx', -60, 60], ['ky', -60, 60], ['cv', -100, 100], ['ls', -20, 200], ['sw', 0, 60], ['rd', 0, 100]].filter(([k]) => Number.isFinite(l[k])).map(([k, a, b]) => [k, num(l[k], a, b, 0)])), ...(l.bm && Object.hasOwn(MODES, l.bm) ? { bm: l.bm } : {}), ...(['left', 'center', 'right'].includes(l.al) ? { al: l.al } : {}),
    ...(l.nm ? { nm: String(l.nm).slice(0, 60) } : {}), ...(typeof l.g === 'string' && ID.test(l.g) ? { g: l.g } : {}), ...(l.t === 'dir' ? { id: l.id, ...(l.cl ? { cl: true } : {}) } : {}), ...(HEX.test(l.c2) && Array.isArray(l.gs) && l.gs.length > 1 && l.gs.length <= 12 && l.gs.every(q => Array.isArray(q) && Number.isFinite(q[0]) && HEX.test(q[1])) ? { gs: l.gs.map(q => [num(q[0], 0, 100, 0), q[1], ...(Number.isFinite(q[2]) ? [num(q[2], 0, 100, 100)] : [])]).sort((a, b) => a[0] - b[0]) } : {}),
    ...(l.t === 'text' ? { text: String(l.text ?? '').slice(0, 2000), f: String(l.f ?? '').slice(0, 40) } : {}), ...(l.t === 'img' ? { id: l.id, w: int(l.w, 1, 1e5), h: int(l.h, 1, 1e5), ...(l.ar ? { ar: num(l.ar, .02, 50, 1) } : {}), ...(HEX.test(l.bd) ? { bd: l.bd } : {}), ...Object.fromEntries(['mx', 'my', 'pola'].filter(k => l[k]).map(k => [k, true])), ...(Number.isFinite(l.bw) ? { bw: num(l.bw, 0, 30, 4.5) } : {}), ...Object.fromEntries(['px', 'py'].filter(k => Number.isFinite(l[k])).map(k => [k, num(l[k], 0, 100, 50)])) } : {}) })); e.layers = tidy(e.layers);
  const inside = v => Number.isFinite(v) && v >= -.5 && v <= 1.5;
  e.heals = list(raw.heals, 500).filter(q => ID.test(q.id) && (q.ai ? [q.x, q.y, q.w, q.h].every(inside) && q.w > 0 && q.h > 0 : ['x', 'y', 'w', 'h', 'gw', 'gh'].every(k => Number.isInteger(q[k]) && q[k] >= 0 && q[k] <= 1024) && q.x + q.w <= q.gw && q.y + q.h <= q.gh)).map(({ id, ai, cov, x, y, w, h, gw, gh, seed }) => (ai ? { id, ai: 1, ...(cov ? { cov: 1 } : {}), x, y, w, h, seed: int(seed, 1, 1e6) } : { id, x, y, w, h, gw, gh, seed: int(seed, 1, 1e6) }));
  return e;
}
