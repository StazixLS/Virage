// POST /api/stats : les compteurs du tableau de bord (tableau.html), pour qui connaît la clé STATS_KEY (secret, 12 caractères au moins).
// La clé tapée donne un cookie que les scripts de la page ne peuvent pas lire. POST et pas GET : sw.js garde une copie des GET.
import { tooMany } from './report.js';
const NAME = '__Host-tableau', hash = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const cookie = (v, age) => `${NAME}=${v}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
// Ajoute 1 à chaque compteur du jour (UTC). Ne lève jamais d'erreur : une panne ici ne doit pas empêcher un bug d'arriver.
export async function count(env, ...rows) {
  try { const day = new Date().toISOString().slice(0, 10), q = env.STATS.prepare('INSERT INTO counts (day, what, value, n) VALUES (?, ?, ?, 1) ON CONFLICT (day, what, value) DO UPDATE SET n = n + 1'); await env.STATS.batch(rows.map(([what, value = '']) => q.bind(day, what, value))); return true; }
  catch (err) { console.error('stats', err?.message); return false; }
}
export async function onRequestPost({ request, env }) {
  const json = (o, status = 200, set) => Response.json(o, { status, headers: { 'cache-control': 'no-store', ...(set ? { 'set-cookie': set } : {}) } }), key = String(env.STATS_KEY ?? '').trim();
  if (!env.STATS || key.length < 12) return json({ error: key ? 'La clé STATS_KEY est trop courte : 12 caractères au moins.' : "Le tableau de bord n'a pas encore de clé." }, 503);
  const b = await request.text().then(t => JSON.parse(t.slice(0, 500))).catch(() => null) ?? {}, ip = request.headers.get('cf-connecting-ip') || 'x'; if (b.out) return json({ ok: true }, 200, cookie('', 0));
  const had = new RegExp(`(?:^|; )${NAME}=([0-9a-f]{64})`).exec(request.headers.get('cookie') ?? '')?.[1], given = typeof b.key === 'string' && b.key ? await hash('tableau:' + b.key.trim()) : had; if (!given) return json({ error: '' }, 401);
  // Dix erreurs par heure, cookie inventé compris. Passé ce nombre, même la bonne clé attend : sinon on pourrait continuer à deviner.
  if (await tooMany(ip, 'cle', 10, 3600, 0)) return json({ error: "Trop d'essais. Réessaie dans une heure." }, 429);
  const good = await hash('tableau:' + key); if (await hash(given + good) !== await hash(good + good)) { await tooMany(ip, 'cle', 10, 3600); return json({ error: b.key ? 'Ce n\'est pas la bonne clé.' : '' }, 401, cookie('', 0)); }
  const from = new Date(Date.now() - 366 * 864e5).toISOString().slice(0, 10), { results } = await env.STATS.prepare('SELECT day, what, value, n FROM counts WHERE day >= ? ORDER BY day').bind(from).all();
  return json({ today: new Date().toISOString().slice(0, 10), rows: results }, 200, cookie(good, 90 * 86400));
}
