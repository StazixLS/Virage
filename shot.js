// Redessine la page dans une image, pour les téléphones, où un site n'a pas le droit de capturer l'écran.
// On copie la page, on remplace ce qu'une copie perd (dessins, images, défilement, fenêtres ouvertes), puis le navigateur la peint comme un SVG.
// shortcut: c'est une copie fidèle, pas l'écran lui-même : un défaut d'affichage propre au téléphone peut ne pas s'y voir. D'où « Une image », pour joindre une vraie capture.
const px = v => v + 'px', shut = 'script, link, iframe, dialog:not([open]), #shootBar';
let sheet = null;
async function styles() { // la police est glissée dans la feuille : une image n'a pas le droit d'aller la chercher
  if (sheet) return sheet; const href = document.querySelector('link[rel=stylesheet]').href; let css = await (await fetch(href)).text();
  for (const [all, url] of [...css.matchAll(/url\((fonts\/[^)]+)\)/g)]) { const b = await (await fetch(new URL(url, href))).blob(); css = css.replace(all, `url(${await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); })})`); }
  return sheet = css.replace(/\((?:any-)?(?:pointer|hover)\s*:\s*\w+\)/g, q => (matchMedia(q).matches ? '(min-width: 0px)' : '(max-width: 0px)')); // une image ne sait pas si on est au doigt ou à la souris
}
export async function paintPage(redraw) {
  const css = await styles(), W = innerWidth, H = innerHeight, scale = Math.min(devicePixelRatio || 1, 1400 / Math.max(W, H)), root = document.documentElement;
  redraw(); // la photo n'est lisible que juste après avoir été dessinée : tout ce qui suit se fait d'un trait, sans attendre
  const copy = root.cloneNode(true), from = [...root.querySelectorAll('*')], to = [...copy.querySelectorAll('*')]; let level = 1000;
  const grab = (src, w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale)); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c.toDataURL(); };
  from.forEach((n, i) => {
    const m = to[i], tag = n.localName; if (n.scrollTop || n.scrollLeft) for (const k of n.children) if (getComputedStyle(k).position !== 'sticky') to[from.indexOf(k)].style.translate = `${px(-n.scrollLeft)} ${px(-n.scrollTop)}`;
    if (['canvas', 'video', 'img'].includes(tag)) { if (!n.offsetWidth || !n.offsetHeight) return; const s = getComputedStyle(n); let url; try { url = grab(n, n.offsetWidth, n.offsetHeight); } catch { return; } if (tag === 'img') m.src = url; else Object.assign(m.style, { display: 'block', width: s.width, height: s.height, backgroundColor: s.backgroundColor, backgroundImage: s.backgroundImage === 'none' ? `url(${url})` : `url(${url}), ${s.backgroundImage}`, backgroundPosition: '0 0, ' + s.backgroundPosition, backgroundSize: '100% 100%, ' + s.backgroundSize, backgroundRepeat: 'no-repeat, ' + s.backgroundRepeat }); }
    else if (tag === 'input') { m.setAttribute('value', n.value); m.toggleAttribute('checked', n.checked); } else if (tag === 'textarea') m.textContent = n.value; else if (tag === 'option') m.toggleAttribute('selected', n.selected);
    const modal = tag === 'dialog' && n.open; let pop = false; try { pop = n.matches(':popover-open'); } catch { /* vieux navigateur */ }
    if (modal || pop) { const r = n.getBoundingClientRect(), s = getComputedStyle(n); m.removeAttribute('popover'); Object.assign(m.style, { position: 'fixed', inset: 'auto', left: px(r.left), top: px(r.top), width: px(r.width), height: px(r.height), maxWidth: 'none', maxHeight: 'none', margin: 0, transform: 'none', translate: 'none', opacity: s.opacity, display: s.display, zIndex: level += 2 }); if (modal) { const veil = document.createElement('div'); veil.setAttribute('style', `position:fixed;inset:0;z-index:${level - 1};background:${getComputedStyle(n, '::backdrop').backgroundColor}`); m.before(veil); } }
  });
  for (const n of copy.querySelectorAll(shut)) n.remove(); const st = document.createElement('style'); st.textContent = css + '*,*::before,*::after{animation:none!important;transition:none!important;scrollbar-width:none!important}'; copy.querySelector('head').replaceChildren(st);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), box = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject'); for (const a of root.attributes) svg.setAttribute(a.name, a.value); // :root, c'est le SVG : il porte le thème
  for (const n of [svg, box]) { n.setAttribute('width', W); n.setAttribute('height', H); } svg.append(box); box.append(copy);
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg)); await img.decode(); await new Promise(ok => setTimeout(ok, 150)); // Safari : les images de la copie arrivent un peu après
  const c = document.createElement('canvas'); c.width = Math.round(W * scale); c.height = Math.round(H * scale); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); c.toDataURL(); return c; // toDataURL : lève tout de suite si le navigateur refuse
}

// Secousse : quatre à-coups francs, chacun dans l'autre sens que le précédent, en une seconde et demie. Marcher ou poser le téléphone n'en fait pas autant.
export function shaker(fire) {
  let last = null, jolts = [], quiet = 0;
  return (x, y, z, t) => {
    if (Math.hypot(x, y, z) < 14 || t < quiet) return; if (last && x * last[0] + y * last[1] + z * last[2] >= 0) return; last = [x, y, z]; jolts = [...jolts.filter(q => t - q < 1500), t];
    if (jolts.length >= 4) { jolts = []; last = null; quiet = t + 3000; fire(); }
  };
}
