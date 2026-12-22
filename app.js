import { createEngine } from './engine.js';
import * as M from './math.js';
import { openPhoto, thumb, isRaw, remote } from './formats.js';
import * as T from './tools.js';
import { FORMATS, layout, renderFile } from './export.js';
import { isPreset, readPreset } from './presets.js';
import * as L from './layers.js';
import * as H from './heal.js';
import * as disk from './disk.js';
import * as P from './project.js';

// Au-delà de 2 pixels par point, l'œil ne voit plus rien et le GPU travaille pour rien.
const dpr = () => Math.min(2, devicePixelRatio);
const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const { data, attrs, ...rest } = props, n = Object.assign(document.createElement(tag), rest);
  Object.assign(n.dataset, data);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  n.append(...kids); return n;
};

// ---------- Réglages ----------
const DEF = { // clé: [nom, min, max, pas, défaut]
  exp: ['Exposition', -5, 5, .05], con: ['Contraste'], hi: ['Hautes lumières'], sh: ['Ombres'], wh: ['Blancs'], bl: ['Noirs'],
  temp: ['Température'], tint: ['Teinte'], vib: ['Vibrance'], sat: ['Saturation'],
  tex: ['Texture'], cla: ['Clarté'], deh: ['Correction du voile'],
  vig: ['Vignettage'], vigMid: ['Milieu', 0, 100, 1, 50], vigFea: ['Contour progressif', 0, 100, 1, 50],
  gra: ['Grain', 0, 100], graSize: ['Taille du grain', 0, 100, 1, 25],
  sha: ['Netteté', 0, 100], nrL: ['Bruit de luminance', 0, 100], nrC: ['Bruit de couleur', 0, 100],
  bal: ['Balance ombres / lumières'],
  persV: ['Verticale'], persH: ['Horizontale'], dist: ['Distorsion'], caR: ['Franges rouges / cyan'], caB: ['Franges bleues / jaunes'], lutAmt: ['Force du filtre', 0, 100, 1, 100],
  bInt: ['Intensité de la couleur', 0, 100, 1, 80], bCov: ['Opacité', 0, 100, 1, 0],
};
// Réglages d'une zone peinte. Chaque photo peut avoir jusqu'à 6 zones.
const ZONE = { exp: ['Exposition', -3, 3, .05, 0], con: ['Contraste', -100, 100, 1, 0], hi: ['Hautes lumières', -100, 100, 1, 0], sh: ['Ombres', -100, 100, 1, 0], temp: ['Température', -100, 100, 1, 0], sat: ['Saturation', -100, 100, 1, 0], cla: ['Clarté', -100, 100, 1, 0], dark: ['Écarter les parties sombres', 0, 100, 1, 0], pale: ['Écarter les parties claires', 0, 100, 1, 0] };
const newZone = () => ({ ...Object.fromEntries(Object.keys(ZONE).map(k => [k, 0])), inv: 0, col: 0 }); // inv : zone inversée, col : limitée à cette couleur
const BANDS = ['Rouge', 'Orange', 'Jaune', 'Vert', 'Turquoise', 'Bleu', 'Violet', 'Magenta'];
const SWATCH = ['#e5484d', '#f08a3c', '#e6cf3f', '#4fae54', '#3bb8b3', '#3f7be0', '#8a5be0', '#d64fb0'];
BANDS.forEach((b, i) => { DEF['h' + i] = ['Teinte']; DEF['s' + i] = ['Saturation']; DEF['l' + i] = ['Luminance']; });
for (const z of ['gs', 'gm', 'gh']) { DEF[z + 'H'] = ['Teinte', 0, 360]; DEF[z + 'S'] = ['Intensité', 0, 100]; }
for (const k in DEF) { const d = DEF[k]; d[1] ??= -100; d[2] ??= 100; d[3] ??= 1; d[4] ??= 0; }

// Une phrase par réglage : ce que ça fait, et quand s'en servir.
const HELP = {
  exp: 'Éclaircit ou assombrit toute la photo. À régler en premier.', con: "Écarte les clairs des sombres. Moins : plus doux. Plus : plus percutant.", hi: 'Agit sur les zones claires. Baisse pour retrouver un ciel trop blanc.',
  sh: 'Agit sur les zones sombres. Monte pour déboucher un visage à contre-jour.', wh: "Fixe le point le plus clair. Monte jusqu'à ce que les blancs soient éclatants.", bl: 'Fixe le point le plus sombre. Baisse pour des noirs profonds.',
  temp: 'À gauche plus bleu et froid, à droite plus jaune et chaud.', tint: "Corrige une dominante verte (va à droite) ou rose (va à gauche).", vib: 'Ravive les couleurs ternes et ménage la peau. Plus sûr que Saturation.', sat: 'Force toutes les couleurs pareil. À -100, photo en noir et blanc.',
  tex: 'Fait ressortir les petits détails : tissu, écorce, peau. Moins : lisse.', cla: 'Donne du relief aux formes. Avec modération sur un portrait.', deh: 'Retire la brume et le voile gris. Moins : en ajoute.',
  vig: "Assombrit (moins) ou éclaircit (plus) les bords pour guider l'œil vers le centre.", vigMid: "Jusqu'où l'effet avance vers le centre.", vigFea: 'Rend la transition plus nette ou plus douce.', gra: 'Ajoute un grain de pellicule.', graSize: 'Grain fin ou grossier.',
  sha: 'Accentue les contours. Trop fort, il fait ressortir le bruit.', nrL: 'Lisse le grain des photos prises de nuit. Trop fort, il efface les détails.', nrC: 'Retire les taches vertes et roses des photos sombres.', bal: "Décide si la teinte des ombres ou celle des lumières l'emporte.",
  persV: 'Redresse un immeuble qui penche vers l\'arrière ou vers l\'avant.', persH: 'Remet de face un mur pris de côté.', dist: 'Corrige les lignes courbées par l\'objectif, en tonneau ou en coussinet.', caR: 'Efface un liseré rouge ou cyan sur les contours, près des bords.', caB: 'Efface un liseré bleu ou jaune sur les contours, près des bords.', lutAmt: 'Dose le filtre importé.',
  h: 'Décale cette couleur vers sa voisine, par exemple un vert vers le jaune.', s: 'Rend cette couleur seule plus vive ou plus terne.', l: 'Rend cette couleur seule plus claire ou plus sombre, par exemple un ciel bleu plus dense.',
  H: 'Choisis la teinte à ajouter.', S: "Dose la teinte. À 0, elle n'a aucun effet.",
  bInt: 'Dose toutes les couleurs peintes. À 0 elles disparaissent.', bCov: "À 0, la couleur teinte la photo et garde ses reliefs. À 100, elle recouvre comme de la peinture.",
};
const ZHELP = { exp: 'Éclaircit ou assombrit seulement cette zone.', con: 'Durcit ou adoucit la zone.', hi: 'Rattrape les clairs de la zone.', sh: 'Débouche les ombres de la zone.', temp: 'Réchauffe ou refroidit la zone.', sat: 'Ravive ou éteint les couleurs de la zone.', cla: 'Donne du relief à la zone.', dark: 'La zone ne touche plus les tons sombres. Idéal pour un ciel derrière des arbres.', pale: 'La zone ne touche plus les tons clairs.' };
const helpFor = k => HELP[k] ?? (/^[hsl]\d$/.test(k) ? HELP[k[0]] : /^g[smh][HS]$/.test(k) ? HELP[k[2]] : null);
const hint = (t, cls = 'help') => el('p', { className: 'hint ' + cls, textContent: t });

const line = () => [[0, 0], [1, 1]];
const defaults = () => ({ ...Object.fromEntries(Object.entries(DEF).map(([k, d]) => [k, d[4]])),
  curve: { rgb: line(), r: line(), g: line(), b: line() }, crop: M.newCrop(), strokes: [], zones: [newZone()], layers: [], heals: [], spread: false, lut: '' });
const complete = e => { const c = { ...defaults(), ...structuredClone(e) }; c.zones = c.zones.map(z => ({ ...newZone(), ...z })); return c; };
// Propre à chaque photo, donc jamais copié avec un style.
const PAINT = ['bInt', 'bCov'], GEO = ['persV', 'persH', 'dist', 'caR', 'caB'], LOCAL = ['crop', ...GEO, 'strokes', 'zones', 'layers', 'heals', 'spread', ...PAINT];
const look = e => structuredClone(Object.fromEntries(Object.entries(e).filter(([k]) => !LOCAL.includes(k))));
const changed = (keys, e = cur.e) => keys.some(k => (k === 'crop' ? Object.entries(M.newCrop()).some(([q, v]) => q !== 'auto' && Math.abs(e.crop[q] - v) > 1e-6)
  : k in DEF ? e[k] !== DEF[k][4] : k === 'strokes' || k === 'layers' || k === 'heals' ? e[k].length : k === 'zones' ? e.zones.length > 1 || Object.values(e.zones[0]).some(Boolean) : k === 'spread' ? false : k === 'lut' ? !!e.lut : k === 'zone' ? Object.values(zone()).some(Boolean) : Object.values(e.curve).some(c => '' + c !== '0,0,1,1')));
function resetKeys(keys, msg) { const d = defaults(); morphFrom(cur.e); for (const k of keys) if (k === 'zone') cur.e.zones[brush.zone] = newZone(); else cur.e[k] = d[k]; commit(); refresh(); if (msg) toast(msg); }

const PRESETS = {
  'Net et vif': { con: 18, hi: -30, sh: 25, tex: 20, cla: 18, vib: 25, sha: 30 },
  'Or du soir': { exp: .15, temp: 28, tint: 6, hi: -35, sh: 20, vib: 20, h1: -8, s2: 15, gsH: 260, gsS: 12, ghH: 70, ghS: 25 },
  'Pellicule': { con: -12, hi: -25, sh: 20, sat: -12, gra: 32, curve: { ...{ r: line(), g: line(), b: line() }, rgb: [[0, .06], [.25, .24], [.75, .77], [1, .95]] }, gsH: 200, gsS: 14, ghH: 75, ghS: 14 },
  'Cinéma': { con: 14, hi: -30, vib: 8, sat: -10, s3: -35, h5: -18, gsH: 215, gsS: 38, ghH: 60, ghS: 30, vig: -18 },
  'Pastel': { exp: .3, con: -25, sh: 35, bl: 25, sat: -15, vib: 20, cla: -15, ghH: 20, ghS: 10 },
  'Brume froide': { temp: -22, con: -15, deh: -22, sat: -20, bl: 15, gsH: 240, gsS: 18 },
  'Noir et blanc': { sat: -100, con: 22, hi: -20, cla: 15 },
  'Noir profond': { sat: -100, con: 45, bl: -35, wh: 20, cla: 30, gra: 28, vig: -28 },
};

// ---------- Stockage ----------
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast("Stockage du navigateur indisponible ou plein : les réglages ne seront pas gardés après fermeture."); return false; } },
};
let toastTimer;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 5000); }

const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- État ----------
const canvas = $('#view');
let engine; // créé en bas de fichier, une fois les écouteurs posés
let dose = null, split = null, ideas = null, seenPen = false; // dosage du style, comparaison, cadrages proposés, stylet déjà utilisé
let photos = [], cur = null, tab = 'light', band = 0, channel = 'rgb', clipboard = null;
let before = false, clip = false, picking = false, busy = false, loadId = 0;
const view = { fit: true, z: 1, x: 0, y: 0 }; // z : pixels écran par pixel photo ; x, y : centre dans le repère cadre

