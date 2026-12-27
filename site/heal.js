// Objets effacés. Chaque retouche est une carte de décalages : « ici, recopie ce qu'il y a là ». La photo d'origine reste intacte.
import * as disk from './disk.js';
import * as K from './masks.js';
const maps = new Map();
export const grid = (w, h) => { const s = Math.min(1, 1024 / Math.max(w, h)); return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))]; };
export async function keep({ off, ...at }, gw, gh) {
  const id = disk.newId(); maps.set(id, off); let kept = true; try { await disk.put('h:' + id, off); } catch { kept = false; }
  return { heal: { id, ...at, gw, gh }, kept };
}
// Morceau repeint par l'IA : x, y, w, h en part de la photo ; ses pixels sont rangés avec les masques.
export async function keepPatch(at, img) { const { id, ok } = await K.keep({ ...img, n: 4 }); return { heal: { id, ai: 1, ...at }, kept: ok }; }
// Cache un endroit : gros carrés de couleur moyenne, ou noir. hole : zone peinte à la taille grid ; image : la photo à cette même taille. Renvoie de quoi appeler keepPatch.
// La zone est élargie de trois points : le bord du morceau est un peu flou, il ne doit rien laisser voir. Une rangée transparente autour, de la bonne couleur, évite un liseré noir.
export function cover(hole, image, gw, gh, black) {
  const wide = K.grow(Uint8Array.from(hole, v => (v ? 255 : 0)), gw, gh, 3, 0).map(v => (v > 127 ? 255 : 0)), b = K.bounds(wide, gw, gh); if (!b) return null;
  const X0 = Math.round(b[0] * gw), Y0 = Math.round(b[1] * gh), W = Math.round(b[2] * gw) - X0, H = Math.round(b[3] * gh) - Y0, s = black ? 1 : Math.max(6, Math.ceil(Math.min(W, H) / 5)), x0 = X0 - s, y0 = Y0 - s, w = (Math.ceil(W / s) + 2) * s, h = (Math.ceil(H / s) + 2) * s, d = new Uint8ClampedArray(w * h * 4);
  for (let Y = 0; Y < h; Y += s) for (let X = 0; X < w; X += s) {
    let n = 0, on = false; const c = [0, 0, 0]; for (let y = Y; y < Y + s; y++) for (let x = X; x < X + s; x++) if (x0 + x >= 0 && y0 + y >= 0 && x0 + x < gw && y0 + y < gh) { const i = (y0 + y) * gw + x0 + x; on ||= wide[i] > 0; n++; if (!black) for (let q = 0; q < 3; q++) c[q] += image.data[i * 4 + q]; }
    for (let y = Y; y < Y + s; y++) for (let x = X; x < X + s; x++) d.set([...c.map(v => v / Math.max(1, n)), on ? 255 : 0], (y * w + x) * 4);
  }
  return [{ x: x0 / gw, y: y0 / gh, w: w / gw, h: h / gh, cov: 1 }, { w, h, d }];
}
export async function load(list) { let lost = await K.load(list.filter(q => q.ai).map(q => q.id)); for (const { id, ai } of list) if (!ai && !maps.has(id)) { const m = await disk.get('h:' + id).catch(() => null); m ? maps.set(id, m) : lost++; } return lost; }
export const mapOf = id => maps.get(id);
// Réunit les retouches. Si l'une recopie un endroit déjà retouché, on remonte jusqu'à la vraie source.
export function merge(list, gw, gh) {
  const out = new Float32Array(gw * gh * 2);
  for (const q of list) {
    if (q.ai) { // ce qui est repeint ne recopie plus rien
      const m = K.get(q.id); if (m) for (let y = Math.max(0, Math.floor(q.y * gh)); y < Math.min(gh, (q.y + q.h) * gh); y++) for (let x = Math.max(0, Math.floor(q.x * gw)); x < Math.min(gw, (q.x + q.w) * gw); x++) if (m.d[(Math.min(m.h - 1, Math.floor((y / gh - q.y) / q.h * m.h)) * m.w + Math.max(0, Math.min(m.w - 1, Math.floor((x / gw - q.x) / q.w * m.w)))) * 4 + 3] > 127) out[(y * gw + x) * 2] = out[(y * gw + x) * 2 + 1] = 0;
      continue;
    }
    const off = maps.get(q.id); if (!off || off.length !== q.w * q.h * 2 || q.gw !== gw || q.gh !== gh) continue; const next = [];
    for (let i = 0; i < q.w * q.h; i++) { if (!off[i * 2] && !off[i * 2 + 1]) continue; const X = q.x + i % q.w, Y = q.y + ((i / q.w) | 0), s = ((Y + off[i * 2 + 1]) * gw + X + off[i * 2]) * 2; if (!(s >= 0 && s < out.length)) continue; next.push((Y * gw + X) * 2, off[i * 2] + out[s], off[i * 2 + 1] + out[s + 1]); }
    for (let i = 0; i < next.length; i += 3) { out[next[i]] = next[i + 1]; out[next[i] + 1] = next[i + 2]; }
  }
  return out;
}
