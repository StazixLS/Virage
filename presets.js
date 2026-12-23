// Import des réglages d'autres logiciels : .xmp et .lrtemplate (Lightroom, Camera Raw), .dng (préréglage Lightroom mobile), .acv (courbes Photoshop).
// Les fichiers sont lus tels que l'utilisateur les a enregistrés. Le rendu est approché : chaque logiciel a ses propres calculs.
const DIRECT = { Exposure2012: 'exp', Contrast2012: 'con', Highlights2012: 'hi', Shadows2012: 'sh', Whites2012: 'wh', Blacks2012: 'bl', IncrementalTemperature: 'temp', IncrementalTint: 'tint',
  Texture: 'tex', Clarity2012: 'cla', Dehaze: 'deh', Vibrance: 'vib', Saturation: 'sat', LuminanceSmoothing: 'nrL', ColorNoiseReduction: 'nrC', SplitToningBalance: 'bal',
  PostCropVignetteAmount: 'vig', PostCropVignetteMidpoint: 'vigMid', PostCropVignetteFeather: 'vigFea', GrainAmount: 'gra', GrainSize: 'graSize',
  SplitToningShadowSaturation: 'gsS', ColorGradeMidtoneSat: 'gmS', SplitToningHighlightSaturation: 'ghS',
  ColorGradeGlobalSat: 'gaS', ColorGradeShadowLum: 'gsL', ColorGradeMidtoneLum: 'gmL', ColorGradeHighlightLum: 'ghL', ColorGradeGlobalLum: 'gaL', ColorGradeBlending: 'mix' };
['Red', 'Orange', 'Yellow', 'Green', 'Aqua', 'Blue', 'Purple', 'Magenta'].forEach((c, i) => { for (const [k, n] of [['h', 'Hue'], ['s', 'Saturation'], ['l', 'Luminance']]) DIRECT[n + 'Adjustment' + c] = k + i; });
const HUE = { SplitToningShadowHue: 'gsH', ColorGradeMidtoneHue: 'gmH', SplitToningHighlightHue: 'ghH', ColorGradeGlobalHue: 'gaH' };
const CURVES = { ToneCurvePV2012: 'rgb', ToneCurvePV2012Red: 'r', ToneCurvePV2012Green: 'g', ToneCurvePV2012Blue: 'b' };
// La roue de Lightroom est en TSL (rouge 0, vert 120), la nôtre en OKLCH (rouge 29, vert 142).
const WHEEL = [[0, 29], [30, 50], [60, 110], [120, 142], [180, 195], [240, 264], [300, 328], [360, 389]];
export const wheel = h => { const x = ((h % 360) + 360) % 360, i = WHEEL.findIndex(p => p[0] > x), [a, b] = [WHEEL[i - 1], WHEEL[i]]; return Math.round(a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])) % 360; };

const line = () => [[0, 0], [1, 1]];
// n : 0, 0, 128, 140, 255, 255 -> points triés, sans doublon d'entrée.
function points(n) {
  const p = []; for (let i = 0; i + 1 < n.length; i += 2) p.push([n[i] / 255, n[i + 1] / 255]);
  p.sort((a, b) => a[0] - b[0]); const q = p.filter((v, i) => !i || v[0] > p[i - 1][0]);
  if (q.length < 2 || q.flat().some(v => !(v >= 0 && v <= 1))) throw new Error('courbe illisible'); return q;
}