// ---------- Photos ----------
const unreadable = f => `« ${f.name} » : format non reconnu ou fichier abîmé.`;
async function loadLuts() { // filtres des styles et des photos ouvertes, envoyés une fois au GPU
  for (const id of new Set([...Object.values(store.get('presets', {})), ...photos.map(p => p.e)].map(e => e.lut).filter(Boolean))) if (!engine.luts.has(id)) { const l = await disk.get('l:' + id).catch(() => null); if (l) engine.addLut(id, l); else if (cur?.e.lut === id) toast('Le filtre de cette photo est introuvable sur cet appareil.'); }
}
async function loadInEngine(p, stillWanted = () => true) {
  const max = engine.maxTexture; let photo;
  try { photo = await openPhoto(p.file, max, toast); } catch (err) { console.warn(p.file.name, err); throw new Error(unreadable(p.file)); }
  let bmp = photo.bitmap;
  try {
    const big = bmp && Math.max(bmp.width, bmp.height);
    if (big > max) {
      const [w, h] = [bmp.width, bmp.height].map(v => Math.floor(v * max / big)), full = bmp;
      bmp = photo.bitmap = await createImageBitmap(full, { premultiplyAlpha: 'none', resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); full.close();
      toast(`« ${p.file.name} » dépasse la limite de cet appareil : elle est réduite à ${w} × ${h} px, export compris.`);
    }
    if (await L.loadImages(p.e.layers, async f => (await openPhoto(f, max, () => {})).bitmap)) toast('Une image ajoutée à cette photo est introuvable sur cet appareil.');
    if (await H.load(p.e.heals)) toast('Un objet effacé sur cette photo est introuvable sur cet appareil : il réapparaît.');
    await loadLuts(); if (stillWanted()) { engine.load(photo); washKey = ''; await washColors(p.e); return true; }
  } finally { bmp?.close(); }
}

// Photos ouvertes, gardées dans le navigateur : on les retrouve en rouvrant l'app. « Fermer » efface la copie.
let fullDisk = false;
async function remember(p) {
  store.set('open', photos.map(q => q.key));
  try { await disk.put('f:' + p.key, p.file); navigator.storage?.persist?.().catch(() => {}); } catch (err) { console.warn(err); if (!fullDisk) toast("Plus assez de place pour garder tes photos ouvertes. Tes réglages, eux, sont gardés : rouvre la même photo pour les retrouver."); fullDisk = true; }
}
async function resume() {
  const keys = store.get('open', []), last = store.get('last', {}), files = []; if (!keys.length) return;
  toast("On reprend où tu t'étais arrêté…");
  for (const key of keys) { const f = await disk.get('f:' + key).catch(() => null); if (f) files.push(Object.assign(f, { key })); }
  if (UIS[ui].tabs.includes(last.tab)) { tab = last.tab; buildTabs(); }
  await addFiles(files, last.key); document.body.classList.remove('back');
  if (files.length < keys.length) store.set('open', photos.map(q => q.key));
}
async function closePhoto(p) {
  if (busy) return; const i = photos.indexOf(p); photos.splice(i, 1); p.btn.remove(); store.set('open', photos.map(q => q.key)); await disk.del('f:' + p.key).catch(() => {});
  if (p !== cur) return refresh(); loadId++; cur = null; if (photos.length) return show(photos[Math.min(i, photos.length - 1)]);
  document.body.classList.add('empty'); $('#name').textContent = ''; $('#toast').classList.remove('on'); buttons();
}
async function addFiles(files, first) {
  for (const f of files.filter(P.isProject)) try { const b = await P.read(f); if (b.head.kind === 'prefs') { await usePrefs(await P.unpackPrefs(b)); files = files.filter(q => q !== f); continue; } const p = await P.unpack(b, DEF), id = 'e:v' + f.size + '-' + M.hash(new TextEncoder().encode(JSON.stringify(b.head))); files = files.map(q => (q === f ? Object.assign(p.file, { key: id, fresh: true, e: p.e }) : q)); } catch (err) { console.warn(f.name, err); files = files.filter(q => q !== f); toast(`« ${f.name} » n'est pas un projet Virage lisible.`); }
  const looks = files.filter(isPreset); if (looks.length) await importLooks(looks);
  files = files.filter(f => !isPreset(f));
  let last = null;
  for (const file of files) {
    try {
      const key = file.key ?? 'e:' + file.size + '-' + M.hash(new Uint8Array(await file.slice(0, 65536).arrayBuffer()));
      const known = photos.find(p => p.key === key);
      if (known) { last ??= known; continue; }
      const small = await thumb(file, engine.maxTexture);
      const before = store.get(key, null), p = { file, key, e: complete(file.e ?? before ?? {}), undo: file.e && before ? [JSON.stringify(complete(before))] : [], redo: [], thumb: el('canvas', { width: small?.width ?? 120, height: 120 }) };
      if (small) { p.thumb.getContext('2d').drawImage(small, 0, 0); small.close(); }
      p.btn = el('button', { title: file.name, onclick: () => show(p), attrs: { 'aria-label': file.name } }, p.thumb);
      photos.push(p); $('#film').append(p.btn); if (first ? key === first : !last) last = p; if (file.e) store.set(key, p.e); if (!file.key || file.fresh) remember(p);
    } catch (err) { console.warn(file.name, err); toast(unreadable(file)); }
  }
  last ??= first && photos[0]; if (last) await show(last);
}
async function show(p) {
  if (busy) return;
  const id = ++loadId;
  if (isRaw(p.file)) toast('Développement du RAW…');
  try { if (!await loadInEngine(p, () => id === loadId)) return; } catch (err) { if (id === loadId) toast(err.message); return; }
  store.set('last', { key: p.key, tab }); cur = p; sel = -1; view.fit = true; picking = false; dose = ideas = null;
  document.body.classList.remove('empty');
  $('#name').textContent = p.file.name;
  for (const q of photos) q.btn.setAttribute('aria-pressed', q === p);
  canvas.classList.remove('fresh'); void canvas.offsetWidth; canvas.classList.add('fresh');
  p.btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  refresh();
}

// Historique : `saved` est la dernière version validée, commit() la compare à l'état courant.
const snap = p => JSON.stringify(p.e);
function commit(p = cur) {
  const now = snap(p); p.saved ??= JSON.stringify(complete(store.get(p.key, {})));
  if (now === p.saved) return;
  if (p === cur) dose = null;
  p.undo.push(p.saved); if (p.undo.length > 100) p.undo.shift(); p.redo = []; p.saved = now; store.set(p.key, p.e); buttons();
}
function travel(from, to) {
  if (!cur?.[from].length) return;
  morphFrom(cur.e); cur[to].push(snap(cur)); cur.saved = cur[from].pop(); cur.e = JSON.parse(cur.saved); store.set(cur.key, cur.e); refresh();
}
function buttons() {
  $('#undo').disabled = !cur?.undo.length; $('#redo').disabled = !cur?.redo.length;
  for (const id of ['#export', '#before', '#compare']) $(id).disabled = !cur;
  marks();
}
// Montre ce qui a été touché : boutons de remise à zéro et points sur les onglets.
function marks() {
  $('#reset').disabled = !cur || !changed([...Object.keys(DEF), 'curve', 'crop', 'strokes', 'zones', 'layers', 'heals', 'spread', 'lut']); if (!cur) return;
  for (const b of document.querySelectorAll('[data-keys]')) { const on = changed(b.dataset.keys.split(' ')); if (b.classList.contains('undoAll')) b.hidden = !on; else b.classList.toggle('on', on); }
}
function setLook(e, p = cur) { if (p === cur) morphFrom(p.e); p.e = { ...complete(e), ...Object.fromEntries(LOCAL.map(k => [k, p.e[k]])) }; commit(p); }

// ---------- Notes de 1 à 5 étoiles et tri ----------
let least = 0; // note minimale affichée
const starsOf = p => store.get('stars', {})[p.key] ?? 0, visible = () => photos.filter(p => starsOf(p) >= least);
function rate(n) { const all = store.get('stars', {}); if (!n || all[cur.key] === n) delete all[cur.key]; else all[cur.key] = n; store.set('stars', all); filmBar(); }
function filmBar() {
  const n = cur ? starsOf(cur) : 0; for (const p of photos) { p.btn.dataset.stars = '★'.repeat(starsOf(p)); p.btn.hidden = starsOf(p) < least; } $('#film').hidden = photos.length < 2;
  $('#rate').replaceChildren(el('div', {}, ...[1, 2, 3, 4, 5].map(i => btn('★', () => rate(i), { title: `${i} étoile${i > 1 ? 's' : ''}`, className: i <= n ? 'on' : '', attrs: { 'aria-label': `Noter ${i} sur 5`, 'aria-pressed': i === n } }))),
    el('select', { title: 'Photos affichées et exportées', onchange: ev => { least = +ev.target.value; filmBar(); }, attrs: { 'aria-label': 'Filtrer par note' } }, ...['Toutes', '★ et plus', '★★ et plus', '★★★ et plus', '★★★★ et plus', '★★★★★'].map((t, i) => el('option', { value: i, textContent: t, selected: i === least }))));
}
// ---------- Rendu ----------
let queued = false, histoTimer;
function paint() { if (!engine) return; marks(); if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; render(); }); } }
const frame = () => M.oriented(cur.e.crop, ...engine.size);
function fitView() {
  const [ow, oh] = frame(), c = cur.e.crop, W = canvas.width, H = canvas.height, pad = (tab === 'crop' ? 28 : 12) * dpr();
  let w = c.w * ow, h = c.h * oh; view.x = c.cx * ow; view.y = c.cy * oh;
  if (tab === 'crop') { const t = Math.abs(c.a) * Math.PI / 180; w = ow * Math.cos(t) + oh * Math.sin(t); h = ow * Math.sin(t) + oh * Math.cos(t); view.x = view.y = 0; }
  view.z = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h, tab === 'crop' ? 1e9 : Math.max(1, dpr()));
}
const toFrame = () => [1 / view.z, 0, 0, 1 / view.z, view.x - canvas.width / 2 / view.z, view.y - canvas.height / 2 / view.z];
const original = () => ({ ...defaults(), crop: cur.e.crop, ...Object.fromEntries(GEO.map(k => [k, cur.e[k]])) });
// La photo « vire » en douceur vers ses nouveaux réglages (style, auto, annuler, remise à zéro) au lieu de sauter.
let morph = null;
function morphFrom(e) { if (!calm.matches) morph = { e: complete(look(e)), p: cur, t0: performance.now() }; }
function shown() {
  if (before) return original();
  const t = morph?.p === cur ? (performance.now() - morph.t0) / 320 : 1; if (t >= 1) { morph = null; return cur.e; }
  queueMicrotask(paint); return { ...cur.e, ...T.blend(morph.e, look(cur.e), 1 - (1 - t) ** 3) };
}
// Position dans la photo d'origine (0 à 1) sous un point de l'écran.
const toSource = at => M.warp(cur.e, M.apply(M.mul(M.frameToSrc(cur.e.crop, ...engine.size), toFrame()), ...at), ...engine.size);
// Petite image de la photo avec les réglages e, pour les analyses et les vignettes.
const probe = (e, max) => { const [w, h] = M.cropSize(e.crop, ...engine.size), s = max / Math.max(w, h); return engine.region(e, Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))); };
function render() {
  if (!cur || busy || !engine.ready() || engine.lost()) return;
  if (view.fit) fitView();
  const o = { W: canvas.width, H: canvas.height, flip: canvas.height, toFrame: toFrame(), bound: tab === 'crop' ? 1 : 2, showClip: clip }, half = split !== null && !before && tab !== 'crop';
  engine.draw({ ...o, e: shown(), showZone: tab === 'brush' && brush.mode === 'adjust' && !before && (brush.show || (stroke && !stroke.c)) ? brush.zone : -1 });
  if (half) engine.draw({ ...o, e: original(), clipX: Math.round(split * canvas.width) });
  $('#split').hidden = !half; $('#split').style.left = split * 100 + '%';
  $('#zoom').hidden = tab === 'crop'; $('#zoom').textContent = view.fit ? 'Ajusté' : Math.round(view.z * 100) + ' %';
  placeCrop(); drawOver(half);
  clearTimeout(histoTimer); histoTimer = setTimeout(histogram, 60);
}
// Textes, images et formes : dessinés sur un second canvas, au-dessus de la photo.
let sel = -1, held = null; // calque choisi, geste en cours
const place = () => [view.z, canvas.width / 2 - view.x * view.z, canvas.height / 2 - view.y * view.z];
function drawOver(half) {
  const c = $('#over'), x = c.getContext('2d'), W = canvas.width, H = canvas.height, [ow, oh] = frame(), [k, tx, ty] = place(), q = cur.e.crop, list = before ? [] : cur.e.layers;
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } else x.clearRect(0, 0, W, H);
  if (rub) { x.save(); x.globalAlpha = .55; x.strokeStyle = getComputedStyle(root).getPropertyValue('--accent'); x.lineCap = x.lineJoin = 'round'; x.lineWidth = brush.size * dpr(); x.beginPath(); rub.px.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.lineTo(rub.px.at(-1)[0] + .01, rub.px.at(-1)[1]); x.stroke(); x.restore(); }
  if (!list.length) return;
  x.save(); if (tab !== 'crop') { x.beginPath(); x.rect((q.cx - q.w / 2) * ow * k + tx, (q.cy - q.h / 2) * oh * k + ty, q.w * ow * k, q.h * oh * k); x.clip(); }
  if (half) { x.beginPath(); x.rect(split * W, 0, W, H); x.clip(); }
  L.drawLayers(x, list, ow, oh, k, tx, ty); x.restore();
  const l = tab === 'layers' && list[sel]; if (!l) return;
  const [w, h] = L.measure(x, l, Math.max(ow, oh) * k), d = dpr(); x.save(); x.strokeStyle = x.fillStyle = getComputedStyle(root).getPropertyValue('--accent'); x.lineWidth = 2 * d;
  if (held?.snap) { x.beginPath(); if (held.snap[0]) { x.moveTo(tx + q.cx * ow * k, 0); x.lineTo(tx + q.cx * ow * k, H); } if (held.snap[1]) { x.moveTo(0, ty + q.cy * oh * k); x.lineTo(W, ty + q.cy * oh * k); } x.stroke(); }
  x.translate(l.x * ow * k + tx, l.y * oh * k + ty); x.rotate(l.a * Math.PI / 180); x.strokeRect(-w / 2 - 6 * d, -h / 2 - 6 * d, w + 12 * d, h + 12 * d);
  x.beginPath(); x.arc(w / 2 + 6 * d, h / 2 + 6 * d, 8 * d, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.stroke(); x.restore();
}
// Calque sous le doigt : { i, grip } ; grip : la poignée ronde, qui règle taille et angle.
function layerAt(ev) {
  const [px, py] = local(ev), [ow, oh] = frame(), [k, tx, ty] = place(), x = $('#over').getContext('2d'), d = dpr(), reach = (ev.pointerType === 'touch' ? 26 : 14) * d;
  const inside = i => { const l = cur.e.layers[i], [w, h] = L.measure(x, l, Math.max(ow, oh) * k), r = -l.a * Math.PI / 180, X = px - l.x * ow * k - tx, Y = py - l.y * oh * k - ty; return [X * Math.cos(r) - Y * Math.sin(r), X * Math.sin(r) + Y * Math.cos(r), w / 2 + 6 * d, h / 2 + 6 * d]; };
  if (cur.e.layers[sel]) { const [X, Y, w, h] = inside(sel); if (Math.hypot(X - w, Y - h) < reach) return { i: sel, grip: true }; }
  for (let i = cur.e.layers.length - 1; i >= 0; i--) { const [X, Y, w, h] = inside(i); if (!cur.e.layers[i].off && Math.abs(X) < w && Math.abs(Y) < h) return { i }; }
}
function dragLayer(ev) {
  const l = cur.e.layers[sel], [px, py] = local(ev), [ow, oh] = frame(), [k, tx, ty] = place(), { from, grip } = held, q = cur.e.crop;
  if (grip) {
    const cx = from.x * ow * k + tx, cy = from.y * oh * k + ty, z = Math.hypot(px - cx, py - cy) / Math.max(1, Math.hypot(held.px - cx, held.py - cy)); let a = from.a + (Math.atan2(py - cy, px - cx) - Math.atan2(held.py - cy, held.px - cx)) * 180 / Math.PI;
    a = ((a + 540) % 360) - 180; const near = Math.round(a / 45) * 45; if (Math.abs(a - near) < 4) a = near;
    l.s = M.clamp(from.s * z, .005, 4); if (from.s2) l.s2 = M.clamp(from.s2 * z, .002, 4); l.a = Math.round(a * 10) / 10;
  } else { // aimanté au milieu du cadre
    const x = from.x + (px - held.px) / k / ow, y = from.y + (py - held.py) / k / oh, tol = 7 * dpr() / k; held.snap = [Math.abs(x - q.cx) * ow < tol, Math.abs(y - q.cy) * oh < tol];
    l.x = held.snap[0] ? q.cx : x; l.y = held.snap[1] ? q.cy : y;
  }
  paint();
}
function histogram() {
  if (!cur || busy || !engine.ready() || engine.lost()) return;
  const img = probe(before ? original() : cur.e, 256), d = img.data;
  const bins = [0, 1, 2].map(() => new Float32Array(64));
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) bins[c][d[i + c] >> 2]++;
  const c = $('#histo canvas'), x = c.getContext('2d'), top = Math.max(...bins.map(b => b.slice(1, 63).sort()[58])) * 1.3 || 1;
  x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, 256, 80); x.globalCompositeOperation = 'screen';
  bins.forEach((b, i) => {
    x.fillStyle = ['#c43c3c', '#3c9c4a', '#3c62d0'][i]; x.beginPath(); x.moveTo(0, 80);
    b.forEach((v, j) => x.lineTo(j * 256 / 63, 80 - Math.min(1, v / top) * 76)); x.lineTo(256, 80); x.fill();
  });
  if (before) return;
  const t = cur.thumb, tmp = el('canvas', { width: img.width, height: img.height });
  tmp.getContext('2d').putImageData(img, 0, 0); L.stamp(tmp.getContext('2d'), cur.e, engine.size, img.width, img.height);
  t.width = Math.max(1, Math.round(120 * img.width / img.height)); t.getContext('2d').drawImage(tmp, 0, 0, t.width, 120);
}
new ResizeObserver(() => {
  const r = $('#stage').getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(r.width * dpr())); canvas.height = Math.max(1, Math.round(r.height * dpr())); paint();
}).observe($('#stage'));

// ---------- Panneaux ----------
const ICONS = {
  shut: 'M7 7l10 10M17 7 7 17', turn: 'M19 5v5h-5M18.5 10a7.5 7.5 0 1 0 .8 5',
  layers: 'M5 6V4h14v2M12 4v16M9 20h6', all: 'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4M4 12h16', prefs: 'M4 4h16v16H4zM4 9h16M10 9v11', plus: 'M12 5v14M5 12h14', up: 'm6 14 6-6 6 6', down: 'm6 10 6 6 6-6', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', copy: 'M8 8h12v12H8zM16 8V4H4v12h4', type: 'M5 6V4h14v2M12 4v16M9 20h6', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.500 8.500h.1', shape: 'M4 4h10v10H4zM15 10a5 5 0 1 1-5 5',
  check: 'm5 12.500 4.500 4.500L19 7.500', share: 'M12 15V3.500M8 7l4-4 4 4M5 12v8.500h14V12',
  keys: 'M3 6.500h18v11H3zM6.500 10h.1M10 10h.1M13.500 10h.1M17 10h.1M7.500 14h9',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .8-1 1.700M12 16.700v.1',
  open: 'M4 18V6h5l2 2h9v10zM12 11v5M9.5 13.5h5', undo: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3', redo: 'm16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h3', reset: 'M5 5v5h5M5.5 10a7.5 7.5 0 1 1-.8 5',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5', split: 'M12 3v18M4 6h5M4 18h5M4 6v12M15 6h5v12h-5M15 10h5M15 14h5', save: 'M12 4v11M7.5 11 12 15.500 16.500 11M4 19.500h16',
  styles: 'M4 4h16v16H4zM9 4v16M14 4v16', light: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M5 5l1.700 1.700M17.300 17.300 19 19M19 5l-1.700 1.700M6.700 17.300 5 19',
  color: 'M9 4.500a5 5 0 1 0 0 10 5 5 0 0 0 0-10M15 4.500a5 5 0 1 0 0 10 5 5 0 0 0 0-10M12 10a5 5 0 1 0 0 10 5 5 0 0 0 0-10', fx: 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z', detail: 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13M15.500 15.500 21 21',
  brush: 'M20 3 10 13M8 13.500a3 3 0 0 1 3 3c0 3-3 4-7 3.500 1.500-1 1-2 1.200-3.700A3 3 0 0 1 8 13.500', crop: 'M7 2v15h15M2 7h15v15' };
const icon = k => { const t = document.createElement('template'); t.innerHTML = `<svg class="i" data-n="${k}" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[k]}"/></svg>`; return t.content.firstChild; };
for (const b of document.querySelectorAll('[data-i]')) b.prepend(icon(b.dataset.i));
// Chaque icône répond au clic par un geste qui dit ce qu'elle fait.
const full = d => [{ rotate: '0deg' }, { rotate: d * 360 + 'deg' }], MOVES = {
  reset: full(-1), undo: full(-1), redo: full(1), turn: full(1), light: full(1), color: full(1), fx: [{ rotate: '0deg', scale: 1 }, { rotate: '180deg', scale: 1.45 }, { rotate: '360deg', scale: 1 }], plus: [{ rotate: '0deg' }, { rotate: '180deg' }], shut: [{ rotate: '0deg' }, { rotate: '180deg' }],
  eye: [{ scale: 1 }, { scale: '1 .1' }, { scale: 1 }], split: [{ scale: 1 }, { scale: '-1 1' }, { scale: 1 }], open: [{ translate: '0 0' }, { translate: '0 -5px' }, { translate: '0 0' }], save: [{ translate: '0 0' }, { translate: '0 5px' }, { translate: '0 0' }], share: [{ translate: '0 0' }, { translate: '0 -5px' }, { translate: '0 0' }],
  trash: [0, -14, 12, -8, 0].map(r => ({ rotate: r + 'deg' })), brush: [0, -22, 14, -8, 0].map(r => ({ rotate: r + 'deg' })), crop: [{ scale: 1 }, { scale: .65 }, { scale: 1.12 }, { scale: 1 }], detail: [{ scale: 1 }, { scale: 1.4 }, { scale: 1 }], prefs: [{ rotate: '0deg' }, { rotate: '90deg' }, { rotate: '0deg' }],
}, HOP = [{ scale: 1 }, { scale: 1.25 }, { scale: 1 }];
document.addEventListener('click', ev => { const i = ev.target.closest?.('button')?.querySelector('svg.i'); if (i && !matchMedia('(prefers-reduced-motion: reduce)').matches) i.animate(MOVES[i.dataset.n] ?? HOP, { duration: 620, easing: 'cubic-bezier(.3,1.2,.4,1)' }); }, true);

