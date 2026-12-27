// Défi photo : ce que partagent l'app et la page defi.html. Les images passent par envoi.js, chiffrées avec la clé du lien.
import { call, dropLink, makeLink, newToken } from './envoi.js';
const KEY = 'defis', ask = (code, path, o = {}, d = {}) => call('api/defi/' + code.slice(0, 16) + path, { ...o, headers: { ...(d.who ? { 'x-qui': d.who } : {}), ...o.headers } });
// Les défis connus de cet appareil : { code, title, until, key (la photo de départ dans l'app), who, token (si on l'a créé) }.
export const mine = () => { try { return (JSON.parse(localStorage.getItem(KEY)) ?? []).filter(d => d.until > Date.now()); } catch { return []; } };
export const forget = code => localStorage.setItem(KEY, JSON.stringify(mine().filter(d => d.code !== code)));
export function keep(d) { const old = mine().find(q => q.code === d.code), full = { who: newToken(), ...old, ...d }; localStorage.setItem(KEY, JSON.stringify([...mine().filter(q => q.code !== d.code), full])); return full; }
// Le nom du fichier porte le titre du défi, ou le pseudo : il part chiffré avec le reste.
const named = (file, name) => new File([file], name + '.jpg', { type: 'image/jpeg' }); export const nameOf = box => String(box.files[0].name).replace(/\.jpg$/, '').replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 60) || '?';
export async function start(file, title, tick) {
  const q = await makeLink([named(file, title)], tick); try { await call('api/defi', { method: 'POST', headers: { 'x-jeton': q.token }, body: JSON.stringify({ envoi: q.id }) }); } catch (err) { await dropLink(q.id, q.token).catch(() => {}); throw err; }
  const code = q.url.split('#')[1]; return { ...keep({ code, title, until: q.until, token: q.token }), url: new URL('defi', location.href).href + '#' + code };
}
export async function enter(d, file, name, tick) {
  const q = await makeLink([named(file, name)], tick, d.code); try { await ask(d.code, '/essai', { method: 'POST', headers: { 'x-jeton': q.token }, body: JSON.stringify({ envoi: q.id }) }, d); } catch (err) { await dropLink(q.id, q.token).catch(() => {}); throw err; }
  keep({ code: d.code, essai: { id: q.id, token: q.token } });
}
export const status = async d => (await ask(d.code, '', {}, d)).json();
export const vote = (d, envoi) => ask(d.code, '/vote', { method: 'POST', body: JSON.stringify({ envoi }) }, d);
export const next = (d, etape) => ask(d.code, '/etape', { method: 'POST', headers: { 'x-jeton': d.token }, body: JSON.stringify({ etape }) });
export const drop = d => ask(d.code, '', { method: 'DELETE', headers: { 'x-jeton': d.token } });
