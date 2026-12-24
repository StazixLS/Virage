// « Vérifier l'image » : lit ce que le fichier dit de lui-même (IA, retouche). Rien n'est deviné d'après les pixels.
// Une trace peut manquer ou être fausse : la signature Content Credentials est lue, pas vérifiée.
const text = b => new TextDecoder().decode(b), latin = b => new TextDecoder('latin1').decode(b), be = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0, MAX = 6.4e7, TEXT = 2e6;
const AI = /midjourney|dall[·\-\s]?e\b|stable diffusion|comfyui|automatic1111|invokeai|novelai|ideogram|bing image creator/i;
const EDITOR = /photoshop|lightroom|camera raw|\bgimp\b|affinity|capture one|snapseed|pixelmator|photomator|darktable|rawtherapee|luminar|\bdxo\b|picsart|canva|photopea|paint\.net|\bvsco\b|facetune|photoscape|acdsee|\bon1\b|topaz|photodirector|paintshop|krita|polarr|fotor|remini|meitu|lightleap|pixlr|photoroom|\bvirage\b/i;
// Mots exacts de l'IPTC. « composite » ou « algorithmicMedia » ne disent pas qu'une IA générative a servi.
const SOURCE = { trainedAlgorithmicMedia: 'made', compositeWithTrainedAlgorithmicMedia: 'edited', compositeSynthetic: 'edited', humanEdits: 'touched', minorHumanEdits: 'touched', algorithmicallyEnhanced: 'touched' };
const TOUCH = new Set(['edited', 'color_adjustments', 'adjustedColor', 'cropped', 'drawing', 'filtered', 'placed', 'removed', 'changedSpeed', 'enhanced'].map(a => 'c2pa.' + a));
const source = v => (typeof v === 'string' ? SOURCE[v.trim().split('/').pop()] : undefined);

// Lit le fichier par morceaux : un RAW de 100 Mo n'est jamais chargé en entier.
function reader(file) {
  let from = 0, buf = new Uint8Array(0);
  return async (at, n) => { if (!(at >= 0) || at + n > file.size || n > MAX) throw Error('hors du fichier'); if (at < from || at + n > from + buf.length) { buf = new Uint8Array(await file.slice(at, at + Math.max(n, 65536)).arrayBuffer()); from = at; } return buf.subarray(at - from, at - from + n); };
}
async function unpack(b, how) { // taille bornée : un petit fichier peut se déplier à l'infini
  const r = new Blob([b]).stream().pipeThrough(new DecompressionStream(how)).getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; if ((n += value.length) > MAX) { await r.cancel(); throw Error('trop gros'); } parts.push(value); } return new Uint8Array(await new Blob(parts).arrayBuffer());
}

