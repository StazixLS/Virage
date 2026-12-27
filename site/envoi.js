// Liens de partage : les photos sont chiffrées ici (AES-GCM), et la clé reste dans le lien, après le #. Le serveur ne voit que des octets illisibles.
const te = new TextEncoder(), text = b => btoa(String.fromCharCode(...b)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', ''), bytes = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const load = (raw, use) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [use]);
// La place de chaque morceau est contrôlée aussi : un serveur ne peut pas en échanger deux.
export async function lock(key, data, place) { const iv = crypto.getRandomValues(new Uint8Array(12)); return new Blob([iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(place) }, key, data)]); }
export const unlock = (key, d, place) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12), additionalData: te.encode(place) }, key, d.slice(12));
export async function call(path, o) { const r = await fetch(path, o); if (r.ok) return r; const a = await r.json().catch(() => ({})); throw Object.assign(new Error(a.error || 'Pas de réponse du serveur.'), { status: r.status }); }
const ask = (path, o) => call('api/envoi' + path, o);
export const newToken = () => text(crypto.getRandomValues(new Uint8Array(18)));
const several = async (list, n, f) => { const l = [...list]; await Promise.all(Array.from({ length: n }, async () => { while (l.length) await f(l.shift()); })); };
// Envoie les fichiers. tick(part faite, 0 à 1) ; s'il lève une erreur, tout s'arrête et ce qui est parti est effacé. duel : le code d'un défi photo (defi.js), dont on reprend la clé.
export async function makeLink(files, tick = () => {}, duel) {
  const raw = duel ? bytes(duel.slice(16)) : crypto.getRandomValues(new Uint8Array(16)), key = await load(raw, 'encrypt'), list = te.encode(JSON.stringify({ files: files.map(f => ({ name: f.name, size: f.size })) })), sizes = [list.length, ...files.map(f => f.size)].map(n => n + 28), all = sizes.reduce((a, b) => a + b, 0);
  const { id, token, until } = await (await ask('', { method: 'POST', body: JSON.stringify({ sizes, defi: duel?.slice(0, 16) }) })).json(); let done = 0, failed = null;
  const put = async i => {
    if (failed) return; try { tick(done / all); const body = await lock(key, i ? await files[i - 1].arrayBuffer() : list, id + '/' + i), go = () => ask(`/${id}/${i}`, { method: 'PUT', headers: { 'x-jeton': token }, body }); await go().catch(err => { if (err.status && err.status < 500) throw err; return go(); }); done += sizes[i]; tick(done / all); } catch (err) { failed ??= err; }
  };
  await several(files.map((_, i) => i + 1), 3, put); await put(0); // la liste en dernier : le lien n'existe qu'une fois tout arrivé
  if (failed) { await dropLink(id, token).catch(() => {}); throw failed; } // si l'effacement rate aussi, personne n'a la clé et tout part après 8 jours
  return { url: new URL('envoi', location.href).href + '#' + id + text(raw), id, token, until, n: files.length };
}
export const dropLink = (id, token) => ask('/' + id, { method: 'DELETE', headers: { 'x-jeton': token } });
export async function openLink(code) {
  if (!/^[\w-]{38}$/.test(code)) throw new Error('gone'); const id = code.slice(0, 16), key = await load(bytes(code.slice(16)), 'decrypt');
  const part = async i => { const r = await ask(`/${id}/${i}`); return { data: await unlock(key, new Uint8Array(await r.arrayBuffer()), id + '/' + i), until: +r.headers.get('x-jusqua') }; };
  const { data, until } = await part(0), { files } = JSON.parse(new TextDecoder().decode(data)); return { id, until, files, get: async i => (await part(i + 1)).data };
}
