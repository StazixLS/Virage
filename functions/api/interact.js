// POST /api/interact : bouton « Supprimer » des messages privés du bot, avec une confirmation (même logique que GlassDock et ClaudePing).
// À régler sur Pages : DISCORD_PUBLIC_KEY (Informations générales de l'application Discord) et DISCORD_USER_ID.
// Puis, chez Discord, « URL du point de terminaison des interactions » : https://<site>/api/interact
const hex = s => Uint8Array.from(s.match(/../g).map(h => parseInt(h, 16))), json = o => Response.json(o);
export const trash = () => [{ type: 1, components: [{ type: 2, style: 4, label: 'Supprimer', emoji: { name: '🗑️' }, custom_id: 'del' }] }];
export async function onRequestPost({ request, env, waitUntil }) {
  if (!env.DISCORD_PUBLIC_KEY) return new Response('non configuré', { status: 503 });
  const sig = request.headers.get('x-signature-ed25519'), at = request.headers.get('x-signature-timestamp'), body = await request.text(); let ok = false;
  try { const key = await crypto.subtle.importKey('raw', hex(env.DISCORD_PUBLIC_KEY.trim()), { name: 'Ed25519' }, false, ['verify']); ok = !!(sig && at) && await crypto.subtle.verify('Ed25519', key, hex(sig), new TextEncoder().encode(at + body)); } catch { /* signature ou clé illisible : refusé */ }
  if (!ok) return new Response('signature invalide', { status: 401 });
  let i; try { i = JSON.parse(body); } catch { return new Response('format invalide', { status: 400 }); }
  if (i.type === 1) return json({ type: 1 }); // Discord vérifie que l'adresse répond
  const id = i.type === 3 && i.data?.custom_id; if (!['del', 'del_yes', 'del_no'].includes(id)) return json({ type: 6 });
  if (!env.DISCORD_USER_ID || (i.user ?? i.member?.user)?.id !== env.DISCORD_USER_ID.trim()) return json({ type: 4, data: { content: 'Action réservée.', flags: 64 } });
  if (id === 'del') return json({ type: 7, data: { components: [{ type: 1, components: [{ type: 2, style: 4, label: 'Confirmer la suppression', custom_id: 'del_yes' }, { type: 2, style: 2, label: 'Annuler', custom_id: 'del_no' }] }] } }); // type 7 : ne change que les boutons
  if (id === 'del_no') return json({ type: 7, data: { components: trash() } });
  // Le jeton du clic ne marche qu'une fois la réponse partie : on supprime juste après.
  waitUntil(new Promise(r => setTimeout(r, 800)).then(() => fetch(`https://discord.com/api/v10/webhooks/${i.application_id}/${i.token}/messages/@original`, { method: 'DELETE' })).then(r => { if (!r.ok) console.error('suppression', r.status); }).catch(err => console.error('suppression', err?.message)));
  return json({ type: 6 });
}