// ---------- Content Credentials (C2PA) : des boîtes JUMBF qui contiennent du CBOR ----------
export function cbor(b) {
  let i = 0; const v = new DataView(b.buffer, b.byteOffset, b.length), need = n => { if (i + n > b.length) throw Error('CBOR coupé'); };
  const item = deep => { if (deep > 40) throw Error('CBOR trop profond'); need(1); const h = b[i++], kind = h >> 5, low = h & 31; let n = low;
    if (low > 23 && low < 28) { const k = 1 << (low - 24); need(k); n = kind === 7 ? 0 : k === 1 ? v.getUint8(i) : k === 2 ? v.getUint16(i) : k === 4 ? v.getUint32(i) : Number(v.getBigUint64(i)); i += k; } else if (low > 27 && low < 31) throw Error('CBOR inconnu');
    const open = low === 31, more = k => { if (!open) return k < n; need(1); if (b[i] === 255) { i++; return false; } return true; };
    if (kind === 0) return n; if (kind === 1) return -1 - n;
    if (kind === 2 || kind === 3) { if (open) { const l = []; for (let k = 0; more(k); k++) l.push(item(deep + 1)); return kind === 3 ? l.join('') : l; } need(n); const s = b.subarray(i, i + n); i += n; return kind === 3 ? text(s) : s; }
    if (kind === 4) { const l = []; for (let k = 0; more(k); k++) l.push(item(deep + 1)); return l; }
    if (kind === 5) { const o = Object.create(null); for (let k = 0; more(k); k++) { const key = item(deep + 1); o[String(key)] = item(deep + 1); } return o; }
    if (kind === 6) return item(deep + 1); return low === 20 ? false : low === 21 ? true : null; };
  return item(0);
}
function boxes(b) { const out = []; for (let i = 0; i + 8 <= b.length;) { let n = be(b, i), h = 8; if (n === 1) { if (i + 16 > b.length) break; n = be(b, i + 8) * 2 ** 32 + be(b, i + 12); h = 16; } else if (n === 0) n = b.length - i; if (n < h || i + n > b.length) throw Error('boîte coupée'); out.push({ type: latin(b.subarray(i + 4, i + 8)), data: b.subarray(i + h, i + n), all: b.subarray(i, i + n) }); i += n; } return out; }
function jumb(b) { const [d, ...kids] = boxes(b); if (d?.type !== 'jumd') throw Error('JUMBF inconnu'); const end = d.data.indexOf(0, 17); return { kind: latin(d.data.subarray(0, 4)), label: d.data[16] & 2 ? text(d.data.subarray(17, end < 0 ? undefined : end)) : '', kids }; }
const nest = kids => kids.filter(k => k.type === 'jumb').map(k => jumb(k.data)), value = j => { const c = j.kids.find(k => k.type === 'cbor' || k.type === 'json'); if (!c) throw Error('contenu inconnu'); return c.type === 'json' ? JSON.parse(text(c.data)) : cbor(c.data); };
const agent = a => (typeof a === 'string' ? a : a?.name ? `${a.name} ${typeof a.version === 'string' ? a.version : ''}`.trim() : ''), list = v => (Array.isArray(v) ? v : v ? [v] : []);

async function credentials(stores) { // la dernière déclaration est celle de l'image ; les autres racontent d'où elle vient
  const all = new Map(), out = { found: [], sealed: false }; let last;
  for (const s of stores) for (let m of nest(boxes(s).filter(q => q.type === 'jumb')).flatMap(q => nest(q.kids))) {
    if (m.kind === 'c2cm') { last = m.label; try { m = nest(boxes(await unpack(m.kids.find(k => k.type === 'brob').data, 'brotli')))[0]; } catch (err) { console.warn(err); out.sealed = true; continue; } }
    all.set(m.label, m); last = m.label;
  }
  const read = (label, seen) => { const m = all.get(label); if (!m) { out.sealed = true; return []; } if (seen.has(label)) return []; seen.add(label); const got = [], kids = nest(m.kids), claim = kids.find(k => /^c2pa\.claim(\.v2)?$/.test(k.label)); let who = '';
    try { const c = value(claim); who = agent(list(c.claim_generator_info)[0]) || String(c.claim_generator ?? '').split(' ')[0].replace(/[_/]/g, ' '); } catch { out.sealed = true; }
    for (const a of kids.filter(k => k.label === 'c2pa.assertions').flatMap(k => nest(k.kids))) try {
      if (/^c2pa\.actions(\.v2)?(__\d+)?$/.test(a.label)) { const v = value(a); for (const q of [...list(v.actions), ...list(v.templates)]) { const by = agent(q.softwareAgent) || agent(list(v.softwareAgents)[q.softwareAgentIndex]) || who, s = source(q.digitalSourceType);
        if (s === 'made' && q.action !== 'c2pa.created') got.push({ kind: 'edited', who: by }); else if (s) got.push({ kind: s, who: by }); else if (TOUCH.has(q.action)) got.push({ kind: 'touched', who: by }); else if (/\/(digital|computational)Capture$/.test(q.digitalSourceType)) got.push({ kind: 'camera', who: by }); } }
      else if (/^c2pa\.ingredient(\.v\d)?(__\d+)?$/.test(a.label)) { const v = value(a), url = (v.activeManifest ?? v.c2pa_manifest)?.url; if (!url || v.relationship === 'inputTo') continue; const old = read(/\/c2pa\/([^/]+)/.exec(url)?.[1], seen);
        got.push(...(v.relationship === 'parentOf' ? old : old.filter(q => q.kind === 'made' || q.kind === 'edited').map(q => ({ ...q, kind: 'edited' })))); } // une image d'IA collée dans une photo : la photo est retouchée, pas créée
    } catch (err) { console.warn(err); out.sealed = true; }
    if (!got.length) got.push({ kind: 'seal', who }); return got; };
  if (last) out.found = read(last, new Set()).map(q => ({ ...q, where: 'c2pa' })); else out.sealed = true; return out;
}

