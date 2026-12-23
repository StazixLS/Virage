// Fichier .vbug : « VBUG01 », 12 octets tirés au hasard, puis le rapport chiffré et contrôlé (AES-256-GCM). Partagé par l'app et functions/api/report.js.
// shortcut: la clé est dans l'app, donc un expert peut la retrouver. Ça arrête la retouche à la main, pas un faussaire décidé ; pour aller plus loin, il faudrait des comptes.
const MAGIC = new TextEncoder().encode('VBUG01'), HEAD = MAGIC.length + 12;
const key = async () => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode('virage-vbug-7f0c2e94b1')), 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function seal(o) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), d = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: MAGIC }, await key(), new TextEncoder().encode(JSON.stringify(o)))), out = new Uint8Array(HEAD + d.length);
  out.set(MAGIC); out.set(iv, MAGIC.length); out.set(d, HEAD); return out;
}
// Rend { data, sealed }. sealed vaut false pour un fichier en clair (ancienne version, ou fait à la main). Lève « modifié » au moindre octet changé.
export async function unseal(bytes) {
  if (!MAGIC.every((v, i) => bytes[i] === v)) return { data: JSON.parse(new TextDecoder().decode(bytes)), sealed: false };
  let d; try { d = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(MAGIC.length, HEAD), additionalData: MAGIC }, await key(), bytes.slice(HEAD)); } catch { throw new Error('modifié'); }
  return { data: JSON.parse(new TextDecoder().decode(d)), sealed: true };
}
