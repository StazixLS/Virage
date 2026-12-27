// Liens de partage : des photos déjà chiffrées par l'app (envoi.js), gardées 7 jours. La clé est dans le lien, après le #, donc elle n'arrive jamais ici.
// POST /api/envoi : ouvre un envoi. PUT, GET /api/envoi/<id>/<n> : dépose ou lit un morceau (0 : la liste, 1 et plus : les photos). DELETE /api/envoi/<id> : efface tout.
import { tooMany } from '../report.js';
import { count } from '../stats.js';
export const DAY = 864e5, MAX = 30; // MAX : retouches par défi photo
const DAYS = 7, ESSAI = 8e6, PARTS = 51, PART = 95e6, TOTAL = 200e6, ROOM = 5e9; // ROOM : place prise par tous les envois. Cloudflare offre 10 Go, à partager avec tes autres projets.
export const hash = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const text = (bytes, to = btoa(String.fromCharCode(...bytes))) => to.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export const json = (o, status = 200) => Response.json(o, { status, headers: { 'cache-control': 'no-store' } });
// Où en est un défi (../defi) : 0 retouches, 1 vote, 2 résultat. Si son auteur l'oublie, le vote s'ouvre seul deux jours avant la fin, et le résultat un jour avant.
export const stepOf = (d, now) => Math.max(d.etape, d.until - now < DAY ? 2 : d.until - now < 2 * DAY ? 1 : 0);
async function handle({ request, env, params, waitUntil }) {
  if (!env.STATS || !env.ENVOIS) return json({ error: 'Les liens ne sont pas activés sur ce site.' }, 503);
  const path = params.path ?? [], [id, n] = path, method = request.method, ip = request.headers.get('cf-connecting-ip') || 'x', now = Date.now();
  if (method === 'POST' && !path.length) {
    const { sizes, defi } = await request.text().then(t => JSON.parse(t.slice(0, 2000))).catch(() => null) ?? {};
    if (!Array.isArray(sizes) || sizes.length < 2 || !sizes.every(v => Number.isInteger(v) && v > 28)) return json({ error: 'Format invalide' }, 400);
    const bytes = sizes.reduce((a, b) => a + b, 0); if (sizes.length > PARTS || sizes[0] > 1e5 || Math.max(...sizes) > PART || bytes > TOTAL) return json({ error: 'Trop lourd pour un lien : 50 photos et 200 Mo au plus. Choisis « Envoyer » ou « Alléger ».' }, 413);
    const duel = defi === undefined ? null : await env.STATS.prepare('SELECT d.etape, e.until FROM defis d JOIN envois e ON e.id = d.id WHERE d.id = ? AND e.until > ?').bind(String(defi), now).first(); // une retouche pour un défi : petite, et effacée en même temps que lui
    if (defi !== undefined) { if (!duel) return json({ error: 'gone' }, 404); if (stepOf(duel, now)) return json({ error: 'Le vote a commencé : trop tard pour envoyer une retouche.' }, 409); if (sizes.length !== 2 || bytes > ESSAI) return json({ error: 'Trop lourd pour un défi.' }, 413); if (await tooMany(ip, 'essais', 40, 86400)) return json({ error: 'Trop de retouches envoyées aujourd\'hui. Réessaie demain.' }, 429); }
    else if (await tooMany(ip, 'envois', 5, 86400)) return json({ error: 'Cinq liens par jour au plus. Réessaie demain, ou passe par SwissTransfer.' }, 429);
    await env.STATS.prepare('DELETE FROM envois WHERE until < ?').bind(now).run(); const { n: used } = await env.STATS.prepare('SELECT COALESCE(SUM(bytes), 0) AS n FROM envois').first();
    if (used + bytes > ROOM) return json({ error: "Plus de place pour l'instant. Réessaie demain, ou passe par SwissTransfer." }, 507);
    const id = text(crypto.getRandomValues(new Uint8Array(12))), token = text(crypto.getRandomValues(new Uint8Array(18))), until = duel?.until ?? now + DAYS * DAY;
    await env.STATS.prepare('INSERT INTO envois (id, token, sizes, bytes, until) VALUES (?, ?, ?, ?, ?)').bind(id, await hash(token), JSON.stringify(sizes), bytes, until).run(); waitUntil?.(count(env, ['lien'])); return json({ id, token, until });
  }
  if (!/^[\w-]{16}$/.test(id ?? '') || path.length > 2 || (n !== undefined && !/^\d{1,2}$/.test(n))) return json({ error: 'Adresse invalide' }, 404);
  if (await tooMany(ip, 'morceaux', 3000, 3600)) return json({ error: 'Trop de demandes. Réessaie dans une heure.' }, 429);
  const row = await env.STATS.prepare('SELECT token, sizes, until FROM envois WHERE id = ? AND until > ?').bind(id, now).first(); if (!row) return json({ error: 'gone' }, 404);
  const sizes = JSON.parse(row.sizes), size = sizes[+n], mine = async () => await hash(await hash(request.headers.get('x-jeton') ?? '')) === await hash(row.token);
  if (method === 'GET' && size) { const o = await env.ENVOIS.get(`${id}/${+n}`); return o ? new Response(o.body, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(size), 'cache-control': 'no-store', 'x-jusqua': String(row.until) } }) : json({ error: 'gone' }, 404); }
  if (method === 'PUT' && size) { if (!await mine()) return json({ error: 'Refusé' }, 403); if (+request.headers.get('content-length') !== size) return json({ error: 'Taille inattendue' }, 400); await env.ENVOIS.put(`${id}/${+n}`, request.body); return json({ ok: true }); }
  if (method === 'DELETE' && n === undefined) { if (!await mine()) return json({ error: 'Refusé' }, 403); await env.ENVOIS.delete(sizes.map((_, i) => `${id}/${i}`)); await env.STATS.prepare('DELETE FROM envois WHERE id = ?').bind(id).run(); return json({ ok: true }); }
  return json({ error: 'Demande inconnue' }, 405);
}
export const onRequest = ctx => handle({ request: ctx.request, env: ctx.env, params: ctx.params, waitUntil: ctx.waitUntil && (p => ctx.waitUntil(p)) }).catch(err => { console.error('envoi', err?.message); return json({ error: 'Erreur du serveur' }, 500); });