const band_ = (...l) => l.flatMap(p => BANDS.map((_, i) => p + i)), GRADE = ['gsH', 'gsS', 'gmH', 'gmS', 'ghH', 'ghS', 'bal'];
const TABS = { // clé: [nom, réglages concernés]
  styles: ['Styles', []], light: ['Lumière', ['exp', 'con', 'hi', 'sh', 'wh', 'bl', 'curve']], color: ['Couleur', ['temp', 'tint', 'vib', 'sat', ...band_('h', 's', 'l'), ...GRADE]],
  fx: ['Effets', ['tex', 'cla', 'deh', 'vig', 'vigMid', 'vigFea', 'gra', 'graSize']], detail: ['Détail', ['sha', 'nrL', 'nrC', 'dist', 'caR', 'caB']], brush: ['Pinceau', ['strokes', 'zones', 'heals', ...PAINT]], layers: ['Ajouts', ['layers']], crop: ['Cadrer', ['crop', 'persV', 'persH']],
};
TABS.all = ['Réglages', [...TABS.light[1], ...TABS.color[1], ...TABS.fx[1], ...TABS.detail[1]]];
// Trois façons de ranger les mêmes outils, pour retrouver ses habitudes. Les raccourcis suivent.
const UIS = {
  virage: { name: 'Virage', about: 'Un outil à la fois', tabs: ['styles', 'light', 'color', 'fx', 'detail', 'brush', 'layers', 'crop'], names: {}, keys: { o: 'before', c: 'compare', z: 'zoom', j: 'clip', h: 'help' } },
  lr: { name: 'Habitué de Lightroom', about: 'Tout à droite, styles à gauche', tabs: ['all', 'crop', 'brush', 'layers', 'styles'], names: { brush: 'Masques', crop: 'Recadrer', styles: 'Préréglages' }, keys: { d: 'all', r: 'crop', k: 'brush', q: 'heal', m: 'line', '\\': 'before', y: 'compare', v: 'mono', z: 'zoom', j: 'clip', '[': 'smaller', ']': 'bigger', h: 'help' } },
  ps: { name: 'Habitué de Photoshop', about: 'Outils à gauche', tabs: ['layers', 'crop', 'brush', 'light', 'color', 'fx', 'detail', 'styles'], names: { layers: 'Calques', crop: 'Recadrage' }, keys: { v: 'layers', c: 'crop', b: 'brush', e: 'erase', g: 'line', j: 'heal', t: 'text', i: 'ink', '[': 'smaller', ']': 'bigger', z: 'zoom', o: 'before', y: 'compare', h: 'help' } },
};
let ui = UIS[store.get('ui', '')] ? store.get('ui') : 'virage';
const tabName = k => UIS[ui].names[k] ?? TABS[k][0], homeTab = () => (ui === 'lr' ? 'all' : 'light'), wide = matchMedia('(min-width: 1100px)');
const panel = $('#panel');
const btn = (text, onclick, props = {}) => el('button', { textContent: text, onclick, ...props });
const row = (...k) => el('div', { className: 'row' }, ...k);
const seg = (...k) => el('div', { className: 'seg' }, ...k);
// Titre de section, avec sa remise à zéro qui n'apparaît que si quelque chose a changé.
const h2 = (t, keys) => el('div', { className: 'head' }, el('h2', { textContent: t }), ...(keys?.length ? [el('button', { className: 'undoAll', onclick: () => resetKeys(keys), data: { keys: keys.join(' ') }, attrs: { 'aria-label': 'Réinitialiser : ' + t } }, icon('reset'), 'Réinitialiser')] : []));

const fine = el('div', { id: 'fine', hidden: true }); document.body.append(fine);
function slider(key, { get = () => cur.e[key], set = v => { cur.e[key] = v; }, track, def = DEF[key], done = commit, redraw = paint, text = helpFor(key) } = {}) {
  const [name, min, max, step, dflt] = def, attrs = { 'aria-label': name };
  const range = el('input', { type: 'range', min, max, step, attrs }), num = el('input', { type: 'number', min, max, step, attrs });
  const scale = el('div', { className: track ? 'scale hue' : 'scale' }, el('b'), range);
  const back = el('button', { className: 'back', title: 'Remettre à zéro', onclick: () => { change(dflt); done(); }, attrs: { 'aria-label': `Remettre à zéro : ${name}` } }, icon('reset'));
  const box = el('div', { className: 'sl' }, el('span', { textContent: name, title: text ?? name }), back, num, scale, ...(text ? [el('small', { className: 'help', textContent: text })] : []));
  const pc = x => (x - min) / (max - min) * 100 + '%', digits = String(step).split('.')[1]?.length ?? 0;
  const sync = () => {
    const v = get(); range.value = v; num.value = +v.toFixed(digits); box.classList.toggle('changed', Math.abs(v - dflt) > step / 2);
    for (const [k, x] of [['--p', v], ['--a', Math.min(v, dflt)], ['--b', Math.max(v, dflt)]]) scale.style.setProperty(k, pc(x));
  };
  if (track) scale.style.setProperty('--track', track);
  const change = v => { set(M.clamp(Math.round(v / step) * step, min, max)); sync(); redraw(); };
  range.oninput = () => change(+range.value); range.onchange = () => done();
  num.onchange = () => { change(num.value === '' ? dflt : +num.value || 0); done(); };
  num.onkeydown = ev => { if (ev.key === 'Enter') num.blur(); };
  scale.ondblclick = () => { change(dflt); done(); };
  // Glisser relatif : le repère ne saute pas sous le doigt. S'écarter de l'échelle (ou tenir Maj) affine le geste.
  let grab = null;
  scale.onpointerdown = ev => { if (!ev.isPrimary || ev.button) return; ev.preventDefault(); range.focus({ preventScroll: true, focusVisible: false }); scale.setPointerCapture(ev.pointerId); grab = { x: ev.clientX, x0: ev.clientX, v: get(), from: get(), moved: false }; };
  scale.onpointermove = ev => {
    if (!grab) return;
    if (!ev.buttons) return end(ev);
    if (!grab.moved && Math.abs(ev.clientX - grab.x0) < 4) return;
    const r = scale.getBoundingClientRect(), away = Math.max(r.top - ev.clientY, ev.clientY - r.bottom, 0), slow = ev.shiftKey ? 10 : away > 130 ? 10 : away > 45 ? 4 : 1;
    if (!grab.moved) { grab.moved = true; box.classList.add('drag'); }
    grab.v = M.clamp(grab.v + (ev.clientX - grab.x) / r.width * (max - min) / slow, min, max); grab.x = ev.clientX; change(grab.v);
    fine.hidden = slow === 1; fine.textContent = `Précis ×${slow}`; fine.style.left = M.clamp(ev.clientX, 50, innerWidth - 50) + 'px'; fine.style.top = Math.max(40, ev.clientY - 26) + 'px';
  };
  scale.addEventListener('touchmove', ev => { if (grab?.moved) ev.preventDefault(); }, { passive: false }); // une fois le réglage commencé, s'écarter ne doit plus faire défiler
  const end = ev => {
    if (!grab) return; const g = grab; grab = null; fine.hidden = true; box.classList.remove('drag');
    if (ev.type === 'pointercancel') return change(g.from); // le geste était un défilement du panneau
    // Un clic amène le repère ; au doigt non, on toucherait un réglage en faisant défiler.
    if (!g.moved) { if (ev.pointerType === 'touch') return; const r = scale.getBoundingClientRect(); change(min + (ev.clientX - r.left) / r.width * (max - min)); }
    done();
  };
  scale.onpointerup = scale.onpointercancel = end;
  sync(); return box;
}
const all = (...keys) => keys.map(k => slider(k));

// ---------- Styles : dosage, ambiance, partage ----------
function wear(name, e) { // applique un style et garde de quoi le doser
  const base = dose?.base ?? look(cur.e), target = look(complete(e));
  setLook(target); dose = { name, base, target, t: 100 }; refresh();
}
const LOOKS = Object.fromEntries(Object.entries(DEF).filter(([k]) => !LOCAL.includes(k)));
function shareLook() {
  const e = Object.fromEntries(Object.keys(LOOKS).filter(k => changed([k])).map(k => [k, cur.e[k]])); if (changed(['curve'])) e.curve = cur.e.curve;
  const url = location.origin + location.pathname + '#style=' + btoa(JSON.stringify(e)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  if (matchMedia('(pointer: coarse)').matches && navigator.share) navigator.share({ title: 'Un style Virage', url }).catch(() => {});
  else navigator.clipboard.writeText(url).then(() => toast('Lien du style copié. Il contient les réglages, jamais la photo.'), () => prompt('Copie ce lien :', url));
}
function receiveLook() {
  const code = location.hash.match(/^#style=([\w-]{1,20000})$/)?.[1]; if (!code) return;
  history.replaceState(null, '', location.pathname);
  let e = {}; try { e = T.cleanLook(JSON.parse(atob(code.replaceAll('-', '+').replaceAll('_', '/'))), LOOKS); } catch { /* lien abîmé */ }
  if (!Object.keys(e).length) return toast('Ce lien de style est incomplet ou abîmé.');
  const mine = store.get('presets', {}); let n = 'Style reçu', i = 2; while (Object.hasOwn(mine, n)) n = `Style reçu ${i++}`;
  if (store.set('presets', { ...mine, [n]: e })) toast(`« ${n} » est rangé dans l'onglet Styles.`);
}
async function matchTo(source, name) { // source : image ou canvas
  toast('Recherche des réglages…'); await new Promise(r => setTimeout(r, 30));
  const c = el('canvas', { width: 56, height: 56 }), x = c.getContext('2d'); x.drawImage(source, 0, 0, 56, 56);
  const plain = original();
  const e = T.matchMood(v => engine.region({ ...plain, ...v }, 40, 40), T.mood(x.getImageData(0, 0, 56, 56)));
  wear('Ambiance de ' + name, e); toast('Ambiance reproduite. Tous les curseurs restent modifiables.');
}
$('#moodFile').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f || !cur) return;
  try { const b = await thumb(f, engine.maxTexture); if (!b) throw 0; await matchTo(b, f.name); b.close(); } catch (err) { console.warn(err); toast(unreadable(f)); }
};
const pic = (img, w = img.width, h = img.height) => { const c = el('canvas', { width: w, height: h }); c.getContext('2d').putImageData(img, 0, 0); return c; };
function tile(name, e) {
  return el('button', { className: 'look', title: name, onclick: () => wear(name, e), attrs: { 'aria-pressed': dose?.name === name } },
    pic(probe({ ...complete(e), crop: cur.e.crop, gra: (e.gra ?? 0) * .3 }, 170)), el('span', { textContent: name }));
}

// ---------- Auto : lumière (exposition, contraste…) et couleurs (dominante rouge, bleue, verte ou jaune) ----------
function auto(light, color) {
  const next = light ? M.autoTone(engine.lum) : {}, tinted = color && T.cast(probe(original(), 96));
  if (color && !tinted && !light) return toast('Pas assez de zones grises pour juger. Utilise la « Pipette de blanc ».');
  if (tinted) { const w = M.wbFromPixel(tinted); Object.assign(next, { temp: w.temp, tint: Math.round(w.tint / 2) }); } // une dominante verte ou rose est rare, le vert vient souvent du sujet
  morphFrom(cur.e); Object.assign(cur.e, next); commit(); refresh();
  if (color && tinted && !light) toast(Math.abs(next.temp) + Math.abs(next.tint) < 4 ? 'Les couleurs étaient déjà équilibrées.' : `Dominante ${Math.abs(next.temp) >= Math.abs(next.tint) ? (next.temp > 0 ? 'bleue' : 'jaune') : next.tint > 0 ? 'verte' : 'rose'} corrigée.`);
}

// ---------- Cadrage auto ----------
function autoFrame() {
  const c0 = cur.e.crop, plain = { ...original(), crop: { ...M.newCrop(), r: c0.r, f: c0.f } }, a = c0.a || (T.horizon(probe(plain, 400)) ?? 0);
  const [ow, oh] = frame(), base = M.autoCrop({ ...c0, a, ratio: 0 }, ow, oh), ratio = c0.ratio || ow / oh;
  ideas = T.suggestCrops(probe({ ...plain, crop: base }, 96), ratio).map(s => {
    const w = base.w * s.w, h = w * ow / oh / ratio;
    return M.constrain({ ...base, ratio: c0.ratio, w, h, cx: base.cx + (s.x + s.w / 2 - .5) * base.w, cy: base.cy + (s.y + s.h / 2 - .5) * base.h, auto: false }, ow, oh);
  });
  cur.e.crop = ideas[0]; commit(); refresh();
}
function upright() { // cherche la perspective qui rend les lignes verticales les plus droites
  const base = { ...original(), persV: 0 }, score = v => {
    const { data: d, width: w, height: h } = probe({ ...base, persV: v }, 220); let s = 0;
    for (let x = 1; x < w - 1; x++) { let t = 0; for (let y = 0; y < h; y++) t += d[(y * w + x + 1) * 4 + 1] - d[(y * w + x - 1) * 4 + 1]; s += t * t; } return s;
  };
  const zero = score(0); let best = 0, top = zero; for (let v = -80; v <= 80; v += 5) { const q = score(v); if (q > top) { top = q; best = v; } } for (const v of [best - 3, best - 1, best + 1, best + 3]) { const q = score(v); if (q > top) { top = q; best = v; } }
  if (!best || top < zero * 1.06) return toast('Pas de lignes verticales assez nettes. Utilise le curseur.'); morphFrom(cur.e); cur.e.persV = best; commit(); refresh();
}
function level() {
  const c = cur.e.crop, a = T.horizon(probe({ ...original(), crop: { ...M.newCrop(), r: c.r, f: c.f } }, 400));
  if (a === null) return toast("Pas de ligne assez nette pour redresser seul. Utilise l'échelle « Redresser ».");
  cur.e.crop = c.auto ? M.autoCrop({ ...c, a }, ...frame()) : M.constrain({ ...c, a }, ...frame()); commit(); refresh();
  toast(a ? `Redressé de ${String(Math.abs(a)).replace('.', ',')}°.` : "L'horizon est déjà droit.");
}

