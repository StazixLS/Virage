// Défi photo : une image de départ, des retouches, un vote. Chaque image est un envoi chiffré (../envoi), toutes avec la clé du lien, qui n'arrive jamais ici.
// POST /api/defi {envoi} : change un envoi en défi. GET /api/defi/<id> : où il en est. POST /api/defi/<id>/essai, vote {envoi}, ou etape {etape} : participer, voter, passer à la suite. DELETE /api/defi/<id> : efface tout.
// Avant la première mise en ligne, crée les trois tables : wrangler d1 execute virage-stats --remote --file stats.sql
import { tooMany } from '../report.js';
import { json, hash, stepOf, DAY, MAX } from '../envoi/[[path]].js';
const ID = /^[\w-]{16}$/, WHO = /^[\w-]{24}$/;
async function handle({ request, env, params }) {
  if (!env.STATS || !env.ENVOIS) return json({ error: 'Les défis ne sont pas activés sur ce site.' }, 503);
  const [id, what] = params.path ?? [], method = request.method, ip = request.headers.get('cf-connecting-ip') || 'x', now = Date.now(), sql = (q, ...v) => env.STATS.prepare(q).bind(...v);
  if (await tooMany(ip, 'defis', 3000, 3600)) return json({ error: 'Trop de demandes. Réessaie dans une heure.' }, 429);
  const body = method === 'POST' ? await request.text().then(t => JSON.parse(t.slice(0, 500))).catch(() => null) ?? {} : {}, token = await hash(request.headers.get('x-jeton') ?? ''), envoi = ID.test(body.envoi) ? body.envoi : '';
  if (method === 'POST' && !id) {
    if (!await sql('SELECT id FROM envois WHERE id = ? AND token = ? AND until > ? AND id NOT IN (SELECT envoi FROM essais)', envoi, token, now).first()) return json({ error: 'Refusé' }, 403);
    await env.STATS.batch([sql('DELETE FROM defis WHERE id NOT IN (SELECT id FROM envois)'), sql('DELETE FROM essais WHERE defi NOT IN (SELECT id FROM defis)'), sql('DELETE FROM voix WHERE defi NOT IN (SELECT id FROM defis)'), sql('INSERT OR IGNORE INTO defis (id, etape) VALUES (?, 0)', envoi)]); return json({ ok: true });
  }
  const row = ID.test(id ?? '') ? await sql('SELECT e.token, e.until, d.etape FROM defis d JOIN envois e ON e.id = d.id WHERE d.id = ? AND e.until > ?', id, now).first() : null; if (!row) return json({ error: 'gone' }, 404);
  const step = stepOf(row, now), who = WHO.test(request.headers.get('x-qui') ?? '') ? await hash(request.headers.get('x-qui')) : '';
  const list = (await sql('SELECT s.envoi, s.qui, (SELECT COUNT(*) FROM voix v WHERE v.essai = s.envoi) AS n FROM essais s JOIN envois e ON e.id = s.envoi WHERE s.defi = ? ORDER BY s.envoi', id).all()).results; // les numéros sont tirés au sort, donc l'ordre aussi
  if (method === 'GET' && !what) { // les retouches restent cachées jusqu'au vote, et les voix jusqu'au résultat
    const vote = await sql('SELECT essai FROM voix WHERE defi = ? AND qui = ?', id, who).first(), voters = list.reduce((a, q) => a + q.n, 0);
    return json({ step, until: row.until, next: step < 2 ? row.until - (2 - step) * DAY : row.until, count: list.length, voters, mine: who && list.find(q => q.qui === who)?.envoi || null, vote: list.some(q => q.envoi === vote?.essai) ? vote.essai : null, list: step ? list.map(q => ({ id: q.envoi, ...(step > 1 ? { n: q.n } : {}) })) : [] });
  }
  if (method === 'POST' && what === 'essai') {
    if (step) return json({ error: 'Le vote a commencé : trop tard pour envoyer une retouche.' }, 409);
    if (!who || !await sql('SELECT id FROM envois WHERE id = ? AND token = ? AND until = ? AND id != ? AND id NOT IN (SELECT id FROM defis)', envoi, token, row.until, id).first()) return json({ error: 'Refusé' }, 403);
    const old = list.filter(q => q.qui === who && q.envoi !== envoi).map(q => q.envoi); if (list.length - old.length >= MAX) return json({ error: `Ce défi est complet : ${MAX} retouches au plus.` }, 409);
    await env.STATS.batch([sql('INSERT OR IGNORE INTO essais (envoi, defi, qui) VALUES (?, ?, ?)', envoi, id, who), ...old.map(q => sql('DELETE FROM envois WHERE id = ?', q)), ...old.map(q => sql('DELETE FROM essais WHERE envoi = ?', q))]); // une retouche par personne : la nouvelle remplace l'ancienne
    if (old.length) await env.ENVOIS.delete(old.flatMap(q => [q + '/0', q + '/1'])); return json({ ok: true });
  }
  if (method === 'POST' && what === 'vote') { // shortcut: une voix par appareil, sans compte. Qui vide son navigateur peut revoter : demander un compte si un jour il y a quelque chose à gagner.
    const q = list.find(k => k.envoi === envoi); if (step !== 1) return json({ error: "Le vote n'est pas ouvert." }, 409); if (!who || !q) return json({ error: 'Refusé' }, 403);
    if (q.qui === who) return json({ error: 'Tu ne peux pas voter pour ta retouche.' }, 403); if (await tooMany(ip, 'voix', 100, 86400)) return json({ error: 'Trop de votes depuis cette connexion. Réessaie demain.' }, 429);
    await sql('INSERT INTO voix (defi, qui, essai) VALUES (?, ?, ?) ON CONFLICT (defi, qui) DO UPDATE SET essai = excluded.essai', id, who, envoi).run(); return json({ ok: true });
  }
  if (await hash(token) !== await hash(row.token)) return json({ error: 'Refusé' }, 403); // la suite : seulement la personne qui a créé le défi
  if (method === 'POST' && what === 'etape' && (body.etape === 1 || body.etape === 2)) {
    if (body.etape > step + 1 || (body.etape === 1 && list.length < 2)) return json({ error: 'Il faut au moins deux retouches pour voter.' }, 409);
    await sql('UPDATE defis SET etape = MAX(etape, ?) WHERE id = ?', body.etape, id).run(); return json({ ok: true });
  }
  if (method === 'DELETE' && !what) {
    const all = [id, ...list.map(q => q.envoi)], sizes = JSON.parse((await sql('SELECT sizes FROM envois WHERE id = ?', id).first()).sizes); await env.ENVOIS.delete([...sizes.map((_, i) => `${id}/${i}`), ...list.flatMap(q => [q.envoi + '/0', q.envoi + '/1'])]);
    await env.STATS.batch([...all.map(q => sql('DELETE FROM envois WHERE id = ?', q)), sql('DELETE FROM defis WHERE id = ?', id), sql('DELETE FROM essais WHERE defi = ?', id), sql('DELETE FROM voix WHERE defi = ?', id)]); return json({ ok: true });
  }
  return json({ error: 'Demande inconnue' }, 405);
}
export const onRequest = ctx => handle({ request: ctx.request, env: ctx.env, params: ctx.params }).catch(err => { console.error('defi', err?.message); return json({ error: 'Erreur du serveur' }, 500); });
