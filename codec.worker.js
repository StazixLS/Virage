// AVIF, JPEG XL et WebP, chargés à la demande et hors du fil principal.
const load = { avif: () => import('./vendor/jsquash/avif_enc.js'), jxl: () => import('./vendor/jsquash/jxl_enc.js'), webp: () => import('./vendor/jsquash/webp_enc.js'), unjxl: () => import('./vendor/jsquash/jxl_dec.js') }, ready = {};
const codec = kind => ready[kind] ??= load[kind]().then(m => m.default({ noInitialRun: true })).catch(err => { delete ready[kind]; throw err; });
// Valeurs par défaut de jSquash (meta.js de chaque paquet) ; seuls la qualité et l'effort changent.
const options = {
  avif: quality => ({ quality, qualityAlpha: -1, denoiseLevel: 0, tileColsLog2: 0, tileRowsLog2: 0, speed: 8, subsample: quality > 90 ? 3 : 1, chromaDeltaQ: false, sharpness: 0, tune: 0, enableSharpYUV: false, bitDepth: 8, lossless: false }),
  jxl: quality => ({ effort: 4, quality, progressive: false, epf: -1, lossyPalette: false, decodingSpeedTier: 0, photonNoiseIso: 0, lossyModular: false, lossless: quality === 100 }),
  webp: quality => ({ quality, target_size: 0, target_PSNR: 0, method: 4, sns_strength: 50, filter_strength: 60, filter_sharpness: 0, filter_type: 1, partitions: 0, segments: 4, pass: 1, show_compressed: 0, preprocessing: 0, autofilter: 0, partition_limit: 0,
    alpha_compression: 1, alpha_filtering: 1, alpha_quality: 100, lossless: 0, exact: 0, image_hint: 0, emulate_jpeg_size: 0, thread_level: 0, low_memory: 0, near_lossless: 100, use_delta_palette: 0, use_sharp_yuv: 0 }),
};
onmessage = async ({ data: { id, kind, data, width, height, quality, file } }) => {
  try {
    const lib = await codec(kind);
    if (kind === 'unjxl') {
      const im = lib.decode(await file.arrayBuffer()); if (!im) throw new Error('JPEG XL illisible');
      const result = await createImageBitmap(im, { premultiplyAlpha: 'none' }); return postMessage({ id, result }, [result]);
    }
    const out = lib.encode(kind === 'avif' ? new Uint8Array(data.buffer) : data, width, height, options[kind](quality)); if (!out) throw new Error('Encodage impossible');
    const result = new Uint8Array(out); postMessage({ id, result }, [result.buffer]);
  } catch (err) { delete ready[kind]; postMessage({ id, error: String(err?.message ?? err) }); }
};
