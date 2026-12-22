// Petit stockage de fichiers dans le navigateur (IndexedDB) : photos ouvertes, images ajoutées, retouches. Rien ne quitte l'appareil.
async function box(mode, act) {
  const db = await new Promise((ok, ko) => { const r = indexedDB.open('virage', 1); r.onupgradeneeded = () => r.result.createObjectStore('img'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  try { return await new Promise((ok, ko) => { const t = db.transaction('img', mode), q = act(t.objectStore('img')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => ko(t.error); }); } finally { db.close(); }
}
export const get = k => box('readonly', s => s.get(k));
export const put = (k, v) => box('readwrite', s => s.put(v, k));
export const del = k => box('readwrite', s => s.delete(k));
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
