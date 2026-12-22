// HEIC et TIFF, hors du fil principal pour ne pas figer l'interface.
onmessage = async ({ data: { id, kind, file } }) => {
  try {
    const result = await (kind === 'heif' ? heif : tiff)(new Uint8Array(await file.arrayBuffer()));
    postMessage({ id, result }, [result]);
  } catch (err) { postMessage({ id, error: String(err?.message ?? err) }); }
};

async function heif(bytes) {
  self.libheif || importScripts('vendor/libheif/libheif-bundle.js');
  heif.lib ??= await libheif();
  const images = new heif.lib.HeifDecoder().decode(bytes), im = images[0];
  if (!im) throw new Error('HEIC illisible');
  try {
    const width = im.get_width(), height = im.get_height();
    // shortcut: seul le profil Display P3 (iPhone) est reconnu, par son nom dans l'en-tête ; lire le profil ICC s'il en faut d'autres.
    const head = new TextDecoder('latin1').decode(bytes.subarray(0, 65536)).replaceAll('\0', '');
    const out = new ImageData(width, height, { colorSpace: head.includes('Display P3') ? 'display-p3' : 'srgb' });
    await new Promise((ok, no) => im.display(out, r => (r ? ok() : no(new Error('HEIC illisible')))));
    return toBitmap(out);
  } finally { images.forEach(i => i.free()); }
}

function tiff(bytes) {
  self.UTIF || importScripts('vendor/utif/UTIF.js');
  // La plus grande page : les autres sont souvent des miniatures.
  const area = d => (d.t256?.[0] ?? 0) * (d.t257?.[0] ?? 0), page = UTIF.decode(bytes.buffer).sort((a, b) => area(b) - area(a))[0];
  UTIF.decodeImage(bytes.buffer, page);
  if (!page.width || !page.data) throw new Error('TIFF illisible');
  const px = UTIF.toRGBA8(page); // shortcut: ramené à 8 bits par couleur ; passer par la voie linéaire du RAW pour garder 16 bits
  return toBitmap(new ImageData(new Uint8ClampedArray(px.buffer), page.width, page.height));
}

// Le passage par un canvas convertit en sRGB, ce que le moteur attend.
function toBitmap(data) { const c = new OffscreenCanvas(data.width, data.height); c.getContext('2d').putImageData(data, 0, 0); return c.transferToImageBitmap(); }
