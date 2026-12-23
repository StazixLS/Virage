import { align, blend, stackPixels } from './merge.js';
// images : des bitmaps de même taille. Rend l'image fusionnée, dans le cadre de la première.
async function merge({ kind, images }) {
  const { width: w, height: h } = images[0], N = images.length, s = Math.min(1, 1400 / Math.max(w, h)), k = 1 / s, c = new OffscreenCanvas(1, 1), x = c.getContext('2d', { willReadFrequently: true });
  const small = im => { c.width = Math.round(w * s); c.height = Math.round(h * s); x.drawImage(im, 0, 0, c.width, c.height); return { data: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height }; };
  if (kind === 'hdr') { const light = im => { const { data } = small(im); let t = 0; for (let i = 1; i < data.length; i += 64) t += data[i]; return t; }; images = images.map(im => [light(im), im]).sort((a, b) => a[0] - b[0]).map(q => q[1]); images.unshift(...images.splice(N >> 1, 1)); } // l'exposition du milieu sert de repère
  const first = small(images[0]), at = images.map((im, i) => (i ? align(first, small(im)) : { a: 1, b: 0, x: 0, y: 0 }));
  const put = (i, top, rows) => { const { a, b, x: tx, y: ty } = at[i], d = a * a + b * b, X = tx * k, Y = ty * k; c.width = w; c.height = rows; x.imageSmoothingQuality = 'high'; x.setTransform(a / d, -b / d, b / d, a / d, -(a * X + b * Y) / d, (b * X - a * Y) / d - top); x.drawImage(images[i], 0, 0); x.setTransform(1, 0, 0, 1, 0, 0); return x.getImageData(0, 0, w, rows).data; };
  const out = new Uint8ClampedArray(w * h * 4);
  if (kind === 'hdr' || kind === 'focus') await blend(kind, N, w, h, i => put(i, 0, h), out);
  else for (let y = 0; y < h; y += 256) { const rows = Math.min(256, h - y); stackPixels(kind, images.map((_, i) => put(i, y, rows)), out.subarray(y * w * 4, (y + rows) * w * 4)); }
  images.forEach(im => im.close()); return { data: out, w, h, moved: Math.max(...at.map(q => Math.hypot(q.x, q.y) * k)) };
}
onmessage = async ({ data }) => { try { const result = await merge(data); postMessage({ id: data.id, result }, [result.data.buffer]); } catch (err) { postMessage({ id: data.id, error: err.message }); } };
