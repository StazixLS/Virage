// Effets d'artiste (dessinés par le moteur, le numéro est leur place dans la liste) et ambiances (dessinées sur un canvas).
// Pour chaque effet : nom, ce que règle « Taille » (0 : rien).
export const ARTS = { pixel: ['Pixels', 1], glass: ['Vitrail', 1], kalei: ['Kaléidoscope', 1], glitch: ['Glitch', 1], vhs: ['Cassette VHS', 0], comic: ['BD', 1], news: ['Journal', 1], poster: ['Affiche', 1], sketch: ['Croquis', 1], neon: ['Contours néon', 1], heat: ['Thermique', 0], oil: ['Peinture', 1], tiny: ['Maquette', 1], speed: ['Vitesse', 1] };
export const artCode = k => Object.keys(ARTS).indexOf(k) + 1;

// Ambiances : t en secondes. Chaque grain suit sa propre route et revient, sans mémoire : la même fonction sert à l'image et à la vidéo.
export const AIRS = { snow: 'Neige', rain: 'Pluie', stars: 'Étoiles', bokeh: 'Bokeh', leak: 'Fuite de lumière', rays: 'Rayons de soleil', fog: 'Brume', ember: 'Braises', confetti: 'Confettis', dust: 'Poussière dorée' };
export const LIGHT = ['stars', 'bokeh', 'leak', 'rays', 'ember', 'dust']; // de la lumière : s'ajoute à la photo au lieu de la couvrir
const roll = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, TAU = Math.PI * 2, wrap = v => ((v % 1) + 1) % 1;
export function air(x, kind, W, H, t = 0, seed = 7, grow = 1) { // grow : grains plus gros, pour les petites vignettes
  const r = roll(seed), big = Math.max(W, H), u = big / 1000 * grow, glow = (px, py, R, c, a) => { const g = x.createRadialGradient(px, py, 0, px, py, R); g.addColorStop(0, c); g.addColorStop(1, c.slice(0, 7) + '00'); x.globalAlpha = a; x.fillStyle = g; x.fillRect(px - R, py - R, 2 * R, 2 * R); };
  const each = (n, f) => { for (let i = 0; i < n; i++) f(r(), r(), r(), r(), i); }; x.save(); x.lineCap = 'round';
  if (kind === 'snow') each(420, (a, b, c, d) => { const z = .25 + c * c, y = wrap(b + t * (.05 + z * .13)); glow(wrap(a + Math.sin(t * (.5 + d) + d * 9) * .018 * z + t * .008) * W, y * H * 1.04 - H * .02, (2 + z * z * 11) * u, '#ffffff', .45 + .5 * d); });
  if (kind === 'rain') { x.strokeStyle = '#dbe8f5'; each(480, (a, b, c, d) => { const z = .4 + c, y = wrap(b + t * (1.1 + z * .7)) * H * 1.15 - H * .1, px = wrap(a - t * .06) * W * 1.1 - W * .05, l = (22 + z * 46) * u; x.globalAlpha = .12 + .3 * d * z; x.lineWidth = Math.max(.6, z * 1.5 * u); x.beginPath(); x.moveTo(px, y); x.lineTo(px - l * .16, y + l); x.stroke(); }); }
  if (kind === 'stars') each(330, (a, b, c, d) => { const s = (.5 + c ** 5 * 3.2) * u; glow(a * W, b * H, s * 3, d > .75 ? '#ffe2b8' : d < .25 ? '#bcd4ff' : '#ffffff', (.35 + .65 * c) * (.72 + .28 * Math.sin(t * (1.5 + d * 3) + a * 40))); });
  if (kind === 'bokeh') each(46, (a, b, c, d) => { const R = (18 + c * 62) * u, px = wrap(a + t * .006 * (d - .5)) * W, py = wrap(b - t * .012 * (1 + d)) * H, k = ['#ffd38a', '#ff9d6b', '#ffe9c4', '#8fc7ff', '#ff8fb8'][Math.floor(d * 5)]; x.globalAlpha = (.1 + .24 * a) * (.8 + .2 * Math.sin(t + b * 20)); x.fillStyle = k; x.beginPath(); x.arc(px, py, R, 0, TAU); x.fill(); x.lineWidth = 1.6 * u; x.strokeStyle = k; x.stroke(); });
  if (kind === 'leak') { each(5, (a, b, c, d, i) => glow((i % 2 ? -.04 : 1.02) * W + Math.sin(t * .5 + i) * W * .05, b * H, (.38 + c * .4) * big, ['#ff5a1f', '#ff9a2e', '#ff2e63', '#ffd36b', '#ff6b3d'][i], .62)); glow(W * .5, -H * .1, big * .5, '#ffb15c', .25); }
  if (kind === 'rays') { const px = W * .82, py = -H * .12; glow(px, py, big * .95, '#ffe7b0', .75); x.globalCompositeOperation = 'lighter'; each(17, (a, b, c, d, i) => { const m = TAU * (.27 + i / 17 * .25) + Math.sin(t * .22 + i) * .012, w = .012 + c * .034, L = big * 1.7, g = x.createRadialGradient(px, py, 0, px, py, L); g.addColorStop(0, '#fff0c8'); g.addColorStop(1, '#fff0c800'); x.globalAlpha = (.07 + d * .15) * (.8 + .2 * Math.sin(t * .8 + i * 2)); x.fillStyle = g; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(m - w) * L, py + Math.sin(m - w) * L); x.lineTo(px + Math.cos(m + w) * L, py + Math.sin(m + w) * L); x.fill(); }); }
  if (kind === 'fog') each(34, (a, b, c, d) => { const y = 1 - b * b * .75; glow((wrap(a + t * (.008 + d * .012)) * 1.5 - .25) * W, y * H, (.18 + c * .26) * big, '#e9eef2', .1 + .2 * y); });
  if (kind === 'ember') each(150, (a, b, c, d) => { const y = wrap(b - t * (.05 + c * .13)), px = wrap(a + Math.sin(t * (1 + d) + d * 12) * .012) * W; glow(px, y * H, (3 + c * c * 9) * u, d > .5 ? '#ffb347' : '#ff5e1f', y * (.45 + .5 * Math.sin(t * 5 + a * 50) ** 2)); });
  if (kind === 'dust') each(260, (a, b, c, d) => glow(wrap(a + Math.sin(t * .3 + d * 9) * .01 + t * .004) * W, wrap(b - t * .01 * (1 + c)) * H, (2 + c ** 3 * 12) * u, d > .6 ? '#fff3cf' : '#ffcf73', (.3 + .6 * d) * (.7 + .3 * Math.sin(t * 2 + a * 30))));
  if (kind === 'confetti') each(190, (a, b, c, d, i) => { const y = wrap(b + t * (.09 + c * .1)), s = (7 + c * 11) * u; x.save(); x.globalAlpha = .95; x.translate(wrap(a + Math.sin(t * 1.4 + d * 9) * .015) * W, (y * 1.06 - .03) * H); x.rotate(d * TAU + t * (1 + d * 2)); x.scale(1, .35 + .65 * Math.abs(Math.cos(t * 3 + b * 20 + d * 6))); x.fillStyle = ['#ff4d6d', '#ffd23f', '#3bceac', '#4d8dff', '#b388ff', '#ff924c'][i % 6]; if (i % 3) x.fillRect(-s / 2, -s / 3, s, s * .66); else { x.beginPath(); x.arc(0, 0, s * .4, 0, TAU); x.fill(); } x.restore(); });
  x.restore();
}

// Autocollant : la silhouette élargie d'un bord uni, l'image par-dessus. Rend un canvas plus grand de 2 × pad.
export function sticker(im, pad, color = '#ffffff') {
  const W = im.width + 2 * pad, H = im.height + 2 * pad, make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; }, c = make(), x = c.getContext('2d');
  for (let i = 0; i < 48; i++) x.drawImage(im, pad + Math.cos(i / 48 * TAU) * pad * .92, pad + Math.sin(i / 48 * TAU) * pad * .92);
  x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, W, H); x.globalCompositeOperation = 'source-over'; x.drawImage(im, pad, pad); return c;
}
