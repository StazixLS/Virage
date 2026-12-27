// POST /api/report : reçoit une note, un bug ou une idée et la poste sur Discord. Tourne sur Cloudflare Pages, à côté du site.
// À régler dans Pages > Settings > Variables, en secret : DISCORD_WEBHOOK (un salon), ou DISCORD_BOT_TOKEN + DISCORD_USER_ID (message privé).
// ALLOW_ORIGIN (facultatif) : adresse du site s'il est hébergé ailleurs, par exemple https://moi.github.io
import { trash } from './interact.js';
import { count } from './stats.js';
import { seal, unseal } from '../../site/vbug.js';
const MAX = 6 * 1024 * 1024, KINDS = { note: ['⭐ Note', 0xf2c14b], bug: ['🐞 Bug', 0xff5c6c], idea: ['💡 Idée', 0x6e8bff] };
const clip = (v, n) => String(v ?? '').replace(/@(everyone|here)/gi, '@\u200b$1').replace(/<@/g, '<\u200b@').slice(0, n);
const flat = v => Object.fromEntries(Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {}).slice(0, 120).map(([k, x]) => [clip(k, 30), typeof x === 'number' || typeof x === 'boolean' ? x : clip(typeof x === 'object' ? JSON.stringify(x) : x, 1500)]));
async function readBody(req) { // lu par morceaux : la taille annoncée peut manquer ou mentir
  const r = req.body?.getReader(); if (!r) return new Uint8Array(); const parts = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > MAX) { await r.cancel().catch(() => {}); return null; } parts.push(value); }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
