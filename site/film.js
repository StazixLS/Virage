// Vidéos courtes faites d'une seule photo. Tout est dessiné sur un canvas, puis filmé par le navigateur : rien n'est envoyé.
import { air, LIGHT } from './arts.js';
export const FILMS = { slides: ['montage', 'Diaporama'], depth: ['layers', 'Photo 3D'], compare: ['split', 'Avant / après'], zoom: ['big', 'Zoom avant'], out: ['whole', 'Zoom arrière'], pan: ['slide', 'Balayage'], spin: ['turn', 'Rotation'], vertigo: ['person', 'Vertige'], tint: ['color', 'La couleur arrive'], focus: ['blur', 'Mise au point'], beat: ['music', 'En rythme'], steps: ['reset', 'Ma retouche en accéléré'], still: ['image', 'Photo fixe'] };
export const WIPES = { side: 'De côté', down: 'De haut en bas', iris: 'En cercle', fade: 'En fondu', blink: 'Clignotant' };
export const TRANS = { fade: 'Fondu', slide: 'Glissé', zoom: 'Zoom', side: 'Volet', iris: 'Cercle', black: 'Par le noir', cut: 'Direct' };
export const ENTERS = { fade: 'Fondu', rise: 'Monte', type: 'Machine à écrire', words: 'Mot à mot', none: 'Toujours là' };
export const CUTOUT = ['depth', 'vertigo'], SWAY = ['zoom', 'out', 'pan', 'spin', 'vertigo', 'tint', 'focus'], FORCE = ['slides', 'depth', 'zoom', 'out', 'pan', 'spin', 'vertigo', 'beat']; // besoin du sujet ; peuvent revenir en arrière ; ont une force
const TAU = Math.PI * 2, sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
export const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
// Taille de la vidéo : des nombres pairs, exigés par les encodeurs. ratio 0 : celui de la photo.
export function shape(w, h, ratio, short = 1080) { const r = ratio || w / h, k = r > 1 ? [short * r, short] : [short, short / r], s = Math.min(1, short * 16 / 9 / Math.max(...k)); return k.map(v => Math.max(2, Math.round(v * s / 2) * 2)); }

