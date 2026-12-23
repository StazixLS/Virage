// Vidéos courtes faites d'une seule photo. Tout est dessiné sur un canvas, puis filmé par le navigateur : rien n'est envoyé.
import { air, LIGHT } from './arts.js';
export const FILMS = { depth: ['layers', 'Photo 3D'], compare: ['split', 'Avant / après'], zoom: ['big', 'Zoom lent'], steps: ['reset', 'Ma retouche en accéléré'], still: ['image', 'Photo fixe'] };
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

// Dessine l'instant t (0 à 1). q : { kind, photo, before, subject, back, focus, steps, air, sec, words }.
export function draw(x, q, t) {
  const { width: W, height: H } = x.canvas, { photo } = q, base = Math.max(W / photo.width, H / photo.height), [fx, fy] = q.focus ?? [.5, .5];
  // Remplit le cadre. z : zoom autour du point (px, py) de la photo ; dx, dy : décalage en part du cadre.
  const put = (im, z = 1, dx = 0, dy = 0, px = .5, py = .5) => { const s = Math.max(W / im.width, H / im.height) * z, w = im.width * s, h = im.height * s, b = s / z, x0 = (W - im.width * b) / 2, y0 = (H - im.height * b) / 2; x.drawImage(im, x0 + im.width * b * px - w * px + dx * W, y0 + im.height * b * py - h * py + dy * H, w, h); };
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.imageSmoothingQuality = 'high'; x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  if (q.kind === 'depth' && q.subject) { const a = Math.sin(t * TAU), b = Math.sin(t * TAU * 2) * .5, z = .5 - .5 * Math.cos(t * TAU); put(q.back, 1.1 + z * .02, -a * .022, b * .006, fx, fy); put(q.subject, 1.05 + z * .05, a * .016, -b * .004, fx, 1); }
  else if (q.kind === 'zoom') put(photo, 1 + .22 * ease(t), 0, 0, fx, fy);
  else if (q.kind === 'compare') {
    const k = t < .12 ? 0 : t < .5 ? ease((t - .12) / .38) : t < .8 ? 1 : 1 - ease((t - .8) / .2), at = k * W; put(q.before); x.save(); x.beginPath(); x.rect(0, 0, at, H); x.clip(); put(photo); x.restore();
    if (k > 0 && k < 1) { x.fillStyle = '#fff'; x.fillRect(at - W * .002, 0, W * .004, H); }
    x.font = `700 ${Math.round(Math.min(W, H) * .034)}px Archivo, sans-serif`; x.textBaseline = 'bottom'; x.shadowColor = '#000a'; x.shadowBlur = W * .01; x.fillStyle = '#fff'; const m = Math.min(W, H) * .045; x.globalAlpha = Math.min(1, k * 4); x.textAlign = 'left'; x.fillText(q.words[1], m, H - m); x.globalAlpha = Math.min(1, (1 - k) * 4); x.textAlign = 'right'; x.fillText(q.words[0], W - m, H - m); x.globalAlpha = 1; x.shadowColor = 'transparent';
  } else if (q.kind === 'steps' && q.steps?.length > 1) { const n = q.steps.length - 1, f = Math.min(1, t / .82) * n, i = Math.min(n - 1, Math.floor(f)); put(q.steps[i]); x.globalAlpha = ease((f - i - .45) / .5); put(q.steps[i + 1]); x.globalAlpha = 1; }
  else put(photo);
  if (q.air) { x.globalCompositeOperation = LIGHT.includes(q.air) ? 'screen' : 'source-over'; air(x, q.air, W, H, t * q.sec); x.globalCompositeOperation = 'source-over'; }
}

export const canFilm = () => !!(self.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
// Filme le canvas en temps réel. tick(0 à 1) renvoie faux pour arrêter. Rend un Blob, ou null si on arrête.
export function record(canvas, q, tick) {
  const type = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)), stream = canvas.captureStream(30), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 14e6 }), parts = [], x = canvas.getContext('2d');
  return new Promise((ok, fail) => {
    let stopped = false; const end = why => { document.removeEventListener('visibilitychange', away); if (rec.state !== 'inactive') rec.stop(); stream.getTracks().forEach(k => k.stop()); if (why) fail(why); }, away = () => { if (document.hidden) end(new Error("L'enregistrement s'est arrêté : garde cette page affichée jusqu'au bout.")); };
    rec.ondataavailable = ev => ev.data.size && parts.push(ev.data); rec.onerror = () => end(new Error("Ce navigateur n'arrive pas à enregistrer la vidéo.")); rec.onstop = () => ok(stopped || !parts.length ? null : new Blob(parts, { type: type.split(';')[0] }));
    document.addEventListener('visibilitychange', away); draw(x, q, 0); rec.start(500); const t0 = performance.now();
    const step = () => { if (rec.state === 'inactive') return; const t = (performance.now() - t0) / 1000 / q.sec; draw(x, q, Math.min(1, t)); if (!tick(Math.min(1, t))) { stopped = true; return end(); } if (t < 1) requestAnimationFrame(step); else setTimeout(end, 120); }; requestAnimationFrame(step);
  });
}