// shortcut: envois limités par adresse, comptés dans le cache d'un seul centre de données. Passer à un KV si quelqu'un en abuse.
export async function tooMany(ip, what, max, secs, add = 1) { // add = 0 : regarde sans compter
  if (typeof caches === 'undefined' || !caches.default) return false; const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip)))].slice(0, 8).join('-'), key = new Request('https://limite.virage.invalid/' + what + '/' + h), r = await caches.default.match(key), n = r ? +(await r.text()) || 0 : 0;
  if (n >= max) return true; if (add) await caches.default.put(key, new Response(String(n + 1), { headers: { 'cache-control': 'max-age=' + secs } })); return false;
}
async function handle(ctx, json) {
  const { request, env } = ctx;
  const dm = env.DISCORD_BOT_TOKEN && env.DISCORD_USER_ID; if (!dm && !env.DISCORD_WEBHOOK) return json({ ok: false, error: 'Retours non configurés' }, 503);
  if (+request.headers.get('content-length') > MAX) return json({ ok: false, error: 'Trop gros' }, 413); const raw = await readBody(request); if (raw === null) return json({ ok: false, error: 'Trop gros' }, 413);
  let b, sealed = false; try { ({ data: b, sealed } = await unseal(raw)); } catch (err) { if (err.message === 'modifié') return json({ ok: false, error: 'Rapport modifié : refusé' }, 400); /* le reste est traité juste après */ } if (!b || typeof b !== 'object' || !Object.hasOwn(KINDS, b.kind ?? '')) return json({ ok: false, error: 'Format invalide' }, 400);
  if (b.website) return json({ ok: true }); // piège à robots
  const message = clip(b.message, 3000).trim(), stars = Number.isInteger(b.stars) && b.stars >= 1 && b.stars <= 5 ? b.stars : 0; if (message.length < 5 || (b.kind === 'note' && !stars)) return json({ ok: false, error: 'Message trop court' }, 400);
  // Avec un code bêta (BETA_CODES, séparés par des virgules) : 40 envois par heure. Sans : 5 par heure, dont 2 idées et 3 bugs par jour, et 1 note par semaine. Un code faux compte comme un envoi, pour qu'on ne puisse pas en essayer des milliers.
  const ip = request.headers.get('cf-connecting-ip') || 'x', code = clip(b.beta, 80).trim(), tester = !!code && String(env.BETA_CODES ?? '').split(',').map(q => q.trim()).includes(code);
  if (await tooMany(ip, tester ? 'beta' : 'tous', tester ? 40 : 5, 3600)) return json({ ok: false, error: 'Trop de messages en une heure. Réessaie plus tard.' }, 429);
  if (code && !tester) return json({ ok: false, error: "Ce code bêta n'est pas valable. Corrige-le ou efface-le." }, 403);
  if (b.kind === 'idea' && !tester && await tooMany(ip, 'idees', 2, 86400)) return json({ ok: false, error: "Trop d'idées pour aujourd'hui. Réessaie demain, ou entre ton code bêta." }, 429);
  if (b.kind === 'bug' && !tester && await tooMany(ip, 'bugs', 3, 86400)) return json({ ok: false, error: "Trop de bugs pour aujourd'hui. Réessaie demain, ou entre ton code bêta." }, 429);
  if (b.kind === 'note' && !tester && await tooMany(ip, 'notes', 1, 604800)) return json({ ok: false, error: 'Tu as déjà noté Virage cette semaine. Merci !' }, 429);
  const id = /^[0-9a-f]{6}$/.test(b.id) ? b.id : crypto.randomUUID().slice(0, 6), sys = flat(b.system), fields = [['Version', sys.version], ['Onglet', sys.onglet], ['Écran', sys.ecran], ['Contact', b.contact], ['Appareil', sys.appareil]].filter(q => q[1]).map(([name, v]) => ({ name, value: clip(v, 200), inline: name !== 'Appareil' }));
  fields.push({ name: 'Authenticité', value: sealed ? '✅ Authentique' : "⚠️ Suspect : envoyé sans la protection de l'app (vieille version, ou fait à la main)", inline: false });
  if (sys.erreurs) fields.push({ name: 'Erreurs', value: '```\n' + clip(sys.erreurs, 900).replaceAll('```', "'''") + '\n```' });
  const embed = { title: KINDS[b.kind][0] + (stars ? ' ' + '★'.repeat(stars) + '☆'.repeat(5 - stars) : ''), description: message || undefined, color: KINDS[b.kind][1], fields, footer: { text: 'Virage, ' + id + (tester ? ', bêta-testeur' : '') }, timestamp: new Date().toISOString() }, form = new FormData();
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(b.screenshot ?? ''); if (m && b.kind === 'bug') fields.push({ name: 'Capture', value: 'Dans le fichier .vbug', inline: false }); else if (m) { const name = 'capture.' + m[1].replace('jpeg', 'jpg'); form.append('files[0]', new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: 'image/' + m[1] }), name); embed.image = { url: 'attachment://' + name }; }
  if (b.kind === 'bug') form.append('files[1]', new Blob([await seal({ virage: 1, kind: 'bug', ...(sealed ? {} : { suspect: true }), id, at: clip(b.at, 40), message, contact: clip(b.contact, 100), system: sys, edit: flat(b.edit), ...(m ? { screenshot: b.screenshot } : {}) })], { type: 'application/x-virage-bug' }), `bug-${id}.vbug`); // se rouvre dans Virage
  const payload = { username: 'Virage', allowed_mentions: { parse: [] }, embeds: [embed] }; let to = env.DISCORD_WEBHOOK, headers = {};
  if (dm) { if (env.DISCORD_PUBLIC_KEY) payload.components = trash(); headers = { authorization: 'Bot ' + env.DISCORD_BOT_TOKEN.trim(), 'user-agent': 'DiscordBot (https://example.com, 1.0)' }; delete payload.username; const r = await fetch('https://discord.com/api/v10/users/@me/channels', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ recipient_id: env.DISCORD_USER_ID.trim() }) }); if (!r.ok) return json({ ok: false, error: 'Discord ne répond pas' }, 502); to = `https://discord.com/api/v10/channels/${(await r.json()).id}/messages`; }
  form.append('payload_json', JSON.stringify(payload)); const r = await fetch(to, { method: 'POST', headers, body: form }); if (!r.ok) { console.error('discord', r.status); return json({ ok: false, error: 'Discord ne répond pas' }, 502); }
  if (env.STATS) ctx.waitUntil?.(count(env, [b.kind], ...(stars ? [['etoiles', String(stars)]] : []))); return json({ ok: true });
}
const cors = env => (env.ALLOW_ORIGIN ? { 'access-control-allow-origin': env.ALLOW_ORIGIN, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST', vary: 'Origin' } : {});
export const onRequestOptions = ({ env }) => new Response(null, { status: 204, headers: cors(env) });
export async function onRequestPost(ctx) {
  const json = (o, status = 200) => Response.json(o, { status, headers: { ...cors(ctx.env), 'x-version': String(ctx.env.CF_PAGES_COMMIT_SHA ?? '').slice(0, 7) } }); // x-version : pour vérifier ce qui tourne vraiment après une publication
  try { return await handle(ctx, json); } catch (err) { console.error('report', err?.message); return json({ ok: false, error: 'Erreur du serveur' }, 500); }
}