const brush = { mode: 'adjust', erase: false, zone: 0, size: 90, soft: 70, force: 100, shape: 'brush', color: '#d8455b', show: false };
// ---------- Effacer un objet, étendre les couleurs (calculs dans un worker) ----------
const worker = remote(() => new Worker(new URL('fill.worker.js', import.meta.url), { type: 'module' }));
const whole = (extra = {}) => ({ ...defaults(), crop: M.newCrop(), ...extra });
let rub = null, rubbing = false; // rub : trait en cours, en position dans la photo
async function removeObject(hole, seed = 1) {
  const p = cur, [gw, gh] = H.grid(...engine.size), before = p.e.heals; rubbing = true; $('#stage').classList.add('working'); paint();
  try {
    const { heal, kept } = await H.keep(await worker({ kind: 'hole', image: engine.region(whole({ heals: before }), gw, gh), extra: hole, seed }), gw, gh);
    if (p !== cur || p.e.heals !== before) return; // la photo ou l'historique a changé entre-temps
    p.e.heals = [...before, { ...heal, seed }]; commit(); if (!kept) toast('Stockage indisponible : cette retouche sera perdue après fermeture. Exporte avant de quitter.');
  } catch (err) { console.warn(err); toast(/trop grande/.test(err.message) ? err.message : "L'effacement a échoué. Essaie une zone plus petite."); }
  finally { rubbing = false; rub = null; $('#stage').classList.remove('working'); refresh(); }
}
function rubDone() {
  const [gw, gh] = H.grid(...engine.size), c = el('canvas', { width: gw, height: gh }), x = c.getContext('2d'), big = Math.max(gw, gh);
  x.lineCap = x.lineJoin = 'round'; x.lineWidth = Math.max(5, rub.r * 2 * big + 4); x.beginPath(); rub.p.forEach(([u, v], i) => (i ? x.lineTo(u * gw, v * gh) : x.moveTo(u * gw, v * gh))); x.lineTo(rub.p[0][0] * gw + .01, rub.p[0][1] * gh); if (rub.p.length > 1) { x.beginPath(); rub.p.forEach(([u, v], i) => (i ? x.lineTo(u * gw, v * gh) : x.moveTo(u * gw, v * gh))); }
  x.stroke(); const d = x.getImageData(0, 0, gw, gh).data; removeObject(Uint8Array.from({ length: gw * gh }, (_, i) => d[i * 4 + 3] > 100));
}
function rubAgain() { // même trou, autre tirage
  const q = cur.e.heals.at(-1), off = H.mapOf(q.id), hole = new Uint8Array(q.gw * q.gh); for (let i = 0; i < q.w * q.h; i++) if (off[i * 2] || off[i * 2 + 1]) hole[(q.y + ((i / q.w) | 0)) * q.gw + q.x + i % q.w] = 1;
  cur.e.heals = cur.e.heals.slice(0, -1); removeObject(hole, (q.seed ?? 1) + 1);
}
let washKey = '';
async function washColors(e) { // recalcule les couleurs étendues si les traits ont changé
  const key = e.spread ? JSON.stringify([e.strokes.filter(q => q.c), e.heals.length]) : ''; if (key === washKey) return; washKey = key;
  if (!e.spread || !e.strokes.some(q => q.c)) { engine.setWash(null); return paint(); }
  const [w, h] = engine.size, s = Math.min(1, 480 / Math.max(w, h)), W = Math.max(1, Math.round(w * s)), Y = Math.max(1, Math.round(h * s));
  try { const d = await worker({ kind: 'spread', image: engine.region(whole({ heals: e.heals }), W, Y), extra: engine.marks(e.strokes, W, Y) }); if (washKey === key) { engine.setWash(new ImageData(d, W, Y)); paint(); } } catch (err) { console.warn(err); washKey = ''; }
}
const isGray = () => { const d = probe(original(), 48).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); return t / (d.length / 4) < 14; };
const NATURE = { Peau: '#d8a27e', Ciel: '#79abdc', Feuillage: '#6d9848', Bois: '#8c623f', Eau: '#4d8ca6', Brique: '#b4573e', Cheveux: '#5c4130', Lèvres: '#c4616a' };
const zone = () => cur.e.zones[brush.zone] ?? cur.e.zones[brush.zone = 0];
const INKS = ['#ffffff', '#111111', '#d8455b', '#f0803c', '#f2d14b', '#5bb562', '#3f8fd0', '#8f6bd8', '#e58ab8', '#8a5a3c'];
const HUES = `linear-gradient(90deg,${Array.from({ length: 13 }, (_, i) => `oklch(.7 .14 ${i * 30})`)})`;
const PANELS = {
  styles: () => {
    const mine = store.get('presets', {}), others = photos.filter(p => p !== cur);
    return [h2(tabName('styles')), hint('Un style règle tout d\'un coup. Touche une tranche, dose-le, puis ajuste dans les autres onglets.'),
      el('div', { className: 'strip' }, ...Object.entries(PRESETS).map(([n, e]) => el('div', {}, tile(n, e)))),
      ...(dose ? [slider('', { def: ['Dosage : ' + dose.name, 0, 100, 1, 100], get: () => dose.t, done: () => { const d = dose; commit(); dose = d; },
        set: t => { dose.t = t; cur.e = { ...cur.e, ...T.blend(dose.base, dose.target, t / 100) }; } })] : []),
      h2('Mes styles'),
      el('div', { className: 'strip' }, ...Object.entries(mine).map(([n, e]) => el('div', {}, tile(n, e),
        btn('×', () => { if (confirm(`Supprimer le style « ${n} » ?`)) { const { [n]: _, ...rest } = store.get('presets', {}); store.set('presets', rest); refresh(); } }, { className: 'del', attrs: { 'aria-label': 'Supprimer ' + n } })))),
      row(btn('Enregistrer ce style', () => {
        const n = prompt('Nom du style')?.trim(); if (!n) return;
        const now = store.get('presets', {});
        if (Object.hasOwn(now, n) && !confirm(`Remplacer « ${n} » ?`)) return;
        if (store.set('presets', { ...now, [n]: look(cur.e) })) refresh();
      }), btn('Partager par lien', shareLook), btn('Importer (Lightroom, .cube…)', () => $('#lookFile').click())), ...(cur.e.lut ? [slider('lutAmt'), row(btn('Retirer le filtre', () => resetKeys(['lut', 'lutAmt'])))] : []),
      h2('Versions de cette photo'), hint('Garde plusieurs essais de la même photo et passe de l\'un à l\'autre.'), row(btn('Garder cette version', () => { const v = store.get('v:' + cur.key, []); if (store.set('v:' + cur.key, [...v, { n: 'Version ' + ((+v.at(-1)?.n.match(/\d+/) || 0) + 1), e: cur.e }])) refresh(); }), ...store.get('v:' + cur.key, []).flatMap((v, i, a) => [btn(v.n, () => { morphFrom(cur.e); cur.e = complete(v.e); commit(); H.load(cur.e.heals).then(() => refresh()); }, { attrs: { 'aria-pressed': JSON.stringify(complete(v.e)) === snap(cur) } }), el('button', { title: 'Supprimer ' + v.n, onclick: () => { store.set('v:' + cur.key, a.filter((_, j) => j !== i)); refresh(); }, attrs: { 'aria-label': 'Supprimer ' + v.n } }, icon('shut'))])),
      h2("Copier l'ambiance d'une image"),
      el('p', { className: 'hint help', textContent: 'Une affiche, un film, une autre photo\u00a0: les curseurs se règlent pour s\'en rapprocher.' }),
      row(btn('Choisir une image', () => $('#moodFile').click())),
      ...(others.length ? [el('div', { className: 'strip short' }, ...others.slice(0, 12).map(p => {
        const c = el('canvas', { width: p.thumb.width, height: 120 }); c.getContext('2d').drawImage(p.thumb, 0, 0);
        return el('button', { className: 'look', title: p.file.name, onclick: () => matchTo(p.thumb, p.file.name) }, c);
      }))] : []),
      h2('Copier vers d\'autres photos'), row(btn('Copier', copy), btn('Coller', paste, { disabled: !clipboard }),
        btn(`Appliquer aux ${photos.length} photos`, () => {
          for (const p of others) setLook(look(cur.e), p);
          toast('Réglages appliqués partout, sauf cadrage et pinceau. Annulable photo par photo.');
        }, { disabled: !others.length }))];
  },
  light: () => [h2('Lumière', TABS.light[1]), hint('« Retouche auto » donne une bonne base : la lumière, puis les couleurs.'), row(btn('Retouche auto', () => auto(true, true)), btn('Lumière auto', () => auto(true)), btn('Couleurs auto', () => auto(false, true))),
    ...all('exp', 'con', 'hi', 'sh', 'wh', 'bl'), h2('Courbe', ['curve']), ...curveEditor()],
  color: () => [h2('Couleur', TABS.color[1]), ...whiteBalance(), ...all('vib', 'sat'), h2('Une couleur à la fois', band_('h', 's', 'l')), ...mixer(), ...grading(),
    h2('Palette de la photo'), hint('Les couleurs dominantes. Touche-en une pour copier son code.'), el('div', { className: 'colors' }, ...T.palette(probe(cur.e, 64), 6).map(c =>
      btn('', () => navigator.clipboard.writeText(c).then(() => toast(`${c} copié.`), () => toast(c)), { title: 'Copier ' + c, attrs: { 'aria-label': 'Copier ' + c, style: `--c:${c}` } })))],
  all: () => { // tous les réglages dans une colonne, sections repliables
    const fold = (name, keys, ...k) => el('details', { className: 'fold', open: folds[name] ?? false, ontoggle: ev => { folds[name] = ev.target.open; } }, el('summary', {}, name, el('i', { data: { keys: keys.join(' ') } })), el('div', { className: 'foldBody' }, ...k));
    return [h2('Réglages', TABS.all[1]), fold('Réglages de base', [...TABS.light[1].slice(0, 6), 'temp', 'tint', 'tex', 'cla', 'deh', 'vib', 'sat'], row(btn('Retouche auto', () => auto(true, true)), btn('Noir et blanc', mono, { attrs: { 'aria-pressed': cur.e.sat === -100 } })), ...whiteBalance(), ...all('exp', 'con', 'hi', 'sh', 'wh', 'bl'), h2('Présence'), ...all('tex', 'cla', 'deh', 'vib', 'sat')),
      fold('Courbe', ['curve'], ...curveEditor()), fold('Mélangeur de couleurs', band_('h', 's', 'l'), ...mixer()), fold('Colorisation', GRADE, ...grading()), fold('Détail', TABS.detail[1], ...PANELS.detail().slice(1)), fold('Effets', TABS.fx[1], ...PANELS.fx().slice(1))];
  },
  layers: () => {
    const list = cur.e.layers, l = list[sel], put = o => { Object.assign(cur.e.layers[sel], o); commit(); refresh(); };
    const sl = (k, name, min, max, step, dflt, unit = 1) => slider('', { def: [name, min, max, step, dflt], get: () => (cur.e.layers[sel]?.[k] ?? 0) * unit, set: v => { cur.e.layers[sel][k] = v / unit; } });
    const move = d => { const [q] = list.splice(sel, 1); sel += d; list.splice(sel, 0, q); commit(); refresh(); }, tool = (i, t, f, props) => el('button', { onclick: f, title: t, attrs: { 'aria-label': t }, ...props }, icon(i)), flip = (t, k, v = true) => btn(t, () => put({ [k]: l[k] ? undefined : v }), { attrs: { 'aria-pressed': !!l[k] } });
    const color = () => el('div', { className: 'inks' }, ...INKS.map(c => btn('', () => put({ c }), { title: c, attrs: { 'aria-label': 'Couleur ' + c, 'aria-pressed': c === l.c, style: `--c:${c}` } })), el('input', { type: 'color', value: l.c, title: 'Autre couleur', oninput: ev => { l.c = ev.target.value; paint(); }, onchange: () => put({}), attrs: { 'aria-label': 'Autre couleur' } }));
    return [h2(tabName('layers'), ['layers']), hint('Pose un texte, un logo ou une forme sur la photo. Glisse pour déplacer, tire le rond violet pour agrandir et tourner. Tu peux empiler autant d\'images que tu veux.'),
      el('div', { className: 'adds' }, el('button', { onclick: addText }, icon('type'), 'Texte'), el('button', { onclick: () => $('#layerFile').click() }, icon('image'), 'Image'), el('button', { onclick: () => addLayer({ t: 'rect', s: .3, s2: .2, c: '#8f6bd8' }) }, icon('shape'), 'Forme')),
      ...(list.filter(q => q.t === 'img').length > 1 ? [h2('Disposition des images'), row(...Object.entries(L.LAYOUTS).map(([k, t]) => btn(t, () => { place_(cur.e, k, ...M.cropSize(cur.e.crop, ...engine.size)); commit(); refresh(); })))] : []),
      ...(list.length ? [el('div', { className: 'stack' }, ...list.map((q, i) => el('div', { className: i === sel ? 'pick' : '' }, el('button', { className: 'name', onclick: () => { sel = i; refresh(); }, attrs: { 'aria-pressed': i === sel } }, icon({ text: 'type', img: 'image' }[q.t] ?? 'shape'), { text: q.text?.split('\n')[0] || 'Texte vide', img: 'Image', rect: 'Rectangle', disc: 'Rond' }[q.t]),
        tool('eye', q.off ? 'Montrer' : 'Cacher', () => { q.off = !q.off; commit(); refresh(); }, { className: q.off ? 'off' : '' }))).reverse())] : []),
      ...(l ? [row(tool('up', 'Passer devant', () => move(1), { disabled: sel === list.length - 1 }), tool('down', 'Passer derrière', () => move(-1), { disabled: !sel }), tool('reset', 'Tourner à gauche', () => put({ a: ((l.a - 90 + 540) % 360) - 180 })), tool('turn', 'Tourner à droite', () => put({ a: ((l.a + 90 + 540) % 360) - 180 })), tool('copy', 'Dupliquer', () => addLayer({ ...l, x: l.x + .04, y: l.y + .04 })), tool('trash', 'Supprimer', dropLayer), btn('Centrer', () => put({ x: cur.e.crop.cx, y: cur.e.crop.cy }))),
        ...(l.t === 'text' ? [el('textarea', { id: 'words', rows: 2, value: l.text, oninput: ev => { l.text = ev.target.value.slice(0, 2000); paint(); }, onchange: () => { commit(); refresh(); }, attrs: { 'aria-label': 'Texte' } }),
          el('div', { className: 'chips' }, ...Object.entries(L.FONTS).map(([n, f]) => btn(n, () => put({ f: n }), { attrs: { 'aria-pressed': l.f === n, style: `font-family:${f.replaceAll('"', "'")}` } }))),
          seg(...[['left', 'Gauche'], ['center', 'Centre'], ['right', 'Droite']].map(([k, t]) => btn(t, () => put({ al: k }), { attrs: { 'aria-pressed': (l.al ?? 'center') === k } }))), row(flip('Gras', 'b'), flip('Italique', 'it'), flip('Ombre', 'sh'), flip('Contour', 'out', l.c === '#111111' ? '#ffffff' : '#111111')), color(), sl('s', 'Taille', 1, 60, .5, 8, 100)]
          : l.t === 'img' ? [row(flip('Miroir', 'mx'), flip('Ombre', 'sh'), flip('Bordure', 'bd', '#ffffff')), sl('s', 'Taille', 1, 200, 1, 50, 100), sl('rd', 'Coins ronds', 0, 100, 1, 0), h2('Couper en'), row(...[['Entière', 0], ['1:1', 1], ['4:5', .8], ['3:2', 1.5], ['16:9', 16 / 9]].map(([t, v]) => btn(t, () => put({ ar: v || undefined }), { attrs: { 'aria-pressed': v ? Math.abs((l.ar ?? 0) - v) < .001 : !l.ar } }))),
            ...(l.ar ? ['px', 'py'].map((k, i) => slider('', { def: [i ? 'Partie montrée, haut / bas' : 'Partie montrée, gauche / droite', 0, 100, 1, 50], get: () => cur.e.layers[sel]?.[k] ?? 50, set: v => { cur.e.layers[sel][k] = v; } })) : [])]
          : [seg(...[['rect', 'Rectangle'], ['disc', 'Rond']].map(([k, t]) => btn(t, () => put({ t: k }), { attrs: { 'aria-pressed': l.t === k } }))), row(flip('Ombre', 'sh')), color(), sl('s', 'Largeur', 1, 200, 1, 30, 100), sl('s2', 'Hauteur', 1, 200, 1, 20, 100)]),
        sl('a', 'Angle', -180, 180, 1, 0), sl('o', 'Opacité', 0, 100, 1, 100)] : []),
      row(btn('Créer une image vide', openNew))];
  },
  fx: () => [h2('Effets', TABS.fx[1]), ...all('tex', 'cla', 'deh'), h2('Vignettage', ['vig', 'vigMid', 'vigFea']), ...all('vig', 'vigMid', 'vigFea'), h2('Grain', ['gra', 'graSize']), ...all('gra', 'graSize')],
  detail: () => [h2('Détail', TABS.detail[1]), row(btn(view.fit ? 'Voir à 100 %' : 'Revoir en entier', () => { toggleZoom(); refresh(); })), el('p', { className: 'hint', textContent: 'Ces réglages se jugent à 100 %.' }), ...all('sha', 'nrL', 'nrC'), h2('Objectif', ['dist', 'caR', 'caB']), ...all('dist', 'caR', 'caB')],
  brush: () => {
    const mode = (m, t) => btn(t, () => { brush.mode = m; picking = false; refresh(); }, { attrs: { 'aria-pressed': brush.mode === m } });
    const own = (k, name, min = 0, max = 100) => slider('', { def: [name, min, max, 1, { size: 90, soft: 70, force: 100 }[k]], get: () => brush[k], set: v => { brush[k] = v; }, done: () => {}, redraw: () => {} });
    const ink = c => btn('', () => { brush.color = c; refresh(); }, { title: c, attrs: { 'aria-label': 'Couleur ' + c, 'aria-pressed': c === brush.color, style: `--c:${c}` } });
    const free = el('input', { type: 'color', value: brush.color, title: 'Toutes les couleurs', oninput: ev => { brush.color = ev.target.value; }, onchange: () => refresh(), attrs: { 'aria-label': 'Choisir une autre couleur' } });
    const about = { adjust: 'Peins une zone, puis règle-la plus bas. Ajoute une zone pour des réglages différents ailleurs.', color: cur.e.spread ? 'Une petite touche par matière suffit : la couleur s\'arrête aux contours.' : 'Choisis une couleur et peins. Chaque trait garde la sienne.' }[brush.mode];
    const zones = cur.e.zones, dropZone = () => { // les traits des zones suivantes changent de numéro
      const z = brush.zone; cur.e.strokes = cur.e.strokes.filter(q => q.c || (q.z ?? 0) !== z).map(q => (!q.c && q.z > z ? { ...q, z: q.z - 1 } : q));
      zones.length > 1 ? zones.splice(z, 1) : zones.splice(0, 1, newZone()); brush.zone = Math.max(0, z - 1); commit(); refresh();
    };
    const modes = seg(mode('adjust', 'Régler'), mode('color', 'Colorer'), mode('heal', 'Effacer'));
    if (brush.mode === 'heal') return [h2(tabName('brush'), TABS.brush[1]), modes, hint("Passe sur l'objet à faire disparaître, en débordant un peu. Il est remplacé par ce qui l'entoure. Marche bien sur un ciel, du sable, un mur, de l'herbe ; moins bien devant un visage ou un motif régulier."),
      own('size', 'Taille', 6, 300), row(btn('Autre résultat', rubAgain, { disabled: rubbing || !cur.e.heals.length }), btn('Remettre le dernier objet', () => { cur.e.heals = cur.e.heals.slice(0, -1); commit(); refresh(); }, { disabled: rubbing || !cur.e.heals.length }), btn('Tout remettre', () => resetKeys(['heals']), { disabled: rubbing || cur.e.heals.length < 2 }))];
    return [h2(tabName('brush'), TABS.brush[1]), modes,
      ...(brush.mode === 'adjust' ? [row(...zones.map((_, i) => btn('Zone ' + (i + 1), () => { brush.zone = i; brush.show = true; refresh(); setTimeout(() => { brush.show = false; paint(); }, 900); }, { attrs: { 'aria-pressed': i === brush.zone } })),
        btn('+ Zone', () => { zones.push(newZone()); brush.zone = zones.length - 1; brush.erase = false; commit(); refresh(); }, { disabled: zones.length >= 6, title: zones.length >= 6 ? 'Six zones au maximum' : 'Ajouter une zone', attrs: { 'aria-label': 'Ajouter une zone' } }))] : []),
      seg(...[['brush', 'Pinceau'], ['line', 'Dégradé'], ['disc', 'Cercle']].map(([k, t]) => btn(t, () => { brush.shape = k; brush.erase = false; refresh(); }, { attrs: { 'aria-pressed': brush.shape === k && !brush.erase } })), btn('Gomme', () => { brush.erase = true; brush.shape = 'brush'; refresh(); }, { attrs: { 'aria-pressed': brush.erase } })),
      hint({ line: "Glisse sur la photo : l'effet est plein au départ et s'efface à l'arrivée. Pratique pour un ciel. ", disc: 'Glisse depuis le centre du sujet : le cercle grandit avec ton geste. ', brush: about }[brush.shape]),
      ...(brush.mode === 'color' ? [row(btn('Coloriser : étendre aux formes', () => { cur.e.spread = !cur.e.spread; commit(); refresh(); }, { attrs: { 'aria-pressed': cur.e.spread } })), el('div', { className: 'chips' }, ...Object.entries(NATURE).map(([n, c]) => btn(n, () => { brush.color = c; refresh(); }, { className: 'dot', attrs: { 'aria-pressed': c === brush.color, style: `--c:${c}` } }))), el('div', { className: 'inks' }, ...INKS.map(ink)), row(free, btn('Prendre dans la photo', () => { picking = picking ? false : 'ink'; refresh(); }, { attrs: { 'aria-pressed': !!picking } })), hint('Couleurs de la photo :'), el('div', { className: 'inks' }, ...T.palette(probe(original(), 64), 6).map(ink))] : []),
      ...(brush.shape === 'brush' ? [own('size', 'Taille', 6, 300)] : []), ...(brush.shape !== 'line' ? [own('soft', 'Douceur du bord')] : []), own('force', 'Force du trait', 5),
      ...(brush.mode === 'color' ? [h2('Couleurs peintes', PAINT), ...all(...PAINT)] : []),
      ...(brush.mode === 'adjust' ? [h2('Réglages de la zone ' + (brush.zone + 1), ['zone']), row(btn('Toute la photo', () => { cur.e.strokes.push({ r: .5, h: .98, o: 1, z: brush.zone, g: 'disc', p: [.5, .5, 1, 4, .5, 1] }); commit(); refresh(); }), btn('Inverser', () => { zone().inv = zone().inv ? 0 : 1; commit(); refresh(); }, { attrs: { 'aria-pressed': !!zone().inv } }), btn(zone().col ? 'Toutes les couleurs' : 'Une seule couleur', () => { if (zone().col) { zone().col = 0; commit(); } else picking = picking ? false : 'zone'; refresh(); }, { className: zone().col ? 'dot' : '', attrs: { 'aria-pressed': picking === 'zone' || !!zone().col, style: `--c:${zone().col || 'none'}` } }), btn('Voir la zone en rouge', () => { brush.show = !brush.show; refresh(); }, { attrs: { 'aria-pressed': brush.show } }), btn('Supprimer la zone', dropZone)),
        ...Object.keys(ZONE).map(k => slider('', { def: ZONE[k], text: ZHELP[k], get: () => zone()[k], set: v => { zone()[k] = v; } }))] : []),
      row(btn('Effacer toute la peinture', () => resetKeys(['strokes', 'zones']), { disabled: !cur.e.strokes.length }))];
  },
  crop: () => {
    const c = () => cur.e.crop, put = n => { cur.e.crop = n; refresh(); commit(); };
    let start;
    const turn = d => { const k = c(), s = d > 0 ? 1 : -1; // un quart de tour échange largeur et hauteur du cadre
      for (const l of cur.e.layers) [l.x, l.y] = [-s * l.y, s * l.x];
      put({ ...k, r: (k.r + (k.f ? -d : d) + 4) % 4, cx: -s * k.cy, cy: s * k.cx, w: k.h, h: k.w, ratio: k.ratio && 1 / k.ratio }); };
    const angle = slider('', { def: ['Redresser', -45, 45, .1, 0], get: () => c().a, done: () => { start = null; commit(); }, set: a => {
      start ??= c();
      cur.e.crop = start.auto ? M.autoCrop({ ...start, a }, ...frame()) : M.constrain({ ...start, a }, ...frame());
    } });
    const [ow, oh] = frame();
    const ratios = [['Libre', 0], ['Original', ow / oh], ['1:1', 1], ['4:5', 4 / 5], ['5:4', 5 / 4], ['3:2', 3 / 2], ['2:3', 2 / 3], ['16:9', 16 / 9], ['9:16', 9 / 16]];
    const picks = (ideas ?? []).map((k, i) => el('button', { className: 'look', onclick: () => put(k), attrs: { 'aria-label': `Cadrage proposé ${i + 1}`, 'aria-pressed': JSON.stringify(k) === JSON.stringify(c()) } }, pic(probe({ ...cur.e, crop: k }, 200))));
    return [h2(tabName('crop'), TABS.crop[1]), hint('« Cadrage auto » redresse la photo et propose trois cadrages. Rien n\'est perdu : tu peux toujours revenir au cadre entier.'), row(btn('Cadrage auto', autoFrame), btn('Horizon auto', level)), ...(picks.length ? [el('div', { className: 'strip short' }, ...picks)] : []), angle, h2('Format'), row(...ratios.map(([n, r]) => btn(n, () => put(r ? M.autoCrop({ ...c(), ratio: r }, ...frame()) : { ...c(), ratio: 0 }),
      { attrs: { 'aria-pressed': Math.abs(c().ratio - r) < 1e-6 } }))),
      h2('Perspective', ['persV', 'persH']), row(btn('Redresser les immeubles', upright)), ...all('persV', 'persH'),
      h2('Orientation'), row(btn('Quart de tour à gauche', () => turn(-1)), btn('Quart de tour à droite', () => turn(1)), btn('Miroir gauche / droite', () => { for (const l of cur.e.layers) l.x = -l.x; put({ ...c(), f: 1 - c().f, a: -c().a, cx: -c().cx }); }),
        btn('Miroir haut / bas', () => { for (const l of cur.e.layers) l.y = -l.y; put({ ...c(), f: 1 - c().f, r: (c().r + 2) % 4, a: -c().a, cy: -c().cy }); }), btn('Demi-tour', () => { for (const l of cur.e.layers) [l.x, l.y] = [-l.x, -l.y]; put({ ...c(), r: (c().r + 2) % 4, cx: -c().cx, cy: -c().cy }); }))];
  },
};

