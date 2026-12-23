// Lance une IA sur l'appareil : téléchargée à la première demande, gardée ensuite, mémoire rendue après chaque usage.
const FILES = { subject: ['sujet.onnx', 44.3, 2], light: ['sujet-leger.onnx', 4.6, 0], erase: ['effacer.onnx', 28.1, 2], color: ['teinte.onnx', 61.8, 3] }, ENGINE = 14.9; // Mo, puis nombre de morceaux : certains hébergeurs refusent plus de 25 Mo par fichier
const has = f => { try { return (JSON.parse(localStorage.ia ?? '[]')).includes(f); } catch { return false; } };
const note = f => { try { localStorage.ia = JSON.stringify([...new Set([...JSON.parse(localStorage.ia ?? '[]'), f])]); } catch { /* stockage bloqué : on redemandera */ } };
const small = () => navigator.deviceMemory <= 3 || localStorage.iaLight === '1'; // peu de mémoire, ou déjà planté une fois
const pick = job => (job === 'subject' && small() ? 'light' : job);
export const toLoad = job => { const k = pick(job), [f, mb] = FILES[k]; return has(f) ? 0 : Math.round(mb + (localStorage.ia ? 0 : ENGINE)); };
// Tout prendre d'avance, pour s'en servir sans connexion. sw.js range chaque fichier demandé ; on vérifie qu'il y est vraiment.
const JOBS = () => ['subject', 'erase', 'color'].filter(j => !tooHeavy(j)), names = ([file, , parts]) => (parts ? Array.from({ length: parts }, (_, i) => file.replace('.', `-${i}.`)) : [file]);
export const missing = () => { const t = JOBS().filter(j => toLoad(j)).reduce((n, j) => n + FILES[pick(j)][1], 0); return t && Math.round(t + (localStorage.ia ? 0 : ENGINE)); };
export async function keepAll(say) {
  if (!navigator.serviceWorker?.controller) throw new Error('rien pour ranger'); const all = missing() * 1e6, kept = await caches.open('virage-ia'); let got = 0;
  const take = async f => { const url = new URL('ia/' + f, import.meta.url).href; if (await kept.match(url)) return; const r = await fetch(url); if (!r.ok) throw new Error('réseau'); const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; say(Math.min(.99, (got += value.length) / all)); } for (let i = 0; !await kept.match(url); i++) { if (i > 40) throw new Error('place'); await new Promise(ok => setTimeout(ok, 250)); } };
  for (const f of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) await take(f); for (const j of JOBS()) { for (const f of names(FILES[pick(j)])) await take(f); note(FILES[pick(j)][0]); }
}
// Si la page est morte pendant un calcul, le témoin est encore là au retour.
export function crashed() { const c = localStorage.iaBusy; if (!c) return null; localStorage.removeItem('iaBusy'); localStorage.iaLight = '1'; return c; }
export const tooHeavy = job => job !== 'subject' && localStorage.iaLight === '1';

let live = null;
export const stop = () => live?.stop();
// say(part, 0 à 1, ou null pendant le calcul). Rejette { message: 'arrêt' } si on arrête.
export function run(job, image, extra, say) {
  live?.stop(); const [file, mb, parts] = FILES[pick(job)], w = new Worker(new URL('ai.worker.js', import.meta.url), { type: 'module' });
  return new Promise((ok, ko) => {
    const end = f => v => { live = null; w.terminate(); try { localStorage.removeItem('iaBusy'); } catch { /* bloqué */ } f(v); };
    live = { stop: () => end(ko)(new Error('arrêt')) }; w.onerror = ev => end(ko)(new Error(ev.message || 'worker'));
    w.onmessage = ({ data }) => {
      if (data.got) say(Math.min(1, data.got / mb / 1e6)); else if (data.ready) { note(file); say(null); try { localStorage.iaBusy = job; } catch { /* bloqué */ } }
      else if (data.error) end(ko)(new Error(data.error)); else { run.mb = data.mb; end(ok)(data.result); }
    };
    // Plusieurs cœurs seulement si le site est isolé (voir sw.js), et peu sur téléphone : chacun coûte de la mémoire.
    w.postMessage({ job, files: names([file, mb, parts]), image, extra, threads: self.crossOriginIsolated ? Math.min(matchMedia('(pointer: coarse)').matches ? 2 : 4, navigator.hardwareConcurrency || 1) : 1 });
  });
}
