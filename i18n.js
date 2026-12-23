// Langue de l'interface. Les textes du code sont en français et servent de clé ; lang/<langue>.js donne la traduction.
// Traduire au moment d'afficher seulement : les noms rangés dans les projets et les préférences restent en français.
export const LANGS = { fr: 'Français', en: 'English' };
const page = typeof document !== 'undefined'; let saved; try { saved = page && JSON.parse(localStorage.getItem('lang')); } catch { /* stockage bloqué */ }
// Sans choix : la première langue du navigateur que l'on connaît, sinon l'anglais.
export const lang = !page ? 'fr' : Object.hasOwn(LANGS, saved ?? '') ? saved : [...navigator.languages ?? [navigator.language]].map(q => q.slice(0, 2).toLowerCase()).find(q => Object.hasOwn(LANGS, q)) ?? 'en';
let words = {}; if (lang !== 'fr') try { words = (await import(`./lang/${lang}.js`)).default; } catch (err) { console.warn(err); }
const plain = s => s.replace(/\|.*$/, ''); // « Annuler|geste » : même mot, deux sens
export const t = s => (typeof s === 'string' ? (Object.hasOwn(words, s) ? words[s] : /\|[a-z]+$/.test(s) ? plain(s) : s) : s);
// tr`Exporter en ${nom}` : la clé est « Exporter en {0} ». Une valeur n'est jamais traduite toute seule.
export const tr = (q, ...v) => { const k = q.reduce((a, s, i) => a + (i ? `{${i - 1}}` : '') + s, ''); return t(k).replace(/\{(\d)\}/g, (_, i) => v[i]); };
export const raw = s => Object(String(s)); // texte de l'utilisateur : affiché tel quel, jamais traduit
if (page) {
  document.documentElement.lang = lang;
  if (lang !== 'fr') { // page déjà écrite en français
    const walk = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT); for (let n; (n = walk.nextNode());) { const s = n.nodeValue.trim(); if (s && !/SCRIPT|STYLE/.test(n.parentNode.nodeName)) n.nodeValue = n.nodeValue.replace(s, () => t(s)); }
    for (const n of document.querySelectorAll('[title], [aria-label], [placeholder], .links a, meta[name=description]')) for (const a of ['title', 'aria-label', 'placeholder', 'content', 'href']) if (n.hasAttribute(a)) n.setAttribute(a, t(n.getAttribute(a)));
  }
}