const folds = { 'Réglages de base': true };
function mono() { morphFrom(cur.e); cur.e.sat = cur.e.sat === -100 ? 0 : -100; commit(); refresh(); }
const track = t => ({ track: t });
const whiteBalance = () => [row(btn('Couleurs auto', () => auto(false, true)), btn('Pipette de blanc', () => { picking = !picking; refresh(); }, { attrs: { 'aria-pressed': picking === true } })),
  ...(picking === true ? [el('p', { className: 'hint', textContent: 'Vise une zone qui devrait être grise ou blanche. La loupe montre le point exact.' })] : []),
  slider('temp', track('linear-gradient(90deg,#4a86e0,#999,#e0a83a)')), slider('tint', track('linear-gradient(90deg,#4caf50,#999,#d050c0)'))];
function mixer() {
  const hue = i => `oklch(.7 .15 ${[29, 55, 105, 142, 195, 264, 300, 335][i & 7]})`;
  return [hint('Choisis une couleur de la photo. Les autres ne bougent pas.'), el('div', { className: 'row bands', attrs: { role: 'radiogroup', 'aria-label': 'Couleur à régler' } }, ...BANDS.map((n, i) =>
    btn('', () => { band = i; refresh(); }, { title: n, data: { keys: `h${i} s${i} l${i}` }, attrs: { role: 'radio', 'aria-label': n, 'aria-checked': i === band, style: `--c:${SWATCH[i]}` } }))), el('p', { className: 'hint', textContent: BANDS[band] + 's de la photo' }),
    slider('h' + band, track(`linear-gradient(90deg,${hue(band + 7)},${hue(band)},${hue(band + 1)})`)), slider('s' + band), slider('l' + band)];
}
const grading = () => [...[['gs', 'Teinter les ombres'], ['gm', 'Teinter les tons moyens'], ['gh', 'Teinter les hautes lumières']]
  .flatMap(([z, t]) => [h2(t, [z + 'H', z + 'S']), slider(z + 'H', track(HUES)), slider(z + 'S')]), slider('bal')];

// ---------- Ajouts : textes, images, formes ----------
function addLayer(o) { cur.e.layers.push({ x: cur.e.crop.cx, y: cur.e.crop.cy, a: 0, o: 100, ...o }); sel = cur.e.layers.length - 1; commit(); refresh(); }
function addText() { // clair sur sombre, sombre sur clair
  const d = probe(cur.e, 12).data; let y = 0; for (let i = 0; i < d.length; i += 4) y += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2] + (255 - d[i + 3]);
  const pale = y / (d.length / 4) > 150; addLayer({ t: 'text', text: 'Ton texte', s: .08, f: 'Moderne', b: true, c: pale ? '#111111' : '#ffffff', ...(pale ? {} : { sh: true }) }); $('#words')?.select();
}
function dropLayer() { cur.e.layers.splice(sel, 1); sel = Math.min(sel, cur.e.layers.length - 1); commit(); refresh(); }
$('#layerFile').onchange = async ev => {
  const all = [...ev.target.files]; ev.target.value = ''; if (cur) for (const f of all)
  try { const { bitmap } = await openPhoto(f, engine.maxTexture, toast); if (!bitmap) { toast('Un RAW ne peut pas être posé sur une photo. Exporte-le en JPEG ou PNG avant.'); continue; } const { layer, kept } = await L.addImage(f, bitmap); addLayer(layer); if (!kept) toast("Stockage indisponible : cette image ne sera pas retrouvée après fermeture. Exporte avant de quitter."); } catch (err) { console.warn(err); toast(unreadable(f)); }
};

// ---------- Montage : plusieurs photos dans une image ----------
function place_(e, kind, W, H) { const imgs = e.layers.filter(l => l.t === 'img'); L.arrange(kind, imgs.length, W, H).forEach((o, i) => { Object.assign(imgs[i], o); for (const k in imgs[i]) if (imgs[i][k] === undefined) delete imgs[i][k]; }); }
let awaiting = null; // montage demandé, en attente de photos
async function montage(kind) {
  const list = visible().slice(0, 12); $('#newDlg').close(); if (busy) return;
  if (list.length < 2) { awaiting = kind; toast('Choisis les photos du montage, deux ou plus.'); return pickFiles(); }
  const layers = [], { w, h, c } = blank; busy = true; loadId++; $('#stage').classList.add('working'); toast('Montage en cours…');
  try { // chaque photo entre avec ses réglages
    for (const p of list) { await loadInEngine(p); await washColors(p.e); const f = await renderFile(engine, p, { ...PLAIN, type: 'jpg', quality: 92, size: 2400 }); layers.push((await L.addImage(f, await createImageBitmap(f))).layer); }
  } catch (err) { console.warn(err); toast(err.message); layers.length = 0; } finally { busy = false; $('#stage').classList.remove('working'); }
  if (layers.length < 2) return cur && show(cur);
  const e = { layers: layers.map(l => ({ x: 0, y: 0, a: 0, o: 100, c: '#ffffff', ...l })) }; place_(e, kind, w, h); await create({ ...blank, c }, 'Montage', e); toast('Montage prêt. Touche une photo pour la déplacer, la tourner ou la recadrer.');
}

// ---------- Créer à partir de rien ----------
const SIZES = [['Post', 1080, 1350], ['Carré', 1080, 1080], ['Story', 1080, 1920], ['Miniature vidéo', 1280, 720], ['Écran', 1920, 1080], ['Affiche A4', 2480, 3508]];
let blank = { w: 1080, h: 1350, c: '#ffffff' };
async function newImage({ id, w, h, c, name }, e) {
  const k = el('canvas', { width: w, height: h }), x = k.getContext('2d'); if (c) { x.fillStyle = c; x.fillRect(0, 0, w, h); }
  const b = await new Promise(r => k.toBlob(r, 'image/png')); k.width = 0; if (!b) return toast(`${w} × ${h} px, c'est trop grand pour cet appareil.`);
  await addFiles([Object.assign(new File([b], name + '.png', { type: 'image/png' }), { key: 'e:new-' + id, fresh: true, ...(e && { e }) })]); goTab('layers');
}
function openNew() { newPanel(); if (!$('#newDlg').open) $('#newDlg').showModal(); }
function newPanel() {
  const made = store.get('made', []), set = o => { blank = { ...blank, ...o }; newPanel(); }, num = (k, t) => el('label', {}, t, el('input', { type: 'number', min: 16, max: 8192, value: blank[k], onchange: ev => set({ [k]: M.clamp(Math.round(+ev.target.value) || 1080, 16, 8192) }) }));
  $('#newBody').replaceChildren(el('div', { className: 'goals' }, ...SIZES.map(([n, w, h]) => { const z = 34 / Math.max(w, h); return el('button', { type: 'button', onclick: () => set({ w, h }), attrs: { 'aria-pressed': blank.w === w && blank.h === h } }, el('i', { className: 'full', attrs: { style: `width:${w * z}px;height:${h * z}px` } }), n); })),
    el('div', { className: 'row nums' }, num('w', 'Largeur'), num('h', 'Hauteur')), el('h2', { textContent: 'Fond' }),
    el('div', { className: 'inks' }, btn('', () => set({ c: '' }), { type: 'button', className: 'none', title: 'Transparent', attrs: { 'aria-label': 'Fond transparent', 'aria-pressed': !blank.c } }), ...INKS.map(c => btn('', () => set({ c }), { type: 'button', title: c, attrs: { 'aria-label': 'Fond ' + c, 'aria-pressed': c === blank.c, style: `--c:${c}` } })), el('input', { type: 'color', value: blank.c || '#ffffff', onchange: ev => set({ c: ev.target.value }), attrs: { 'aria-label': 'Autre couleur de fond' } })),
    el('h2', { textContent: 'Montage de plusieurs photos' }), el('p', { textContent: visible().length > 1 ? `Avec tes ${Math.min(12, visible().length)} photos ouvertes, au format choisi ci-dessus. Tout reste modifiable ensuite.` : 'Choisis une disposition, puis tes photos.' }),
    el('div', { className: 'goals plans' }, ...Object.entries(L.LAYOUTS).map(([k, t]) => el('button', { type: 'button', onclick: () => montage(k) }, el('i', { className: 'plan' }, ...L.arrange(k, 4, 44, 34).map(o => el('b', { attrs: { style: `left:${(o.x + .5) * 100}%;top:${(o.y + .5) * 100}%;width:${o.s * 44}px;height:${o.s * 44 / o.ar}px;rotate:${o.a}deg` } }))), t))),
    ...(made.length ? [el('h2', { textContent: 'Tes créations' }), el('div', { className: 'stack' }, ...made.map(m => el('div', {}, btn(`${m.name}, ${m.w} × ${m.h}`, () => { $('#newDlg').close(); newImage(m); }, { type: 'button', className: 'name' }),
      el('button', { type: 'button', title: 'Supprimer', onclick: () => { if (!confirm(`Supprimer « ${m.name} » ? C'est définitif.`)) return; store.set('made', store.get('made', []).filter(q => q.id !== m.id)); const p = photos.find(q => q.key === 'e:new-' + m.id); if (p) closePhoto(p); try { localStorage.removeItem('e:new-' + m.id); } catch { /* stockage bloqué */ } newPanel(); }, attrs: { 'aria-label': 'Supprimer ' + m.name } }, icon('trash')))))] : []));
}
function create(o, word, e) {
  const made = store.get('made', []), m = { ...o, id: Date.now().toString(36), name: `${word} ${Math.max(0, ...made.filter(q => q.name.startsWith(word)).map(q => +q.name.match(/\d+$/)?.[0] || 0)) + 1}` };
  store.set('made', [m, ...made]); return newImage(m, e);
}
$('#newGo').onclick = () => { $('#newDlg').close(); create(blank, 'Création'); };

// ---------- Import de réglages Lightroom et Photoshop ----------
async function importLooks(files) {
  const mine = store.get('presets', {}), done = [], bad = [], lost = new Set(); let rough = false;
  for (const f of files) try {
    const r = await readPreset(f), e = T.cleanLook(r.e, LOOKS); if (r.lut) { e.lut = disk.newId(); await disk.put('l:' + e.lut, { n: r.lut.n, data: r.lut.data }); } if (!Object.keys(e).length) throw new Error('aucun réglage reconnu');
    let n = r.name, i = 2; while (Object.hasOwn(mine, n) || Object.hasOwn(PRESETS, n)) n = `${r.name} ${i++}`;
    mine[n] = e; done.push(n); rough ||= !r.lut; r.lost.forEach(q => lost.add(q));
  } catch (err) { console.warn(f.name, err); bad.push(f.name); }
  if (done.length && !store.set('presets', mine)) return; await loadLuts();
  if (cur && done.length) { goTab('styles'); refresh(); }
  toast([done.length && (done.length > 1 ? `${done.length} styles importés${rough ? ', rendu approché' : ''}.` : `« ${done[0]} » importé dans tes styles${rough ? ', rendu approché' : ''}.`), lost.size && `Non repris : ${[...lost].join(', ')}.`, bad.length && `Illisible : ${bad.slice(0, 3).join(', ')}.`].filter(Boolean).join(' '));
}
$('#lookFile').onchange = ev => { const f = [...ev.target.files]; ev.target.value = ''; importLooks(f); };