// ---------- Infos du fichier : XMP, EXIF, textes PNG ----------
function program(who) { return AI.test(who) ? [{ kind: 'ai', who, where: 'info' }] : EDITOR.test(who) ? [{ kind: 'touched', who, where: 'info' }] : []; }
function xmp(s) { s = s.replace(/<xmpMM:(Pantry|Ingredients)\b.*?<\/xmpMM:\1>/gs, ''); // les images collées dedans ont leurs propres infos
  const get = name => { const m = new RegExp(`:${name}(?:\\s*=\\s*["']([^"']*)|(?:\\s+rdf:resource\\s*=\\s*["']([^"']*)|[^>]*>\\s*(?:<rdf:\\w+[^>]*>\\s*)*([^<]*)))`).exec(s); return (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').replace(/&(amp|quot|apos|lt|gt);/g, (_, k) => ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' })[k]).trim(); };
  const out = [], tool = get('CreatorTool'), credit = get('Credit'), system = get('AISystemUsed'), kind = source(get('DigitalSourceType')); if (kind) out.push({ kind, who: system || (/\bAI\b|clean up/i.test(credit) ? credit : tool), where: 'info' });
  else if (/^made with google ai/i.test(credit)) out.push({ kind: 'made', who: 'Google AI', where: 'info' }); else if (/^edited with google ai|apple photos clean up/i.test(credit)) out.push({ kind: 'edited', who: credit, where: 'info' }); else if (system) out.push({ kind: 'ai', who: system, where: 'info' });
  return { found: [...out, ...program(tool)], remote: /^https?:/.test(get('provenance')) }; }
const recipe = s => (/\bSteps: \d+, Sampler: /.test(s) ? [{ kind: 'ai', who: 'Stable Diffusion', where: 'recipe' }] : /"class_type"\s*:/.test(s) ? [{ kind: 'ai', who: 'ComfyUI', where: 'recipe' }] : []);
function png(key, s) { if (key === 'XML:com.adobe.xmp') return null; if (/^(invokeai_(metadata|graph|workflow)|sd-metadata)$/.test(key)) return [{ kind: 'ai', who: 'InvokeAI', where: 'recipe' }]; if (key === 'parameters' || key === 'prompt') return recipe(s); if (key === 'Software') return program(s); if (key === 'Description' && /\bJob ID: [0-9a-f]{8}-[0-9a-f-]{27}/i.test(s)) return [{ kind: 'ai', who: 'Midjourney', where: 'recipe' }]; return []; }
async function tiff(get, add, whole) { // whole : le fichier est lui-même un TIFF ou un RAW ; sinon c'est un bloc EXIF. Signature illisible : réserve vide, donc « sealed »
  const h = await get(0, 8), le = h[0] === 0x49, num = (b, i, n) => { const v = new DataView(b.buffer, b.byteOffset + i, n); return n === 2 ? v.getUint16(0, le) : v.getUint32(0, le); }, todo = [num(h, 4, 4)], seen = new Set();
  for (let at; (at = todo.shift()) && seen.size < 20;) { if (seen.has(at)) continue; seen.add(at); const n = num(await get(at, 2), 0, 2), dir = await get(at + 2, n * 12), next = await get(at + 2 + n * 12, 4).then(b => num(b, 0, 4), () => 0);
    for (let k = 0; k < n; k++) { const p = k * 12, id = num(dir, p, 2), len = num(dir, p + 4, 4) * ({ 3: 2, 4: 4 }[num(dir, p + 2, 2)] ?? 1), raw = () => (len > 4 ? get(num(dir, p + 8, 4), len) : dir.subarray(p + 8, p + 8 + len));
      if (id === 0x8769) todo.push(num(dir, p + 8, 4)); else if (id === 0x131) add(program(text(await raw()).split('\0')[0].trim())); else if ([0x10e, 0x10f, 0x110, 0x9286].includes(id) && len < TEXT) add(recipe(latin(await raw()).replace(/\0/g, ''))); else if (whole && id === 700 && len < TEXT) add.xmp(text(await raw())); else if (whole && id === 0xcd41) add.stores.push(await Promise.resolve().then(raw).catch(() => new Uint8Array(0))); }
    if (next) todo.push(next); }
}

