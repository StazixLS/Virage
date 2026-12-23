// POST /api/ping : « cet appareil a ouvert Virage aujourd'hui ». L'app l'envoie une fois par jour au plus, sans rien qui permette de reconnaître l'appareil.
import { tooMany } from './report.js';
import { count } from './stats.js';
const OS = ['android', 'ios', 'windows', 'mac', 'linux', 'autre'], MODE = ['appli', 'site'];
export async function onRequestPost({ request, env }) {
  const end = status => new Response(null, { status }); if (!env.STATS) return end(503);
  if (+request.headers.get('content-length') > 300) return end(413); const b = await request.text().then(t => JSON.parse(t.slice(0, 300))).catch(() => null);
  if (!OS.includes(b?.os) || !MODE.includes(b.mode)) return end(400);
  if (await tooMany(request.headers.get('cf-connecting-ip') || 'x', 'ouvertures', 60, 3600)) return end(429); // large : un opérateur mobile ou une école partage une seule adresse
  return end(await count(env, ['ouverture'], ['os', b.os], ['mode', b.mode], ...(b.month === true ? [['mois']] : []), ...(b.first === true ? [['nouveau']] : [])) ? 204 : 503);
}
