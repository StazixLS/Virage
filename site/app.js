import { createEngine } from './engine.js';
import * as M from './math.js';
import { openPhoto, thumb, isRaw, remote } from './formats.js';
import { readExif, facts } from './exif.js';
import { inspect } from './check.js';
import * as T from './tools.js';
import { FORMATS, layout, renderFile, sheet, pdf } from './export.js';
import { zip } from './zip.js';
import { makeLink, dropLink } from './envoi.js';
import * as D from './defi.js';
import { angleOf, card, styledQr, wifiText, QRS, DOTS, EYES, FRAMES, SHAPES as QRBACKS, ground, readable, pale } from './carte.js';
import * as Scan from './scan.js';
import { isPreset, readPreset } from './presets.js';
import * as L from './layers.js';
import * as H from './heal.js';
import * as disk from './disk.js';
import * as P from './project.js';
import * as K from './masks.js';
import * as R from './recolor.js';
import * as A from './ai.js';
import { LOOKS as MOODS, PRESETS } from './looks.js';
import * as C from './wheel.js';
import * as I from './i18n.js';
import { seal, unseal } from './vbug.js';
import { paintPage, shaker } from './shot.js';
import { NIBS, sample } from './nibs.js';
import * as V from './film.js';
import { ARTS, AIRS, LIGHT, air, sticker } from './arts.js';
import { tr } from './i18n.js';

// Au-delà de 2 pixels par point, l'œil ne voit plus rien et le GPU travaille pour rien.
const dpr = () => Math.min(2, devicePixelRatio);
const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const { data, attrs, ...rest } = props, was = rest.textContent; for (const k of ['textContent', 'title', 'placeholder', 'alt']) if (k in rest) rest[k] = I.t(rest[k]);
  const n = Object.assign(document.createElement(tag), tag === 'button' ? { type: 'button' } : {}, rest);
  if (rest.textContent !== was) n.dataset.fr = was; Object.assign(n.dataset, data); // fr : le nom d'origine, qui sert de repère au rangement
  for (const k in attrs) n.setAttribute(k, k === 'aria-label' ? I.t(attrs[k]) : attrs[k]);
  n.append(...kids.map(I.t)); return n;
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
  persV: ['Verticale'], persH: ['Horizontale'], dist: ['Distorsion'], caR: ['Franges rouges / cyan'], caB: ['Franges bleues / jaunes'], lutAmt: ['Force du filtre', 0, 100, 1, 100], artAmt: ['Force de l\'effet', 0, 100, 1, 100], artSize: ['Taille de l\'effet', 0, 100, 1, 35],
  mix: ['Fondu entre les tons', 0, 100, 1, 50],
  bInt: ['Intensité de la couleur', 0, 100, 1, 80], bCov: ['Recouvrir la photo', 0, 100, 1, 0],
};
// Réglages d'une zone peinte. Chaque photo peut avoir jusqu'à 6 zones.
const ZONE = { exp: ['Exposition', -3, 3, .05, 0], con: ['Contraste', -100, 100, 1, 0], hi: ['Hautes lumières', -100, 100, 1, 0], sh: ['Ombres', -100, 100, 1, 0], temp: ['Température', -100, 100, 1, 0], sat: ['Saturation', -100, 100, 1, 0], cla: ['Clarté', -100, 100, 1, 0], dark: ['Écarter les parties sombres', 0, 100, 1, 0], pale: ['Écarter les parties claires', 0, 100, 1, 0], flo: ['Flou', 0, 100, 1, 0], fad: ['Transparence', 0, 100, 1, 0] };
const newZone = () => ({ ...Object.fromEntries(Object.keys(ZONE).map(k => [k, 0])), inv: 0, col: 0 }); // inv : zone inversée, col : limitée à cette couleur
const BANDS = ['Rouge', 'Orange', 'Jaune', 'Vert', 'Turquoise', 'Bleu', 'Violet', 'Magenta'];
const SWATCH = ['#e5484d', '#f08a3c', '#e6cf3f', '#4fae54', '#3bb8b3', '#3f7be0', '#8a5be0', '#d64fb0'];
BANDS.forEach((b, i) => { DEF['h' + i] = ['Teinte']; DEF['s' + i] = ['Saturation']; DEF['l' + i] = ['Luminance']; });
for (const z of ['gs', 'gm', 'gh', 'ga']) { DEF[z + 'H'] = ['Teinte', 0, 360]; DEF[z + 'S'] = ['Intensité', 0, 100]; DEF[z + 'L'] = ['Luminosité']; }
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
  L: 'Éclaircit ou assombrit seulement ces tons.', mix: 'Bas : chaque teinte reste dans ses tons. Haut : elles se mélangent.',
  bInt: 'Dose toutes les couleurs peintes. À 0 elles disparaissent.', bCov: "À 0, la couleur teinte la photo et garde ses reliefs. À 100, elle recouvre comme de la peinture.",
};
const ZHELP = { exp: 'Éclaircit ou assombrit seulement cette zone.', con: 'Durcit ou adoucit la zone.', hi: 'Rattrape les clairs de la zone.', sh: 'Débouche les ombres de la zone.', temp: 'Réchauffe ou refroidit la zone.', sat: 'Ravive ou éteint les couleurs de la zone.', cla: 'Donne du relief à la zone.', dark: 'La zone ne touche plus les tons sombres. Idéal pour un ciel derrière des arbres.', pale: 'La zone ne touche plus les tons clairs.', flo: 'Floute la zone, comme un objectif lumineux.', fad: 'Rend la zone transparente. Exporte en PNG ou WebP pour la garder vide.' };
const helpFor = k => HELP[k] ?? (/^[hsl]\d$/.test(k) ? HELP[k[0]] : /^g[smha][HSL]$/.test(k) ? HELP[k[2]] : null);
const hint = (t, cls = 'help') => el('p', { className: 'hint ' + cls, textContent: t });

const line = () => [[0, 0], [1, 1]];
const defaults = () => ({ ...Object.fromEntries(Object.entries(DEF).map(([k, d]) => [k, d[4]])),
  curve: { rgb: line(), r: line(), g: line(), b: line() }, crop: M.newCrop(), strokes: [], zones: [newZone()], layers: [], heals: [], points: [], spread: false, lut: '', art: '', artOn: '', sel: '' });
const complete = e => { const c = { ...defaults(), ...structuredClone(e) }; c.zones = c.zones.map(z => ({ ...newZone(), ...z })); return c; };
// Propre à chaque photo, donc jamais copié avec un style.
const PAINT = ['bInt', 'bCov'], GEO = ['persV', 'persH', 'dist', 'caR', 'caB'], LOCAL = ['crop', ...GEO, 'strokes', 'zones', 'layers', 'heals', 'spread', 'sel', ...PAINT];
const look = e => structuredClone(Object.fromEntries(Object.entries(e).filter(([k]) => !LOCAL.includes(k))));
const changed = (keys, e = cur.e) => keys.some(k => (k === 'crop' ? Object.entries(M.newCrop()).some(([q, v]) => q !== 'auto' && Math.abs(e.crop[q] - v) > 1e-6)
  : k in DEF ? e[k] !== DEF[k][4] : ['strokes', 'layers', 'heals', 'points'].includes(k) ? e[k].length : k === 'zones' ? e.zones.length > 1 || Object.values(e.zones[0]).some(Boolean) : k === 'spread' ? false : ['lut', 'sel', 'art', 'artOn'].includes(k) ? !!e[k] : k === 'zone' ? Object.entries(zone()).some(([q, v]) => v && q !== 'n') : Object.values(e.curve).some(c => '' + c !== '0,0,1,1')));
function resetKeys(keys, msg) { const d = defaults(); morphFrom(cur.e); for (const k of keys) if (k === 'zone') cur.e.zones[brush.zone] = { ...newZone(), ...(zone().n ? { n: zone().n } : {}) }; else cur.e[k] = d[k]; commit(); refresh(); if (msg) toast(msg); }

// ---------- Stockage ----------
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast("Stockage du navigateur indisponible ou plein : les réglages ne seront pas gardés après fermeture."); return false; } },
};
const EVERY = () => [...Object.keys(DEF), 'curve', 'points', 'crop', 'strokes', 'zones', 'layers', 'heals', 'spread', 'sel', 'lut', 'art', 'artOn'];
let toastTimer;
// act : [texte du bouton, geste]
function toast(msg, act) { const t = $('#toast'); try { t.hidePopover?.(); t.showPopover?.(); } catch { /* vieux navigateur */ } t.textContent = I.t(msg); if (act) t.append(el('button', { textContent: act[0], onclick: () => { t.classList.remove('on'); act[1](); } })); void t.offsetWidth; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), act ? 9000 : 5000); } // popover : visible aussi par-dessus une fenêtre ouverte
// Question courte avec deux boutons. Renvoie vrai si on accepte.
async function askText(title, value, yes, note = '', maxLength = 60) { // comme ask, avec une ligne à remplir ; rend le texte, ou rien
  const n = el('input', { type: 'text', value, maxLength, attrs: { 'aria-label': title } }), done = ask(title, note, yes, false, n); n.select(); return (await done) ? n.value.trim() : '';
}
function ask(title, text, yes, danger, field) {
  return new Promise(ok => { const d = el('dialog', { className: 'light ask', onclose: () => { d.remove(); ok(d.returnValue === 'oui'); }, onclick: ev => { if (ev.target === d) d.close(); } }, el('h2', { textContent: title }), text ? el('p', { textContent: text }) : '', field ?? '', el('menu', {}, el('button', { textContent: 'Annuler', onclick: () => d.close() }), el('button', { className: danger ? 'danger' : 'primary', textContent: yes, onclick: () => d.close('oui') }))); if (field) field.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); d.close('oui'); } }; document.body.append(d); d.showModal(); field?.focus(); });
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- État ----------
const canvas = $('#view');
let engine; // créé en bas de fichier, une fois les écouteurs posés
let dose = null, split = null, ideas = null, seenPen = false; // dosage du style, comparaison, cadrages proposés, stylet déjà utilisé
let photos = [], cur = null, tab = 'light', band = 0, channel = 'rgb', clipboard = null;
let before = false, clip = false, picking = false, busy = false, loadId = 0;
const view = { fit: true, z: 1, x: 0, y: 0 }; // z : pixels écran par pixel photo ; x, y : centre dans le repère cadre

// ---------- Photos ----------
const unreadable = f => tr`« ${f.name} » : format non reconnu ou fichier abîmé.`;
async function loadLuts() { // filtres des styles et des photos ouvertes, envoyés une fois au GPU
  for (const id of new Set([...Object.values(store.get('presets', {})), ...photos.map(p => p.e)].map(e => e.lut).filter(Boolean))) if (!engine.luts.has(id)) { const l = await disk.get('l:' + id).catch(() => null); if (l) engine.addLut(id, l); else if (cur?.e.lut === id) toast('Le filtre de cette photo est introuvable sur cet appareil.'); }
}
async function loadInEngine(p, stillWanted = () => true) {
  const max = Math.min(engine.maxTexture, store.get('limit', 1e9)); let photo; // limit : posée si l'appareil a déjà manqué de mémoire
  try { photo = await openPhoto(p.file, max, toast); } catch (err) { console.warn(p.file.name, err); throw new Error(unreadable(p.file)); }
  let bmp = photo.bitmap;
  try {
    const big = bmp && Math.max(bmp.width, bmp.height);
    if (big > max) {
      const [w, h] = [bmp.width, bmp.height].map(v => Math.floor(v * max / big)), full = bmp;
      bmp = photo.bitmap = await createImageBitmap(full, { premultiplyAlpha: 'none', resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); full.close();
      toast(tr`« ${p.file.name} » dépasse la limite de cet appareil : elle est réduite à ${w} × ${h} px, export compris.`);
    }
    if (await L.loadImages(p.e.layers, async f => (await openPhoto(f, max, () => {})).bitmap)) toast('Une image ajoutée à cette photo est introuvable sur cet appareil.');
    if (await H.load(p.e.heals)) toast('Un objet effacé sur cette photo est introuvable sur cet appareil : il réapparaît.');
    if (await K.load(P.masksOf(p.e))) toast('Une sélection de cette photo est introuvable sur cet appareil.');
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
  const keys = store.get('open', []), last = store.get('last', {}), files = [], ai = A.crashed(), heavy = store.get('opening', null); store.set('opening', null); if (!keys.length) return;
  if (heavy) store.set('limit', 4096);
  toast(ai ? "L'appareil a manqué de mémoire pendant une IA. Ta photo est là, et le détourage passe en version légère." : heavy ? "L'appareil a manqué de mémoire en ouvrant la photo : elle est limitée à 4096 px pour rester stable." : "On reprend où tu t'étais arrêté…");
  for (const key of keys) { const f = await disk.get('f:' + key).catch(() => null); if (f) files.push(Object.assign(f, { key })); }
  await addFiles(files, last.key); if (!cur) opening(false);
  if (files.length < keys.length) store.set('open', photos.map(q => q.key));
}
const readInfo = async p => facts(readExif(new Uint8Array(await p.file.slice(0, 4e6).arrayBuffer()))), shotLine = q => [q.speed, q.open, q.iso, q.zoom].filter(Boolean).join(', ');
async function photoInfo(p) {
  const q = await readInfo(p), row = (t, v) => (v ? [el('dt', { textContent: t }), el('dd', {}, I.raw(String(v)))] : []), d = el('dialog', { className: 'light ask', onclose: () => d.remove(), onclick: ev => { if (ev.target === d) d.close(); } }, el('h2', { textContent: 'Infos de la photo' }),
    el('dl', { className: 'infos' }, ...row('Fichier', p.file.name), ...row('Poids', bytes(p.file.size)), ...(p === cur ? row('Taille', `${engine.size[0]} × ${engine.size[1]} px`) : []), ...row('Date', q.date?.toLocaleString(I.lang, { dateStyle: 'long', timeStyle: 'short' })), ...row('Appareil', q.camera), ...row('Objectif', q.lens), ...row('Réglages', shotLine(q)), ...row('Lieu', q.lat !== undefined ? `${q.lat.toFixed(5)}, ${q.lon.toFixed(5)}` : '')),
    ...(q.camera || q.date || shotLine(q) ? [] : [el('p', { textContent: "Ce fichier ne contient pas d'infos de prise de vue. Les réseaux sociaux et les messageries les retirent." })]), el('menu', {}, el('button', { textContent: "Vérifier l'image", onclick: () => { d.close(); checkPhoto(p); } }), el('button', { className: 'primary', textContent: 'Fermer', onclick: () => d.close() }))); document.body.append(d); d.showModal();
}
// Ce que le fichier d'origine dit de lui-même. Pas de pourcentage : une trace est là, ou pas.
const VERDICT = { made: ['Créée par une IA', "Le fichier indique qu'une IA a fabriqué cette image."], edited: ["Retouchée à l'IA", "Le fichier indique qu'une IA a modifié une partie de cette image."], ai: ["Trace d'IA trouvée", "Un outil d'IA a écrit dans ce fichier. Impossible de savoir s'il a tout créé ou seulement modifié l'image."], touched: ['Retouchée', "Le fichier est passé par un logiciel de retouche. C'est peut-être juste un recadrage : rien n'indique une IA."], sealed: ['Signature illisible', "Ce fichier porte une signature d'origine que Virage n'arrive pas à lire. Il peut y avoir une IA derrière, ou pas."], none: ['Aucune trace dans le fichier', "Impossible de dire si une IA ou une retouche est passée par là. Virage lit ce qui est écrit dans le fichier, il ne devine pas en regardant l'image. Une capture d'écran, un réseau social ou une messagerie effacent souvent ces traces."], blind: ['Format non vérifiable', 'Virage ne sait pas lire les traces dans ce format. Essaie avec le fichier d\'origine en JPEG, PNG, WebP, HEIC, AVIF, TIFF ou RAW.'] };
const TRACE = { made: 'Créée par une IA', edited: "Retouchée à l'IA", ai: "Outil d'IA", touched: 'Retouche', camera: 'Prise avec un appareil photo', seal: 'Aucune IA indiquée' }, TRACE_AT = { now: 'Pas encore exporté', c2pa: 'Signature Content Credentials', info: 'Infos du fichier', recipe: "Réglages d'IA enregistrés" };
async function checkPhoto(p) {
  const q = await inspect(p.file), rank = ['made', 'edited', 'ai', 'touched'], mine = p.e && (P.byAI(p.e) ? 'edited' : changed(EVERY().filter(k => k !== 'sel'), p.e) ? 'touched' : ''), old = rank.indexOf(q.verdict), more = mine && (old < 0 || rank.indexOf(mine) < old); if (mine) q.found.push({ kind: mine, who: 'Virage', where: 'now' }); // tes retouches en cours ne sont pas dans le fichier
  const [title, say] = more ? [VERDICT[mine][0], mine === 'edited' ? "Tu as utilisé une IA sur cette photo dans Virage. Ce n'est pas encore dans le fichier d'origine : ça le sera dans la photo exportée." : "Tu l'as modifiée dans Virage. Ce n'est pas encore dans le fichier d'origine : ça le sera dans la photo exportée."] : VERDICT[q.verdict], d = el('dialog', { className: 'light ask', attrs: { 'aria-label': "Vérifier l'image" }, onclose: () => d.remove(), onclick: ev => { if (ev.target === d) d.close(); } }, el('h2', { textContent: title }), el('p', { textContent: say }),
    q.found.length ? el('dl', { className: 'infos' }, ...q.found.flatMap(t => [el('dt', { textContent: TRACE_AT[t.where] }), el('dd', {}, TRACE[t.kind], t.who ? I.raw(' : ' + t.who) : '')])) : '', q.sealed && q.verdict !== 'sealed' ? el('p', { textContent: "Une partie de la signature est illisible : il peut manquer des traces." }) : '',
    el('p', { className: 'hint', textContent: "Vérification du fichier d'origine, sur ton appareil. Une trace peut être effacée ou ajoutée par n'importe qui, et Virage ne contrôle pas l'authenticité de la signature." }), el('menu', {}, el('button', { className: 'primary', textContent: 'Fermer', onclick: () => d.close() }))); document.body.append(d); d.showModal();
}
// Trier une rafale : deux photos côte à côte, même zoom, même endroit. La plus nette est signalée.
async function sortShots() {
  const list = visible().slice(0, 12); if (busy) return; if (list.length < 2) return toast('Ouvre au moins deux photos à comparer.'); const back = cur, size = matchMedia('(pointer: coarse)').matches ? 1280 : 2048, all = []; busy = true; loadId++; $('#stage').classList.add('working');
  try { for (const [i, p] of list.entries()) { toast(tr`Photo ${i + 1} sur ${list.length}…`); await loadInEngine(p); await washColors(p.e); const im = await createImageBitmap(await renderFile(engine, p, { ...PLAIN, size })), k = Math.min(1, 1000 / Math.max(im.width, im.height)), c = el('canvas', { width: Math.round(im.width * k), height: Math.round(im.height * k) }), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, c.width, c.height); all.push({ p, im, sharp: M.sharpness(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height), info: shotLine(await readInfo(p)) }); } }
  catch (err) { console.warn(err); toast(err.message); } finally { await loadInEngine(back).catch(() => {}); busy = false; $('#stage').classList.remove('working'); $('#toast').classList.remove('on'); paint(); }
  if (all.length < 2) return; const at = { z: 1, x: .5, y: .5 }, top = () => all.reduce((a, b) => (b.sharp > a.sharp ? b : a)); let pair = [all.find(q => q.p === back) ?? all[0]]; pair.push(top() === pair[0] ? all.find(q => q !== pair[0]) : top()); let side = 1;
  const views = [0, 1].map(() => el('canvas', { attrs: { role: 'img' } })), names = [0, 1].map(() => el('p')), film = el('div', { className: 'picks' }), body = el('div', { className: 'duel' }, ...views.map((c, i) => el('div', {}, c, names[i], tools(['check', 'Garder et retoucher', () => { const p = pair[i].p; d.close(); show(p); }], ['trash', 'Écarter', () => { const q = pair[i]; all.splice(all.indexOf(q), 1); gone.push(q.p); if (all.length < 2) { const p = all[0].p; d.close(); return show(p); } pair[i] = all.find(z => z !== pair[1 - i]); draw(); }, { danger: true, title: "Fermer cette photo dans l'app. Le fichier reste sur ton appareil" }])))), gone = [];
  const paintPair = () => views.forEach((c, i) => { const { im } = pair[i], r = c.getBoundingClientRect(), D = Math.min(2, devicePixelRatio), w = c.width = Math.max(1, Math.round(r.width * D)), h = c.height = Math.max(1, Math.round(r.height * D)), k = Math.min(w / im.width, h / im.height) * at.z, x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, w / 2 - at.x * im.width * k, h / 2 - at.y * im.height * k, im.width * k, im.height * k); });
  const draw = () => { const best = top(); pair.forEach((q, i) => { names[i].replaceChildren(el('b', { textContent: I.raw(fileName(q.p.file)) }), q === best ? el('span', { className: 'best', textContent: 'La plus nette' }) : '', q.info ? I.raw(q.info) : ''); views[i].setAttribute('aria-label', q.p.file.name); });
    film.replaceChildren(...all.map(q => { const c = el('canvas', { width: q.p.thumb.width, height: q.p.thumb.height }); if (c.width) c.getContext('2d').drawImage(q.p.thumb, 0, 0); return el('button', { type: 'button', title: I.raw(q.p.file.name), className: q === best ? 'top' : '', onclick: () => { if (pair.includes(q)) return; pair[side] = q; side = 1 - side; draw(); }, attrs: { 'aria-pressed': pair.includes(q), 'aria-label': q.p.file.name } }, c); })); paintPair(); };
  const d = el('dialog', { className: 'light duelDlg', attrs: { 'aria-label': 'Comparer des photos' }, onclose: async () => { d.remove(); removeEventListener('resize', paintPair); all.forEach(q => q.im.close()); for (const p of gone) await closePhoto(p); } }, el('h2', { textContent: 'Comparer et trier' }), el('p', { className: 'hint', textContent: 'Molette ou deux doigts pour zoomer, glisse pour te déplacer : les deux suivent. Touche une vignette pour la mettre en face.' }), body, film, el('menu', {}, el('button', { textContent: 'Fermer', onclick: () => d.close() })));
  const zoomAt = f => { at.z = M.clamp(at.z * f, 1, 12); if (at.z === 1) at.x = at.y = .5; paintPair(); }; views.forEach((c, i) => { const down = new Map(); let gap = 0; const move = (dx, dy) => { const { im } = pair[i], r = c.getBoundingClientRect(), k = Math.min(r.width / im.width, r.height / im.height) * at.z; at.x = M.clamp(at.x - dx / im.width / k, 0, 1); at.y = M.clamp(at.y - dy / im.height / k, 0, 1); paintPair(); };
    c.onwheel = ev => { ev.preventDefault(); zoomAt(ev.deltaY < 0 ? 1.2 : 1 / 1.2); }; c.ondblclick = () => zoomAt(at.z > 1 ? 0 : 4); c.onpointerdown = ev => { c.setPointerCapture(ev.pointerId); down.set(ev.pointerId, [ev.clientX, ev.clientY]); gap = 0; };
    c.onpointermove = ev => { const o = down.get(ev.pointerId); if (!o) return; down.set(ev.pointerId, [ev.clientX, ev.clientY]); if (down.size === 1) return move(ev.clientX - o[0], ev.clientY - o[1]); const [a, b] = [...down.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) zoomAt(g / gap); gap = g; }; c.onpointerup = c.onpointercancel = ev => { down.delete(ev.pointerId); gap = 0; }; });
  document.body.append(d); d.showModal(); addEventListener('resize', paintPair); draw();
}
async function closePhoto(p) {
  if (busy || home) return; const i = photos.indexOf(p); photos.splice(i, 1); p.btn.remove(); store.set('open', photos.map(q => q.key)); await disk.del('f:' + p.key).catch(() => {});
  if (p !== cur) return refresh(); loadId++; cur = null; if (photos.length) return show(photos[Math.min(i, photos.length - 1)]);
  document.body.classList.add('empty'); $('#name').textContent = ''; $('#toast').classList.remove('on'); buttons(); strips();
}
// Polices de l'utilisateur : le fichier reste sur l'appareil (disk, « p:id »), son nom dans les préférences.
const isFont = f => /\.(ttf|otf|woff2?)$/i.test(f.name), readFont = async (id, blob) => { const f = new FontFace('vf-' + id, await blob.arrayBuffer()); await f.load(); document.fonts.add(f); };
async function loadFonts() { for (const [id, name] of Object.entries(P.cleanFonts(store.get('fonts', {})))) if (!L.fonts.has(id)) try { await readFont(id, await disk.get('p:' + id)); L.fonts.set(id, name); } catch (err) { console.warn(name, err); } }
async function keepFonts(got) { store.set('fonts', { ...got, ...store.get('fonts', {}) }); await loadFonts(); }
async function addFonts(files) {
  let last; for (const f of files) try { const id = disk.newId(); await readFont(id, f); L.fonts.set(id, f.name.replace(/\.\w+$/, '').slice(0, 60)); last = id; await disk.put('p:' + id, f).catch(lost); } catch (err) { console.warn(f.name, err); toast(tr`« ${f.name} » n'est pas une police lisible.`); }
  if (!last) return; store.set('fonts', { ...store.get('fonts', {}), ...Object.fromEntries(L.fonts) }); const l = cur?.e.layers[sel]; if (l?.t === 'text') { l.f = 'p:' + last; commit(); } refresh(); toast(tr`« ${L.fonts.get(last)} » est prête. Elle reste sur cet appareil.`);
}
async function dropFont(id) { L.fonts.delete(id); store.set('fonts', Object.fromEntries(L.fonts)); const l = cur.e.layers[sel]; l.f = 'Moderne'; commit(); refresh(); toast('Police retirée de Virage.'); } // shortcut: son fichier reste stocké, un autre projet peut encore s'en servir
$('#fontFile').onchange = ev => { const f = [...ev.target.files]; ev.target.value = ''; addFonts(f); };
const bone = () => el('div', { className: 'bone' });
// Ce que chaque onglet contient, dans l'ordre, pour en dessiner la forme : h titre, t outils, s vignettes, c et g choix, b couleurs, l curseur, f tiroir.
const SHAPES = { styles: 'h1 c7 s7 t1 h1 t3', magic: 'h1 t13 h1 t1', light: 'h1 t3 l7', color: 'h1 t2 l4 h1 b8 l2', fx: 'h1 l3 f2 h1 l3', brush: 'h1 g4 c3 t6 l3', layers: 'h1 t5', crop: 'h1 t3 l1 h1 c10 h1 l2' };
const KINDS_ = { h: 'head', t: 'tools', s: 'strip', c: 'chips', g: 'seg', b: 'row bands' };
const shapeOf = k => (SHAPES[k] ?? SHAPES.light).split(' ').flatMap(q => (KINDS_[q[0]] ? [el('div', { className: KINDS_[q[0]] + ' ghosts', attrs: { 'aria-hidden': 'true' } }, ...Array.from({ length: +q.slice(1) }, () => el('div', { className: 'bone' + (q[0] === 's' ? ' pic' : '') })))]
  : Array.from({ length: +q.slice(1) }, () => el('div', { className: q[0] === 'l' ? 'sl ghosts' : 'fold ghosts', attrs: { 'aria-hidden': 'true' } }, ...(q[0] === 'l' ? [bone(), bone(), el('i')] : [bone()])))));
const mould = p => { const [w, h] = M.cropSize(p.e.crop, p.thumb.width, p.thumb.height); $('#stage').style.setProperty('--ar', w / h); }; // la place de la photo, à ses proportions
function opening(on) { // la forme de l'éditeur, en attendant la première photo
  if (on && cur) return; const c = document.body.classList; c.toggle('opening', on); c.toggle('empty', !on && !cur); $('#stage').setAttribute('aria-busy', on); if (on) { panel.replaceChildren(...shapeOf(tab)); if (!$('#side').hidden) $('#side').replaceChildren(...shapeOf('styles')); }
}
async function addFiles(files, first) {
  const bug = files.find(isBug); if (bug) { openBug(bug); files = files.filter(f => !isBug(f)); if (!files.length) return; }
  files = await Promise.all(files.map(async f => (await P.inside(f).catch(() => null)) ?? f)); // un projet rangé dans une photo
  for (const f of files.filter(P.isProject)) try { const b = await P.read(f); if (b.head.kind === 'prefs') { await usePrefs(await P.unpackPrefs(b)); files = files.filter(q => q !== f); continue; } const p = await P.unpack(b, DEF); await keepFonts(p.fonts); const id = 'e:v' + f.size + '-' + M.hash(new TextEncoder().encode(JSON.stringify(b.head))); files = files.map(q => (q === f ? Object.assign(p.file, { key: id, fresh: true, e: p.e }) : q)); } catch (err) { console.warn(f.name, err); files = f.photo ? files.map(q => (q === f ? f.photo : q)) : files.filter(q => q !== f); toast(f.photo ? tr`Les réglages rangés dans « ${f.photo.name} » sont abîmés : j'ouvre la photo seule.` : tr`« ${f.name} » n'est pas un projet Virage lisible.`); }
  const letters = files.filter(isFont); if (letters.length) { await addFonts(letters); files = files.filter(f => !isFont(f)); }
  const looks = files.filter(isPreset); if (looks.length) await importLooks(looks);
  files = files.filter(f => !isPreset(f));
  let last = null; const holes = files.map(() => el('div', { className: 'bone pic' })); if (files.length) opening(true); if (files.length + photos.length > 1) { $('#film').append(...holes); $('#film').hidden = false; }
  for (const [i, file] of files.entries()) {
    try {
      const key = file.key ?? 'e:' + file.size + '-' + M.hash(new Uint8Array(await file.slice(0, 65536).arrayBuffer()));
      const known = photos.find(p => p.key === key);
      if (known) { last ??= known; continue; }
      const small = await thumb(file, engine.maxTexture);
      const before = store.get(key, null), p = { file, key, e: complete(file.e ?? before ?? {}), undo: file.e && before ? [JSON.stringify(complete(before))] : [], redo: [], thumb: el('canvas', { width: small?.width ?? 120, height: 120 }) };
      p.again = !file.key && !!before && changed(EVERY(), p.e);
      if (small) { p.thumb.getContext('2d').drawImage(small, 0, 0); small.close(); }
      p.btn = el('button', { draggable: true, oncontextmenu: ev => { ev.preventDefault(); if (busy || home || !$('#spot').showPopover) return; popMenu([['help', 'Infos de la photo', () => photoInfo(p)], ['find', "Vérifier l'image", () => checkPhoto(p)], ...(visible().length > 1 ? [['split', 'Comparer et trier', sortShots]] : []), ['trash', 'Fermer cette photo', () => closePhoto(p), 1]], ev.clientX, ev.clientY); }, ondragstart: ev => ev.dataTransfer.setData('text/virage', key), title: I.raw(file.name), onclick: () => show(p), attrs: { 'aria-label': file.name } }, p.thumb);
      photos.push(p); if (holes[i].isConnected) holes[i].replaceWith(p.btn); else $('#film').append(p.btn); if (first ? key === first : !last) { last = p; if (!cur) mould(p); } if (file.e) store.set(key, p.e); if (!file.key || file.fresh) remember(p);
    } catch (err) { console.warn(file.name, err); toast(unreadable(file)); } finally { holes[i].remove(); }
  }
  last ??= first && photos[0]; if (last) await show(last); if (last?.again && cur === last) toast('Tu avais déjà retouché cette photo : tes réglages sont revenus.', ['Repartir de zéro', () => cur === last && $('#reset').click()]); if (last) last.again = false; if (!cur) opening(false); else filmBar();
}
async function show(p) { rating = false; rating = false;
  if (busy) return;
  if (home && !p.sub && p !== home.p) return toast("Termine d'abord le calque que tu retouches.");
  const id = ++loadId, stage = $('#stage'), slow = setTimeout(() => { mould(p); stage.classList.add('fetching'); }, 200); // rien ne clignote quand c'est rapide
  if (isRaw(p.file)) toast('Développement du RAW…');
  store.set('opening', p.key); try { if (!await loadInEngine(p, () => id === loadId)) return; } catch (err) { if (id === loadId) toast(err.message); return; } finally { store.set('opening', null); clearTimeout(slow); if (id === loadId) stage.classList.remove('fetching'); }
  views.clear(); store.set('last', { key: (home?.p ?? p).key, tab, ar: M.cropSize(p.e.crop, ...engine.size).reduce((w, h) => w / h) }); cur = p; sel = -1; view.fit = true; picking = false; dose = ideas = null;
  document.body.classList.remove('empty', 'opening'); stage.setAttribute('aria-busy', false);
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
  p.undo.push(p.saved); if (p.undo.length > 100) p.undo.shift(); p.redo = []; p.saved = now; if (!p.sub) store.set(p.key, p.e); buttons();
}
function travel(from, to, n = 1) {
  if (!cur?.[from].length) return;
  morphFrom(cur.e); while (n-- > 0 && cur[from].length) { cur[to].push(snap(cur)); cur.saved = cur[from].pop(); cur.e = JSON.parse(cur.saved); } if (!cur.sub) store.set(cur.key, cur.e); refresh();
}
// Ce qui a changé entre deux étapes, en quelques mots.
function stepName(a, b) {
  const k = Object.keys(b).filter(q => JSON.stringify(a[q]) !== JSON.stringify(b[q])), some = (...l) => l.some(q => k.includes(q)), d = q => (b[q]?.length ?? 0) - (a[q]?.length ?? 0), known = k.filter(q => k.length && q in DEF);
  if (some('heals')) return ['erase', d('heals') < 0 ? 'Retouche retirée' : b.heals.at(-1)?.cov ? 'Zone cachée' : 'Objet effacé']; if (some('layers')) return ['layers', d('layers') > 0 ? 'Calque ajouté' : d('layers') < 0 ? 'Calque supprimé' : 'Calque modifié'];
  if (some('strokes')) return ['brush', d('strokes') < 0 ? 'Zone retirée' : b.strokes.at(-1)?.c ? 'Couleur peinte' : b.strokes.some(q => q.su) && !a.strokes.some(q => q.su) ? 'Sujet isolé' : 'Zone peinte']; if (some('zones')) return ['brush', 'Réglage de zone'];
  if (some('crop')) return ['crop', 'Recadrage']; if (some('sel')) return ['lasso', 'Sélection']; if (some('art', 'lut')) return ['styles', 'Style']; if (some('points') && !known.length) return ['color', 'Couleur précise']; if (known.length === 1) return ['light', DEF[known[0]][0]]; if (known.length) return ['light', 'Plusieurs réglages']; return ['light', some('curve') ? 'Courbe' : 'Réglages'];
}
function openPast(from) { // la plus récente en haut ; un clic ramène la photo à cette étape
  if (!cur || busy) return; if (cur.undo.length + cur.redo.length === 0) return toast("Rien pour l'instant : l'historique se remplit quand tu modifies la photo.");
  const all = [...cur.undo, snap(cur), ...[...cur.redo].reverse()].map(q => JSON.parse(q)), at = cur.undo.length, first = Math.max(0, at - 40), list = all.map((e, i) => { const [ic, t] = i ? stepName(all[i - 1], e) : ['open', cur.undo.length < 100 ? 'Ouverture' : 'Plus ancien']; return [ic, t, () => (i < at ? travel('undo', 'redo', at - i) : i > at && travel('redo', 'undo', i - at)), false, i === at]; }).slice(first).reverse();
  popMenu(list, innerWidth / 2 - 100, 60, from); $('#spot [aria-current]')?.scrollIntoView({ block: 'nearest' });
}
function buttons() {
  $('#undo').disabled = !cur?.undo.length; $('#redo').disabled = !cur?.redo.length;
  for (const id of ['#export', '#before', '#compare']) $(id).disabled = !cur;
  marks();
}
// Montre ce qui a été touché : boutons de remise à zéro et points sur les onglets.
function marks() {
  $('#reset').disabled = !cur || !changed(EVERY()); if (!cur) return;
  for (const b of document.querySelectorAll('[data-keys]')) { const on = changed(b.dataset.keys.split(' ')); if (b.classList.contains('undoAll')) { if (!grab) b.hidden = !on; } else b.classList.toggle('on', on); }
}
function setLook(e, p = cur) { if (p === cur) morphFrom(p.e); p.e = { ...complete(e), ...Object.fromEntries(LOCAL.map(k => [k, p.e[k]])) }; commit(p); }

// ---------- Notes de 1 à 5 étoiles et tri ----------
let least = 0, rating = false; // note minimale affichée ; rating : étoiles dépliées, sur téléphone
const starsOf = p => store.get('stars', {})[p.key] ?? 0, visible = () => photos.filter(p => starsOf(p) >= least);
function rate(n) { const all = store.get('stars', {}); if (!n || all[cur.key] === n) delete all[cur.key]; else all[cur.key] = n; store.set('stars', all); filmBar(); }
function filmBar() {
  const n = cur ? starsOf(cur) : 0; for (const p of photos) { p.btn.dataset.stars = '★'.repeat(starsOf(p)); p.btn.hidden = starsOf(p) < least; } $('#film').hidden = photos.length < 2;
  $('#rate').hidden = ui !== 'lr' && !Object.keys(store.get('stars', {})).length; // utile à qui trie ses photos, bruyant pour les autres
  if (slim.matches && !rating && !least) return $('#rate').replaceChildren(btn(n ? n + ' ★' : '★', () => { rating = true; filmBar(); }, { className: 'one' + (n ? ' on' : ''), title: 'Noter la photo', attrs: { 'aria-label': 'Noter la photo', 'aria-expanded': false } })); // téléphone : un seul bouton, il se déplie au toucher
  $('#rate').replaceChildren(el('div', {}, ...[1, 2, 3, 4, 5].map(i => btn('★', () => { rating = false; rate(i); }, { title: i > 1 ? tr`${i} étoiles` : '1 étoile', className: i <= n ? 'on' : '', attrs: { 'aria-label': tr`Noter ${i} sur 5`, 'aria-pressed': i === n } }))),
    el('select', { title: 'Photos affichées et exportées', onchange: ev => { least = +ev.target.value; rating = false; filmBar(); }, attrs: { 'aria-label': 'Filtrer par note' } }, ...['Toutes', '★ et plus', '★★ et plus', '★★★ et plus', '★★★★ et plus', '★★★★★'].map((t, i) => el('option', { value: i, textContent: t, selected: i === least }))));
}
// ---------- Rendu ----------
let queued = false, histoTimer;
// Fluidité : si la carte graphique ne suit pas pendant un geste, l'image est calculée plus petite (pace), et nette dès que ça s'arrête.
let pace = 1, drew = 1, cost = 0, asked = 0, streak = false, settle, still = false; // cost : durée de la dernière image ; streak : un geste est en cours ; still : il est fini, il faut l'image nette
function paint() { if (!engine) return; marks(); const now = performance.now(); streak = !still && now - asked < Math.max(150, cost * 2); asked = now; if (!queued) { queued = true; requestAnimationFrame(next); } }
function next() { if (poll() === 0) return requestAnimationFrame(next); queued = false; const moving = streak && !still; still = false; render(moving); } // image d'avant pas finie : on attend, sans en empiler d'autres
function poll() { const t = engine.spent(); if (t > 0 && filled) filled = false; else if (t > 0) { cost = t; pace = t > 28 ? Math.max(.25, drew * Math.sqrt(16 / t)) : drew === 1 ? 1 : pace; } return t; }
function clock() { if (poll() === 0) requestAnimationFrame(clock); } // mesure la carte graphique même quand plus rien n'est demandé
const frame = () => M.oriented(cur.e.crop, ...engine.size);
function fitView() {
  const [ow, oh] = frame(), c = cur.e.crop, W = canvas.width, H = canvas.height, pad = (tab === 'crop' ? 28 : 12) * dpr();
  let w = c.w * ow, h = c.h * oh; view.x = c.cx * ow; view.y = c.cy * oh;
  if (tab === 'crop') { const t = Math.abs(c.a) * Math.PI / 180; w = ow * Math.cos(t) + oh * Math.sin(t); h = ow * Math.sin(t) + oh * Math.cos(t); view.x = view.y = 0; }
  view.z = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h, tab === 'crop' ? 1e9 : Math.max(1, dpr()));
}
const toFrame = () => [1 / view.z, 0, 0, 1 / view.z, view.x - canvas.width / 2 / view.z, view.y - canvas.height / 2 / view.z];
const original = () => ({ ...defaults(), crop: cur.e.crop, heals: cur.e.heals.filter(q => q.cov), /* ce qui est caché le reste, même dans une vidéo avant / après */ ...Object.fromEntries(GEO.map(k => [k, cur.e[k]])) });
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
const sized = (e, max) => { const [w, h] = M.cropSize(e.crop, ...engine.size), s = max / Math.max(w, h); return [w, h].map(v => Math.max(1, Math.round(v * s))); }, probe = (e, max) => engine.region(e, ...sized(e, max));
// Vignettes : leur place d'abord (squelette), l'image ensuite, quelques-unes par trame. Toutes d'un coup, elles bloquaient l'ouverture d'une photo.
let due = [], filled = false; const views = new Map(); // views : l'image d'avant, montrée pendant le recalcul pour ne pas clignoter
function soon(id, e, max) {
  const [width, height] = sized(e, max), old = views.get(id), c = el('canvas', { width, height }); if (old?.width === width && old.height === height) c.getContext('2d').drawImage(old, 0, 0); else c.className = 'bone';
  if (!due.length) requestAnimationFrame(() => requestAnimationFrame(fill)); due.push([c, id, e, max, cur]); return c; // une trame plus tard : la photo passe avant
}
function fill() {
  const t = performance.now(); if (!busy && engine.ready() && !engine.lost() && !(fingers.size && cost > 28)) while (due.length && performance.now() - t < 10) {
    const [c, id, e, max, of] = due.shift(); if (!c.isConnected || of !== cur) continue; c.getContext('2d').putImageData(probe(e, max), 0, 0); c.className = ''; views.set(id, c); filled = true;
  }
  if (due.length) requestAnimationFrame(fill);
}
function render(moving) {
  if (!cur || busy || !engine.ready() || engine.lost()) return;
  if (view.fit) fitView();
  const o = { W: canvas.width, H: canvas.height, flip: canvas.height, toFrame: toFrame(), bound: tab === 'crop' ? 1 : 2, showClip: clip }, half = split !== null && !before && tab !== 'crop';
  const s = moving ? pace : 1, put = s < 1 ? q => engine.rough(q, s) : engine.draw; clearTimeout(settle); if (s < 1) settle = setTimeout(() => { pace = Math.min(1, pace * 1.25); still = true; paint(); }, fingers.size ? 400 : 170 + cost);
  put({ ...o, e: shown(), showZone: before ? -1 : flash >= 0 ? flash : tab === 'brush' && brush.mode === 'adjust' && (brush.show || (stroke && !stroke.c)) ? brush.zone : -1 });
  if (half) put({ ...o, e: original(), clipX: Math.round(split * canvas.width) });
  $('#split').hidden = !half; $('#split').style.left = split * 100 + '%';
  $('#zoom').hidden = tab === 'crop'; $('#zoom').textContent = Math.round(view.z * 100) + ' %';
  engine.send(); drew = s; requestAnimationFrame(clock); placeCrop(); drawOver(half); ants();
  clearTimeout(histoTimer); histoTimer = setTimeout(calmHisto, 60);
}
// Textes, images et formes : dessinés sur un second canvas, au-dessus de la photo.
let sel = -1, held = null, flash = -1; // calque choisi, geste en cours, zone montrée un instant
const flashZone = z => { flash = z; paint(); setTimeout(() => { if (flash === z) { flash = -1; paint(); } }, 1100); };
const place = () => [view.z, canvas.width / 2 - view.x * view.z, canvas.height / 2 - view.y * view.z];
function drawOver(half) {
  const c = $('#over'), x = c.getContext('2d'), W = canvas.width, H = canvas.height, [ow, oh] = frame(), [k, tx, ty] = place(), q = cur.e.crop, list = before ? [] : cur.e.layers;
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } else x.clearRect(0, 0, W, H);
  if (rub) { x.save(); x.globalAlpha = .55; x.strokeStyle = getComputedStyle(root).getPropertyValue('--accent'); x.lineCap = x.lineJoin = 'round'; x.lineWidth = brush.size * dpr(); x.beginPath(); rub.px.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.lineTo(rub.px.at(-1)[0] + .01, rub.px.at(-1)[1]); x.stroke(); x.restore(); }
  if (!list.length) return;
  x.save(); if (tab !== 'crop') { x.beginPath(); x.rect((q.cx - q.w / 2) * ow * k + tx, (q.cy - q.h / 2) * oh * k + ty, q.w * ow * k, q.h * oh * k); x.clip(); }
  if (half) { x.beginPath(); x.rect(split * W, 0, W, H); x.clip(); }
  if (list.some(l => l.bm && !l.off)) x.drawImage(canvas, 0, 0); // un mode de fusion a besoin de la photo dessous
  const m = list.some(l => (l.bh || l.in) && !l.off) && engine.matte(cur.e);
  L.drawLayers(x, list, ow, oh, k, tx, ty, m && { c: m, x: (q.cx - q.w / 2) * ow * k + tx, y: (q.cy - q.h / 2) * oh * k + ty, w: q.w * ow * k, h: q.h * oh * k }); x.restore();
  const l = tab === 'layers' && list[sel]; if (!l || l.bg) return; const d = dpr(); x.save(); x.strokeStyle = x.fillStyle = getComputedStyle(root).getPropertyValue('--accent'); x.lineWidth = 2 * d;
  if (l.t === 'dir') { for (const q of L.block(list, sel)) if (q.t !== 'dir' && !q.bg && !L.is(list, q, 'off')) { const [w, h] = L.measure(x, q, Math.max(ow, oh) * k); x.save(); x.translate(q.x * ow * k + tx, q.y * oh * k + ty); x.rotate(q.a * Math.PI / 180); x.strokeRect(-w / 2 - 6 * d, -h / 2 - 6 * d, w + 12 * d, h + 12 * d); x.restore(); } return x.restore(); }
  const [w, h] = L.measure(x, l, Math.max(ow, oh) * k);
  if (held?.snap) { x.beginPath(); const [a, b] = held.snap; if (a !== null) { x.moveTo(tx + a * ow * k, 0); x.lineTo(tx + a * ow * k, H); } if (b !== null) { x.moveTo(0, ty + b * oh * k); x.lineTo(W, ty + b * oh * k); } x.stroke(); }
  x.translate(l.x * ow * k + tx, l.y * oh * k + ty); x.rotate(l.a * Math.PI / 180); x.strokeRect(-w / 2 - 6 * d, -h / 2 - 6 * d, w + 12 * d, h + 12 * d);
  if (!l.lk) { x.beginPath(); x.arc(w / 2 + 6 * d, h / 2 + 6 * d, 8 * d, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.stroke(); } x.restore();
}
// Calque sous le doigt : { i, grip } ; grip : la poignée ronde, qui règle taille et angle.
function layerAt(ev) {
  const [px, py] = local(ev), [ow, oh] = frame(), [k, tx, ty] = place(), x = $('#over').getContext('2d'), d = dpr(), reach = (ev.pointerType === 'touch' ? 26 : 14) * d;
  const inside = i => { const l = cur.e.layers[i], [w, h] = L.measure(x, l, Math.max(ow, oh) * k), r = -l.a * Math.PI / 180, X = px - l.x * ow * k - tx, Y = py - l.y * oh * k - ty; return [X * Math.cos(r) - Y * Math.sin(r), X * Math.sin(r) + Y * Math.cos(r), w / 2 + 6 * d, h / 2 + 6 * d]; };
  const list = cur.e.layers, one = list[sel], folder = one?.t === 'dir' && L.block(list, sel); if (one && !folder && !one.bg && !L.is(list, one, 'lk')) { const [X, Y, w, h] = inside(sel); if (Math.hypot(X - w, Y - h) < reach) return { i: sel, grip: true }; }
  for (let i = list.length - 1; i >= 0; i--) { const q = list[i]; if (q.t === 'dir' || q.bg || L.is(list, q, 'off') || L.is(list, q, 'lk')) continue; const [X, Y, w, h] = inside(i); if (Math.abs(X) < w && Math.abs(Y) < h) return { i: folder && folder.includes(q) ? sel : i }; } // dossier choisi : on tient tout son contenu
}
function dragLayer(ev) {
  const l = cur.e.layers[sel], [px, py] = local(ev), [ow, oh] = frame(), [k, tx, ty] = place(), { from, grip } = held, q = cur.e.crop;
  if (l.t === 'dir') { const slow = ev.shiftKey ? 10 : 1; for (const [q, x, y] of held.kids) { q.x = x + (px - held.px) / k / ow / slow; q.y = y + (py - held.py) / k / oh / slow; } return paint(); }
  if (grip) {
    const cx = from.x * ow * k + tx, cy = from.y * oh * k + ty, z = Math.hypot(px - cx, py - cy) / Math.max(1, Math.hypot(held.px - cx, held.py - cy)); let a = from.a + (Math.atan2(py - cy, px - cx) - Math.atan2(held.py - cy, held.px - cx)) * 180 / Math.PI;
    a = ((a + 540) % 360) - 180; const near = Math.round(a / 45) * 45; if (Math.abs(a - near) < 4) a = near;
    l.s = M.clamp(from.s * z, .005, 4); if (from.s2) l.s2 = M.clamp(from.s2 * z, .002, 4); l.a = Math.round(a * 10) / 10;
    tag(ev, `${Math.round(l.s * 100)} %   ${String(l.a).replace('.', ',')}°`);
  } else { // aimanté au cadre et aux autres calques : milieux et bords. Maj : dix fois plus lent, sans aimant
    const slow = ev.shiftKey ? 10 : 1, x = from.x + (px - held.px) / k / ow / slow, y = from.y + (py - held.py) / k / oh / slow, [w, h] = L.measure($('#over').getContext('2d'), l, Math.max(ow, oh)), hw = w / 2 / ow, hh = h / 2 / oh, tol = 7 * dpr() / k;
    const lines = (c, z, i) => [c, c - z / 2, c + z / 2, ...cur.e.layers.flatMap(o => { if (o === l || o.t === 'dir' || o.bg || L.is(cur.e.layers, o, 'off')) return []; const m = L.measure($('#over').getContext('2d'), o, Math.max(ow, oh))[i] / 2 / (i ? oh : ow), v = i ? o.y : o.x; return [v, v - m, v + m]; })];
    const snapTo = (v, half, list, size) => { let best = null, off = 0, near = tol / size; if (slow === 1) for (const t of list) for (const e of [0, -half, half]) if (Math.abs(v + e - t) < near) { near = Math.abs(v + e - t); best = t; off = t - v - e; } return [v + off, best]; };
    const [X, gx] = snapTo(x, hw, lines(q.cx, q.w, 0), ow), [Y, gy] = snapTo(y, hh, lines(q.cy, q.h, 1), oh); held.snap = [gx, gy]; l.x = X; l.y = Y; tag(ev, `x ${Math.round(((X - q.cx) / q.w + .5) * q.w * ow)}   y ${Math.round(((Y - q.cy) / q.h + .5) * q.h * oh)}`);
  }
  paint();
}
const calmHisto = () => { if (cost > 28 && (fingers.size || performance.now() - asked < 350)) histoTimer = setTimeout(calmHisto, 150); else histogram(); }; // il relit l'image et bloque tout le temps du calcul : pas pendant un geste, si l'appareil peine
function histogram() {
  if (!cur || busy || !engine.ready() || engine.lost()) return;
  const img = probe(before ? original() : cur.e, 256), d = img.data;
  const bins = [0, 1, 2].map(() => new Float32Array(64));
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) bins[c][d[i + c] >> 2]++;
  const c = $('#histo canvas'), x = c.getContext('2d'), top = Math.max(...bins.map(b => b.slice(1, 63).sort()[58])) * 1.3 || 1;
  const day = root.dataset.theme === 'light'; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, 256, 80); if (day) { x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 80); } x.globalCompositeOperation = day ? 'multiply' : 'screen';
  bins.forEach((b, i) => {
    x.fillStyle = (day ? ['#ff9d9d', '#9ddfa8', '#a3b8ff'] : ['#c43c3c', '#3c9c4a', '#3c62d0'])[i]; x.beginPath(); x.moveTo(0, 80);
    b.forEach((v, j) => x.lineTo(j * 256 / 63, 80 - Math.min(1, v / top) * 76)); x.lineTo(256, 80); x.fill();
  });
  if (before) return;
  const t = cur.thumb, tmp = el('canvas', { width: img.width, height: img.height });
  tmp.getContext('2d').putImageData(img, 0, 0); L.stamp(tmp.getContext('2d'), cur.e, engine, img.width, img.height);
  t.width = Math.max(1, Math.round(120 * img.width / img.height)); t.getContext('2d').drawImage(tmp, 0, 0, t.width, 120);
}
new ResizeObserver(() => {
  const r = $('#stage').getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(r.width * dpr())); canvas.height = Math.max(1, Math.round(r.height * dpr())); marks(); render(); // tout de suite : changer la taille vide le canvas, attendre l'image suivante le ferait clignoter
}).observe($('#stage'));

// ---------- Panneaux ----------
const { disc, colorWheel } = C;
const ICONS = { qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z', wide: 'M3 6q9 3.5 18 0v12q-9-3.5-18 0zM9 7.4v9.2M15 7.4v9.2',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0', slide: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 12h6M13 9.500l2.500 2.500-2.500 2.500',  smile: 'M20 12V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h6zM12 20v-6a2 2 0 0 1 2-2h6', mask: 'M12 4a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7M5 20c0-4 3-6.500 7-6.500s7 2.500 7 6.500M3 7V3h4M17 3h4v4', dice: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1M8.500 8.500h.1M15.500 8.500h.1M12 12h.1M8.500 15.500h.1M15.500 15.500h.1', film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.500h4M4 14.500h4M16 9.500h4M16 14.500h4',  find: 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13M15.300 15.300 20.500 20.500',  swap: 'M4 8h15l-4-4M20 16H5l4 4',  cut: 'M4 4h9v9H4zM11 16v4h9v-9h-4M15 15l-3-3M15 12v3h-3',
  arrows: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
  paste: 'M8 5H5v15.500h14V5h-3M9 3.500h6v4H9zM9 12h6M9 16h4',  lasso: 'M8.500 16.500C5.500 15.500 3.500 13.300 3.500 10.800 3.500 7 7.300 4 12 4s8.500 3 8.500 6.800-3.800 6.700-8.500 6.700c-.6 0-1.200 0-1.700-.1M8.500 14.500a2 2 0 1 0 0 4 2 2 0 0 0 0-4M8 18.500c.3 1.200 0 2-1 2.500', rect: 'M4 7V4h3M10.500 4h3M17 4h3v3M20 10.500v3M20 17v3h-3M13.500 20h-3M7 20H4v-3M4 13.500v-3', oval: 'M9 5.300a8 8 0 0 1 6 0M18 7.300a8 8 0 0 1 2 5M19 15.800a8 8 0 0 1-4 3M12 20a8 8 0 0 1-5-1.700M4.800 15.500a8 8 0 0 1 .3-7', minus: 'M5 12h14',
  shut: 'M7 7l10 10M17 7 7 17', magic: 'M4 20 15 9M13 7l4 4M17 3v3M15.500 4.500h3M20 9v3M18.500 10.500h3M8 4v3M6.500 5.500h3', person: 'M12 4a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7M5 20.500c0-4 3-6.500 7-6.500s7 2.500 7 6.500', erase: 'M9 19 4 14l9.500-9.500 6 6L11 19zM8.500 9.500l6 6M9 19h11', blur: 'M12 3.500c4 4.500 6 7.300 6 10.500a6 6 0 0 1-12 0c0-3.200 2-6 6-10.500M9 14a3 3 0 0 0 3 3', palette: 'M12 3.500a8.500 8.500 0 1 0 0 17c1.500 0 1.800-1 1.300-2-.8-1.600.2-2.700 1.700-2.700h2.500c2 0 3-1.200 3-3.300 0-5-3.800-9-8.500-9M7.500 12h.1M9.500 8h.1M14.500 8h.1',
  rotL: 'M4 5v5h5M4.600 10a8 8 0 1 1-.4 4.500', rotR: 'M20 5v5h-5M19.400 10a8 8 0 1 0 .4 4.500', splitH: 'M3 12h18M6 4v5M18 4v5M6 4h12M6 15h12v5H6zM10 9V9', half: 'M7 7.500A7 7 0 0 1 19 12M19 7.500V12h-4.500M17 16.500A7 7 0 0 1 5 12M5 16.500V12h4.500', flipH: 'M12 3v18M9 7v10H3.500zM15 7v10h5.500z', flipV: 'M3 12h18M7 9h10V3.500zM7 15h10v5.500z',
  bug: 'M8 10a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0zM12 11v8M8 12.500H4M20 12.500h-4M8.300 16.500 5.500 19M15.700 16.500l2.800 2.500M9.500 6.500 8 4M14.500 6.500 16 4',
  bucket: 'M5 11.500 12.500 4l7 7-7.500 7.500a2 2 0 0 1-2.800 0L5 14.300a2 2 0 0 1 0-2.800M9 3.500l3.500 3.500M20.500 15c1 1.500 1.500 2.300 1.500 3.200a1.500 1.500 0 0 1-3 0c0-.9.500-1.700 1.500-3.200', wand: 'M4 20 14 10M17 4v4M15 6h4M20 12v3M18.500 13.500h3M9 4v3M7.500 5.500h3', grad: 'M4 4h16v16H4zM8 4v16M12 4v16M12 8h8M12 12h8M12 16h8', circle: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6', invert: 'M12 4a8 8 0 1 0 0 16zM12 4a8 8 0 0 1 0 16', whole: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', drop: 'm5 19 1-4 8-8 3 3-8 8zM13 5.500l1-1a2 2 0 0 1 3 0l2.500 2.500a2 2 0 0 1 0 3l-1 1',
  page: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 8h8v8H8zM10.500 11h3M10.500 13.500h3', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', unlock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 6.800-1', grip: 'M9 6h.1M15 6h.1M9 12h.1M15 12h.1M9 18h.1M15 18h.1', alL: 'M4 4v16M8 8h12M8 16h7', alC: 'M12 4v16M6 8h12M8 16h8', alR: 'M20 4v16M4 8h12M9 16h7', alT: 'M4 4h16M8 8v12M16 8v7', alM: 'M4 12h16M8 6v12M16 8v8', alB: 'M4 20h16M8 4v12M16 9v7', behind: 'M9 9h11v11H9zM4 15V4h11M4 4', star: 'm12 3.500 2.600 5.400 5.900.8-4.300 4.100 1.100 5.900L12 16.800l-5.300 2.900 1.100-5.900L3.500 9.700l5.900-.8z', drive: 'M8.500 4h7l6 10.500-3.500 6H6l-3.500-6zM8.500 4 14.500 14.500H21M9.500 14.500H21.500M15.500 4 6 20.500', send: 'M21 3 3 10.500l7 3.500 3.500 7z', big: 'M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6', montage: 'M4 4h9v9H4zM15 4h5v5h-5zM15 11h5v9h-5zM4 15h9v5H4z', level: 'M3 12h18M7 12a5 5 0 0 1 10 0M12 4v3', bold: 'M7 4h6a4 4 0 0 1 0 8H7zM7 12h7a4 4 0 0 1 0 8H7z', ital: 'M10 4h8M6 20h8M14 4l-4 16', build: 'M5 21V8l7-5 7 5v13M9 21v-5h6v5M9 11h.1M15 11h.1', turn: 'M19 5v5h-5M18.5 10a7.5 7.5 0 1 0 .8 5',
  cloud: 'M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 11.500 3.300 3.300 0 0 0 7 18', camera: 'M4 8h3l2-3h6l2 3h3v11H4zM15.500 13a3.500 3.500 0 1 1-7 0 3.500 3.500 0 0 1 7 0', layers: 'm12 3 9 5-9 5-9-5zM3.500 12.500 12 17l8.500-4.500M3.500 16.500 12 21l8.500-4.500', all: 'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4M4 12h16', prefs: 'M4 4h16v16H4zM4 9h16M10 9v11', plus: 'M12 5v14M5 12h14', up: 'm6 14 6-6 6 6', down: 'm6 10 6 6 6-6', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', copy: 'M8 8h12v12H8zM16 8V4H4v12h4', type: 'M5 6V4h14v2M12 4v16M9 20h6', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.500 8.500h.1', shape: 'M4 4h10v10H4zM15 10a5 5 0 1 1-5 5',
  polaroid: 'M5 3h14v18H5zM8 6h8v8H8z', trophy: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4q0 5 4 5M17 6h3q0 5-4 5M12 14v5M8 20h8', check: 'm5 12.500 4.500 4.500L19 7.500', folder: 'M3.500 18.500V6h6l2 2.500h9v10z', merge: 'M5 4v4l7 5 7-5V4M12 13v7M9 17l3 3 3-3', pen: 'm4 20 1-4L16 5l3 3L8 19zM14 7l3 3', share: 'M12 15V3.500M8 7l4-4 4 4M5 12v8.500h14V12',
  keys: 'M3 6.500h18v11H3zM6.500 10h.1M10 10h.1M13.500 10h.1M17 10h.1M7.500 14h9',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .8-1 1.700M12 16.700v.1',
  open: 'M4 18V6h5l2 2h9v10zM12 11v5M9.5 13.5h5', undo: 'M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3', redo: 'm16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h3', reset: 'M5 5v5h5M5.5 10a7.5 7.5 0 1 1-.8 5',
  eyeOff: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12M4 20 20 4',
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

const band_ = (...l) => l.flatMap(p => BANDS.map((_, i) => p + i)), GRADE = [...['gs', 'gm', 'gh', 'ga'].flatMap(z => [z + 'H', z + 'S', z + 'L']), 'mix', 'bal'], DETAIL = ['sha', 'nrL', 'nrC', 'dist', 'caR', 'caB'];
const TABS = { // clé: [nom, réglages concernés]
  styles: ['Styles', []], light: ['Lumière', ['exp', 'con', 'hi', 'sh', 'wh', 'bl', 'curve']], color: ['Couleur', ['temp', 'tint', 'vib', 'sat', ...band_('h', 's', 'l'), 'points', ...GRADE]],
  fx: ['Effets', ['tex', 'cla', 'deh', 'vig', 'vigMid', 'vigFea', 'gra', 'graSize', 'art', 'artOn', 'artAmt', 'artSize', ...DETAIL]], magic: ['Magie', []], brush: ['Pinceau', ['strokes', 'zones', 'heals', ...PAINT]], layers: ['Calques', ['layers']], crop: ['Cadrer', ['crop', 'persV', 'persH']],
};
TABS.all = ['Réglages', [...TABS.light[1], ...TABS.color[1], ...TABS.fx[1]]];
// Trois façons de ranger les mêmes outils, pour retrouver ses habitudes. Les raccourcis suivent.
const UIS = {
  virage: { name: 'Virage', about: 'Un outil à la fois', tabs: ['styles', 'magic', 'light', 'color', 'fx', 'brush', 'layers', 'crop'], names: {}, keys: { o: 'before', c: 'compare', z: 'zoom', j: 'clip', h: 'help', r: 'crop', b: 'brush', l: 'lasso', e: 'heal', t: 'text', '[': 'smaller', ']': 'bigger' } },
  lr: { name: 'Habitué de Lightroom', about: 'Tout à droite, styles à gauche', tabs: ['all', 'magic', 'crop', 'brush', 'layers', 'styles'], names: { brush: 'Masques', crop: 'Recadrer', styles: 'Préréglages' }, keys: { d: 'all', r: 'crop', k: 'brush', q: 'heal', m: 'line', '\\': 'before', y: 'compare', v: 'mono', z: 'zoom', j: 'clip', '[': 'smaller', ']': 'bigger', h: 'help' } },
  ps: { name: 'Habitué de Photoshop', about: 'Outils à gauche', tabs: ['layers', 'magic', 'crop', 'brush', 'light', 'color', 'fx', 'styles'], names: { layers: 'Calques', crop: 'Recadrage' }, keys: { v: 'layers', c: 'crop', b: 'brush', e: 'erase', l: 'lasso', g: 'line', j: 'heal', t: 'text', i: 'ink', '[': 'smaller', ']': 'bigger', z: 'zoom', o: 'before', y: 'compare', h: 'help' } },
};
let ui = UIS[store.get('ui', '')] ? store.get('ui') : 'virage';
// Rangement choisi par l'utilisateur, pour chaque interface : { tabs: ordre, off: onglets cachés, sec: { onglet: { order, hide } } } ; side, width, top : communs.
const shapeAll = () => store.get('shape', {}), mine = () => shapeAll()[ui] ?? {}, setMine = o => store.set('shape', { ...shapeAll(), [ui]: { ...mine(), ...o } });
const sorted = (natural, order = []) => { const out = order.filter(k => natural.includes(k)); natural.forEach((k, i) => { if (!out.includes(k)) out.splice(i ? out.indexOf(natural[i - 1]) + 1 : 0, 0, k); }); return out; };
const tabsNow = () => { const all = sorted(UIS[ui].tabs, mine().tabs), on = all.filter(k => !mine().off?.includes(k)); return on.length ? on : all; };
const TOP = { new: 'Créer', reset: 'Tout réinitialiser', before: "Voir l'original", compare: 'Comparer', theme: 'Thème', histo: 'Histogramme', zoom: 'Zoom', keys: 'Raccourcis clavier' }; // boutons que l'on peut cacher
function shapeUp() { const a = shapeAll(); root.dataset.side = a.side === 'left' ? 'left' : 'right'; a.width ? root.style.setProperty('--tools', M.clamp(a.width, 250, 620) + 'px') : root.style.removeProperty('--tools'); for (const k in TOP) $('#' + k).classList.toggle('gone', !!a.top?.includes(k)); }
const tabName = k => UIS[ui].names[k] ?? TABS[k][0], homeTab = () => (ui === 'lr' ? 'all' : 'light'), wide = matchMedia('(min-width: 1100px)');
const panel = $('#panel');
const btn = (text, onclick, props = {}) => el('button', { textContent: text, onclick, ...props });
// Boutons d'outils, partout les mêmes : une icône et un mot. list : [icône, mot, geste, { on, off, danger, title }]
const tools = (...list) => el('div', { className: 'tools' }, ...list.filter(Boolean).map(([i, t, f, o = {}]) => el('button', { onclick: f, disabled: !!o.off, title: o.title ?? t, className: o.danger ? 'danger' : '', attrs: { 'aria-label': o.title ?? t, ...(o.on === undefined ? {} : { 'aria-pressed': !!o.on }) } }, icon(i), el('span', { textContent: t }))));
const opened = {}; // sections dépliées, retenues d'un affichage à l'autre
const more = (id, title, ...k) => el('details', { className: 'fold', open: !!opened[id], ontoggle: ev => { opened[id] = ev.target.open; } }, el('summary', { textContent: title }), el('div', { className: 'foldBody' }, ...k));
// Choix d'une couleur : pastilles, cercle, pipette. tint : la couleur que l'on obtiendra vraiment. live : pendant le geste ; done : pastille choisie ; settle : geste fini.
const colorPick = ({ id, value, live, done, pip, inks = INKS, tint = c => c, settle = () => cur && commit() }) => { const show = c => { live(c); for (const b of box.querySelectorAll('.inks:first-child button')) b.setAttribute('aria-pressed', b.title.toLowerCase() === c.toLowerCase()); }, box = el('div', { className: 'pickc' }, el('div', { className: 'inks' }, ...inks.map(c => btn('', () => done(c), { type: 'button', title: c, attrs: { 'aria-label': tr`Couleur ${c}`, 'aria-pressed': c === value, style: `--c:${tint(c)}` } }))),
  more(id, 'Cercle des couleurs', colorWheel(value || '#ffffff', show, c => { show(c); settle(); })), ...(pip ? [tools(['drop', 'Prendre dans la photo', pip, { on: !!picking }])] : [])); return box; };
let scanning = false; // la recherche lit aussi les sections repliées
const lazy = (id, title, make) => { const d = more(id, title, ...(opened[id] || scanning ? make() : [])); d.addEventListener('toggle', () => { if (d.open && d.isConnected && !d.querySelector('.foldBody').childElementCount) refresh(); }); return d; }; // section dont le contenu n'est préparé qu'une fois ouverte
const row = (...k) => el('div', { className: 'row' }, ...k);
const seg = (...k) => el('div', { className: 'seg' }, ...k);
// Titre de section, avec sa remise à zéro qui n'apparaît que si quelque chose a changé.
const h2 = (t, keys) => el('div', { className: 'head' }, el('h2', { textContent: t }), ...(keys?.length ? [el('button', { className: 'undoAll', onclick: () => resetKeys(keys), data: { keys: keys.join(' ') }, attrs: { 'aria-label': tr`Réinitialiser : ${I.t(t)}` } }, icon('reset'), 'Réinitialiser')] : []));

const fine = el('div', { id: 'fine', hidden: true }); document.body.append(fine);
const tag = (ev, text) => { fine.hidden = !text; fine.textContent = text; fine.style.left = M.clamp(ev.clientX, 70, innerWidth - 70) + 'px'; fine.style.top = Math.max(40, ev.clientY - 26) + 'px'; }; // étiquette qui suit le doigt
function slider(key, { get = () => cur.e[key], set = v => { cur.e[key] = v; }, track, def = DEF[key], done = commit, redraw = paint, text = helpFor(key) } = {}) {
  const [name, min, max, step, dflt] = def, attrs = { 'aria-label': name };
  const range = el('input', { type: 'range', min, max, step, attrs }), num = el('input', { type: 'number', min, max, step, attrs });
  const scale = el('div', { className: track ? 'scale hue' : 'scale' }, el('b'), range);
  const back = el('button', { className: 'back', title: 'Remettre à zéro', onclick: () => { change(dflt); done(); }, attrs: { 'aria-label': tr`Remettre à zéro : ${I.t(name)}` } }, icon('reset'));
  // − et + : un pas à la fois, en continu si on reste appuyé.
  const nudge = d => {
    let wait, moved = false; const go = () => { moved = true; change(get() + d * step); }, stop = () => { clearTimeout(wait); wait = 0; if (moved) { moved = false; done(); } }, again = ms => { wait = setTimeout(() => { if (!b.isConnected) return stop(); go(); again(60); }, ms); };
    const b = el('button', { textContent: d < 0 ? '−' : '+', tabIndex: -1, onpointerdown: ev => { if (ev.button || !ev.isPrimary) return; b.setPointerCapture(ev.pointerId); again(400); }, onpointerup: ev => { if (!wait) return; if (!moved) go(); stop(); }, onpointercancel: () => { clearTimeout(wait); wait = 0; if (moved) stop(); }, onclick: ev => { if (!ev.detail) { go(); stop(); } }, oncontextmenu: ev => ev.preventDefault(), attrs: { 'aria-label': d < 0 ? tr`Baisser : ${I.t(name)}` : tr`Monter : ${I.t(name)}` } }); return b;
  };
  const box = el('div', { className: 'sl' }, el('span', { textContent: name, title: text ?? name, className: text ? 'why' : '', onclick: () => text && box.classList.toggle('tell'), ondblclick: () => { change(dflt); done(); } }), back, el('div', { className: 'num' }, nudge(-1), num, nudge(1)), scale, ...(text ? [el('small', { className: 'help', textContent: text })] : []));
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
  const held = ev => { const r = scale.getBoundingClientRect(); return Math.abs(ev.clientX - r.left - (get() - min) / (max - min) * r.width) < 28; }; // au doigt, il faut tenir la poignée : ailleurs, on fait défiler le panneau
  scale.onpointerdown = ev => { if (!ev.isPrimary || ev.button || (ev.pointerType === 'touch' && !held(ev))) return; ev.preventDefault(); range.focus({ preventScroll: true, focusVisible: false }); scale.setPointerCapture(ev.pointerId); grab = { x: ev.clientX, x0: ev.clientX, v: get(), from: get(), moved: false }; };
  scale.onpointermove = ev => {
    if (!grab) return;
    if (!ev.buttons) return end(ev);
    if (!grab.moved && Math.abs(ev.clientX - grab.x0) < 4) return;
    const r = scale.getBoundingClientRect(), away = ev.pointerType === 'mouse' ? 0 : Math.max(r.top - ev.clientY, ev.clientY - r.bottom, 0), slow = ev.shiftKey ? 10 : away > 130 ? 10 : away > 45 ? 4 : 1;
    if (!grab.moved) { grab.moved = true; box.classList.add('drag'); const at = min + (grab.x0 - r.left) / r.width * (max - min); if (ev.pointerType === 'mouse' && Math.abs(at - grab.v) / (max - min) * r.width > 14) grab.v = at; } // à la souris, le repère vient sous le curseur
    grab.v += (ev.clientX - grab.x) / r.width * (max - min) / slow; // non borné : passé le bout, le repère attend que le curseur revienne dessus
    grab.x = ev.clientX; change(grab.v);
    fine.hidden = slow === 1; fine.textContent = tr`Précis ×${slow}`; fine.style.left = M.clamp(ev.clientX, 50, innerWidth - 50) + 'px'; fine.style.top = Math.max(40, ev.clientY - 26) + 'px';
  };
  let from; scale.addEventListener('touchstart', ev => { from = ev.touches[0]; }, { passive: true });
  scale.addEventListener('touchmove', ev => { const t = ev.touches[0]; if (ev.cancelable && (grab?.moved || Math.abs(t.clientX - from.clientX) >= Math.abs(t.clientY - from.clientY))) ev.preventDefault(); }, { passive: false }); // un geste de côté est à nous, même à côté de la poignée : sinon le navigateur avale l'appui suivant
  const end = ev => {
    if (!grab) return; const g = grab; grab = null; fine.hidden = true; box.classList.remove('drag');
    if (ev.type === 'pointercancel') return change(g.from); // le geste était un défilement du panneau
    // Un clic amène le repère ; au doigt non, on toucherait un réglage en faisant défiler.
    if (!g.moved) { if (ev.pointerType === 'touch') return; const r = scale.getBoundingClientRect(); change(min + (ev.clientX - r.left) / r.width * (max - min)); }
    done();
  };
  scale.onpointerup = scale.onpointercancel = end;
  sync(); box.sync = sync; return box;
}
const all = (...keys) => keys.map(k => slider(k));

// ---------- Styles : dosage, ambiance, partage ----------
const bare = () => JSON.stringify(look(cur.e)) === JSON.stringify(look(defaults()));
function unwear() { setLook(dose?.base ?? look(defaults())); dose = null; refresh(); }
function wear(name, e) { // applique un style et garde de quoi le doser ; le même une deuxième fois : on l'enlève
  if (dose?.name === name) return unwear();
  const base = dose?.base ?? look(cur.e), target = look(complete(e));
  setLook(target); dose = { name, base, target, t: 100 }; refresh();
}
const LOOKS = Object.fromEntries(Object.entries(DEF).filter(([k]) => !LOCAL.includes(k)));
let mood = Object.keys(MOODS)[0]; // famille de styles affichée
function shareLook() {
  const e = Object.fromEntries(Object.keys(LOOKS).filter(k => changed([k])).map(k => [k, cur.e[k]])); for (const k of ['curve', 'points']) if (changed([k])) e[k] = cur.e[k];
  const url = location.origin + location.pathname + '#style=' + btoa(JSON.stringify(e)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  if (matchMedia('(pointer: coarse)').matches && navigator.share) navigator.share({ title: 'Un style Virage', url }).catch(() => {});
  else navigator.clipboard.writeText(url).then(() => toast('Lien du style copié. Il contient les réglages, jamais la photo.'), () => askText('Copie ce lien :', url));
}
function receiveLook() {
  const code = location.hash.match(/^#style=([\w-]{1,20000})$/)?.[1]; if (!code) return;
  history.replaceState(null, '', location.pathname);
  let e = {}; try { e = T.cleanLook(JSON.parse(atob(code.replaceAll('-', '+').replaceAll('_', '/'))), LOOKS); } catch { /* lien abîmé */ }
  if (!Object.keys(e).length) return toast('Ce lien de style est incomplet ou abîmé.');
  const mine = store.get('presets', {}); let n = 'Style reçu', i = 2; while (Object.hasOwn(mine, n)) n = tr`Style reçu ${i++}`;
  if (store.set('presets', { ...mine, [n]: e })) toast(tr`« ${n} » est rangé dans l'onglet Styles.`);
}
async function matchTo(source, name) { // source : image ou canvas
  toast('Recherche des réglages…'); await new Promise(r => setTimeout(r, 30));
  const c = el('canvas', { width: 56, height: 56 }), x = c.getContext('2d'); x.drawImage(source, 0, 0, 56, 56);
  const plain = original();
  const e = T.matchMood(v => engine.region({ ...plain, ...v }, 40, 40), T.mood(x.getImageData(0, 0, 56, 56)));
  wear(tr`Ambiance de ${name}`, e); toast('Ambiance reproduite. Tous les curseurs restent modifiables.');
}
$('#moodFile').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f || !cur) return;
  try { const b = await thumb(f, engine.maxTexture); if (!b) throw 0; await matchTo(b, f.name); b.close(); } catch (err) { console.warn(err); toast(unreadable(f)); }
};
const pic = (img, w = img.width, h = img.height) => { const c = el('canvas', { width: w, height: h }); c.getContext('2d').putImageData(img, 0, 0); return c; };
function tile(name, e) {
  return el('button', { className: 'look', title: name, onclick: () => (name === 'Aucun' ? unwear() : wear(name, e)), attrs: { 'aria-pressed': name === 'Aucun' ? bare() : dose?.name === name } },
    soon('s:' + name, { ...complete(e), crop: cur.e.crop, gra: (e.gra ?? 0) * .3 }, 170), el('span', { textContent: name }));
}

let lucky = [], drawn_ = 0; // mélanges tirés au hasard
function surprise() {
  const all = Object.values(MOODS).flatMap(m => Object.values(m)), any = () => complete(all[Math.floor(Math.random() * all.length)]);
  lucky = Array.from({ length: 6 }, () => { const e = T.blend(any(), any(), .25 + Math.random() * .5); for (const k in e) if (DEF[k]) e[k] = +(Math.round(e[k] / DEF[k][3]) * DEF[k][3]).toFixed(2); return [tr`Idée ${++drawn_}`, e]; }); goTab('styles'); refresh();
}
// ---------- Auto : lumière (exposition, contraste…) et couleurs (dominante rouge, bleue, verte ou jaune) ----------
function auto(light, color) {
  const next = light ? M.autoTone(engine.lum) : {}, tinted = color && T.cast(probe(original(), 96));
  if (color && !tinted && !light) return toast('Pas assez de zones grises pour juger. Utilise la « Pipette de blanc ».');
  if (tinted) { const w = M.wbFromPixel(tinted); Object.assign(next, { temp: w.temp, tint: Math.round(w.tint / 2) }); } // une dominante verte ou rose est rare, le vert vient souvent du sujet
  morphFrom(cur.e); Object.assign(cur.e, next); commit(); refresh();
  if (color && tinted && !light) toast(Math.abs(next.temp) + Math.abs(next.tint) < 4 ? 'Les couleurs étaient déjà équilibrées.' : tr`Dominante ${Math.abs(next.temp) >= Math.abs(next.tint) ? I.t(next.temp > 0 ? 'bleue' : 'jaune') : I.t(next.tint > 0 ? 'verte' : 'rose')} corrigée.`);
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
  toast(a ? tr`Redressé de ${Math.abs(a).toLocaleString(I.lang)}°.` : "L'horizon est déjà droit.");
}

// ---------- IA : sujet, effacement, couleurs. Tout se calcule sur l'appareil, une seule à la fois ----------
let thinking = false;
const DOES = { subject: 'détourer', erase: 'effacer', color: 'coloriser' };
async function think(job, image, extra) { // undefined : refusé, arrêté ou en échec
  if (thinking || busy) return; const mb = A.toLoad(job);
  if (A.tooHeavy(job) && !await ask('Cet appareil a déjà manqué de mémoire', "Cette IA peut refermer Virage. Ta photo et tes réglages sont gardés, tu les retrouveras.", 'Essayer quand même')) return;
  if (mb && !await ask(tr`Télécharger l'IA pour ${I.t(DOES[job])} ?`, tr`${mb} Mo, une seule fois. Ensuite elle marche sans connexion, gratuitement et sans limite. Ta photo ne quitte pas ton appareil.`, 'Télécharger')) return;
  const bar = el('i'), text = el('span', { textContent: 'Préparation…' }), box = el('div', { id: 'work', attrs: { role: 'status' } }, text, bar, btn('Arrêter', A.stop)); $('#stage').append(box); thinking = true; $('#stage').classList.add('working');
  try { return await A.run(job, image, extra, q => { bar.style.setProperty('--done', q ?? 1); bar.classList.toggle('busy', q === null); text.textContent = q === null ? I.t("L'IA regarde ta photo…") : mb ? tr`Téléchargement, ${Math.round(q * 100)} %` : I.t("Ouverture de l'IA…"); }); }
  catch (err) { if (err.message !== 'arrêt') { console.warn(err); toast(/réseau|fetch|network/i.test(err.message) && navigator.onLine ? "Le téléchargement de l'IA s'est coupé. Relance, il reprendra." : navigator.onLine ? "L'IA n'a pas pu tourner sur cet appareil. Les outils à la main marchent toujours." : "Pas de connexion. L'IA se télécharge une première fois, puis marche partout."); } }
  finally { thinking = false; box.remove(); $('#stage').classList.remove('working'); }
}
const small = max => { const [w, h] = engine.size, s = Math.min(1, max / Math.max(w, h)); return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))]; };
const plainPic = (max, crop, heals = cur.e.heals) => { const [w, h] = small(max), s = crop ? Math.min(1 / Math.max(crop.w * w, crop.h * h) * max, 1 / Math.min(1, w / engine.size[0])) : 1; return engine.region(whole({ heals, ...(crop ? { crop: { ...M.newCrop(), ...crop } } : {}) }), Math.max(1, Math.round(w * (crop?.w ?? 1) * s)), Math.max(1, Math.round(h * (crop?.h ?? 1) * s))); };
let seen = {}; // dernier détourage complet : cliquer un autre sujet ne relance pas l'IA
async function findSubject(at) { // at : point touché (0 à 1 dans la photo), sinon tout ce qui ressort
  const p = cur, [w, h] = small(1024), key = p.key + p.e.heals.map(q => q.id); if (seen.key !== key) { const d = await think('subject', plainPic(1024)); if (d === undefined || p !== cur) return; seen = { key, d }; }
  if (!at) { if (!seen.d) toast('Aucun sujet ne ressort. Touche-le sur la photo.'); return seen.d && { w, h, n: 1, d: seen.d }; }
  let d = seen.d && K.part(seen.d, w, h, Math.min(w - 1, at[0] * w), Math.min(h - 1, at[1] * h));
  if (!d) { // à côté : on regarde de plus près autour du doigt
    const c = { w: .5, h: .5, cx: M.clamp(at[0] - .5, -.25, .25), cy: M.clamp(at[1] - .5, -.25, .25) }, im = plainPic(640, c), q = await think('subject', im); if (q === undefined || p !== cur) return;
    const x = (at[0] - .5 - c.cx + .25) / .5, y = (at[1] - .5 - c.cy + .25) / .5, near = q && K.part(q, im.width, im.height, Math.min(im.width - 1, x * im.width), Math.min(im.height - 1, y * im.height));
    if (near) d = K.placeIn(near, im.width, im.height, w, h, (c.cx + .25) * w, (c.cy + .25) * h, w / 2, h / 2); else { d = K.flood(plainPic(1024), at[0] * w, at[1] * h, 30); toast("L'IA ne voit pas de sujet ici : j'ai pris ce qui a la même couleur."); }
  }
  return { w, h, n: 1, d };
}
const subject = () => cur.e.strokes.find(q => q.su), subZones = () => [...new Set(cur.e.strokes.filter(q => q.su).map(q => q.z))];
const back = () => cur.e.zones[subZones().find(z => cur.e.zones[z].inv)], front = () => cur.e.zones[subZones().find(z => !cur.e.zones[z].inv)];
function freeZone(o) { // zone vierge pour un effet, ou null s'il n'y en a plus
  const e = cur.e; let z = e.zones.findIndex((q, i) => JSON.stringify(q) === JSON.stringify(newZone()) && !e.strokes.some(k => !k.c && (k.z ?? 0) === i));
  if (z < 0) { if (e.zones.length >= 6) { toast('Six zones au maximum. Supprime-en une dans Pinceau.'); return null; } z = e.zones.push(newZone()) - 1; } Object.assign(e.zones[z], o); return z;
}
// Nom d'une zone : celui de l'utilisateur, sinon ce qu'elle contient, sinon son numéro.
const zoneName = i => (cur.e.zones[i].n ? I.raw(cur.e.zones[i].n) : subZones().includes(i) ? (cur.e.zones[i].inv ? 'Fond' : 'Sujet') : tr`Zone ${i + 1}`);
function nameZone(t) { // nom donné tout seul, sans doublon ; jamais par-dessus celui de l'utilisateur
  const i = brush.zone; if (cur.e.zones[i].n || subZones().includes(i)) return; const used = cur.e.zones.map((_, k) => I.t(String(zoneName(k)))), base = I.t(t); let n = base; for (let k = 2; used.includes(n); k++) n = `${base} ${k}`; cur.e.zones[i].n = n;
}
async function renameZone(i) {
  const p = cur, z = p.e.zones[i], n = await askText('Nom de la zone', I.t(String(zoneName(i))), 'Renommer', "Par exemple « Ciel » ou « Visage »."); if (!n || p !== cur || !p.e.zones.includes(z)) return; z.n = n.slice(0, 24); brush.zone = i; commit(); refresh();
}
// Yeux rouges : la pupille est cherchée autour du doigt, puis une zone la passe au noir. Une seule zone pour tous les yeux.
const PUPIL = { sat: -100, exp: -2.4, col: '#d02020' };
function redEye([u, v]) {
  const [sw, sh] = engine.size, r = Math.max(24, Math.round(Math.max(sw, sh) * .05)), s = Math.min(1, 120 / r), W = Math.round(sw * s), Y = Math.round(sh * s), n = Math.round(r * s), x = M.clamp(Math.round(u * W) - n, 0, Math.max(0, W - 2 * n)), y = M.clamp(Math.round(v * Y) - n, 0, Math.max(0, Y - 2 * n)), w = Math.min(W, 2 * n), h = Math.min(Y, 2 * n);
  const q = T.redSpot(engine.region(whole({ heals: cur.e.heals }), W, Y, x, y, w, h).data, w, h, u * W - x, v * Y - y); if (!q) return toast('Pas de rouge ici. Zoome et touche le milieu de la pupille.');
  let z = cur.e.zones.findIndex(k => Object.entries(PUPIL).every(([p, a]) => k[p] === a)); if (z < 0) { z = freeZone(PUPIL); if (z === null) return; brush.zone = z; nameZone('Yeux rouges'); }
  const cx = (x + q.x) / W, cy = (y + q.y) / Y; cur.e.strokes.push({ r: .1, h: .8, o: 1, z, g: 'disc', p: [cx, cy, 1, cx + q.r * 1.35 / W, cy, 1] }); $('#toast').classList.remove('on'); commit(); refresh(); // le choix reste actif : il y a souvent un deuxième œil
}
const lost = () => toast("Plus de place sur l'appareil : cette sélection sera perdue à la fermeture. Exporte avant.");
async function isolate(at, add) {
  const p = cur, m = await findSubject(at); if (!m || p !== cur) return false; const old = subject();
  if (add && old) { const a = K.get(old.m); m.d = m.d.map((v, i) => Math.max(v, a.d[i])); }
  const { id, ok } = await K.keep(m); if (p !== cur) return false; if (!ok) lost();
  if (old) { p.e.strokes = p.e.strokes.filter(q => q.m || q.c || !subZones().includes(q.z ?? 0)).map(q => (q.su ? { ...q, m: id } : q)); }
  else { const z = freeZone({ inv: 1 }); if (z === null) return false; p.e.strokes = [...p.e.strokes, { m: id, su: 1, z, gr: 0, so: 1, o: 1, r: .1, p: [0, 0, 1] }]; if (p.e.zones.length < 6) frontZone(); }
  brush.zone = Math.max(subZones().find(z => !p.e.zones[z].inv) ?? subZones()[0], 0); commit(); refresh(); flashZone(subZones()[0]); return true;
}
const needSubject = async () => !!subject() || isolate();
async function pickSky() { // le ciel devient une zone à part, avec un départ de réglage
  if (busy || thinking) return; const p = cur, im = plainPic(1024), d = K.sky(im); if (!d) return toast('Pas de ciel trouvé en haut de la photo. Peins-le, ou touche-le avec la Baguette.');
  const { id, ok } = await K.keep({ w: im.width, h: im.height, n: 1, d }); if (p !== cur) return; if (!ok) lost();
  const z = freeZone(TOUCHES.Ciel); if (z === null) return; p.e.strokes = [...p.e.strokes, { m: id, z, gr: 0, so: 0, o: 1, r: .1, p: [0, 0, 1] }]; brush.zone = z; brush.mode = 'adjust'; brush.shape = 'brush'; brush.erase = false; nameZone('Ciel'); commit(); goTab('brush'); flashZone(z);
}
function doubleZone() { // mêmes contours, mêmes réglages
  const e = cur.e, i = brush.zone; if (e.zones.length >= 6) return toast('Six zones au maximum. Supprime-en une dans Pinceau.'); const base = e.zones[i].n?.replace(/ \d+$/, ''), z = e.zones.push({ ...e.zones[i], n: undefined }) - 1;
  e.strokes = [...e.strokes, ...e.strokes.filter(q => !q.c && (q.z ?? 0) === i).map(({ su, ...q }) => ({ ...q, z }))]; brush.zone = z; if (base) nameZone(base); commit(); refresh(); flashZone(z);
}
function frontZone() { // zone du sujet lui-même, créée à la demande avec la même forme que le fond
  if (front()) return true; const s = subject(), z = freeZone(); if (z === null) return false; cur.e.strokes = [...cur.e.strokes, ...cur.e.strokes.filter(q => !q.c && q.z === s.z).map(q => ({ ...q, z }))]; return true;
}
function dropSubject() {
  for (const z of subZones().sort((a, b) => b - a)) cutZone(z); cur.e.layers = cur.e.layers.filter(l => !(l.bh && l.bg)); for (const l of cur.e.layers) delete l.bh; sel = -1; commit(); refresh();
}
function cutZone(z) { // les traits des zones suivantes changent de numéro
  const e = cur.e; e.strokes = e.strokes.filter(q => q.c || (q.z ?? 0) !== z).map(q => (!q.c && q.z > z ? { ...q, z: q.z - 1 } : q)); e.zones.length > 1 ? e.zones.splice(z, 1) : e.zones.splice(0, 1, newZone()); brush.zone = Math.max(0, z - 1);
}
const BACKS = { // effets sur l'arrière-plan : [icône, nom, réglages de la zone]
  blur: ['blur', 'Flou', { flo: 55 }], gray: ['invert', 'Noir et blanc', { sat: -100 }], dark: ['light', 'Sombre', { exp: -1.5 }], clear: ['whole', 'Transparent', { fad: 100 }] };
async function backdrop(k) {
  if (!await needSubject()) return; const z = back(), o = BACKS[k][2], on = Object.entries(o).every(([q, v]) => Math.sign(z[q]) === Math.sign(v)); for (const q in o) z[q] = on ? 0 : o[q]; commit(); refresh();
}
async function newBack(o) { // couleur, dégradé ou image derrière le sujet ; le même bouton l'enlève
  if (!await needSubject()) return; const i = cur.e.layers.findIndex(l => l.bg && l.bh), old = cur.e.layers[i]; if (i >= 0) cur.e.layers.splice(i, 1);
  if (!old || !!old.c2 !== !!o.c2) cur.e.layers.unshift({ t: 'rect', bg: true, bh: true, x: 0, y: 0, a: 0, o: 100, s: 1, s2: 1, ...o }); commit(); refresh();
}
async function cutout(id) { // le sujet seul, ou la sélection id, rogné à sa taille
  const { flo, fad, ...zone0 } = newZone(), e = JSON.parse(JSON.stringify(cur.e)); e.layers = []; if (id) { if (e.zones.length >= 6) return void toast('Six zones au maximum. Supprime-en une dans Pinceau.'); e.strokes.push({ m: id, z: e.zones.push({ ...newZone(), inv: 1, fad: 100 }) - 1, r: .1, o: 1, p: [0, 0, 1] }); } else for (const z of subZones()) if (e.zones[z].inv) Object.assign(e.zones[z], zone0, { inv: 1, flo: 0, fad: 100 });
  const [w, h] = M.cropSize(e.crop, ...engine.size), s = Math.min(1, 2600 / Math.max(w, h)), W = Math.round(w * s), Y = Math.round(h * s), im = engine.region(e, W, Y), b = K.bounds(Uint8Array.from({ length: W * Y }, (_, i) => im.data[i * 4 + 3]), W, Y); if (!b) return null;
  const x0 = Math.floor(b[0] * W), y0 = Math.floor(b[1] * Y), c = el('canvas', { width: Math.ceil(b[2] * W) - x0, height: Math.ceil(b[3] * Y) - y0 }); c.getContext('2d').putImageData(im, -x0, -y0);
  return { file: new File([await new Promise(ok => c.toBlob(ok, 'image/png'))], cur.file.name.replace(/\.\w+$/, '') + '-sujet.png', { type: 'image/png' }), x: (b[0] + b[2]) / 2 - .5, y: (b[1] + b[3]) / 2 - .5, s: (b[2] - b[0]) * W / Math.max(W, Y) };
}
async function subjectLayer(id, [mx, my] = [0, 0], nm) { // mx, my : décalage, en parts de la photo
  const q = await cutout(id); if (q === undefined) return; if (!q) return toast(id ? 'La sélection est hors du cadre.' : 'Le sujet est hors du cadre.'); const { layer } = await L.addImage(q.file, await createImageBitmap(q.file)), [ow, oh] = frame(), c = cur.e.crop;
  goTab('layers'); addLayer({ ...layer, x: c.cx + q.x * c.w + mx, y: c.cy + q.y * c.h + my, s: q.s * Math.max(c.w * ow, c.h * oh) / Math.max(ow, oh), ...(nm ? { nm } : {}) }); if (!mx && !my && !nm) toast(id ? 'Sélection copiée en calque. Tire-la où tu veux.' : 'Sujet copié en calque. Tire-le où tu veux.');
}
async function styleSel(to = 'styles') { // un style ou un effet sur la sélection seulement : elle devient un calque, ouvert avec tous les outils
  if (busy || thinking || home) return; const p = cur, n = p.e.layers.length; await subjectLayer(p.e.sel, undefined, I.t('Sélection')); if (cur !== p || p.e.layers.length === n) return;
  await openLayer(sel, to); if (home) home.fresh = true;
}
const onSel = () => (cur && !home && ['styles', 'fx'].includes(tab) && K.get(cur.e.sel) ? [tools(['lasso', 'Sur la sélection', () => styleSel(tab), { title: 'Appliquer un style ou un effet à ce qui est sélectionné, sans toucher au reste' }])] : []);
function frameSubject() {
  const c = cur.e.crop, [ow, oh] = frame(), m = engine.matte({ ...cur.e, crop: { ...c, cx: 0, cy: 0, w: 1, h: 1 } }, 512), d = m.getContext('2d').getImageData(0, 0, m.width, m.height).data, b = K.bounds(Uint8Array.from({ length: d.length / 4 }, (_, i) => d[i * 4 + 3]), m.width, m.height); if (!b) return;
  let w = (b[2] - b[0]) * 1.3, h = (b[3] - b[1]) * 1.2; const q = (c.ratio || c.w * ow / c.h / oh) * oh / ow; if (w / h < q) w = h * q; else h = w / q; const k = Math.min(1, 1 / w, 1 / h); w *= k; h *= k;
  const mid = (a, z, half) => M.clamp((a + z) / 2 - .5, half - .5, .5 - half); morphFrom(cur.e); cur.e.crop = M.constrain({ ...c, w, h, cx: mid(b[0], b[2], w / 2), cy: mid(b[1], b[3], h / 2), auto: false }, ow, oh); commit(); refresh();
}
// Couleurs : d'abord celles dont l'image garde une trace, sinon l'IA les invente. from : 'ia' ou une image modèle.
async function colorize(from, k = tab === 'brush' || cur.e.strokes.some(q => q.ai && q.k && q.k === cur.e.sel) ? cur.e.sel : '') { // k : sélection à ne pas dépasser
  const p = cur, im = plainPic(1024), model = from instanceof ImageData && from, own = !from && R.traces(im); let map = own || (model && R.borrow(im, model)); const gen = map ? {} : { gen: 1 }; // gen : couleurs inventées par l'IA
  if (!map) { const d = await think('color', im); if (!d || p !== cur) return; const side = Math.sqrt(d.length / 3); map = { w: side, h: side, n: 3, d }; }
  const { id, ok } = await K.keep({ w: map.w, h: map.h, n: 3, d: map.d }); if (p !== cur) return; if (!ok) lost();
  p.e.strokes = [...(k ? p.e.strokes.filter(q => q.ai && q.k !== k) : []), { m: id, ai: 1, ...gen, c: '#ffffff', r: .1, o: 1, ...(k ? { k } : {}), p: [0, 0, 1] }, ...p.e.strokes.filter(q => !q.ai)]; p.e.spread = false; commit(); if (tab !== 'magic' && !k) goTab('magic'); refresh();
  toast(own ? "Couleurs retrouvées dans les traces de l'image. Pas les bonnes ? Donne un modèle, ou laisse l'IA choisir." : model ? (map.same ? 'Couleurs reprises du modèle, point par point.' : "Le modèle est une autre image : j'en reprends les tons.") : "L'IA a imaginé les couleurs : une photo grise ne dit pas les vraies. Tu les as sur une autre image ? « D'après un modèle ».");
}
$('#modelFile').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f || !cur) return; const p = cur;
  try { const b = (await openPhoto(f, 4096, () => {})).bitmap, k = Math.min(1, 1024 / Math.max(b.width, b.height)), c = el('canvas', { width: Math.max(1, Math.round(b.width * k)), height: Math.max(1, Math.round(b.height * k)) }), x = c.getContext('2d'); x.drawImage(b, 0, 0, c.width, c.height); b.close?.(); if (p === cur) await colorize(x.getImageData(0, 0, c.width, c.height)); } catch (err) { console.warn(err); toast(unreadable(f)); }
};
// hole : trou à la taille H.grid. L'IA invente ce qui manque ; « recopier » prend ce qu'il y a autour.
// L'IA donne une ébauche petite et floue (elle est faite pour ça : en grand, elle dessine des fantômes), puis on la refait avec de vrais morceaux de la photo.
async function eraseAI(hole, seed) {
  const p = cur, was = p.e.heals, [gw, gh] = H.grid(...engine.size), near = Math.max(gw, gh) * .012, n = gw * gh, spill = (h, m) => K.grow(Uint8Array.from(h, v => (v ? 255 : 0)), gw, gh, m, 0); let list = was;
  const again = !!seed, wide = again ? Uint8Array.from(hole, v => (v ? 255 : 0)) : spill(hole, Math.max(2, near)); seed ??= 1; if (again) list = list.slice(0, -1); // « Autre résultat » garde exactement la même zone
  // Les traits qui se touchent sont refaits d'un bloc : sinon chaque bout recopie ce qui reste de l'objet.
  for (let q; !again && (q = list.at(-1));) { const old = holeOf(q); if (!wide.some((v, i) => v > 127 && old[i])) break; for (let i = 0; i < n; i++) if (old[i]) wide[i] = 255; list = list.slice(0, -1); }
  const b = K.bounds(wide, gw, gh); if (!b) return false;
  const [side, around] = [[512, 3], [384, 4], [448, 2.2], [320, 3]][(seed - 1) % 4]; // « Autre résultat » : l'IA ne tire rien au hasard, on change ce qu'elle voit
  const bw = Math.min(1, Math.max((b[2] - b[0]) * around, .4)), bh = Math.min(1, Math.max((b[3] - b[1]) * around, .4)), c = { w: bw, h: bh, cx: M.clamp((b[0] + b[2]) / 2 - .5, bw / 2 - .5, .5 - bw / 2), cy: M.clamp((b[1] + b[3]) / 2 - .5, bh / 2 - .5, .5 - bh / 2) }, im = plainPic(side, c, list), W = im.width, Y = im.height, x0 = c.cx + .5 - bw / 2, y0 = c.cy + .5 - bh / 2;
  const on = Uint8Array.from({ length: W * Y }, (_, i) => +(wide[Math.min(gh - 1, Math.floor((y0 + ((i / W | 0) + .5) / Y * bh) * gh)) * gw + Math.min(gw - 1, Math.floor((x0 + (i % W + .5) / W * bw) * gw))] > 127)), d = await think('erase', im, on); if (!d) return false; if (p !== cur || p.e.heals !== was) return true;
  const image = engine.region(whole({ heals: list }), gw, gh), small = el('canvas', { width: W, height: Y }), big = el('canvas', { width: gw, height: gh }), x = big.getContext('2d', { willReadFrequently: true });
  small.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(d), W, Y), 0, 0); x.putImageData(image, 0, 0); x.imageSmoothingQuality = 'high'; x.drawImage(small, x0 * gw, y0 * gh, bw * gw, bh * gh);
  const area = Uint8Array.from({ length: n }, (_, i) => +(wide[i] > 127)); let done;
  try {
    const { heal: t } = await H.keep(await worker({ kind: 'hole', image: x.getImageData(0, 0, gw, gh), extra: area, seed, guided: true }), gw, gh); disk.del('h:' + t.id).catch(() => {});
    const px = 12 / gw, py = 12 / gh, X = Math.max(0, b[0] - px), Z = Math.max(0, b[1] - py), w = Math.min(1, b[2] + px) - X, h = Math.min(1, b[3] + py) - Z, copy = plainPic(1536, { w, h, cx: X + w / 2 - .5, cy: Z + h / 2 - .5 }, [...list, t]), big2 = el('canvas', { width: copy.width, height: copy.height }), y = big2.getContext('2d', { willReadFrequently: true });
    y.imageSmoothingQuality = 'high'; y.drawImage(big, X * gw, Z * gh, w * gw, h * gh, 0, 0, copy.width, copy.height);
    const inHole = Uint8Array.from({ length: copy.width * copy.height }, (_, i) => area[Math.min(gh - 1, Math.floor((Z + ((i / copy.width | 0) + .5) / copy.height * h) * gh)) * gw + Math.min(gw - 1, Math.floor((X + (i % copy.width + .5) / copy.width * w) * gw))]);
    done = [{ x: X, y: Z, w, h }, { w: copy.width, h: copy.height, d: await worker({ kind: 'light', image: y.getImageData(0, 0, copy.width, copy.height), extra: { copy, hole: inHole }, seed: Math.max(2, Math.round(copy.width / (w * gw) * 7)) }) }];
  } catch (err) { console.warn(err); done = [{ x: x0, y: y0, w: bw, h: bh }, { w: W, h: Y, d }]; } // zone immense : l'ébauche seule
  if (p !== cur || p.e.heals !== was) return true; const { heal, kept } = await H.keepPatch(...done); heal.seed = seed;
  if (p !== cur || p.e.heals !== was) return true;
  p.e.heals = [...list, heal]; commit(); if (!kept) lost(); return true;
}
async function hide(hole) {
  const p = cur, was = p.e.heals, [gw, gh] = H.grid(...engine.size), c = H.cover(hole, engine.region(whole({ heals: was }), gw, gh), gw, gh, brush.way === 'black'); rub = null; if (!c) return paint();
  const { heal, kept } = await H.keepPatch(...c); if (p !== cur || p.e.heals !== was) return; p.e.heals = [...was, heal]; commit(); if (!kept) lost(); refresh();
}
async function rubOut(hole, seed) { // l'IA d'abord ; si on n'en veut pas ou qu'elle échoue, l'outil d'avant
  if (['hide', 'black'].includes(brush.way)) return hide(hole);
  if (brush.way === 'ai') { rubbing = true; try { if (await eraseAI(hole, seed)) return; } catch (err) { console.warn(err); } finally { rubbing = false; rub = null; refresh(); } brush.way = 'near'; toast('Effacé en recopiant ce qui est autour, sans IA.'); }
  return removeObject(hole);
}
function holeOf(q) { // trou d'un objet déjà effacé
  const [gw, gh] = H.grid(...engine.size), hole = new Uint8Array(gw * gh);
  if (q.ai) { const m = K.get(q.id); for (let i = 0; i < hole.length; i++) { const x = ((i % gw + .5) / gw - q.x) / q.w, y = (((i / gw | 0) + .5) / gh - q.y) / q.h; if (x >= 0 && x < 1 && y >= 0 && y < 1) hole[i] = +(m.d[(Math.floor(y * m.h) * m.w + Math.floor(x * m.w)) * 4 + 3] > 250); } }
  else { const off = H.mapOf(q.id); for (let i = 0; i < q.w * q.h; i++) if (off[i * 2] || off[i * 2 + 1]) hole[(q.y + ((i / q.w) | 0)) * q.gw + q.x + i % q.w] = 1; }
  return hole;
}
const holeIn = m => { const [gw, gh] = H.grid(...engine.size); return Uint8Array.from({ length: gw * gh }, (_, i) => +(m.d[Math.min(m.h - 1, Math.floor((i / gw | 0) / gh * m.h)) * m.w + Math.min(m.w - 1, Math.floor(i % gw / gw * m.w))] > 60)); };
async function eraseSubject() {
  if (!await needSubject()) return; const hole = holeIn(K.get(subject().m));
  dropSubject(); brush.way = 'ai'; rubOut(hole);
}
// Baguette et seau : tout ce qui a la couleur touchée.
const likeAt = ev => { const at = toSource(local(ev)); if (at.some(v => v < 0 || v > 1)) return; const im = plainPic(1024); return { w: im.width, h: im.height, n: 1, d: K.flood(im, at[0] * im.width, at[1] * im.height, brush.tol, brush.near) }; };
async function pour(ev) { const p = cur, m = likeAt(ev); if (!m) return; const { id, ok } = await K.keep(m); if (p !== cur) return; if (!ok) lost(); putMask(id); }
const bound = () => (cur.e.sel ? { k: cur.e.sel } : {});
// ---------- Sélection : la peinture, le seau, l'IA et l'effacement ne la dépassent pas ----------
const SELECT = { lasso: ['lasso', 'Lasso', 'Entourer à main levée'], rect: ['rect', 'Rectangle'], oval: ['oval', 'Ovale'], alike: ['wand', 'Baguette', 'Sélectionner ce qui a la même couleur'], being: ['person', 'Sujet', 'Sélectionner une personne ou un objet en le touchant'] };
let loop = null, antsKey = '', antsPic = null, antsFull = null; // antsFull : l'intérieur des pointillés ; loop : contour en cours, points à l'écran
const selecting = () => tab === 'brush' && (['move', 'slide'].includes(brush.shape) || Object.hasOwn(SELECT, brush.shape)), circles = () => selecting() && !['alike', 'being'].includes(brush.shape);
function loopLine() {
  const { px, k } = loop, [ax, ay] = px[0], [bx, by] = px.at(-1); if (k === 'lasso') return px;
  if (k === 'oval') return Array.from({ length: 73 }, (_, i) => [(ax + bx) / 2 + Math.cos(i / 36 * Math.PI) * (bx - ax) / 2, (ay + by) / 2 + Math.sin(i / 36 * Math.PI) * (by - ay) / 2]);
  const c = [[ax, ay], [bx, ay], [bx, by], [ax, by], [ax, ay]]; return c.slice(1).flatMap((q, i) => Array.from({ length: 24 }, (_, n) => [c[i][0] + (q[0] - c[i][0]) * n / 24, c[i][1] + (q[1] - c[i][1]) * n / 24])); // coupé en petits bouts : un côté peut se courber avec la perspective
}
async function slideSel(dx, dy) { // en points du masque
  const m = K.shift(K.get(cur.e.sel), Math.round(dx), Math.round(dy)); if (!K.bounds(m.d, m.w, m.h)) return paint(); brush.join = ''; await choose(m); brush.shape = 'slide'; refresh();
}
let taking = false;
async function takeSel(dx, dy) { // en points à l'écran : le morceau de photo part dans un calque à sa nouvelle place, puis l'IA remplit derrière. Un seul « Annuler » pour le tout.
  const p = cur, id = p.e.sel, m = K.get(id); if (!m || taking || rubbing || thinking || home) return paint(); taking = true;
  try {
    const hole = holeIn(m), n = p.e.layers.length, back = p.undo.length, [ow, oh] = frame(), [k] = place(); await subjectLayer(id, [dx / k / ow, dy / k / oh]); if (p !== cur || p.e.layers.length === n) return paint();
    p.e.sel = ''; brush.way = 'ai'; await rubOut(hole); if (p !== cur) return; p.undo.length = Math.min(p.undo.length, back + 1); refresh(); toast('Déplacé. Tu peux encore le tirer, le tourner ou changer sa taille.');
  } finally { taking = false; }
}
const inSel = ev => { const m = K.get(cur.e.sel), [u, v] = toSource(local(ev)); return !!m && u >= 0 && v >= 0 && u < 1 && v < 1 && m.d[Math.floor(v * m.h) * m.w + Math.floor(u * m.w)] > 127; };
function loopDone() {
  if (loop.k === 'move') { const [a, b] = [loop.px[0], loop.px.at(-1)], d = [b[0] - a[0], b[1] - a[1]]; if (Math.hypot(...d) < 5 * dpr()) { loop = null; return paint(); } return takeSel(...d).finally(() => { loop = null; paint(); }); }
  if (loop.k === 'slide') { const m = K.get(cur.e.sel), [a, b] = [loop.px[0], loop.px.at(-1)].map(toSource); loop = null; return slideSel((b[0] - a[0]) * m.w, (b[1] - a[1]) * m.h); } // shortcut: décalage tout droit, à revoir si la perspective est très forte
  const line = loopLine(), side = i => Math.max(...line.map(q => q[i])) - Math.min(...line.map(q => q[i])), tiny = side(0) < 6 * dpr() || side(1) < 6 * dpr(); loop = null; if (tiny) { if (brush.join) { brush.join = ''; refresh(); } else if (cur.e.sel) return unselect(); return paint(); }
  const [w, h] = small(1536), c = el('canvas', { width: w, height: h }), x = c.getContext('2d'); x.beginPath(); for (const q of line) { const [u, v] = toSource(q); x.lineTo(u * w, v * h); } x.fill();
  const im = x.getImageData(0, 0, w, h).data; return choose({ w, h, n: 1, d: Uint8Array.from({ length: w * h }, (_, i) => im[i * 4 + 3]) });
}
async function choose(m) {
  const p = cur, old = brush.join && K.get(p.e.sel), first = !p.e.sel, now = old ? K.mix(old, m, brush.join) : m, some = K.bounds(now.d, now.w, now.h); if (!some && !old) return toast('Rien à sélectionner ici.');
  const { id, ok } = some ? await K.keep(now) : { id: '', ok: true }; if (p !== cur) return; if (!ok) lost(); p.e.sel = id; pickMode(); commit(); refresh(); if (first) toast(home ? 'Sélection prête. Ce que tu peins reste dans les pointillés.' : 'Sélection prête. Glisse dedans pour déplacer le morceau, ou choisis une action.');
}
function ants() { // contour de la sélection, recalculé seulement quand la vue bouge
  const x = $('#over').getContext('2d'), m = tab === 'brush' && !before && K.get(cur.e.sel), W = canvas.width, H = canvas.height;
  if (m) {
    const s = Math.max(1, Math.round(1.5 * dpr())), key = [cur.e.sel, W, H, toFrame(), JSON.stringify([cur.e.crop, ...GEO.map(k => cur.e[k])])].join();
    if (key !== antsKey) {
      const w = Math.ceil(W / s), h = Math.ceil(H / s), A = M.mul(M.frameToSrc(cur.e.crop, ...engine.size), toFrame()), on = new Uint8Array(w * h), im = new ImageData(w, h);
      for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i++) { const [u, v] = M.warp(cur.e, M.apply(A, k * s, j * s), ...engine.size); on[i] = u >= 0 && v >= 0 && u < 1 && v < 1 && m.d[Math.floor(v * m.h) * m.w + Math.floor(u * m.w)] > 127; }
      for (let j = 1, i = w; j < h; j++) for (let k = 0; k < w; k++, i++) if (on[i] !== on[i - w] || (k && on[i] !== on[i - 1])) { im.data.fill(((k + j) >> 2) & 1 ? 255 : 0, i * 4, i * 4 + 3); im.data[i * 4 + 3] = 255; }
      antsPic = el('canvas', { width: w, height: h }); antsPic.getContext('2d').putImageData(im, 0, 0); antsKey = key;
      const full = new ImageData(w, h); for (let i = 0; i < on.length; i++) full.data[i * 4 + 3] = on[i] * 255; antsFull = el('canvas', { width: w, height: h }); antsFull.getContext('2d').putImageData(full, 0, 0);
    }
    if (loop?.k === 'move') { // le morceau suit le doigt ; sa place d'origine s'assombrit
      if (!loop.pic) { loop.pic = el('canvas', { width: W, height: H }); const y = loop.pic.getContext('2d'); y.drawImage(canvas, 0, 0); y.globalCompositeOperation = 'destination-in'; y.drawImage(antsFull, 0, 0, antsFull.width * s, antsFull.height * s); }
      const [a, b] = [loop.px[0], loop.px.at(-1)]; x.save(); x.globalAlpha = .55; x.drawImage(antsFull, 0, 0, antsFull.width * s, antsFull.height * s); x.globalAlpha = 1; x.drawImage(loop.pic, b[0] - a[0], b[1] - a[1]); x.restore();
    }
    x.save(); x.imageSmoothingEnabled = false; x.drawImage(antsPic, ...(['move', 'slide'].includes(loop?.k) ? loop.px.at(-1).map((q, i) => q - loop.px[0][i]) : [0, 0]), antsPic.width * s, antsPic.height * s); x.restore();
  }
  if (loop && !['move', 'slide'].includes(loop.k)) { x.save(); x.lineWidth = 1.5 * dpr(); x.beginPath(); for (const q of loopLine()) x.lineTo(...q); if (loop.k !== 'lasso') x.closePath(); x.strokeStyle = '#000'; x.stroke(); x.setLineDash([5 * dpr(), 5 * dpr()]); x.strokeStyle = '#fff'; x.stroke(); x.restore(); }
}
const flipSel = () => { const m = K.get(cur.e.sel); brush.join = ''; choose({ ...m, d: m.d.map(v => 255 - v) }); }, unselect = () => { cur.e.sel = ''; brush.join = ''; if (['move', 'slide'].includes(brush.shape)) brush.shape = 'lasso'; commit(); refresh(); };
const isPick = k => ['move', 'slide'].includes(k) || Object.hasOwn(SELECT, k), pickMode = () => { brush.mode = 'select'; brush.shape = Object.hasOwn(SELECT, brush.last) ? brush.last : 'lasso'; brush.join = ''; brush.erase = picking = false; };
const allSel = () => { const [w, h] = small(256); pickMode(); choose({ w, h, n: 1, d: new Uint8Array(w * h).fill(255) }); };
function zoneSel() { // la sélection devient une zone à régler à part
  const id = cur.e.sel; if (cur.e.strokes.some(q => !q.c && (q.z ?? 0) === brush.zone)) { if (cur.e.zones.length >= 6) return toast('Six zones au maximum. Supprime-en une dans Pinceau.'); brush.zone = cur.e.zones.push(newZone()) - 1; }
  brush.mode = 'adjust'; brush.shape = 'brush'; brush.erase = false; cur.e.sel = ''; putMask(id, true); [...panel.querySelectorAll('.head h2')].find(q => q.dataset.fr === 'Réglages de la zone' || q.textContent === I.t('Réglages de la zone'))?.scrollIntoView({ block: 'start' });
}
const inkSel = () => { brush.mode = 'color'; brush.shape = 'brush'; brush.erase = false; refresh(); };
const wipeSel = () => { if (rubbing || thinking) return; brush.way = 'ai'; rubOut(holeIn(K.get(cur.e.sel))); };
// Ce qu'on peut faire de ce qui est choisi (sélection ou calque) : dans une barre sur la photo, toujours sous la main.
function actions() {
  if (!cur || before) return []; const l = tab === 'layers' && !home && cur.e.layers[sel];
  if (tab === 'brush' && K.get(cur.e.sel)) return [...(home ? [] : [['arrows', 'Déplacer', () => { pickMode(); brush.shape = 'move'; refresh(); }, { on: brush.shape === 'move', title: 'Déplacer ce qui est sélectionné ailleurs dans la photo' }]]), ['erase', 'Effacer', wipeSel, { title: 'Faire disparaître ce qui est sélectionné' }], ['light', 'Régler', zoneSel, { title: 'Changer la lumière et les couleurs, ici seulement' }], ['palette', 'Colorier', inkSel, { title: 'Peindre sans dépasser' }], ...(home ? [] : [['fx', 'Styles', () => styleSel(), { title: 'Appliquer un style ou un effet à ce qui est sélectionné, sans toucher au reste' }], ['layers', 'Copier', () => subjectLayer(cur.e.sel), { title: 'Copier la sélection dans un nouveau calque' }]]), ['shut', 'Désélectionner', unselect]];
  return l && l.t !== 'dir' && !l.bg ? [...(l.t === 'text' ? [['type', 'Modifier', () => { const w = $('#words'); w?.scrollIntoView({ block: 'center' }); w?.focus(); w?.select(); }]] : []), ['copy', 'Dupliquer', () => double()], ['brush', 'Retoucher', () => openLayer(sel), { title: 'Colorier ce calque ou lui donner des effets' }], ['trash', 'Supprimer', dropLayer, { danger: true }]] : [];
}
function actBar() { const list = actions(), box = $('#acts'); box.hidden = !list.length; document.body.classList.toggle('acting', !!list.length); box.replaceChildren(...list.map(([i, t, f, o = {}]) => el('button', { title: o.title ?? t, className: o.danger ? 'ghost danger' : 'ghost', onclick: f, attrs: 'on' in o ? { 'aria-pressed': o.on } : {} }, icon(i), el('span', { textContent: t })))); }
function selectBox() { // rappel dans les autres modes : la sélection en cours limite la peinture
  const m = K.get(cur.e.sel); if (!m) return tools(['lasso', 'Limiter à une sélection', () => { pickMode(); refresh(); }, { title: 'La peinture et les IA ne sortiront pas de la sélection' }]);
  return el('div', {}, hint(brush.mode === 'heal' ? "L'effacement reste dans les pointillés." : 'Tout ce que tu peins reste dans les pointillés.'), tools(brush.mode === 'heal' ? ['erase', 'Effacer tout', wipeSel, { title: 'Faire disparaître ce qui est sélectionné' }] : ['bucket', 'Remplir', () => putMask(cur.e.sel, true), { title: brush.mode === 'color' ? 'Remplir la sélection avec la couleur' : 'Mettre toute la sélection dans la zone' }], ['lasso', 'Modifier la sélection', () => { pickMode(); refresh(); }], ['shut', 'Désélectionner', unselect]));
}
function selectPanel() {
  const m = K.get(cur.e.sel), pickTool = (k, join = '') => { const same = brush.shape === k && brush.join === join; if (same && !join && isPick(k) && !['move', 'slide'].includes(k)) return; brush.shape = same ? (SELECT[brush.last] ? brush.last : 'lasso') : k; brush.join = same ? '' : join; if (SELECT[k]) brush.last = k; refresh(); }, again = SELECT[brush.last] ? brush.last : 'lasso';
  return [hint({ lasso: 'Entoure un endroit sur la photo, puis lâche.', alike: 'Touche une couleur : tout ce qui lui ressemble est sélectionné.', being: "Touche une personne, un animal ou un objet : l'IA le sélectionne.", move: "Glisse le morceau où tu veux sur la photo. L'IA remplit la place qu'il laisse.", slide: 'Glisse les pointillés, ou pousse-les avec les flèches. La photo ne bouge pas.' }[brush.shape] ?? 'Glisse sur la photo, puis lâche.'),
    tools(...Object.entries(SELECT).map(([k, [i, t, title]]) => [i, t, () => pickTool(k), { on: brush.shape === k && !brush.join, title: title ?? t }]), ['whole', 'Tout', allSel, { title: 'Sélectionner toute la photo' }]), ...(brush.shape === 'alike' ? [tolerance()] : []),
    ...(m ? [hint(home ? 'Glisse ailleurs pour recommencer. Touche à côté pour désélectionner.' : 'Glisse dedans pour déplacer le morceau, ailleurs pour recommencer. Touche à côté pour désélectionner.'), h2('La sélection'), tools(['bucket', 'Remplir', () => { brush.mode = 'color'; brush.shape = 'brush'; brush.erase = false; putMask(cur.e.sel, true); }, { title: 'Remplir la sélection avec la couleur' }], ['magic', 'Coloriser', () => colorize(), { title: "L'IA colorise seulement la sélection" }], ['plus', 'Ajouter', () => pickTool(again, 'add'), { on: brush.join === 'add', title: 'Ajouter un morceau à la sélection' }], ['minus', 'Enlever', () => pickTool(again, 'cut'), { on: brush.join === 'cut', title: 'Enlever un morceau de la sélection' }], ['invert', 'Inverser', flipSel, { title: 'Sélectionner tout le reste' }], ['blur', 'Adoucir', () => { brush.join = ''; choose({ ...m, d: Uint8Array.from(K.grow(m.d, m.w, m.h, 0, Math.max(m.w, m.h) / 250)) }); }, { title: 'Rendre le bord plus doux, un peu plus à chaque clic' }], ['slide', 'Bouger le contour', () => pickTool('slide'), { on: brush.shape === 'slide', title: 'Déplacer seulement les pointillés' }])] : [])];
}
function putMask(id, whole) {
  const blank = brush.mode === 'adjust' && !brush.erase && !cur.e.strokes.some(q => !q.c && (q.z ?? 0) === brush.zone); if (blank && !changed(['zone'])) zone().exp = .6; if (blank && brush.shape === 'person') nameZone('Sujet');
  cur.e.strokes = [...cur.e.strokes, { m: id, r: .1, gr: 0, so: 0, o: brush.force / 100, ...(brush.erase ? { x: 1 } : {}), ...(brush.mode === 'color' ? { c: brush.color } : { z: brush.zone }), ...(whole ? {} : bound()), p: [0, 0, 1] }]; commit(); refresh(); if (brush.mode === 'adjust') flashZone(brush.zone);
}
async function brushSubject(at) { const m = await findSubject(at); if (m) { const { id, ok } = await K.keep(m); if (!ok) lost(); putMask(id); } }
const setSub = o => { cur.e.strokes = cur.e.strokes.map(q => (q.su ? { ...q, ...o } : q)); };

const brush = { way: 'ai', tol: 25, near: true, mode: 'adjust', erase: false, zone: 0, size: 90, soft: 70, force: 100, shape: 'brush', nib: 'brush', join: '', last: 'lasso', color: '#d8455b', show: false };
const tolerance = () => slider('', { def: ['Tolérance', 0, 100, 1, 25], get: () => brush.tol, set: v => { brush.tol = v; }, done: () => {}, redraw: () => {} });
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
  x.stroke(); const d = x.getImageData(0, 0, gw, gh).data; const m = K.get(cur.e.sel), only = m && holeIn(m), hole = Uint8Array.from({ length: gw * gh }, (_, i) => d[i * 4 + 3] > 100 && (!only || only[i])); if (!hole.includes(1)) { rub = null; paint(); return toast('Tu as peint hors de la sélection.'); } rubOut(hole);
}
async function rubOther() { const q = cur.e.heals.at(-1), hole = holeOf(q), was = cur.e.heals; cur.e.heals = was.slice(0, -1); if (q.ai) { brush.way = 'near'; return removeObject(hole); } brush.way = 'ai'; if (!await eraseAI(hole)) cur.e.heals = was; refresh(); }
function rubAgain() { // même trou, autre tirage
  const q = cur.e.heals.at(-1), hole = holeOf(q), seed = (q.seed ?? 1) + 1; if (q.ai) { brush.way = 'ai'; return rubOut(hole, seed); } cur.e.heals = cur.e.heals.slice(0, -1); removeObject(hole, seed);
}
let washKey = '';
async function washColors(e) { // recalcule les couleurs étendues si les traits ont changé
  const key = e.spread ? JSON.stringify([e.strokes.filter(q => q.c && !q.m), e.heals.length]) : ''; if (key === washKey) return; washKey = key;
  if (!e.spread || !e.strokes.some(q => q.c && !q.m)) { engine.setWash(null); return paint(); }
  const [w, h] = engine.size, s = Math.min(1, 480 / Math.max(w, h)), W = Math.max(1, Math.round(w * s)), Y = Math.max(1, Math.round(h * s));
  try { // chaque sélection s'étend à part, puis se fait rogner à sa forme
    const im = engine.region(whole({ heals: e.heals }), W, Y), all = el('canvas', { width: W, height: Y }), x = all.getContext('2d'), touches = e.strokes.filter(q => !q.m);
    for (const k of new Set(touches.filter(q => q.c).map(q => q.k))) {
      const d = await worker({ kind: 'spread', image: new ImageData(im.data.slice(), W, Y), extra: engine.marks(touches.filter(q => q.k === k), W, Y) }), c = el('canvas', { width: W, height: Y }), y = c.getContext('2d'), only = k && K.shape({ m: k }); if (washKey !== key) return;
      y.putImageData(new ImageData(d, W, Y), 0, 0); if (k) { y.globalCompositeOperation = 'destination-in'; only ? y.drawImage(only, 0, 0, W, Y) : y.clearRect(0, 0, W, Y); } x.drawImage(c, 0, 0);
    }
    engine.setWash(x.getImageData(0, 0, W, Y)); paint();
  } catch (err) { console.warn(err); washKey = ''; }
}
const isGray = () => { const d = probe(original(), 48).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); return t / (d.length / 4) < 14; };
const NATURE = { Peau: '#d8a27e', Ciel: '#79abdc', Feuillage: '#6d9848', Bois: '#8c623f', Eau: '#4d8ca6', Brique: '#b4573e', Cheveux: '#5c4130', Lèvres: '#c4616a' };
const ID = 35 / 45; // photo d'identité
// Réglages tout prêts pour un pinceau. On peint ensuite l'endroit.
const TOUCHES = { Dents: { sat: -55, exp: .35, temp: -12 }, Yeux: { exp: .45, con: 15, cla: 25, sat: 10 }, Peau: { cla: -45, con: -6, sh: 8 }, Cernes: { sh: 30, exp: .25, cla: -20 }, Lèvres: { sat: 28, con: 8 }, Cheveux: { cla: 28, con: 12, hi: 10 }, Ciel: { hi: -45, sat: 18, cla: 18, temp: -10, exp: -.25 }, Feuillage: { sat: 18, temp: 8, sh: 15 } };
const zone = () => cur.e.zones[brush.zone] ?? cur.e.zones[brush.zone = 0];
const INKS = ['#ffffff', '#111111', '#d8455b', '#f0803c', '#f2d14b', '#5bb562', '#3f8fd0', '#8f6bd8', '#e58ab8', '#8a5a3c'];
const HUES = `linear-gradient(90deg,${Array.from({ length: 13 }, (_, i) => `oklch(.7 .14 ${i * 30})`)})`;
const PANELS = {
  magic: () => {
    const s = subject(), b = s && back(), fond = cur.e.layers.find(l => l.bg && l.bh), zs = (z, k, t) => slider('', { def: [t ?? ZONE[k][0], ...ZONE[k].slice(1)], get: () => z[k], set: v => { z[k] = v; } });
    const edge = (k, name, min, max, dflt, text) => slider('', { def: [name, min, max, 1, dflt], text, get: () => subject()?.[k] ?? 0, set: v => { setSub({ [k]: v }); flash = subZones()[0]; }, done: () => { flash = -1; commit(); paint(); } });
    return [h2('Magie'), hint("Ces outils travaillent à ta place, sur ton appareil. Tout reste modifiable, « Annuler » marche partout."),
      tools(['person', s ? 'Tout le sujet' : 'Isoler le sujet', () => isolate()], ['cloud', 'Isoler le ciel', pickSky, { title: 'Régler le ciel à part, sans IA à télécharger' }], ['blur', 'Flouter le fond', () => backdrop('blur'), { on: !!b?.flo }], ['erase', 'Effacer un objet', () => ACTIONS.heal[1]()], ['eye', 'Yeux rouges', () => { picking = picking === 'eye' ? false : 'eye'; refresh(); }, { on: picking === 'eye', title: 'Corriger les yeux rougis par le flash' }], ['palette', 'Coloriser', () => colorize(undefined, ''), { title: 'Coloriser une photo noir et blanc' }],
        ['behind', 'Texte derrière', async () => { if (await needSubject()) { goTab('layers'); addText({ bh: true, s: .16 }); } }, { title: 'Glisser un texte derrière le sujet' }], ['magic', 'Retouche auto', () => auto(true, true)], ['crop', 'Cadrage auto', () => { goTab('crop'); autoFrame(); }], ['level', 'Horizon', level, { title: "Redresser l'horizon" }], ['build', 'Immeubles', upright, { title: 'Redresser les immeubles' }], ['big', 'Agrandir ×2', () => { $('#export').click(); opt = { ...opt, ...PLAIN, goal: 'big', ...GOALS.big[2] }; exportPanel(); }], ['montage', 'Montage', () => openNew('mont')], ['film', 'Vidéo', () => openFilm(), { title: 'Faire une vidéo avec cette photo' }]),
      ...(picking === 'eye' ? [el('p', { className: 'hint', textContent: 'Touche le milieu de chaque œil rouge.' })] : []),
      ...(cur.e.strokes.some(q => q.ai) ? [h2('Couleurs posées'), tools(['image', "D'après un modèle", () => $('#modelFile').click(), { title: 'Reprendre les couleurs d\'une autre image. Avec la même en couleur, elles reviennent à l\'identique' }], ['magic', "Demander à l'IA", () => colorize('ia'), { title: "L'IA imagine les couleurs" }], ['reset', "Traces de l'image", () => (R.traces(plainPic(1024)) ? colorize() : toast("Cette image n'a gardé aucune trace de couleur.")), { title: "Retrouver les couleurs dans ce qu'il en reste" }]), slider('bInt', { text: 'Baisse si les couleurs sont trop fortes, monte si elles sont timides.' }), tools(['brush', 'Corriger une couleur', () => { brush.mode = 'color'; brush.shape = 'brush'; brush.erase = false; goTab('brush'); }], ['trash', 'Retirer les couleurs', () => { cur.e.strokes = cur.e.strokes.filter(q => !q.ai); commit(); refresh(); }, { danger: true }])] : []),
      h2('Le sujet'), tools(['person', s ? 'En choisir un autre' : 'Toucher le sujet', () => { picking = picking === 'subject' ? false : 'subject'; refresh(); }, { on: picking === 'subject' }], ...(s ? [['plus', 'En ajouter un', () => { picking = picking === 'more' ? false : 'more'; refresh(); }, { on: picking === 'more' }], ['brush', 'Retoucher le bord', () => { brush.zone = subZones()[0]; brush.mode = 'adjust'; brush.shape = 'brush'; brush.erase = false; brush.show = true; goTab('brush'); }], ['trash', 'Tout retirer', dropSubject, { danger: true, title: 'Retirer le détourage et ses effets' }]] : [])),
      ...(['subject', 'more'].includes(picking) ? [el('p', { className: 'hint', textContent: 'Touche la personne, l\'animal ou l\'objet sur la photo.' })] : []),
      ...(s ? [edge('gr', 'Marge', -40, 40, 0, 'Vers la droite, la sélection déborde du sujet. Vers la gauche, elle se resserre.'), edge('so', 'Douceur du bord', 0, 40, 1, 'Fond le bord dans la photo.'),
        h2('Arrière-plan'), tools(...Object.entries(BACKS).map(([k, [i, t, o]]) => [i, t, () => backdrop(k), { on: Object.entries(o).every(([q, v]) => b[q] && Math.sign(b[q]) === Math.sign(v)) }]), ['bucket', 'Couleur', () => newBack({ c: '#f2d14b' }), { on: !!fond && fond.t === 'rect' && !fond.c2 }], ['grad', 'Dégradé', () => newBack({ c: '#8ec5fc', c2: '#e0c3fc', ga: 60 }), { on: !!fond?.c2 }], ['image', 'Une image', () => { backImage = true; $('#layerFile').click(); }]),
        ...(fond?.t === 'rect' ? fond.c2 ? gradient('fond', fond) : [colorPick({ id: 'fond', value: fond.c, live: c => { fond.c = c; paint(); }, done: c => { fond.c = c; commit(); refresh(); } })] : []),
        ...['flo', 'exp', 'sat', 'temp', 'fad'].map(k => zs(b, k)), more('fondplus', 'Tous les réglages du fond', ...['con', 'hi', 'sh', 'cla'].map(k => zs(b, k))),
        h2('Sur le sujet'), ...(front() ? ['exp', 'con', 'sat', 'temp', 'cla', 'flo'].map(k => zs(front(), k)) : [tools(['light', 'Régler le sujet', () => { if (frontZone()) { front().exp = .3; commit(); refresh(); } }])]),
        h2('En faire autre chose'), tools(['layers', 'Copier en calque', () => subjectLayer()], ['smile', 'Autocollant', () => makeSticker(), { title: 'Le sujet avec un bord blanc, dans un calque' }], ['save', 'Autocollant PNG', () => makeSticker(true), { title: "Enregistrer l'autocollant, fond transparent" }], ['mask', 'Double exposition', () => { backImage = 'in'; $('#layerFile').click(); }, { title: 'Une autre photo apparaît dans la silhouette du sujet' }], ['save', 'Image détourée', async () => { const q = await cutout(); if (q) save([q.file]); }, { title: 'Enregistrer le sujet seul, fond transparent (PNG)' }], ['whole', 'Cadrer dessus', frameSubject], ['erase', 'Effacer le sujet', eraseSubject, { danger: true, title: 'Faire disparaître le sujet de la photo' }])] : [])];
  },
  styles: () => {
    const mine = store.get('presets', {}), others = photos.filter(p => p !== cur);
    return [h2(tabName('styles')), hint('Un style règle tout d\'un coup. Touche une tranche, dose-le, puis ajuste dans les autres onglets. Touche-la encore pour l\'enlever.'),
      el('div', { className: 'chips moods' }, ...Object.keys(MOODS).map(m => btn(m, () => { mood = m; refresh(); }, { attrs: { 'aria-pressed': m === mood } }))),
      el('div', { className: 'strip' }, ...[['Aucun', {}], ...Object.entries(MOODS[mood])].map(([n, e]) => el('div', {}, tile(n, e)))),
      ...(dose ? [slider('', { def: [tr`Dosage : ${I.t(dose.name)}`, 0, 100, 1, 100], get: () => dose.t, done: () => { const d = dose; commit(); dose = d; },
        set: t => { dose.t = t; cur.e = { ...cur.e, ...T.blend(dose.base, dose.target, t / 100) }; } })] : []),
      tools(['dice', 'Surprends-moi', surprise, { title: 'Six mélanges de styles, tirés au hasard' }]), ...(lucky.length ? [el('div', { className: 'strip' }, ...lucky.map(([n, e]) => el('div', {}, tile(n, e))))] : []),
      h2('Mes styles'),
      el('div', { className: 'strip' }, ...Object.entries(mine).map(([n, e]) => el('div', {}, tile(n, e),
        btn('×', async () => { if (await ask('Supprimer ce style ?', tr`« ${n} » sera effacé de cet appareil.`, 'Supprimer', true)) { const { [n]: _, ...rest } = store.get('presets', {}); store.set('presets', rest); refresh(); } }, { className: 'del danger', attrs: { 'aria-label': tr`Supprimer ${n}` } })))),
      tools(['save', 'Enregistrer ce style', async () => {
        const n = await askText('Nom du style', '', 'Enregistrer'); if (!n) return;
        const now = store.get('presets', {});
        if (Object.hasOwn(now, n) && !await ask(tr`Remplacer « ${n} » ?`, '', 'Remplacer')) return;
        if (store.set('presets', { ...now, [n]: look(cur.e) })) refresh();
      }], ['share', 'Partager par lien', shareLook], ['open', 'Importer', () => $('#lookFile').click(), { title: 'Importer (Lightroom, .cube…)' }]), ...(cur.e.lut ? [slider('lutAmt'), row(btn('Retirer le filtre', () => resetKeys(['lut', 'lutAmt'])))] : []),
      h2('Versions de cette photo'), hint('Garde plusieurs essais de la même photo et passe de l\'un à l\'autre.'), tools(['plus', 'Garder cette version', () => { const v = store.get('v:' + cur.key, []); if (store.set('v:' + cur.key, [...v, { n: 'Version ' + ((+v.at(-1)?.n.match(/\d+/) || 0) + 1), e: cur.e }])) refresh(); }]), row(...store.get('v:' + cur.key, []).flatMap((v, i, a) => [btn(I.raw(v.n), () => { morphFrom(cur.e); cur.e = complete(v.e); commit(); H.load(cur.e.heals).then(() => refresh()); }, { attrs: { 'aria-pressed': JSON.stringify(complete(v.e)) === snap(cur) } }), el('button', { className: 'danger ghost', title: tr`Supprimer ${v.n}`, onclick: () => { store.set('v:' + cur.key, a.filter((_, j) => j !== i)); refresh(); }, attrs: { 'aria-label': tr`Supprimer ${v.n}` } }, icon('shut'))])),
      h2("Copier l'ambiance d'une image"),
      el('p', { className: 'hint help', textContent: 'Une affiche, un film, une autre photo\u00a0: les curseurs se règlent pour s\'en rapprocher.' }),
      tools(['image', 'Choisir une image', () => $('#moodFile').click()]),
      ...(others.length ? [el('div', { className: 'strip short' }, ...others.slice(0, 12).map(p => {
        const c = el('canvas', { width: p.thumb.width, height: 120 }); c.getContext('2d').drawImage(p.thumb, 0, 0);
        return el('button', { className: 'look', title: p.file.name, onclick: () => matchTo(p.thumb, p.file.name) }, c);
      }))] : []),
      h2('Copier vers d\'autres photos'), tools(['copy', 'Copier', copy], ['paste', 'Coller', paste, { off: !clipboard }],
        ['montage', tr`Appliquer aux ${photos.length} photos`, () => {
          for (const p of others) setLook(look(cur.e), p);
          toast('Réglages appliqués partout, sauf cadrage et pinceau. Annulable photo par photo.');
        }, { off: !others.length }])];
  },
  light: () => [h2('Lumière', TABS.light[1]), hint('« Retouche auto » donne une bonne base : la lumière, puis les couleurs.'), tools(['magic', 'Retouche auto', () => auto(true, true)], ['light', 'Lumière', () => auto(true), { title: 'Lumière auto' }], ['color', 'Couleurs', () => auto(false, true), { title: 'Couleurs auto' }]),
    ...all('exp', 'con', 'hi', 'sh', 'wh', 'bl'), h2('Courbe', ['curve']), ...curveEditor()],
  color: () => [h2('Couleur', TABS.color[1]), ...whiteBalance(), ...all('vib', 'sat'), h2('Une couleur à la fois', band_('h', 's', 'l')), ...mixer(), h2('Couleur précise', ['points']), ...precise(), ...grading(),
    h2('Palette de la photo'), hint('Les couleurs dominantes. Touche-en une pour copier son code.'), el('div', { className: 'colors' }, ...T.palette(probe(cur.e, 64), 6).map(c =>
      btn('', () => navigator.clipboard.writeText(c).then(() => toast(tr`${c} copié.`), () => toast(c)), { title: tr`Copier ${c}`, attrs: { 'aria-label': tr`Copier ${c}`, style: `--c:${c}` } })))],
  all: () => { // tous les réglages dans une colonne, sections repliables
    const fold = (name, keys, ...k) => el('details', { className: 'fold', open: folds[name] ?? false, ontoggle: ev => { folds[name] = ev.target.open; } }, el('summary', {}, name, el('i', { data: { keys: keys.join(' ') } })), el('div', { className: 'foldBody' }, ...k));
    return [h2('Réglages', TABS.all[1]), fold('Réglages de base', [...TABS.light[1].slice(0, 6), 'temp', 'tint', 'tex', 'cla', 'deh', 'vib', 'sat'], row(btn('Retouche auto', () => auto(true, true)), btn('Noir et blanc', mono, { attrs: { 'aria-pressed': cur.e.sat === -100 } })), ...whiteBalance(), ...all('exp', 'con', 'hi', 'sh', 'wh', 'bl'), h2('Présence'), ...all('tex', 'cla', 'deh', 'vib', 'sat')),
      fold('Courbe', ['curve'], ...curveEditor()), fold('Mélangeur de couleurs', band_('h', 's', 'l'), ...mixer()), fold('Couleur précise', ['points'], ...precise()), fold('Colorisation', GRADE, ...grading()), fold('Détail', DETAIL, ...PANELS.detail()), fold('Effets', TABS.fx[1].filter(k => !DETAIL.includes(k)), ...PANELS.fx().slice(1, -PANELS.detail().length))];
  },
  layers: () => {
    const list = cur.e.layers, l = list[sel], [ow, oh] = frame(), big = Math.max(ow, oh), put = o => { Object.assign(cur.e.layers[sel], o); commit(); refresh(); };
    const sl = (k, name, min, max, step, dflt, unit = 1, text) => slider('', { def: [name, min, max, step, dflt], text, get: () => (cur.e.layers[sel]?.[k] ?? dflt / unit) * unit, set: v => { cur.e.layers[sel][k] = v / unit; } });
    const flip = (k, v = true) => () => put({ [k]: l[k] ? undefined : v }), on = k => ({ on: !!l[k] }), ink = (id, k) => colorPick({ id, value: l[k], live: c => { l[k] = c; paint(); }, done: c => put({ [k]: c }), pip: () => { picking = picking === 'layer' ? false : 'layer'; pickKey = k; refresh(); } });
    const pics = list.filter(q => q.t === 'img' && !q.bh), others = photos.filter(p => p !== cur), text = l?.t === 'text', img = l?.t === 'img', shape = l && !text && !img;
    const label = layerName, below = l ? L.low(list, sel) - 1 : -1, under = below >= 0 && list[below].g === l.g ? L.low(list, below) : -1, dirs = list.filter(q => q.t === 'dir' && !L.block(list, sel).includes(q));
    const inFolder = () => (dirs.length || l.g ? el('label', { className: 'pickone' }, 'Dossier', el('select', { onchange: ev => { const d = list.findIndex(q => q.id === ev.target.value && q.t === 'dir'); cur.e.layers = L.put(list, sel, d < 0 ? {} : { into: d }); sel = cur.e.layers.indexOf(l); commit(); refresh(); } }, el('option', { value: '', textContent: 'Aucun' }), ...dirs.map(q => el('option', { value: q.id, textContent: label(q), selected: q.id === l.g })))) : '');
    const boxOf = () => L.measure($('#over').getContext('2d'), l, big), box = l && !l.bg && boxOf(), c = cur.e.crop;
    const px = (name, get, set) => { const n = el('input', { type: 'number', value: Math.round(get()), onchange: ev => { set(+ev.target.value || 0); commit(); refresh(); }, onkeydown: ev => { if (ev.key === 'Enter') n.blur(); } }); return el('label', {}, name, n); };
    const resize = k => (l.s = M.clamp(l.s * k, .005, 4), l.s2 && (l.s2 = M.clamp(l.s2 * k, .002, 4)));
    const align = (ax, v) => () => { const h = box[ax] / 2 / (ax ? oh : ow), [m, z] = ax ? [c.cy, c.h] : [c.cx, c.w]; put({ [ax ? 'y' : 'x']: m + v * (z / 2 - h) }); };
    return [h2(tabName('layers'), ['layers']), !list.length ? hint("Aucun calque pour l'instant. Pose un texte, une image ou une forme par-dessus : ta photo n'est jamais abîmée.", '') : hint('Glisse un calque sur la photo pour le déplacer, tire le rond violet pour l\'agrandir et le tourner. Ici, tire la poignée pour changer l\'ordre.'),
      tools(['type', 'Texte', () => addText()], ['image', 'Image', () => $('#layerFile').click()], ['shape', 'Forme', () => addLayer({ t: 'rect', s: .3, s2: .2, c: '#8f6bd8' })], ['qr', 'QR code', openQr, { title: 'Un lien ou un texte à scanner avec un téléphone' }], ['folder', 'Dossier', newFolder], ['grad', 'Dégradé', () => { const plain = cur.key.startsWith('e:new-'), o = { t: 'rect', bg: true, x: 0, y: 0, a: 0, o: 100, s: 1, s2: 1, c: '#8ec5fc', c2: '#e0c3fc', ga: 60, ...(subject() ? { bh: true } : plain ? {} : { bm: 'soft-light' }) }; list.unshift(o); sel = 0; commit(); refresh(); if (!plain && !o.bh) toast('Dégradé posé en filtre coloré. « Mélange » change son effet.'); }, { title: 'Dégradé de fond' }]),
      ...(others.length ? [more('mine', 'Ajouter une photo ouverte', el('div', { className: 'strip short' }, ...others.slice(0, 24).map(p => { const k = el('canvas', { width: p.thumb.width, height: 120 }); k.getContext('2d').drawImage(p.thumb, 0, 0); return el('button', { className: 'look', title: p.file.name, onclick: () => photoLayer(p) }, k); })))] : []),
      ...(pics.length > 1 ? [more('mont', 'Montage', ...(() => { const size = M.cropSize(cur.e.crop, ...engine.size); return arranger(() => cur.e.layers.filter(q => q.t === 'img' && !q.bh).map(q => ({ ar: q.w / q.h, im: L.picture(q.id) })), ...size, perm => { place_(cur.e, ...size, perm); commit(); refresh(); }, end => { place_(cur.e, ...size); end ? commit() : paint(); }); })())] : []),
      ...(list.length ? [stack(L.rows(list).map(({ l: q, i, up }) => ({ on: i === sel, name: I.raw(label(q)), icon: q.bg ? 'grad' : { text: 'type', img: 'image', dir: 'folder' }[q.t] ?? 'shape', c: ['img', 'dir'].includes(q.t) ? '' : q.c2 ? strip(q) : q.c, off: q.off, lk: q.lk, i, pic: q.t === 'dir' ? undefined : peek(q), depth: up.length, dir: q.t === 'dir', shut: q.cl, edit: i === naming })), { pick: i => { sel = i; naming = -1; refresh(); }, move: moveLayer, rename: i => { sel = i; nameIt(); }, name: (i, t) => { if (naming < 0) return; naming = -1; const q = list[i]; if (q && t !== label(q)) { if (t) q.nm = t.slice(0, 60); else delete q.nm; commit(); } whenUp(refresh); }, fold: i => { const q = list[i]; if (q.cl) delete q.cl; else { q.cl = true; if (sel !== i && L.block(list, i).includes(list[sel])) sel = i; } commit(); refresh(); }, eye: i => { list[i].off = !list[i].off; commit(); refresh(); }, lock: i => { const q = list[i]; q.lk ? delete q.lk : q.lk = true; commit(); refresh(); }, drop: i => { sel = i; dropLayer(); } })] : []),
      ...(l?.t === 'dir' ? [tools(['pen', 'Renommer', nameIt], ['copy', 'Dupliquer', () => double()], ['merge', 'Fusionner', () => fuse(L.low(list, sel), sel), { title: 'Faire une seule image de tout le dossier' }], ['up', 'Défaire', openFolder, { title: 'Enlever le dossier, garder son contenu' }]), sl('o', 'Opacité', 0, 100, 1, 100), inFolder()] : []),
      ...(l && l.t !== 'dir' && !home ? [tools(['brush', 'Colorier', () => { brush.mode = 'color'; brush.shape = 'brush'; brush.erase = false; openLayer(sel, 'brush'); }, { title: 'Peindre sur ce calque seulement' }], ['fx', 'Effets', () => openLayer(sel, 'fx'), { title: 'Lumière, couleurs, styles et effets sur ce calque seulement' }], ...(l.src ? [['trash', 'Enlever les retouches', plainLayer, { danger: true, title: 'Enlever la peinture et les effets de ce calque' }]] : []))] : []),
      ...(l && l.t !== 'dir' ? [tools(['copy', 'Dupliquer', () => double()], ['behind', 'Derrière', async () => { const q = l; if (q.bh || await needSubject()) { q.bh ? delete q.bh : q.bh = true; delete q.in; commit(); refresh(); } }, { ...on('bh'), title: 'Glisser derrière le sujet' }], ['mask', 'Dedans', async () => { const q = l; if (q.in || await needSubject()) { q.in ? delete q.in : q.in = true; delete q.bh; commit(); refresh(); } }, { ...on('in'), title: 'Montrer seulement dans la silhouette du sujet' }], ...(l.bg ? [] : [['rotR', 'Tourner', () => put({ a: ((l.a + 90 + 540) % 360) - 180 }), { title: "Tourner d'un quart de tour" }]]), ...(img ? [['flipH', 'Miroir', flip('mx'), on('mx')], ['flipV', 'Renverser', flip('my'), on('my')]] : [])),
        ...(text ? [el('textarea', { id: 'words', rows: 2, value: l.text, oninput: ev => { l.text = ev.target.value.slice(0, 2000); paint(); }, onchange: () => { commit(); refresh(); }, attrs: { 'aria-label': 'Texte' } }),
          el('div', { className: 'chips' }, ...Object.entries(L.FONTS).map(([n, f]) => btn(n, () => put({ f: n }), { attrs: { 'aria-pressed': l.f === n, style: `font-family:${f.replaceAll('"', "'")}` } })), ...[...L.fonts].map(([id, n]) => btn(I.raw(n), () => put({ f: 'p:' + id }), { title: I.raw(n), attrs: { 'aria-pressed': l.f === 'p:' + id, style: `font-family:'vf-${id}'` } }))),
          tools(['plus', 'Ajouter une police', () => $('#fontFile').click(), { title: 'Fichier .ttf, .otf ou .woff' }], ...(L.fonts.has(l.f?.slice(2)) ? [['trash', 'Retirer cette police', () => dropFont(l.f.slice(2)), { danger: true }]] : [])),
          tools(['bold', 'Gras', flip('b'), on('b')], ['ital', 'Italique', flip('it'), on('it')], ...[['alL', 'Gauche', 'left'], ['alC', 'Centre', 'center'], ['alR', 'Droite', 'right']].map(([i, t, k]) => [i, t, () => put({ al: k }), { on: (l.al ?? 'center') === k }])), sl('s', 'Taille', 1, 60, .5, 8, 100)]
          : img ? [sl('s', 'Taille', 1, 200, 1, 50, 100)] : l.bg ? [] : [el('div', { className: 'chips' }, ...Object.entries(L.SHAPES).map(([k, t]) => btn(t, () => put({ t: k, ...(k === 'line' ? { s2: .012 } : l.t === 'line' ? { s2: .2 } : {}) }), { attrs: { 'aria-pressed': l.t === k } }))), sl('s', 'Largeur', 1, 200, 1, 30, 100), sl('s2', l.t === 'line' ? 'Épaisseur' : 'Hauteur', .2, 200, .2, 20, 100), ...(l.t === 'rect' ? [sl('rd', 'Coins ronds', 0, 100, 1, 0)] : [])]),
        ...(img ? [more('cut', 'Couper et arrondir', row(...[['Entière', 0], ['1:1', 1], ['4:5', .8], ['3:2', 1.5], ['16:9', 16 / 9]].map(([t, v]) => btn(t, () => put({ ar: v || undefined }), { attrs: { 'aria-pressed': v ? Math.abs((l.ar ?? 0) - v) < .001 : !l.ar } }))), sl('rd', 'Coins ronds', 0, 100, 1, 0), ...(l.ar ? [sl('px', 'Partie montrée, gauche / droite', 0, 100, 1, 50), sl('py', 'Partie montrée, haut / bas', 0, 100, 1, 50)] : []))]
          : [more('col', 'Couleur', ...(l.c2 ? gradient('col1', l, () => { picking = picking === 'layer' ? false : 'layer'; pickKey = 'gs'; refresh(); }) : [ink('col1', 'c')]), tools(['grad', l.c2 ? 'Couleur unie' : 'Dégradé', () => put(l.c2 ? { c2: undefined, gr: undefined, gs: undefined, gz: undefined, gd: undefined, gx: undefined, gy: undefined } : { c2: C.matching(l.c)[1], ga: 90 })], ...(l.bg ? [] : [['whole', 'Sans remplir', () => put(l.nf ? { nf: undefined } : { nf: true, ...(text ? { out: l.out ?? l.c } : { st: l.st ?? l.c }) }), { ...on('nf'), title: 'Garder seulement le contour' }]])))]),
        ...(l.bg ? [] : [more('edge', img ? 'Bordure' : 'Contour', ...(k => [tools(['whole', l[k] ? 'Enlever' : 'Ajouter', () => put(l[k] ? { [k]: undefined, nf: undefined } : { [k]: img ? '#ffffff' : l.c === '#111111' ? '#ffffff' : '#111111' }), { on: !!l[k] }], ...(img && l.bd ? [['image', 'Polaroïd', flip('pola'), on('pola')]] : [])), ...(l[k] ? [ink('edgec', k), ...(text ? [] : [img ? sl('bw', 'Épaisseur', 0, 30, .5, 4.5) : sl('sw', 'Épaisseur', 0, 60, 1, 6)])] : [])])(img ? 'bd' : text ? 'out' : 'st'), ...(text ? [tools(['shape', 'Bandeau', flip('bx', '#000000'), { ...on('bx'), title: 'Fond coloré derrière le texte' }]), ...(l.bx ? [ink('bx', 'bx')] : [])] : [])),
          ...(img ? [] : [more('deep', text ? '3D et lettrage' : 'Relief 3D', ...(text ? [el('div', { className: 'chips' }, ...Object.entries(L.LETTERS).map(([n, o]) => btn(n, () => put({ ...Object.fromEntries(L.WEAR.map(k => [k, undefined])), ...o }))))] : []),
            sl('d3', 'Profondeur', 0, 100, 1, 0), ...(l.d3 ? [sl('da', 'Direction du relief', 0, 360, 5, 45), more('dc', 'Couleur des côtés', colorPick({ id: 'dcw', value: L.side(l), live: c => { l.dc = c; paint(); }, done: c => put({ dc: c }) }))] : []), sl('kx', 'Pencher', -60, 60, 1, 0), sl('ky', 'Incliner', -60, 60, 1, 0), ...(text ? [sl('cv', 'Courber', -100, 100, 1, 0), sl('ls', 'Écarter les lettres', -20, 200, 1, 0)] : []))]),
          more('shadow', 'Ombre', tools(['behind', l.sh ? 'Enlever' : 'Ajouter', () => put(l.sh ? { sh: undefined } : { sh: true, sb: l.sb ?? 30, so: l.so ?? 60, sd: l.sd ?? 20 }), on('sh')]), ...(l.sh ? [sl('sb', 'Taille', 0, 100, 1, 30, 1, 'Petite : ombre nette et proche. Grande : large et douce.'), sl('sd', 'Distance', 0, 100, 1, 0), sl('so', 'Force', 0, 100, 1, 67), more('shc', "Couleur de l'ombre", colorWheel(l.sc ?? '#000000', v => { l.sc = v; paint(); }, () => commit()))] : [])),
          more('place', 'Position et taille exactes', el('div', { className: 'nums four' }, px('X', () => ((l.x - c.cx) / c.w + .5) * c.w * ow - box[0] / 2, v => { l.x = ((v + box[0] / 2) / ow - c.w / 2) + c.cx; }), px('Y', () => ((l.y - c.cy) / c.h + .5) * c.h * oh - box[1] / 2, v => { l.y = ((v + box[1] / 2) / oh - c.h / 2) + c.cy; }), px('Largeur', () => box[0], v => { if (v > 0) shape ? l.s = M.clamp(v / big, .005, 4) : resize(v / box[0]); }), px('Hauteur', () => box[1], v => { if (v > 0) shape ? l.s2 = M.clamp(v / big, .002, 4) : resize(v / box[1]); })), hint('En pixels de la photo, depuis le coin en haut à gauche.'),
            tools(['alL', 'À gauche', align(0, -1)], ['alC', 'Au milieu', align(0, 0), { title: 'Centrer en largeur' }], ['alR', 'À droite', align(0, 1)], ['alT', 'En haut', align(1, -1)], ['alM', 'À mi-hauteur', align(1, 0), { title: 'Centrer en hauteur' }], ['alB', 'En bas', align(1, 1)]), sl('a', 'Angle', -180, 180, .5, 0))]),
        more('sort', 'Ranger et fusionner', inFolder(), tools(['pen', 'Renommer', nameIt], ['merge', 'Fusionner avec celui du dessous', () => fuse(under, sel), { off: under < 0 }], ['layers', 'Tout fusionner', () => fuse(0, list.length - 1), { off: list.length < 2 }])),
        more('mix', 'Opacité et mélange', sl('o', 'Opacité', 0, 100, 1, 100), el('label', { className: 'pickone' }, 'Mélange', el('select', { onchange: ev => put({ bm: ev.target.value || undefined }) }, ...Object.entries(L.MODES).map(([k, t]) => el('option', { value: k, textContent: t, selected: (l.bm ?? '') === k })))))] : [])];
  },
  fx: () => [h2('Effets', TABS.fx[1]), ...all('tex', 'cla', 'deh'), lazy('arts', cur.e.art ? tr`Effet d'artiste : ${I.t(ARTS[cur.e.art][0])}` : "Effets d'artiste", () => [
    el('div', { className: 'strip' }, ...[['', ['Aucun']], ...Object.entries(ARTS)].map(([k, [n]]) => el('button', { className: 'look', title: n, onclick: () => setArt(k), attrs: { 'aria-pressed': (cur.e.art || '') === k } }, soon('a:' + k, { ...cur.e, art: k, artOn: '', artAmt: 100, ...(k === 'glass' ? { artSize: 100 } : {}) }, 150), el('span', { textContent: n })))),
    ...(cur.e.art ? [slider('artAmt'), ...(ARTS[cur.e.art][1] ? [slider('artSize')] : []), seg(...[['', 'Partout'], ['back', 'Derrière le sujet'], ['front', 'Sur le sujet']].map(([k, t]) => btn(t, async () => { if (k && !await needSubject()) return; cur.e.artOn = k; commit(); refresh(); }, { attrs: { 'aria-pressed': (cur.e.artOn || '') === k } })))] : [])]),
    lazy('airs', 'Ambiance : neige, pluie, lumière…', () => [hint('Se pose dans un calque : choisis ensuite là-bas son opacité, ou de la glisser derrière le sujet.'), el('div', { className: 'goals plans' }, ...Object.entries(AIRS).map(([k, n]) => el('button', { onclick: () => setAir(k), attrs: { 'aria-pressed': cur.e.layers.some(l => l.nm === I.t(n)) } }, airIcon(k), n)))]),
    h2('Vignettage', ['vig', 'vigMid', 'vigFea']), ...all('vig', 'vigMid', 'vigFea'), h2('Grain', ['gra', 'graSize']), ...all('gra', 'graSize'), ...PANELS.detail()],
  detail: () => [h2('Netteté et bruit', ['sha', 'nrL', 'nrC']), tools(['big', view.fit ? 'Voir à 100 %' : 'Revoir en entier', () => { toggleZoom(); refresh(); }]), el('p', { className: 'hint', textContent: 'Ces réglages se jugent à 100 %.' }), ...all('sha', 'nrL', 'nrC'), h2('Objectif', ['dist', 'caR', 'caB']), ...all('dist', 'caR', 'caB')],
  brush: () => {
    const mode = (m, t) => btn(t, () => { if (m === 'select') pickMode(); else brush.mode = m; picking = false; refresh(); }, { attrs: { 'aria-pressed': brush.mode === m } });
    const own = (k, name, min = 0, max = 100) => slider('', { def: [name, min, max, 1, { size: 90, soft: 70, force: 100, tol: 25 }[k]], get: () => brush[k], set: v => { brush[k] = v; }, done: () => {}, redraw: () => {} });
    const ink = c => btn('', () => { brush.color = c; refresh(); }, { title: c, attrs: { 'aria-label': tr`Couleur ${c}`, 'aria-pressed': c === brush.color, style: `--c:${c}` } });
    const about = { adjust: 'Peins une zone, puis règle-la plus bas. Ajoute une zone pour des réglages différents ailleurs.', color: cur.e.spread ? 'Une petite touche par matière suffit : la couleur s\'arrête aux contours.' : 'Choisis une couleur et peins. Chaque trait garde la sienne.' }[brush.mode];
    const zones = cur.e.zones;
    const modes = seg(mode('select', 'Sélection'), mode('adjust', 'Régler'), mode('color', 'Colorer'), mode('heal', 'Effacer'));
    const last = cur.e.heals.at(-1), stop = rubbing || thinking || !last, shapes = (k, i, t, title) => [i, t, () => { brush.shape = k; brush.erase = false; refresh(); }, { on: brush.shape === k && !brush.erase, title: title ?? t }], fill = brush.mode === 'color', cov = ['hide', 'black'].includes(brush.way);
    if (brush.mode === 'select') return [h2(tabName('brush'), TABS.brush[1]), modes, ...selectPanel()];
    if (brush.mode === 'heal') return [h2(tabName('brush'), TABS.brush[1]), modes, hint(cov ? "Passe sur un visage, une plaque ou une adresse, puis lâche." : "Passe sur l'objet à faire disparaître, en débordant un peu, puis lâche."),
      seg(...[['ai', "Avec l'IA"], ['near', 'Recopier autour'], ['hide', 'Cacher']].map(([k, t]) => btn(t, () => { brush.way = k; refresh(); }, { attrs: { 'aria-pressed': k === (cov ? 'hide' : brush.way) } }))), ...(cov ? [el('div', { className: 'chips' }, ...[['hide', 'Gros carrés'], ['black', 'Noir']].map(([k, t]) => btn(t, () => { brush.way = k; refresh(); }, { attrs: { 'aria-pressed': brush.way === k } })))] : []), hint(cov ? "Pour du texte ou un numéro, prends « Noir » : c'est le plus sûr. L'image exportée ne contient plus ce qu'il y a dessous, mais un fichier .virage garde ta photo d'origine." : brush.way === 'ai' ? "L'IA invente ce qu'il y avait derrière. Le mieux pour un passant, un fil, un objet." : "Reprend la matière voisine. Le mieux pour un ciel, du sable, un mur, de l'herbe.", cov ? '' : 'help'),
      own('size', 'Taille', 6, 300), selectBox(), tools(...(cov || last?.cov ? [] : [['turn', 'Autre résultat', rubAgain, { off: stop }], ['magic', 'Autre méthode', rubOther, { off: stop }]]), ['undo', 'Remettre le dernier', () => { cur.e.heals = cur.e.heals.slice(0, -1); commit(); refresh(); }, { off: stop }], ['trash', 'Tout remettre', () => resetKeys(['heals']), { off: stop || cur.e.heals.length < 2, danger: true }])];
    return [h2(tabName('brush'), TABS.brush[1]), modes,
      ...(fill ? [] : [el('div', { className: 'chips' }, ...zones.map((_, i) => btn(zoneName(i), () => { brush.zone = i; refresh(); flashZone(i); }, { className: zones[i].off ? 'off' : '', ondblclick: () => renameZone(i), attrs: { 'aria-pressed': i === brush.zone } })),
        btn('+', () => { zones.push(newZone()); brush.zone = zones.length - 1; brush.erase = false; commit(); refresh(); }, { disabled: zones.length >= 6, title: zones.length >= 6 ? 'Six zones au maximum' : 'Ajouter une zone', attrs: { 'aria-label': 'Ajouter une zone' } }), el('button', { title: 'Renommer la zone', onclick: () => renameZone(brush.zone), attrs: { 'aria-label': 'Renommer la zone' } }, icon('pen')))]),
      tools(shapes('brush', 'brush', 'Pinceau'), ...(fill ? [] : [shapes('person', 'person', 'Sujet', 'Toucher une personne ou un objet')]), fill ? shapes('fill', 'bucket', 'Seau', 'Remplir ce qui a la même couleur') : shapes('fill', 'wand', 'Baguette', 'Baguette magique : prendre ce qui a la même couleur'), shapes('line', 'grad', 'Dégradé'), shapes('disc', 'circle', 'Cercle'), ['erase', 'Gomme', () => { brush.erase = !brush.erase; if (!['brush', 'fill'].includes(brush.shape)) brush.shape = 'brush'; refresh(); }, { on: brush.erase }]),
      hint({ line: "Glisse sur la photo : l'effet est plein au départ et s'efface à l'arrivée. Pratique pour un ciel. ", disc: 'Glisse depuis le centre du sujet : le cercle grandit avec ton geste. ', brush: about, fill: fill ? 'Touche une zone : tout ce qui a la même couleur se remplit.' : 'Touche une couleur : tout ce qui lui ressemble est sélectionné.', person: "Touche une personne, un animal ou un objet : l'IA le sélectionne." }[brush.shape] ?? about),
      ...lineTurn(fill),
      ...(fill && brush.shape === 'brush' ? [el('div', { className: 'nibs', attrs: { role: 'group', 'aria-label': 'Type de pinceau' } }, ...Object.entries(NIBS).map(([k, [t]]) => el('button', { onclick: () => { brush.nib = k; brush.shape = 'brush'; if (k !== 'brush' && cur.e.spread) { cur.e.spread = false; commit(); } refresh(); }, attrs: { 'aria-pressed': k === brush.nib } }, sample(k, brush.color), el('span', { textContent: t }))))] : []),
      ...(fill ? [colorPick({ id: 'brushc', value: brush.color, live: c => { brush.color = c; }, done: c => { brush.color = c; refresh(); }, settle: () => {}, pip: () => { picking = picking ? false : 'ink'; refresh(); } }), more('nature', 'Couleurs naturelles et de la photo', el('div', { className: 'chips' }, ...Object.entries(NATURE).map(([n, c]) => btn(n, () => { brush.color = c; refresh(); }, { className: 'dot', attrs: { 'aria-pressed': c === brush.color, style: `--c:${c}` } }))), el('div', { className: 'inks' }, ...T.palette(probe(original(), 64), 6).map(ink)))] : []),
      ...(brush.shape === 'fill' ? [tolerance(), row(btn('Seulement ce qui se touche', () => { brush.near = !brush.near; refresh(); }, { attrs: { 'aria-pressed': brush.near } }))] : []),
      ...(brush.shape === 'brush' ? [own('size', 'Taille', 6, 300)] : []), ...(brush.shape === 'disc' || (brush.shape === 'brush' && (!fill || brush.nib === 'brush')) ? [own('soft', 'Douceur du bord')] : []), own('force', 'Force du trait', 5),
      selectBox(),
      ...(fill ? [tools(['palette', cur.e.sel ? 'Coloriser la sélection' : 'Coloriser tout', () => colorize(), { title: cur.e.sel ? "L'IA colorise seulement la sélection" : "L'IA colorise toute la photo" }], ...(cur.sub || cur.e.strokes.some(q => q.ai) ? [] : [['bucket', 'Étendre', () => { cur.e.spread = !cur.e.spread; commit(); refresh(); }, { on: cur.e.spread, title: 'Étendre chaque touche à sa forme' }]]))] : []),
      ...(fill ? [h2('Couleurs peintes', PAINT), ...all(...PAINT)] : [h2('Retouche toute prête'), el('div', { className: 'chips' }, ...Object.entries(TOUCHES).map(([n, q]) => { const on = Object.keys(ZONE).every(k => (q[k] ?? 0) === zone()[k]); return btn(n, () => { Object.assign(zone(), Object.fromEntries(Object.keys(ZONE).map(k => [k, on ? 0 : q[k] ?? 0]))); if (!on) nameZone(n); if (!on && !cur.e.strokes.some(s => !s.c && (s.z ?? 0) === brush.zone)) { brush.shape = 'brush'; brush.erase = false; toast(tr`« ${I.t(n)} » : peins l'endroit à retoucher.`); } commit(); refresh(); }, { attrs: { 'aria-pressed': on } }); })), h2('Réglages de la zone', ['zone']), tools(['eye', 'Voir la zone', () => { brush.show = !brush.show; refresh(); }, { on: brush.show, title: 'Voir la zone en rouge' }], ['invert', 'Inverser', () => { zone().inv = zone().inv ? 0 : 1; commit(); refresh(); }, { on: !!zone().inv }], ['whole', 'Toute la photo', () => { cur.e.strokes.push({ r: .5, h: .98, o: 1, z: brush.zone, g: 'disc', p: [.5, .5, 1, 4, .5, 1] }); commit(); refresh(); }], ['drop', 'Une couleur', () => { if (zone().col) { zone().col = 0; commit(); } else picking = picking ? false : 'zone'; refresh(); }, { on: picking === 'zone' || !!zone().col, title: 'Limiter la zone à une seule couleur' }], ['copy', 'Dupliquer', doubleZone, { title: 'Une deuxième zone avec les mêmes contours' }], ['shut', zone().off ? 'Remettre' : 'Couper', () => { zone().off = zone().off ? undefined : 1; commit(); refresh(); }, { on: !!zone().off, title: 'Voir la photo sans cette zone, sans la perdre' }], ['trash', 'Supprimer', () => { cutZone(brush.zone); commit(); refresh(); }, { danger: true, title: 'Supprimer la zone' }]),
        ...['flo', 'fad'].concat(Object.keys(ZONE).filter(k => !['flo', 'fad'].includes(k))).map(k => slider('', { def: ZONE[k], text: ZHELP[k], get: () => zone()[k], set: v => { zone()[k] = v; } }))]),
      tools(['trash', fill ? 'Effacer les couleurs' : 'Effacer les zones', () => { const e = cur.e; morphFrom(e); e.strokes = e.strokes.filter(q => !!q.c !== fill); if (!fill) { e.zones = [newZone()]; brush.zone = 0; } commit(); refresh(); }, { off: !cur.e.strokes.some(q => !!q.c === fill) && (fill || !changed(['zones'])), danger: true }])];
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
    const [ow, oh] = frame(), size = M.cropSize(c(), ...engine.size);
    const sizeField = (name, i) => { const n = el('input', { type: 'number', className: 'live', min: 1, max: Math.round([ow, oh][i]), value: Math.round(size[i]), onchange: ev => { const v = +ev.target.value; if (!(v > 0)) return refresh(); const k = c(), z = Math.min(1, v / [ow, oh][i]), o = i ? { h: z } : { w: z }; if (k.ratio) { const q = k.ratio * oh / ow; i ? o.w = z * q : o.h = z / q; } put(M.constrain({ ...k, ...o, auto: false }, ow, oh)); }, onkeydown: ev => { if (ev.key === 'Enter') n.blur(); } }); return el('label', {}, name, n); };
    const ratios = [['Libre', 0], ['Original', ow / oh], ['1:1', 1], ['4:5', 4 / 5], ['5:4', 5 / 4], ['3:2', 3 / 2], ['2:3', 2 / 3], ['16:9', 16 / 9], ['9:16', 9 / 16], ['Identité', ID]];
    const picks = (ideas ?? []).map((k, i) => el('button', { className: 'look', onclick: () => put(k), attrs: { 'aria-label': tr`Cadrage proposé ${i + 1}`, 'aria-pressed': JSON.stringify(k) === JSON.stringify(c()) } }, soon('c:' + JSON.stringify(k), { ...cur.e, crop: k }, 200)));
    const top = h2(tabName('crop'), TABS.crop[1]); top.append(btn('Terminé', leaveCrop, { className: 'primary done', title: 'Garder ce cadrage (Entrée)' }));
    return [top, hint('« Cadrage auto » redresse la photo et propose trois cadrages. Rien n\'est perdu : tu peux toujours revenir au cadre entier.'), tools(['crop', 'Cadrage auto', autoFrame], ['level', 'Horizon', level, { title: "Redresser l'horizon" }], ['build', 'Immeubles', upright, { title: 'Redresser les immeubles' }], ['page', 'Scanner', openScan, { title: 'Scanner un document' }], ...(subject() ? [['person', 'Sur le sujet', frameSubject]] : [])), ...(picks.length ? [el('div', { className: 'strip short' }, ...picks)] : []), angle, h2('Format'), el('div', { className: 'chips' }, ...ratios.map(([n, r]) => btn(n, () => put(r ? M.autoCrop({ ...c(), ratio: r }, ...frame()) : { ...c(), ratio: 0 }),
      { attrs: { 'aria-pressed': Math.abs(c().ratio - r) < 1e-6 } }))),
      ...(Math.abs(c().ratio - ID) < 1e-6 ? [hint("Place le visage dans l'ovale : le menton en bas, le haut du crâne en haut. Garde un air neutre, sans lunettes ni ombre."), tools(['person', 'Fond gris clair', async () => { if (await needSubject()) { newBack({ c: '#dfe3e8' }); goTab('crop'); } }, { title: 'Remplacer le fond par un gris uni, comme demandé en France' }], ['save', 'Faire la planche', () => { leaveCrop(); $('#export').click(); opt = { ...opt, ...PLAIN, goal: 'sheet', ...GOALS.sheet[2] }; exportPanel(); }, { title: '8 photos sur une feuille 10 × 15' }])] : []),
      el('div', { className: 'nums' }, sizeField('Largeur (px)', 0), sizeField('Hauteur (px)', 1)), hint('Tape une taille exacte, ou tire les coins : les dimensions s\'affichent en direct. Maj : dix fois plus précis. Flèches : un pixel à la fois.'),
      h2('Perspective', ['persV', 'persH']), ...all('persV', 'persH'),
      h2('Orientation'), tools(['rotL', 'À gauche', () => turn(-1), { title: 'Quart de tour à gauche' }], ['rotR', 'À droite', () => turn(1), { title: 'Quart de tour à droite' }], ['half', 'Demi-tour', () => { for (const l of cur.e.layers) [l.x, l.y] = [-l.x, -l.y]; put({ ...c(), r: (c().r + 2) % 4, cx: -c().cx, cy: -c().cy }); }], ['flipH', 'Miroir', () => { for (const l of cur.e.layers) l.x = -l.x; put({ ...c(), f: 1 - c().f, a: -c().a, cx: -c().cx }); }, { title: 'Miroir gauche / droite' }],
        ['flipV', 'Renverser', () => { for (const l of cur.e.layers) l.y = -l.y; put({ ...c(), f: 1 - c().f, r: (c().r + 2) % 4, a: -c().a, cy: -c().cy }); }, { title: 'Miroir haut / bas' }])];
  },
};

const folds = { 'Réglages de base': true };
function mono() { morphFrom(cur.e); cur.e.sat = cur.e.sat === -100 ? 0 : -100; commit(); refresh(); }
const track = t => ({ track: t });
const whiteBalance = () => [tools(['color', 'Couleurs auto', () => auto(false, true)], ['drop', 'Pipette de blanc', () => { picking = !picking; refresh(); }, { on: picking === true }]),
  ...(picking === true ? [el('p', { className: 'hint', textContent: 'Vise une zone qui devrait être grise ou blanche. La loupe montre le point exact.' })] : []),
  slider('temp', track('linear-gradient(90deg,#4a86e0,#999,#e0a83a)')), slider('tint', track('linear-gradient(90deg,#4caf50,#999,#d050c0)'))];
function mixer() {
  const hue = i => `oklch(.7 .15 ${[29, 55, 105, 142, 195, 264, 300, 335][i & 7]})`;
  return [hint('Choisis une couleur de la photo. Les autres ne bougent pas.'), el('div', { className: 'row bands', attrs: { role: 'radiogroup', 'aria-label': 'Couleur à régler' } }, ...BANDS.map((n, i) =>
    btn('', () => { band = i; refresh(); }, { title: n, data: { keys: `h${i} s${i} l${i}` }, attrs: { role: 'radio', 'aria-label': n, 'aria-checked': i === band, style: `--c:${SWATCH[i]}` } }))), el('p', { className: 'hint', textContent: tr`Dans la photo : ${I.t(BANDS[band]).toLowerCase()}` }),
    slider('h' + band, track(`linear-gradient(90deg,${hue(band + 7)},${hue(band)},${hue(band + 1)})`)), slider('s' + band), slider('l' + band)];
}
let aimed = 0; // couleur précise en cours de réglage
function precise() { // comme le mélangeur, mais autour d'une couleur prise dans la photo
  const l = cur.e.points; aimed = Math.min(aimed, l.length - 1); const q = l[Math.max(0, aimed)], sl = (k, name, min, dflt, text) => slider('', { def: [name, min, 100, 1, dflt], text, get: () => cur.e.points[aimed]?.[k] ?? dflt, set: v => { cur.e.points[aimed][k] = v; } });
  return [hint("Prends une couleur dans la photo et règle-la seule : un pull, une fleur, un bleu de ciel."), tools(['drop', 'Prendre une couleur', () => { picking = picking === 'point' ? false : 'point'; refresh(); }, { on: picking === 'point', off: l.length >= 8 && picking !== 'point' }], ...(q ? [['trash', 'Retirer', () => { l.splice(aimed, 1); commit(); refresh(); }, { danger: true, title: 'Retirer cette couleur' }]] : [])),
    ...(picking === 'point' ? [el('p', { className: 'hint', textContent: 'Touche la couleur à changer sur la photo.' })] : []),
    ...(q ? [el('div', { className: 'chips', attrs: { role: 'group', 'aria-label': 'Couleurs prises' } }, ...l.map((p, i) => btn(I.raw(String(i + 1)), () => { aimed = i; refresh(); }, { className: 'dot', title: p.c, attrs: { 'aria-pressed': i === aimed, 'aria-label': tr`Couleur ${i + 1}`, style: `--c:${p.c}` } }))),
      sl('h', 'Teinte', -100, 0, 'Fait tourner cette couleur vers une autre.'), sl('s', 'Saturation', -100, 0, 'Rend cette couleur plus vive ou plus terne.'), sl('l', 'Luminosité', -100, 0, 'Rend cette couleur plus claire ou plus sombre.'), sl('w', 'Étendue', 0, 40, 'Bas : cette couleur exacte. Haut : aussi celles qui lui ressemblent.')] : [])];
}
function pickPoint(u, v) { // la couleur telle qu'elle arrive au réglage : après la lumière, avant les couleurs
  const e = { ...cur.e, ...unhued(), points: [], lut: '', art: '', bInt: 0 }, d = engine.region(e, 512, 512, Math.min(507, Math.floor(u * 512)), Math.min(507, Math.floor(v * 512)), 5, 5).data, s = [0, 0, 0];
  for (let i = 0; i < d.length; i++) if (i % 4 < 3) s[i % 4] += d[i] / 25; aimed = cur.e.points.push({ c: '#' + s.map(q => Math.round(q).toString(16).padStart(2, '0')).join(''), h: 0, s: 0, l: 0, w: 40 }) - 1;
}
const unhued = () => Object.fromEntries(['vib', 'sat', 'gra', ...band_('h', 's', 'l'), ...GRADE].map(k => [k, 0]));
let toneZone = 'gs'; // tons réglés par le grand cercle
function grading() {
  const z = toneZone, H = z + 'H', S = z + 'S', name = { gs: 'Ombres', gm: 'Moyens', gh: 'Lumières', ga: 'Tout' };
  const pad = disc({ name: tr`Teinte : ${I.t(name[z]).toLowerCase()}`, ring: `conic-gradient(from 90deg,${Array.from({ length: 13 }, (_, i) => `oklch(.7 .14 ${360 - i * 30})`)})`, get: () => [cur.e[H] ?? 0, (cur.e[S] ?? 0) / 100], set: (h, q) => { cur.e[H] = Math.round(h) % 360; cur.e[S] = Math.round(q * 100); hs.forEach(n => n.sync()); paint(); }, done: commit });
  const redraw = () => { pad.sync(); paint(); }, hs = [slider(H, { track: HUES, redraw }), slider(S, { redraw })]; pad.classList.add('grade');
  return [h2('Teinter par tons', GRADE), hint('Choisis les tons, puis tire le point vers une couleur. Au centre : aucune teinte.'),
    seg(...Object.entries(name).map(([k, t]) => btn(t, () => { toneZone = k; refresh(); }, { className: cur.e[k + 'S'] || cur.e[k + 'L'] ? 'on' : '', attrs: { 'aria-pressed': k === z } }))), pad, ...hs, slider(z + 'L'), slider('mix'), slider('bal')];
}

// ---------- Ajouts : textes, images, formes ----------
function setArt(k) { if (k === cur.e.art) k = ''; cur.e.art = k; if (!k) cur.e.artOn = ''; commit(); refresh(); }
const airIcon = k => { const c = el('canvas', { width: 96, height: 72 }), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 72); g.addColorStop(0, '#1d2b45'); g.addColorStop(1, '#5a4a5e'); x.fillStyle = g; x.fillRect(0, 0, 96, 72); x.scale(.32, .32); air(x, k, 300, 225, 2, 7, 4); return c; };
async function setAir(k) { // pose une ambiance dans un calque ; la même une deuxième fois : on l'enlève
  const p = cur, name = I.t(AIRS[k]), at = p.e.layers.findIndex(l => l.nm === name); if (at >= 0) { p.e.layers.splice(at, 1); sel = -1; commit(); return refresh(); }
  const [w, h] = M.cropSize(p.e.crop, ...engine.size), s = 2000 / Math.max(w, h), c = el('canvas', { width: Math.round(w * s), height: Math.round(h * s) }); air(c.getContext('2d'), k, c.width, c.height, 3, disk.newId().length + Math.floor(Math.random() * 1e6));
  const f = new File([await new Promise(ok => c.toBlob(ok, 'image/png'))], k + '.png', { type: 'image/png' }), { layer, kept } = await L.addImage(f, await createImageBitmap(f)); if (p !== cur) return; const [ow, oh] = frame(); sel = -1;
  addLayer({ ...layer, nm: name, s: p.e.crop.w * ow / Math.max(ow, oh), ...(LIGHT.includes(k) ? { bm: 'screen' } : {}) }); if (!kept) lost();
}
async function makeSticker(keep) { // le sujet, bordé de blanc : en calque, ou en fichier
  const q = await cutout(); if (!q) return toast('Le sujet est hors du cadre.'); const im = await createImageBitmap(q.file), c = sticker(im, Math.round(Math.max(im.width, im.height) * .028)), f = new File([await new Promise(ok => c.toBlob(ok, 'image/png'))], q.file.name.replace('-sujet', '-' + I.t('autocollant')), { type: 'image/png' });
  if (keep) return save([f]); const { layer } = await L.addImage(f, await createImageBitmap(f)), [ow, oh] = frame(), z = cur.e.crop;
  goTab('layers'); addLayer({ ...layer, nm: I.t('Autocollant'), x: z.cx + q.x * z.w, y: z.cy + q.y * z.h, s: q.s * c.width / im.width * Math.max(z.w * ow, z.h * oh) / Math.max(ow, oh) }); toast('Autocollant posé en calque. Tire-le où tu veux.');
}
function addLayer(o) { // dans le dossier choisi, ou à côté du calque choisi s'il est dans un dossier
  const near = cur.e.layers[sel], g = near?.t === 'dir' ? near.id : near?.g, l = { x: cur.e.crop.cx, y: cur.e.crop.cy, a: 0, o: 100, ...o, ...(g ? { g } : {}) }; if (near?.t === 'dir') delete near.cl;
  cur.e.layers = L.tidy([...cur.e.layers, l]); sel = cur.e.layers.indexOf(l); commit(); refresh();
}
function double(by = .04) { const b = L.copy(cur.e.layers, sel); for (const q of b) if (!q.bg) { q.x += by; q.y += by; } cur.e.layers.splice(sel + 1, 0, ...b); sel += b.length; commit(); refresh(); }
function newFolder() { // autour du calque choisi, dans le dossier choisi, ou vide
  const list = cur.e.layers, on = list[sel], n = list.filter(q => q.t === 'dir').length + 1, d = { t: 'dir', id: disk.newId(), nm: tr`Dossier ${n}`, x: 0, y: 0, a: 0, o: 100, s: 1 };
  if (on?.t === 'dir') { d.g = on.id; delete on.cl; list.splice(sel, 0, d); } else if (on) { if (on.g) d.g = on.g; on.g = d.id; list.splice(++sel, 0, d); } else sel = list.push(d) - 1; commit(); nameIt();
}
let naming = -1; // calque dont on tape le nom
function nameIt() { naming = sel; refresh(); const n = $('.stack input'); n?.focus(); n?.select(); }
function openFolder() { const list = cur.e.layers, d = list[sel]; for (const q of list) if (q.g === d.id) { if (d.g) q.g = d.g; else delete q.g; if (d.off) q.off = true; q.o = Math.round(q.o * d.o / 100); } list.splice(sel, 1); sel = Math.min(sel, list.length - 1); commit(); refresh(); }
async function fuse(from, to) { // les calques from à to de la liste deviennent une seule image
  if (busy || thinking || home) return; const p = cur, list = p.e.layers, part = list.slice(from, to + 1), head = list[to], seen = part.filter(q => q.t !== 'dir' && !L.is(part, q, 'off')); if (!seen.length) return toast('Rien de visible à fusionner.');
  const [ow, oh] = frame(), big = Math.max(ow, oh), k = Math.min(2, 4096 / big, Math.sqrt(16e6 / ow / oh)), W = Math.round(ow * k), H = Math.round(oh * k), q = p.e.crop, back = seen.every(l => l.bh), bm = seen.every(l => l.bm === seen[0].bm) ? seen[0].bm : undefined, m = !back && seen.some(l => l.bh) && engine.matte(p.e);
  busy = true; $('#stage').classList.add('working');
  try {
    const c = el('canvas', { width: W, height: H }); L.drawLayers(c.getContext('2d'), part, ow, oh, k, W / 2, H / 2, m && { c: m, x: (q.cx - q.w / 2) * ow * k + W / 2, y: (q.cy - q.h / 2) * oh * k + H / 2, w: q.w * ow * k, h: q.h * oh * k });
    const t = el('canvas', { width: 512, height: 512 }), y = t.getContext('2d', { willReadFrequently: true }); y.drawImage(c, 0, 0, 512, 512); const d = y.getImageData(0, 0, 512, 512).data, b = K.bounds(Uint8Array.from({ length: 512 * 512 }, (_, i) => (d[i * 4 + 3] ? 255 : 0)), 512, 512); if (!b) return toast('Rien de visible à fusionner.');
    const x0 = Math.max(0, Math.floor((b[0] - .004) * W)), y0 = Math.max(0, Math.floor((b[1] - .004) * H)), w = Math.min(W, Math.ceil((b[2] + .004) * W)) - x0, h = Math.min(H, Math.ceil((b[3] + .004) * H)) - y0, o = el('canvas', { width: w, height: h }); o.getContext('2d').drawImage(c, -x0, -y0); c.width = 0;
    const file = new File([await new Promise(ok => o.toBlob(ok, 'image/png'))], 'fusion.png', { type: 'image/png' }), { layer, kept } = await L.addImage(file, await createImageBitmap(o)); if (p !== cur || p.e.layers !== list) return; if (!kept) lost();
    p.e.layers = [...list.slice(0, from), { ...layer, ...genOf({ heals: [], strokes: [], layers: list.slice(from, to + 1) }), x: (x0 + w / 2) / W - .5, y: (y0 + h / 2) / H - .5, a: 0, o: 100, s: Math.max(w, 1) / k / big, nm: head.t === 'dir' ? layerName(head) : I.t('Fusion'), ...(head.g ? { g: head.g } : {}), ...(back ? { bh: true } : {}), ...(bm ? { bm } : {}) }, ...list.slice(to + 1)]; sel = from; commit(); toast('Calques fusionnés. « Annuler » les sépare.');
  } catch (err) { console.warn(err); toast("La fusion a échoué. Tes calques n'ont pas bougé."); } finally { busy = false; $('#stage').classList.remove('working'); refresh(); }
}
// Pinceau, forme « Dégradé » : le dernier tracé tourne autour de son milieu. L'angle est celui qu'on voit à l'écran, même si la photo est tournée ou retournée.
function lineTurn(fill) {
  let s = brush.shape === 'line' && cur.e.strokes.filter(q => q.g === 'line' && (fill ? q.c : !q.c && (q.z ?? 0) === brush.zone)).at(-1); if (!s) return [];
  const [W, H] = engine.size, c = [canvas.width / 2, canvas.height / 2], o = toSource(c), [a, b] = [[40, 0], [0, 40]].map(([x, y]) => { const q = toSource([c[0] + x, c[1] + y]); return [(q[0] - o[0]) * W, (q[1] - o[1]) * H]; }), on = (v, k) => (v[0] * k[0] + v[1] * k[1]) / (k[0] ** 2 + k[1] ** 2); // a et b : la droite et le bas de l'écran, dans la photo
  const [x0, y0, , x1, y1] = s.p, mid = [(x0 + x1) / 2 * W, (y0 + y1) / 2 * H], v = [(x1 - x0) * W, (y1 - y0) * H], [dx, dy] = [on(v, a), on(v, b)], half = Math.hypot(dx, dy) / 2, start = (Math.round(Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360; let now = start;
  return [dial(() => now, t => { now = t; const C = Math.cos(t * Math.PI / 180) * half, S = Math.sin(t * Math.PI / 180) * half, at = k => [0, 1].map(i => Math.round((mid[i] + k * (a[i] * C + b[i] * S)) / [W, H][i] * 1e4) / 1e4), was = s; s = { ...s, p: [...at(-1), 1, ...at(1), 1] }; cur.e.strokes = cur.e.strokes.map(q => (q === was ? s : q)); }, { dflt: start })];
}
// Dégradé : une barre (toucher pour ajouter une couleur, glisser pour la déplacer) et une molette pour l'angle.
let stopOn = 0;
function setStops(l, gs) { l.gs = [...gs].sort((a, b) => a[0] - b[0]); l.c = l.gs[0][1]; l.c2 = l.gs.at(-1)[1]; }
const strip = l => `linear-gradient(90deg,${L.stops(l).map(([p, c, o = 100]) => `${c}${Math.round(o * 2.55).toString(16).padStart(2, '0')} ${p}%`).join()})`;
// La molette d'un angle et son curseur. 0 vers la droite, 90 vers le bas.
function dial(get, set, { dflt = 90, done = commit, redraw = paint } = {}) {
  let spin = false; const show = () => { needle.style.transform = `rotate(${get()}deg)`; }, needle = el('i'), wheel = el('div', { className: 'dial', title: "Tourner pour choisir l'angle" }, needle), angle = slider('', { def: ['Angle', 0, 360, 1, dflt], get: () => (get() + 360) % 360, set: v => { set(v); show(); }, done, redraw });
  const aimAt = ev => { const r = wheel.getBoundingClientRect(); let v = (Math.atan2(ev.clientY - r.top - r.height / 2, ev.clientX - r.left - r.width / 2) * 180 / Math.PI + 360) % 360; const near = Math.round(v / 45) * 45; v = Math.round(Math.abs(v - near) < 5 ? near % 360 : v); set(v); show(); redraw(); angle.sync(); };
  wheel.onpointerdown = ev => { ev.preventDefault(); wheel.setPointerCapture(ev.pointerId); spin = true; aimAt(ev); }; wheel.onpointermove = ev => { if (spin) aimAt(ev); }; wheel.onpointerup = wheel.onpointercancel = () => { if (spin) { spin = false; done(); } }; show(); return el('div', { className: 'turn' }, wheel, angle);
}
function gradient(id, l, pip) {
  const list = L.stops(l).map(q => [...q]), on = list[stopOn = M.clamp(stopOn, 0, list.length - 1)], save = () => { setStops(l, list); stopOn = l.gs.indexOf(on); commit(); refresh(); }, live = () => { setStops(l, list); paint(); draw(); };
  const add = p => { if (list.length > 11) return toast('Douze couleurs au maximum.'); const s = L.stops(l), i = s.findIndex(q => q[0] >= p), [a, b] = [s[Math.max(0, i - 1)] ?? s.at(-1), i < 0 ? s.at(-1) : s[i]], t = b[0] > a[0] ? (p - a[0]) / (b[0] - a[0]) : 0, mix = [1, 3, 5].map(k => Math.round(parseInt(a[1].substr(k, 2), 16) * (1 - t) + parseInt(b[1].substr(k, 2), 16) * t).toString(16).padStart(2, '0')).join(''), q = [p, '#' + mix]; list.push(q); setStops(l, list); stopOn = l.gs.indexOf(q); commit(); refresh(); };
  const bar = el('div', { className: 'gbar', title: 'Toucher la barre ajoute une couleur' }), at = ev => { const r = bar.getBoundingClientRect(); return M.clamp(Math.round((ev.clientX - r.left) / r.width * 100), 0, 100); };
  const dots = list.map((q, i) => { let hold = false; const b = btn('', () => {}, { attrs: { 'aria-pressed': q === on, 'aria-label': tr`Couleur ${i + 1}, à ${q[0]} %. Flèches pour déplacer` } });
    b.onpointerdown = ev => { ev.stopPropagation(); ev.preventDefault(); b.setPointerCapture(ev.pointerId); hold = true; }; b.onpointermove = ev => { if (hold && Math.abs(at(ev) - q[0]) > (q.go ? 0 : 1)) { q.go = true; q[0] = at(ev); live(); } }; b.onpointerup = b.onpointercancel = () => { if (!hold) return; hold = false; setStops(l, list); stopOn = l.gs.indexOf(q); if (q.go) commit(); refresh(); };
    b.onkeydown = ev => { const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); stopOn = i; refresh(); } else if (d) { ev.preventDefault(); ev.stopPropagation(); q[0] = M.clamp(q[0] + d, 0, 100); live(); commit(); } }; return b; });
  bar.onclick = ev => { if (ev.target === bar) add(at(ev)); }; bar.append(...dots);
  const draw = () => { bar.style.backgroundImage = strip(l) + ',repeating-conic-gradient(#999 0 25%,#ddd 0 50%)'; dots.forEach((b, i) => { b.style.left = list[i][0] + '%'; b.style.background = list[i][1]; }); }; draw();
  const turn = dial(() => l.ga ?? 90, v => { l.ga = v; });
  const knob = (def, get, set, text) => slider('', { def, text, get, set }), prop = (k, n, a, b, d, text) => knob([n, a, b, 1, d], () => l[k] ?? d, v => { l[k] = v; }, text);
  return [bar, hint('Touche la barre pour ajouter une couleur, glisse un rond pour la déplacer.'), colorPick({ id, value: on[1], live: c => { on[1] = c; live(); }, done: c => { on[1] = c; save(); }, pip }),
    tools(['plus', 'Ajouter une couleur', () => { const s = L.stops(l); let i = 0; s.forEach((q, j) => { if (j && q[0] - s[j - 1][0] > s[i + 1][0] - s[i][0]) i = j - 1; }); add(Math.round((s[i][0] + s[i + 1][0]) / 2)); }], ['flipH', 'Inverser', () => { for (const q of list) q[0] = 100 - q[0]; save(); }], ['circle', 'En cercle', () => { if (l.gr) delete l.gr; else l.gr = true; commit(); refresh(); }, { on: !!l.gr }], ['trash', 'Enlever cette couleur', () => { list.splice(list.indexOf(on), 1); setStops(l, list); commit(); refresh(); }, { off: list.length < 3, danger: true }]),
    knob(['Opacité de cette couleur', 0, 100, 1, 100], () => on[2] ?? 100, v => { on[2] = v; live(); }), ...(l.gr ? [] : [turn]), prop('o', 'Puissance', 0, 100, 100), prop('gz', 'Étendue', 5, 300, 100, 'Petite : passage net. Grande : passage tout en douceur.'),
    ...(l.gr ? [prop('gx', 'Centre, gauche / droite', -100, 100, 0), prop('gy', 'Centre, haut / bas', -100, 100, 0)] : [prop('gd', 'Décalage', -100, 100, 0)])];
}
// Liste des calques : poignée à tirer (souris, doigt) ou à bouger aux flèches.
// Quitter un champ en cliquant ailleurs : on redessine après le clic, sinon le bouton visé disparaît sous la souris.
const whenUp = f => (document.querySelector(':active') ? addEventListener('mouseup', () => setTimeout(f), { once: true }) : f());
function stack(items, on) {
  const box = el('div', { className: 'stack', attrs: { role: 'list' } }); let grab = null;
  // Pendant le geste, les autres lignes s'écartent : on voit l'ordre final avant de lâcher. Un dossier emmène son contenu.
  const span = k => { let n = 1; while (items[k + n]?.depth > (items[k].depth ?? 0)) n++; return n; }, shift = (i, { k, n, to }) => (i >= k && i < k + n ? 0 : i >= k + n && i < to ? -n : i < k && i >= to ? n : 0);
  const mark = dy => { const rows = [...box.children], pitch = rows.length > 1 ? rows[1].offsetTop - rows[0].offsetTop : 0; rows.forEach((n, i) => { const own = grab && i >= grab.k && i < grab.k + grab.n; n.classList.toggle('drag', !!own); n.classList.toggle('into', i === grab?.into); n.style.transform = !grab ? '' : `translateY(${own ? dy : shift(i, grab) * pitch}px)`; }); };
  box.append(...items.map((q, k) => {
    const hold = el('button', { className: 'hold ghost', title: 'Tirer pour changer l\'ordre', attrs: { 'aria-label': tr`Déplacer ${I.t(q.name)}. Flèches haut et bas` } }, icon('grip')), line = el('div', { className: (q.on ? 'pick' : '') + (q.off ? ' off' : ''), attrs: { role: 'listitem', style: `--d:${q.depth ?? 0}` } }, hold, ...(q.dir ? [el('button', { className: 'ghost fold', onclick: () => on.fold(q.i), attrs: { 'aria-expanded': !q.shut, 'aria-label': q.shut ? tr`Ouvrir ${I.t(q.name)}` : tr`Fermer ${I.t(q.name)}` } }, icon('down'))] : []),
      q.edit ? el('input', { value: q.name, maxLength: 60, onkeydown: ev => { ev.stopPropagation(); if (ev.key === 'Escape') ev.target.value = q.name; if (ev.key === 'Enter' || ev.key === 'Escape') ev.target.blur(); }, onblur: ev => on.name(q.i, ev.target.value.trim()), attrs: { 'aria-label': 'Nom' } }) : el('button', { className: 'name', onclick: ev => (ev.detail === 2 && on.rename ? on.rename(q.i) : on.pick(q.i)), attrs: { 'aria-pressed': q.on } }, q.pic ?? icon(q.icon), ...(q.c && !q.pic ? [el('i', { className: 'chip', attrs: { style: `background:${q.c}` } })] : []), el('span', { textContent: q.name })),
      ...(on.lock ? [el('button', { className: 'ghost' + (q.lk ? '' : ' open'), title: q.lk ? 'Déverrouiller' : 'Verrouiller', onclick: () => on.lock(q.i), attrs: { 'aria-label': tr`Verrouiller ${I.t(q.name)}`, 'aria-pressed': !!q.lk } }, icon(q.lk ? 'lock' : 'unlock'))] : []), el('button', { className: 'ghost', title: q.off ? 'Montrer' : 'Cacher', onclick: () => on.eye(q.i), attrs: { 'aria-label': q.off ? tr`Montrer ${I.t(q.name)}` : tr`Cacher ${I.t(q.name)}`, 'aria-pressed': !q.off } }, icon('eye')), ...(on.drop ? [el('button', { className: 'ghost danger', title: 'Supprimer', onclick: () => on.drop(q.i), attrs: { 'aria-label': tr`Supprimer ${I.t(q.name)}` } }, icon('trash'))] : []));
    hold.onkeydown = ev => { const d = { ArrowUp: -1, ArrowDown: 1 }[ev.key]; if (!d) return; ev.preventDefault(); ev.stopPropagation(); on.move(k, k + d); $('.stack').children[M.clamp(k + d, 0, items.length - 1)]?.querySelector('.hold').focus(); };
    hold.onpointerdown = ev => { if (ev.button) return; ev.preventDefault(); hold.setPointerCapture(ev.pointerId); grab = { k, n: span(k), x: ev.clientX, y: ev.clientY, to: k }; box.classList.add('moving'); mark(0); };
    hold.onpointermove = ev => {
      if (!grab) return; const { n } = grab, rows = [...box.children], pitch = rows.length > 1 ? rows[1].offsetTop - rows[0].offsetTop : 1, y = ev.clientY - box.getBoundingClientRect().top, mine = i => i >= k && i < k + n;
      const over = rows.findIndex((r, i) => { const top = r.offsetTop + shift(i, grab) * pitch; return !mine(i) && items[i].dir && y > top + r.offsetHeight * .28 && y < top + r.offsetHeight * .72; }); grab.into = over < 0 ? undefined : over; grab.out = Math.max(0, Math.round((grab.x - ev.clientX) / 22));
      if (over < 0) { grab.to = rows.filter((r, i) => !mine(i) && r.offsetTop + r.offsetHeight / 2 < y).length; if (grab.to > k) grab.to += n; } mark(ev.clientY - grab.y);
    };
    const end = ok => () => { if (!grab) return; let { to, into, out } = grab; const raw = to; grab = null; box.classList.remove('moving'); if (to > k) to--; if (ok && (to !== k || into !== undefined || out)) return on.move(k, to, { raw, into, out }); mark(0); };
    hold.onpointerup = end(true); hold.onpointercancel = end(false); return line;
  })); return box;
}
// Dépose la ligne k : dans le dossier « into », sinon sous la ligne qui précède ; tirée vers la gauche (out), elle sort de ses dossiers.
function moveLayer(k, to, how) {
  const list = cur.e.layers, lines = L.rows(list), from = lines[k].i, own = i => i !== undefined && i <= from && i >= L.low(list, from); let raw = how?.raw ?? (to > k ? to + 1 : to), q = {};
  if (how?.into !== undefined) q = { into: lines[how.into].i };
  else {
    if (!how) while (raw > 0 && raw < lines.length && own(lines[raw - 1]?.i)) raw++; raw = M.clamp(raw, 0, lines.length); const over = lines[raw - 1];
    if (over && over.l.t === 'dir' && !over.l.cl && !own(over.i)) q = { into: over.i };
    else if (over) { let i = over.i; for (let n = how?.out ?? 0; n > 0 && list[i].g; n--) { const d = list.findIndex(l => l.t === 'dir' && l.id === list[i].g); if (d < 0 || L.low(list, d) !== L.low(list, i)) break; i = d; } if (!own(i)) q = { below: i }; else if (raw) return refresh(); }
  }
  const head = list[from]; cur.e.layers = L.put(list, from, q); if (q.into !== undefined) delete list[q.into].cl; sel = cur.e.layers.indexOf(head); commit(); refresh();
}
let backImage = false, dropAt = null, pickKey = 'c'; // image choisie pour l'arrière-plan ; point où un fichier est lâché ; couleur visée par la pipette
async function photoLayer(p, at) { // une autre photo ouverte, avec ses réglages
  if (busy || thinking) return; const home = cur; busy = true; loadId++; $('#stage').classList.add('working');
  try { await loadInEngine(p); await washColors(p.e); const f = await renderFile(engine, p, { ...PLAIN, type: 'png', size: 2400 }); await loadInEngine(home); busy = false; const { layer } = await L.addImage(f, await createImageBitmap(f)); addLayer({ ...layer, ...genOf(p.e), nm: fileName(p.file), s: .4, ...at }); } catch (err) { console.warn(err); toast(err.message); } finally { busy = false; $('#stage').classList.remove('working'); refresh(); }
}
async function addImages(files, at) {
  for (const f of files) try {
    const { bitmap } = await openPhoto(f, engine.maxTexture, toast); if (!bitmap) { toast('Un RAW ne peut pas être posé sur une photo. Ouvre-le à côté, puis ajoute-le depuis « Ajouter une photo ouverte ».'); continue; }
    const [ow, oh] = frame(), { width: w, height: h } = bitmap, { layer, kept } = await L.addImage(f, bitmap);
    if (backImage === 'in') { const s = Math.max(ow, oh * w / h) / Math.max(ow, oh), base = { x: 0, y: 0, a: 0, o: 100 }; cur.e.layers = [{ ...base, t: 'rect', bg: true, bh: true, s: 1, s2: 1, c: '#efece6' }, { ...base, c: '#ffffff', ...layer, nm: I.t('Double exposition'), in: true, bm: 'screen', s }, ...cur.e.layers.filter(l => !(l.bh && (l.bg || l.lk)))]; sel = 1; commit(); goTab('layers'); refresh(); toast('Tire l\'image dans la silhouette pour trouver le bon morceau.'); }
    else if (backImage) { cur.e.layers = [{ x: 0, y: 0, a: 0, o: 100, c: '#ffffff', ...layer, bh: true, bg: undefined, lk: true, s: Math.max(ow, oh * w / h) / Math.max(ow, oh) }, ...cur.e.layers.filter(l => !(l.bh && (l.bg || l.lk)))]; sel = -1; commit(); refresh(); } else addLayer({ ...layer, nm: fileName(f), ...at });
    if (!kept) lost();
  } catch (err) { console.warn(err); toast(unreadable(f)); }
  backImage = false;
}
// ---------- Disposition d'un montage ----------
const mont = { k: 'grid', skin: 'plain', gap: undefined, pad: 0, auto: true, o: {}, ...store.get('mont', {}) }, groundOf = () => mont.o.bg ?? L.SKINS[mont.skin].bg; // écart et marge en part du grand côté ; auto : chaque photo va dans la case qui a sa forme
if (!mont.o || typeof mont.o !== 'object') mont.o = {}; if (!L.LAYOUTS[mont.k]) mont.k = 'grid'; if (!L.SKINS[mont.skin]) mont.skin = 'plain';
const myTree = () => L.cleanTree(store.get('layout', null)), spots = (n, W, H, ars, k = mont.k, skin = mont.skin) => L.arrange(k, n, W, H, skin, myTree(), { gap: mont.gap, pad: mont.pad, ars, own: mont.o });
const known = () => { const t = JSON.stringify(myTree()); return myTree() ? plans().findIndex(q => JSON.stringify(q.t) === t) : -1; };
const plans = () => { const l = store.get('layouts', []); return Array.isArray(l) ? l.filter(q => typeof q?.n === 'string').map(q => ({ n: q.n.slice(0, 60), t: L.cleanTree(q.t) })).slice(0, 30) : []; }; // dispositions enregistrées
const seating = (ars, W, H) => (mont.auto && mont.k !== 'whole' ? L.match(ars, spots(ars.length, W, H).map(o => o.ar)) : ars.map((_, i) => i)); // seating[case] = photo
// pics() : [{ ar, im }] dans l'ordre actuel ; go(ordre) applique, live() suit un curseur.
function arranger(pics, W, H, go, live = () => {}) {
  const n = pics().length, big = Math.max(W, H), w = 44 * W / big, h = 44 * H / big, keep = q => { Object.assign(mont, q); store.set('mont', { k: mont.k, skin: mont.skin, gap: mont.gap, pad: mont.pad, o: mont.o }); }, box = el('div', { className: 'flat' }), draw = () => { const had = box.contains(document.activeElement); box.replaceChildren(...board(pics(), W, H, go, draw)); if (had) box.querySelector('.planner [aria-pressed=true]')?.focus(); };
  const mini = (k, skin, t = myTree(), m = Math.min(9, n)) => el('i', { className: 'plan', attrs: { style: `width:${w}px;height:${h}px;${L.SKINS[skin].bg ? `background:linear-gradient(135deg,${L.SKINS[skin].bg[0]},${L.SKINS[skin].bg[1] ?? L.SKINS[skin].bg[0]});color:${skin === 'noir' || skin === 'night' ? '#fff' : '#333'}` : ''}` } }, ...L.arrange(k, m, w, h, skin, t).map(o => el('b', { attrs: { style: spot(o, w, h) } })));
  const tiles = (list, on, f) => el('div', { className: 'goals plans' }, ...list.map(([k, t, m]) => el('button', { type: 'button', onclick: () => f(k), attrs: { 'aria-pressed': k === on } }, m, t)));
  const sl = (k, name, max, dflt) => slider('', { def: [name, 0, max, .5, dflt], text: '', get: () => (mont[k] ?? dflt / 100) * 100, set: v => keep({ [k]: v / 100 }), redraw: () => { live(); draw(); }, done: () => live(true) });
  draw(); return [el('h2', { textContent: 'Disposition' }), tiles(Object.entries(L.LAYOUTS).map(([k, t]) => [k, t, mini(k, 'plain')]).concat(plans().map((q, i) => [i, I.raw(q.n), mini('mine', 'plain', q.t, Math.max(1, L.wanted(q.t, 2)))])), mont.k === 'mine' && known() >= 0 ? known() : mont.k, k => { if (typeof k === 'number') { store.set('layout', plans()[k].t); cell = ''; keep({ k: 'mine' }); } else keep({ k }); go(); }), 
    el('h2', { textContent: 'Style du montage' }), tiles(Object.entries(L.SKINS).map(([k, q]) => [k, q.n, mini(mont.k, k)]), mont.skin, k => { keep({ skin: k, gap: undefined, o: {} }); go(); }), box,
    ...(L.LOOSE.includes(mont.k) ? [] : [sl('gap', 'Écart entre les photos', 12, (L.SKINS[mont.skin].gap ?? .014) * 100), sl('pad', 'Marge autour', 20, 0)]), btn('Revenir au style de départ', () => { keep({ o: {} }); go(); }, { type: 'button', className: 'back', disabled: !Object.keys(mont.o).length }), ...dressing(keep, go, () => { live(); draw(); }, () => live(true), n)];
}
// Personnaliser l'habillage : les photos, la bordure, l'ombre et le fond.
function dressing(keep, go, show, done, n) {
  const l = { ...L.SKINS[mont.skin].o, ...mont.o }, bg = groundOf(), put = o => keep({ o: { ...mont.o, ...o } }), dress = o => { put(o); go(); }, chip = (t, on, f) => btn(t, f, { type: 'button', attrs: { 'aria-pressed': !!on } }), chips = (...k) => el('div', { className: 'chips' }, ...k);
  const sl = (k, name, max, dflt, step = 1) => slider('', { def: [name, 0, max, step, dflt], text: '', get: () => mont.o[k] ?? l[k] ?? dflt, set: v => put({ [k]: v }), redraw: show, done }), ink = (id, value, f) => colorPick({ id, value, live: c => { put(f(c)); show(); }, done: c => dress(f(c)), settle: go });
  const ar = mont.o.ar ?? L.SKINS[mont.skin].ar ?? 0, bgs = i => c => ({ bg: Object.assign([...(groundOf() || ['#ffffff'])], { [i]: c }) });
  return [el('h2', { textContent: 'Personnaliser' }),
    more('mph', 'Photos', ...(mont.k === 'whole' ? [] : [chips(...[['Comme les cases', 0], ['Carré', 1], ['Vertical', .75], ['Horizontal', 4 / 3]].map(([t, v]) => chip(t, Math.abs(ar - v) < .01, () => dress({ ar: v }))))]), sl('rd', 'Coins ronds', 100, 0), ...(L.LOOSE.includes(mont.k) ? [] : [slider('', { def: ['Pencher les photos', 0, 15, 1, 0], text: '', get: () => mont.o.tilt ?? L.SKINS[mont.skin].tilt ?? 0, set: v => put({ tilt: v }), redraw: show, done })]), ...(n > 2 ? [tools(['swap', 'Mélanger', () => { mont.auto = false; go(Array.from({ length: n }, (_, i) => [Math.random(), i]).sort((a, b) => a[0] - b[0]).map(q => q[1])); }, { title: 'Changer les photos de place au hasard' }])] : [])),
    more('mbd', 'Bordure', tools(['whole', l.bd ? 'Enlever' : 'Ajouter', () => dress(l.bd ? { bd: '', pola: false } : { bd: '#ffffff', bw: l.bw || 3 }), { on: !!l.bd }], ...(l.bd ? [['image', 'Polaroïd', () => dress(l.pola ? { pola: false } : { pola: true, bw: 6 }), { on: !!l.pola }]] : [])), ...(l.bd ? [sl('bw', 'Épaisseur', 15, 4.5, .5), ink('mbdc', l.bd, c => ({ bd: c }))] : [])),
    more('msh', 'Ombre', tools(['whole', l.sh ? 'Enlever' : 'Ajouter', () => dress(l.sh ? { sh: false } : { sh: true, sb: l.sb ?? 30, so: l.so ?? 50 }), { on: !!l.sh }]), ...(l.sh ? [sl('sb', 'Flou', 100, 15), sl('so', 'Force', 100, 67), ink('mshc', l.sc ?? '#000000', c => ({ sc: c }))] : [])),
    more('mbg', 'Fond', chips(chip('Aucun', bg === false, () => dress({ bg: false })), chip('Couleur unie', bg && !bg[1], () => dress({ bg: [bg?.[0] ?? '#ffffff'] })), chip('Dégradé', bg && bg[1], () => bg?.[1] || dress({ bg: [bg?.[0] ?? '#8ec5fc', C.matching(bg?.[0] ?? '#8ec5fc')[1], 45] }))), ...(bg ? [ink('mbg1', bg[0], bgs(0)), ...(bg[1] ? [el('p', { textContent: 'Deuxième couleur' }), ink('mbg2', bg[1], bgs(1)), dial(() => groundOf()[2] ?? 0, v => put(bgs(2)(v)), { dflt: L.SKINS[mont.skin].bg?.[2] ?? 45, redraw: show, done })] : [])] : []))];
}
const spot = (o, W, H) => { // une photo de l'aperçu, avec sa bordure et son ombre
  const w = o.s * Math.max(W, H), m = Math.max(W > 60 ? 2 : 1, Math.min(w, w / o.ar) * (o.bw ?? 4.5) / 100).toFixed(1), boxes = [o.bd && `0 0 0 ${m}px ${o.bd}`, o.bd && o.pola && `0 ${m * 3}px 0 ${m}px ${o.bd}`, W > 60 && o.sh && `0 ${o.pola ? m * 2 : 2}px ${4 + (o.sb ?? 15) / 5}px ${o.bd ? m : 0}px ${o.sc ?? '#000000'}${Math.round((o.so ?? 67) * 2.55).toString(16).padStart(2, '0')}`].filter(Boolean);
  return `left:${(o.x + .5) * 100}%;top:${(o.y + .5) * 100}%;width:${w}px;height:${w / o.ar}px;rotate:${o.a}deg;border-radius:${Math.min(w, w / o.ar) * (o.rd ?? 0) / 200}px;${boxes.length ? `box-shadow:${boxes}` : ''}`; };
// Le montage en petit : tirer une photo sur une autre les échange. Dans « La tienne », on choisit aussi les cases.
let cell = '', taken = -1; // case choisie ; photo prise au clic, en attente de sa nouvelle place
function board(pics, w0, h0, go, draw) {
  const n = pics.length, ar = w0 / h0, H = Math.min(300, 230 / ar, innerHeight * .3), W = H * ar, mine = mont.k === 'mine', order = seating(pics.map(p => p.ar), w0, h0), at = spots(n, W, H, order.map(i => pics[i].ar)), box = el('div', { className: 'planner', attrs: { style: `width:${W}px;height:${H}px${groundOf() ? `;background:linear-gradient(${90 + (groundOf()[2] ?? 0)}deg,${groundOf()[0]},${groundOf()[1] ?? groundOf()[0]})` : ''}` } });
  const tree = L.fit(myTree(), n, ar), all = L.leaves(tree), count = L.seats(tree, n), first = count.map((_, i) => count.slice(0, i).reduce((a, b) => a + b, 0)), home = i => first.findIndex((f, c) => i >= f && i < f + count[c]); if (!all.some(q => q[4] === cell)) cell = all[0][4]; if (taken >= n) taken = -1;
  const here = all.findIndex(q => q[4] === cell), save = (t, perm) => { store.set('layout', t); go(perm); }, set = v => save(L.edit(tree, cell, () => v)), shape_ = L.shapeOf(all[here][5]), cut = v => set({ v, r: .5, a: L.kindOf(false, shape_), b: L.kindOf(false, shape_) });
  const swap = (a, b) => { const q = [...order]; [q[a], q[b]] = [q[b], q[a]]; taken = -1; mont.auto = false; go(q); };
  const send = (i, c) => { // vers une case vide : l'ancienne case reste vide
    let t = tree; const from = home(i), sets = all.map((_, k) => order.slice(first[k], first[k] + count[k])); sets[c] = sets[from].splice(i - first[from], 1); all.forEach((q, k) => { if (k !== c && !count[k]) t = L.edit(t, q[4], () => 'void'); }); if (!sets[from].length) t = L.edit(t, all[from][4], () => 'void'); t = L.edit(t, all[c][4], () => null); taken = -1; mont.auto = false; cell = all[c][4]; save(t, sets.flat());
  };
  const mark = () => { box.querySelectorAll('.pic').forEach((q, i) => q.setAttribute('aria-pressed', mine && taken < 0 ? home(i) === all.findIndex(z => z[4] === cell) : i === taken)); box.querySelectorAll('.cell').forEach(q => q.setAttribute('aria-pressed', q.dataset.p === cell)); };
  if (mine) box.append(...all.flatMap(([x, y, a, b, p], c) => (count[c] ? [] : [el('button', { type: 'button', className: 'cell', textContent: 'Vide', onclick: () => { if (taken >= 0) return send(taken, c); cell = p; draw(); }, attrs: { 'data-p': p, 'data-c': c, style: `left:${x * 100}%;top:${y * 100}%;width:${a * 100}%;height:${b * 100}%` } })])));
  box.append(...at.map((o, i) => {
    const p = pics[order[i]], b = el('button', { type: 'button', className: 'pic', title: 'Tirer sur une autre pour les échanger', attrs: { 'aria-label': tr`Photo ${i + 1}`, style: spot(o, W, H) } }); let from = null, moved = false;
    if (p.im) { const c = el('canvas', { width: 160, height: Math.max(1, Math.round(160 / o.ar)) }), r = p.im.width / p.im.height, z = r > o.ar ? [c.height * r, c.height] : [160, 160 / r]; c.getContext('2d').drawImage(p.im, (160 - z[0]) / 2, (c.height - z[1]) / 2, ...z); b.append(c); } else b.append(I.raw(String(order[i] + 1)));
    const under = ev => { b.style.pointerEvents = 'none'; const q = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.pic, .cell'); b.style.pointerEvents = ''; return box.contains(q) ? q : null; }, back = () => { from = null; b.style.translate = ''; b.classList.remove('up'); box.querySelectorAll('.into').forEach(q => q.classList.remove('into')); };
    b.onpointerdown = ev => { if (ev.button || !ev.isPrimary) return; b.setPointerCapture(ev.pointerId); from = [ev.clientX, ev.clientY]; moved = false; };
    b.onpointermove = ev => { if (!from) return; const d = [ev.clientX - from[0], ev.clientY - from[1]]; if (!moved && Math.hypot(...d) < 6) return; moved = true; b.classList.add('up'); b.style.translate = `calc(-50% + ${d[0]}px) calc(-50% + ${d[1]}px)`; const q = under(ev); box.querySelectorAll('.into').forEach(z => z !== q && z.classList.remove('into')); q?.classList.add('into'); };
    b.onpointerup = ev => { if (!from) return; const q = moved && under(ev); back(); if (!q || q === b) return; q.dataset.c ? send(i, +q.dataset.c) : swap(i, [...box.querySelectorAll('.pic')].indexOf(q)); }; b.onpointercancel = back;
    b.onclick = () => { if (moved) { moved = false; return; } if (taken >= 0 && taken !== i) return swap(taken, i); if (mine && taken < 0) { cell = all[home(i)][4]; return draw(); } taken = taken === i ? -1 : i; mark(); };
    return b;
  }));
  const bars = (t, x, y, a, b, p) => { if (!t || typeof t !== 'object') return; const line = el('i', { className: t.v ? 'v' : 'h', tabIndex: 0, attrs: { role: 'separator', 'aria-label': 'Séparation, flèches pour la déplacer', 'aria-valuenow': Math.round(t.r * 100), style: t.v ? `left:${(x + a * t.r) * 100}%;top:${y * 100}%;height:${b * 100}%` : `top:${(y + b * t.r) * 100}%;left:${x * 100}%;width:${a * 100}%` } });
    let r = t.r; const put = v => L.edit(tree, p, q => ({ ...q, r: M.clamp(v, .1, .9) })); line.onpointerdown = ev => { ev.preventDefault(); line.setPointerCapture(ev.pointerId); line.grab = true; }; line.onpointermove = ev => { if (!line.grab) return; const q = box.getBoundingClientRect(); r = M.clamp(t.v ? ((ev.clientX - q.left) / q.width - x) / a : ((ev.clientY - q.top) / q.height - y) / b, .1, .9); for (const k of [1 / 2, 1 / 3, 2 / 3]) if (Math.abs(r - k) < .02) r = k; line.style[t.v ? 'left' : 'top'] = (t.v ? x + a * r : y + b * r) * 100 + '%'; tag(ev, `${Math.round(r * 100)} / ${Math.round(100 - r * 100)}`); };
    line.onpointerup = () => { if (line.grab) { line.grab = false; tag({ clientX: 0, clientY: 0 }, ''); save(put(r)); } }; line.onpointercancel = () => { line.grab = false; tag({ clientX: 0, clientY: 0 }, ''); }; line.onkeydown = ev => { const d = { ArrowLeft: -.02, ArrowUp: -.02, ArrowRight: .02, ArrowDown: .02 }[ev.key]; if (d) { ev.preventDefault(); ev.stopPropagation(); save(put(t.r + d)); } }; box.append(line);
    t.v ? (bars(t.a, x, y, a * t.r, b, p + 'a'), bars(t.b, x + a * t.r, y, a * (1 - t.r), b, p + 'b')) : (bars(t.a, x, y, a, b * t.r, p + 'a'), bars(t.b, x, y + b * t.r, a, b * (1 - t.r), p + 'b')); };
  if (mine) bars(tree, 0, 0, 1, 1, ''); mark();
  const take = ['swap', 'Échanger', () => { taken = taken < 0 ? first[here] + count[here] - 1 : -1; draw(); }, { on: taken >= 0, off: taken < 0 && !count[here], title: 'Échanger avec une autre case : touche ensuite sa nouvelle place' }], shape = ['magic', 'Selon la forme', () => { mont.auto = !mont.auto; taken = -1; go(mont.auto ? undefined : order); }, { on: mont.auto, title: 'Mettre chaque photo dans la case qui a sa forme' }], kind = all[here][5];
  if (!mine) return [el('p', { className: 'hint', textContent: "Tire une photo sur une autre pour les échanger, ou touche-les l'une après l'autre." }), el('div', { className: 'stay' }, box), ...(mont.k === 'whole' ? [] : [tools(shape)])];
  return [el('p', { className: 'hint', textContent: taken >= 0 ? 'Touche la nouvelle place de cette photo.' : 'Touche une case pour la couper, la vider ou y mettre une pile. Tire une photo pour la changer de place, un trait pour changer les tailles.' }), el('div', { className: 'stay' }, box), ...(all.some(q => L.isPile(q[5])) && L.wanted(tree, 2) > n ? [el('p', { className: 'hint', textContent: tr`Il te faut ${L.wanted(tree, 2)} photos pour tout remplir, tu en as ${n}.` })] : []), tools(['split', 'Couper en deux colonnes', () => cut(true), { off: all[here][2] < .2 || all.length > 11, title: 'Couper cette case en deux, côte à côte' }], ['splitH', 'Couper en deux lignes', () => cut(false), { off: all[here][3] < .2 || all.length > 11, title: "Couper cette case en deux, l'une sur l'autre" }], ['rect', 'Vide', () => set(count[here] ? 'void' : null), { on: !count[here], off: n < 2 && !!count[here], title: "Laisser de l'espace ici" }], ['layers', 'Pile', () => set(L.kindOf(!L.isPile(kind), shape_)), { on: L.isPile(kind), title: 'Mettre plusieurs photos les unes sur les autres' }], take, shape,
    ['trash', 'Enlever', () => { let t = L.removeLeaf(tree, cell); const l = L.leaves(t), open = l.filter(q => q[5] !== 'void'), next = l.find(q => q[4].startsWith(cell.slice(0, -1))); if (open.length < n && !open.some(q => L.isPile(q[5]))) { t = L.edit(t, next[4], k => L.kindOf(true, L.shapeOf(k))); toast('Il y a plus de photos que de cases : la case voisine devient une pile.'); } save(t); }, { danger: true, off: all.length < 2, title: 'Enlever cette case' }]), ...(kind === 'void' ? [] : [el('h2', { textContent: L.isPile(kind) ? 'Format de cette pile' : 'Format de cette case' }), el('div', { className: 'chips' }, ...[['Remplir', ''], ['Vertical', 'v'], ['Horizontal', 'h'], ['Carré', 's'], ['Comme la photo', 'o']].map(([t, s]) => btn(t, () => set(L.kindOf(L.isPile(kind), s)), { type: 'button', attrs: { 'aria-pressed': shape_ === s } })), all.length > 1 && btn('Pareil partout', () => save(all.reduce((t, q) => (q[5] === 'void' ? t : L.edit(t, q[4], k => L.kindOf(L.isPile(k), shape_))), tree)), { type: 'button', title: 'Donner ce format à toutes les cases' }))]),
    tools(['save', 'Enregistrer cette disposition', async () => { const mine = plans(), n = await askText('Enregistrer cette disposition', tr`Disposition ${mine.length + 1}`, 'Enregistrer'); if (!n) return; store.set('layouts', [...mine.filter(q => q.n !== n), { n, t: tree }].slice(-30)); store.set('layout', tree); go(); toast('Disposition enregistrée. Elle est dans la liste, au-dessus.'); }], ['reset', 'Recommencer', () => { cell = ''; save(null); }, { off: !myTree(), title: 'Revenir à une grille simple' }], known() >= 0 && ['trash', 'Oublier cette disposition', () => { const k = known(); store.set('layouts', plans().filter((_, i) => i !== k)); go(); }, { danger: true, title: tr`Supprimer « ${plans()[known()].n} » de tes dispositions` }])];
}
// Refait un panneau en gardant le bouton touché (hit) sous le doigt, même si des réglages apparaissent au-dessus.
function hold(scroll, body, hit, redo) {
  const topOf = n => { const r = n.getBoundingClientRect(); return (r.top + r.bottom - n.offsetHeight) / 2; }; // sa place sans l'animation d'appui : un bouton enfoncé est plus petit, et chaque clic faisait remonter la fenêtre
  const idOf = n => (n.closest('details')?.firstChild.textContent ?? '') + '|' + (n.title || n.textContent), same = id => [...body.querySelectorAll('button, summary')].filter(n => idOf(n) === id), from = hit?.isConnected && body.contains(hit) ? hit.closest('button') ?? hit.closest('details')?.firstChild : null, id = from && idOf(from), rank = from && same(id).indexOf(from), y = from && topOf(from);
  body.style.minHeight = ''; redo(); const to = from && same(id)[rank]; if (!to) return; const gap = () => Math.round(topOf(to) - y); if (Math.abs(gap()) > 1) scroll.scrollTop += gap(); if (gap() > 1) { body.style.minHeight = body.offsetHeight + Math.abs(gap()) + 'px'; scroll.scrollTop += gap(); } to.focus({ preventScroll: true });
}
// Un QR code dans le style voulu : à poser sur la photo, à ouvrir seul ou à enregistrer. Le logo Virage reste toujours dessus, à la place choisie.
function openQr() {
  let q = { k: 'Classique', o: {}, words: I.t('Scanne-moi'), place: 'mid', ...store.get('qr', {}), own: false }, own = null, mark = null, made = null, turn = 0; if (!Object.hasOwn(QRS, q.k)) q.k = 'Classique'; if (q.ink) q.o = { ink: q.ink }; delete q.ink; // o : ce qui change par rapport au style
 
  const line = el('input', { type: 'text', maxLength: 119, placeholder: 'Lien, texte ou numéro', attrs: { 'aria-label': 'Ce que contient le QR code' }, oninput: () => draw() }), view = el('canvas', { attrs: { role: 'img', 'aria-label': 'Aperçu du QR code' } }), say = el('p', { attrs: { role: 'status' } }), body = el('div'), file = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async ev => { const f = ev.target.files[0]; ev.target.value = ''; if (f) try { own = await createImageBitmap(f); set({ own: true }); disk.put('q:logo', f).catch(() => {}); } catch { toast(unreadable(f)); } } });
  let wifi = false; const field = (t, extra) => el('input', { type: 'text', maxLength: 63, placeholder: t, autocomplete: 'off', spellcheck: false, autocapitalize: 'off', attrs: { 'aria-label': t }, oninput: () => draw(), ...extra }), net = field('Nom du Wi-Fi', { maxLength: 32 }), pass = field('Mot de passe'), top = el('div'), ask_ = w => { wifi = w; top.replaceChildren(el('div', { className: 'chips' }, ...[['Lien ou texte', false], ['Wi-Fi', true]].map(([t, v]) => btn(t, () => { ask_(v); draw(); }, { type: 'button', attrs: { 'aria-pressed': v === w } }))), ...(w ? [net, pass] : [line])); (w ? net : line).focus(); };
  const text = () => { if (wifi) return wifiText(net.value, pass.value); const t = line.value.trim(); return /^([\w-]+\.)+[a-z]{2,}([/?#]\S*)?$/i.test(t) ? 'https://' + t : t; }, look = (k = q.k) => ({ ...QRS[k], ...(k === q.k ? q.o : {}) }); // sans https://, le téléphone montre un texte au lieu d'ouvrir le site
  const keep = () => store.set('qr', { k: q.k, o: q.o, words: q.words, own: q.own, place: q.place }), change = o => set({ o: { ...q.o, ...o } }), tiny = new Map();
  let hit = null; // ce qui vient d'être touché
  const set = o => {
    q = { ...q, ...o }; keep(); hold(d, body, hit, () => { controls(); draw(); });
  };
  let last; const draw = () => (last = paint()), paint = async () => {
    const id = ++turn, t = text(); made = null; if (!t) act.forEach(b => { b.disabled = true; });
    try { const c = await styledQr(t || 'https://virage-photo.pages.dev', look(), q.words.trim(), q.own ? own : null, mark, q.place); if (id !== turn) return; view.width = c.width; view.height = c.height; view.getContext('2d').drawImage(c, 0, 0); view.classList.toggle('faint', !t); say.textContent = I.t(t ? wifi ? 'Le mot de passe est écrit dans le QR code : donne-le seulement à tes invités.' : '' : wifi ? 'Écris le nom exact de ton Wi-Fi, majuscules comprises.' : 'Écris ton lien au-dessus : le QR code se dessine tout seul.'); if (t) { made = c; act.forEach(b => { b.disabled = false; }); } }
    catch { if (id === turn) { act.forEach(b => { b.disabled = true; }); view.classList.add('faint'); say.textContent = I.t('Trop long pour un QR code. Les accents et les émojis prennent plus de place.'); } }
  };
  const chip = (t, on, f) => btn(t, f, { type: 'button', attrs: { 'aria-pressed': on } }), controls = () => {
    const l = look(), base = ground(l).floor, dark = c => readable(c, base), fix = { ink: dark, ink2: dark, eyeInk: dark, bg: pale, bg2: pale }, off = (...k) => k.some(q => l[q] && fix[q](l[q]) !== l[q].toLowerCase()), pick = (id, key, hold = '#ffffff') => colorPick({ id: 'qr' + id, value: l[key] ?? hold, tint: fix[key], inks: fix[key] === dark ? INKS.slice(1) : fix[key] ? INKS.filter(c => c !== '#111111') : INKS, live: c => { q.o = { ...q.o, [key]: c }; draw(); }, done: c => change({ [key]: c }), settle: () => set({}) }), list = (all, key, now = l[key] ?? '') => el('div', { className: 'chips' }, ...Object.entries(all).map(([k, t]) => chip(t, now === k, () => change({ [key]: k }))));
    const small = k => { const id = JSON.stringify(look(k)); let c = tiny.get(id); if (!c) { tiny.set(id, c = el('canvas')); styledQr('Virage', look(k), '', null, mark).then(b => { const z = 150 / b.height; c.width = b.width * z; c.height = 150; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(b, 0, 0, c.width, 150); }); } return c; }; // une vignette par style, gardée : tout redessiner à chaque réglage ferait ramer un téléphone
    const back = btn('Revenir au style de départ', () => set({ o: {} }), { type: 'button', className: 'back', disabled: !Object.keys(q.o).length }), fade = (id, from, to, dir, second) => [el('div', { className: 'chips' }, chip('Couleur unie', !l[to], () => change({ [to]: null })), chip('Dégradé', !!l[to], () => l[to] || change({ [to]: second }))), ...(l[to] ? [el('p', { textContent: 'Deuxième couleur' }), pick(id + '2', to), el('div', { className: 'chips' }, chip('En ligne', l[dir] !== 'r', () => l[dir] === 'r' && change({ [dir]: 45 })), chip('En cercle', l[dir] === 'r', () => change({ [dir]: 'r' }))), ...(l[dir] === 'r' ? [] : [dial(() => angleOf(look()[dir]), v => { q.o = { ...q.o, [dir]: v }; }, { dflt: angleOf(QRS[q.k][dir]), redraw: draw, done: () => { keep(); back.disabled = false; } })])] : [])];
    body.replaceChildren(el('h2', { textContent: 'Style' }), el('div', { className: 'qrs' }, ...Object.keys(QRS).map(k => el('button', { type: 'button', onclick: () => set({ k, o: {} }), attrs: { 'aria-pressed': k === q.k } }, small(k), el('span', { textContent: k })))), back,
      el('h2', { textContent: 'Personnaliser' }), more('qrs', 'Forme derrière', el('div', { className: 'chips' }, chip('Aucune', !QRBACKS[l.frame], () => QRBACKS[l.frame] && change({ frame: '' })), ...Object.entries(QRBACKS).map(([k, [t]]) => chip(t, l.frame === k, () => change({ frame: k })))), ...(QRBACKS[l.frame] ? [el('div', { className: 'chips' }, chip('Remplir de points', l.full !== false, () => change({ full: l.full === false }))), el('p', { textContent: 'Couleur du contour' }), pick('sc', 'fc', l.ink)] : [])),
      more('qrc', 'Couleur', pick('ink', 'ink'), ...fade('ink', 'ink', 'ink2', 'dir', '#5b2fc4'), ...(off('ink', 'ink2') ? [el('p', { className: 'hint', textContent: 'Trop claire pour ce fond : elle est foncée juste ce qu\'il faut pour que les téléphones arrivent à lire.' })] : [])),
      more('qrf', 'Fond', pick('bg', 'bg'), ...fade('bg', 'bg', 'bg2', 'bdir', '#ffd9d2'), ...(off('bg', 'bg2') ? [el('p', { className: 'hint', textContent: "Un fond trop foncé est éclairci : beaucoup de téléphones ne lisent pas un code clair sur fond sombre. Pour du sombre, change plutôt la couleur du cadre." })] : [])),
      more('qrd', 'Forme des points', list(DOTS, 'dots'), el('p', { textContent: 'Les trois repères' }), list(EYES, 'eye', l.eye ?? (l.dots === 'round' ? 'round' : l.dots ? 'soft' : 'sq')), el('div', { className: 'chips' }, chip('Même couleur', !l.eyeInk, () => change({ eyeInk: null })), chip('Une autre couleur', !!l.eyeInk, () => l.eyeInk || change({ eyeInk: '#c2294a' }))), ...(l.eyeInk ? [pick('eye', 'eyeInk')] : [])),
      more('qrb', 'Cadre', list(FRAMES, 'frame'), ...(FRAMES[l.frame] && l.frame ? [el('p', { textContent: 'Couleur du cadre' }), pick('fc', 'fc', l.ink)] : [])),
      ...(l.frame && l.frame !== 'film' ? [el('label', {}, 'Légende', el('input', { type: 'text', maxLength: 40, value: q.words, oninput: ev => { q.words = ev.target.value; keep(); draw(); } }))] : []),
      el('h2', { textContent: 'Ton logo' }), el('div', { className: 'chips' }, ...(q.own ? [btn('Changer de logo', () => file.click(), { type: 'button' }), btn('Retirer', () => set({ own: false }), { type: 'button' })] : [btn('Mettre ton logo au centre', () => (own ? set({ own: true }) : file.click()), { type: 'button' })])),
      el('h2', { textContent: 'Logo Virage' }), el('div', { className: 'chips' }, ...[['mid', q.own ? 'Sur ton logo' : 'Au centre'], ['corner', 'En bas à droite'], ['under', 'Sous le QR code']].map(([k, t]) => chip(t, q.place === k, () => set({ place: k })))));
  };
  const png = async () => new File([await new Promise(ok => made.toBlob(ok, 'image/png'))], 'QR code.png', { type: 'image/png' }), use = (t, f, primary) => btn(t, async () => { await last; if (!made) return; const c = made, g = await png(); d.close(); f(g, c); }, { type: 'button', className: primary ? 'primary' : '' });
  const act = [use('Enregistrer', g => save([g]).then(() => toast('QR code enregistré.')), !cur), use(cur ? 'Poser sur la photo' : 'Retoucher', (g, c) => { if (!cur) return addFiles([Object.assign(g, { fresh: true })]); goTab('layers'); addImages([g], { s: M.clamp(7 * c.width / c.cell / Math.max(...frame()), .25, .9) }); }, !!cur)]; // au moins 7 pixels par case, sinon il est illisible sur une petite photo
  const d = el('dialog', { className: 'light ask qrDlg', attrs: { 'aria-label': 'QR code' }, onclose: () => { d.remove(); turn++; }, onpointerdown: ev => { hit = ev.target; }, onkeydown: ev => { hit = ev.target; }, onclick: ev => { if (ev.target === d) d.close(); } }, el('h2', { textContent: 'QR code' }), top, el('div', { className: 'qrView' }, view), say, body, file, el('menu', {}, btn('Annuler', () => d.close(), { type: 'button' }), ...act)); document.body.append(d); d.showModal(); ask_(false); const im = new Image(); im.src = 'icons/logo.svg'; Promise.all([im.decode().then(() => { mark = im; }), disk.get('q:logo').then(async f => { if (f) { own = await createImageBitmap(f); q.own = store.get('qr', {}).own === true; } })]).catch(err => console.warn(err)).finally(() => { controls(); draw(); });
}
// Scanner : la feuille est trouvée, on ajuste les coins au besoin, et la page à plat s'ouvre comme une nouvelle photo. Celle de départ ne change pas.
async function openScan() {
  if (busy) return; if (!cur || home) { toast("Ouvre d'abord la photo de ton document."); return pickFiles(); }
  const p = cur, load = Object.assign(document.createElement('canvas'), { width: 0 }); let im; busy = true; $('#stage').classList.add('working');
  try { await washColors(p.e); im = await createImageBitmap(await renderFile(engine, p, { ...PLAIN, quality: 98, size: 3508 })); } catch (err) { console.warn(err); toast(err.message); } finally { busy = false; $('#stage').classList.remove('working'); } if (!im) return;
  const full = (max, c = load) => { const k = Math.min(1, max / Math.max(im.width, im.height)); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height); };
  const view = el('canvas'), little = full(640, view), found = Scan.findPage(little), c = structuredClone(found ?? Scan.EDGE); let mode = store.get('scan', 'color'), turn = 0;
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), shape = document.createElementNS(NS, 'polygon'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none'); svg.append(shape);
  const lens = el('canvas', { width: 220, height: 220, className: 'lens', hidden: true }), looks = el('div', { className: 'qrs' });
  const flat = (from, max) => { const r = Scan.flatten(from, c, ...Scan.sizeOf(c, im.width, im.height, max)); if (mode !== 'photo') Scan.clean(r, mode); return new ImageData(r.data, r.width, r.height); };
  const MODES = { color: 'Couleur', ink: 'Noir et blanc', photo: 'Sans nettoyage' }, thumbs = () => { const id = ++turn; setTimeout(() => { if (id !== turn) return; const was = mode; looks.replaceChildren(...Object.entries(MODES).map(([k, t]) => { mode = k; return el('button', { type: 'button', onclick: () => { mode = k; store.set('scan', k); thumbs(); }, attrs: { 'aria-pressed': k === was } }, pic(flat(little, 300)), el('span', { textContent: t })); })); mode = was; }); };
  const place = () => { shape.setAttribute('points', c.map(q => q.map(v => v * 100).join(',')).join(' ')); dots.forEach((b, i) => { b.style.left = c[i][0] * 100 + '%'; b.style.top = c[i][1] * 100 + '%'; }); };
  const put = (i, x, y) => { const was = c[i]; c[i] = [M.clamp(x, 0, 1), M.clamp(y, 0, 1)]; if (!Scan.convex(c)) c[i] = was; place(); };
  const look = i => { const x = lens.getContext('2d'), s = Math.min(im.width, im.height) * .16, [u, v] = c[i]; lens.hidden = i < 0; x.fillStyle = '#000'; x.fillRect(0, 0, 220, 220); x.drawImage(im, u * im.width - s / 2, v * im.height - s / 2, s, s, 0, 0, 220, 220); x.strokeStyle = '#b89cff'; x.lineWidth = 3; x.beginPath(); x.moveTo(110, 60); x.lineTo(110, 160); x.moveTo(60, 110); x.lineTo(160, 110); x.stroke(); lens.classList.toggle('right', u < .5); };
  const dots = ['en haut à gauche', 'en haut à droite', 'en bas à droite', 'en bas à gauche'].map((t, i) => { let hold = null; const b = btn('', () => {}, { type: 'button', attrs: { 'aria-label': tr`Coin ${I.t(t)}. Flèches pour déplacer` } }), at = ev => { const r = view.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height]; };
    b.onpointerdown = ev => { if (ev.button || !ev.isPrimary) return; ev.preventDefault(); b.focus({ preventScroll: true, focusVisible: false }); b.setPointerCapture(ev.pointerId); const [x, y] = at(ev); hold = [c[i][0] - x, c[i][1] - y]; look(i); }; b.onpointermove = ev => { if (!hold) return; const [x, y] = at(ev); put(i, x + hold[0], y + hold[1]); look(i); }; b.onpointerup = b.onpointercancel = () => { if (hold) { hold = null; lens.hidden = true; thumbs(); } };
    b.addEventListener('touchstart', ev => ev.preventDefault(), { passive: false }); // sans ça, le navigateur garde la fin du geste pour lui et avale l'appui suivant
    b.onkeydown = ev => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key]; if (!d) return; ev.preventDefault(); ev.stopPropagation(); put(i, c[i][0] + d[0] * .004, c[i][1] + d[1] * .004); thumbs(); }; return b; });
  const go = btn('Scanner', async () => { go.disabled = true; go.textContent = I.t('Un instant…'); await new Promise(r => setTimeout(r, 30));
    try { const k = pic(flat(full(3508), 3508)), b = await new Promise(r => k.toBlob(r, 'image/jpeg', .92)); k.width = load.width = 0; if (!b) throw new Error("L'appareil manque de mémoire. Ferme d'autres photos et réessaie."); d.close(); await addFiles([Object.assign(new File([b], fileName(p.file) + ' scan.jpg', { type: 'image/jpeg' }), { fresh: true })]); toast('Page scannée. Pour un seul PDF : scanne les autres pages, puis exporte-les ensemble.'); } catch (err) { console.warn(err); toast(err.message); go.disabled = false; go.textContent = I.t('Scanner'); } }, { type: 'button', className: 'primary' });
  const d = el('dialog', { className: 'light ask scanDlg', attrs: { 'aria-label': 'Scanner un document' }, onclose: () => { d.remove(); turn++; im.close(); } }, el('h2', { textContent: 'Scanner un document' }), el('p', { className: 'hint', textContent: found ? 'Page trouvée. Ajuste les coins si besoin.' : 'Page pas trouvée : place les quatre coins toi-même.' }), el('div', { className: 'sheet', attrs: { style: `aspect-ratio:${im.width}/${im.height}` } }, view, svg, ...dots, lens), looks, el('menu', {}, btn('Annuler', () => d.close(), { type: 'button' }), go));
  document.body.append(d); place(); thumbs(); d.showModal();
}
function addText(o = {}) { // clair sur sombre, sombre sur clair
  const d = probe(cur.e, 12).data; let y = 0; for (let i = 0; i < d.length; i += 4) y += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2] + (255 - d[i + 3]);
  const pale = y / (d.length / 4) > 150; addLayer({ t: 'text', text: I.t('Ton texte'), s: .08, f: 'Moderne', b: true, c: pale ? '#111111' : '#ffffff', ...(pale ? {} : { sh: true }), ...o }); $('#words')?.select();
}
// Retoucher un calque seul, avec tous les outils de la photo. L'image de départ et les réglages restent dans le calque (src) : on peut y revenir.
let home = null; // { p : la photo, i : le calque, id, raw : image de départ, base : calque image de départ, was : texte ou forme d'origine }
const genOf = e => (P.byAI(e) ? { gen: true } : {}); // un calque fait d'une photo retouchée à l'IA garde l'info
const fileName = f => f.name.replace(/\.[^.]+$/, '').slice(0, 60);
const layerName = q => (q.nm || q.t === 'dir' ? q.nm || I.t('Dossier') : q.src?.was ? layerName(q.src.was) : q.bg ? I.t('Fond') : q.t === 'text' ? q.text.split('\n')[0].slice(0, 30) || I.t('Texte vide') : q.t === 'img' ? I.t('Image') : I.t(L.SHAPES[q.t]));
async function openLayer(i, to = 'brush') {
  if (busy || thinking || home) return; const p = cur, l = p.e.layers[i], name = layerName(l); if (l.t === 'dir') return; let raw, base = l;
  try {
    if (l.t === 'img') { raw = l.src && await disk.get(l.src.id).catch(() => null); if (!raw) { raw = await disk.get(l.id); if (l.src) base = { ...l, src: undefined }; } }
    else { const r = L.raster(l, ...frame()); base = r.layer; raw = await new Promise(ok => r.c.toBlob(ok, 'image/png')); }
    if (!raw) throw new Error('image absente');
  } catch (err) { console.warn(err); return toast("Ce calque ne s'ouvre pas : son image est introuvable sur cet appareil."); }
  const file = raw.name ? raw : new File([raw], name + '.png', { type: raw.type }), sub = { sub: true, key: 'calque', file, e: { ...complete(base.src?.e ?? { bInt: 100, bCov: 100 }), under: true }, undo: [], redo: [], thumb: el('canvas'), btn: el('button') }; sub.saved = snap(sub);
  home = { p, i, raw: file, base, id: base.src?.id ?? base.id, was: base.src?.was ?? (l.t === 'img' ? undefined : l) }; if (tab !== to) goTab(to); await show(sub);
  if (cur !== sub) { home = null; return; } document.body.classList.add('sub'); $('#subName').textContent = tr`Calque « ${name} »`;
}
async function closeLayer(keep) {
  if (!home || busy || thinking) return; const { p, i, raw, base, was, fresh } = home, sub = cur; let done = null, id = home.id;
  if (keep && (sub.undo.length || base.src)) {
    busy = true; $('#stage').classList.add('working');
    try { await washColors(sub.e); const f = await renderFile(engine, sub, { ...PLAIN, type: 'png', size: 4096 }), { layer } = await L.addImage(f, await createImageBitmap(f)); if (!id) id = (await L.addImage(raw, await createImageBitmap(raw))).layer.id; done = { ...base, ...layer, ...genOf(sub.e), s: base.s * sub.e.crop.w, src: { id, e: sub.e, ...(was ? { was } : {}) } }; }
    catch (err) { console.warn(err); toast("Le calque n'a pas pu être enregistré. Tes retouches sont encore là, réessaie."); return; } finally { busy = false; $('#stage').classList.remove('working'); }
  }
  home = null; document.body.classList.remove('sub'); if (tab !== 'layers') goTab('layers'); await show(p); if (cur !== p) return; if (!done && fresh) return travel('undo', 'redo'); if (done) p.e.layers[i] = done; sel = i; commit(); refresh();
}
async function plainLayer() { // enlève tout ce qui a été fait au calque, sans toucher à sa place
  const l = cur.e.layers[sel], { was, id } = l.src; let next; if (was) next = { ...was, x: l.x, y: l.y, a: l.a, o: l.o, nm: l.nm, g: l.g };
  else { try { const b = await createImageBitmap(await disk.get(id)); next = { ...l, id, w: b.width, h: b.height, src: undefined }; b.close(); } catch { return toast("L'image de départ est introuvable sur cet appareil."); } }
  cur.e.layers[sel] = next; await L.loadImages(cur.e.layers, f => createImageBitmap(f)); commit(); refresh();
}
// Sur quoi portent les outils : la photo, ou un de ses calques.
// Miniature d'un calque, seul sur un damier : trois calques « Image » se distinguent d'un coup d'œil.
const peeks = new Map();
function peek(l) {
  const key = JSON.stringify(l) + (l.id && L.picture(l.id) ? 1 : 0); let c = peeks.get(key);
  if (!c) { c = el('canvas', { width: 72, height: 72 }); try { const [ow, oh] = frame(), k = 100 / Math.max(ow, oh), r = L.raster({ ...l, bm: '', off: false }, ow * k, oh * k).c, z = Math.min(72 / r.width, 72 / r.height); c.getContext('2d').drawImage(r, (72 - r.width * z) / 2, (72 - r.height * z) / 2, r.width * z, r.height * z); r.width = 0; } catch (err) { console.warn(err); } if (peeks.size > 80) peeks.clear(); peeks.set(key, c); }
  const n = el('canvas', { width: 72, height: 72, className: 'peek' }); n.getContext('2d').drawImage(c, 0, 0); return n;
}
const photoPeek = () => { const n = el('canvas', { width: 72, height: 72, className: 'peek' }), t = cur.thumb, z = Math.max(72 / t.width, 72 / t.height); n.getContext('2d').drawImage(t, (72 - t.width * z) / 2, (72 - t.height * z) / 2, t.width * z, t.height * z); return n; };
// « Tu retouches : La photo » ; un clic ouvre la liste des calques, du dessus vers le dessous, la photo en dernier.
const target = () => (home || ['layers', 'crop'].includes(tab) || !cur.e.layers.some(q => q.t !== 'dir') ? [] : [el('button', { className: 'target', title: 'Choisir ce que tu retouches', onclick: ev => popMenu([...cur.e.layers.map((q, i) => q.t !== 'dir' && [peek(q), I.raw(layerName(q)), () => openLayer(i, tab)]).filter(Boolean).reverse(), [photoPeek(), 'La photo', () => {}, false, true]], 0, 0, ev.currentTarget), attrs: { 'aria-haspopup': 'menu' } }, photoPeek(), el('span', {}, el('small', { textContent: 'Tu retouches' }), el('b', { textContent: 'La photo' })), icon('down'))]);
// Copier, couper, coller, dupliquer, renommer, supprimer : le même geste pour une zone peinte et pour un calque.
let clipped = null; // ce qui a été copié. Le presse-papiers n'en garde que l'étiquette : si on copie autre chose ailleurs, c'est l'autre chose qui se colle.
const thing = () => (tab === 'layers' && cur.e.layers[sel] ? 'layer' : tab === 'brush' && brush.mode === 'adjust' && (cur.e.strokes.some(q => !q.c && (q.z ?? 0) === brush.zone) || changed(['zone'])) ? 'zone' : '');
function takeThing(ev) { // événement « copy » ou « cut » du navigateur : immédiat, sans autorisation
  const k = thing(), i = brush.zone; clipped = k === 'layer' ? { k, d: L.copy(cur.e.layers, sel) } : { k, z: structuredClone(zone()), s: structuredClone(cur.e.strokes.filter(q => !q.c && (q.z ?? 0) === i).map(({ su, ...q }) => q)) };
  clipped.mark = `Virage ${disk.newId()}`; ev.clipboardData.setData('text/plain', clipped.mark); ev.preventDefault(); if (ev.type === 'cut') k === 'layer' ? dropLayer() : dropZone(); toast(k === 'layer' ? 'Calque copié. Ctrl + V le colle, ici ou sur une autre photo.' : 'Zone copiée. Ctrl + V la colle, ici ou sur une autre photo.');
}
async function putThing() {
  const p = cur; if (clipped.k === 'layer') {
    if (home) return toast('Termine ce calque avant de coller.'); await L.loadImages(clipped.d, f => createImageBitmap(f)); if (p !== cur) return; goTab('layers'); const b = L.copy(clipped.d, clipped.d.length - 1), list = p.e.layers; for (const q of b) { if (!q.bg) { q.x += .04; q.y += .04; } if (q.g && ![...b, ...list].some(d => d.t === 'dir' && d.id === q.g)) delete q.g; }
    list.splice(sel < 0 ? list.length : sel + 1, 0, ...b); sel = (sel < 0 ? list.length : sel + 1 + b.length) - 1; commit(); return refresh();
  }
  await K.load(clipped.s.flatMap(q => [q.m, q.k]).filter(Boolean)); if (p !== cur) return; const z = freeZone(structuredClone({ ...clipped.z, n: undefined })); if (z === null) return; p.e.strokes = [...p.e.strokes, ...structuredClone(clipped.s).map(q => ({ ...q, z }))]; goTab('brush'); brush.mode = 'adjust'; brush.zone = z; delete p.e.zones[z].n; if (clipped.z.n) nameZone(clipped.z.n.replace(/ \d+$/, '')); commit(); refresh(); flashZone(z);
}
for (const t of ['copy', 'cut']) addEventListener(t, ev => { if (cur && !busy && thing() && !(tab === 'brush' && cur.e.sel) && !document.querySelector('dialog[open]') && !ev.target.matches?.('textarea, input:not([type=range])') && !getSelection().toString()) takeThing(ev); });
function dropZone() { cutZone(brush.zone); commit(); refresh(); toast('Zone supprimée. « Annuler » la remet.'); }
function dropLayer() { const b = L.block(cur.e.layers, sel), dir = cur.e.layers[sel]?.t === 'dir'; cur.e.layers = cur.e.layers.filter(q => !b.includes(q)); toast(dir ? 'Dossier supprimé avec son contenu. « Annuler » le remet.' : 'Calque supprimé. « Annuler » le remet.'); sel = Math.min(sel, cur.e.layers.length - 1); commit(); refresh(); }
$('#layerFile').oncancel = () => { backImage = false; };
$('#layerFile').onchange = async ev => {
  const all = [...ev.target.files]; ev.target.value = ''; if (cur) await addImages(all);
};

// ---------- Montage : plusieurs photos dans une image ----------
function place_(e, W, H, perm) { // range les images d'après mont ; perm : ordre voulu
  const imgs = e.layers.filter(l => l.t === 'img' && !l.bh), fond = L.backdrop(mont.skin, mont.o.bg), order = perm ?? seating(imgs.map(l => l.w / l.h), W, H), sorted = order.map(i => imgs[i]); let at = 0;
  e.layers = e.layers.map(l => { if (l.t !== 'img' || l.bh) return l; const { g, ...q } = sorted[at++]; return l.g ? { ...q, g: l.g } : q; }).filter(l => !l.skin && !(l.bg && !l.bh && (fond || mont.o.bg === false))); if (fond) e.layers.unshift(fond); sel = -1;
  const now = e.layers.filter(l => l.t === 'img' && !l.bh); spots(now.length, W, H, now.map(l => l.w / l.h)).forEach((o, i) => { Object.assign(now[i], o); for (const k in now[i]) if (now[i][k] === undefined) delete now[i][k]; });
}
let deck = []; // photos ouvertes, dans l'ordre choisi pour le montage
const deckNow = () => { const v = visible().slice(0, 12); return (deck = [...deck.filter(p => v.includes(p)), ...v.filter(p => !deck.includes(p))]); };
let awaiting = false; // montage demandé, en attente de photos
async function montage() {
  const list = deckNow(); $('#newDlg').close(); if (busy) return;
  if (list.length < 2) { awaiting = true; toast('Choisis les photos du montage, deux ou plus.'); return pickFiles(); }
  const layers = [], { w, h, c } = blank; busy = true; loadId++; $('#stage').classList.add('working'); toast('Montage en cours…');
  try { // chaque photo entre avec ses réglages
    for (const p of list) { await loadInEngine(p); await washColors(p.e); const f = await renderFile(engine, p, { ...PLAIN, type: 'jpg', quality: 92, size: 2400 }); layers.push({ ...(await L.addImage(f, await createImageBitmap(f))).layer, ...genOf(p.e), nm: fileName(p.file) }); }
  } catch (err) { console.warn(err); toast(err.message); layers.length = 0; } finally { busy = false; $('#stage').classList.remove('working'); }
  if (layers.length < 2) return cur && show(cur);
  const e = { layers: layers.map(l => ({ x: 0, y: 0, a: 0, o: 100, c: '#ffffff', ...l })) }; place_(e, w, h); await create({ ...blank, c: mont.o.bg === false ? '' : c }, 'Montage', e); toast('Montage prêt. Touche une photo pour la déplacer, la tourner ou la recadrer.');
}

// ---------- Créer à partir de rien ----------
const SIZES = [['Post', 1080, 1350], ['Carré', 1080, 1080], ['Story', 1080, 1920], ['Miniature vidéo', 1280, 720], ['Écran', 1920, 1080], ['Affiche A4', 2480, 3508]];
let blank = { w: 1080, h: 1350, c: '#ffffff' };
async function newImage({ id, w, h, c, name }, e) {
  const k = el('canvas', { width: w, height: h }), x = k.getContext('2d'); if (c) { x.fillStyle = c; x.fillRect(0, 0, w, h); }
  const b = await new Promise(r => k.toBlob(r, 'image/png')); k.width = 0; if (!b) return toast(tr`${w} × ${h} px, c'est trop grand pour cet appareil.`);
  await addFiles([Object.assign(new File([b], name + '.png', { type: 'image/png' }), { key: 'e:new-' + id, fresh: true, ...(e && { e }) })]); goTab('layers');
}
// ---------- Fusionner des photos d'une même scène ----------
const MERGES = { // nom, icône, ce qu'il faut, nombre minimum
  pano: ['Panorama', 'wide', "Tourne sur place en prenant 2 à 12 photos, avec un tiers de l'image en commun à chaque fois. L'ordre n'a pas d'importance.", 2],
  people: ['Enlever les passants', 'person', 'Au moins 3 photos du même endroit. Ce qui ne reste pas en place disparaît.', 3], hdr: ['Ciel et ombres (HDR)', 'light', "La même vue, plus claire et plus sombre : le résultat garde les détails partout.", 2],
  focus: ['Tout net', 'circle', 'La même vue, avec la mise au point à des distances différentes. Utile en macro.', 2], clean: ['Moins de bruit', 'detail', 'Une rafale prise de nuit. Plus il y a de photos, plus le grain baisse.', 2],
  long: ['Pose longue', 'drop', "Une rafale sur de l'eau, une foule ou des nuages : le mouvement devient flou.", 3], light: ['Traînées de lumière', 'star', "Étoiles, phares ou feux d'artifice : tout ce qui brille s'additionne.", 2],
};
let fusion = 'people', apart = new Set(); // apart : photos mises de côté
const fuser = remote(() => new Worker(new URL('merge.worker.js', import.meta.url), { type: 'module' })), batch = () => visible().filter(p => !apart.has(p.key)).slice(0, 12);
function mergePanel() {
  const l = batch(), need = MERGES[fusion][3], go = $('#newGo'); go.textContent = I.t(visible().length > 1 ? 'Fusionner' : 'Choisir des photos'); go.disabled = visible().length > 1 && l.length < need;
  return [el('p', { textContent: "Plusieurs photos de la même scène, prises à la suite, en donnent une seule. Même à main levée : l'app les recale." }), tools(...Object.entries(MERGES).map(([k, [n, i]]) => [i, n, () => { fusion = k; newPanel(); }, { on: fusion === k }])), el('p', { className: 'hint', textContent: MERGES[fusion][2] }),
    ...(visible().length > 1 ? [el('h2', { textContent: tr`Photos à fusionner : ${l.length}` }), el('div', { className: 'picks' }, ...visible().slice(0, 24).map(p => { const on = l.includes(p), c = el('canvas', { width: p.thumb.width, height: p.thumb.height }); if (c.width) c.getContext('2d').drawImage(p.thumb, 0, 0); return el('button', { type: 'button', title: I.raw(p.file.name), onclick: () => { on ? apart.add(p.key) : apart.delete(p.key); newPanel(); }, attrs: { 'aria-pressed': on, 'aria-label': p.file.name } }, c); })), ...(l.length < need ? [el('p', { textContent: tr`Il en faut au moins ${need}.` })] : [])] : [])];
}
async function mergePhotos() {
  const list = batch(); if (busy) return; if (visible().length < 2) { $('#newDlg').close(); awaiting = 'merge'; toast('Choisis les photos à fusionner.'); return pickFiles(); }
  if (list.length < MERGES[fusion][3]) return; $('#newDlg').close(); busy = true; loadId++; $('#stage').classList.add('working'); const small = matchMedia('(pointer: coarse)').matches, size = fusion === 'pano' ? Math.min(small ? 2560 : 4096, Math.round(Math.sqrt((small ? 24e6 : 80e6) / list.length * 4 / 3))) : fusion === 'hdr' || fusion === 'focus' ? (small ? 2048 : 3200) : small ? 2560 : 4096, images = []; let file; // ce que la mémoire d'un téléphone ou d'un PC courant supporte
  try {
    for (const [i, p] of list.entries()) { toast(tr`Photo ${i + 1} sur ${list.length}…`); await loadInEngine(p); await washColors(p.e); images.push(await createImageBitmap(await renderFile(engine, p, { ...PLAIN, quality: 98, size }))); }
    const { width: w, height: h } = images[0]; if (images.some(q => Math.abs(q.width - w) > 2 || Math.abs(q.height - h) > 2)) throw new Error("Ces photos n'ont pas la même taille. Prends-les dans le même sens, sans les recadrer.");
    toast('Fusion en cours…'); const r = await fuser({ kind: fusion, images: [...images], room: small ? 8192 : 16000, area: small ? 12e6 : 32e6 }, images), c = el('canvas', { width: r.w, height: r.h }); c.getContext('2d').putImageData(new ImageData(r.data, r.w, r.h), 0, 0);
    const b = await new Promise(q => c.toBlob(q, 'image/jpeg', .98)); c.width = 0; if (!b) throw new Error(tr`${r.w} × ${r.h} px, c'est trop grand pour cet appareil.`); file = Object.assign(new File([b], `${I.t(MERGES[fusion][0])}.jpg`, { type: 'image/jpeg' }), { fresh: true });
  } catch (err) { console.warn(err); images.forEach(q => q.close()); const odd = err.message.match(/^apart ?([\d,]*)$/)?.[1]; if (odd) for (const i of odd.split(',')) apart.add(list[i].key); toast(odd ? 'Certaines photos ne se raccordent pas aux autres : je les ai mises de côté. Relance pour assembler le reste.' : odd === '' ? "Ces photos ne se raccordent pas. Il faut environ un tiers de l'image en commun, et tourner sans se déplacer." : err.message); } finally { busy = false; $('#stage').classList.remove('working'); }
  if (!file) return cur && show(cur); await addFiles([file]); toast('Fusion prête. Tes photos de départ sont toujours là.');
}
let making = 'blank'; // ce que fabrique la fenêtre « Créer » : une image vide, un montage ou une fusion
function openNew(what) { making = typeof what === 'string' ? what : visible().length > 1 ? making : 'blank'; newPanel(); if (!$('#newDlg').open) $('#newDlg').showModal(); }
let newHit = null; $('#newDlg').addEventListener('pointerdown', ev => { newHit = ev.target; }); $('#newDlg').addEventListener('keydown', ev => { newHit = ev.target; });
const newPanel = () => hold($('#newDlg'), $('#newBody'), newHit, newPanel_);
function newPanel_() {
  const made = store.get('made', []), set = o => { blank = { ...blank, ...o }; newPanel(); }, num = (k, t) => el('label', {}, t, el('input', { type: 'number', min: 16, max: 8192, value: blank[k], onchange: ev => set({ [k]: M.clamp(Math.round(+ev.target.value) || 1080, 16, 8192) }) }));
  const mount = making === 'mont'; $('#newGo').textContent = I.t(mount ? 'Faire le montage' : 'Créer');
  const ground = [el('div', { className: 'inks' }, btn('', () => set({ c: '' }), { type: 'button', className: 'none', title: 'Transparent', attrs: { 'aria-label': 'Fond transparent', 'aria-pressed': !blank.c } }), ...INKS.map(c => btn('', () => set({ c }), { type: 'button', title: c, attrs: { 'aria-label': tr`Fond ${c}`, 'aria-pressed': c === blank.c, style: `--c:${c}` } }))), more('newc', 'Cercle des couleurs', colorWheel(blank.c || '#ffffff', v => { blank.c = v; }, () => {}))];
  $('#newGo').disabled = false; const extra = making === 'merge' ? mergePanel() : null;
  $('#newBody').replaceChildren(...[seg(...[['blank', 'Image vide'], ['mont', 'Montage'], ['merge', 'Fusionner']].map(([k, t]) => btn(t, () => { making = k; newPanel(); }, { type: 'button', attrs: { 'aria-pressed': making === k } })), btn('QR code', () => { $('#newDlg').close(); openQr(); }, { type: 'button' }))], ...(extra ?? [el('div', { className: 'goals' }, ...SIZES.map(([n, w, h]) => { const z = 34 / Math.max(w, h); return el('button', { type: 'button', onclick: () => set({ w, h }), attrs: { 'aria-pressed': blank.w === w && blank.h === h } }, el('i', { className: 'full', attrs: { style: `width:${w * z}px;height:${h * z}px` } }), n); })),
    el('div', { className: 'row nums' }, num('w', 'Largeur'), num('h', 'Hauteur')), ...(mount ? [] : [el('h2', { textContent: 'Fond' }), ...ground]),
    ...(mount ? [el('p', { textContent: visible().length > 1 ? tr`Avec tes ${Math.min(12, visible().length)} photos ouvertes, au format choisi ci-dessus. Tout reste modifiable ensuite.` : 'Choisis une disposition, puis tes photos.' })] : []),
    ...(mount ? arranger(() => (visible().length > 1 ? deckNow().map(p => ({ ar: p.thumb.width / p.thumb.height || 1, im: p.thumb })) : Array.from({ length: mont.k === 'mine' && myTree() ? M.clamp(L.wanted(myTree()), 2, 12) : 4 }, () => ({ ar: 1 }))), blank.w, blank.h, perm => { if (perm && visible().length > 1) deck = perm.map(i => deckNow()[i]); newPanel(); }) : []),
    ...(made.length ? [el('h2', { textContent: 'Tes créations' }), el('div', { className: 'stack' }, ...made.map(m => el('div', {}, btn(`${m.name}, ${m.w} × ${m.h}`, () => { $('#newDlg').close(); newImage(m); }, { type: 'button', className: 'name' }),
      el('button', { className: 'ghost danger', title: 'Supprimer', onclick: async () => { if (!await ask('Supprimer cette création ?', tr`« ${m.name} » sera effacée pour de bon.`, 'Supprimer', true)) return; store.set('made', store.get('made', []).filter(q => q.id !== m.id)); const p = photos.find(q => q.key === 'e:new-' + m.id); if (p) closePhoto(p); try { localStorage.removeItem('e:new-' + m.id); } catch { /* stockage bloqué */ } newPanel(); }, attrs: { 'aria-label': tr`Supprimer ${m.name}` } }, icon('trash')))))] : [])]));
}
function create(o, word, e) {
  const made = store.get('made', []), m = { ...o, id: Date.now().toString(36), name: `${word} ${Math.max(0, ...made.filter(q => q.name.startsWith(word)).map(q => +q.name.match(/\d+$/)?.[0] || 0)) + 1}` };
  store.set('made', [m, ...made]); return newImage(m, e);
}
$('#newGo').onclick = () => { if (making === 'mont') return montage(); if (making === 'merge') return mergePhotos(); $('#newDlg').close(); create(blank, 'Création'); };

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
  toast([done.length && (done.length > 1 ? tr`${done.length} styles importés${rough ? I.t(', rendu approché') : ''}.` : tr`« ${done[0]} » importé dans tes styles${rough ? I.t(', rendu approché') : ''}.`), lost.size && tr`Non repris : ${[...lost].map(I.t).join(', ')}.`, bad.length && tr`Illisible : ${bad.slice(0, 3).join(', ')}.`].filter(Boolean).join(' '));
}
$('#lookFile').onchange = ev => { const f = [...ev.target.files]; ev.target.value = ''; importLooks(f); };

const finger = matchMedia('(pointer: coarse)'), changedCurve = k => '' + cur.e.curve[k] !== '0,0,1,1';
let redrawCurve = () => {}, tone = null; // tone : point de courbe tiré directement sur la photo
function curveEditor() {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.id = 'curve'; svg.setAttribute('viewBox', '-4 -4 108 108'); svg.setAttribute('aria-label', I.t('Courbe de tonalité'));
  const colors = { rgb: 'currentColor', r: '#f05050', g: '#50c060', b: '#5080f0' }, pts = () => cur.e.curve[channel];
  const add = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); svg.append(n); return n; };
  const drawCurve = focus => {
    svg.replaceChildren();
    const wash = { r: ['#f05050', '#30c0c0'], g: ['#50c060', '#d050b0'], b: ['#5080f0', '#d8c040'] }[channel]; // ce qu'on ajoute en montant, en baissant
    if (wash) { add('path', { class: 'w', fill: wash[0], d: 'M0 100L100 0H0z' }); add('path', { class: 'w', fill: wash[1], d: 'M0 100L100 0V100z' }); }
    add('path', { class: 'g', d: 'M25 0V100M50 0V100M75 0V100M0 25H100M0 50H100M0 75H100M0 100L100 0' });
    add('path', { stroke: colors[channel], d: 'M' + [...M.curveLut(pts(), 101)].map((v, i) => `${i} ${100 - v * 100}`).join('L') });
    pts().forEach(([x, y], i) => {
      const c = add('circle', { cx: x * 100, cy: 100 - y * 100, r: finger.matches ? 4 : 2.6, tabindex: 0, role: 'button', 'aria-label': tr`Point ${i + 1}, entrée ${Math.round(x * 100)}, sortie ${Math.round(y * 100)}` });
      c.onkeydown = ev => {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key];
        if (d) move(i, x + d[0] / 100, y + d[1] / 100); else if (ev.key === 'Delete' || ev.key === 'Backspace') remove(i); else return;
        ev.preventDefault(); ev.stopPropagation(); commit(); drawCurve(i);
      };
      if (i === focus) c.focus();
    });
    paint();
  };
  const read = i => { const t = add('text', { x: 3, y: 8 }), [x, y] = pts()[i]; t.textContent = tr`Entrée ${Math.round(x * 255)}  Sortie ${Math.round(y * 255)}`; };
  const move = (i, x, y) => { const p = pts(); p[i] = [M.clamp(x, i ? p[i - 1][0] + .01 : 0, i < p.length - 1 ? p[i + 1][0] - .01 : 1), M.clamp(y, 0, 1)]; };
  const remove = i => { if (i && i < pts().length - 1) pts().splice(i, 1); };
  const at = ev => { const r = svg.getBoundingClientRect(); return [((ev.clientX - r.left) / r.width * 108 - 4) / 100, 1 - ((ev.clientY - r.top) / r.height * 108 - 4) / 100]; };
  let drag = -1, off = [0, 0], tap = null; // off : écart doigt-point, pour que le point ne saute pas. tap : doigt posé loin d'un point, qui va peut-être faire défiler
  svg.onpointerdown = ev => {
    if (!ev.isPrimary || ev.button) return; const [x, y] = at(ev), p = pts();
    const reach = ev.pointerType === 'touch' ? .11 : .05, d = p.map(q => Math.hypot(q[0] - x, q[1] - y)); drag = Math.min(...d) < reach ? d.indexOf(Math.min(...d)) : -1;
    off = drag < 0 ? [0, 0] : [p[drag][0] - x, p[drag][1] - y];
    if (drag < 0 && ev.pointerType === 'touch' && !tap?.up) { tap = { x: ev.clientX, y: ev.clientY }; return; }
    tap = null;
    if (drag < 0) {
      drag = p.findIndex(q => q[0] > x);
      if (drag < 1 || x - p[drag - 1][0] < .02 || p[drag][0] - x < .02) { drag = -1; return; }
      p.splice(drag, 0, [x, M.clamp(y, 0, 1)]);
    }
    svg.setPointerCapture(ev.pointerId); drawCurve(); read(drag);
  };
  svg.onpointermove = ev => { if (drag >= 0) { const [x, y] = at(ev); move(drag, x + off[0], y + off[1]); drawCurve(); read(drag); } };
  svg.addEventListener('touchmove', ev => { if (drag >= 0) ev.preventDefault(); }, { passive: false }); // un point tenu ne fait pas défiler le panneau
  svg.onpointerup = svg.onpointercancel = ev => {
    if (tap && ev.type === 'pointerup' && Math.hypot(ev.clientX - tap.x, ev.clientY - tap.y) < 10) { tap.up = true; svg.onpointerdown(ev); } tap = null; // simple toucher : un point se pose
    if (drag >= 0) { drag = -1; commit(); drawCurve(); }
  };
  svg.ondblclick = ev => { const [x, y] = at(ev), i = pts().findIndex(q => Math.hypot(q[0] - x, q[1] - y) < .06); if (i >= 0) { remove(i); commit(); drawCurve(); } };
  drawCurve(); redrawCurve = drawCurve;
  // Trois curseurs pour qui ne veut pas toucher au graphique : ils posent un point au quart, au milieu, aux trois quarts.
  const spot = (x, name, text) => slider('', { def: [name, -40, 40, 1, 0], text, redraw: () => drawCurve(), get: () => Math.round((M.curveLut(pts(), 1001)[x * 1000] - x) * 100), set: v => {
    const p = pts(); let i = p.findIndex(q => Math.abs(q[0] - x) < .03); if (i < 0) { i = p.findIndex(q => q[0] > x); p.splice(i, 0, [x, x]); } p[i] = [p[i][0], M.clamp(p[i][0] + v / 100, 0, 1)]; } });
  const [more, less] = { rgb: ['éclaircit', 'assombrit'], r: ['ajoute du rouge', 'ajoute du cyan'], g: ['ajoute du vert', 'ajoute du magenta'], b: ['ajoute du bleu', 'ajoute du jaune'] }[channel];
  return [seg(...Object.entries({ rgb: 'RVB', r: 'Rouge', g: 'Vert', b: 'Bleu' }).map(([k, n]) => btn(n, () => { channel = k; refresh(); }, { className: changedCurve(k) ? 'on' : '', attrs: { 'aria-pressed': k === channel } }))),
    hint(tr`Vers le haut ${I.t(more)}, vers le bas ${I.t(less)}. Les parties sombres sont à gauche, les claires à droite.`), el('div', { id: 'curveBox' }, svg),
    tools(['image', 'Régler sur la photo', () => { picking = picking === 'curve' ? false : 'curve'; refresh(); }, { on: picking === 'curve' }], ['reset', 'Remettre droite', () => { morphFrom(cur.e); cur.e.curve[channel] = line(); commit(); refresh(); }, { off: !changedCurve(channel) }]),
    ...(picking === 'curve' ? [el('p', { className: 'hint', textContent: tr`Pose le doigt sur la photo, puis glisse : en haut ${I.t(more)}, en bas ${I.t(less)}.` })] : []),
    spot(.25, 'Parties sombres'), spot(.5, 'Parties moyennes'), spot(.75, 'Parties claires'), hint('Sur le graphique : touche pour ajouter un point, glisse-le pour régler, touche-le deux fois pour le retirer.')];
}

let cameFrom = null; const leaveCrop = () => goTab(cameFrom && cameFrom !== 'crop' && tabsNow().includes(cameFrom) ? cameFrom : homeTab());
function goTab(k) {
  if (tab === k) return; $('#toast').classList.remove('on'); if (k === 'crop') cameFrom = tab; view.fit = view.fit || k === 'crop' || tab === 'crop'; tab = k; picking = arranging = false; panel.scrollTop = 0; refresh(); enter(); if (cur) store.set('last', { key: (home?.p ?? cur).key, tab });
}
function buildTabs() {
  const side = ui === 'lr' && wide.matches; $('#side').hidden = !side; root.dataset.ui = ui; // en grand, les styles ont leur propre colonne à gauche
  const list = tabsNow().filter(k => !(side && k === 'styles')); if (!list.includes(tab)) tab = list.includes(homeTab()) ? homeTab() : list[0]; arranging = false;
  $('#tabs').replaceChildren(pill, ...list.map(k => el('button', { data: TABS[k][1].length ? { k, keys: TABS[k][1].join(' ') } : { k }, attrs: { role: 'tab', 'aria-label': tabName(k) }, title: tabName(k), onclick: () => goTab(k) }, icon(k), el('span', { textContent: tabName(k) }))));
}
// Un panneau est une suite de sections, chacune ouverte par un titre. On peut les déplacer, les cacher, et cacher un à un leurs réglages et boutons.
let arranging = false, openSec = '';
const orig = n => n?.dataset.fr ?? n?.textContent, nameOf = n => orig(n.querySelector('h2, summary'))?.replace(/ \d+$/, '') ?? '', itemsOf = nodes => nodes.flatMap(n => (n.nodeType === 1 ? [n, ...n.querySelectorAll('.sl, .tools > button')] : [])).filter(n => n.matches('.sl, .tools > button')).map(n => [n, orig(n.querySelector('span'))]);
function arranged(nodes) {
  const secs = [], me = mine().sec?.[tab] ?? {}, hide = new Set(me.hide), first = nodes[0];
  for (const n of nodes) if (!secs.length || n.classList?.contains('head') || (tab === 'all' && n.matches('details'))) secs.push({ name: nameOf(n), nodes: [n] }); else secs.at(-1).nodes.push(n);
  const names = secs.slice(1).map(q => q.name), order = sorted([...new Set(names)], me.order), save = o => { setMine({ sec: { ...mine().sec, [tab]: { ...me, ...o } } }); refresh(); }, flip = k => { hide.has(k) ? hide.delete(k) : hide.add(k); save({ hide: [...hide] }); };
  if (arranging) {
    const all = ['', ...order], pickOf = n => (n ? secs.slice(1).filter(q => q.name === n) : secs.slice(0, 1)).flatMap(q => itemsOf(q.nodes)), chips = pickOf(openSec), label = q => (q ? I.t(q) : tr`${I.t(secs[0].name)} (en haut)`);
    return [h2(tr`Ranger : ${I.t(tabName(tab))}`), el('p', { className: 'hint', textContent: "Tire une section pour la déplacer, ferme l'œil pour la cacher. Touche son nom pour choisir ce qu'elle contient." }),
      stack(order.map(n => ({ on: n === openSec, name: n, icon: 'all', off: hide.has(n), i: n })), { pick: n => { openSec = openSec === n ? '' : n; refresh(); }, eye: flip, move: (a, b) => { const o = [...order]; o.splice(M.clamp(b, 0, o.length - 1), 0, ...o.splice(a, 1)); save({ order: o }); } }),
      ...(chips.length ? [h2(tr`Dans « ${label(openSec)} »`), el('div', { className: 'chips' }, ...[...new Set(chips.map(q => q[1]))].filter(Boolean).map(t => btn(t, () => flip(openSec + '/' + t), { attrs: { 'aria-pressed': !hide.has(openSec + '/' + t) } })))] : []),
      row(btn('Terminé', () => { arranging = false; refresh(); }, { className: 'primary' }), ...(!me.order && !me.hide?.length ? [] : [btn("Annuler mon rangement", () => { const { [tab]: _, ...sec } = mine().sec ?? {}; setMine({ sec }); refresh(); }, { className: 'danger', title: 'Remettre cet onglet comme au départ' })]))];
  }
  const out = [secs[0], ...order.flatMap(n => secs.slice(1).filter(q => q.name === n && !hide.has(n)))].flatMap((q, i) => { for (const [n, t] of itemsOf(q.nodes)) if (hide.has((i ? q.name : '') + '/' + t)) n.remove(); return q.nodes.filter(n => !hide.size || !n.matches?.('.sl, .tools') || n.childElementCount && !(n.matches('.sl') && hide.has((i ? q.name : '') + '/' + orig(n.querySelector('span'))))); });
  return [...out, el('button', { className: 'arrange ghost', onclick: () => { arranging = true; openSec = ''; panel.scrollTop = 0; refresh(); }, title: 'Déplacer ou cacher ce que tu veux ici' }, icon('grip'), 'Ranger cet onglet')];
}
const pill = el('i', { id: 'pill' });
function slidePill() { const b = $('#tabs [aria-selected=true]'); if (b) Object.assign(pill.style, { width: b.offsetWidth + 'px', height: b.offsetHeight + 'px', transform: `translate(${b.offsetLeft}px,${b.offsetTop}px)` }); }
new ResizeObserver(slidePill).observe($('#tabs'));
let entering;
function enter() { [...panel.children].forEach((n, i) => n.style.setProperty('--n', i)); panel.classList.remove('enter'); void panel.offsetWidth; panel.classList.add('enter'); clearTimeout(entering); entering = setTimeout(() => panel.classList.remove('enter'), 700); }
function refresh() {
  for (const b of $('#tabs').querySelectorAll('button')) b.setAttribute('aria-selected', b.dataset.k === tab);
  slidePill();
  buttons(); root.dataset.tab = tab; canvas.classList.toggle('paint', tab === 'brush' && !selecting() && (brush.shape === 'brush' || brush.mode === 'heal')); canvas.classList.toggle('pick', !!picking || selecting() || (tab === 'brush' && brush.shape !== 'brush' && brush.mode !== 'heal')); $('#ring').hidden = $('#loupe').hidden = true; $('#compare').setAttribute('aria-pressed', split !== null);
  if (!cur) return;
  if (brush.mode === 'select' ? !isPick(brush.shape) : isPick(brush.shape)) brush.shape = brush.mode === 'select' ? (SELECT[brush.last] ? brush.last : 'lasso') : 'brush';
  brush.zone = Math.min(brush.zone, cur.e.zones.length - 1);
  cur.saved ??= snap(cur);
  const y = panel.scrollTop, xs = [...panel.querySelectorAll('.strip, .chips')].map(n => n.scrollLeft); panel.replaceChildren(...target(), ...onSel(), ...arranged(PANELS[tab]())); panel.scrollTop = y; panel.querySelectorAll('.strip, .chips').forEach((n, i) => { if (xs[i]) n.scrollLeft = xs[i]; }); panel.setAttribute('aria-label', I.t(tabName(tab)));
  washColors(cur.e); filmBar(); actBar(); duelBar();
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
  const [w, h] = M.cropSize(c, ...engine.size).map(Math.round); $('#cropSize').textContent = tr`${w} × ${h} px`; $('#face').hidden = Math.abs((c.ratio || 0) - ID) > 1e-6; panel.querySelectorAll('.nums .live').forEach((n, i) => { if (n !== document.activeElement) n.value = [w, h][i]; }); $('#cropSize').title = tr`Format ${(w / h).toLocaleString(I.lang, { maximumFractionDigits: 2 })}`;
}
let grab = null;
box.onpointerdown = ev => { if (!ev.isPrimary || ev.button) return; ev.preventDefault(); box.setPointerCapture(ev.pointerId); grab = { x: ev.clientX, y: ev.clientY, c: cur.e.crop, h: ev.target.dataset.h ?? '' }; };
box.onpointermove = ev => {
  if (!grab) return;
  if (!ev.buttons) return drop(); // relâché hors de notre vue
  const [ow, oh] = frame(), k = dpr() / view.z / (ev.shiftKey ? 10 : 1), dx = (ev.clientX - grab.x) * k / ow, dy = (ev.clientY - grab.y) * k / oh, { c, h } = grab;
  if (!h) { const a = M.slide(c, { ...c, cx: c.cx + dx }, ow, oh); cur.e.crop = { ...M.slide(a, { ...a, cy: a.cy + dy }, ow, oh), auto: false }; return paint(); }
  const sx = h.includes('w') ? -1 : h.includes('e') ? 1 : 0, sy = h.includes('n') ? -1 : h.includes('s') ? 1 : 0;
  cur.e.crop = { ...M.pull(c, sx, sy, dx, dy, ow, oh), auto: false }; paint();
};
const drop = () => { if (grab) { const { c } = grab, k = cur.e.crop; if (['cx', 'cy', 'w', 'h'].every(q => Math.abs(c[q] - k[q]) < 1e-6)) cur.e.crop = c; grab = null; commit(); refresh(); } }; // rien n'a bougé : pas d'étape en plus dans « Annuler »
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
  x.imageSmoothingEnabled = false; x.fillStyle = '#000'; x.fillRect(0, 0, 132, 132); x.drawImage(canvas, px - 5, py - 5, 11, 11, 0, 0, 132, 132); if (['ink', 'layer'].includes(picking)) x.drawImage($('#over'), px - 5, py - 5, 11, 11, 0, 0, 132, 132);
  x.strokeStyle = '#000'; x.lineWidth = 4; x.strokeRect(60, 60, 12, 12); x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(60, 60, 12, 12);
  l.style.left = M.clamp(X - 66, 0, Math.max(0, r.width - 132)) + 'px'; l.style.top = (Y - up - 132 >= 0 ? Y - up - 132 : Y + up) + 'px'; l.hidden = false;
}
function under(ev) { // position dans le cadre, de 0 à 1, ou null en dehors
  const [fx, fy] = M.apply(toFrame(), ...local(ev)), [ow, oh] = frame(), c = cur.e.crop, u = (fx / ow - c.cx) / c.w + .5, v = (fy / oh - c.cy) / c.h + .5;
  return u < 0 || u > 1 || v < 0 || v > 1 ? null : [u, v];
}
function toneStart(ev) { // trouve le ton visé, tel qu'il entre dans la courbe
  const at = under(ev); if (!at) return;
  const q = engine.region({ ...cur.e, ...unhued(), points: [], curve: defaults().curve }, 512, 512, Math.floor(at[0] * 511), Math.floor(at[1] * 511), 1, 1).data;
  const x = M.clamp(channel === 'rgb' ? M.luma(q) / 255 : q['rgb'.indexOf(channel)] / 255, .02, .98), p = cur.e.curve[channel]; let i = p.findIndex(k => Math.abs(k[0] - x) < .05);
  if (i < 0) { const y = M.curveLut(p, 1001)[Math.round(x * 1000)]; i = p.findIndex(k => k[0] > x); if (i < 1) return; p.splice(i, 0, [x, y]); }
  tone = { p: p[i], y: ev.clientY, v: p[i][1] }; redrawCurve();
}
function shownAt(u, v) { // couleur affichée à cet endroit, calques compris
  const [w, h] = M.cropSize(cur.e.crop, ...engine.size), s = Math.min(1, 2048 / Math.max(w, h)), W = Math.max(1, Math.round(w * s)), H = Math.max(1, Math.round(h * s)), X = Math.floor(u * (W - 1)), Y = Math.floor(v * (H - 1)), x = el('canvas', { width: 1, height: 1 }).getContext('2d');
  x.putImageData(engine.region(cur.e, W, H, X, Y, 1, 1), 0, 0); L.stamp(x, cur.e, engine, W, H, -X, -Y); return x.getImageData(0, 0, 1, 1).data;
}
function pick(ev) {
  const at = under(ev); if (!at) return; const [u, v] = at;
  if (picking === 'eye') return redEye(toSource(local(ev))); if (picking === 'point') { picking = false; pickPoint(u, v); commit(); return refresh(); }
  if (picking === 'subject' || picking === 'more') { const add = picking === 'more'; picking = false; refresh(); return isolate(toSource(local(ev)), add); }
  if (['ink', 'zone', 'layer'].includes(picking)) {
    const [r, g, b] = picking === 'zone' ? engine.region(original(), 512, 512, Math.floor(u * 511), Math.floor(v * 511), 1, 1).data : shownAt(u, v); const hex = '#' + [r, g, b].map(q => q.toString(16).padStart(2, '0')).join(''); if (picking === 'zone') { zone().col = hex; if (!cur.e.strokes.some(q => !q.c && (q.z ?? 0) === brush.zone)) toast('Couleur retenue. Peins la zone, ou choisis « Toute la photo ».'); commit(); } else if (picking === 'layer') { if (cur.e.layers[sel]) { const l = cur.e.layers[sel]; if (pickKey === 'gs') { const gs = L.stops(l).map(q => [...q]); gs[Math.min(stopOn, gs.length - 1)][1] = hex; setStops(l, gs); } else l[pickKey] = hex; commit(); } } else brush.color = hex; picking = false; return refresh();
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
  const r = $('#stage').getBoundingClientRect(), o = $('#ring'); o.hidden = tab !== 'brush' || selecting() || (brush.shape !== 'brush' && brush.mode !== 'heal') || !cur || (ev.pointerType === 'touch' && !stroke && !rub);
  Object.assign(o.style, { left: ev.clientX - r.left + 'px', top: ev.clientY - r.top + 'px', width: brush.size + 'px', height: brush.size + 'px' });
}
canvas.onpointerdown = ev => {
  if (!cur || (ev.button && ev.button !== 1 && ev.button !== 5)) return; // 1 : molette, 5 : gomme du stylet
  ev.preventDefault(); canvas.setPointerCapture(ev.pointerId);
  if (picking === 'curve') return toneStart(ev);
  if (picking) { aiming = true; return aim(ev); }
  if (ev.pointerType === 'pen') seenPen = true;
  fingers.set(ev.pointerId, local(ev)); if (ev.pointerType === 'touch') tapStart(ev);
  if (taking) return;
  if (spaced) return; // Espace tenu : on déplace la vue
  if (circles() && cur.e.sel && brush.shape !== 'move' && brush.shape !== 'slide' && !ev.button && (ev.shiftKey || ev.altKey)) brush.join = ev.shiftKey ? 'add' : 'cut';
  if (circles() && ev.button !== 1 && !(seenPen && ev.pointerType === 'touch')) { loop = fingers.size > 1 ? null : { k: brush.shape !== 'slide' && !home && (brush.shape === 'move' || (!brush.join && inSel(ev))) ? 'move' : brush.shape, px: [local(ev)] }; if (['move', 'slide'].includes(loop?.k) && !K.get(cur.e.sel)) loop = null; return paint(); } // deuxième doigt : c'est un zoom
  if (selecting() && !ev.button) return;
  if (tab === 'brush' && brush.mode === 'heal' && ev.button !== 1 && !(seenPen && ev.pointerType === 'touch')) {
    if (fingers.size > 1) { rub = null; return paint(); } if (rubbing || thinking) return;
    rub = { r: brush.size / 2 * dpr() / view.z / Math.max(...engine.size), p: [] }; rubTo(ev); return ring(ev);
  }
  if (tab === 'brush' && ['fill', 'person'].includes(brush.shape) && !ev.button) return;
  if (tab === 'layers' && !ev.button) {
    if (fingers.size > 1) { if (held) { Object.assign(cur.e.layers[sel], held.from); for (const [q, x, y] of held.kids) Object.assign(q, { x, y }); held = null; paint(); } return; } // deuxième doigt : c'est un zoom
    const h = layerAt(ev), [px, py] = local(ev); if ((h?.i ?? -1) !== sel) { sel = h?.i ?? -1; refresh(); }
    if (h && ev.altKey && !h.grip) { double(0); h.i = sel; } if (h) held = { ...h, px, py, from: { ...cur.e.layers[sel] }, kids: L.block(cur.e.layers, sel).map(q => [q, q.x, q.y]) }; if (h || ev.pointerType !== 'touch') return; return;
  }
  if (tab === 'brush' && ev.button !== 1 && fingers.size === 1 && !(seenPen && ev.pointerType === 'touch')) {
    if (brush.mode === 'adjust' && !brush.erase && !cur.e.strokes.some(q => !q.c && (q.z ?? 0) === brush.zone) && !changed(['zone'])) { zone().exp = .6; stroke = { fresh: true }; } // sinon le premier trait ne montrerait rien
    const fresh = stroke?.fresh; stroke = { r: Math.round(brush.size / 2 * dpr() / view.z / Math.max(...engine.size) * 1e5) / 1e5, h: 1 - brush.soft / 100, o: brush.force / 100, ...(brush.erase || ev.button === 5 ? { x: 1 } : {}), ...(brush.mode === 'color' ? { c: brush.color } : { z: brush.zone }), ...bound(), ...(brush.shape !== 'brush' ? { g: brush.shape } : brush.mode === 'color' && brush.nib !== 'brush' ? { t: brush.nib } : {}), p: [] };
    if (stroke.c && !stroke.t && !cur.sub && !cur.e.strokes.some(q => q.c) && isGray()) cur.e.spread = true; // photo noir et blanc : une touche suffit
    cur.e.strokes.push(stroke); Object.defineProperty(stroke, 'fresh', { value: fresh, enumerable: false }); strokeTo(ev); ring(ev);
  } else if (stroke) { cur.e.strokes = cur.e.strokes.slice(0, -1); if (stroke.fresh) zone().exp = 0; stroke = null; paint(); } // deuxième doigt : c'était un zoom
};
canvas.onpointermove = ev => {
  if (tone) { tone.p[1] = M.clamp(tone.v + (tone.y - ev.clientY) / 260, 0, 1); return redrawCurve(); }
  if (picking === 'curve') return;
  if (picking && cur) { if (aiming || ev.pointerType !== 'touch') aim(ev); return; }
  ring(ev);
  const old = fingers.get(ev.pointerId); if (!old) return;
  if (tap && Math.hypot(ev.clientX - (tap.at[ev.pointerId]?.[0] ?? ev.clientX), ev.clientY - (tap.at[ev.pointerId]?.[1] ?? ev.clientY)) > 14) { tap.moved = true; clearTimeout(tap.hold); }
  if (stroke) return strokeTo(ev);
  if (loop) { const at = local(ev); if (ev.shiftKey && !brush.join && ['rect', 'oval'].includes(loop.k)) { const [ax, ay] = loop.px[0], d = Math.max(Math.abs(at[0] - ax), Math.abs(at[1] - ay)); at[0] = ax + Math.sign(at[0] - ax) * d; at[1] = ay + Math.sign(at[1] - ay) * d; } loop.px.push(at); return paint(); }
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
  const down = fingers.delete(ev.pointerId); if (down && ev.pointerType === 'touch' && tapEnd(ev)) return;
  if (loop) { if (ev.type === 'pointercancel') { loop = null; return paint(); } return loopDone(); }
  if (down && ev.type === 'pointerup' && selecting() && !circles() && !fingers.size && !tap?.many) { if (brush.shape === 'alike') { const m = likeAt(ev); return m && choose(m); } return findSubject(toSource(local(ev))).then(m => m && choose(m)); }
  if (down && ev.type === 'pointerup' && tab === 'brush' && brush.mode !== 'heal' && ['fill', 'person'].includes(brush.shape) && !fingers.size && !tap?.many) return brush.shape === 'fill' ? pour(ev) : brushSubject(toSource(local(ev)));
  if (rub && !rubbing) { if (ev.type === 'pointercancel') { rub = null; return paint(); } return rubDone(); }
  if (held) { held = null; tag(ev, ''); commit(); refresh(); return; }
  if (stroke) { if (stroke.g && Math.hypot(stroke.p[0] - stroke.p[3], stroke.p[1] - stroke.p[4]) < .01) { cur.e.strokes = cur.e.strokes.slice(0, -1); if (stroke.fresh) zone().exp = 0; } else if (!stroke.c) { const zs = subZones(); if (zs.includes(stroke.z)) for (const z of zs) if (z !== stroke.z) cur.e.strokes.push({ ...stroke, z }); } stroke = null; commit(); refresh(); } // retouche du bord : le sujet et le fond gardent la même forme
};
// Gestes tactiles : deux doigts tapés pour annuler, trois pour rétablir, appui long pour voir l'original.
let tap = null;
function tapStart(ev) {
  if (fingers.size === 1) { tap = { t: performance.now(), n: 1, at: {}, moved: false, view: { ...view } }; if (!['brush', 'layers'].includes(tab)) tap.hold = setTimeout(() => { if (tap && !tap.moved && tap.n === 1) { tap.held = true; setBefore(true); } }, 380); }
  if (!tap) return; tap.at[ev.pointerId] = [ev.clientX, ev.clientY]; tap.n = Math.max(tap.n, fingers.size); if (tap.n > 1) { tap.many = true; clearTimeout(tap.hold); }
}
function tapEnd() {
  if (!tap || fingers.size) return false; const q = tap; clearTimeout(q.hold); tap = q.many ? { many: true, at: {} } : null; setTimeout(() => { if (!fingers.size) tap = null; });
  if (q.held) { setBefore(false); return true; } if (q.n < 2 || q.moved || performance.now() - q.t > 350) return false;
  Object.assign(view, q.view); stroke = rub = held = null; const undo = q.n === 2, had = cur[undo ? 'undo' : 'redo'].length; undo ? travel('undo', 'redo') : travel('redo', 'undo'); toast(had ? (undo ? 'Annulé.' : 'Rétabli.') : undo ? 'Rien à annuler.' : 'Rien à rétablir.'); paint(); return true;
}
canvas.onpointerleave = () => { if (!stroke) $('#ring').hidden = true; if (!aiming) $('#loupe').hidden = true; };

// Comparaison : une limite que l'on fait glisser entre l'original et la retouche.
const setSplit = v => { split = v; $('#split').setAttribute('aria-valuenow', Math.round(v * 100)); paint(); };
$('#compare').onclick = () => { if (split === null) { if (tab === 'crop') { tab = homeTab(); view.fit = true; } if (calm.matches) setSplit(.5); else { const t0 = performance.now(), go = () => { const t = Math.min(1, (performance.now() - t0) / 600); if (split === null) return; setSplit(.98 - .48 * (1 - (1 - t) ** 4)); if (t < 1) requestAnimationFrame(go); }; split = .98; go(); } } else split = null; refresh(); };
$('#split').onpointerdown = ev => { ev.preventDefault(); $('#split').setPointerCapture(ev.pointerId); };
$('#split').onpointermove = ev => { if (ev.buttons) { const r = $('#stage').getBoundingClientRect(); setSplit(M.clamp((ev.clientX - r.left) / r.width, .02, .98)); } };
$('#split').onkeydown = ev => { const d = { ArrowLeft: -.02, ArrowRight: .02 }[ev.key]; if (d) { ev.preventDefault(); ev.stopPropagation(); setSplit(M.clamp(split + d, .02, .98)); } };
// Zoom précis : − et + de 1 %, glissière, valeur au clavier. La touche Z garde « ajuster ou 100 % ».
const zoomBox = $('#zoomBox'); if (!zoomBox.showPopover) $('#zoom').onclick = () => toggleZoom();
function zoomPanel() {
  const to = z => { zoomAt(z, canvas.width / 2, canvas.height / 2); }, fill = () => zoomBox.replaceChildren(slider('', { def: ['Zoom', 5, 400, 1, 100], text: '', get: () => view.z * 100, set: v => to(v / 100), done: () => {}, redraw: () => {} }),
    el('div', { className: 'chips' }, btn('Ajuster', () => { view.fit = true; fitView(); paint(); fill(); }), ...[50, 100, 200, 400].map(v => btn(v + ' %', () => { to(v / 100); fill(); })))); fill();
}
zoomBox.onbeforetoggle = ev => { if (ev.newState === 'open' && cur) zoomPanel(); };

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
  web: ['Site web', [32, 20], { type: 'webp', quality: 80, size: 1920 }], project: ['Projet à reprendre', [30, 22], { type: 'virage' }], print: ['Imprimer', [28, 20], { type: 'jpg', quality: 98 }], max: ['Qualité maximale', [30, 22], { type: 'tif' }], sheet: ["Planche d'identité", [30, 20], { type: 'jpg', quality: 98, sheet: true }], grid: ['Découpe Instagram', [26, 26], { type: 'jpg', quality: 95, cut: { x: 3, y: 3 } }],
};
const PLAIN = { type: 'jpg', quality: 92, size: 0, up: 0, frame: 0, margin: 0, color: '#ffffff', maxMb: 0, cut: null, sheet: false };
const sign = { on: false, text: '', f: 'Moderne', c: '#ffffff', at: 8, s: 5, o: 80, ...store.get('sign', {}) }, keepSign = q => { Object.assign(sign, q); store.set('sign', sign); }; // gardée d'un export à l'autre
let meta = store.get('meta', 'shot'); // infos recopiées : '' aucune, 'shot' date et appareil, 'all' avec le lieu
let dest = store.get('dest', ''); // où enregistrer : '' téléchargements, 'pick' demander à chaque fois (dossier, Google Drive…)
let tell = store.get('tell', true); // écrire « retouchée à l'IA » dans les fichiers exportés
const aiOf = p => (p.ia === 'made' ? 'made' : p.ia === 'edited' || P.byAI(p.e) ? 'edited' : p.ia === 'ai' ? 'ai' : '');
const retouched = p => p.ia === 'touched' || changed(EVERY().filter(k => k !== 'sel'), p.e); // retouchée sans IA, ici ou avant : l'export le dit, sauf « Infos : Aucune »
async function readOrigin(p) { if (p.ia === undefined) { p.ia = ''; const q = await inspect(p.file).catch(() => ({})); p.ia = q.verdict ?? ''; p.who = q.found?.find(t => t.kind === p.ia && t.kind !== 'touched')?.who; } } // ce que disait déjà le fichier d'origine
let outName = ''; // nom choisi pour les fichiers exportés ; vide : celui de la photo
const rename = l => { const n = outName.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim().slice(0, 80); const seen = new Set();
  return l.map((f, i) => { const ext = /(\.virage)?\.\w+$/.exec(f.name)[0], base = n ? n + (l.length > 1 ? '-' + String(i + 1).padStart(2, '0') : '') : f.name.slice(0, -ext.length); let name = base + ext; for (let k = 2; seen.has(name.toLowerCase()); k++) name = `${base} (${k})${ext}`; seen.add(name.toLowerCase()); return name === f.name ? f : new File([f], name, { type: f.type }); }); }; // deux photos du même nom ne doivent pas s'écraser
let inPhoto = store.get('inPhoto', matchMedia('(pointer: coarse)').matches); // projet rangé dans une photo, que la galerie sait montrer
const onePdf = n => opt.type === 'pdf' && n > 1 && !opt.split && !opt.sheet; // plusieurs photos cochées : un seul PDF, une page chacune
const toSign = p => ({ ...p, e: L.signed(p.e, sign, engine.size) });
const dlg = $('#exportDlg'); let opt = { ...PLAIN, goal: 'share', ...GOALS.share[2] }, picked = new Set(), moreOpen = false, weigh = 0;
const shelf = () => photos.filter(p => p === cur || starsOf(p) >= least), chosen = () => shelf().filter(p => picked.has(p)); // photos proposées à l'export, et celles qui sont cochées
const bytes = n => (n >= 1e6 ? tr`${(n / 1e6).toLocaleString(I.lang, { maximumFractionDigits: n < 1e7 ? 1 : 0 })} Mo` : tr`${Math.max(1, Math.round(n / 1e3))} ko`);
function signBox() { // la signature, posée sur toutes les photos exportées
  const again = q => { keepSign(q); ready = null; exportPanel(); }, live = q => { keepSign(q); preview(); }, pick = (l, k) => el('div', { className: 'chips' }, ...l.map(([t, v]) => btn(t, () => again({ [k]: v }), { type: 'button', attrs: { 'aria-pressed': sign[k] === v } })));
  const spots = el('div', { className: 'nine', attrs: { role: 'group', 'aria-label': 'Place de la signature' } }, ...['En haut à gauche', 'En haut', 'En haut à droite', 'À gauche', 'Au centre', 'À droite', 'En bas à gauche', 'En bas', 'En bas à droite'].map((t, i) => btn('', () => again({ at: i }), { type: 'button', title: t, attrs: { 'aria-label': t, 'aria-pressed': sign.at === i } })));
  return el('details', { open: !!opened.sign, ontoggle: ev => { opened.sign = ev.target.open; } }, el('summary', { textContent: sign.on ? 'Ta signature : posée' : 'Ta signature' }),
    el('input', { type: 'text', className: 'wide', maxLength: 80, value: sign.text, placeholder: I.t('© Ton nom'), oninput: ev => live({ text: ev.target.value, on: !!ev.target.value.trim() || !!sign.id }), onchange: () => again({}), attrs: { 'aria-label': 'Texte de la signature' } }),
    tools(['image', sign.id ? 'Changer le logo' : 'Mettre un logo', () => $('#signFile').click(), { on: !!sign.id, title: 'Une image, de préférence avec un fond transparent' }], sign.id && ['trash', 'Enlever le logo', () => { disk.del(sign.id).catch(() => {}); again({ id: undefined, on: !!sign.text.trim() }); }, { danger: true }], (sign.text.trim() || sign.id) && ['eye', sign.on ? 'Ne pas la mettre' : 'La mettre', () => again({ on: !sign.on }), { on: sign.on }]),
    ...(sign.on ? [spots, pick([['Partout, en filigrane', 9]], 'at'), el('p', { className: 'hint', textContent: 'Gardée sur cet appareil pour tes prochaines photos.' }), ...(sign.id ? [] : [pick([['Blanc', '#ffffff'], ['Noir', '#000000'], ['Gris', '#808080']], 'c'), pick(Object.keys(L.FONTS).map(k => [k, k]), 'f')]), ...[['Taille', 's', 2, 20], ['Opacité', 'o', 10, 100]].map(([t, k, a, b]) => slider('', { def: [t, a, b, 1, k === 's' ? 5 : 80], get: () => sign[k], set: v => keepSign({ [k]: v }), done: exportPanel, redraw: preview }))] : []));
}
$('#signFile').onchange = async ev => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; try { const { bitmap } = await openPhoto(f, 4096, () => {}), k = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height)), c = el('canvas', { width: Math.max(1, Math.round(bitmap.width * k)), height: Math.max(1, Math.round(bitmap.height * k)) }); c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height); const b = await new Promise(r => c.toBlob(r, 'image/png')), { layer } = await L.addImage(b, await createImageBitmap(b)); if (sign.id) disk.del(sign.id).catch(() => {}); keepSign({ id: layer.id, w: layer.w, h: layer.h, on: true }); exportPanel(); } catch (err) { console.warn(err); toast(unreadable(f)); } };
function exportPanel() {
  const set = o => { opt = { ...opt, goal: null, ...o }; exportPanel(); }, chip = (t, on, o) => btn(t, () => set(o), { type: 'button', attrs: { 'aria-pressed': on } }), chips = (...k) => el('div', { className: 'chips' }, ...k), T2 = t => el('h2', { textContent: t }), f = FORMATS[opt.type];
  for (const p of chosen()) if (p.ia === undefined) readOrigin(p).then(() => { if (aiOf(p) && dlg.open && dlg.dataset.state === 'choose') exportPanel(); });
  const goals = Object.entries(GOALS).map(([k, [n, [w, h], o]]) => el('button', { type: 'button', onclick: () => set({ ...PLAIN, color: opt.color, goal: k, ...o }), attrs: { 'aria-pressed': opt.goal === k } }, el('i', { className: o.frame ? '' : 'full', attrs: { style: `width:${w}px;height:${h}px` } }), n));
  goals.push(el('button', { type: 'button', onclick: () => { dlg.close(); openFilm(); } }, icon('film'), 'Vidéo'));
  const where = self.showSaveFilePicker || (matchMedia('(pointer: coarse)').matches && navigator.canShare) ? [T2('Enregistrer où ?'), chips(...[['Téléchargements', ''], ['Google Drive ou un dossier', 'pick']].map(([t, v]) => btn(t, () => { dest = v; store.set('dest', v); exportPanel(); }, { type: 'button', attrs: { 'aria-pressed': dest === v } })))] : [];
  const text = (label, get, put, hold) => el('label', {}, label, el('input', { type: 'text', inputMode: 'decimal', value: get() || '', placeholder: hold, onchange: ev => put(Math.max(0, parseFloat(ev.target.value.replace(',', '.')) || 0)) }));
  const cuts = opt.sheet ? [el('p', { textContent: "Huit photos de 35 × 45 mm sur une feuille 10 × 15. Pour un papier officiel, l'administration peut exiger une photo faite par un professionnel ou une cabine agréés." })] : !opt.cut || ['tif', 'pdf'].includes(opt.type) ? [] : [T2('Découpe'), chips(...[['3 × 1', { x: 3, y: 1 }], ['3 × 2', { x: 3, y: 2 }], ['3 × 3', { x: 3, y: 3 }], ...[2, 3, 4, 5].map(n => [tr`Carrousel de ${n}`, { x: n, y: 1, row: 1 }])].map(([t, v]) => chip(t, JSON.stringify(opt.cut) === JSON.stringify(v), { cut: v, goal: 'grid' }))), el('p', { textContent: opt.cut.row ? 'Les images se suivent de gauche à droite : publie-les dans cet ordre, en un seul post.' : 'Publie le numéro 1 en premier : ton profil se remplit depuis le bas à droite.' })];
  const more = el('details', { open: moreOpen, ontoggle: ev => { moreOpen = ev.target.open; } }, el('summary', { textContent: 'Plus de réglages' }),
    el('label', {}, 'Nom des fichiers', el('input', { type: 'text', maxLength: 80, value: outName, placeholder: I.raw(fileName(cur.file)), oninput: ev => { outName = ev.target.value; ready = null; }, onchange: exportPanel })),
    T2('Taille du grand côté'), chips(...[['Origine', 0], ['4096', 4096], ['2048', 2048], ['1080', 1080]].map(([t, v]) => chip(t, !opt.up && opt.size === v, { size: v, up: 0 })), ...[2, 4].map(v => chip(tr`Agrandir ×${v}`, opt.up === v, { up: v, size: 0 }))), text('Autre taille (px)', () => opt.size, v => set({ size: Math.min(30000, Math.round(v)), up: 0 }), 'Origine'),
    T2('Fond autour, sans couper la photo'), chips(...[['Aucun', 0], ['1:1', 1], ['4:5', .8], ['9:16', .5625], ['16:9', 16 / 9]].map(([t, v]) => chip(t, opt.frame === v, { frame: v }))),
    slider('', { def: ['Marge (%)', 0, 25, 1, 0], get: () => opt.margin * 100, set: v => { opt.margin = v / 100; opt.goal = null; }, done: exportPanel, redraw: preview }),
    chips(...[['Blanc', '#ffffff'], ['Noir', '#000000'], ['Gris', '#808080']].map(([t, v]) => chip(t, opt.color === v, { color: v }))), (() => { const d = el('details', { open: !!opened.outc, ontoggle: ev => { opened.outc = ev.target.open; } }, el('summary', { textContent: 'Cercle des couleurs' }), colorWheel(opt.color, c => { opt.color = c; preview(); }, () => {})); return d; })(),
    ...(f.lossy ? [T2('Poids maximum'), chips(...[['Aucun', 0], ['200 ko', .2], ['500 ko', .5], ['1 Mo', 1], ['2 Mo', 2]].map(([t, v]) => chip(t, opt.maxMb === v, { maxMb: v }))), text('Autre poids (Mo)', () => opt.maxMb, v => set({ maxMb: v }), 'Aucun')] : []));
  const y = $('#outOpts').scrollTop;
  const all = visible(), only = l => all.length && l.length === picked.size && l.every(p => picked.has(p)), choose = l => { picked = new Set(l); exportPanel(); };
  const which = shelf().length < 2 ? [] : [T2('Quelles photos ?'), chips(btn('Celle-ci', () => choose([cur]), { type: 'button', attrs: { 'aria-pressed': only([cur]) } }), btn(least ? tr`Les ${all.length} affichées` : tr`Les ${photos.length} ouvertes`, () => choose(all), { type: 'button', disabled: !all.length, attrs: { 'aria-pressed': only(all) } })),
    el('div', { className: 'ticks', attrs: { role: 'group', 'aria-label': 'Photos à envoyer' } }, ...shelf().map(p => { const c = el('canvas', { width: p.thumb.width, height: p.thumb.height }); if (c.width) c.getContext('2d').drawImage(p.thumb, 0, 0); return el('button', { type: 'button', title: I.raw(p.file.name), onclick: () => { picked.has(p) ? picked.delete(p) : picked.add(p); exportPanel(); [...document.querySelectorAll('.ticks button')][shelf().indexOf(p)]?.focus({ preventScroll: true }); }, attrs: { 'aria-pressed': picked.has(p), 'aria-label': p.file.name } }, c, icon('check')); }))];
  const x = $('.ticks')?.scrollLeft; $('#outOpts').replaceChildren(...which, el('h2', { id: 'exportTitle', textContent: "C'est pour quoi ?" }), el('div', { className: 'goals' }, ...goals),
    ...cuts, ...where, T2('Format'), chips(...Object.entries(FORMATS).filter(([k]) => !opt.sheet || ['jpg', 'png', 'pdf'].includes(k)).map(([k, q]) => chip(q.name, opt.type === k, { type: k }))), el('p', { textContent: f.about }), ...(opt.type === 'virage' ? [chips(...[['Photo, visible dans la galerie', true], ['Fichier .virage', false]].map(([t, v]) => btn(t, () => { inPhoto = v; store.set('inPhoto', v); exportPanel(); }, { type: 'button', attrs: { 'aria-pressed': inPhoto === v } }))), ...(inPhoto ? [el('p', { textContent: "Une vraie photo JPEG, avec le projet rangé dedans. Pour l'envoyer, passe par Google Drive ou « envoyer comme document » : les messageries et les réseaux sociaux enlèvent souvent les réglages." })] : []), ...(chosen().some(p => p.e.heals.some(q => q.cov)) ? [el('p', { attrs: { style: 'color:var(--text);font-weight:600' }, textContent: "Attention : ce que tu as caché reste dans ce fichier. Pour l'envoyer à quelqu'un, exporte plutôt en JPEG." })] : [])] : []), ...(opt.type === 'pdf' && chosen().length > 1 && !opt.sheet ? [chips(chip('Un seul PDF', !opt.split, { split: false }), chip('Un PDF par photo', !!opt.split, { split: true }))] : []),
    ...(f.lossy ? [slider('', { def: ['Qualité', 1, 100, 1, 92], get: () => opt.quality, set: v => { opt.quality = v; opt.goal = null; }, done: exportPanel, redraw: preview })] : []), ...(opt.type === 'virage' ? [] : [signBox(), more]), ...(!['bmp', 'pdf'].includes(opt.type) && (opt.type !== 'virage' || inPhoto) && chosen().some(aiOf) ? [T2("Marque « IA »"), chips(...[['Le dire dans le fichier', true], ['Ne rien écrire', false]].map(([t, v]) => btn(t, () => { tell = v; store.set('tell', v); exportPanel(); }, { type: 'button', attrs: { 'aria-pressed': tell === v } }))), el('p', { textContent: "Une IA a créé une partie de cette image. Avec la marque, « Vérifier l'image » et certains réseaux sociaux peuvent l'indiquer." })] : []), ...(opt.type === 'jpg' ? [T2('Infos de la photo'), chips(...[['Date et appareil', 'shot'], ['Avec le lieu', 'all'], ['Aucune', '']].map(([t, v]) => btn(t, () => { meta = v; store.set('meta', v); exportPanel(); }, { type: 'button', attrs: { 'aria-pressed': meta === v } })))] : []), el('p', { textContent: opt.type === 'virage' ? "Ce fichier contient la photo d'origine, avec sa date et sa position GPS si elle en a." : opt.type !== 'jpg' ? "La date, l'appareil et la position GPS ne sont pas recopiés dans ce format." : meta === 'all' ? "La position GPS de la photo sera dans le fichier : fais attention avant de le publier." : meta ? "La position GPS n'est jamais recopiée avec ce choix." : "Rien de la photo d'origine ne suit : ni date, ni appareil, ni lieu." }));
  $('#outOpts').scrollTop = y; ready = null; if (dlg.dataset.state === 'done') exportState('choose'); if (x) $('.ticks').scrollLeft = x; const n = chosen().length; $('#outGo').disabled = $('#outShare').disabled = !n;
  $('#outGo').textContent = !n ? I.t('Coche une photo') : n > 1 ? (slim.matches ? tr`Exporter (${n})` : tr`Exporter les ${n} photos`) : slim.matches ? I.t('Exporter') : tr`Exporter en ${f.name}`;
  preview();
}
// Aperçu fidèle : même mise en page que le fichier. Le poids vient d'un vrai encodage d'un morceau du centre, à la bonne échelle.
function preview() {
  if (ready) { ready = null; exportState('choose'); return exportPanel(); } // un réglage a changé après l'export
  const [w, h] = M.cropSize(cur.e.crop, ...engine.size), A = layout(w, h, opt), k = Math.min(1, 640 / Math.max(A.TW, A.TH)), c = $('#outView'), x = c.getContext('2d'), img = pic(probe(cur.e, 640));
  c.width = Math.max(1, Math.round(A.TW * k)); c.height = Math.max(1, Math.round(A.TH * k)); x.fillStyle = opt.color; if (A.TW !== A.W || A.TH !== A.H) x.fillRect(0, 0, c.width, c.height); x.drawImage(img, A.x * k, A.y * k, A.W * k, A.H * k); L.stamp(x, toSign(cur).e, engine, A.W * k, A.H * k, A.x * k, A.y * k);
  if (opt.sheet) { weigh++; const k = sheet(c, 640 / 3543); c.width = k.width; c.height = k.height; x.drawImage(k, 0, 0); return $('#outInfo').replaceChildren(el('b', { textContent: '10 × 15 cm' }), I.t('Imprime sans marge, en taille réelle, pas « ajusté à la page ».')); }
  if (opt.cut && opt.type !== 'pdf') { x.fillStyle = '#fff'; for (let i = 1; i < opt.cut.x; i++) x.fillRect(Math.round(c.width * i / opt.cut.x) - 1, 0, 3, c.height); for (let i = 1; i < opt.cut.y; i++) x.fillRect(0, Math.round(c.height * i / opt.cut.y) - 1, c.width, 3); }
  const say = t => $('#outInfo').replaceChildren(el('b', { textContent: t }), tr`${A.TW} × ${A.TH} px`), id = ++weigh, px = A.TW * A.TH;
  if (opt.type === 'virage') return say(tr`Environ ${bytes(cur.file.size + (inPhoto ? px * .3 : 0))}`);
  if (opt.type === 'tif' || opt.type === 'bmp') return say(bytes(px * (opt.type === 'tif' ? 6 : 3)));
  say('…');
  setTimeout(async () => {
    if (id !== weigh || !dlg.open || busy) return;
    const q = Math.min(1, 700 / Math.max(A.W, A.H)), r = cur.e.crop, part = { ...cur, e: { ...cur.e, crop: { ...r, w: r.w * q, h: r.h * q } } };
    try { const b = await renderFile(engine, part, { ...PLAIN, type: opt.type, quality: opt.quality, size: Math.round(Math.max(A.W, A.H) * q) }), n = b.size / q ** 2; if (id === weigh) say(opt.maxMb && n > opt.maxMb * 1e6 ? tr`${bytes(opt.maxMb * 1e6)} maximum` : tr`Environ ${bytes(n)}`); } catch { if (id === weigh) say('Poids inconnu'); }
  }, 250);
}
let stopExport = false, ready = null; // ready : fichiers prêts, en attente d'un choix
const go = $('#outGo'), quit = $('#outQuit');
function exportState(state) { // choose, work, done
  dlg.dataset.state = state; go.disabled = state === 'work'; quit.textContent = I.t(state === 'done' ? 'Fermer' : 'Annuler'); quit.hidden = state === 'done'; go.style.setProperty('--done', 0);
  $('#outShare').hidden = state === 'work';
}
$('#export').onclick = () => { if (!cur || busy) return; ready = null; if (!picked.has(cur) || chosen().length < 2) picked = new Set([cur]); if (sign.id) L.loadImages([{ t: 'img', id: sign.id }], f => createImageBitmap(f)).then(lost => { if (lost) keepSign({ id: undefined, on: !!sign.text.trim() }); if (dlg.open && !busy) exportPanel(); }); dlg.showModal(); exportState('choose'); exportPanel(); };
quit.onclick = () => { if (busy) { stopExport = true; quit.textContent = I.t('Arrêt…'); } else dlg.close(); };
dlg.oncancel = ev => { if (busy) { ev.preventDefault(); stopExport = true; } };
dlg.onclick = ev => { if (ev.target === dlg && !busy) dlg.close(); };
dlg.onclose = () => { ready = null; paint(); };
// Chrome sur Android dit pouvoir partager un .virage, puis le refuse : on n'essaie pas.
// Partager : l'appli du téléphone quand elle existe ; sinon copier, ou Google Drive. Sur PC, le partage de Windows échoue souvent.
const canSend = files => { try { return !(android && opt.type === 'virage' && !inPhoto) && !!navigator.canShare?.({ files }); } catch { return false; } };
async function send(files) { try { await navigator.share({ files }); toast('Partagé.'); return true; } catch (err) { if (err.name === 'AbortError') return null; console.warn(err); return false; } }
// Chrome refuse plus de 10 fichiers ou 50 Mo par partage, sans le dire d'avance : on envoie par paquets. L'iPhone n'a pas cette limite.
const packs = files => { if (onApple) return [files]; const out = [[]]; let n = 0; for (const f of files) { if (out.at(-1).length && (out.at(-1).length >= 10 || n + f.size > 50 * 2 ** 20)) { out.push([]); n = 0; } out.at(-1).push(f); n += f.size; } return out; };
// Lien Virage : photos chiffrées ici, gardées 7 jours, avec un QR code sur une carte polaroïd.
const links = () => store.get('envois', []).filter(q => q.until > Date.now()), until = q => new Date(q.until).toLocaleDateString(I.lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long' }), photosOf = n => (n > 1 ? tr`${n} photos` : I.t('Une photo'));
const copyLink = q => navigator.clipboard.writeText(q.url).then(() => toast('Lien copié. Toute personne qui l\'a peut voir ces photos.'), () => askText('Copie ce lien', q.url, 'Fermer'));
async function forget(q) { if (!await ask('Effacer ce lien ?', 'Les photos sont retirées du serveur tout de suite. Le lien et le QR code ne marcheront plus.', 'Effacer', true)) return false; try { await dropLink(q.id, q.token); } catch (err) { if (err.status !== 404) { console.warn(err); toast("Pas effacé. Vérifie ta connexion, puis recommence."); return false; } } store.set('envois', links().filter(k => k.id !== q.id)); toast('Lien effacé.'); return true; }
async function sendLink(files, back) {
  if (!await ask('Créer un lien Virage', 'Tes photos sont chiffrées sur ton appareil, puis gardées 7 jours en ligne. Toute personne qui a le lien ou le QR code peut les voir et les télécharger. Tu peux effacer le lien avant.', 'Créer le lien')) return;
  const q = await sending(tick => makeLink(files, tick), back); if (q) { store.set('envois', [...links(), q]); await showLink(q, files); }
}
async function sending(job, back) { // montre l'avancée dans la fenêtre « Partager » ; rend ce que rend job, ou rien si on arrête ou si ça rate
  const d = $('#shareDlg'), bar = el('progress', { max: 1, value: 0, attrs: { 'aria-label': 'Envoi' } }), say = el('p', { textContent: 'Envoi…', attrs: { role: 'status' } }); let stop = false; d.addEventListener('close', () => { stop = true; }, { once: true }); $('#shareBody').replaceChildren(say, bar); if (!d.open) d.showModal();
  try { return await job(f => { if (stop) throw new Error('arrêt'); bar.value = f; say.textContent = tr`Envoi : ${Math.round(f * 100)} %`; }); } catch (err) { if (stop) return toast('Envoi arrêté.'); console.warn(err); toast(err instanceof TypeError ? 'La connexion a coupé. Recommence.' : err.message === 'gone' ? "Ce défi n'existe plus." : err.message); back(); }
}
async function showLink(q, files) { // q : un lien, ou un défi photo (q.title)
  const pics = (await Promise.all(files.slice(0, 3).map(f => createImageBitmap(f).catch(() => null)))).filter(Boolean); if (!pics.length) pics.push((chosen()[0] ?? cur).thumb);
  const c = await card(q.url, pics, { title: q.title ?? photosOf(q.n), hint: I.t(q.title ? 'Défi photo : scanne pour participer' : 'Scanne pour les voir'), until: tr`Jusqu'au ${until(q)}` }), f = new File([await new Promise(r => c.toBlob(r, 'image/jpeg', .92))], 'lien-virage.jpg', { type: 'image/jpeg' }), both = { files: [f], text: q.url }; pics.forEach(b => b.close?.()); c.setAttribute('role', 'img'); c.setAttribute('aria-label', I.t('Carte polaroïd avec le QR code du lien'));
  $('#shareBody').replaceChildren(el('div', { className: 'linkCard' }, c), tools(['copy', 'Copier le lien', () => copyLink(q)], ...(matchMedia('(pointer: coarse)').matches && navigator.share ? [['send', 'Envoyer', () => navigator.share(navigator.canShare?.(both) ? both : { url: q.url }).catch(err => { if (err.name !== 'AbortError') copyLink(q); })]] : []), ['save', 'Enregistrer la carte', () => save([f])], ['open', q.title ? 'Voir le défi' : 'Voir la page', () => window.open(q.url, '_blank', 'noopener')], q.title ? null : ['trash', 'Effacer le lien', async () => { if (await forget(q)) $('#shareDlg').close(); }, { danger: true }]), el('p', { className: 'hint', textContent: q.title ? tr`Envoie le lien à tes amis. Quand les retouches sont arrivées, ouvre le vote depuis la page du défi. Tout s'efface le ${until(q)}.` : tr`Le lien marche jusqu'au ${until(q)}, puis tout s'efface.` }));
}
const myLinks = again => (links().length ? [el('h2', { textContent: 'Tes liens en cours' }), ...links().map(q => el('div', { className: 'myLink' }, el('span', { textContent: tr`${photosOf(q.n)}, jusqu'au ${until(q)}` }), btn('Copier', () => copyLink(q), { type: 'button' }), btn('Effacer', async () => { if (await forget(q)) again(); }, { type: 'button', className: 'danger' })))] : []);
// Défi photo : chacun retouche la même image, puis on vote sur la page du défi (defi.html).
const duelPic = async () => { await washColors(cur.e); await readOrigin(cur); return renderFile(engine, cur, { ...PLAIN, type: 'jpg', quality: 88, size: 2560, meta: '', ai: aiOf(cur) }); }, duelNow = () => cur && !home && D.mine().find(d => d.key === cur.key);
async function newDuel(back = () => $('#shareDlg').close()) {
  if (!cur) return toast("Choisis d'abord une photo.", ['Choisir', pickFiles]); if (busy || home) return;
  const title = await askText('Nom du défi', '', 'Créer le défi', "Tes amis partent de cette photo, telle que tu la vois. Chacun envoie sa retouche, puis tout le monde vote. C'est chiffré, et effacé au bout de 7 jours.", 40); if (!title) return;
  let pic; const q = await sending(async tick => D.start(pic = await duelPic(), title, tick), back); if (q) await showLink(q, [pic]);
}
async function joinDuel() {
  const d = duelNow(); if (!d || busy) return; const name = await askText('Ton prénom ou ton pseudo', store.get('pseudo', ''), 'Envoyer ma retouche', "Il s'affiche seulement avec le résultat. Une nouvelle retouche remplace la précédente.", 24); if (!name) return; store.set('pseudo', name);
  const close = () => $('#shareDlg').close(); if (await sending(async tick => { await D.enter(d, await duelPic(), name, tick); return true; }, close)) { close(); location.href = 'defi#' + d.code; }
}
function duelBar() { const d = duelNow(); $('#duel').hidden = !d; if (d) $('#duelName').textContent = tr`Défi « ${d.title} »`; }
$('#duelGo').onclick = joinDuel;
$('#outShare').onclick = async () => {
  if (!ready) { await makeFiles(); if (!ready) return; }
  const files = ready, touch = matchMedia('(pointer: coarse)').matches, many = files.length > 1, close = () => $('#shareDlg').close(), one = !many && opt.type !== 'virage' && (opt.type === 'png' || chosen()[0] === cur);
  const groups = packs(files); let k = 0, box = null; const off = navigator.onLine ? {} : { off: true, title: 'Il faut une connexion' }, single = () => (many ? (box ??= zip(files, (rename([new File([], 'x.zip')])[0].name.replace(/^x\.zip$/, 'photos-virage.zip')))) : files[0]);
  const guard = f => async () => { try { await f(); } catch (err) { console.warn(err); toast(err.message); } };
  // Un site où déposer les photos : on explique avant, parce que son onglet passe devant.
  const site = (name, url, text, get) => guard(async () => { if (!await ask(name, text, 'Continuer')) return; window.open(url, '_blank', 'noopener'); await save([].concat(await get())); close(); });
  const got = many ? tr`Un onglet s'ouvre, et tes ${files.length} photos arrivent dans tes téléchargements.` : I.t("Un onglet s'ouvre, et ta photo arrive dans tes téléchargements."), drop = I.t(touch ? 'Dans le site, touche le bouton pour ajouter des fichiers et choisis-les dans tes téléchargements.' : 'Glisse-les dans la page.');
  const body = () => { const g = groups[k], from = groups.slice(0, k).reduce((n, q) => n + q.length, 1), app = canSend(g) ? [['send', groups.length > 1 ? tr`Une appli : ${from} à ${from + g.length - 1}` : 'Une autre appli', async () => { const r = await send(g); if (r === false) toast(g.some(f => f.size > 50 * 2 ** 20) ? 'Trop lourd pour ce partage. Choisis une taille plus petite, ou enregistre.' : "Cet appareil n'a pas voulu partager. Copie l'image ou enregistre-la."); else if (r) { if (++k < groups.length) body(); else close(); } }]] : [];
    $('#shareBody').replaceChildren(...(many ? [el('p', { textContent: tr`${files.length} photos, ${weight(files)}` })] : []), tools(...(touch ? app : []), ['polaroid', 'Lien Virage', () => sendLink(files, body), navigator.onLine ? { title: 'Un lien et un QR code, valables 7 jours' } : off], !many && chosen()[0] === cur && ['trophy', 'Défi photo', () => newDuel(body), navigator.onLine ? { title: 'Tes amis retouchent la même photo, puis vous votez' } : off],
      ...(one && navigator.clipboard?.write && self.ClipboardItem ? [['copy', "Copier l'image", async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': opt.type === 'png' ? files[0] : renderFile(engine, toSign(cur), { ...opt, cut: null, type: 'png' }) })]); close(); toast('Image copiée. Colle-la dans Discord, WhatsApp, un mail…'); } catch (err) { console.warn(err); toast('Le navigateur refuse la copie. Utilise « Enregistrer ».'); } }]] : []),
      ['cloud', 'SwissTransfer', site('SwissTransfer', 'https://www.swisstransfer.com/', (many ? tr`Un onglet s'ouvre, et tes ${files.length} photos arrivent dans tes téléchargements, dans un seul fichier .zip.` : got) + ' ' + I.t(touch ? 'Dans le site, ajoute ce fichier depuis tes téléchargements : tu auras un lien à envoyer.' : 'Glisse ce fichier dans la page : tu auras un lien à envoyer.'), single), off],
      ['folder', 'Dropbox', site('Dropbox', 'https://www.dropbox.com/home', got + ' ' + drop, () => files), off],
      ['drive', 'Google Drive', site('Google Drive', 'https://drive.google.com/drive/my-drive', got + ' ' + drop, () => files), off],
      ...(touch ? [] : app),
      ...(many ? [['merge', 'Un seul .zip', guard(async () => { await save([await single()]); close(); toast('Enregistré dans tes téléchargements.'); })]] : []),
      ['save', many ? 'Séparées' : 'Enregistrer', async () => { await save(files); close(); toast('Enregistré dans tes téléchargements.'); }]), ...(app.length && groups.length > 1 ? [el('p', { className: 'hint', textContent: 'Le téléphone prend 10 photos à la fois. Touche une fois par paquet.' })] : []), ...(off.off ? [el('p', { className: 'hint', textContent: 'Tu es hors connexion : les liens et les sites reviendront avec le réseau.' })] : myLinks(body))); };
  $('#toast').classList.remove('on'); body(); if (!$('#shareDlg').open) $('#shareDlg').showModal();
};
// Un seul clic : le fichier se fabrique puis s'enregistre. Le bouton dit ensuite ce qui s'est passé et ferme la fenêtre.
go.onclick = async () => {
  if (dlg.dataset.state === 'done') return dlg.close();
  let spot = null; // la fenêtre du système doit s'ouvrir dans la foulée du clic, donc avant de fabriquer le fichier
  if (dest === 'pick' && self.showSaveFilePicker) try {
    const list = chosen(), many = (list.length > 1 && !onePdf(list.length)) || (opt.cut && opt.type !== 'pdf'), k = opt.type === 'virage' && inPhoto ? 'virage.jpg' : opt.type, name = (outName ? rename([new File([], 'x.' + k)])[0].name.replace(/(\.virage)?\.\w+$/, '') : list[0].file.name.replace(/\.[^.]*$/, '') + (opt.type === 'virage' ? '' : '-virage')) + '.' + k;
    if (!many) spot = await showSaveFilePicker({ suggestedName: name }); else if (self.showDirectoryPicker) spot = await showDirectoryPicker({ mode: 'readwrite' });
  } catch (err) { if (err.name === 'AbortError') return; console.warn(err); }
  if (!ready) await makeFiles(); if (!ready) { if (spot?.kind === 'file') spot.remove?.().catch(() => {}); return; }
  if (dest === 'pick' && !spot) { $('#outShare').click(); return; } // iPhone : « Enregistrer dans Fichiers » et Drive sont dans le menu Partager
  const files = ready; let put = false;
  if (spot) try { for (const f of files) { const h = spot.kind === 'file' ? spot : await spot.getFileHandle(f.name, { create: true }), w = await h.createWritable(); await w.write(f); await w.close(); } put = true; } catch (err) { console.warn(err); toast("Impossible d'écrire à cet endroit. Je l'enregistre dans tes téléchargements."); }
  if (!put) await save(files); if (ready !== files) return;
  exportState('done'); go.replaceChildren(icon('check'), I.t('Terminé')); const told = files[0].type === 'application/pdf' && files.length === 1 ? 'PDF enregistré' : files.length > 1 ? tr`${files.length} photos enregistrées` : 'Photo enregistrée'; toast(put ? "Enregistré à l'endroit choisi." : files.length > 1 ? tr`${files.length} photos enregistrées dans tes téléchargements.` : 'Photo enregistrée dans tes téléchargements.');
  $('#outInfo').replaceChildren(el('b', { textContent: told }), files.length > 1 ? tr`${files.length} photos, ${weight(files)}` : `${files[0].name}, ${weight(files)}`);
};
const weight = files => bytes(files.reduce((n, f) => n + f.size, 0));
async function makeFiles() {
  const list = chosen(), away = list.length > 1 || list[0] !== cur; if (!list.length) return; let done = []; const errors = [], one = onePdf(list.length); let stopped = false;
  busy = true; stopExport = false; loadId++; exportState('work');
  try {
    for (const [i, p] of list.entries()) {
      const tick = f => { if (stopExport) { stopped = true; throw new Error('arrêt'); } const all = (i + f) / list.length; go.style.setProperty('--done', all); go.textContent = list.length > 1 ? tr`Photo ${i + 1} sur ${list.length}` : `${Math.round(all * 100)} %`; };
      try { tick(0); if (away && (opt.type !== 'virage' || inPhoto)) await loadInEngine(p); await washColors(p.e); await readOrigin(p); done.push(...[].concat(await renderFile(engine, opt.type === 'virage' ? p : toSign(p), { ...opt, inPhoto, meta, ai: aiOf(p) ? (tell ? aiOf(p) : '') : retouched(p) && (opt.type !== 'jpg' || meta) ? 'touched' : '', who: p.who, ...(one ? { type: 'jpg', meta: '', maxMb: opt.maxMb / list.length } : {}) }, tick))); } catch (err) { if (stopped) break; console.warn(err); errors.push(err.message); }
    }
    if (one && !stopped && done.length) { const pages = []; for (const f of done) { const b = await createImageBitmap(f); pages.push({ jpeg: new Uint8Array(await f.arrayBuffer()), w: b.width, h: b.height }); b.close(); } done = [new File([pdf(pages)], done[0].name.replace(/jpg$/, 'pdf'), { type: 'application/pdf' })]; }
    if (away) await loadInEngine(cur);
  } catch (err) { errors.push(err.message); }
  busy = false; paint();
  if (errors.length) toast(errors.length > 1 ? tr`${errors.length} photos en échec. ${I.t(errors[0])}` : errors[0]);
  if (stopped || !done.length) { exportState('choose'); return exportPanel(); }
  ready = rename(done); exportState('ready'); go.textContent = I.t('Enregistrer');
  $('#outInfo').replaceChildren(el('b', { textContent: done.length > 1 ? tr`${done.length} photos prêtes` : one ? tr`PDF de ${list.length - errors.length} pages prêt` : 'Photo prête' }), weight(done));
}

// ---------- Vidéo : la photo prend vie ----------
let film = { kind: 'depth', ratio: 0, fit: 'fill', sec: 5, air: '', wipe: 'side', trans: 'fade', loop: false, power: 100, fade: false, title: '', place: 'bottom', enter: 'fade', font: 'Moderne', ink: '#ffffff', band: false, res: matchMedia('(pointer: coarse)').matches ? 720 : 1080 }, reel = null, filming = false; // reel : images prêtes à être animées
const composed = (e, max) => { const [w, h] = M.cropSize(e.crop, ...engine.size), s = Math.min(1, max / Math.max(w, h)), W = Math.max(1, Math.round(w * s)), Y = Math.max(1, Math.round(h * s)), c = pic(engine.region(e, W, Y)); L.stamp(c.getContext('2d'), e, engine, W, Y); return c; };
async function openFilm() {
  if (!cur || busy || home) return; if (!V.canFilm()) return toast("Ce navigateur ne sait pas enregistrer de vidéo.");
  if ((!subject() && V.CUTOUT.includes(film.kind)) || film.kind === 'slides' || (film.kind === 'steps' && !cur.undo.length)) film.kind = 'zoom'; loadFilm(); filmPanel(); $('#filmDlg').showModal(); requestAnimationFrame(playFilm);
}
function loadFilm() {
  const max = 1920, photo = composed(cur.e, max), m = subject() && engine.matte(cur.e), q = { photo, before: composed({ ...original(), crop: cur.e.crop }, max) };
  if (m) { const b = K.bounds(Uint8Array.from({ length: m.width * m.height }, ((d, i) => d[i * 4 + 3]).bind(null, m.getContext('2d').getImageData(0, 0, m.width, m.height).data)), m.width, m.height); Object.assign(q, { subject: V.cut(photo, m), back: V.behind(photo, m), ...(b ? { focus: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] } : {}) }); }
  const past = [...cur.undo, snap(cur)], pick = [...new Set(Array.from({ length: Math.min(20, past.length) }, (_, i, a) => Math.round(i * (past.length - 1) / Math.max(1, Math.min(20, past.length) - 1))))];
  q.steps = () => (q.made ??= pick.map(i => composed(complete(JSON.parse(past[i])), 1280))); reel = q; // l'accéléré n'est calculé que si on le demande
}
const filmNow = () => ({ ...reel, ...film, family: L.fontOf(film.font), steps: film.kind === 'steps' ? reel.steps() : null, words: [I.t('Avant'), I.t('Après')] });
async function loadSlides() { // les photos ouvertes, chacune avec ses réglages. shortcut: douze au plus, pour ne pas saturer la mémoire d'un téléphone.
  if (reel.photos) return true; if (visible().length < 2) return toast('Ouvre au moins deux photos pour faire un diaporama.');
  const q = reel, home_ = cur, out = [], size = film.res > 800 ? 1920 : 1280; busy = true; loadId++; filming = true; filmPanel(); $('#filmGo').disabled = true;
  try { for (const p of visible().slice(0, 12)) { $('#filmGo').textContent = tr`Photo ${out.length + 1} sur ${Math.min(12, visible().length)}…`; await loadInEngine(p); await washColors(p.e); out.push(await createImageBitmap(await renderFile(engine, p, { ...PLAIN, type: 'jpg', quality: 92, size }))); } } catch (err) { console.warn(err); toast(err.message); }
  try { await loadInEngine(home_); await washColors(home_.e); } catch (err) { console.warn(err); } busy = filming = false; $('#filmGo').disabled = false; paint(); if (reel !== q || out.length < 2) { out.forEach(b => b.close()); if (reel === q) filmPanel(); return false; }
  q.photos = out; if (film.sec < out.length * 1.5) film.sec = [5, 8, 12, 20, 30].find(n => n >= out.length * 2) ?? 30; return true;
}
// Musique : un fichier de l'appareil, lu ici et jamais envoyé.
let tune = null, ear = null, playing = null; const hush = () => { try { playing?.stop(); } catch { /* déjà finie */ } playing = null; };
function playTune(to) { hush(); if (!tune) return; const src = ear.createBufferSource(), g = ear.createGain(), t = ear.currentTime, v = tune.vol / 100, end = Math.min(film.sec, tune.buf.duration - tune.at); src.buffer = tune.buf; g.gain.setValueAtTime(v, t); g.gain.setValueAtTime(v, t + Math.max(0, end - 1)); g.gain.linearRampToValueAtTime(0, t + end); src.connect(g).connect(to); src.start(t, tune.at, end); playing = src; }
$('#tuneFile').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; if (f.size > 40e6) return toast('Ce fichier est trop lourd (40 Mo au plus).');
  try { ear ??= new AudioContext(); ear.resume(); const buf = await ear.decodeAudioData(await f.arrayBuffer()); tune = { name: f.name, buf, at: 0, vol: 100, on: true }; opened.tune = true; } catch (err) { console.warn(err); toast('Ce fichier audio ne se lit pas. Essaie un MP3, un M4A ou un WAV.'); } if (reel) filmPanel();
};
function filmPanel() {
  const set = o => { film = { ...film, ...o }; filmPanel(); }, chips = (k, list) => el('div', { className: 'chips' }, ...list.map(([t, v]) => btn(t, () => set({ [k]: v }), { attrs: { 'aria-pressed': film[k] === v } }))), of = o => Object.entries(o).map(([k, n]) => [n, k]), T2 = t => el('h2', { textContent: t }), c = $('#filmView'), y = $('#filmDlg').scrollTop, first = film.kind === 'slides' ? reel.photos?.[0] ?? reel.photo : reel.photo, flip = (k, t) => btn(t, () => set({ [k]: !film[k] }), { attrs: { 'aria-pressed': film[k] } });
  const size = V.shape(first.width, first.height, film.ratio, film.res); if (c.width !== size[0] || c.height !== size[1]) [c.width, c.height] = size;
  const num = (k, def, o = film) => slider('', { def, get: () => o[k], set: v => { o[k] = v; }, done: () => {}, redraw: () => {} });
  $('#filmBody').inert = filming;
  $('#filmBody').replaceChildren(tools(...Object.entries(V.FILMS).map(([k, [i, t]]) => [i, t, async () => { if (V.CUTOUT.includes(k) && !subject()) { if (!await needSubject()) return; loadFilm(); } if (k === 'slides' && !await loadSlides()) return; set({ kind: k }); }, { on: film.kind === k, off: k === 'steps' && !cur.undo.length }])),
    ...(film.kind === 'compare' ? [T2("Passage de l'avant à l'après"), chips('wipe', of(V.WIPES))] : film.kind === 'slides' ? [T2("Passage d'une photo à l'autre"), chips('trans', of(V.TRANS))] : []),
    T2('Durée'), chips('sec', [3, 5, 8, 12, 20, 30].map(n => [`${n} s`, n])), T2('Format'), chips('ratio', [['Comme la photo', 0], ['Story, TikTok', 9 / 16], ['Post 4:5', .8], ['Carré', 1], ['Paysage', 16 / 9]]), ...(film.ratio || film.kind === 'slides' ? [chips('fit', [['Remplir le cadre', 'fill'], ['Photo entière, fond flou', 'whole']])] : []),
    more('filmText', 'Texte', el('textarea', { rows: 2, maxLength: 160, value: film.title, placeholder: 'Écris ton texte', oninput: ev => { film.title = ev.target.value; }, attrs: { 'aria-label': 'Texte de la vidéo' } }), chips('enter', of(V.ENTERS)), chips('place', [['En haut', 'top'], ['Au milieu', 'middle'], ['En bas', 'bottom']]), el('div', { className: 'chips' }, ...Object.entries(L.FONTS).map(([n, f]) => btn(n, () => set({ font: n }), { attrs: { 'aria-pressed': film.font === n, style: `font-family:${f.replaceAll('"', "'")}` } })), flip('band', 'Sur un bandeau')), el('div', { className: 'inks' }, ...INKS.map(k => btn('', () => set({ ink: k }), { title: k, attrs: { 'aria-label': tr`Couleur ${k}`, 'aria-pressed': film.ink === k, style: `--c:${k}` } })))),
    more('tune', 'Musique', ...(tune ? [hint(I.raw(tune.name)), num('at', ['Début dans le morceau (s)', 0, Math.max(1, Math.floor(tune.buf.duration - 2)), 1, 0], tune), num('vol', ['Volume', 0, 100, 1, 100], tune), tools(['eye', "Écouter dans l'aperçu", () => { tune.on = !tune.on; if (!tune.on) hush(); filmPanel(); }, { on: tune.on }], ['music', 'Changer', () => $('#tuneFile').click()], ['trash', 'Retirer', () => { hush(); tune = null; filmPanel(); }, { danger: true }])] : [hint("Prends un fichier audio de ton appareil. Vérifie que tu as le droit d'utiliser ce morceau avant de publier."), tools(['music', 'Choisir une musique', () => $('#tuneFile').click()])])),
    more('filmAir', 'Ambiance animée', chips('air', [['Aucune', ''], ...of(AIRS)])),
    more('filmFin', 'Finitions', ...(V.FORCE.includes(film.kind) ? [num('power', ['Force du mouvement', 20, 200, 5, 100])] : []), el('div', { className: 'chips' }, ...(V.SWAY.includes(film.kind) ? [flip('loop', 'Aller-retour, sans coupure')] : []), flip('fade', 'Fondu au noir au début et à la fin')), chips('res', [['Légère, 720p', 720], ['Nette, 1080p', 1080]])));
  if (!filming) $('#filmGo').textContent = I.t('Enregistrer la vidéo'); $('#filmDlg').scrollTop = y;
}
let lastT = 1;
function playFilm(now) { if (!$('#filmDlg').open) return hush(); if (!filming) { const q = filmNow(), t = calm.matches ? .3 : (now / 1000 / q.sec) % 1; V.draw($('#filmView').getContext('2d'), q, t); if (tune?.on && !calm.matches && t < lastT) playTune(ear.destination); lastT = t; } if (!calm.matches || !filming) setTimeout(() => requestAnimationFrame(playFilm), calm.matches ? 400 : 0); }
$('#filmGo').onclick = async () => {
  if (filming) return; filming = true; hush(); filmPanel(); const out = tune && ear.createMediaStreamDestination(), go = $('#filmGo'); go.disabled = true;
  try {
    const b = await V.record($('#filmView'), filmNow(), t => { go.style.setProperty('--done', t); go.textContent = `${Math.round(t * 100)} %`; return filming && $('#filmDlg').open; }, out && { track: out.stream.getAudioTracks()[0], start: () => playTune(out) }); hush();
    if (b) { await save([new File([b], cur.file.name.replace(/\.[^.]*$/, '') + '-virage.' + (b.type.includes('mp4') ? 'mp4' : 'webm'), { type: b.type })]); toast('Vidéo enregistrée dans tes téléchargements.'); }
  } catch (err) { console.warn(err); toast(err.message); }
  hush(); filming = false; go.disabled = false; if ($('#filmDlg').open) { filmPanel(); requestAnimationFrame(playFilm); }
};
$('#filmQuit').onclick = () => { if (filming) filming = false; else $('#filmDlg').close(); }; $('#filmDlg').onclose = () => { hush(); filming = false; reel?.photos?.forEach(b => b.close()); reel = null; if (film.kind === 'slides') film.kind = 'zoom'; };

// ---------- Commandes générales ----------
for (const d of document.querySelectorAll('.light')) d.onclick = ev => { if (ev.target === d) d.close(); };
const android = /Android/.test(navigator.userAgent);
// Android : sans type précis, Chrome propose seulement appareil photo, caméscope ou fichiers. Un seul type à la fois mène droit à la galerie, ou aux fichiers (avec Drive).
if (android) for (const id of ['#layerFile', '#modelFile', '#moodFile', '#checkFile']) $(id).accept = 'image/*';
function pickWith(accept, capture) { const i = $('#file'); i.accept = accept; i.toggleAttribute('capture', !!capture); if (capture) i.setAttribute('capture', 'environment'); i.click(); }
const PICKS = [['image', 'Galerie', () => pickWith('image/*')], ['camera', 'Prendre une photo', () => pickWith('image/*', true)], ['open', 'Fichiers ou Google Drive', () => pickWith('application/octet-stream')]];
function pickFiles() { // ailleurs, la fenêtre du système propose déjà tout
  if (!android || !$('#spot').showPopover) return pickWith(''); const b = $(cur && !home ? '#open' : '#open2').getBoundingClientRect(); popMenu(PICKS, Math.max(8, b.left), b.width ? b.top + 8 : innerHeight / 2);
}
$('#open2').onclick = pickFiles; $('#check2').onclick = () => $('#checkFile').click(); $('#checkFile').onchange = ev => { const file = ev.target.files[0]; ev.target.value = ''; if (file) checkPhoto({ file }); };
const slim = matchMedia('(max-width: 700px)'); // téléphone : pas la place pour Créer, le thème et la croix, tout est dans ce bouton
$('#open').onclick = () => (cur && slim.matches && $('#spot').showPopover ? popMenu([...(android ? PICKS : [['open', 'Ouvrir des photos', pickFiles]]), ['plus', 'Créer…', () => openNew('blank')], ['undo', 'Historique', () => openPast()], ['shut', 'Fermer cette photo', () => closePhoto(cur)]], 0, 0, $('#open')) : pickFiles());
$('#file').onchange = ev => { const f = [...ev.target.files]; ev.target.value = ''; gotFiles(f); };
const gotFiles = f => { const go = awaiting; awaiting = false; addFiles(f).then(() => { if (go && visible().length > 1) go === 'merge' ? openNew('merge') : montage(); }); };
$('#undo').onclick = () => travel('undo', 'redo');
$('#redo').onclick = () => travel('redo', 'undo');
for (const b of [$('#undo'), $('#redo')]) b.oncontextmenu = ev => { ev.preventDefault(); openPast(b); };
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
  $('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--panel'); $('#theme').title = I.t(MODES[m]); $('#theme').setAttribute('aria-label', tr`${I.t(MODES[m])}. Changer de thème`);
}
setMode(root.dataset.mode); sunny.onchange = () => setMode(root.dataset.mode);
$('#theme').onclick = () => {
  const m = { auto: 'light', light: 'dark', dark: 'auto' }[root.dataset.mode], b = $('#theme').getBoundingClientRect(); store.set('theme', m); toast(MODES[m]);
  root.style.setProperty('--tx', b.x + b.width / 2 + 'px'); root.style.setProperty('--ty', b.y + b.height / 2 + 'px');
  if (document.startViewTransition && !calm.matches) document.startViewTransition(() => setMode(m)); else setMode(m);
};
const setHelp = on => { document.body.classList.toggle('helping', on); store.set('help', on); };
document.body.classList.toggle('helping', store.get('help', !matchMedia('(max-width: 700px)').matches)); // au téléphone, un « ? » à côté du nom suffit : la place est comptée
const helping = () => document.body.classList.contains('helping');
const PREFS = ['layouts', 'fonts', 'presets', 'ui', 'theme', 'help', 'keys', 'quick', 'shape'];
async function savePrefs() { save([new File([await P.packPrefs(Object.fromEntries(PREFS.map(k => [k, store.get(k, null)])))], 'mes-reglages.virage', { type: 'application/x-virage' })]); }
async function usePrefs(q) { // ajoute les styles reçus sans écraser les tiens
  if (q.fonts) await keepFonts(P.cleanFonts(q.fonts));
  const mine = store.get('presets', {}); let n = 0;
  for (const [name, raw] of Object.entries(q.presets ?? {}).slice(0, 500)) { const e = T.cleanLook(raw, LOOKS), lut = P.cleanLut(raw?.lut), label = name.slice(0, 60); if (lut) e.lut = lut; if (!Object.keys(e).length || Object.hasOwn(mine, label)) continue; mine[label] = e; n++; }
  store.set('presets', mine); if (q.keys && typeof q.keys === 'object') { const ok = {}; for (const u in UIS) ok[u] = Object.fromEntries(Object.entries(q.keys[u] ?? {}).filter(([a, k]) => Object.hasOwn(ACTIONS, a) && typeof k === 'string' && k.length === 1)); store.set('keys', ok); }
  if (q.shape && typeof q.shape === 'object') { const strs = v => (Array.isArray(v) ? v.filter(t => typeof t === 'string').slice(0, 300) : []), g = q.shape, out = { ...(g.side === 'left' ? { side: 'left' } : {}), ...(Number.isFinite(g.width) ? { width: g.width } : {}), top: strs(g.top) }; for (const u in UIS) if (g[u] && typeof g[u] === 'object') out[u] = { tabs: strs(g[u].tabs), off: strs(g[u].off), sec: Object.fromEntries(Object.keys(TABS).filter(k => g[u].sec?.[k]).map(k => [k, { order: strs(g[u].sec[k].order), hide: strs(g[u].sec[k].hide) }])) }; store.set('shape', out); shapeUp(); }
  if (Array.isArray(q.layouts)) { const had = plans(), fresh = q.layouts.filter(z => typeof z?.n === 'string' && !had.some(y => y.n === z.n)); store.set('layouts', [...had, ...fresh].slice(0, 30)); store.set('layouts', plans()); }
  if (Array.isArray(q.quick)) { store.set('quick', q.quick.filter(a => typeof a === 'string' && Object.hasOwn(FACE, a)).slice(0, 5)); quickBar(); }
  if (['auto', 'light', 'dark'].includes(q.theme)) { store.set('theme', q.theme); setMode(q.theme); } if (typeof q.help === 'boolean') setHelp(q.help); if (Object.hasOwn(UIS, q.ui ?? '')) { ui = q.ui; store.set('ui', ui); }
  buildTabs(); if (engine) await loadLuts(); refresh(); toast(n ? tr`Réglages de l'app repris. Styles ajoutés : ${n}.` : "Réglages de l'app repris.");
}
function setUi(k) { ui = k; store.set('ui', k); view.fit = true; buildTabs(); refresh(); prefsPanel(); }
function setLang(k) { // la page se recharge : la photo et ses réglages reviennent tout seuls
  if (k === I.lang) return; if (cur?.sub) return toast("Termine d'abord le calque que tu retouches."); store.set('lang', k); location.reload();
}
$('#lang').append(...Object.entries(I.LANGS).map(([k, t]) => el('option', { value: k, textContent: I.raw(t), selected: k === I.lang }))); $('#lang').onchange = ev => setLang(ev.target.value);
let keeping = null; // téléchargement des IA en cours : « 42 % »
async function keepAI() {
  if (keeping) return; const show = t => { keeping = t; const b = $('#keepAI'); if (b) { b.textContent = t; b.disabled = true; } }; show('0 %');
  try { await A.keepAll(q => show(Math.round(q * 100) + ' %')); toast('Les IA marchent maintenant sans connexion.'); } catch (err) { console.warn(err); toast("Les IA n'ont pas pu être gardées. Vérifie la connexion et la place libre, puis réessaie : ce qui est déjà pris est gardé."); }
  keeping = null; if ($('#prefsDlg').open) prefsPanel();
}
function prefsPanel() {
  const pick = (t, on, f) => btn(t, f, { type: 'button', attrs: { 'aria-pressed': on } }), y = $('#prefsDlg').scrollTop; queueMicrotask(() => { $('#prefsDlg').scrollTop = y; });
  $('#prefsBody').replaceChildren(el('div', { className: 'goals uis' }, ...Object.entries(UIS).map(([k, u]) => el('button', { type: 'button', onclick: () => setUi(k), attrs: { 'aria-pressed': ui === k } }, el('i', { className: 'ui ' + k }, el('b'), el('b'), el('b')), u.name, el('small', { textContent: u.about })))),
    el('p', { textContent: 'Mêmes outils partout. Seuls le rangement, les noms et les raccourcis changent.' }),
    ...(inApp ? [] : [tools(['down', "Installer l'app", install, { title: 'Une icône sur ton appareil, et tout marche sans connexion' }])]),
    el('h2', { textContent: 'Sans connexion' }), el('p', { textContent: A.missing() ? "Virage s'ouvre, retouche et exporte sans internet. Seules les IA sont à télécharger une fois avant." : 'Tout est sur cet appareil, IA comprises.' }), ...(A.missing() ? [row(btn(keeping ?? tr`Garder les IA ici (${A.missing()} Mo)`, keepAI, { id: 'keepAI', type: 'button', disabled: !!keeping }))] : []),
    el('h2', { textContent: 'Thème' }), el('div', { className: 'chips' }, ...[['auto', 'Automatique'], ['light', 'Clair'], ['dark', 'Sombre']].map(([m, t]) => pick(t, root.dataset.mode === m, () => { store.set('theme', m); setMode(m); prefsPanel(); }))),
    el('h2', { textContent: 'Langue' }), el('div', { className: 'chips' }, ...Object.entries(I.LANGS).map(([k, t]) => pick(I.raw(t), I.lang === k, () => setLang(k)))),
    el('h2', { textContent: 'Explications sous chaque réglage' }), el('div', { className: 'chips' }, pick('Affichées, je découvre', helping(), () => { setHelp(true); prefsPanel(); }), pick('Masquées, je connais', !helping(), () => { setHelp(false); prefsPanel(); })),
    el('h2', { textContent: 'Tes onglets' }), el('p', { textContent: "Tire la poignée pour changer l'ordre, ferme l'œil pour cacher. Dans chaque onglet, « Ranger cet onglet » fait pareil avec les sections et les réglages." }),
    stack(sorted(UIS[ui].tabs, mine().tabs).map(k => ({ on: false, name: tabName(k), icon: k, off: mine().off?.includes(k), i: k })), { pick: () => {}, eye: k => { const off = mine().off ?? [], next = off.includes(k) ? off.filter(q => q !== k) : [...off, k]; if (next.length >= UIS[ui].tabs.length) return toast('Garde au moins un onglet.'); setMine({ off: next }); buildTabs(); refresh(); prefsPanel(); }, move: (a, b) => { const o = sorted(UIS[ui].tabs, mine().tabs); o.splice(M.clamp(b, 0, o.length - 1), 0, ...o.splice(a, 1)); setMine({ tabs: o }); buildTabs(); refresh(); prefsPanel(); } }),
    el('h2', { textContent: 'Place des outils' }), el('div', { className: 'chips' }, ...[['right', 'À droite'], ['left', 'À gauche']].map(([k, t]) => pick(t, root.dataset.side === k, () => { store.set('shape', { ...shapeAll(), side: k }); shapeUp(); prefsPanel(); }))), el('p', { textContent: 'Sur ordinateur, tire le bord des outils pour les élargir.' }),
    el('h2', { textContent: 'Boutons affichés' }), el('div', { className: 'chips' }, ...Object.entries(TOP).map(([k, t]) => pick(t, !shapeAll().top?.includes(k), () => { const top = shapeAll().top ?? []; store.set('shape', { ...shapeAll(), top: top.includes(k) ? top.filter(q => q !== k) : [...top, k] }); shapeUp(); prefsPanel(); }))),
    row(...(!Object.keys(shapeAll()).length ? [] : [btn("Remettre l'interface d'origine", async () => { if (!await ask("Remettre l'interface d'origine ?", 'Onglets, sections et boutons reprennent leur place. Tes photos et tes styles ne bougent pas.', 'Remettre', true)) return; store.set('shape', {}); shapeUp(); buildTabs(); refresh(); prefsPanel(); }, { className: 'danger' })])),
    el('h2', { textContent: 'Raccourcis sur la photo' }), el('p', { textContent: tr`Cinq boutons au plus, posés sur la photo (${quick().length} sur 5). Au doigt aussi : tape à deux doigts pour annuler, à trois pour rétablir, reste appuyé pour voir l'original.` }),
    tools(...Object.keys(FACE).filter(a => !['all', 'help', 'clip', 'ink', 'line', 'erase'].includes(a)).map(a => [FACE[a], ACTIONS[a][0].replace('Maintenir pour voir l\'original', 'Voir l\'original').replace(' dans la photo', ''), () => { const q = quick(); if (!q.includes(a) && q.length >= 5) return toast('Cinq raccourcis au plus. Retires-en un.'); store.set('quick', q.includes(a) ? q.filter(b => b !== a) : [...q, a]); quickBar(); prefsPanel(); }, { on: quick().includes(a) }])),
    el('h2', { textContent: 'Tes réglages d\'autres applis' }), el('p', { textContent: 'Lightroom et Camera Raw : .xmp, .lrtemplate. Photoshop : courbes .acv. Toutes les applis qui exportent un filtre : .cube (Capture One, DaVinci, Premiere…). Ils arrivent dans tes styles.' }), row(btn('Importer', () => $('#lookFile').click(), { type: 'button' }), btn('Raccourcis clavier', () => { learning = null; showKeys(); }, { type: 'button' })),
    el('h2', { textContent: 'Changer d\'appareil' }), el('p', { textContent: 'Pas de compte : un fichier contient tes styles, tes raccourcis et ton interface. Ouvre-le sur l\'autre appareil. Pour une photo en cours, exporte-la en « Projet Virage ».' }), row(btn('Enregistrer mes réglages', savePrefs, { type: 'button' }), btn('Les reprendre', () => { $('#prefsDlg').close(); pickFiles(); }, { type: 'button' })),
    ...(photos.length ? [el('h2', { textContent: 'Photos ouvertes' }), el('p', { textContent: 'Elles sont gardées sur cet appareil et reviennent quand tu rouvres Virage. Fermer efface la copie, pas tes réglages.' }), row(btn('Fermer celle-ci', () => { $('#prefsDlg').close(); closePhoto(cur); }, { className: 'danger' }), btn(tr`Fermer les ${photos.length}`, async () => { $('#prefsDlg').close(); for (const p of [...photos].reverse()) if (p !== cur) await closePhoto(p); closePhoto(cur); }, { className: 'danger', hidden: photos.length < 2 }))] : []),
    el('h2', { textContent: 'Ton avis' }), tools(['star', 'Noter Virage', () => report('note')], ['help', 'Signaler un bug', () => report('bug')], ['light', 'Proposer une idée', () => report('idea')]),
    ...(canShake ? [el('p', { textContent: 'Secouer le téléphone pour signaler un bug' }), el('div', { className: 'chips' }, pick('Activé', shaking(), () => setShake(true)), pick('Désactivé', !shaking(), () => setShake(false)))] : []),
    el('h2', { textContent: 'Statistiques' }), el('p', { textContent: "Une fois par jour, Virage compte qu'un appareil l'a ouvert : le système, et si l'appli est installée. Rien sur toi, rien sur tes photos." }), el('div', { className: 'chips' }, ...[['Activé', true], ['Désactivé', false]].map(([t, on]) => pick(t, counting() === on, () => { store.set('count', on); prefsPanel(); }))),
    el('p', { className: 'links' }, ...[['aide.html', 'Aide'], ['confidentialite.html', 'Vie privée'], ['mentions.html', 'Mentions et licences']].map(([href, t]) => el('a', { href: I.t(href), target: '_blank', textContent: t }))));
}
// Bord des outils : tirer pour élargir, double-clic pour la largeur d'origine.
{ const g = $('#widen'), set = w => { store.set('shape', { ...shapeAll(), width: w }); shapeUp(); }, now = () => $('aside').getBoundingClientRect().width || $('#panel').getBoundingClientRect().width; let from = null;
  g.onpointerdown = ev => { ev.preventDefault(); g.setPointerCapture(ev.pointerId); from = { x: ev.clientX, w: now() }; }; g.onpointermove = ev => { if (from) root.style.setProperty('--tools', M.clamp(from.w + (from.x - ev.clientX) * (root.dataset.side === 'left' ? -1 : 1), 250, Math.min(620, innerWidth * .6)) + 'px'); };
  g.onpointerup = g.onpointercancel = () => { if (from) { from = null; set(Math.round(now())); } }; g.ondblclick = () => set(0); g.onkeydown = ev => { const d = { ArrowLeft: 20, ArrowRight: -20 }[ev.key]; if (d) { ev.preventDefault(); ev.stopPropagation(); set(Math.round(now() + d * (root.dataset.side === 'left' ? -1 : 1))); } }; }

// ---------- Noter, signaler un bug, proposer une idée : part vers /api/report, qui prévient l'auteur ----------
const VERSION = '1.0', troubles = []; // dernières erreurs, jointes à un bug si on est d'accord
for (const k of ['error', 'unhandledrejection']) addEventListener(k, ev => { troubles.push(String(ev.reason?.stack ?? ev.reason ?? ev.error?.stack ?? ev.message).slice(0, 400)); if (troubles.length > 5) troubles.shift(); });
const KINDS = { note: ['Noter', "Qu'est-ce que tu en penses ?"], bug: ['Un bug', "Qu'est-ce qui s'est passé, et qu'est-ce que tu faisais juste avant ?"], idea: ['Une idée', "Qu'est-ce qui te manque ?"] };
const REPORT_URL = 'api/report'; // fonction Cloudflare Pages ; mettre une adresse complète si le site est hébergé ailleurs
const isBug = f => /\.vbug$/i.test(f.name);
const post = async body => { const q = await fetch(REPORT_URL, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: await seal(body) }), a = await q.json().catch(() => ({})); return { ok: q.ok && a.ok, status: q.status, error: a.error }; };
// Sans connexion, un message attend sur l'appareil et part au retour du réseau. Cinq au plus.
const later = async body => { const l = await disk.get('outbox') ?? []; if (l.length >= 5) return false; await disk.put('outbox', [...l, body]); return true; };
async function sendLater() {
  const work = async lock => { if (lock === null) return; let l = await disk.get('outbox') ?? [], sent = 0; for (const body of [...l]) { let r; try { r = await post(body); } catch { break; } if (r.status === 403) { body.beta = ''; await disk.put('outbox', l); break; } if (!r.ok && (r.status === 429 || r.status >= 500)) break; l = l.filter(q => q !== body); await disk.put('outbox', l); if (r.ok) sent++; } if (sent) toast('Ton message en attente est parti. Merci !'); };
  if (navigator.onLine) await (navigator.locks ? navigator.locks.request('virage-envoi', { ifAvailable: true }, work) : work()).catch(console.warn);
}
addEventListener('online', () => setTimeout(sendLater, 1000)); setTimeout(sendLater, 4000);
let shotPic = null; // capture à joindre : toujours montrée avant l'envoi
const shrink = src => { const s = Math.min(1, 1400 / Math.max(src.width, src.height)), c = el('canvas', { width: Math.max(1, Math.round(src.width * s)), height: Math.max(1, Math.round(src.height * s)) }); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .82); };
// Capture. Sur téléphone, Virage redessine sa page (shot.js). Sur ordinateur, on partage l'onglet une fois, puis on prend l'image quand on veut. F8 la prend tout de suite ; le bouton du rapport laisse d'abord aller là où est le bug.
const canShoot = !!navigator.mediaDevices?.getDisplayMedia && !matchMedia('(pointer: coarse)').matches; // au doigt : certains navigateurs ont la fonction, mais elle refuse toujours
let shooting = null; // { stream, snap, stop } tant que la barre « Capturer » est affichée
const BYHAND = 'Ce téléphone n\'a pas donné la capture. Fais-la avec ses boutons, puis touche « Une image ».';
const onTop = () => [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body; // une fenêtre ouverte bloque tout ce qui est en dehors d'elle
async function shoot(kind, now, shaken) {
  if (shooting) return shooting.snap?.(); shooting = {}; const d = $('#reportDlg'); let stream;
  const end = pic => { shooting?.watch?.disconnect(); shooting = null; stream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); bar.remove(); if (pic) shotPic = pic; };
  const bar = el('div', { id: 'shootBar', popover: 'manual', attrs: { role: 'group', 'aria-label': "Capturer l'écran" } }, el('span', { textContent: shaken ? 'Un bug ?' : 'Va là où est le bug.' }), btn(shaken ? 'Non' : 'Annuler', () => { end(); if (shaken) toast('Secouer propose de signaler un bug.', ['Ne plus le faire', () => setShake(false)]); else report(kind); }), btn(canShoot ? 'Capturer (F8)' : 'Capturer', () => shooting.snap(), { className: 'primary' }));
  try {
    let v; if (canShoot) { stream = await navigator.mediaDevices.getDisplayMedia({ video: true, preferCurrentTab: true }); v = el('video', { muted: true, srcObject: stream }); await v.play(); stream.getTracks()[0].onended = () => { end(); report(kind); }; } d.close();
    let taken = false; const snap = shooting.snap = async () => { if (taken) return; taken = true; bar.hidden = true; $('#toast').classList.remove('on'); await new Promise(ok => setTimeout(ok, 400)); if (!shooting) return; if (!v) { let pic = null; try { pic = shrink(await paintPage(render)); } catch (err) { console.warn(err); } end(pic); report(kind); if (!pic) toast(BYHAND); return; } const c = el('canvas', { width: v.videoWidth, height: v.videoHeight }); c.getContext('2d').drawImage(v, 0, 0); end(shrink(c)); report(kind); }; // 400 ms : le temps que la barre ait disparu de l'image partagée
    if (now) return await snap();
    const place = () => { const to = onTop(); if (bar.parentNode !== to) { to.append(bar); bar.showPopover?.(); } }; place(); shooting.watch = new MutationObserver(place); shooting.watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  } catch (err) { console.warn(err); end(); if (!now || err.name !== 'NotAllowedError') { report(kind); toast("Ce navigateur n'a pas donné la capture. Fais-la toi-même (Windows + Maj + S), puis colle-la ici avec Ctrl + V."); } }
}
if (canShoot) addEventListener('keydown', ev => { if (ev.key !== 'F8' || ev.repeat || ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); shoot(reportKind === 'idea' && $('#reportDlg').open ? 'idea' : 'bug', true); }, true);
let reportKind = 'bug';
// Téléphone : secouer propose de capturer. Rien ne part sans un appui sur « Capturer ». iOS veut une autorisation, demandée en l'activant dans « Ton interface ».
const canShake = !canShoot && 'DeviceMotionEvent' in window && matchMedia('(pointer: coarse)').matches, askShake = window.DeviceMotionEvent?.requestPermission, onApple = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), shaking = () => store.get('shake', !onApple);
const onShake = shaker(() => { if (!shooting && !busy && !fingers.size && !$('#reportDlg').open) { navigator.vibrate?.(40); shoot('bug', false, true); } }), feel = ev => { const q = ev.acceleration; if (q?.x != null) onShake(q.x, q.y, q.z, performance.now()); };
const listen = () => { removeEventListener('devicemotion', feel); if (canShake && shaking()) addEventListener('devicemotion', feel); };
async function setShake(on) { if (on && onApple && askShake && await askShake.call(DeviceMotionEvent).catch(() => '') !== 'granted') { toast("Le téléphone n'a pas donné accès aux mouvements."); on = false; } store.set('shake', on); listen(); if ($('#prefsDlg').open) prefsPanel(); }
listen();
function report(kind) {
  reportKind = kind;
  const d = $('#reportDlg'), draft = () => store.get('report', {}), keep = o => store.set('report', { ...draft(), ...o }), text = el('textarea', { rows: 5, maxLength: 3000, value: draft().text ?? '', placeholder: KINDS[kind][1], oninput: ev => keep({ text: ev.target.value }), attrs: { 'aria-label': KINDS[kind][1] } });
  const who = el('input', { type: 'text', maxLength: 100, value: draft().who ?? '', placeholder: 'Pseudo Discord ou e-mail', oninput: ev => keep({ who: ev.target.value }) }), about = el('input', { type: 'checkbox', checked: kind === 'bug' }); let stars = draft().stars ?? 0;
  const system = () => ({ version: VERSION, appareil: navigator.userAgent.slice(0, 200), ecran: `${innerWidth} × ${innerHeight}, ×${dpr()}`, onglet: cur ? tabName(tab) : 'Accueil', interface: ui, langue: navigator.language, ...(cur ? { photo: engine.size.join(' × '), calques: cur.e.layers.length, traits: cur.e.strokes.length } : {}), erreurs: troubles.join('\n---\n').slice(0, 1500) });
  const made = () => ({ virage: 1, kind, id: [...crypto.getRandomValues(new Uint8Array(3))].map(v => v.toString(16).padStart(2, '0')).join(''), at: new Date().toISOString(), ...(kind === 'note' ? { stars } : {}), message: text.value.trim(), contact: who.value.trim(), system: about.checked ? system() : { version: VERSION }, ...(about.checked && cur ? { edit: Object.fromEntries(Object.keys(DEF).filter(k => cur.e[k] !== DEF[k][4]).map(k => [k, cur.e[k]])) } : {}), ...(shotPic ? { screenshot: shotPic } : {}) });
  const ok = () => { const noted = kind !== 'note' || stars; if (noted && text.value.trim().length >= 5) return true; toast(noted ? 'Écris quelques mots de plus.' : 'Choisis une note.'); };
  const code = el('input', { type: 'text', maxLength: 80, value: store.get('beta', ''), oninput: ev => store.set('beta', ev.target.value.trim()), attrs: { autocomplete: 'off', spellcheck: false, 'aria-label': 'Code bêta-testeur' } }), beta = el('details', { open: !!code.value }, el('summary', { textContent: 'Code bêta-testeur' }), code, hint("Avec un code, tu peux envoyer plus d'idées et de bugs. Sans code : 2 idées et 3 bugs par jour."));
  const rows = el('div', { className: 'stars', attrs: { role: 'radiogroup', 'aria-label': 'Ta note' } }), draw = () => rows.replaceChildren(...[1, 2, 3, 4, 5].map(i => el('button', { className: i <= stars ? 'on' : '', onclick: () => { stars = i; keep({ stars }); draw(); rows.children[i - 1].focus(); }, attrs: { role: 'radio', 'aria-checked': i === stars, 'aria-label': tr`${i} sur 5` } }, icon('star')))); draw();
  const send = btn('Envoyer', async () => {
    if (!ok()) return; send.disabled = true; send.textContent = I.t('Envoi…'); const body = made();
    try { const full = { ...body, beta: code.value.trim() }, a = await post(full).catch(async err => { if (await later(full)) return { ok: true, waits: true }; throw err; }); if (!a.ok) throw new Error(a.error || 'service absent'); store.set('report', { who: who.value }); shotPic = null; d.close(); toast(a.waits ? 'Pas de connexion : ton message partira tout seul quand elle reviendra.' : kind === 'note' ? 'Merci pour ta note !' : 'Merci, c\'est envoyé.'); }
    catch (err) { console.warn(err); const said = /^(Trop|Ce code|Tu as)/.test(err.message); if (/^(Trop|Ce code)/.test(err.message)) beta.open = true; toast(said ? err.message : 'Envoi impossible pour l\'instant. « Enregistrer » garde ton message dans un fichier .vbug.'); } finally { send.disabled = false; send.textContent = I.t('Envoyer'); }
  }, { className: 'primary' });
  const pick = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async ev => { const f = ev.target.files[0]; if (!f) return; try { shotPic = shrink(await createImageBitmap(f)); report(kind); } catch { toast('Cette image ne se lit pas.'); } } });
  const shots = shotPic ? [el('figure', { className: 'grab' }, el('img', { src: shotPic, alt: 'Capture qui sera envoyée' }), btn('Retirer', () => { shotPic = null; report(kind); }, { className: 'danger' }))]
    : [tools(['whole', "Capturer l'écran", () => shoot(kind), canShoot ? { title: "Capturer l'écran. F8 le fait depuis n'importe où" } : {}], ...(cur ? [['image', 'Ma photo', () => { const c = pic(probe(cur.e, 1400)); L.stamp(c.getContext('2d'), cur.e, engine, c.width, c.height); shotPic = shrink(c); report(kind); }, { title: 'Joindre une petite copie de la photo affichée' }]] : []), ['plus', 'Une image', () => pick.click()]), pick, hint(canShoot ? "Astuce : F8 capture ce que tu vois, n'importe quand, même avec un menu ouvert." : '« Capturer l\'écran » te laisse aller là où est le bug. Ton texte est gardé.')];
  d.onpaste = async ev => { const f = [...ev.clipboardData.files].find(q => q.type.startsWith('image/')); if (!f || kind === 'note') return; ev.preventDefault(); try { shotPic = shrink(await createImageBitmap(f)); report(kind); } catch { toast('Cette image ne se lit pas.'); } };
  $('#reportTitle').textContent = I.t('Ton avis'); $('#reportBody').replaceChildren(seg(...Object.entries(KINDS).map(([k, [t]]) => btn(t, () => report(k), { attrs: { 'aria-pressed': k === kind } }))), ...(kind === 'note' ? [rows] : []), text, ...(kind === 'note' ? [] : shots), el('label', { className: 'pickone' }, 'Pour te répondre (facultatif)', who), el('label', { className: 'tick' }, about, "Joindre la version, le navigateur, l'écran, les réglages et les dernières erreurs"), beta,
    el('menu', {}, btn('Fermer', () => d.close()), ...(kind === 'bug' ? [btn('Enregistrer', async () => { if (ok()) { const q = made(); save([new File([await seal(q)], `bug-${q.id}.vbug`, { type: 'application/x-virage-bug' })]); } }, { title: 'Garder ce rapport dans un fichier .vbug' })] : []), send)); $('#prefsDlg').close(); if (!d.open) d.showModal();
}
// Un .vbug reçu : le message, la capture, et de quoi revoir le problème. Il vient de n'importe qui : que du texte, et une image vérifiée.
async function openBug(f) {
  let q, sealed; try { if (f.size > 8e6) throw 0; ({ data: q, sealed } = await unseal(new Uint8Array(await f.arrayBuffer()))); if (q?.virage !== 1 || typeof q.message !== 'string') throw 0; } catch (err) { return toast(err?.message === 'modifié' ? tr`« ${f.name} » a été modifié ou abîmé après son enregistrement : je ne l'ouvre pas.` : tr`« ${f.name} » n'est pas un rapport de bug lisible.`); }
  const img = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(q.screenshot ?? '') ? q.screenshot : '', line = (k, v) => [el('dt', { textContent: k }), el('dd', { textContent: String(v).slice(0, 2000) })], look = q.edit && typeof q.edit === 'object' ? T.cleanLook(q.edit, DEF) : null, d = $('#reportDlg');
  $('#reportTitle').textContent = 'Bug ' + String(q.id ?? '').slice(0, 12); $('#reportBody').replaceChildren(...(sealed && !q.suspect ? [] : [el('p', { className: 'doubt' }, icon('help'), "Suspect : ce rapport n'a pas la protection de Virage. Il vient d'une vieille version, ou il a été fait à la main.")]), el('p', { className: 'said', textContent: I.raw(q.message.slice(0, 3000)) }), ...(img ? [el('figure', { className: 'grab' }, el('a', { href: img, download: 'capture.jpg', title: 'Enregistrer la capture' }, el('img', { src: img, alt: 'Capture jointe' })))] : []), el('dl', {}, ...(q.at ? line('date', q.at) : []), ...(q.contact ? line('contact', q.contact) : []), ...Object.entries(q.system && typeof q.system === 'object' ? q.system : {}).slice(0, 20).filter(([, v]) => v !== '').flatMap(([k, v]) => line(k.slice(0, 30), typeof v === 'object' ? JSON.stringify(v) : v))),
    el('menu', {}, btn('Fermer', () => d.close()), ...(look && Object.keys(q.edit).length ? [btn('Appliquer ses réglages', () => { Object.assign(cur.e, Object.fromEntries(Object.keys(DEF).filter(k => k in q.edit).map(k => [k, look[k]]))); d.close(); commit(); refresh(); }, { className: 'primary', disabled: !cur, title: cur ? 'Reproduire ses réglages sur ta photo' : "Ouvre d'abord une photo" })] : []))); if (!d.open) d.showModal();

}

$('#prefs').onclick = () => { prefsPanel(); $('#prefsDlg').showModal(); };
const sizeBy = k => () => { if (tab !== 'brush') return; brush.size = M.clamp(Math.round(brush.size * k), 6, 300); refresh(); };
const paintWith = (shape, erase) => () => { goTab('brush'); Object.assign(brush, { shape, erase, mode: ['heal', 'select'].includes(brush.mode) ? 'adjust' : brush.mode }); refresh(); };
const ACTIONS = { // nom : [description, geste]
  find: ['Chercher un outil ou un réglage', () => openFind()], move: ['Déplacer un morceau de la photo', () => { goTab('brush'); pickMode(); if (cur.e.sel) brush.shape = 'move'; refresh(); toast(cur.e.sel ? 'Glisse-le où tu veux sur la photo.' : "Entoure le morceau, puis glisse-le où tu veux."); }], surprise: ['Surprends-moi', surprise], film: ['Faire une vidéo', () => openFilm()],
  before: ["Maintenir pour voir l'original", () => setBefore(true)], compare: ['Comparer avant et après', () => $('#compare').click()], zoom: ['Ajuster ou 100 %', () => toggleZoom()], clip: ['Zones bouchées et brûlées', () => $('#clip').click()],
  help: ['Explications des réglages', () => { setHelp(!helping()); toast(helping() ? 'Explications affichées sous chaque réglage.' : 'Explications masquées. Touche le nom d\'un réglage pour la lire.'); }],
  all: ['Réglages', () => goTab('all')], crop: ['Recadrer', () => goTab('crop')], layers: ['Déplacer un calque', () => goTab('layers')], brush: ['Pinceau', paintWith('brush', false)], heal: ['Effacer un objet', () => { goTab('brush'); brush.mode = 'heal'; if (['hide', 'black'].includes(brush.way)) brush.way = 'ai'; refresh(); }], hide: ['Cacher un visage ou un texte', () => { goTab('brush'); brush.mode = 'heal'; brush.way = 'hide'; refresh(); }], lasso: ['Lasso', () => { goTab('brush'); brush.last = 'lasso'; pickMode(); refresh(); }], erase: ['Gomme', paintWith('brush', true)], line: ['Dégradé', paintWith('line', false)],
  text: ['Ajouter un texte', () => { goTab('layers'); addText(); }], ink: ['Prendre une couleur dans la photo', () => { goTab('brush'); brush.mode = 'color'; picking = 'ink'; refresh(); }], mono: ['Noir et blanc', mono], smaller: ['Pinceau plus petit', sizeBy(1 / 1.2)], bigger: ['Pinceau plus gros', sizeBy(1.2)],
  bug: ['Capturer un bug', () => shoot('bug', true)], undo: ['Annuler|geste', () => travel('undo', 'redo')], redo: ['Rétablir', () => travel('redo', 'undo')], past: ['Historique', () => openPast()], sky: ['Isoler le ciel', () => pickSky()], auto: ['Retouche auto', () => auto(true, true)], subject: ['Isoler le sujet', () => { goTab('magic'); isolate(); }], blurBack: ['Flouter le fond', () => { goTab('magic'); backdrop('blur'); }], colorize: ['Coloriser', () => colorize()], frame: ['Cadrage auto', () => { goTab('crop'); autoFrame(); }], styles: ['Styles', () => goTab('styles')], image: ['Ajouter une image', () => { goTab('layers'); $('#layerFile').click(); }],
};
// ---------- Chercher : tout ce que l'app sait faire, au bout d'un mot ----------
// Les outils et réglages sont lus dans les panneaux eux-mêmes : un nouvel outil est trouvé sans rien ajouter ici. WORDS : les mots de tous les jours, en français et en anglais.
const WORDS = [
  ['sombre noir nuit eclaircir lumineux dark bright brighten night', ['Ombres', 'Exposition', 'Retouche auto']], ['clair brule blanc ciel cramé surexpose bright blown sky', ['Hautes lumières', 'Exposition', 'Blancs']], ['cacher censurer flouter visage plaque adresse numero anonyme pixeliser hide blur censor face plate pixelate', ['Cacher un visage ou un texte']], ['wifi internet mot de passe password box', ['QR code']], ['contre jour visage backlight face', ['Ombres', 'Contre-jour']],
  ['jaune orange bleu froid chaud blanc yellow blue cold warm white balance', ['Température', 'Couleurs auto', 'Pipette de blanc']], ['couleur terne fade vif dull vivid colorful pop', ['Vibrance', 'Saturation']], ['noir blanc gris black white grey gray', ['Noir et blanc']],
  ['flou bouge net nettete precis blurry sharp sharpen', ['Netteté', 'Texture', 'Clarté']], ['ciel nuage bleu sky cloud blue', ['Isoler le ciel']], ['historique etapes revenir avant history steps past', ['Historique']], ['bokeh portrait flou fond arriere plan background blur', ['Flouter le fond', 'Isoler le sujet']], ['grain bruit pixel iso noise noisy', ['Bruit de luminance', 'Bruit de couleur']],
  ['enlever retirer supprimer effacer gommer objet personne gens passant fil poubelle bouton remove delete erase object people wire', ['Effacer un objet', 'Effacer le sujet']], ['detourer decouper fond transparent png cutout cut out transparent background', ['Isoler le sujet', 'Image détourée']],
  ['yeux rouges flash oeil red eye eyes pupil', ['Yeux rouges']], ['pipette teinte precise vetement changer couleur point color', ['Prendre une couleur']], ['droit penche tordu horizon incline tilted straight level', ['Horizon', 'Redresser']], ['couper recadrer taille format carre rogner crop square trim resize', ['Recadrer', 'Cadrage auto']], ['tourner pivoter rotation retourner miroir rotate flip mirror', ['Recadrer', 'Tourner', 'Miroir']],
  ['qrcode lien site scanner url link scan', ['QR code']], ['ia fausse vraie image fake generee chatgpt midjourney deepfake ai generated real', ["Vérifier l'image"]], ['scan scanner numeriser papier feuille facture recu ordonnance document paper receipt invoice', ['Scanner un document']], ['ecrire titre legende mot write title caption word', ['Ajouter un texte', 'Texte derrière']], ['collage plusieurs photos mosaique assembler combine several photos', ['Faire un montage']], ['passant touriste foule gens tourist crowd remove people median', ['Enlever les passants']], ['hdr bracketing exposition contre jour exposure', ['Ciel et ombres (HDR)']], ['macro focus stacking nettete sharp', ['Tout net']], ['nuit rafale bruit night burst noise', ['Moins de bruit']], ['etoile feu artifice phare star trail fireworks', ['Traînées de lumière', 'Pose longue']], ['filigrane signature logo copyright watermark', ['Exporter']], ['diaporama slideshow musique music chanson song video film animer bouger reel tiktok mouvement 3d parallaxe parallax animate move', ['Faire une vidéo']], ['instagram grille carrousel decouper split', ['Exporter']], ['coller deux trois bulles polaroid pile grille grid stack', ['Faire un montage']], ['deplacer bouger decaler decoller morceau selection move shift', ['Déplacer un morceau de la photo']], ['autocollant sticker contour blanc whatsapp', ['Autocollant', 'Isoler le sujet']], ['neige pluie etoiles meteo snow rain weather', ['Neige', 'Pluie', 'Étoiles']], ['hasard idee inspiration random idea', ['Surprends-moi']], ['brouillard brume voile fog haze mist', ['Correction du voile']],
  ['ancienne vieille photo restaurer coloriser old restore', ['Coloriser']], ['grande agrandir resolution enlarge upscale bigger', ['Agrandir ×2']], ['petit leger poids compresser reduire enregistrer telecharger partager compress smaller save download compress smaller save download share plusieurs photos lien zip swisstransfer dropbox drive send several link', ['Exporter']], ['logo image calque superposer overlay layer', ['Ajouter une image']],
  ['style filtre ambiance preset filter mood look', ['Styles', 'Surprends-moi']], ['revenir arriere erreur back mistake', ['Annuler']], ['peindre dessiner colorier crayon draw paint', ['Pinceau']], ['entourer zone partie selection select area', ['Lasso']], ['police fonte font', ['Ajouter une police', 'Ajouter un texte']],
];
const simple = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9×]+/g, ' ').trim(), SMALL = new Set('je j le la les l un une des de du d a au aux ma mon mes ce cette ca est c et en sur dans pour plus trop tres faire fais mettre mets veux voudrais photo photos image images the to of is it my an i want make on in too very'.split(' '));
const PICKABLE = '.tools button, .goals button, .row button, .seg button, .look, .sl > span, .head h2', textOf = n => (n.matches('button') ? n.querySelector('span') ?? n : n).textContent.trim();
let everything = [];
function gather() { // [{ t : nom, w : onglet, i : icône, hay : [nom, mots, aide], run }]
  const out = [], seen = new Set(), add = (t, w, i, run, more = '') => { const key = simple(t); if (!key || seen.has(key)) return; seen.add(key); out.push({ t, w, i, run, hay: [key, simple(WORDS.flatMap(([q, names]) => (names.some(n => simple(I.t(n)) === key) ? [q] : [])).join(' ')), simple(more + ' ' + w)] }); };
  const app = I.t('App'), link = (t, href) => add(I.t(t), app, 'help', () => window.open(I.t(href), '_blank', 'noopener'));
  add(I.t('Ouvrir des photos'), app, 'open', pickFiles); if (!inApp) add(I.t("Installer l'app"), app, 'down', install); add(I.t('Créer une image'), app, 'plus', () => openNew('blank')); add(I.t('Faire un montage'), app, 'montage', () => openNew('mont')); add(I.t('QR code'), app, 'qr', openQr); add(I.t('Scanner un document'), app, 'page', openScan); add(I.t('Défi photo'), app, 'trophy', () => newDuel()); add(I.t('Mes défis'), app, 'trophy', () => window.open('defi', '_blank', 'noopener')); for (const k in MERGES) add(I.t(MERGES[k][0]), I.t('Fusionner'), MERGES[k][1], () => { fusion = k; openNew('merge'); }); if (cur) add(I.t('Infos de la photo'), app, 'help', () => photoInfo(cur)); add(I.t("Vérifier l'image"), I.t("Trace d'IA ou de retouche"), 'find', () => (cur ? checkPhoto(cur) : $('#checkFile').click())); if (visible().length > 1) add(I.t('Comparer et trier'), app, 'split', sortShots); if (cur) add(I.t("Photo d'identité"), app, 'person', () => { goTab('crop'); cur.e.crop = M.autoCrop({ ...cur.e.crop, ratio: ID }, ...frame()); commit(); refresh(); }); if (cur) add(I.t('Exporter'), app, 'down', () => $('#export').click());
  if (cur) for (const [a, [t, f]] of Object.entries(ACTIONS)) if (!['find', 'before', 'all'].includes(a)) add(I.t(t), app, FACE[a] ?? 'brush', f);
  if (cur) { scanning = true; const { mode, shape } = brush; for (const k of tabsNow()) if (k !== 'styles') for (const m of k === 'brush' ? ['select', 'adjust', 'color', 'heal'] : ['']) {
    const set = () => { if (m) { brush.mode = m; brush.shape = m === 'select' ? 'lasso' : 'brush'; } }; set(); const box = el('div', {}, ...PANELS[k]());
    for (const n of box.querySelectorAll(PICKABLE)) if (!n.disabled) { const name = textOf(n), fold = n.closest('.foldBody') && ['arts', 'airs'].find(q => k === 'fx' && (q === 'arts' ? n.matches('.look') : n.closest('.plans'))); add(name, I.t(tabName(k)), n.querySelector('svg')?.dataset.n ?? k, () => { set(); if (fold) opened[fold] = true; reach(k, name); }, n.title); }
  } Object.assign(brush, { mode, shape }); scanning = false; }
  if (cur) for (const m in MOODS) for (const [n, e] of Object.entries(MOODS[m])) add(I.t(n), I.t('Styles'), 'styles', () => { mood = m; goTab('styles'); wear(n, e); refresh(); }, I.t(m));
  add(I.t('Raccourcis clavier'), app, 'help', () => $('#keys').click()); add(I.t('Mon interface'), app, 'prefs', () => $('#prefs').click()); add(I.t('Changer de thème'), app, 'invert', () => $('#theme').click()); add(I.t('Donner ton avis'), app, 'help', () => report('idea')); link('Aide', 'aide.html'); return out;
}
function reach(k, name) { // va jusqu'à l'outil : il s'exécute, ou le réglage se montre
  goTab(k); refresh(); const n = [...panel.querySelectorAll(PICKABLE)].find(q => textOf(q) === name); if (!n) return;
  for (let d = n.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; const box = n.closest('.sl') ?? n; box.scrollIntoView({ block: 'center' });
  if (n.matches('button')) return n.click(); box.classList.add('here'); setTimeout(() => box.classList.remove('here'), 1600); box.querySelector('input[type=range]').focus({ preventScroll: true });
}
function search(text) {
  const q = simple(text).split(' ').filter(w => w && !SMALL.has(w)); if (!q.length) return [];
  const near = (hay, w) => { let best = 0; for (const h of hay.split(' ')) { if (h === w) return 1; if (h.startsWith(w)) best = Math.max(best, .9); else if (w.length > 4 && h.startsWith(w.slice(0, -2))) best = Math.max(best, .6); else if (h.length > 4 && w.startsWith(h)) best = Math.max(best, .8); } return best; };
  return everything.map(x => { let s = 0; for (const w of q) { const v = Math.max(near(x.hay[0], w) * 10, near(x.hay[1], w) * 9, near(x.hay[2], w) * 3); s += v || -4; } return { x, s: s - x.t.length / 40 }; }).filter(r => r.s > 0).sort((a, b) => b.s - a.s).slice(0, 9).map(r => r.x);
}
function openFind() { if (busy) return; everything = gather(); $('#findDlg').showModal(); const box = $('#findDlg input'); box.value = ''; showFound(); box.focus(); }
let atFound = 0;
function showFound() {
  const text = $('#findDlg input').value.trim(), usual = store.get('recent', []).concat(['Retouche auto', 'Isoler le sujet', 'Effacer un objet', 'Ajouter un texte', 'Faire un montage', 'Exporter', 'Ouvrir des photos'].map(I.t)), list = text ? search(text) : [...new Set(usual)].map(t => everything.find(x => x.t === t)).filter(Boolean).slice(0, 7); atFound = 0;
  $('#findList').replaceChildren(...list.map((x, i) => el('button', { onclick: () => { $('#findDlg').close(); store.set('recent', [x.t, ...store.get('recent', []).filter(t => t !== x.t)].slice(0, 5)); x.run(); }, onpointermove: () => mark_(i), attrs: { role: 'option', id: 'found' + i, tabindex: -1 } }, icon(x.i), el('span', { textContent: I.raw(x.t) }), el('small', { textContent: I.raw(x.w) }))), ...(text && !list.length ? [el('p', { className: 'hint', textContent: 'Rien trouvé. Essaie un autre mot, par exemple « flou » ou « couleur ».' })] : []));
  mark_(0);
}
function mark_(i) { const all = [...$('#findList').querySelectorAll('button')]; atFound = all.length ? (i + all.length) % all.length : 0; all.forEach((b, k) => b.setAttribute('aria-selected', k === atFound)); all[atFound]?.scrollIntoView({ block: 'nearest' }); $('#findDlg input').setAttribute('aria-activedescendant', all.length ? 'found' + atFound : ''); }
$('#findDlg input').oninput = showFound; $('#find').onclick = openFind;
$('#findDlg input').onkeydown = ev => { if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); mark_(atFound + (ev.key === 'ArrowDown' ? 1 : -1)); } if (ev.key === 'Enter') { ev.preventDefault(); $('#findList').querySelectorAll('button')[atFound]?.click(); } };

// ---------- Clic droit sur la photo : ce qu'on peut faire à cet endroit ----------
canvas.oncontextmenu = ev => {
  ev.preventDefault(); if (!cur || busy || thinking || rubbing || ev.pointerType === 'touch' || !$('#spot').showPopover) return; const at = { clientX: ev.clientX, clientY: ev.clientY }, src = toSource(local(at)); if (src.some(v => v < 0 || v > 1)) return;
  const [fx, fy] = M.apply(toFrame(), ...local(at)), [ow, oh] = frame(), h = !home && layerAt(at), l = h && cur.e.layers[h.i], take = what => { picking = what; pick(at); }, object = async f => { const m = await findSubject(src); if (m) f(m); }, onLayer = f => () => { goTab('layers'); sel = h.i; f(); refresh(); };
  const list = [...(l ? [['copy', 'Dupliquer ce calque', onLayer(() => double())], ['brush', 'Retoucher ce calque', () => openLayer(h.i)], ['trash', 'Supprimer ce calque', onLayer(dropLayer), 1]] : [
    ['person', 'Isoler ceci', () => { goTab('magic'); isolate(src); }], ['lasso', 'Sélectionner ceci', () => object(m => { goTab('brush'); brush.join = ''; choose(m); })], ['arrows', 'Déplacer ceci', () => object(async m => { goTab('brush'); brush.join = ''; await choose(m); brush.shape = 'move'; refresh(); toast('Glisse-le où tu veux sur la photo.'); })], ['erase', 'Effacer ceci', () => object(m => { goTab('brush'); brush.mode = 'heal'; brush.way = 'ai'; refresh(); rubOut(holeIn(m)); }), 1]]),
    ['drop', 'Prendre cette couleur', () => { take('ink'); goTab('brush'); brush.mode = 'color'; refresh(); }], ...(home ? [] : [['light', 'Ceci devrait être blanc', () => take(true)], ['type', 'Écrire ici', () => { goTab('layers'); addText({ x: fx / ow, y: fy / oh }); }]]), ['big', view.fit ? 'Voir à 100 % ici' : 'Revoir en entier', () => toggleZoom(...local(at))], ['find', 'Chercher un outil…', openFind]];
  popMenu(list, ev.clientX, ev.clientY);
};
// from : le bouton qui ouvre. Le menu tombe juste dessous, à sa largeur ; un second clic le referme.
let wasOpen = false; addEventListener('pointerdown', () => { wasOpen = $('#spot').matches(':popover-open'); }, true);
function popMenu(list, x, y, from) {
  if (from) { if (wasOpen) { wasOpen = false; return; } const r = from.getBoundingClientRect(); x = r.left; y = r.bottom + 4; }
  const box = $('#spot'); box.style.minWidth = from?.classList.contains('target') ? from.offsetWidth + 'px' : ''; box.replaceChildren(...list.map(([i, t, f, bad, now]) => el('button', { className: 'ghost' + (bad ? ' danger' : ''), onclick: () => { box.hidePopover(); f(); }, attrs: now ? { 'aria-current': true } : {} }, typeof i === 'string' ? icon(i) : i, el('span', { textContent: t }))));
  box.showPopover(); box.style.left = Math.min(x, innerWidth - box.offsetWidth - 8) + 'px'; box.style.top = Math.min(y, innerHeight - box.offsetHeight - 8) + 'px'; box.querySelector('button').focus({ focusVisible: false });
}
$('#spot').onkeydown = ev => { const d = { ArrowDown: 1, ArrowUp: -1 }[ev.key]; if (!d) return; ev.preventDefault(); ev.stopPropagation(); const all = [...$('#spot').children]; all[(all.indexOf(document.activeElement) + d + all.length) % all.length].focus(); };
// Coller une image (Ctrl + V) : elle s'ouvre, ou se pose en calque si une photo est déjà là.
addEventListener('paste', ev => { if (document.querySelector('dialog[open]') || busy || ev.target.matches?.('textarea, input:not([type=range])')) return; if (cur && clipped && ev.clipboardData.getData('text/plain') === clipped.mark) { ev.preventDefault(); return putThing(); } const f = [...ev.clipboardData.files].filter(q => /^image\//.test(q.type)); if (!f.length) return; ev.preventDefault(); if (!cur || home) return addFiles(f); goTab('layers'); addImages(f); });

// Barre de raccourcis sur la photo : cinq au plus, choisis dans « Ton interface ». Pensée pour le doigt, utile aussi à la souris.
const FACE = { bug: 'bug', find: 'find', move: 'arrows', surprise: 'dice', film: 'film', past: 'undo', sky: 'cloud', before: 'eye', compare: 'split', zoom: 'big', clip: 'light', help: 'help', all: 'all', crop: 'crop', layers: 'layers', brush: 'brush', heal: 'erase', hide: 'eyeOff', lasso: 'lasso', erase: 'erase', line: 'grad', text: 'type', ink: 'drop', mono: 'invert', undo: 'undo', redo: 'redo', auto: 'magic', subject: 'person', blurBack: 'blur', colorize: 'palette', frame: 'crop', styles: 'styles', image: 'image' };
const quick = () => store.get('quick', matchMedia('(pointer: coarse)').matches ? ['find', 'auto', 'subject', 'heal'] : []).filter(a => FACE[a]).slice(0, 5);
function quickBar() { $('#quick').replaceChildren(...quick().map(a => { const b = el('button', { title: ACTIONS[a][0], attrs: { 'aria-label': ACTIONS[a][0] }, onclick: () => cur && a !== 'before' && ACTIONS[a][1]() }, icon(FACE[a])); if (a === 'before') { b.onpointerdown = ev => { b.setPointerCapture(ev.pointerId); setBefore(true); }; b.onpointerup = b.onpointercancel = () => setBefore(false); b.oncontextmenu = ev => ev.preventDefault(); } return b; })); }
// Raccourcis de l'interface choisie, avec les changements de l'utilisateur : { geste: touche }.
const keysNow = () => { const mine = store.get('keys', {})[ui] ?? {}, out = Object.fromEntries(Object.entries(UIS[ui].keys).filter(([, a]) => !Object.hasOwn(mine, a))); for (const [a, k] of Object.entries(mine)) if (ACTIONS[a] && k) out[k] = a; return out; };
let learning = null; // geste dont on attend la nouvelle touche
function showKeys() {
  const now = Object.fromEntries(Object.entries(keysNow()).map(([k, a]) => [a, k])), mine = Object.keys(store.get('keys', {})[ui] ?? {}).length;
  const rows = l => el('dl', {}, ...l.flatMap(([k, t]) => [el('dt', { textContent: k }), el('dd', { textContent: t })])), acts = Object.entries(ACTIONS).filter(([a]) => (a !== 'all' || ui === 'lr') && a !== 'bug').sort(([a], [b]) => !!now[b] - !!now[a]); if (learning) opened.keysTools = true;
  $('#keysBody').replaceChildren(rows([['Ctrl + K', 'Chercher un outil ou un réglage'], ['Ctrl + Z / Maj + Z', 'Annuler, rétablir'], ['Espace + glisser', 'Se déplacer dans la photo'], ...(now.before ? [[now.before.toUpperCase(), ACTIONS.before[0]]] : []), ['Double-clic', 'Remettre un réglage à zéro'], ...(canShoot ? [['F8', 'Capturer un bug']] : []), ['Ctrl + C / V', 'Copier, coller une image'], ['Ctrl + O / E', 'Ouvrir, exporter']]),
    more('keysSel', 'Sélection et calques', rows([['Ctrl + A / D', 'Tout sélectionner, désélectionner'], ['Ctrl + C / X / V', 'Copier, couper, coller une zone ou un calque'], ['Ctrl + D', 'Dupliquer la zone ou le calque choisi'], ['F2', 'Renommer la zone ou le calque'], ['Maj / Alt + glisser', 'Ajouter ou enlever un morceau à la sélection'], ['Ctrl + Maj + I', 'Inverser la sélection'], ['Ctrl + J', 'Copier en calque'], ['Suppr', 'Supprimer la zone ou le calque'], ['Entrée', 'Garder le cadrage']])),
    more('keysNav', 'Photos et réglages', rows([ui === 'lr' ? ['0 à 5', 'Noter la photo'] : [tr`1 à ${tabsNow().length}`, "Changer d'onglet"], ['← →', 'Photo précédente ou suivante'], ['Maj + glisser', 'Réglage dix fois plus précis']])),
    more('keysTools', 'Outils : voir et changer les touches', hint('Clique sur une case, puis appuie sur la touche que tu veux.'), el('dl', {}, ...acts.flatMap(([a, [t]]) => [el('dt', {}, btn(learning === a ? 'Appuie…' : now[a]?.toUpperCase() ?? '+', () => { learning = a; showKeys(); }, { type: 'button', title: 'Changer cette touche', attrs: { 'aria-label': tr`${I.t(t)} : ${now[a] ?? I.t('aucune touche')}. Changer`, 'aria-pressed': learning === a } })), el('dd', { textContent: t })]))));
  $('#keysReset').hidden = !mine; $('#prefsDlg').close(); if (!$('#keysDlg').open) $('#keysDlg').showModal(); if (learning) $('#keysDlg dt [aria-pressed=true]').focus();
}
$('#keys').onclick = () => { learning = null; showKeys(); }; $('#keysReset').onclick = () => { store.set('keys', { ...store.get('keys', {}), [ui]: {} }); showKeys(); };
$('#keysDlg').addEventListener('keydown', ev => {
  if (!learning || ev.key.length !== 1 || ev.ctrlKey && !ev.getModifierState('AltGraph') || /[\d ?]/.test(ev.key)) { if (ev.key === 'Escape' && learning) { ev.preventDefault(); learning = null; showKeys(); } return; }
  ev.preventDefault(); const k = ev.key.toLowerCase(), all = store.get('keys', {}), taken = keysNow()[k], mine = { ...all[ui], [learning]: k }; if (taken && taken !== learning) mine[taken] = ''; store.set('keys', { ...all, [ui]: mine }); learning = null; showKeys();
}); $('#close').onclick = () => cur && closePhoto(cur); $('#new').onclick = $('#new2').onclick = openNew;
wide.onchange = () => { buildTabs(); refresh(); };
$('#reset').onclick = () => resetKeys(EVERY(), 'Tout est remis à zéro. « Annuler » pour revenir.');
$('#clip').onclick = () => { clip = !clip; $('#clip').setAttribute('aria-pressed', clip); paint(); };
addEventListener('dragover', ev => { ev.preventDefault(); document.body.classList.add('over'); });
addEventListener('dragleave', ev => { if (!ev.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', ev => { ev.preventDefault(); document.body.classList.remove('over'); const p = photos.find(q => q.key === ev.dataTransfer.getData('text/virage')), files = [...ev.dataTransfer.files];
  const at = () => { const [fx, fy] = M.apply(toFrame(), ...local(ev)), [ow, oh] = frame(); return { x: fx / ow, y: fy / oh }; }, onPhoto = cur && $('#stage').contains(ev.target);
  if (p) { if (onPhoto && p !== cur) { goTab('layers'); photoLayer(p, at()); } return; }
  if (onPhoto && tab === 'layers' && files.length && files.every(f => /^image\//.test(f.type) && !isRaw(f))) return addImages(files, at()); // onglet Calques : l'image se pose là où on la lâche
  if (files.length) addFiles(files);
});
addEventListener('keydown', ev => {
  const twice = !document.querySelector('dialog[open]') && !busy && (ev.key === 'F2' || ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'd')) && ev.target.matches?.('textarea, select, input:not([type=range])'); if (twice) ev.target.blur(); // un texte ou un nombre qu'on vient de taper ne bloque ni Ctrl + D ni F2
  if (document.querySelector('dialog[open]') || busy || (!twice && ev.target.matches?.('textarea, select, input:not([type=range])'))) return;
  // AltGr (pour [ ] \\ sur un clavier français) se présente comme Ctrl + Alt. Les chiffres se lisent à leur place, Maj ou pas.
  const gr = ev.getModifierState('AltGraph'), k = ev.key.toLowerCase(), mod = (ev.ctrlKey || ev.metaKey) && !gr, digit = +ev.code.match(/^Digit([1-9])$/)?.[1], action = ACTIONS[keysNow()[k]];
  if (mod && k === 'o') pickFiles();
  else if (mod && k === 'k') openFind();
  else if (!cur) return;
  else if (mod && (k === 'y' || (k === 'z' && ev.shiftKey))) travel('redo', 'undo');
  else if (mod && k === 'z') travel('undo', 'redo');
  else if (mod && k === 'e') $('#export').click();
  else if (mod && k === 'a') { goTab('brush'); allSel(); }
  else if (mod && k === 'd') { if (thing() === 'layer') double(); else if (cur.e.sel) unselect(); else if (thing()) doubleZone(); else toast('Rien à dupliquer : choisis une zone peinte ou un calque.'); }
  else if (mod && k === 'i' && ev.shiftKey) { if (cur.e.sel) flipSel(); }
  else if (mod && k === 'j') { if (home) return; if (tab === 'brush' && cur.e.sel) subjectLayer(cur.e.sel); else if (tab === 'layers' && cur.e.layers[sel]) double(); else return; }
  else if (mod && k === 'c') { if (getSelection().toString()) return; if (thing() && !(tab === 'brush' && cur.e.sel)) return; copyOut(); }
  else if (tab === 'brush' && cur.e.sel && !home && /^(delete|backspace)$/.test(k)) wipeSel();
  else if (tab === 'crop' && k === 'enter' && !ev.target.matches('button, input, summary, a')) leaveCrop();
  else if (mod || (ev.altKey && !gr)) return;
  else if (/^[+-]$/.test(k) && !action && !digit && tab !== 'crop') zoomAt((Math.round(view.z * 100) + (k === '+' ? 1 : -1)) / 100, canvas.width / 2, canvas.height / 2);
  else if (tab === 'layers' && cur.e.layers[sel] && ev.target.type !== 'range' && /^(delete|backspace|arrow)/.test(k)) {
    if (k[0] !== 'a') dropLayer(); else { const [ow, oh] = frame(), d = (ev.shiftKey ? 10 : 1) / view.z * dpr(); for (const l of L.block(cur.e.layers, sel)) if (k === 'arrowleft' || k === 'arrowright') l.x += (k === 'arrowleft' ? -d : d) / ow; else l.y += (k === 'arrowup' ? -d : d) / oh; commit(); paint(); }
  }
  else if (k === 'f2' && tab === 'layers' && cur.e.layers[sel]) nameIt();
  else if (k === 'f2' && tab === 'brush' && brush.mode === 'adjust') renameZone(brush.zone);
  else if (/^(delete|backspace)$/.test(k) && ev.target.type !== 'range' && thing() === 'zone') dropZone();
  else if (tab === 'crop' && k.startsWith('arrow') && ev.target.type !== 'range') { const [ow, oh] = frame(), d = ev.shiftKey ? 10 : 1, c = cur.e.crop, dx = { arrowleft: -d, arrowright: d }[k] ?? 0, dy = { arrowup: -d, arrowdown: d }[k] ?? 0; cur.e.crop = { ...M.slide(c, { ...c, cx: c.cx + dx / ow, cy: c.cy + dy / oh }, ow, oh), auto: false }; commit(); paint(); }
  else if (tab === 'brush' && ['move', 'slide'].includes(brush.shape) && cur.e.sel && k.startsWith('arrow') && ev.target.type !== 'range') { const d = ev.shiftKey ? 10 : 1; (brush.shape === 'move' ? takeSel : slideSel)({ arrowleft: -d, arrowright: d }[k] ?? 0, { arrowup: -d, arrowdown: d }[k] ?? 0); }
  else if (k === 'escape' && tab === 'brush' && cur.e.sel) unselect();
  else if (k === 'escape' && tab === 'layers' && cur.e.layers[sel]) { sel = -1; refresh(); }
  else if (action) { if (!ev.repeat || /er$/.test(keysNow()[k])) action[1](); }
  else if (k === '?') { learning = null; showKeys(); }
  else if (ui === 'lr' && !gr && /^Digit[0-5]$/.test(ev.code)) rate(+ev.code[5]);
  else if (digit && !gr) $('#tabs').querySelectorAll('button')[digit - 1]?.click();
  else if ((k === 'arrowleft' || k === 'arrowright') && ev.target.type !== 'range') { const d = k === 'arrowleft' ? -1 : 1; let i = photos.indexOf(cur) + d; while (photos[i] && starsOf(photos[i]) < least) i += d; if (photos[i]) show(photos[i]); }
  else return;
  ev.preventDefault();
});
// Espace tenu : la main, pour se promener dans la photo avec n'importe quel outil.
let spaced = false; const hand = on => { spaced = on; canvas.classList.toggle('hand', on); };
addEventListener('keydown', ev => { if (ev.key !== ' ' || !cur || document.querySelector('dialog[open]') || !canvas.matches(':hover') || ev.target.matches('textarea, input:not([type=range]), select') || ev.target.matches('button:focus-visible')) return; ev.preventDefault(); if (!spaced) hand(true); });
addEventListener('keyup', ev => { if (ev.key === ' ' && spaced) { ev.preventDefault(); hand(false); } }); addEventListener('blur', () => hand(false));
async function copyOut() { // l'image finie, ou seulement la sélection, dans le presse-papiers
  const part = tab === 'brush' && cur.e.sel, blob = part ? cutout(part).then(q => { if (!q) throw new Error('vide'); return q.file; }) : new Promise(ok => composed(cur.e, 4096).toBlob(ok, 'image/png'));
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast(part ? 'Sélection copiée. Ctrl + V la colle, ici ou ailleurs.' : 'Image copiée. Ctrl + V la colle, ici ou ailleurs.'); } catch (err) { console.warn(err); toast("Ce navigateur n'a pas voulu copier l'image."); }
}
addEventListener('keyup', ev => { if (keysNow()[ev.key.toLowerCase()] === 'before') setBefore(false); });

// Sur mobile le système peut reprendre le GPU à tout moment : on repart de la photo d'origine.
canvas.addEventListener('webglcontextlost', ev => ev.preventDefault());
canvas.addEventListener('webglcontextrestored', async () => { engine = createEngine(canvas); if (cur && !busy) { try { await loadInEngine(cur); paint(); } catch (err) { toast(err.message); } } });

// ---------- Accueil : une bande d'essai vivante. Chaque tranche est la même photo, passée dans le vrai moteur avec un style ----------
function dunes(w, h) {
  const c = el('canvas', { width: w, height: h }), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, h * .75);
  g.addColorStop(0, '#6d86a8'); g.addColorStop(.55, '#d9c3ae'); g.addColorStop(1, '#f6e3c4'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  const sun = x.createRadialGradient(w * .68, h * .4, 0, w * .68, h * .4, h * .5); sun.addColorStop(0, '#fffdf4'); sun.addColorStop(.09, '#fff6dc'); sun.addColorStop(.12, '#ffe9b855'); sun.addColorStop(1, '#ffe9b800'); x.fillStyle = sun; x.fillRect(0, 0, w, h);
  const wave = (t, s) => Math.sin(t * 2.1 + s) * .5 + Math.sin(t * 4.7 + s * 2.3) * .22 + Math.sin(t * 11 + s * 5) * .07;
  for (let i = 0; i < 7; i++) {
    const k = i / 6, ridge = u => h * (.46 + k * .43) - wave(u * (2.6 - k), i * 9.1 + 2) * h * (.13 - k * .035), mix = (a, b) => Math.round(a + (b - a) * k ** .8);
    const f = x.createLinearGradient(0, h * (.36 + k * .4), 0, h * (.75 + k * .4)); f.addColorStop(0, `rgb(${mix(196, 78)},${mix(168, 44)},${mix(158, 34)})`); f.addColorStop(1, `rgb(${mix(232, 24)},${mix(204, 15)},${mix(182, 15)})`);
    x.beginPath(); x.moveTo(0, h); for (let u = 0; u <= w; u += 2) x.lineTo(u, ridge(u / w)); x.lineTo(w, h); x.fillStyle = f; x.fill();
  }
  return c;
}
const SHOW = ['Naturel', 'Or du soir', 'Cinéma', 'Sépia', 'Néon', 'Noir profond', 'Barbe à papa', 'Cyanotype'], proof = $('#proof');
async function strips() { // la photo d'abord, les styles dès qu'ils sont prêts : jamais d'accueil noir
  const scene = dunes(1600, 1000), pics = SHOW.map(() => scene); if (!proof.childElementCount) hang(pics); if (!engine || proof.styled) return;
  try { const b = await createImageBitmap(scene); if (cur || busy) return; engine.load({ bitmap: b }); SHOW.forEach((n, i) => { pics[i] = pic(engine.region(complete({ ...PRESETS[n], gra: 0 }), 1600, 1000)); }); proof.querySelectorAll('canvas').forEach((c, i) => c.getContext('2d').drawImage(pics[i], 0, 0)); proof.styled = true; } catch (err) { console.warn(err); }
}
function hang(pics) {
  const n = SHOW.length, set = on => { const big = matchMedia('(max-width: 700px)').matches ? 3.4 : 3; let x = 0; const total = n + (on < 0 ? 0 : big - 1); proof.querySelectorAll('canvas').forEach((c, i) => { const w = (i === on ? big : 1) / total * 100; c.style.clipPath = `inset(0 ${100 - x - w - .03}% 0 ${x}%)`; buttons_[i].style.flexGrow = i === on ? big : 1; buttons_[i].classList.toggle('on', i === on); x += w; }); };
  const buttons_ = SHOW.map((name, i) => el('button', { onclick: () => demo(name), onpointerenter: ev => { if (ev.pointerType === 'mouse') set(i); }, onfocus: () => set(i), title: tr`Ouvrir cette photo en « ${I.t(name)} »` }, el('span', { textContent: name })));
  proof.replaceChildren(...pics.map((p, i) => { const c = el('canvas', { width: 1600, height: 1000, attrs: { 'aria-hidden': 'true', style: `animation-delay:${i * 90}ms` } }); c.getContext('2d').drawImage(p, 0, 0); return c; }), el('div', {}, ...buttons_)); proof.onpointerleave = () => set(1); set(1);
}
const demo = name => dunes(2400, 1600).toBlob(async b => { await addFiles([new File([b], 'dunes.png', { type: 'image/png' })]); if (typeof name === 'string' && cur) { goTab('styles'); mood = Object.keys(MOODS).find(k => MOODS[k][name]) ?? mood; wear(name, PRESETS[name]); } }, 'image/png');
$('#demo').onclick = () => demo(); for (const b of document.querySelectorAll('[data-report]')) b.onclick = () => report(b.dataset.report);

shapeUp(); addEventListener('pagehide', () => { store.set('opening', null); try { localStorage.removeItem('iaBusy'); } catch { /* bloqué */ } }); // fermeture normale : ce n'est pas un plantage
$('#subOk').onclick = () => closeLayer(true); $('#subNo').onclick = async () => { if (!cur?.undo.length || await ask('Abandonner ces retouches ?', 'Le calque redevient comme avant de l\'ouvrir.', 'Abandonner', true)) closeLayer(false); };
const left = store.get('open', []).length ? store.get('last', {}) : null; if (left && tabsNow().includes(left.tab)) tab = left.tab;
quickBar(); buildTabs(); refresh(); if (left) { $('#stage').style.setProperty('--ar', +left.ar || 1.5); opening(true); }
receiveLook(); addEventListener('hashchange', receiveLook);
try { engine = createEngine(canvas); } catch (err) { opening(false); $('#drop').replaceChildren(el('p', { textContent: err.message })); }
const resumed = engine ? loadFonts().then(resume).catch(err => { console.warn(err); opening(false); }) : Promise.resolve();
if (!store.get('open', []).length) strips(); resumed.then(() => { if (!cur) strips(); });
async function shared() { // photos reçues par « Partager », gardées par sw.js
  const c = await caches.open('virage-partage'), files = await Promise.all((await c.keys()).map(async k => { const r = await c.match(k); return new File([await r.blob()], decodeURIComponent(r.headers.get('x-nom') || 'photo.jpg'), { type: r.headers.get('content-type') ?? '' }); })); await caches.delete('virage-partage'); if (files.length) await addFiles(files);
}
// ---------- Statistiques : une fois par jour au plus, « un appareil a ouvert Virage », pour compter sans suivre personne ----------
const counting = () => store.get('count', !navigator.globalPrivacyControl);
async function ping() {
  const day = new Date().toISOString().slice(0, 10), last = store.get('ping', ''), ua = navigator.userAgent; if (!counting() || last === day || !navigator.onLine || navigator.webdriver || /^(localhost|127\.|\[)/.test(location.hostname)) return;
  const os = android ? 'android' : onApple ? 'ios' : /Windows/.test(ua) ? 'windows' : /Mac/.test(ua) ? 'mac' : /Linux|CrOS/.test(ua) ? 'linux' : 'autre';
  const r = await fetch('api/ping', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ os, mode: inApp ? 'appli' : 'site', first: !last, month: last.slice(0, 7) !== day.slice(0, 7) }) }).catch(() => null); if (r?.ok) store.set('ping', day);
}
const APK = '1.0.3'; // le même numéro que dans apps/android/app/build.gradle : test.mjs le vérifie
async function newApk() { // l'appli Android installée depuis le site ne se met pas à jour seule : on prévient, une fois par jour au plus
  const day = new Date().toISOString().slice(0, 10); if (!android || !navigator.getInstalledRelatedApps || store.get('apk', '') === day) return;
  const had = (await navigator.getInstalledRelatedApps().catch(() => [])).find(q => q.id === 'com.stazixls.virage')?.version; if (!had || had.localeCompare(APK, 'en', { numeric: true }) >= 0) return;
  store.set('apk', day); toast("Une nouvelle version de l'appli Android est prête.", ['Mettre à jour', install]);
}
setTimeout(newApk, 6000); setTimeout(ping, 5000); addEventListener('online', () => setTimeout(ping, 2000));
// ---------- Installer l'app ----------
const shell = window.chrome?.webview, inApp = matchMedia('(display-mode: standalone)').matches || navigator.standalone || !!shell; let installer = null; // installer : la fenêtre du navigateur, quand il en propose une
addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); installer = ev; });
async function chromeInstall() { const q = installer; installer = null; q.prompt(); if ((await q.userChoice).outcome === 'accepted') toast("Virage s'installe. Tu le retrouveras avec tes autres applis."); }
async function install() {
  if (android) {
    const how = await ask("Installer Virage", "L'appli complète ouvre tes projets .virage, apparaît dans « Ouvrir avec » et ajoute un widget à ton écran d'accueil. Android te demandera d'autoriser l'installation depuis ton navigateur : c'est normal pour une appli hors du Play Store.", "Télécharger l'appli", false, installer ? el('button', { type: 'button', textContent: 'Plutôt la version Chrome, sans fichier', onclick: ev => { ev.target.closest('dialog').close(); chromeInstall(); } }) : undefined);
    if (how) { el('a', { href: 'telecharger/Virage-Android.apk', download: '' }).click(); toast("Ouvre le fichier téléchargé pour l'installer."); } return;
  }
  if (/Windows/.test(navigator.userAgent)) { if (await ask("Installer Virage", "Un petit installateur pour Windows 10 et 11 (1 Mo). Un double-clic sur tes projets .virage les ouvrira ici. Si Windows affiche « Windows a protégé votre ordinateur », clique sur « Informations complémentaires », puis « Exécuter quand même ».", 'Télécharger')) el('a', { href: 'telecharger/Virage-Windows.exe', download: '' }).click(); return; }
  if (installer) return chromeInstall();
  const ua = navigator.userAgent, apple = onApple;
  await ask("Installer l'app", apple ? "Dans Safari, touche le bouton Partager (le carré avec une flèche), puis « Sur l'écran d'accueil »." : /Firefox/.test(ua) ? "Firefox ne sait pas l'installer sur cet appareil. Ouvre cette page dans Chrome ou Edge, puis recommence." : /Android/.test(ua) ? "Dans le menu ⋮ de Chrome, touche « Installer l'application » ou « Ajouter à l'écran d'accueil »." : /Mac/.test(ua) && !/Chrome/.test(ua) ? 'Dans Safari, menu Fichier, choisis « Ajouter au Dock ».' : "Dans Chrome ou Edge, clique sur l'icône d'installation à droite de la barre d'adresse, ou ouvre le menu et choisis « Installer ». Si tu ne la vois pas, l'app est peut-être déjà installée.", 'Compris');
}
for (const b of document.querySelectorAll('[data-install]')) { b.hidden = inApp; b.onclick = install; }
const TOOLS = { detourer: 'subject', effacer: 'heal', auto: 'auto', flou: 'blurBack', coloriser: 'colorize', recadrer: 'crop', texte: 'text' };
function jump() { // raccourcis de l'appli et boutons du widget Android : #outil, ou #partage-outil quand une photo arrive avec
  const [, got, name = ''] = location.hash.match(/^#(partage(?:-|$))?([a-z]*)$/) ?? [], made = { creer: () => openNew(), montage: () => openNew('mont'), qr: openQr }[name], tool = ACTIONS[TOOLS[name]]; if (!got && !made && !tool) return;
  history.replaceState(null, '', location.pathname); const run = () => (tool ? cur ? tool[1]() : toast("Choisis d'abord une photo.", ['Choisir', pickFiles]) : made?.()); if (got) shared().then(run).catch(err => console.warn(err)); else run();
}
resumed.then(() => { jump(); addEventListener('hashchange', jump); }); // appli déjà ouverte : seule la fin de l'adresse change
if (engine) window.launchQueue?.setConsumer(async q => { await resumed; if (q.files?.length) addFiles(await Promise.all(q.files.map(h => h.getFile()))); }); // double-clic sur un fichier, app installée
if (engine && shell) { // appli Windows (apps/windows) : elle passe les fichiers double-cliqués une fois qu'on lui a dit « prêt »
  shell.addEventListener('message', async ev => { const l = await Promise.all([...ev.additionalObjects ?? []].filter(h => h?.getFile).map(h => h.getFile())); await resumed; if (l.length) addFiles(l); });
  shell.postMessage('pret');
}
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js');
// Une appli laissée ouverte garde son ancienne version : au retour dessus, on regarde s'il y en a une nouvelle (version.txt, écrit par publier.sh).
{ const now = () => fetch('version.txt', { cache: 'no-store' }).then(r => (r.ok ? r.text() : '')).then(t => (/^[0-9a-f]{7,40}\s*$/.test(t) ? t.trim() : '')).catch(() => ''); let mine = now(), seen = Date.now(), told = '';
  document.addEventListener('visibilitychange', async () => { if (document.hidden || Date.now() - seen < 60000) return; seen = Date.now(); const [a, b] = [await mine, await now()]; if (!a) { mine = Promise.resolve(b); return; } if (!b || a === b || b === told) return; told = b; if (!photos.length && !document.querySelector('dialog[open]')) return location.reload(); toast('Une nouvelle version de Virage est prête.', [I.t('Recharger'), () => location.reload()]); }); }