const changedCurve = k => '' + cur.e.curve[k] !== '0,0,1,1';
let redrawCurve = () => {}, tone = null; // tone : point de courbe tiré directement sur la photo
function curveEditor() {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.id = 'curve'; svg.setAttribute('viewBox', '-4 -4 108 108'); svg.setAttribute('aria-label', 'Courbe de tonalité');
  const colors = { rgb: '#eee', r: '#f05050', g: '#50c060', b: '#5080f0' }, pts = () => cur.e.curve[channel];
  const add = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); svg.append(n); return n; };
  const drawCurve = focus => {
    svg.replaceChildren();
    const wash = { r: ['#f05050', '#30c0c0'], g: ['#50c060', '#d050b0'], b: ['#5080f0', '#d8c040'] }[channel]; // ce qu'on ajoute en montant, en baissant
    if (wash) { add('path', { class: 'w', fill: wash[0], d: 'M0 100L100 0H0z' }); add('path', { class: 'w', fill: wash[1], d: 'M0 100L100 0V100z' }); }
    add('path', { class: 'g', d: 'M25 0V100M50 0V100M75 0V100M0 25H100M0 50H100M0 75H100M0 100L100 0' });
    add('path', { stroke: colors[channel], d: 'M' + [...M.curveLut(pts(), 101)].map((v, i) => `${i} ${100 - v * 100}`).join('L') });
    pts().forEach(([x, y], i) => {
      const c = add('circle', { cx: x * 100, cy: 100 - y * 100, r: 2.6, tabindex: 0, role: 'button', 'aria-label': `Point ${i + 1}, entrée ${Math.round(x * 100)}, sortie ${Math.round(y * 100)}` });
      c.onkeydown = ev => {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
        if (d) move(i, x + d[0] / 100, y + d[1] / 100); else if (ev.key === 'Delete' || ev.key === 'Backspace') remove(i); else return;
        ev.preventDefault(); ev.stopPropagation(); commit(); drawCurve(i);
      };
      if (i === focus) c.focus();
    });
    paint();
  };
  const read = i => { const t = add('text', { x: 3, y: 8 }), [x, y] = pts()[i]; t.textContent = `Entrée ${Math.round(x * 255)}  Sortie ${Math.round(y * 255)}`; };
  const move = (i, x, y) => { const p = pts(); p[i] = [M.clamp(x, i ? p[i - 1][0] + .01 : 0, i < p.length - 1 ? p[i + 1][0] - .01 : 1), M.clamp(y, 0, 1)]; };
  const remove = i => { if (i && i < pts().length - 1) pts().splice(i, 1); };
  const at = ev => { const r = svg.getBoundingClientRect(); return [((ev.clientX - r.left) / r.width * 108 - 4) / 100, 1 - ((ev.clientY - r.top) / r.height * 108 - 4) / 100]; };
  let drag = -1, off = [0, 0]; // off : écart doigt-point, pour que le point ne saute pas
  svg.onpointerdown = ev => {
    const [x, y] = at(ev), p = pts();
    const reach = ev.pointerType === 'touch' ? .11 : .05, d = p.map(q => Math.hypot(q[0] - x, q[1] - y)); drag = Math.min(...d) < reach ? d.indexOf(Math.min(...d)) : -1;
    off = drag < 0 ? [0, 0] : [p[drag][0] - x, p[drag][1] - y];
    if (drag < 0) {
      drag = p.findIndex(q => q[0] > x);
      if (drag < 1 || x - p[drag - 1][0] < .02 || p[drag][0] - x < .02) { drag = -1; return; }
      p.splice(drag, 0, [x, M.clamp(y, 0, 1)]);
    }
    svg.setPointerCapture(ev.pointerId); drawCurve(); read(drag);
  };
  svg.onpointermove = ev => { if (drag >= 0) { const [x, y] = at(ev); move(drag, x + off[0], y + off[1]); drawCurve(); read(drag); } };
  svg.onpointerup = svg.onpointercancel = () => { if (drag >= 0) { drag = -1; commit(); drawCurve(); } };
  svg.ondblclick = ev => { const [x, y] = at(ev), i = pts().findIndex(q => Math.hypot(q[0] - x, q[1] - y) < .06); if (i >= 0) { remove(i); commit(); drawCurve(); } };
  drawCurve(); redrawCurve = drawCurve;
  // Trois curseurs pour qui ne veut pas toucher au graphique : ils posent un point au quart, au milieu, aux trois quarts.
  const spot = (x, name, text) => slider('', { def: [name, -40, 40, 1, 0], text, redraw: () => drawCurve(), get: () => Math.round((M.curveLut(pts(), 1001)[x * 1000] - x) * 100), set: v => {
    const p = pts(); let i = p.findIndex(q => Math.abs(q[0] - x) < .03); if (i < 0) { i = p.findIndex(q => q[0] > x); p.splice(i, 0, [x, x]); } p[i] = [p[i][0], M.clamp(p[i][0] + v / 100, 0, 1)]; } });
  const [more, less] = { rgb: ['éclaircit', 'assombrit'], r: ['ajoute du rouge', 'ajoute du cyan'], g: ['ajoute du vert', 'ajoute du magenta'], b: ['ajoute du bleu', 'ajoute du jaune'] }[channel];
  return [seg(...Object.entries({ rgb: 'RVB', r: 'Rouge', g: 'Vert', b: 'Bleu' }).map(([k, n]) => btn(n, () => { channel = k; refresh(); }, { className: changedCurve(k) ? 'on' : '', attrs: { 'aria-pressed': k === channel } }))),
    hint(`Vers le haut ${more}, vers le bas ${less}. Les parties sombres sont à gauche, les claires à droite.`), el('div', { id: 'curveBox' }, svg),
    row(btn('Régler sur la photo', () => { picking = picking === 'curve' ? false : 'curve'; refresh(); }, { attrs: { 'aria-pressed': picking === 'curve' } }), btn('Remettre droite', () => { morphFrom(cur.e); cur.e.curve[channel] = line(); commit(); refresh(); }, { disabled: !changedCurve(channel) })),
    ...(picking === 'curve' ? [el('p', { className: 'hint', textContent: `Pose le doigt sur la photo, puis glisse : en haut ${more}, en bas ${less}.` })] : []),
    spot(.25, 'Parties sombres'), spot(.5, 'Parties moyennes'), spot(.75, 'Parties claires'), hint('Sur le graphique : touche pour ajouter un point, touche-le deux fois pour le retirer.')];
}

function goTab(k) {
  if (tab === k) return; view.fit = view.fit || k === 'crop' || tab === 'crop'; tab = k; picking = false; panel.scrollTop = 0; refresh(); enter(); if (cur) store.set('last', { key: cur.key, tab });
}
function buildTabs() {
  const side = ui === 'lr' && wide.matches; $('#side').hidden = !side; root.dataset.ui = ui; // en grand, les styles ont leur propre colonne à gauche
  if (!UIS[ui].tabs.includes(tab) || (side && tab === 'styles')) tab = homeTab();
  $('#tabs').replaceChildren(pill, ...UIS[ui].tabs.filter(k => !(side && k === 'styles')).map(k => el('button', { data: TABS[k][1].length ? { k, keys: TABS[k][1].join(' ') } : { k }, attrs: { role: 'tab', 'aria-label': tabName(k) }, title: tabName(k), onclick: () => goTab(k) }, icon(k), el('span', { textContent: tabName(k) }))));
}
const pill = el('i', { id: 'pill' });
function slidePill() { const b = $('#tabs [aria-selected=true]'); if (b) Object.assign(pill.style, { width: b.offsetWidth + 'px', height: b.offsetHeight + 'px', transform: `translate(${b.offsetLeft}px,${b.offsetTop}px)` }); }
new ResizeObserver(slidePill).observe($('#tabs'));
let entering;
function enter() { [...panel.children].forEach((n, i) => n.style.setProperty('--n', i)); panel.classList.remove('enter'); void panel.offsetWidth; panel.classList.add('enter'); clearTimeout(entering); entering = setTimeout(() => panel.classList.remove('enter'), 700); }
function refresh() {
  for (const b of $('#tabs').querySelectorAll('button')) b.setAttribute('aria-selected', b.dataset.k === tab);
  slidePill();
  buttons(); canvas.classList.toggle('paint', tab === 'brush' && (brush.shape === 'brush' || brush.mode === 'heal')); canvas.classList.toggle('pick', !!picking || (tab === 'brush' && brush.shape !== 'brush' && brush.mode !== 'heal')); $('#ring').hidden = $('#loupe').hidden = true; $('#compare').setAttribute('aria-pressed', split !== null);
  if (!cur) return;
  brush.zone = Math.min(brush.zone, cur.e.zones.length - 1);
  cur.saved ??= snap(cur);
  const y = panel.scrollTop; panel.replaceChildren(...PANELS[tab]()); panel.scrollTop = y; panel.setAttribute('aria-label', tabName(tab));
  washColors(cur.e); filmBar();
  const side = $('#side'); if (!side.hidden) { const z = side.scrollTop; side.replaceChildren(...PANELS.styles()); side.scrollTop = z; }
  paint();
}
function copy() { clipboard = look(cur.e); toast('Réglages copiés, sauf cadrage et pinceau.'); refresh(); }
function paste() { if (clipboard) { setLook(clipboard); refresh(); } }

// ---------- Recadrage à la souris ou au doigt ----------
const box = $('#crop');
function placeCrop() {
  box.hidden = tab !== 'crop'; if (box.hidden) return;
  const [ow, oh] = frame(), c = cur.e.crop, k = view.z / dpr(), W = canvas.width / dpr(), H = canvas.height / dpr();
  Object.assign(box.style, { left: ((c.cx - c.w / 2) * ow - view.x) * k + W / 2 + 'px', top: ((c.cy - c.h / 2) * oh - view.y) * k + H / 2 + 'px', width: c.w * ow * k + 'px', height: c.h * oh * k + 'px' });
}
let grab = null;
box.onpointerdown = ev => { if (!ev.isPrimary || ev.button) return; ev.preventDefault(); box.setPointerCapture(ev.pointerId); grab = { x: ev.clientX, y: ev.clientY, c: cur.e.crop, h: ev.target.dataset.h ?? '' }; };
box.onpointermove = ev => {
  if (!grab) return;
  if (!ev.buttons) return drop(); // relâché hors de notre vue
  const [ow, oh] = frame(), k = dpr() / view.z, dx = (ev.clientX - grab.x) * k / ow, dy = (ev.clientY - grab.y) * k / oh, { c, h } = grab;
  if (!h) { const a = M.slide(c, { ...c, cx: c.cx + dx }, ow, oh); cur.e.crop = { ...M.slide(a, { ...a, cy: a.cy + dy }, ow, oh), auto: false }; return paint(); }
  const sx = h.includes('w') ? -1 : h.includes('e') ? 1 : 0, sy = h.includes('n') ? -1 : h.includes('s') ? 1 : 0;
  let w = Math.max(.03, c.w + sx * dx), hh = Math.max(.03, c.h + sy * dy);
  if (c.ratio) { const q = c.ratio * oh / ow; if (sx && (!sy || Math.abs(w - c.w) > Math.abs(hh - c.h) * q)) hh = w / q; else w = hh * q; }
  // Le côté opposé à la poignée ne bouge pas.
  cur.e.crop = { ...M.slide(c, { ...c, w, h: hh, cx: c.cx + sx * (w - c.w) / 2, cy: c.cy + sy * (hh - c.h) / 2 }, ow, oh), auto: false }; paint();
};
const drop = () => { if (grab) { grab = null; commit(); refresh(); } };
box.onpointerup = box.onpointercancel = box.onlostpointercapture = drop;

// ---------- Zoom et déplacement ----------
const fingers = new Map();
const local = ev => { const r = canvas.getBoundingClientRect(); return [(ev.clientX - r.left) * dpr(), (ev.clientY - r.top) * dpr()]; };
function zoomAt(z, px, py) {
  const m = toFrame(), [fx, fy] = M.apply(m, px, py);
  view.fit = false; view.z = M.clamp(z, .02, 16);
  view.x = fx - (px - canvas.width / 2) / view.z; view.y = fy - (py - canvas.height / 2) / view.z; paint();
}
function toggleZoom(px = canvas.width / 2, py = canvas.height / 2) { if (!cur || tab === 'crop') return; if (view.fit) zoomAt(1, px, py); else { view.fit = true; paint(); } }
canvas.onwheel = ev => { ev.preventDefault(); if (cur && tab !== 'crop') zoomAt(view.z * Math.exp(-ev.deltaY * (ev.deltaMode ? .05 : .0015)), ...local(ev)); };
canvas.ondblclick = ev => { if (tab === 'layers' && layerAt(ev)) return $('#words')?.focus(); if (!picking && tab !== 'brush') toggleZoom(...local(ev)); };

// Loupe : montre ce que le doigt cache.
function aim(ev) {
  render(); // le canvas WebGL n'est lisible que juste après un dessin
  const l = $('#loupe'), x = l.getContext('2d'), [px, py] = local(ev).map(Math.round), r = $('#stage').getBoundingClientRect(), X = ev.clientX - r.left, Y = ev.clientY - r.top, up = ev.pointerType === 'mouse' ? 24 : 56;
  x.imageSmoothingEnabled = false; x.fillStyle = '#000'; x.fillRect(0, 0, 132, 132); x.drawImage(canvas, px - 5, py - 5, 11, 11, 0, 0, 132, 132);
  x.strokeStyle = '#000'; x.lineWidth = 4; x.strokeRect(60, 60, 12, 12); x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(60, 60, 12, 12);
  l.style.left = M.clamp(X - 66, 0, Math.max(0, r.width - 132)) + 'px'; l.style.top = (Y - up - 132 >= 0 ? Y - up - 132 : Y + up) + 'px'; l.hidden = false;
}
function under(ev) { // position dans le cadre, de 0 à 1, ou null en dehors
  const [fx, fy] = M.apply(toFrame(), ...local(ev)), [ow, oh] = frame(), c = cur.e.crop, u = (fx / ow - c.cx) / c.w + .5, v = (fy / oh - c.cy) / c.h + .5;
  return u < 0 || u > 1 || v < 0 || v > 1 ? null : [u, v];
}
function toneStart(ev) { // trouve le ton visé, tel qu'il entre dans la courbe
  const at = under(ev); if (!at) return;
  const flat = Object.fromEntries(['vib', 'sat', 'gra', ...band_('h', 's', 'l'), ...GRADE].map(k => [k, 0])), q = engine.region({ ...cur.e, ...flat, curve: defaults().curve }, 512, 512, Math.floor(at[0] * 511), Math.floor(at[1] * 511), 1, 1).data;
  const x = M.clamp(channel === 'rgb' ? M.luma(q) / 255 : q['rgb'.indexOf(channel)] / 255, .02, .98), p = cur.e.curve[channel]; let i = p.findIndex(k => Math.abs(k[0] - x) < .05);
  if (i < 0) { const y = M.curveLut(p, 1001)[Math.round(x * 1000)]; i = p.findIndex(k => k[0] > x); if (i < 1) return; p.splice(i, 0, [x, y]); }
  tone = { p: p[i], y: ev.clientY, v: p[i][1] }; redrawCurve();
}
function pick(ev) {
  const at = under(ev); if (!at) return; const [u, v] = at;
  if (picking === 'ink' || picking === 'zone') {
    const [r, g, b] = engine.region(picking === 'zone' ? original() : cur.e, 512, 512, Math.floor(u * 511), Math.floor(v * 511), 1, 1).data; const hex = '#' + [r, g, b].map(q => q.toString(16).padStart(2, '0')).join(''); if (picking === 'zone') { zone().col = hex; if (!cur.e.strokes.some(q => !q.c && (q.z ?? 0) === brush.zone)) toast('Couleur retenue. Peins la zone, ou choisis « Toute la photo ».'); commit(); } else brush.color = hex; picking = false; return refresh();
  }
  // Moyenne d'une petite zone de l'original, pour ne pas viser un pixel de bruit.
  const d = engine.region(original(), 512, 512, Math.min(507, Math.floor(u * 512)), Math.min(507, Math.floor(v * 512)), 5, 5).data, s = [0, 0, 0];
  for (let i = 0; i < d.length; i++) if (i % 4 < 3) s[i % 4] += M.toLinear(d[i] / 255) / 25;
  Object.assign(cur.e, M.wbFromPixel(s)); picking = false; commit(); refresh();
}