// Rend { verdict, found: [{ kind, who, where }], sealed }.
// verdict : made (créée par une IA), edited (retouchée à l'IA), ai (une IA, sans dire comment), touched, sealed (signature illisible), none, blind (format sans lecture).
export async function inspect(file) {
  const get = reader(file), found = [], stores = []; let sealed = false, remote = false; const add = l => found.push(...l); add.stores = stores; add.xmp = s => { const q = xmp(s); add(q.found); remote ||= q.remote; };
  const part = async f => { try { await f(); } catch (err) { console.warn(err); return false; } return true; }, exif = b => part(async () => { const s = latin(b.subarray(0, 6)) === 'Exif\0\0' ? b.subarray(6) : b; await tiff(reader(new Blob([s])), add); }), seal = async f => { if (!await part(f)) sealed = true; };
  const head = file.size > 16 ? latin(await get(0, 16)) : '', kind = head.startsWith('\xff\xd8\xff') ? 'jpg' : head.slice(1, 4) === 'PNG' ? 'png' : head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP' ? 'webp' : /^(II\*\0|MM\0\*|II[RU]\0)/.test(head) ? 'tiff' : head.slice(4, 8) === 'ftyp' || head.slice(4, 8) === 'JXL ' ? 'box' : '';
  if (kind === 'jpg') { const jumbf = new Map(); await part(async () => { for (let i = 2; ;) { const h = await get(i, 4); if (h[0] !== 0xff) break; if (h[1] === 0xff) { i++; continue; } if (h[1] === 0xda || h[1] === 0xd9) break; const n = (h[2] << 8) | h[3], m = h[1]; if (m === 0xe1 || m === 0xeb) { const b = await get(i + 4, n - 2), s = latin(b.subarray(0, 29));
      if (m === 0xe1 && s.startsWith('Exif\0\0')) await exif(b); else if (m === 0xe1 && s === 'http://ns.adobe.com/xap/1.0/\0') add.xmp(text(b.subarray(29))); // shortcut: l'XMP « étendu » (plus de 64 ko) n'est pas lu, les champs cherchés sont dans le premier bloc
      else if (m === 0xeb && s.startsWith('JP') && b.length > 16) { const id = b[2] * 256 + b[3]; if (jumbf.has(id)) jumbf.get(id).push(b.subarray(16)); else jumbf.set(id, [b.subarray(8)]); } } i += 2 + n; } // les morceaux suivants répètent les 8 octets d'en-tête
  }); for (const l of jumbf.values()) { const b = new Uint8Array(await new Blob(l).arrayBuffer()); if (latin(b.subarray(16, 20)) === 'c2pa') stores.push(b); } } // après la boucle : un fichier coupé garde sa signature, même illisible
  if (kind === 'png') await part(async () => { for (let i = 8; i + 12 <= file.size;) { const h = await get(i, 8), n = be(h, 0), type = latin(h.subarray(4)); if (type === 'IEND') break;
      if (type === 'caBX') await seal(async () => { stores.push(await get(i + 8, n)); }); else if (type === 'eXIf') await exif(await get(i + 8, n)); else if (/^(tEXt|zTXt|iTXt)$/.test(type) && n < TEXT) await part(async () => { const b = await get(i + 8, n), z = b.indexOf(0), key = latin(b.subarray(0, z)); let at = z + 1, packed = type === 'zTXt'; if (packed) at++; if (type === 'iTXt') { packed = !!b[at]; at = b.indexOf(0, b.indexOf(0, at + 2) + 1) + 1; }
        const s = text(packed ? await unpack(b.subarray(at), 'deflate') : b.subarray(at)), l = png(key, s); if (l) add(l); else add.xmp(s); }); i += 12 + n; } });
  if (kind === 'webp') await part(async () => { for (let i = 12; i + 8 <= file.size;) { const h = await get(i, 8), type = latin(h.subarray(0, 4)), n = new DataView(h.buffer, h.byteOffset + 4, 4).getUint32(0, true), data = async () => await get(i + 8, n); if (type === 'EXIF') await exif(await data()); else if (type === 'XMP ') add.xmp(text(await data())); else if (type === 'C2PA') await seal(async () => { stores.push(await data()); }); i += 8 + n + (n & 1); } });
  if (kind === 'tiff') await part(() => tiff(get, add, true));
  if (kind === 'box') await part(async () => { let old = null; for (let i = 0; i + 8 <= file.size;) { const h = await get(i, Math.min(32, file.size - i)), type = latin(h.subarray(4, 8)); let n = be(h, 0), top = 8; if (n === 1) { n = be(h, 8) * 2 ** 32 + be(h, 12); top = 16; } else if (n === 0) n = file.size - i; if (n < top) break; const data = async () => await get(i + top, n - top);
      const take = async (t, b) => { if (t === 'xml ') add.xmp(text(b)); else if (t === 'Exif') await exif(b.subarray(4 + be(b, 0))); };
      if (type === 'uuid' && [...h.subarray(top, top + 16)].map(q => q.toString(16).padStart(2, '0')).join('') === 'd8fec3d61b0e483c92975828877ec481') await seal(async () => { const b = await data(), z = b.indexOf(0, 20), what = latin(b.subarray(20, z)); if (!['manifest', 'original', 'update'].includes(what)) return; const at = latin(b.subarray(z + 5, z + 9)) === 'jumb' ? z + 1 : z + 9; stores.push(b.subarray(at, at + be(b, at))); });
      else if (type === 'jumb') await seal(async () => { const b = await get(i, n); if (jumb(boxes(b)[0].data).label === 'c2pa') stores.push(b); }); else if (type === 'brob') { const b = await data(), t = latin(b.subarray(0, 4)); if (t === 'jumb' || t === 'xml ' || t === 'Exif') await seal(async () => { const u = await unpack(b.subarray(4), 'brotli'); if (t === 'jumb') { const w = new Uint8Array(u.length + 8); new DataView(w.buffer).setUint32(0, w.length); w.set([106, 117, 109, 98], 4); w.set(u, 8); stores.push(w); } else await take(t, u); }); } else if (type === 'xml ' || type === 'Exif') await take(type, await data()); else if (type === 'meta') old = true; i += n; }
    if (old && file.size <= MAX) { const b = await get(0, file.size), s = latin(b); for (let i = 0; (i = s.indexOf('<x:xmpmeta', i)) >= 0;) { const end = s.indexOf('</x:xmpmeta>', i); if (end < 0 || end - i > TEXT) break; add.xmp(text(b.subarray(i, end))); i = end; } const e = s.indexOf('Exif\0\0'); if (e >= 0) await exif(b.slice(e, e + 262144)); } }); // shortcut: dans un HEIC ou un AVIF, l'XMP et l'EXIF sont cherchés par leur début, sans suivre la table des morceaux
  if (stores.length) await seal(async () => { const q = await credentials(stores); add(q.found); if (q.sealed) sealed = true; }); else if (remote) sealed = true;
  const uniq = [...new Map(found.map(q => ({ ...q, who: String(q.who ?? '').replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 80) })).map(q => [`${q.kind}|${q.who}|${q.where}`, q])).values()].slice(0, 12);
  return { verdict: ['made', 'edited', 'ai', 'touched'].find(k => uniq.some(q => q.kind === k)) ?? (sealed ? 'sealed' : kind ? 'none' : 'blind'), found: uniq, sealed };
}
