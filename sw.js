// Réseau d'abord, cache en secours : toujours à jour en ligne, utilisable hors ligne.
const CACHE = 'virage', FILES = ['./', 'style.css', 'app.js', 'engine.js', 'math.js', 'manifest.webmanifest', 'icons/192.png', 'icons/512.png', 'icons/180.png',
  'formats.js', 'tools.js', 'export.js', 'presets.js', 'layers.js', 'project.js', 'pages.css', 'aide.html', 'confidentialite.html', 'mentions.html', 'heal.js', 'disk.js', 'fill.js', 'fill.worker.js', 'codec.worker.js', 'fonts/archivo.woff2', 'icons/logo.svg',
  ...['avif_enc', 'jxl_enc', 'webp_enc', 'jxl_dec'].flatMap(f => [`vendor/jsquash/${f}.js`, `vendor/jsquash/${f}.wasm`]),
  'decode.worker.js', 'vendor/utif/UTIF.js', 'vendor/libheif/libheif-bundle.js',
  ...['worker.browser.js', 'worker-protocol.js', 'errors.js', 'worker-entry.browser.js', 'browser.js', 'core.js', 'flashraw_bindgen.js', 'threads.js', 'flashraw_simd.wasm'].map(f => 'vendor/flashraw/' + f)];
addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) ?? Response.error()));
});
