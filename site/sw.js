// Réseau d'abord, cache en secours : toujours à jour en ligne, utilisable hors ligne.
const CACHE = 'virage', FILES = ['./', 'style.css', 'app.js', 'engine.js', 'math.js', 'manifest.webmanifest', 'icons/192.png', 'icons/512.png', 'icons/180.png',
  'formats.js', 'tools.js', 'export.js', 'presets.js', 'layers.js', 'project.js', 'vbug.js', 'shot.js', 'zip.js', 'envoi.js', 'defi.js', 'carte.js', 'scan.js', 'check.js', 'envoi.html', 'defi.html', 'pola.css', 'pages.css', 'aide.html', 'installer.html', 'install.html', 'confidentialite.html', 'mentions.html', 'help.html', 'privacy.html', 'legal.html', 'heal.js', 'disk.js', 'masks.js', 'recolor.js', 'nibs.js', 'arts.js', 'film.js', 'merge.js', 'merge.worker.js', 'exif.js', 'i18n.js', 'lang/en.js', 'looks.js', 'wheel.js', 'ai.js', 'ai.worker.js', 'fill.js', 'fill.worker.js', 'codec.worker.js', 'fonts/archivo.woff2', 'icons/logo.svg', 'icons/fichier-48.png', 'icons/fichier-256.png', 'icons/bug-48.png', 'icons/bug-256.png',
  ...['avif_enc', 'jxl_enc', 'webp_enc', 'jxl_dec'].flatMap(f => [`vendor/jsquash/${f}.js`, `vendor/jsquash/${f}.wasm`]),
  'decode.worker.js', 'vendor/utif/UTIF.js', 'vendor/libheif/libheif-bundle.js',
  ...['worker.browser.js', 'worker-protocol.js', 'errors.js', 'worker-entry.browser.js', 'browser.js', 'core.js', 'flashraw_bindgen.js', 'threads.js', 'flashraw_simd.wasm'].map(f => 'vendor/flashraw/' + f)];
// Ces deux en-têtes autorisent plusieurs cœurs à la fois : l'IA va plus vite. Un hébergement simple ne sait pas les ajouter, alors on le fait ici.
const isolate = r => { if (r.type !== 'basic' && r.type !== 'default' || r.status !== 200) return r; const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(clients.claim()));
// « Partager » vers Virage (Android, Windows) : les photos attendent ici que l'app s'ouvre.
async function receive(req) {
  const sent = await req.formData(), then = String(sent.get('faire') ?? '').match(/^(?!ouvrir$)[a-z]+$/)?.[0], files = sent.getAll('photos').filter(f => f instanceof File && f.size).slice(0, 20); await caches.delete('virage-partage'); const c = await caches.open('virage-partage');
  await Promise.all(files.map((f, i) => c.put(registration.scope + 'partage/' + i, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-nom': encodeURIComponent(f.name) } })))); return Response.redirect('./#partage' + (then ? '-' + then : ''), 303); // then : le bouton touché dans le widget Android
}
let weak = 0; // réseau trop lent à l'ouverture : cette page entière vient alors du cache, pour ne pas mélanger deux versions
const saved = req => caches.match(req, { ignoreSearch: true });
async function page(req) { // la page elle-même : trois secondes pour répondre, sinon la copie gardée
  const net = fetch(req), late = Symbol(), first = await Promise.race([net, new Promise(ok => setTimeout(ok, 3000, late))]).catch(() => late); net.catch(() => {});
  if (first !== late) { weak = 0; if (first.ok) await caches.open(CACHE).then(c => c.put(req, first.clone())).catch(() => {}); return first; }
  const old = await saved(req); if (old) weak = Date.now() + 20000; return old ?? net;
}
addEventListener('fetch', e => {
  if (e.request.method === 'POST' && e.request.url === registration.scope + 'partage') return e.respondWith(receive(e.request).catch(() => Response.redirect('./', 303)));
  if (e.request.method !== 'GET' || !e.request.url.startsWith(registration.scope) || ['telecharger/', 'api/'].some(d => e.request.url.startsWith(registration.scope + d))) return;
  // Les IA sont lourdes et ne changent pas : gardées à la première demande, dans leur propre réserve, jamais avant.
  if (e.request.url.startsWith(registration.scope + 'ia/')) return e.respondWith(caches.open('virage-ia').then(async c => (await c.match(e.request)) ?? fetch(e.request).then(r => { if (r.ok) e.waitUntil(c.put(e.request, r.clone()).catch(() => {})); return r; })).then(isolate));
  if (e.request.mode === 'navigate') return e.respondWith(page(e.request).catch(() => Response.error()).then(isolate));
  if (Date.now() < weak) return e.respondWith(saved(e.request).then(r => r ?? fetch(e.request)).catch(() => Response.error()).then(isolate));
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await saved(e.request)) ?? Response.error()).then(isolate));
});
