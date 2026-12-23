// Ouvre n'importe quelle photo. Renvoie soit { bitmap }, soit { raw } (lumière linéaire du capteur, demi-flottants).
import { tr } from './i18n.js';
const RAW = 'raw rwl rw2 cr2 cr3 crw nef nrw arw sr2 srf arq raf dng orf ori pef srw mrw iiq mos 3fr fff kdc dcr dcs k25 erf mef x3f ari gpr cap eip'.split(' ');
const ext = f => (f.name ?? '').split('.').pop().toLowerCase();
export const isRaw = f => RAW.includes(ext(f));
const phone = matchMedia('(pointer: coarse)').matches;

let pool; // chargé au premier RAW seulement (environ 5 Mo)
const flashraw = async () => pool ??= (await import('./vendor/flashraw/worker.browser.js')).createWorkerPool({ size: 1 });

async function openRaw(file, maxTexture, note) {
  const h = await (await flashraw()).open(file);
  try {
    const { width, height } = h.metadata, opt = { output: 'linear-rgb-f16', highlights: 'reconstruct', chromaNoiseReduction: .5 };
    // shortcut: au-delà de 26 Mpx un téléphone manque de mémoire, on développe en demi-taille ; à revoir avec un décodage par tuiles.
    let half = Math.max(width, height) > maxTexture || (phone && width * height > 26e6), f;
    try { f = await h.decode({ ...opt, ...(half && { demosaic: 'half-size' }) }); }
    catch (err) {
      if (!half && /memory|limit/i.test(err.kind + err.message)) { half = true; f = await h.decode({ ...opt, demosaic: 'half-size' }); }
      else {
        const p = await h.preview(); if (p?.mimeType !== 'image/jpeg') throw err;
        note(tr`« ${file.name} » : RAW non développable, j'ouvre l'aperçu JPEG qu'il contient.`);
        return { bitmap: await createImageBitmap(new Blob([p.data], { type: p.mimeType })) };
      }
    }
    if (half) note(tr`« ${file.name} » est trop lourde pour cet appareil : elle est ouverte en ${f.width} × ${f.height} px, export compris.`);
    return { raw: { data: f.data, width: f.width, height: f.height, orientation: f.orientation, exposure: f.toneHint?.exposure ?? 0, curve: f.toneHint?.curve ?? [[0, 0], [1, 1]] } };
  } finally { h.close(); }
}

// Appelle un worker comme une fonction asynchrone. Il est créé au premier appel, et recréé s'il plante.
export function remote(create) {
  let worker, seq = 0; const waiting = new Map();
  return (msg, transfer = []) => {
    if (!worker) {
      worker = create();
      worker.onmessage = ({ data: { id, error, result } }) => { const w = waiting.get(id); waiting.delete(id); error ? w?.reject(new Error(error)) : w?.resolve(result); };
      worker.onerror = ev => { for (const w of waiting.values()) w.reject(new Error(ev.message)); waiting.clear(); worker = null; };
    }
    return new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); worker.postMessage({ ...msg, id }, transfer); });
  };
}
const decoder = remote(() => new Worker(new URL('decode.worker.js', import.meta.url)));
const jxl = remote(() => new Worker(new URL('codec.worker.js', import.meta.url), { type: 'module' }));
const openInWorker = async (kind, file) => ({ bitmap: await decoder({ kind, file }) });

const native = async file => ({ bitmap: await createImageBitmap(file, { premultiplyAlpha: 'none', imageOrientation: 'from-image' }) });

export async function openPhoto(file, maxTexture, note) {
  if (isRaw(file)) return openRaw(file, maxTexture, note);
  try { return await native(file); } catch (err) {
    const b = new Uint8Array(await file.slice(0, 12).arrayBuffer()), s = String.fromCharCode(...b);
    if (s.slice(4, 8) === 'ftyp') return openInWorker('heif', file);
    if (s.startsWith('\xff\x0a') || s.slice(4, 8) === 'JXL ') return { bitmap: await jxl({ kind: 'unjxl', file }) };
    if (/^(II[*+]|MM\0[*+])/.test(s)) try { return await openInWorker('tiff', file); } catch { /* un RAW mal nommé, peut-être */ }
    try { return await openRaw(file, maxTexture, note); } catch { throw err; }
  }
}

// Miniature rapide : l'aperçu JPEG contenu dans le RAW, sans le développer.
export async function thumb(file, maxTexture) {
  const opt = { resizeHeight: 120, imageOrientation: 'from-image' };
  if (isRaw(file)) {
    const h = await (await flashraw()).open(file);
    try { const p = await h.preview(); return p?.mimeType === 'image/jpeg' ? await createImageBitmap(new Blob([p.data], { type: p.mimeType }), opt) : null; }
    finally { h.close(); }
  }
  try { return await createImageBitmap(file, opt); } catch {
    const { bitmap } = await openPhoto(file, maxTexture, () => {}); if (!bitmap) return null;
    const small = await createImageBitmap(bitmap, opt); bitmap.close(); return small;
  }
}