// Pinceau : un trait est une liste de points (u, v, pression) dans la photo d'origine, il suit donc le recadrage.
let stroke = null, aiming = false;
function strokeTo(ev) {
  const p = stroke.p;
  if (stroke.g) { // dégradé ou cercle : seulement le départ et l'arrivée, la couche est refaite à chaque mouvement
    const at = toSource(local(ev)).map(x => Math.round(x * 1e4) / 1e4); if (!p.length) p.push(...at, 1); p.splice(3, 3, ...at, 1); cur.e.strokes = [...cur.e.strokes]; return paint();
  }
  for (const q of ev.getCoalescedEvents?.().length ? ev.getCoalescedEvents() : [ev]) {
    const [u, v] = toSource(local(q)), f = q.pointerType === 'pen' ? M.clamp(q.pressure, .02, 1) : 1, n = p.length;
    if (!n || Math.hypot(u - p[n - 3], v - p[n - 2]) > stroke.r * .06) p.push(...[u, v, f].map(x => Math.round(x * 1e4) / 1e4));
  }
  paint();
}
function rubTo(ev) { const at = local(ev); rub.p.push(toSource(at)); (rub.px ??= []).push(at); paint(); }
function ring(ev) {
  const r = $('#stage').getBoundingClientRect(), o = $('#ring'); o.hidden = tab !== 'brush' || (brush.shape !== 'brush' && brush.mode !== 'heal') || !cur || (ev.pointerType === 'touch' && !stroke && !rub);
  Object.assign(o.style, { left: ev.clientX - r.left + 'px', top: ev.clientY - r.top + 'px', width: brush.size + 'px', height: brush.size + 'px' });
}
canvas.onpointerdown = ev => {
  if (!cur || (ev.button && ev.button !== 1 && ev.button !== 5)) return; // 1 : molette, 5 : gomme du stylet
  ev.preventDefault(); canvas.setPointerCapture(ev.pointerId);
  if (picking === 'curve') return toneStart(ev);
  if (picking) { aiming = true; return aim(ev); }
  if (ev.pointerType === 'pen') seenPen = true;
  fingers.set(ev.pointerId, local(ev));
  if (tab === 'brush' && brush.mode === 'heal' && ev.button !== 1 && !(seenPen && ev.pointerType === 'touch')) {
    if (fingers.size > 1) { rub = null; return paint(); } if (rubbing) return;
    rub = { r: brush.size / 2 * dpr() / view.z / Math.max(...engine.size), p: [] }; rubTo(ev); return ring(ev);
  }
  if (tab === 'layers' && !ev.button) {
    if (fingers.size > 1) { if (held) { Object.assign(cur.e.layers[sel], held.from); held = null; paint(); } return; } // deuxième doigt : c'est un zoom
    const h = layerAt(ev), [px, py] = local(ev); if ((h?.i ?? -1) !== sel) { sel = h?.i ?? -1; refresh(); }
    if (h) held = { ...h, px, py, from: { ...cur.e.layers[sel] } }; return;
  }
  if (tab === 'brush' && ev.button !== 1 && fingers.size === 1 && !(seenPen && ev.pointerType === 'touch')) {
    if (brush.mode === 'adjust' && !brush.erase && !cur.e.strokes.some(q => !q.c && (q.z ?? 0) === brush.zone) && !changed(['zone'])) { zone().exp = .6; stroke = { fresh: true }; } // sinon le premier trait ne montrerait rien
    const fresh = stroke?.fresh; stroke = { r: Math.round(brush.size / 2 * dpr() / view.z / Math.max(...engine.size) * 1e5) / 1e5, h: 1 - brush.soft / 100, o: brush.force / 100, ...(brush.erase || ev.button === 5 ? { x: 1 } : {}), ...(brush.mode === 'color' ? { c: brush.color } : { z: brush.zone }), ...(brush.shape !== 'brush' ? { g: brush.shape } : {}), p: [] };
    if (stroke.c && !cur.e.strokes.some(q => q.c) && isGray()) cur.e.spread = true; // photo noir et blanc : une touche suffit
    cur.e.strokes.push(stroke); Object.defineProperty(stroke, 'fresh', { value: fresh, enumerable: false }); strokeTo(ev); ring(ev);
  } else if (stroke) { cur.e.strokes = cur.e.strokes.slice(0, -1); if (stroke.fresh) zone().exp = 0; stroke = null; paint(); } // deuxième doigt : c'était un zoom
};
canvas.onpointermove = ev => {
  if (tone) { tone.p[1] = M.clamp(tone.v + (tone.y - ev.clientY) / 260, 0, 1); return redrawCurve(); }
  if (picking === 'curve') return;
  if (picking && cur) { if (aiming || ev.pointerType !== 'touch') aim(ev); return; }
  ring(ev);
  const old = fingers.get(ev.pointerId); if (!old) return;
  if (stroke) return strokeTo(ev);
  if (rub && !rubbing) return rubTo(ev);
  if (held) return dragLayer(ev);
  if (tab === 'crop') return;
  const now = local(ev), other = [...fingers].find(([id]) => id !== ev.pointerId)?.[1];
  fingers.set(ev.pointerId, now);
  if (other) {
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), mid = [(now[0] + other[0]) / 2, (now[1] + other[1]) / 2];
    view.x -= (now[0] - old[0]) / 2 / view.z; view.y -= (now[1] - old[1]) / 2 / view.z;
    zoomAt(view.z * d(now, other) / Math.max(1, d(old, other)), ...mid);
  } else if (!view.fit) { view.x -= (now[0] - old[0]) / view.z; view.y -= (now[1] - old[1]) / view.z; paint(); }
};
canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = ev => {
  if (tone) { tone = null; commit(); return refresh(); }
  if (aiming) { aiming = false; $('#loupe').hidden = true; if (ev.type === 'pointerup') pick(ev); return; }
  fingers.delete(ev.pointerId);
  if (rub && !rubbing) { if (ev.type === 'pointercancel') { rub = null; return paint(); } return rubDone(); }
  if (held) { held = null; commit(); refresh(); return; }
  if (stroke) { if (stroke.g && Math.hypot(stroke.p[0] - stroke.p[3], stroke.p[1] - stroke.p[4]) < .01) { cur.e.strokes = cur.e.strokes.slice(0, -1); if (stroke.fresh) zone().exp = 0; } stroke = null; commit(); refresh(); }
};
canvas.onpointerleave = () => { if (!stroke) $('#ring').hidden = true; if (!aiming) $('#loupe').hidden = true; };
canvas.oncontextmenu = ev => ev.preventDefault();

// Comparaison : une limite que l'on fait glisser entre l'original et la retouche.
const setSplit = v => { split = v; $('#split').setAttribute('aria-valuenow', Math.round(v * 100)); paint(); };
$('#compare').onclick = () => { if (split === null) { if (tab === 'crop') { tab = homeTab(); view.fit = true; } if (calm.matches) setSplit(.5); else { const t0 = performance.now(), go = () => { const t = Math.min(1, (performance.now() - t0) / 600); if (split === null) return; setSplit(.98 - .48 * (1 - (1 - t) ** 4)); if (t < 1) requestAnimationFrame(go); }; split = .98; go(); } } else split = null; refresh(); };
$('#split').onpointerdown = ev => { ev.preventDefault(); $('#split').setPointerCapture(ev.pointerId); };
$('#split').onpointermove = ev => { if (ev.buttons) { const r = $('#stage').getBoundingClientRect(); setSplit(M.clamp((ev.clientX - r.left) / r.width, .02, .98)); } };
$('#split').onkeydown = ev => { const d = { ArrowLeft: -.02, ArrowRight: .02 }[ev.key]; if (d) { ev.preventDefault(); ev.stopPropagation(); setSplit(M.clamp(split + d, .02, .98)); } };
$('#zoom').onclick = () => toggleZoom();