export function readAdobe(text, fallback) {
  const v = {}, curves = {}, nums = s => s.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
  for (const re of [/crs:(\w+)\s*=\s*"([^"]*)"/g, /<crs:(\w+)>([^<]+)<\/crs:/g, /^\s*(\w+)\s*=\s*"?([^",{}\n]+)"?,?\s*$/gm]) for (const [, k, x] of text.matchAll(re)) v[k] ??= x.trim();
  for (const k in CURVES) { const m = text.match(new RegExp(`<crs:${k}>([\\s\\S]*?)</crs:${k}>`))?.[1].replace(/<[^>]*>/g, ' ') ?? text.match(new RegExp(`\\b${k}\\s*=\\s*\\{([^}]*)\\}`))?.[1]; if (m && nums(m).length >= 4) curves[CURVES[k]] = points(nums(m)); }
  const e = {}, lost = [], num = k => Number.parseFloat(v[k]);
  for (const k in DIRECT) if (Number.isFinite(num(k))) e[DIRECT[k]] = num(k);
  for (const k in HUE) if (Number.isFinite(num(k))) e[HUE[k]] = wheel(num(k));
  if (Number.isFinite(num('Sharpness'))) e.sha = Math.round(num('Sharpness') / 1.5); // 0 à 150 chez eux
  if (/^true$/i.test(v.ConvertToGrayscale) || /monochrom/i.test(v.Treatment ?? '')) e.sat = -100;
  if (Object.keys(curves).length) e.curve = { rgb: line(), r: line(), g: line(), b: line(), ...curves };
  if (Number.isFinite(num('Temperature')) && !('temp' in e)) lost.push('la balance des blancs en kelvins');
  if (/<crs:Look>|crs:LookTable|\bLook\s*=\s*\{/.test(text)) lost.push('le profil créatif');
  if (/MaskGroupBased|GradientBasedCorrections|PaintBasedCorrections/.test(text)) lost.push('les masques');
  if (['Red', 'Green', 'Blue'].some(c => num(c + 'Hue') || num(c + 'Saturation')) || num('ShadowTint')) lost.push("l'étalonnage de l'appareil");
  if (['Shadows', 'Darks', 'Lights', 'Highlights'].some(c => num('Parametric' + c))) lost.push('la courbe paramétrique');
  if (!('Exposure2012' in v) && num('Exposure')) lost.push("les réglages d'un ancien Lightroom (avant 2012)");
  const name = text.match(/<crs:Name>[\s\S]*?<rdf:li[^>]*>([^<]+)</)?.[1] ?? text.match(/^\s*title\s*=\s*"([^"]+)"/m)?.[1] ?? fallback;
  return { name: name.replace(/&amp;/g, '&').trim().slice(0, 60) || fallback, e, lost };
}

export function readAcv(buffer, name) {
  const d = new DataView(buffer), version = d.getUint16(0), n = d.getUint16(2); let o = 4;
  if (![1, 4].includes(version) || !n || n > 40) throw new Error('courbe illisible');
  const c = Array.from({ length: Math.min(4, n) }, () => { const m = d.getUint16(o), flat = []; o += 2; if (m < 2 || m > 19) throw new Error('courbe illisible'); for (let i = 0; i < m; i++, o += 4) flat.push(d.getUint16(o + 2), d.getUint16(o)); return points(flat); }); // rangé sortie puis entrée
  return { name, e: { curve: { rgb: c[0], r: c[1] ?? line(), g: c[2] ?? line(), b: c[3] ?? line() } }, lost: [] };
}
// Filtre .cube : le format d'échange commun à Lightroom, Photoshop, Capture One, DaVinci, Premiere, VSCO… Renvoie une grille n × n × n.
export function readCube(text, name) {
  let n = 0, one = false; const v = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim(); if (!l || l[0] === '#') continue; let m;
    if ((m = l.match(/^LUT_([13])D_SIZE\s+(\d+)$/i))) { n = +m[2]; one = m[1] === '1'; if (n < 2 || n > (one ? 65536 : 65)) throw new Error('taille de filtre non gérée'); }
    else if ((m = l.match(/^TITLE\s+"?([^"]*)"?/i))) name = m[1].trim().slice(0, 60) || name;
    else if ((m = l.match(/^DOMAIN_(MIN|MAX)\s+(.+)$/i))) { if (m[2].trim().split(/\s+/).some(q => +q !== (m[1].toUpperCase() === 'MIN' ? 0 : 1))) throw new Error('filtre prévu pour une autre lumière (log)'); }
    else if (/^[-+.\d]/.test(l)) { const p = l.split(/\s+/).map(Number); if (p.length !== 3 || !p.every(Number.isFinite)) throw new Error('filtre abîmé'); v.push(...p); }
  }
  if (!n || v.length !== (one ? n : n ** 3) * 3) throw new Error('filtre incomplet'); if (!one) return { name, n, data: Float32Array.from(v) };
  const N = 33, out = new Float32Array(N ** 3 * 3), at = (x, c) => { const p = x * (n - 1), i = Math.min(n - 2, Math.floor(p)); return v[i * 3 + c] + (v[(i + 1) * 3 + c] - v[i * 3 + c]) * (p - i); };
  for (let i = 0; i < N ** 3; i++) [i % N, Math.floor(i / N) % N, Math.floor(i / N / N)].forEach((q, c) => { out[i * 3 + c] = at(q / (N - 1), c); });
  return { name, n: N, data: out };
}
export const isPreset = f => /\.(xmp|lrtemplate|acv|cube)$/i.test(f.name);
export async function readPreset(file) {
  const name = file.name.replace(/\.[^.]*$/, ''); if (/\.cube$/i.test(file.name)) { const lut = readCube(await file.text(), name); return { name: lut.name, e: {}, lost: [], lut }; }
  return /\.acv$/i.test(file.name) ? readAcv(await file.arrayBuffer(), name) : readAdobe(await file.text(), name);
}
