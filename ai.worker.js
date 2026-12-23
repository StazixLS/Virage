// Les trois IA de Virage, exécutées sur l'appareil. Un worker par demande : le fermer rend toute la mémoire.
import { blur } from './masks.js';
const fetchAll = async (files, say) => { // télécharge les morceaux en annonçant l'avancement
  const parts = []; let n = 0; for (const f of files) { const r = await fetch('ia/' + f); if (!r.ok) throw new Error('réseau'); const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; say(n); } }
  const all = new Uint8Array(n); let at = 0; while (parts.length) { const p = parts.shift(); all.set(p, at); at += p.length; } return all;
};
const bilinear = (a, w, h, x, y) => { x = Math.max(0, Math.min(w - 1.001, x)); y = Math.max(0, Math.min(h - 1.001, y)); const i = y | 0, j = x | 0, u = x - j, v = y - i, p = i * w + j; return (a[p] * (1 - u) + a[p + 1] * u) * (1 - v) + (a[p + w] * (1 - u) + a[p + w + 1] * u) * v; };
const shrink = (im, S) => { const a = new OffscreenCanvas(im.width, im.height); a.getContext('2d').putImageData(im, 0, 0); const b = new OffscreenCanvas(S, S), x = b.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(a, 0, 0, S, S); return x.getImageData(0, 0, S, S).data; };
const lin = v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), gam = v => 255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055), cube = t => (t > .2069 ? t ** 3 : (t - 16 / 116) / 7.787);

// Le masque sort en petit : le filtre guidé le recale sur les contours de la photo (cheveux, feuilles).
function refine(m, S, im) {
  const { width: w, height: h, data: d } = im, n = w * h, I = new Float32Array(n), p = new Float32Array(n), r = Math.max(2, Math.round(Math.max(w, h) / S * 2.5)), mul = (a, b) => a.map((v, i) => v * b[i]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; I[i] = (.3 * d[i * 4] + .59 * d[i * 4 + 1] + .11 * d[i * 4 + 2]) / 255; p[i] = bilinear(m, S, S, (x + .5) / w * S - .5, (y + .5) / h * S - .5); }
  const mi = blur(I, w, h, r), mp = blur(p, w, h, r), ii = blur(mul(I, I), w, h, r), ip = blur(mul(I, p), w, h, r), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) { A[i] = (ip[i] - mi[i] * mp[i]) / (ii[i] - mi[i] * mi[i] + 4e-4); B[i] = mp[i] - A[i] * mi[i]; }
  const a = blur(A, w, h, r), b = blur(B, w, h, r); return Uint8Array.from(I, (v, i) => { const q = Math.max(0, Math.min(1, ((a[i] * v + b[i]) - .1) / .8)); return 255 * q; });
}
const JOBS = {
  async subject(run, im) {
    const S = 320, d = shrink(im, S), f = new Float32Array(3 * S * S), M = [.485, .456, .406], D = [.229, .224, .225]; let top = 1; for (let i = 0; i < d.length; i++) if (i % 4 < 3 && d[i] > top) top = d[i];
    for (let i = 0; i < S * S; i++) for (let k = 0; k < 3; k++) f[k * S * S + i] = (d[i * 4 + k] / top - M[k]) / D[k];
    const o = await run({ input: ['float32', f, [1, 3, S, S]] }); let lo = 1, hi = 0; for (const v of o) { if (v < lo) lo = v; if (v > hi) hi = v; } if (hi < .35) return null; // rien ne se détache
    return refine(o.map(v => (v - lo) / (hi - lo)), S, im);
  },
  async color(run, im) { // 256 × 256 : à 512, le calcul demande plus d'1 Go et fait planter des téléphones. Renvoie une teinte par point, à clarté constante : la photo garde la sienne
    const S = 256, d = shrink(im, S), f = new Float32Array(3 * S * S), n = S * S;
    for (let i = 0; i < n; i++) { const Y = .2126 * lin(d[i * 4] / 255) + .7152 * lin(d[i * 4 + 1] / 255) + .0722 * lin(d[i * 4 + 2] / 255); f[i] = f[n + i] = f[2 * n + i] = gam(Y) / 255; }
    const o = await run({ input: ['float32', f, [1, 3, S, S]] }), out = new Uint8Array(3 * n), L = 66, fy = (L + 16) / 116;
    for (let i = 0; i < n; i++) { const X = .9505 * cube(fy + o[i] / 500), Y = cube(fy), Z = 1.089 * cube(fy - o[n + i] / 200); [3.2406 * X - 1.5372 * Y - .4986 * Z, -.9689 * X + 1.8758 * Y + .0415 * Z, .0557 * X - .204 * Y + 1.057 * Z].forEach((v, k) => { out[i * 3 + k] = Math.max(0, Math.min(255, gam(Math.max(0, v)))); }); }
    return out;
  },
  async erase(run, im, hole) { // hole : 1 où effacer
    const { width: w, height: h, data: d } = im, n = w * h, f = new Uint8Array(3 * n), k = Uint8Array.from(hole, v => (v ? 0 : 255)); for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) f[q * n + i] = d[i * 4 + q];
    const o = await run({ image: ['uint8', f, [1, 3, h, w]], mask: ['uint8', k, [1, 1, h, w]] }), out = new Uint8Array(4 * n), a = blur(Float32Array.from(hole, v => (v ? 255 : 0)), w, h, 2);
    for (let i = 0; i < n; i++) { for (let q = 0; q < 3; q++) out[i * 4 + q] = o[q * n + i]; out[i * 4 + 3] = hole[i] ? 255 : Math.min(255, a[i] * 1.6); } return out;
  },
};
onmessage = async ({ data: { job, files, image, extra, threads } }) => {
  let memory = null; const Mem = WebAssembly.Memory; WebAssembly.Memory = function (o) { return (memory = new Mem(o)); }; WebAssembly.Memory.prototype = Mem.prototype;
  try {
    const say = got => postMessage({ got }), model = await fetchAll(files, say); postMessage({ ready: true });
    const ort = await import('./ia/ort.wasm.min.mjs'); ort.env.wasm.numThreads = threads; ort.env.wasm.wasmPaths = new URL('ia/', import.meta.url).href; ort.env.logLevel = 'error';
    const s = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], enableMemPattern: false }), run = async feeds => { const o = await s.run(Object.fromEntries(Object.entries(feeds).map(([k, [t, d, z]]) => [k, new ort.Tensor(t, d, z)]))); return o[s.outputNames[0]].data; };
    const result = await JOBS[job](run, image, extra); postMessage({ result, mb: memory && Math.round(memory.buffer.byteLength / 1048576) });
  } catch (err) { postMessage({ error: String(err?.message ?? err) }); }
};