// ---------- Export ----------
async function save(files) {
  for (const f of files) {
    const a = el('a', { href: URL.createObjectURL(f), download: f.name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000); await new Promise(r => setTimeout(r, 300));
  }
}
const GOALS = { // nom, forme de l'icône, réglages
  share: ['Envoyer', [30, 20], { type: 'jpg', quality: 88, size: 2560 }], post: ['Post Instagram', [21, 26], { type: 'jpg', quality: 92, size: 1350, frame: .8 }], story: ['Story, TikTok', [16, 28], { type: 'jpg', quality: 92, size: 1920, frame: .5625 }],
  light: ['Alléger', [22, 15], { type: 'jpg', quality: 88, size: 2560, maxMb: .5 }], big: ['Agrandir ×2', [34, 24], { type: 'jpg', quality: 95, up: 2 }],
  web: ['Site web', [32, 20], { type: 'webp', quality: 80, size: 1920 }], project: ['Projet à reprendre', [30, 22], { type: 'virage' }], print: ['Imprimer', [28, 20], { type: 'jpg', quality: 98 }], max: ['Qualité maximale', [30, 22], { type: 'tif' }],
};
const PLAIN = { type: 'jpg', quality: 92, size: 0, up: 0, frame: 0, margin: 0, color: '#ffffff', maxMb: 0 };
const dlg = $('#exportDlg'); let opt = { ...PLAIN, goal: 'share', ...GOALS.share[2] }, sendAll = false, moreOpen = false, weigh = 0;
const bytes = n => (n >= 1e6 ? (n / 1e6).toLocaleString('fr', { maximumFractionDigits: n < 1e7 ? 1 : 0 }) + ' Mo' : Math.max(1, Math.round(n / 1e3)) + ' ko');
function exportPanel() {
  const set = o => { opt = { ...opt, goal: null, ...o }; exportPanel(); }, chip = (t, on, o) => btn(t, () => set(o), { type: 'button', attrs: { 'aria-pressed': on } }), chips = (...k) => el('div', { className: 'chips' }, ...k), T2 = t => el('h2', { textContent: t }), f = FORMATS[opt.type];
  const goals = Object.entries(GOALS).map(([k, [n, [w, h], o]]) => el('button', { type: 'button', onclick: () => set({ ...PLAIN, color: opt.color, goal: k, ...o }), attrs: { 'aria-pressed': opt.goal === k } }, el('i', { className: o.frame ? '' : 'full', attrs: { style: `width:${w}px;height:${h}px` } }), n));
  const text = (label, get, put, hold) => el('label', {}, label, el('input', { type: 'text', inputMode: 'decimal', value: get() || '', placeholder: hold, onchange: ev => put(Math.max(0, parseFloat(ev.target.value.replace(',', '.')) || 0)) }));
  const more = el('details', { open: moreOpen, ontoggle: ev => { moreOpen = ev.target.open; } }, el('summary', { textContent: 'Plus de réglages' }),
    T2('Taille du grand côté'), chips(...[['Origine', 0], ['4096', 4096], ['2048', 2048], ['1080', 1080]].map(([t, v]) => chip(t, !opt.up && opt.size === v, { size: v, up: 0 })), ...[2, 4].map(v => chip('Agrandir ×' + v, opt.up === v, { up: v, size: 0 }))), text('Autre taille (px)', () => opt.size, v => set({ size: Math.min(30000, Math.round(v)), up: 0 }), 'Origine'),
    T2('Fond autour, sans couper la photo'), chips(...[['Aucun', 0], ['1:1', 1], ['4:5', .8], ['9:16', .5625], ['16:9', 16 / 9]].map(([t, v]) => chip(t, opt.frame === v, { frame: v }))),
    slider('', { def: ['Marge (%)', 0, 25, 1, 0], get: () => opt.margin * 100, set: v => { opt.margin = v / 100; opt.goal = null; }, done: exportPanel, redraw: preview }),
    chips(...[['Blanc', '#ffffff'], ['Noir', '#000000'], ['Gris', '#808080']].map(([t, v]) => chip(t, opt.color === v, { color: v })), el('input', { type: 'color', value: opt.color, title: 'Autre couleur', oninput: ev => { opt.color = ev.target.value; preview(); }, onchange: exportPanel, attrs: { 'aria-label': 'Autre couleur de fond' } })),
    ...(f.lossy ? [T2('Poids maximum'), chips(...[['Aucun', 0], ['200 ko', .2], ['500 ko', .5], ['1 Mo', 1], ['2 Mo', 2]].map(([t, v]) => chip(t, opt.maxMb === v, { maxMb: v }))), text('Autre poids (Mo)', () => opt.maxMb, v => set({ maxMb: v }), 'Aucun')] : []));
  const y = $('#outOpts').scrollTop;
  $('#outOpts').replaceChildren(el('h2', { id: 'exportTitle', textContent: "C'est pour quoi ?" }), el('div', { className: 'goals' }, ...goals),
    ...(visible().length > 1 ? [T2('Photos'), chips(...[['Celle-ci', false], [least ? `Les ${visible().length} affichées` : `Les ${photos.length} ouvertes`, true]].map(([t, v]) => btn(t, () => { sendAll = v; exportPanel(); }, { type: 'button', attrs: { 'aria-pressed': sendAll === v } })))] : []),
    T2('Format'), chips(...Object.entries(FORMATS).map(([k, q]) => chip(q.name, opt.type === k, { type: k }))), el('p', { textContent: f.about }),
    ...(f.lossy ? [slider('', { def: ['Qualité', 1, 100, 1, 92], get: () => opt.quality, set: v => { opt.quality = v; opt.goal = null; }, done: exportPanel, redraw: preview })] : []), ...(opt.type === 'virage' ? [] : [more]), el('p', { textContent: opt.type === 'virage' ? "Ce fichier contient la photo d'origine, avec sa date et sa position GPS si elle en a." : "La date, l'appareil et la position GPS ne sont pas recopiés dans l'export." }));
  $('#outOpts').scrollTop = y; ready = null; if (dlg.dataset.state === 'done') exportState('choose'); $('#outGo').textContent = sendAll && visible().length > 1 ? `Exporter les ${visible().length} photos` : `Exporter en ${f.name}`;
  preview();
}
// Aperçu fidèle : même mise en page que le fichier. Le poids vient d'un vrai encodage d'un morceau du centre, à la bonne échelle.
function preview() {
  if (ready) { ready = null; exportState('choose'); return exportPanel(); } // un réglage a changé après l'export
  const [w, h] = M.cropSize(cur.e.crop, ...engine.size), A = layout(w, h, opt), k = Math.min(1, 640 / Math.max(A.TW, A.TH)), c = $('#outView'), x = c.getContext('2d'), img = pic(probe(cur.e, 640));
  c.width = Math.max(1, Math.round(A.TW * k)); c.height = Math.max(1, Math.round(A.TH * k)); x.fillStyle = opt.color; if (A.TW !== A.W || A.TH !== A.H) x.fillRect(0, 0, c.width, c.height); x.drawImage(img, A.x * k, A.y * k, A.W * k, A.H * k); L.stamp(x, cur.e, engine.size, A.W * k, A.H * k, A.x * k, A.y * k);
  const say = t => $('#outInfo').replaceChildren(el('b', { textContent: t }), `${A.TW} × ${A.TH} px`), id = ++weigh, px = A.TW * A.TH;
  if (opt.type === 'virage') return say('Environ ' + bytes(cur.file.size));
  if (opt.type === 'tif' || opt.type === 'bmp') return say(bytes(px * (opt.type === 'tif' ? 6 : 3)));
  say('…');
  setTimeout(async () => {
    if (id !== weigh || !dlg.open || busy) return;
    const q = Math.min(1, 700 / Math.max(A.W, A.H)), r = cur.e.crop, part = { ...cur, e: { ...cur.e, crop: { ...r, w: r.w * q, h: r.h * q } } };
    try { const b = await renderFile(engine, part, { ...PLAIN, type: opt.type, quality: opt.quality, size: Math.round(Math.max(A.W, A.H) * q) }), n = b.size / q ** 2; if (id === weigh) say(opt.maxMb && n > opt.maxMb * 1e6 ? `${bytes(opt.maxMb * 1e6)} maximum` : `Environ ${bytes(n)}`); } catch { if (id === weigh) say('Poids inconnu'); }
  }, 250);
}
let stopExport = false, ready = null; // ready : fichiers prêts, en attente d'un choix
const go = $('#outGo'), quit = $('#outQuit');
function exportState(state) { // choose, work, done
  dlg.dataset.state = state; go.disabled = state === 'work'; quit.textContent = state === 'done' ? 'Fermer' : 'Annuler'; go.style.setProperty('--done', 0);
  $('#outShare').hidden = !(state === 'done' && navigator.canShare?.({ files: ready }));
}
$('#export').onclick = () => { if (!cur || busy) return; ready = null; if (visible().length < 2) sendAll = false; dlg.showModal(); exportState('choose'); exportPanel(); };
quit.onclick = () => { if (busy) { stopExport = true; quit.textContent = 'Arrêt…'; } else dlg.close(); };
dlg.oncancel = ev => { if (busy) { ev.preventDefault(); stopExport = true; } };
dlg.onclick = ev => { if (ev.target === dlg && !busy) dlg.close(); };
dlg.onclose = () => { ready = null; paint(); };
$('#outShare').onclick = async () => { // un appui tout frais : exigé par les téléphones pour ouvrir le partage
  try { await navigator.share({ files: ready }); toast('Partagé.'); } catch (err) { if (err.name !== 'AbortError') { console.warn(err); toast('Le partage a été refusé par cet appareil. Utilise « Enregistrer ».'); } }
};
go.onclick = async () => {
  if (ready) { await save(ready); toast(ready?.length > 1 ? `${ready.length} photos enregistrées.` : 'Photo enregistrée dans tes téléchargements.'); return; }
  const list = sendAll && visible().length ? visible() : [cur], done = [], errors = []; let stopped = false;
  busy = true; stopExport = false; loadId++; exportState('work');
  try {
    for (const [i, p] of list.entries()) {
      const tick = f => { if (stopExport) { stopped = true; throw new Error('arrêt'); } const all = (i + f) / list.length; go.style.setProperty('--done', all); go.textContent = list.length > 1 ? `Photo ${i + 1} sur ${list.length}` : `${Math.round(all * 100)} %`; };
      try { tick(0); if (list.length > 1 && opt.type !== 'virage') await loadInEngine(p); await washColors(p.e); done.push(await renderFile(engine, p, opt, tick)); } catch (err) { if (stopped) break; console.warn(err); errors.push(err.message); }
    }
    if (list.length > 1) await loadInEngine(cur);
  } catch (err) { errors.push(err.message); }
  busy = false; paint();
  if (errors.length) toast(`${errors.length > 1 ? errors.length + ' photos en échec. ' : ''}${errors[0]}`);
  if (stopped || !done.length) { exportState('choose'); return exportPanel(); }
  ready = done; exportState('done'); go.replaceChildren(icon('check'), 'Enregistrer');
  $('#outInfo').replaceChildren(el('b', { textContent: done.length > 1 ? `${done.length} photos prêtes` : 'Photo prête' }), bytes(done.reduce((n, f) => n + f.size, 0)));
};

// ---------- Commandes générales ----------
for (const d of document.querySelectorAll('.light')) d.onclick = ev => { if (ev.target === d) d.close(); };
const pickFiles = () => $('#file').click();
$('#open').onclick = $('#open2').onclick = pickFiles;
$('#file').onchange = ev => { const f = [...ev.target.files]; ev.target.value = ''; const kind = awaiting; awaiting = null; addFiles(f).then(() => { if (kind && visible().length > 1) montage(kind); }); };
$('#undo').onclick = () => travel('undo', 'redo');
$('#redo').onclick = () => travel('redo', 'undo');
const setBefore = v => { if (cur && before !== v) { before = v; $('#before').setAttribute('aria-pressed', v); paint(); } };
$('#before').onpointerdown = ev => { ev.target.setPointerCapture(ev.pointerId); setBefore(true); };
$('#before').onpointerup = $('#before').onpointercancel = () => setBefore(false);
$('#before').oncontextmenu = ev => ev.preventDefault();
$('#before').onkeydown = ev => { if (ev.key === ' ' || ev.key === 'Enter') setBefore(true); };
$('#before').onkeyup = $('#before').onblur = () => setBefore(false);
// ---------- Thème : automatique (celui de l'appareil), clair, sombre ----------
const MODES = { auto: 'Thème automatique, celui de ton appareil', light: 'Thème clair', dark: 'Thème sombre' }, root = document.documentElement, sunny = matchMedia('(prefers-color-scheme: light)');
function setMode(m) {
  root.dataset.mode = m; root.dataset.theme = m === 'auto' ? (sunny.matches ? 'light' : 'dark') : m;
  $('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--panel'); $('#theme').title = MODES[m]; $('#theme').setAttribute('aria-label', MODES[m] + '. Changer de thème');
}
setMode(root.dataset.mode); sunny.onchange = () => setMode(root.dataset.mode);
$('#theme').onclick = () => {
  const m = { auto: 'light', light: 'dark', dark: 'auto' }[root.dataset.mode], b = $('#theme').getBoundingClientRect(); store.set('theme', m); toast(MODES[m] + '.');
  root.style.setProperty('--tx', b.x + b.width / 2 + 'px'); root.style.setProperty('--ty', b.y + b.height / 2 + 'px');
  if (document.startViewTransition && !calm.matches) document.startViewTransition(() => setMode(m)); else setMode(m);
};
const setHelp = on => { document.body.classList.toggle('helping', on); store.set('help', on); };
document.body.classList.toggle('helping', store.get('help', true));
const helping = () => document.body.classList.contains('helping');
const PREFS = ['presets', 'ui', 'theme', 'help', 'keys'];
async function savePrefs() { save([new File([await P.packPrefs(Object.fromEntries(PREFS.map(k => [k, store.get(k, null)])))], 'mes-reglages.virage', { type: 'application/x-virage' })]); }
async function usePrefs(q) { // ajoute les styles reçus sans écraser les tiens
  const mine = store.get('presets', {}); let n = 0;
  for (const [name, raw] of Object.entries(q.presets ?? {}).slice(0, 500)) { const e = T.cleanLook(raw, LOOKS), lut = P.cleanLut(raw?.lut), label = name.slice(0, 60); if (lut) e.lut = lut; if (!Object.keys(e).length || Object.hasOwn(mine, label)) continue; mine[label] = e; n++; }
  store.set('presets', mine); if (q.keys && typeof q.keys === 'object') { const ok = {}; for (const u in UIS) ok[u] = Object.fromEntries(Object.entries(q.keys[u] ?? {}).filter(([a, k]) => Object.hasOwn(ACTIONS, a) && typeof k === 'string' && k.length === 1)); store.set('keys', ok); }
  if (['auto', 'light', 'dark'].includes(q.theme)) { store.set('theme', q.theme); setMode(q.theme); } if (typeof q.help === 'boolean') setHelp(q.help); if (Object.hasOwn(UIS, q.ui ?? '')) { ui = q.ui; store.set('ui', ui); }
  buildTabs(); if (engine) await loadLuts(); refresh(); toast(`Réglages de l'app repris${n ? `, ${n} style${n > 1 ? 's' : ''} ajouté${n > 1 ? 's' : ''}` : ''}.`);
}
function setUi(k) { ui = k; store.set('ui', k); view.fit = true; buildTabs(); refresh(); prefsPanel(); }
function prefsPanel() {
  const pick = (t, on, f) => btn(t, f, { type: 'button', attrs: { 'aria-pressed': on } });
  $('#prefsBody').replaceChildren(el('div', { className: 'goals uis' }, ...Object.entries(UIS).map(([k, u]) => el('button', { type: 'button', onclick: () => setUi(k), attrs: { 'aria-pressed': ui === k } }, el('i', { className: 'ui ' + k }, el('b'), el('b'), el('b')), u.name, el('small', { textContent: u.about })))),
    el('p', { textContent: 'Mêmes outils partout. Seuls le rangement, les noms et les raccourcis changent.' }),
    el('h2', { textContent: 'Thème' }), el('div', { className: 'chips' }, ...[['auto', 'Automatique'], ['light', 'Clair'], ['dark', 'Sombre']].map(([m, t]) => pick(t, root.dataset.mode === m, () => { store.set('theme', m); setMode(m); prefsPanel(); }))),
    el('h2', { textContent: 'Explications sous chaque réglage' }), el('div', { className: 'chips' }, pick('Affichées, je découvre', helping(), () => { setHelp(true); prefsPanel(); }), pick('Masquées, je connais', !helping(), () => { setHelp(false); prefsPanel(); })),
    el('h2', { textContent: 'Tes réglages d\'autres applis' }), el('p', { textContent: 'Lightroom et Camera Raw : .xmp, .lrtemplate. Photoshop : courbes .acv. Toutes les applis qui exportent un filtre : .cube (Capture One, DaVinci, Premiere…). Ils arrivent dans tes styles.' }), row(btn('Importer', () => $('#lookFile').click(), { type: 'button' }), btn('Raccourcis clavier', () => { learning = null; showKeys(); }, { type: 'button' })),
    el('h2', { textContent: 'Changer d\'appareil' }), el('p', { textContent: 'Pas de compte : un fichier contient tes styles, tes raccourcis et ton interface. Ouvre-le sur l\'autre appareil. Pour une photo en cours, exporte-la en « Projet Virage ».' }), row(btn('Enregistrer mes réglages', savePrefs, { type: 'button' }), btn('Les reprendre', () => { $('#prefsDlg').close(); pickFiles(); }, { type: 'button' })),
    ...(photos.length ? [el('h2', { textContent: 'Photos ouvertes' }), el('p', { textContent: 'Elles sont gardées sur cet appareil et reviennent quand tu rouvres Virage. Fermer efface la copie, pas tes réglages.' }), row(btn('Fermer celle-ci', () => { $('#prefsDlg').close(); closePhoto(cur); }, { type: 'button' }), btn(`Fermer les ${photos.length}`, async () => { $('#prefsDlg').close(); for (const p of [...photos].reverse()) if (p !== cur) await closePhoto(p); closePhoto(cur); }, { type: 'button', hidden: photos.length < 2 }))] : []),
    el('p', { className: 'links' }, ...[['aide.html', 'Aide'], ['confidentialite.html', 'Vie privée'], ['mentions.html', 'Mentions et licences']].map(([href, t]) => el('a', { href, target: '_blank', textContent: t }))));
}
$('#prefs').onclick = () => { prefsPanel(); $('#prefsDlg').showModal(); };
const sizeBy = k => () => { if (tab !== 'brush') return; brush.size = M.clamp(Math.round(brush.size * k), 6, 300); refresh(); };
const paintWith = (shape, erase) => () => { goTab('brush'); Object.assign(brush, { shape, erase, mode: brush.mode === 'heal' ? 'adjust' : brush.mode }); refresh(); };
const ACTIONS = { // nom : [description, geste]
  before: ["Maintenir pour voir l'original", () => setBefore(true)], compare: ['Comparer avant et après', () => $('#compare').click()], zoom: ['Ajuster ou 100 %', () => toggleZoom()], clip: ['Zones bouchées et brûlées', () => $('#clip').click()],
  help: ['Explications des réglages', () => { setHelp(!helping()); toast(helping() ? 'Explications affichées sous chaque réglage.' : 'Explications masquées. Elles restent visibles en survolant un nom.'); }],
  all: ['Réglages', () => goTab('all')], crop: ['Recadrer', () => goTab('crop')], layers: ['Déplacer un calque', () => goTab('layers')], brush: ['Pinceau', paintWith('brush', false)], heal: ['Effacer un objet', () => { goTab('brush'); brush.mode = 'heal'; refresh(); }], erase: ['Gomme', paintWith('brush', true)], line: ['Dégradé', paintWith('line', false)],
  text: ['Ajouter un texte', () => { goTab('layers'); addText(); }], ink: ['Prendre une couleur dans la photo', () => { goTab('brush'); brush.mode = 'color'; picking = 'ink'; refresh(); }], mono: ['Noir et blanc', mono], smaller: ['Pinceau plus petit', sizeBy(1 / 1.2)], bigger: ['Pinceau plus gros', sizeBy(1.2)],
};
// Raccourcis de l'interface choisie, avec les changements de l'utilisateur : { geste: touche }.
const keysNow = () => { const mine = store.get('keys', {})[ui] ?? {}, out = Object.fromEntries(Object.entries(UIS[ui].keys).filter(([, a]) => !Object.hasOwn(mine, a))); for (const [a, k] of Object.entries(mine)) if (ACTIONS[a] && k) out[k] = a; return out; };
let learning = null; // geste dont on attend la nouvelle touche
function showKeys() {
  const now = Object.fromEntries(Object.entries(keysNow()).map(([k, a]) => [a, k])), mine = Object.keys(store.get('keys', {})[ui] ?? {}).length;
  const list = [ ui === 'lr' ? ['0 à 5', 'Noter la photo'] : [`1 à ${UIS[ui].tabs.length}`, "Changer d'onglet"], ['← →', 'Photo précédente ou suivante'], ['Maj + glisser', 'Réglage dix fois plus précis'], ['Double-clic', 'Remettre un réglage à zéro'], ['Suppr', "Retirer l'ajout choisi"], ['Ctrl + Z / Maj + Z', 'Annuler, rétablir'], ['Ctrl + O / E', 'Ouvrir, exporter']];
  $('#keysDlg dl').replaceChildren(...Object.entries(ACTIONS).filter(([a]) => a !== 'all' || ui === 'lr').flatMap(([a, [t]]) => [el('dt', {}, btn(learning === a ? 'Appuie…' : now[a]?.toUpperCase() ?? '+', () => { learning = a; showKeys(); }, { type: 'button', title: 'Changer cette touche', attrs: { 'aria-label': `${t} : ${now[a] ?? 'aucune touche'}. Changer`, 'aria-pressed': learning === a } })), el('dd', { textContent: t })]), ...list.flatMap(([k, t]) => [el('dt', { textContent: k }), el('dd', { textContent: t })]));
  $('#keysReset').hidden = !mine; $('#prefsDlg').close(); if (!$('#keysDlg').open) $('#keysDlg').showModal(); if (learning) $('#keysDlg dt [aria-pressed=true]').focus();
}
$('#keys').onclick = () => { learning = null; showKeys(); }; $('#keysReset').onclick = () => { store.set('keys', { ...store.get('keys', {}), [ui]: {} }); showKeys(); };
$('#keysDlg').addEventListener('keydown', ev => {
  if (!learning || ev.key.length !== 1 || ev.ctrlKey && !ev.getModifierState('AltGraph') || /[\d ?]/.test(ev.key)) { if (ev.key === 'Escape' && learning) { ev.preventDefault(); learning = null; showKeys(); } return; }
  ev.preventDefault(); const k = ev.key.toLowerCase(), all = store.get('keys', {}), taken = keysNow()[k], mine = { ...all[ui], [learning]: k }; if (taken && taken !== learning) mine[taken] = ''; store.set('keys', { ...all, [ui]: mine }); learning = null; showKeys();
}); $('#close').onclick = () => cur && closePhoto(cur); $('#new').onclick = $('#new2').onclick = openNew;
wide.onchange = () => { buildTabs(); refresh(); };
$('#reset').onclick = () => resetKeys([...Object.keys(DEF), 'curve', 'crop', 'strokes', 'zones', 'layers', 'heals', 'spread', 'lut'], 'Tout est remis à zéro. « Annuler » pour revenir.');
$('#clip').onclick = () => { clip = !clip; $('#clip').setAttribute('aria-pressed', clip); paint(); };
addEventListener('dragover', ev => { ev.preventDefault(); document.body.classList.add('over'); });
addEventListener('dragleave', ev => { if (!ev.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', ev => { ev.preventDefault(); document.body.classList.remove('over'); addFiles([...ev.dataTransfer.files]); });
addEventListener('keydown', ev => {
  if (document.querySelector('dialog[open]') || busy || ev.target.matches?.('textarea, select, input:not([type=range])')) return;
  // AltGr (pour [ ] \\ sur un clavier français) se présente comme Ctrl + Alt. Les chiffres se lisent à leur place, Maj ou pas.
  const gr = ev.getModifierState('AltGraph'), k = ev.key.toLowerCase(), mod = (ev.ctrlKey || ev.metaKey) && !gr, digit = +ev.code.match(/^Digit([1-9])$/)?.[1], action = ACTIONS[keysNow()[k]];
  if (mod && k === 'o') pickFiles();
  else if (!cur) return;
  else if (mod && (k === 'y' || (k === 'z' && ev.shiftKey))) travel('redo', 'undo');
  else if (mod && k === 'z') travel('undo', 'redo');
  else if (mod && k === 'e') $('#export').click();
  else if (mod || (ev.altKey && !gr)) return;
  else if (tab === 'layers' && cur.e.layers[sel] && ev.target.type !== 'range' && /^(delete|backspace|arrow)/.test(k)) {
    if (k[0] !== 'a') dropLayer(); else { const l = cur.e.layers[sel], [ow, oh] = frame(), d = (ev.shiftKey ? 10 : 1) / view.z * dpr(); if (k === 'arrowleft' || k === 'arrowright') l.x += (k === 'arrowleft' ? -d : d) / ow; else l.y += (k === 'arrowup' ? -d : d) / oh; commit(); paint(); }
  }
  else if (action) { if (!ev.repeat || /er$/.test(keysNow()[k])) action[1](); }
  else if (k === '?') { learning = null; showKeys(); }
  else if (ui === 'lr' && !gr && /^Digit[0-5]$/.test(ev.code)) rate(+ev.code[5]);
  else if (digit && !gr) $('#tabs').querySelectorAll('button')[digit - 1]?.click();
  else if ((k === 'arrowleft' || k === 'arrowright') && ev.target.type !== 'range') { const d = k === 'arrowleft' ? -1 : 1; let i = photos.indexOf(cur) + d; while (photos[i] && starsOf(photos[i]) < least) i += d; if (photos[i]) show(photos[i]); }
  else return;
  ev.preventDefault();
});
addEventListener('keyup', ev => { if (keysNow()[ev.key.toLowerCase()] === 'before') setBefore(false); });

// Sur mobile le système peut reprendre le GPU à tout moment : on repart de la photo d'origine.
canvas.addEventListener('webglcontextlost', ev => ev.preventDefault());
canvas.addEventListener('webglcontextrestored', async () => { engine = createEngine(canvas); if (cur && !busy) { try { await loadInEngine(cur); paint(); } catch (err) { toast(err.message); } } });

// ---------- Accueil : une bande d'essai dessinée ici, qui sert aussi de photo de démonstration ----------
function dunes(w, h, bands) {
  const c = el('canvas', { width: w, height: h }), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, h * .75);
  g.addColorStop(0, '#6d86a8'); g.addColorStop(.55, '#d9c3ae'); g.addColorStop(1, '#f6e3c4'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  const sun = x.createRadialGradient(w * .68, h * .4, 0, w * .68, h * .4, h * .5); sun.addColorStop(0, '#fffdf4'); sun.addColorStop(.09, '#fff6dc'); sun.addColorStop(.12, '#ffe9b855'); sun.addColorStop(1, '#ffe9b800'); x.fillStyle = sun; x.fillRect(0, 0, w, h);
  const wave = (t, s) => Math.sin(t * 2.1 + s) * .5 + Math.sin(t * 4.7 + s * 2.3) * .22 + Math.sin(t * 11 + s * 5) * .07;
  for (let i = 0; i < 7; i++) {
    const k = i / 6, ridge = u => h * (.46 + k * .43) - wave(u * (2.6 - k), i * 9.1 + 2) * h * (.13 - k * .035), mix = (a, b) => Math.round(a + (b - a) * k ** .8);
    const f = x.createLinearGradient(0, h * (.36 + k * .4), 0, h * (.75 + k * .4)); f.addColorStop(0, `rgb(${mix(196, 78)},${mix(168, 44)},${mix(158, 34)})`); f.addColorStop(1, `rgb(${mix(232, 24)},${mix(204, 15)},${mix(182, 15)})`);
    x.beginPath(); x.moveTo(0, h); for (let u = 0; u <= w; u += 2) x.lineTo(u, ridge(u / w)); x.lineTo(w, h); x.fillStyle = f; x.fill();
  }
  if (bands) { // argent, sépia, sélénium, vert vanadium, cyanotype : teinte du bain, exposition croissante
    const src = x.getImageData(0, 0, w, h), d = src.data, bath = [[1, 1, 1], [1.16, .97, .74], [1.16, .87, .98], [.74, 1.03, .88], [.5, .9, 1.24]];
    for (let i = 0; i < d.length; i += 4) {
      const px = i / 4 % w, b = Math.min(4, Math.floor(px / w * 5)), v = (.2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]) / 255, t = Math.min(1, v ** 1.35 * (.62 + b * .1)) + (Math.random() - .5) * .035, edge = px % Math.ceil(w / 5) < 3 ? .72 : 1;
      for (let q = 0; q < 3; q++) d[i + q] = 255 * edge * (t + (Math.min(1, t * bath[b][q]) - t) * (1 - t * .55));
    }
    x.putImageData(src, 0, 0);
  }
  return c;
}
{ const p = dunes(1600, 1000, true), c = $('#proof'); c.width = 1600; c.height = 1000; c.getContext('2d').drawImage(p, 0, 0); }
$('#demo').onclick = () => dunes(2400, 1600).toBlob(b => addFiles([new File([b], 'dunes.png', { type: 'image/png' })]), 'image/png');

buildTabs(); refresh(); if (store.get('open', []).length) document.body.classList.add('back');
receiveLook(); addEventListener('hashchange', receiveLook);
try { engine = createEngine(canvas); } catch (err) { $('#drop').replaceChildren(el('p', { textContent: err.message })); }
const resumed = engine ? resume().catch(err => { console.warn(err); document.body.classList.remove('back'); }) : Promise.resolve();
resumed.then(() => { if (location.hash === '#creer') { history.replaceState(null, '', location.pathname); openNew(); } });
if (engine) window.launchQueue?.setConsumer(async q => { await resumed; if (q.files?.length) addFiles(await Promise.all(q.files.map(h => h.getFile()))); }); // double-clic sur un fichier, app installée
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js');
