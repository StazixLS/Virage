// Cercle des couleurs : l'angle donne la teinte, l'éloignement du centre la vivacité.
import { clamp } from './math.js';
import { t as say, tr } from './i18n.js';
export function toHsv(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), v = Math.max(r, g, b), c = v - Math.min(r, g, b);
  const h = !c ? 0 : v === r ? ((g - b) / c + 6) % 6 : v === g ? (b - r) / c + 2 : (r - g) / c + 4; return [h * 60, v ? c / v : 0, v];
}
export const fromHsv = (h, s, v) => '#' + [5, 3, 1].map(n => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
export const matching = hex => { const [h, s, v] = toHsv(hex); return [180, 30, -30, 120, -120].map(d => fromHsv((h + d + 360) % 360, s, v)); };
const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

// Cercle seul. get() -> [angle, vivacité 0 à 1] ; set(angle, vivacité) à chaque mouvement ; done() une fois lâché. ring : couleurs du tour (css).
export function disc({ name, get, set, done, ring, zero = () => set(get()[0], 0) }) {
  const dot = el('b'), n = el('div', { className: 'disc', tabIndex: 0 }, dot); n.setAttribute('role', 'slider'); n.setAttribute('aria-label', say(name)); n.setAttribute('aria-valuemin', 0); n.setAttribute('aria-valuemax', 360); if (ring) n.style.setProperty('--ring', ring);
  const sync = () => { const [h, s] = get(), a = h * Math.PI / 180; dot.style.left = 50 + 50 * s * Math.cos(a) + '%'; dot.style.top = 50 - 50 * s * Math.sin(a) + '%'; n.setAttribute('aria-valuenow', Math.round(h)); n.setAttribute('aria-valuetext', tr`teinte ${Math.round(h)} degrés, force ${Math.round(s * 100)} %`); };
  const put = (h, s) => { set((h + 360) % 360, clamp(s, 0, 1)); sync(); };
  let from = null, tap = null; // tap : doigt posé loin de la pastille, qui va peut-être faire défiler le panneau
  const at = ev => { const r = n.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * 2 - 1, y = 1 - (ev.clientY - r.top) / r.height * 2, s = Math.hypot(x, y); put(Math.atan2(y, x) * 180 / Math.PI, s < .06 ? 0 : s); };
  n.onpointerdown = ev => { if (ev.button || !ev.isPrimary) return; const r = dot.getBoundingClientRect(); if (ev.pointerType === 'touch' && Math.hypot(ev.clientX - r.left - r.width / 2, ev.clientY - r.top - r.height / 2) > 28) { tap = [ev.clientX, ev.clientY]; return; } ev.preventDefault(); n.focus({ preventScroll: true, focusVisible: false }); n.setPointerCapture(ev.pointerId); from = get(); at(ev); };
  n.onpointermove = ev => { if (from) at(ev); };
  n.addEventListener('touchmove', ev => { if (from) ev.preventDefault(); }, { passive: false });
  n.onpointerup = ev => { if (tap && Math.hypot(ev.clientX - tap[0], ev.clientY - tap[1]) < 10) from = get(), at(ev); tap = null; if (from) { from = null; done(); } };
  n.onpointercancel = () => { tap = null; if (from) { put(...from); from = null; } };
  n.ondblclick = () => { zero(); sync(); done(); };
  n.onkeydown = ev => { const [h, s] = get(), k = { ArrowLeft: [5, 0], ArrowRight: [-5, 0], ArrowUp: [0, .04], ArrowDown: [0, -.04] }[ev.key]; if (!k) return; ev.preventDefault(); ev.stopPropagation(); put(h + k[0], s + k[1]); };
  n.onkeyup = ev => { if (ev.key.startsWith('Arrow')) done(); };
  sync(); n.sync = sync; return n;
}
// Choix complet d'une couleur : cercle, clarté, code, couleurs qui vont avec. put(hex) en direct, done(hex) une fois choisi.
export function colorWheel(value, put, done = put) {
  let [h, s, v] = toHsv(value); const hex = () => fromHsv(h, s, v), code = el('input', { type: 'text', value, maxLength: 7, spellcheck: false, className: 'code' }), light = el('input', { type: 'range', min: 0, max: 100, value: v * 100, className: 'shade' }), pals = el('div', { className: 'pals' }), now = el('i');
  code.setAttribute('aria-label', say('Code de la couleur')); light.setAttribute('aria-label', say('Clarté'));
  const show = () => { const c = hex(); code.value = c; now.style.background = c; light.value = v * 100; light.style.setProperty('--to', fromHsv(h, s, 1)); pals.replaceChildren(...matching(c).map(m => { const b = el('button', { type: 'button', title: tr`Va avec : ${m}`, onclick: () => { [h, s, v] = toHsv(m); show(); put(m); done(m); } }); b.style.setProperty('--c', m); b.setAttribute('aria-label', tr`Couleur assortie ${m}`); return b; })); pad.sync(); };
  const pad = disc({ name: 'Teinte et vivacité', get: () => [h, s], set: (a, b) => { h = a; s = b; if (v < .15) v = 1; show_(); }, done: () => done(hex()) });
  const show_ = () => { const c = hex(); code.value = c; now.style.background = c; light.value = v * 100; light.style.setProperty('--to', fromHsv(h, s, 1)); put(c); };
  light.oninput = () => { v = light.value / 100; show_(); }; light.onchange = () => { show(); done(hex()); };
  code.onchange = () => { const c = code.value.trim().replace(/^#?/, '#').replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3').toLowerCase(); if (/^#[0-9a-f]{6}$/.test(c)) { [h, s, v] = toHsv(c); show(); put(c); done(c); } else code.value = hex(); };
  show(); return el('div', { className: 'wheel' }, pad, el('div', {}, el('div', { className: 'now' }, now, code), light, el('small', { textContent: 'Couleurs assorties' }), pals));
}