// Fond sans le sujet : le trou se remplit avec les couleurs du bord, de plus en plus larges. Suffit derrière un sujet qui bouge peu.
export function behind(photo, matte) {
  const { width: W, height: H } = photo, c = sheet(W, H), x = c.getContext('2d'), r = Math.max(W, H) * .012; x.drawImage(photo, 0, 0); x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 16; i++) x.drawImage(matte, Math.cos(i / 16 * TAU) * r, Math.sin(i / 16 * TAU) * r, W, H);
  const levels = [c]; for (let k = c; Math.max(k.width, k.height) > 4;) { const n = sheet(k.width / 2, k.height / 2), y = n.getContext('2d'); y.drawImage(k, 0, 0, n.width, n.height); levels.push(n); k = n; }
  const out = sheet(W, H), o = out.getContext('2d'); o.imageSmoothingQuality = 'high'; for (const k of levels.reverse()) for (let i = 0; i < (k === c ? 1 : 6); i++) o.drawImage(k, 0, 0, W, H); return out;
}
export function cut(photo, matte) { const c = sheet(photo.width, photo.height), x = c.getContext('2d'); x.drawImage(photo, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(matte, 0, 0, c.width, c.height); return c; }

// Version floue ou grise d'une image, calculée une fois. Le flou passe par de très petites tailles : ctx.filter manque sur iPhone.
const kept = { soft: new WeakMap(), gray: new WeakMap() }, once = (k, im, make) => { if (!kept[k].has(im)) kept[k].set(im, make()); return kept[k].get(im); };
const soft = im => once('soft', im, () => { let c = im; const to = k => { const n = sheet(c.width * k, c.height * k), y = n.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(c, 0, 0, n.width, n.height); c = n; }; while (Math.max(c.width, c.height) > 40) to(.5); while (Math.max(c.width, c.height) < 400) to(2); return c; });
const gray = im => once('gray', im, () => { const c = sheet(im.width, im.height), y = c.getContext('2d'); y.drawImage(im, 0, 0); y.globalCompositeOperation = 'saturation'; y.fillStyle = '#808080'; y.fillRect(0, 0, c.width, c.height); return c; });
// Diaporama à l'instant t : photo en cours, passage vers la suivante (0 à 1), et avancée de chaque photo dans son propre mouvement.
export function turn(n, t, sec, kind = 'fade') { const at = Math.min(n - 1e-6, Math.max(0, t) * n), i = Math.floor(at), f = at - i, d = kind === 'cut' ? 0 : Math.min(.5, .8 * n / sec), k = i < n - 1 && d && f > 1 - d ? (f - 1 + d) / d : 0; return { i, k, now: (f + (i ? d : 0)) / (1 + (i ? d : 0)), next: (f - 1 + d) / (1 + d) }; }
// Coupe un texte en lignes qui tiennent dans la largeur w.
export function wrap(x, text, w) { const out = []; for (const line of text.split('\n')) { let l = ''; for (const m of line.split(' ')) { if (l && x.measureText(l + ' ' + m).width > w) { out.push(l); l = m; } else l = l ? l + ' ' + m : m; } out.push(l); } return out; }

// Dessine l'instant t (0 à 1). q : les images { photo, before, subject, back, focus, steps, photos } et les choix { kind, fit, wipe, trans, loop, power, fade, air, sec, title… }.
export function draw(x, q, t) {
  const { width: FW, height: FH } = x.canvas, { photo } = q, [fx, fy] = q.focus ?? [.5, .5], p = (q.power ?? 100) / 100, u = q.loop && SWAY.includes(q.kind) ? 1 - Math.abs(2 * t - 1) : t; let W = FW, H = FH;
  // Remplit le cadre. z : zoom autour du point (px, py) de la photo ; dx, dy : décalage en part du cadre.
  const put = (im, z = 1, dx = 0, dy = 0, px = .5, py = .5) => { const s = Math.max(W / im.width, H / im.height) * z, w = im.width * s, h = im.height * s, b = s / z, x0 = (W - im.width * b) / 2, y0 = (H - im.height * b) / 2; x.drawImage(im, x0 + im.width * b * px - w * px + dx * W, y0 + im.height * b * py - h * py + dy * H, w, h); };
  // « Photo entière » : la photo tient dans le cadre, sur un fond flou fait avec elle-même.
  const inside = (im, paint) => { W = FW; H = FH; const w = Math.min(FW, FH * im.width / im.height), h = w * im.height / im.width; if (q.fit !== 'whole' || (w > FW - 3 && h > FH - 3)) return paint(); put(soft(im), 1.1); x.fillStyle = '#0005'; x.fillRect(0, 0, W, H); x.save(); x.translate((FW - w) / 2, (FH - h) / 2); x.beginPath(); x.rect(0, 0, w, h); x.clip(); W = w; H = h; paint(); x.restore(); W = FW; H = FH; };
  const clip = (kind, k, paint, cx = .5, cy = .5) => { x.save(); x.beginPath(); if (kind === 'iris') x.arc(cx * W, cy * H, Math.hypot(W, H) * k, 0, TAU); else if (kind === 'down') x.rect(0, 0, W, H * k); else x.rect(0, 0, W * k, H); x.clip(); paint(); x.restore(); }, alpha = (a, paint) => { x.save(); x.globalAlpha *= Math.max(0, Math.min(1, a)); paint(); x.restore(); };
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.imageSmoothingQuality = 'high'; x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  if (q.kind === 'slides' && q.photos?.length) {
    const n = q.photos.length, s = turn(n, t, q.sec, q.trans), one = (i, v) => inside(q.photos[i], () => put(q.photos[i], 1 + .12 * p * (i % 2 ? 1 - v : v))), a = () => one(s.i, s.now), b = () => one(s.i + 1, s.next), k = ease(s.k), scale = (z, paint) => { x.save(); x.translate(FW / 2, FH / 2); x.scale(z, z); x.translate(-FW / 2, -FH / 2); paint(); x.restore(); };
    if (!s.k) a(); else if (q.trans === 'slide') { x.save(); x.translate(-k * FW, 0); a(); x.translate(FW, 0); b(); x.restore(); } else if (q.trans === 'zoom') { scale(1 + k * .7, a); alpha(k, () => scale(1.35 - .35 * k, b)); } else if (q.trans === 'black') k < .5 ? alpha(1 - 2 * k, a) : alpha(2 * k - 1, b); else { a(); q.trans === 'fade' ? alpha(k, b) : clip(q.trans, k, b); }
  } else if (q.kind === 'compare') {
    const k = q.wipe === 'blink' ? Math.floor(t * q.sec / .8) % 2 : t < .12 ? 0 : t < .5 ? ease((t - .12) / .38) : t < .8 ? 1 : 1 - ease((t - .8) / .2), way = q.wipe ?? 'side';
    inside(photo, () => { put(q.before); way === 'fade' || way === 'blink' ? alpha(k, () => put(photo)) : clip(way, k, () => put(photo), fx, fy); if (k > 0 && k < 1) { x.fillStyle = '#fff'; if (way === 'side') x.fillRect(k * W - W * .002, 0, W * .004, H); if (way === 'down') x.fillRect(0, k * H - H * .002, W, H * .004); } });
    x.font = `700 ${Math.round(Math.min(W, H) * .034)}px Archivo, sans-serif`; x.textBaseline = 'bottom'; x.shadowColor = '#000a'; x.shadowBlur = W * .01; x.fillStyle = '#fff'; const m = Math.min(W, H) * .045; x.globalAlpha = Math.min(1, k * 4); x.textAlign = 'left'; x.fillText(q.words[1], m, H - m); x.globalAlpha = Math.min(1, (1 - k) * 4); x.textAlign = 'right'; x.fillText(q.words[0], W - m, H - m); x.globalAlpha = 1; x.shadowColor = 'transparent';
  } else inside(photo, () => {
    if (q.kind === 'depth' && q.subject) { const a = Math.sin(t * TAU) * p, b = Math.sin(t * TAU * 2) * .5 * p, z = .5 - .5 * Math.cos(t * TAU); put(q.back, 1.1 + z * .02, -a * .022, b * .006, fx, fy); put(q.subject, 1.05 + z * .05 * p, a * .016, -b * .004, fx, 1); }
    else if (q.kind === 'vertigo' && q.subject) { put(q.back, 1.04 + .36 * p * (1 - ease(u)), 0, 0, fx, fy); put(q.subject, 1 + .1 * p * ease(u), 0, 0, fx, 1); }
    else if (q.kind === 'zoom' || q.kind === 'out') put(photo, 1 + .22 * p * ease(q.kind === 'out' ? 1 - u : u), 0, 0, fx, fy);
    else if (q.kind === 'pan') { const z = 1 + .16 * p, s = Math.max(W / photo.width, H / photo.height) * z, w = photo.width * s, h = photo.height * s, e = ease(u), wide = w - W >= h - H - 1; x.drawImage(photo, (W - w) * (wide ? e : .5), (H - h) * (wide ? .5 : e), w, h); }
    else if (q.kind === 'spin') { const a = .08 * p; x.save(); x.translate(W / 2, H / 2); x.rotate((ease(u) * 2 - 1) * a); x.translate(-W / 2, -H / 2); put(photo, Math.cos(a) + Math.max(W / H, H / W) * Math.sin(a) + .01); x.restore(); }
    else if (q.kind === 'tint') { put(photo); alpha(1 - ease((u - .1) / .7), () => put(gray(photo))); }
    else if (q.kind === 'focus') { const k = ease((u - .08) / .6); put(photo, 1.08 - .08 * k, 0, 0, fx, fy); alpha(1 - k, () => put(soft(photo), 1.08 - .08 * k, 0, 0, fx, fy)); }
    else if (q.kind === 'beat') { const b = t * q.sec * 2, f = b % 1; put(photo, 1.02 + .08 * p * Math.exp(-6 * f), 0, 0, fx, fy); if (Math.floor(b) % 4 === 0) { x.globalAlpha = .16 * Math.exp(-7 * f); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.globalAlpha = 1; } }
    else if (q.kind === 'steps' && q.steps?.length > 1) { const n = q.steps.length - 1, f = Math.min(1, t / .82) * n, i = Math.min(n - 1, Math.floor(f)); put(q.steps[i]); alpha(ease((f - i - .45) / .5), () => put(q.steps[i + 1])); }
    else put(photo);
  });
  if (q.air) { x.globalCompositeOperation = LIGHT.includes(q.air) ? 'screen' : 'source-over'; air(x, q.air, W, H, t * q.sec); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; }
  if (q.title?.trim()) title(x, q, t * q.sec);
  if (q.fade) { const a = 1 - Math.min(t, 1 - t) * q.sec / .6; if (a > 0) { x.globalAlpha = Math.min(1, a); x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.globalAlpha = 1; } }
}
// Texte animé, s : secondes écoulées. Chaque ligne garde sa place pendant que ses lettres arrivent.
function title(x, q, s) {
  const { width: W, height: H } = x.canvas, m = Math.min(W, H); let z = m * .085; const font = () => { x.font = `700 ${Math.round(z)}px ${q.family ?? 'Archivo, sans-serif'}`; }; font(); let lines = wrap(x, q.title.trim(), W * .86);
  for (let i = 0; i < 12 && (lines.length * z * 1.25 > H * .5 || lines.some(l => x.measureText(l).width > W * .9)); i++) { z *= .85; font(); lines = wrap(x, q.title.trim(), W * .86); }
  const k = ease(s / .8), how = q.enter ?? 'fade'; let left = how === 'type' ? Math.floor(s / .06) : how === 'words' ? lines.join(' ').split(' ').slice(0, Math.floor(s / .3) + 1).join(' ').length : Infinity;
  const lh = z * 1.25, y0 = (q.place === 'top' ? H * .1 : q.place === 'middle' ? (H - lines.length * lh) / 2 : H * .9 - lines.length * lh) + (how === 'rise' ? (1 - k) * z : 0), hex = q.ink ?? '#ffffff', lum = [1, 3, 5].reduce((a, i, j) => a + parseInt(hex.slice(i, i + 2), 16) * [.3, .59, .11][j], 0);
  x.save(); x.textAlign = 'left'; x.textBaseline = 'middle'; x.globalAlpha = how === 'fade' || how === 'rise' ? k : 1;
  lines.forEach((l, i) => { const part = l.slice(0, Math.max(0, left)), w = x.measureText(l).width, y = y0 + (i + .5) * lh; left -= l.length + 1; if (!part) return; if (q.band) { x.fillStyle = lum > 140 ? '#111111' : '#ffffff'; x.fillRect((W - w) / 2 - z * .3, y - lh / 2, x.measureText(part).width + z * .6, lh); } else { x.shadowColor = lum > 140 ? '#000b' : '#fffb'; x.shadowBlur = z * .25; } x.fillStyle = hex; x.fillText(part, (W - w) / 2, y + z * .04); x.shadowColor = 'transparent'; });
  x.restore();
}

export const canFilm = () => !!(self.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
// Filme le canvas en temps réel. tick(0 à 1) renvoie faux pour arrêter. Rend un Blob, ou null si on arrête.
// sound : { track, start } si une musique accompagne la vidéo.
export function record(canvas, q, tick, sound) {
  const type = [...(sound ? ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.640028,opus'] : ['video/mp4;codecs=avc1.640028']), 'video/mp4', `video/webm;codecs=vp9${sound ? ',opus' : ''}`, 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)), stream = canvas.captureStream(30); if (sound) stream.addTrack(sound.track);
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.min(canvas.width, canvas.height) > 800 ? 14e6 : 7e6 }), parts = [], x = canvas.getContext('2d');
  return new Promise((ok, fail) => {
    let stopped = false; const end = why => { document.removeEventListener('visibilitychange', away); if (rec.state !== 'inactive') rec.stop(); stream.getTracks().forEach(k => k.stop()); if (why) fail(why); }, away = () => { if (document.hidden) end(new Error("L'enregistrement s'est arrêté : garde cette page affichée jusqu'au bout.")); };
    rec.ondataavailable = ev => ev.data.size && parts.push(ev.data); rec.onerror = () => end(new Error("Ce navigateur n'arrive pas à enregistrer la vidéo.")); rec.onstop = () => ok(stopped || !parts.length ? null : new Blob(parts, { type: type.split(';')[0] }));
    document.addEventListener('visibilitychange', away); draw(x, q, 0); rec.start(500); sound?.start(); const t0 = performance.now();
    const step = () => { if (rec.state === 'inactive') return; const t = (performance.now() - t0) / 1000 / q.sec; draw(x, q, Math.min(1, t)); if (!tick(Math.min(1, t))) { stopped = true; return end(); } if (t < 1) requestAnimationFrame(step); else setTimeout(end, 120); }; requestAnimationFrame(step);
  });
}
