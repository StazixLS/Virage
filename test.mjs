// node test.mjs
import assert from 'node:assert/strict';
import * as M from './math.js';
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);

// Recadrage : quel que soit l'angle, les coins restent dans l'image.
for (const a of [-45, -10, 0, 3, 45]) for (const r of [0, 1, 2, 3]) for (const f of [0, 1]) for (const ratio of [0, 1, 1.5]) {
  const c0 = { ...M.newCrop(), a, r, f, ratio }, [ow, oh] = M.oriented(c0, 600, 400);
  const c = M.autoCrop(c0, ow, oh), m = M.frameToSrc(c, 600, 400);
  if (ratio) near(c.w * ow / (c.h * oh), ratio);
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const fx = (c.cx + i * c.w / 2) * ow, fy = (c.cy + j * c.h / 2) * oh;
    for (const q of M.apply(m, fx, fy)) assert.ok(q > -1e-9 && q < 1 + 1e-9);
    M.apply(M.frameToCrop(c, 600, 400), fx, fy).forEach((q, k) => near(q, k ? (j + 1) / 2 : (i + 1) / 2));
  }
}
assert.deepEqual(M.cropSize(M.autoCrop(M.newCrop(), 601, 401), 601, 401), [601, 401]);
// Un quart de tour horaire amène le coin bas-gauche en haut à gauche.
M.apply(M.frameToSrc({ ...M.newCrop(), r: 1 }, 600, 400), -200, -300).forEach((q, i) => near(q, [0, 1][i]));
// Glisser hors de l'image s'arrête au bord.
const quart = { ...M.newCrop(), w: .5, h: .5, cx: -.25, cy: -.25 }; let was = 0; // tirer un coin au-delà du bord : la hauteur suit toujours le doigt, sans saut
for (let i = 0; i <= 40; i++) { const q = M.pull(quart, 1, 1, .48 + i % 3 * .05, i * .02, 600, 400); assert.ok(Math.abs(q.h - Math.min(1, .5 + i * .02)) < 1e-6 && q.h >= was - 1e-9); was = q.h; }
const whole = M.pull(quart, 1, 1, 2, 2, 600, 400); for (const [k, v] of [['w', 1], ['h', 1], ['cx', 0], ['cy', 0]]) assert.ok(Math.abs(whole[k] - v) < 1e-6);
const sq = { ...M.autoCrop({ ...M.newCrop(), ratio: 1 }, 600, 400) }, sm = M.pull(sq, 1, 1, -.1, -.1, 600, 400); assert.ok(Math.abs(sm.w * 600 / (sm.h * 400) - 1) < 1e-6 && sm.w < sq.w); // format gardé
let chain = quart; for (let i = 0; i < 60; i++) { const [x, y] = [[1, 1], [-1, -1], [1, -1]][i % 3]; chain = M.pull(chain, x, y, x * (i % 2 ? 1.3 : -.2), y * (i % 5 ? .9 : -.3), 1280, 854); assert.ok(chain.w <= 1 + 1e-12 && chain.h <= 1 + 1e-12 && M.pull(chain, 1, 1, -.02, -.02, 1280, 854).h < chain.h - .019); } // beaucoup de gestes d'affilée : jamais bloqué
const s = M.slide({ ...M.newCrop(), w: .5, h: .5 }, { ...M.newCrop(), w: .5, h: .5, cx: 1 }, 600, 400);
near(s.cx, .25, 1e-3);

// Courbes : identité exacte, passage par les points, monotonie.
M.curveLut([[0, 0], [1, 1]]).forEach((v, i) => near(v, i / 1023));
const l = M.curveLut([[0, 0], [.25, .1], [.3, .8], [1, 1]], 1001);
near(l[250], .1); near(l[300], .8);
for (let i = 1; i < l.length; i++) assert.ok(l[i] >= l[i - 1] - 1e-6);

// La pipette rend bien le pixel gris.
const px = [.4, .3, .25], { temp, tint } = M.wbFromPixel(px), g = M.wbGains(temp, tint).map((x, i) => x * px[i]);
near(g[0], g[1], .003); near(g[1], g[2], .003);
M.wbGains(0, 0).forEach(x => near(x, 1));

// Demi-flottants et gamma.
[[0x3c00, 1], [0x3800, .5], [0xc000, -2], [0x0001, 2 ** -24], [0, 0]].forEach(([b, v]) => assert.equal(M.half(b), v));
for (const v of [0, .002, .2, 1]) near(M.toLinear(M.toGamma(v)), v);

// Auto : éclaircit une photo sombre, assombrit une photo claire.
const ramp = (a, b) => Float32Array.from({ length: 500 }, (_, i) => a + (b - a) * i / 499);
assert.ok(M.autoTone(ramp(0, .3)).exp > .3 && M.autoTone(ramp(.6, 1)).exp < -.2);
// ---------- tools.js ----------
const T = await import('./tools.js');
const image = (w, h, f) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...f(x, y), 255], (y * w + x) * 4); return { data, width: w, height: h }; };
// Horizon penché de 3° (descend vers la droite) : il faut tourner de -3°. Rien à redresser dans du bruit.
for (const a of [-7, -1.5, 0, 3, 8]) {
  const slope = Math.tan(a * Math.PI / 180);
  near(T.horizon(image(300, 200, (x, y) => (y > 90 + (x - 150) * slope ? [40, 60, 80] : [200, 210, 230]))), -a, .16);
  near(T.horizon(image(200, 300, (x, y) => (x > 90 - (y - 150) * slope ? [40, 60, 80] : [200, 210, 230]))), -a, .16);
}
let seed = 1; const noise = () => (seed = seed * 16807 % 2147483647) % 256;
assert.equal(T.horizon(image(300, 200, () => { const v = noise(); return [v, v, v]; })), null);
// Le cadrage garde le sujet et coupe le vide.
const [c1] = T.suggestCrops(image(96, 64, (x, y) => (Math.hypot(x - 66, y - 34) < 9 ? [230, 60, 40] : [120, 125, 130])), 1.5);
assert.ok(c1.w < .95 && c1.x < 57 / 96 && c1.x + c1.w > 75 / 96 && c1.y < 25 / 64 && c1.y + c1.h > 43 / 64, JSON.stringify(c1));
assert.deepEqual(T.palette(image(20, 20, x => (x < 10 ? [255, 0, 0] : [0, 0, 255])), 2), ['#0000ff', '#ff0000']);
// Ambiance : retrouve une image rendue plus claire.
const gray = e => image(16, 16, (x, y) => { const v = Math.min(255, (40 + x * 6 + y * 3) * 2 ** ((e.exp ?? 0) / 2)); return [v, v, v]; });
assert.ok(T.matchMood(gray, T.mood(gray({ exp: 1 }))).exp > .5);
// Lien piégé : clés inconnues, valeurs folles et courbe invalide sont écartées.
const def = { exp: ['', -5, 5], sat: ['', -100, 100] };
assert.deepEqual(T.cleanLook(JSON.parse('{"exp":99,"sat":"x","__proto__":{"a":1},"crop":{},"curve":{"rgb":[[0,0]]}}'), def), { exp: 5 });
const flat = { sat: 0, gsS: 0, gsH: 0, gmS: 0, gmH: 0, ghS: 0, ghH: 0, curve: { rgb: [[0, 0], [1, 1]] } }, half = T.blend(flat, { ...flat, sat: -100, gsH: 200, gsS: 40, curve: { rgb: [[0, .1], [1, 1]] } }, .5);
assert.deepEqual([half.sat, half.gsH, half.gsS], [-50, 200, 20]); near(half.curve.rgb[0][1], .05);
// Dominante : une scène grise bleutée est réchauffée, une scène très colorée reste telle quelle.
const M2 = await import('./math.js'), blue = T.cast(image(20, 20, (x, y) => { const v = 60 + x * 6 + y * 2; return [v * .85, v, Math.min(255, v * 1.15)]; }));
assert.ok(M2.wbFromPixel(blue).temp > 15);
{ const w = M2.wbFromPixel(T.cast(image(40, 40, (x, y) => (y < 14 ? [225, 226, 228] : [86 + x, 100 + x, 50 + x])))); assert.ok(Math.abs(w.tint) < 25 && Math.abs(w.temp) < 30, 'jardin sous ciel gris ' + JSON.stringify(w)); } assert.equal(T.cast(image(20, 20, () => [220, 30, 20])), null);
// ---------- export.js ----------
globalThis.matchMedia ??= () => ({ matches: false });
const X = await import('./export.js');
assert.deepEqual(X.layout(3000, 2000, { size: 1500 }), { W: 1500, H: 1000, TW: 1500, TH: 1000, x: 0, y: 0 });
assert.deepEqual(X.layout(3000, 2000, { size: 1080, frame: 1 }), { W: 1080, H: 720, TW: 1080, TH: 1080, x: 0, y: 180 });
{ const l = [new File(['un'], 'été à la plage.txt'), new File([new Uint8Array(70000).fill(9)], 'b.bin')], { zip } = await import('./zip.js'), z = await zip(l, 'photos.zip'), v = new DataView(await z.arrayBuffer()), { crc32 } = await import('node:zlib'), first = Buffer.byteLength(l[0].name);
  assert.equal(z.name, 'photos.zip'); assert.equal(v.getUint32(14, true), crc32('un')); assert.equal(v.getUint32(z.size - 12 + 2, true) - 0, v.getUint32(z.size - 10, true)); assert.equal(v.getUint32(v.getUint32(z.size - 6, true), false), 0x504b0102, "l'index commence là où la fin le dit"); assert.equal(v.getUint32(30 + first + 2, false), 0x504b0304, 'le deuxième fichier suit le premier'); await assert.rejects(zip([{ size: 5e9 }], 'x')); }
const td = new DataView(await X.tiff(2, 3, 2, [new Uint16Array(12).fill(7), new Uint16Array(6).fill(9)]).arrayBuffer());
const entry = tag => { for (let o = 10; ; o += 12) if (td.getUint16(o, true) === tag) return td.getUint32(o + 8, true); };
assert.deepEqual([td.getUint32(4, true), entry(256), entry(257), td.getUint16(td.getUint32(entry(273), true), true), td.getUint16(td.getUint32(entry(273) + 4, true), true)], [8, 2, 3, 7, 9]);
const pd = new TextDecoder('latin1').decode(await X.pdf([{ jpeg: new Uint8Array([1, 2, 3]), w: 300, h: 600 }]).arrayBuffer()), first = +pd.match(/xref\n0 6\n.*\n(\d{10})/)[1];
assert.ok(pd.startsWith('1 0 obj', first) && pd.startsWith('xref', +pd.match(/startxref\n(\d+)/)[1]));
// ---------- presets.js : fichiers Lightroom, Photoshop, .cube ----------
const Z = await import('./presets.js');
const x1 = Z.readAdobe(`<rdf:Description crs:Exposure2012="+0.35" crs:Shadows2012="-20" crs:SplitToningShadowHue="120"><crs:Name><rdf:Alt><rdf:li xml:lang="x-default">Été &amp; mer</rdf:li></rdf:Alt></crs:Name><crs:ToneCurvePV2012Red><rdf:Seq><rdf:li>0, 0</rdf:li><rdf:li>128, 150</rdf:li><rdf:li>255, 255</rdf:li></rdf:Seq></crs:ToneCurvePV2012Red>`, 'x');
assert.deepEqual([x1.name, x1.e.exp, x1.e.sh, x1.e.gsH, x1.e.curve.r.length], ['Été & mer', .35, -20, 142, 3]);
const x2 = Z.readAdobe('s = {\n title = "Doux",\n value = { settings = {\n Contrast2012 = -15,\n ToneCurvePV2012 = { 0, 10, 255, 240 },\n Temperature = 5200,\n} } }', 'x');
assert.deepEqual([x2.name, x2.e.con, x2.e.curve.rgb.length, x2.lost.length], ['Doux', -15, 2, 1]);
const acv = new DataView(new ArrayBuffer(4 + 2 + 12)); [4, 1, 3, 0, 0, 160, 128, 255, 255].forEach((v, i) => acv.setUint16(i * 2, v)); assert.deepEqual(Z.readAcv(acv.buffer, 'c').e.curve.rgb[1], [128 / 255, 160 / 255]);
const cube = 'TITLE "Froid"\nLUT_3D_SIZE 2\n' + Array.from({ length: 8 }, (_, i) => `${i & 1} ${(i >> 1) & 1} ${(i >> 2) & 1}`).join('\n'); assert.deepEqual([Z.readCube(cube, 'x').name, ...Z.readCube(cube, 'x').data.slice(3, 6)], ['Froid', 1, 0, 0]);
assert.throws(() => Z.readCube(cube + '\n0 0 0', 'x')); assert.throws(() => Z.readCube('LUT_3D_SIZE 900', 'x'));
near(Z.readCube('LUT_1D_SIZE 2\n1 0 0\n0 1 1', 'x').data[0], 1);
// ---------- fill.js ----------
const F = await import('./fill.js'), stripes = (x, y) => [((x >> 2) + (y >> 2)) % 2 ? 200 : 60, 120, 90], pic = image(96, 72, stripes), hole = new Uint8Array(96 * 72);
for (let y = 30; y < 42; y++) for (let x = 40; x < 54; x++) { hole[y * 96 + x] = 1; pic.data.set([255, 0, 255], (y * 96 + x) * 4); }
const fh = F.fillHole(pic, hole); let good = 0, seen = 0;
for (let i = 0; i < fh.w * fh.h; i++) { const x = fh.x + i % fh.w, y = fh.y + ((i / fh.w) | 0); if (!hole[y * 96 + x]) { assert.ok(!fh.off[i * 2] && !fh.off[i * 2 + 1]); continue; } const X = x + fh.off[i * 2], Y = y + fh.off[i * 2 + 1]; assert.ok(!hole[Y * 96 + X]); seen++; good += pic.data[(Y * 96 + X) * 4] === stripes(x, y)[0]; }
assert.ok(seen === 168 && good / seen > .85, `motif prolongé : ${good}/${seen}`); assert.throws(() => F.fillHole(pic, new Uint8Array(96 * 72).fill(1)));
const two = image(40, 20, x => (x < 20 ? [60, 60, 60] : [180, 180, 180])), touch = new Uint8ClampedArray(3200); touch.set([255, 0, 0, 255], (10 * 40 + 4) * 4); touch.set([0, 0, 255, 255], (10 * 40 + 35) * 4);
const sp = F.spread(two, touch); assert.ok(sp[(3 * 40 + 18) * 4] > 240 && sp[(3 * 40 + 21) * 4 + 2] > 240, 'la couleur s\'arrête au contour');
// ---------- project.js, layers.js, perspective ----------
const J = await import('./project.js'), ok1 = J.cleanEdit({ strokes: [{ p: [0, 0, 1], m: 'ab12', su: 1, gr: 5, z: 1 }, { p: [0, 0, 1], m: '../x' }], heals: [{ id: 'a1', ai: 1, x: .1, y: .1, w: .3, h: .2 }, { id: 'a2', ai: 1, x: 9, y: 0, w: 1, h: 1 }], zones: [{ flo: 500 }], layers: [{ t: 'star', bm: 'multiply', c2: '#ff0000', bh: 1 }, { t: 'rect', bm: 'url(x)' }, { t: 'toString' }] }, {});
assert.deepEqual([ok1.strokes[0].m, ok1.strokes[0].su, ok1.strokes[1].m, ok1.heals.length, ok1.heals[0].w, ok1.zones[0].flo, ok1.layers.length, ok1.layers[0].bm, ok1.layers[0].c2, ok1.layers[1].bm], ['ab12', 1, undefined, 1, .3, 100, 2, 'multiply', '#ff0000', undefined]);
assert.deepEqual(J.cleanEdit({ zones: [{ n: ' Ciel ' }, { n: 7 }, { n: 'x'.repeat(99) }] }, {}).zones.map(z => z.n?.length), [4, undefined, 24]); // noms de zones
const bad = J.cleanEdit({ exp: 99, lut: '../x', crop: { r: 9, w: 'a' }, zones: [{ exp: 50, col: 'red' }], strokes: [{ p: [0, 0, NaN] }, { p: [.1, .1, 1], c: 'x"y' }], layers: [{ t: 'img', id: 'f:e:1' }, { t: 'text', text: 'a', c: 'url()' }], heals: [{ id: 'a', x: 0, y: 0, w: 2000, h: 1, gw: 10, gh: 10 }] }, { exp: ['', -5, 5] });
assert.deepEqual([bad.exp, bad.lut, bad.crop.r, bad.crop.w, bad.zones[0].exp, bad.zones[0].col, bad.strokes.length, bad.strokes[0].c, bad.layers.length, bad.layers[0].c, bad.heals.length], [5, '', 3, 1, 3, 0, 1, undefined, 1, '#ffffff', 0]);
await assert.rejects(J.read(new Blob(['VIRAGE01\xff\xff\xff\xff'])));
const Y = await import('./layers.js');
{ // lumière accordée : le détail de la copie, le ton de l'ébauche, rien hors du trou
  const im = f => ({ width: 40, height: 30, data: Uint8ClampedArray.from({ length: 4800 }, (_, i) => (i % 4 === 3 ? 255 : f(i >> 2))) }), o = F.relight(im(() => 100), { copy: im(i => (i % 2 ? 210 : 190)), hole: Uint8Array.from({ length: 1200 }, (_, i) => +(i > 599)) }, 4), at = (20 * 40 + 20) * 4;
  assert.ok(Math.abs(o[at] - 90) < 4 && Math.abs(o[at + 4] - 110) < 4 && o[at + 3] === 255 && o[3] === 0 && o[0] === 100, String([o[at], o[at + 4]]));
}
{ // dossiers : ranger, imbriquer, sortir, copier, réparer
  const ids = l => l.map(q => q.k).join(''), D = (k, g) => ({ k, t: 'dir', id: 'd' + k, o: 50, ...(g ? { g } : {}) }), Q = (k, g) => ({ k, t: 'rect', o: 100, ...(g ? { g } : {}) }); let l = [Q('a'), Q('b'), D('X'), D('Y'), Q('c')];
  l = Y.put(l, 0, { into: 2 }); assert.equal(ids(l), 'baXYc'); l = Y.put(l, 2, { into: 3 }); assert.equal(ids(l), 'baXYc'); assert.deepEqual(Y.parents(l, l[1]).map(q => q.k), ['X', 'Y']); assert.equal(Y.block(l, 3).length, 3);
  assert.equal(Y.put(l, 3, { into: 2 }), l, 'un dossier ne va pas dans lui-même'); l = Y.put(l, 4, { below: 1 }); assert.equal(ids(l), 'bcaXY'); assert.equal(l[1].g, 'dX'); l = Y.put(l, 1, {}); assert.equal(ids(l), 'baXYc'); assert.equal(l[4].g, undefined);
  l[3].off = true; assert.ok(Y.is(l, l[1], 'off') && !Y.is(l, l[0], 'off')); l[2].cl = true; assert.equal(Y.rows(l).map(r => r.l.k).join(''), 'cYXb');
  const c = Y.copy(l, 3); assert.ok(c[2].id !== 'dY' && c[1].g === c[2].id && c[0].g === c[1].id); assert.equal(ids(Y.tidy([D('X'), Q('a', 'dX'), Q('b', 'nul'), D('P', 'dR'), D('R', 'dP')])), 'aXbRP'.replace('RP', 'PR').replace('PR', ids(Y.tidy([D('P', 'dR'), D('R', 'dP')]))));
}
for (const skin in Y.SKINS) for (const k in Y.LAYOUTS) for (const n of [1, 2, 3, 5, 12]) for (const [w, h] of [[1080, 1350], [1920, 1080]]) {
  const big = Math.max(w, h), a = Y.arrange(k, n, w, h, skin); assert.equal(a.length, n); if (Y.LOOSE.includes(k) || Y.SKINS[skin].tilt) continue; let area = 0;
  for (const o of a) { const m = o.bd ? (o.bw ?? 4.5) / 100 * Math.min(o.s, o.s / o.ar) : 0, hw = (o.s / 2 + m) * big / w, hh = o.s / o.ar / 2 * big / h, my = m * big / h; area += o.s * o.s / o.ar * big * big / w / h; assert.ok(o.x - hw >= -.501 && o.x + hw <= .501 && o.y - hh - my >= -.501 && o.y + hh + my * (o.pola ? 4 : 1) <= .501, JSON.stringify([skin, k, n, o])); }
  if (skin === 'none' && k !== 'film' && k !== 'whole') near(area, 1, 1e-6); // bord à bord : tout le cadre est couvert, sans chevauchement
}
{ let t = Y.fit(null, 5, 1.5); assert.equal(Y.leaves(t).length, 5); near(Y.leaves(t).reduce((s, q) => s + q[2] * q[3], 0), 1, 1e-9); t = Y.removeLeaf(t, Y.leaves(t)[1][4]); assert.equal(Y.leaves(t).length, 4); near(Y.leaves(t).reduce((s, q) => s + q[2] * q[3], 0), 1, 1e-9); assert.equal(Y.removeLeaf(null, ''), null); assert.deepEqual(Y.cleanTree({ v: 1, r: 9, a: 'x', b: {} }), { v: true, r: .9, a: null, b: { v: false, r: .5, a: null, b: null } }); }
{ // montage : vide, piles, écart, marge et choix des photos
  const cut = (a, b) => ({ v: true, r: .5, a, b }), n = (t, k) => Y.seats(Y.fit(t, k, 1), k);
  assert.deepEqual(n(cut(null, 'void'), 1), [1, 0]); assert.deepEqual(n(cut(null, 'void'), 2), [1, 1, 0]); assert.deepEqual(n(cut(cut(null, null), null), 2), [1, 1, 0]); assert.deepEqual(n(cut(null, 'pile'), 2), [0, 2]); assert.deepEqual(n(cut('pile', 'pile'), 7), [4, 3]); assert.deepEqual(n(cut(cut('pile', 'pile'), 'pile'), 4), [2, 1, 1]); assert.deepEqual(n(cut(cut('pile', 'pile'), 'pile'), 9), [3, 3, 3]); assert.equal(Y.wanted(cut(cut('pile', 'void'), null)), 4); assert.deepEqual(n(cut('pile-v', 'h'), 4), [3, 1]); assert.equal(Y.cleanTree('pile-x'), null); assert.equal(Y.cleanTree('pile-s'), 'pile-s');
  assert.deepEqual(Y.arrange('mine', 3, 900, 900, 'none', cut(cut('v', 's'), 'o'), { ars: [1, 1, 1.6] }).map(o => o.ar), [.75, 1, 1.6]); // format choisi case par case assert.deepEqual(n('void', 2), [1, 1]);
  assert.deepEqual(Y.match([1.5, 1, .7], [.7, 1, 1.5]), [2, 1, 0]); assert.deepEqual(Y.match([.7, 1.5, 1], [1, 1, 1]), [0, 1, 2]); assert.deepEqual(Y.match([2, .5, 1], [1.2, 1.2, .6]), [0, 2, 1]);
  const [a, b] = Y.arrange('cols', 2, 1000, 1000, 'none', null, { gap: .1, pad: .1 }); near(a.x - a.s / 2, -.35, 1e-9); near(b.x - b.s / 2 - (a.x + a.s / 2), .1, 1e-9);
  for (const o of Y.arrange('whole', 3, 1000, 800, 'none', null, { ars: [1.5, .75, 1] }).map((o, i) => [o.ar, [1.5, .75, 1][i]])) near(...o, 1e-9);
}
// ---------- Tableau de bord : le vrai SQL, dans une base en mémoire ----------
{ const { DatabaseSync } = await import('node:sqlite'), { readFileSync } = await import('node:fs'), { onRequestPost: ping } = await import('./functions/api/ping.js'), { onRequestPost: stats } = await import('./functions/api/stats.js'), { onRequestPost: report } = await import('./functions/api/report.js');
  const db = new DatabaseSync(':memory:'); db.exec(readFileSync(new URL('stats.sql', import.meta.url), 'utf8')); const STATS = { prepare: sql => { const q = db.prepare(sql); let v = []; const o = { bind: (...a) => ({ run: () => q.run(...a), all: async () => ({ results: q.all(...a) }) }) }; return o; }, batch: async l => l.map(q => q.run()) };
  const env = { STATS, STATS_KEY: 'une-cle-de-test' }, req = (body, cookie) => new Request('https://x.invalid/', { method: 'POST', body: JSON.stringify(body), headers: { 'cf-connecting-ip': '1.2.3.4', ...(cookie ? { cookie } : {}) } }), send = async b => (await ping({ env, request: req(b) })).status, ask = (b, cookie, e = env) => stats({ env: e, request: req(b, cookie) });
  assert.deepEqual([await send({ os: 'android', mode: 'appli', first: true, month: true }), await send({ os: 'android', mode: 'site' }), await send({ os: '<script>', mode: 'site' }), await send({ os: 'mac', mode: 'constructor' }), await send(null)], [204, 204, 400, 400, 400]);
  const r = await ask({ key: 'une-cle-de-test' }), { rows } = await r.json(), n = (what, value = '') => rows.find(q => q.what === what && q.value === value)?.n; assert.equal(r.status, 200); assert.deepEqual([n('ouverture'), n('os', 'android'), n('mode', 'appli'), n('mode', 'site'), n('mois'), n('nouveau'), rows.length], [2, 2, 1, 1, 1, 1, 6]);
  const set = r.headers.get('set-cookie'), jar = set.split(';')[0]; assert.match(set, /HttpOnly; Secure; SameSite=Strict/); assert.ok(!set.includes('une-cle')); assert.deepEqual([(await ask({}, jar)).status, (await ask({})).status, (await ask({ key: 'faux' })).status, (await ask({}, jar, { ...env, STATS_KEY: 'une-autre-cle-de-test' })).status, (await ask({ key: 'court' }, '', { ...env, STATS_KEY: 'court' })).status, (await ask({ key: '' }, '', { STATS })).status], [200, 401, 401, 401, 503, 503]);
  const old = globalThis.caches, kept = new Map(); globalThis.caches = { default: { match: async k => kept.get(k.url)?.clone(), put: async (k, v) => { kept.set(k.url, v); } } };
  try { for (let i = 0; i < 12; i++) assert.equal((await ask({ key: 'une-cle-de-test' })).status, 200, 'la bonne clé ne compte pas comme un essai'); for (let i = 0; i < 10; i++) assert.equal((await ask(i % 2 ? { key: 'faux' + i } : {}, i % 2 ? '' : '__Host-tableau=' + String(i).repeat(64))).status, 401); assert.equal((await ask({ key: 'une-cle-de-test' })).status, 429, 'après dix erreurs, même la bonne clé attend'); } finally { globalThis.caches = old; }
  const real = globalThis.fetch; globalThis.fetch = async () => new Response('{}'); try { const jobs = [], bug = STATS => report({ env: { DISCORD_WEBHOOK: 'https://discord.invalid/x', STATS }, waitUntil: p => jobs.push(p), request: req({ kind: 'note', stars: 4, message: 'bonjour' }) }); assert.equal((await bug(STATS)).status, 200); await Promise.all(jobs); assert.equal(db.prepare("SELECT n FROM counts WHERE what = 'etoiles' AND value = '4'").get().n, 1); const log = console.error; console.error = () => {}; assert.equal((await bug({ prepare: () => { throw Error('panne'); } })).status, 200, 'une base en panne ne bloque pas un avis'); await Promise.all(jobs); console.error = log; } finally { globalThis.fetch = real; }
  console.log('tableau de bord : ok'); }
// ---------- check.js : fichiers fabriqués d'après la norme C2PA et le découpage JPEG de c2pa-rs ----------
{ const { inspect } = await import('./check.js'), zlib = await import('node:zlib'), cat = (...l) => Buffer.concat(l.map(q => (typeof q === 'string' ? Buffer.from(q, 'latin1') : Buffer.from(q)))), u32 = n => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; }, box = (t, ...d) => { const b = cat(...d); return cat(u32(b.length + 8), t, b); };
  const enc = v => { const h = (k, n) => (n < 24 ? Buffer.from([k << 5 | n]) : n < 65536 ? Buffer.from([k << 5 | 25, n >> 8, n & 255]) : cat([k << 5 | 26], u32(n))); if (typeof v === 'number') return h(0, v); if (typeof v === 'string') { const b = Buffer.from(v); return cat(h(3, b.length), b); } if (Buffer.isBuffer(v)) return cat(h(2, v.length), v); if (Array.isArray(v)) return cat(h(4, v.length), ...v.map(enc)); const e = Object.entries(v); return cat(h(5, e.length), ...e.flatMap(([k, x]) => [enc(k), enc(x)])); };
  const jumb = (kind, label, ...kids) => box('jumb', box('jumd', kind, Buffer.alloc(12), [3], label, [0]), ...kids), T = 'http://cv.iptc.org/newscodes/digitalsourcetype/', gen = T + 'trainedAlgorithmicMedia', act = (action, digitalSourceType, name) => ({ action, ...(digitalSourceType ? { digitalSourceType } : {}), ...(name ? { softwareAgent: { name } } : {}) }), from = (id, relationship = 'parentOf') => ({ relationship, activeManifest: { url: `self#jumbf=/c2pa/${id}` } });
  const man = (id, tool, acts, ings = [], pad = 0) => jumb('c2ma', id, jumb('c2as', 'c2pa.assertions', jumb('cbor', 'c2pa.actions.v2', box('cbor', enc({ actions: acts }))), ...ings.map((g, i) => jumb('cbor', 'c2pa.ingredient.v3' + (i ? '__' + i : ''), box('cbor', enc(g)))), ...(pad ? [jumb('bfdb', 'c2pa.thumbnail', box('bidb', Buffer.alloc(pad, 7)))] : [])), jumb('c2cl', 'c2pa.claim.v2', box('cbor', enc({ claim_generator_info: { name: tool } })))), store = (...l) => jumb('c2pa', 'c2pa', ...l);
  const seg = (m, b) => cat([0xff, m, (b.length + 2) >> 8, (b.length + 2) & 255], b), jpg = (...s) => cat([0xff, 0xd8], ...s, [0xff, 0xda, 0, 2, 0xff, 0xd9]), app11 = (b, size = 64000) => { const l = []; for (let i = 0; i * size < b.length; i++) l.push(seg(0xeb, cat('JP', [2, 0x11], u32(i + 1), ...(i ? [b.subarray(0, 8)] : []), b.subarray(i * size, (i + 1) * size)))); return cat(...l); };
  const chunk = (t, b) => cat(u32(b.length), t, b, [0, 0, 0, 0]), png = (...c) => cat([137], 'PNG\r\n\x1a\n', chunk('IHDR', Buffer.alloc(13)), ...c, chunk('IDAT', Buffer.alloc(90000)), chunk('IEND', Buffer.alloc(0))), riff = (t, b) => { const n = Buffer.alloc(4); n.writeUInt32LE(b.length); return cat(t, n, b, Buffer.alloc(b.length & 1)); }, webp = (...c) => { const b = cat('WEBP', riff('VP8 ', Buffer.alloc(80001)), ...c), n = Buffer.alloc(4); n.writeUInt32LE(b.length); return cat('RIFF', n, b); };
  const xmp = a => Buffer.from(`<x:xmpmeta><rdf:RDF><rdf:Description ${a}/></rdf:RDF></x:xmpmeta>`), ifd = (...e) => { let far = 14 + e.length * 12; const d = Buffer.alloc(far), tail = []; d.write('II*\0', 'latin1'); d.writeUInt32LE(8, 4); d.writeUInt16LE(e.length, 8); e.forEach(([id, type, b], i) => { b = Buffer.from(b); const p = 10 + i * 12; d.writeUInt16LE(id, p); d.writeUInt16LE(type, p + 2); d.writeUInt32LE(b.length, p + 4); if (b.length <= 4) b.copy(d, p + 8); else { d.writeUInt32LE(far, p + 8); tail.push(b); far += b.length; } }); return cat(d, ...tail); }, soft = s => seg(0xe1, cat('Exif\0\0', ifd([0x131, 2, s + '\0'])));
  const quiet = console.warn; console.warn = () => {}; const is = async (b, verdict, who, note) => { const q = await inspect(new File([b], 'x')); assert.equal(q.verdict, verdict, `${note} : ${JSON.stringify(q)}`); if (who) assert.ok(q.found.some(t => t.who === who), `${note} : ${JSON.stringify(q.found)}`); return q; };
  const cam = man('cam', 'Leica', [act('c2pa.created', T + 'digitalCapture')]), ai = man('ia', 'ChatGPT', [act('c2pa.created', gen, 'GPT-4o')], [], 150000), s1 = store(cam, man('ps', 'Adobe Photoshop', [act('c2pa.opened'), act('c2pa.edited', gen, 'Adobe Firefly')], [from('cam')]));
  await is(jpg(app11(store(ai))), 'made', 'GPT-4o', 'signature en plusieurs morceaux'); await is(jpg(app11(s1)), 'edited', 'Adobe Firefly', 'photo, puis remplissage par IA'); await is(png(chunk('caBX', store(ai, man('w', 'OpenAI', [act('c2pa.converted')], [from('ia')])))), 'made', 'GPT-4o', 'image IA réemballée'); await is(png(chunk('caBX', store(ai, man('w', 'Adobe Photoshop', [act('c2pa.opened'), act('c2pa.cropped')], [from('ia')])))), 'made', 'Adobe Photoshop', 'image IA recadrée');
  await is(webp(riff('C2PA', store(cam, ai, man('w', 'Canva', [act('c2pa.opened'), act('c2pa.placed')], [from('cam'), from('ia', 'componentOf')])))), 'edited', 'GPT-4o', 'image IA collée dans une photo'); await is(jpg(app11(store(cam, man('w', 'Adobe Lightroom', [act('c2pa.opened'), act('c2pa.color_adjustments')], [from('cam')])))), 'touched', 'Adobe Lightroom', 'retouche à la main'); assert.deepEqual((await is(jpg(app11(store(cam))), 'none', 'Leica', 'appareil')).found[0].kind, 'camera'); await is(jpg(app11(store(man('t', 'X', [act('c2pa.created', T + 'algorithmicMedia')])))), 'none', 'X', "une formule n'est pas une IA");
  const uuid = Buffer.from('d8fec3d61b0e483c92975828877ec481', 'hex'), heic = (...b) => cat(box('ftyp', 'heic', Buffer.alloc(8)), ...b), purpose = (w, b, skip = Buffer.alloc(8)) => box('uuid', uuid, Buffer.alloc(4), w, [0], skip, b); await is(heic(purpose('manifest', cat(s1, Buffer.alloc(30))), box('mdat', Buffer.alloc(50))), 'edited', 'Adobe Firefly', 'HEIC'); await is(heic(purpose('original', store(ai)), box('mdat', Buffer.alloc(50)), purpose('update', store(man('u', 'X', [], [from('ia')])))), 'made', 'GPT-4o', 'HEIC mis à jour'); await is(ifd([0xcd41, 7, s1]), 'edited', 'Adobe Firefly', 'DNG'); await is(cat(box('JXL ', '\r\n\x87\n'), box('ftyp', 'jxl ', Buffer.alloc(4)), s1), 'edited', 'Adobe Firefly', 'JXL');
  await is(jpg(app11(store(jumb('c2cm', 'ia', box('brob', zlib.brotliCompressSync(ai)))))), (() => { try { return new DecompressionStream('brotli') && 'made'; } catch { return 'sealed'; } })(), '', 'signature compressée');
  await is(jpg(seg(0xe1, cat('http://ns.adobe.com/xap/1.0/\0', xmp(`Iptc4xmpExt:DigitalSourceType="${gen}" photoshop:Credit="Made with Google AI"`)))), 'made', 'Made with Google AI', 'XMP'); await is(webp(riff('XMP ', Buffer.from(`<rdf:Description><Iptc4xmpExt:DigitalSourceType>${T}compositeWithTrainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType></rdf:Description>`))), 'edited', '', 'XMP en balise, après les pixels'); await is(heic(box('meta', Buffer.alloc(8)), box('mdat', Buffer.alloc(50), xmp(`a:DigitalSourceType="${gen}"`))), 'made', '', 'XMP dans un HEIC'); await is(jpg(seg(0xe1, cat('http://ns.adobe.com/xap/1.0/\0', xmp(`xmp:CreatorTool="Adobe Photoshop 26.0" Iptc4xmpExt:DigitalSourceType="${T}composite"`)))), 'touched', 'Adobe Photoshop 26.0', 'composite ne veut pas dire IA');
  const itxt = Buffer.concat([Buffer.from('XML:com.adobe.xmp\0\x01\0\0\0'), zlib.deflateSync(xmp(`a:DigitalSourceType="${gen}"`))]); await is(png(chunk('iTXt', itxt)), 'made', '', 'XMP compressé'); await is(png(chunk('tEXt', Buffer.from('parameters\0un chat\nSteps: 20, Sampler: Euler a, CFG scale: 7'))), 'ai', 'Stable Diffusion', 'A1111'); await is(png(chunk('tEXt', Buffer.from('prompt\0{"3": {"class_type": "KSampler"}}'))), 'ai', 'ComfyUI', 'ComfyUI'); await is(png(chunk('tEXt', Buffer.from('parameters\0taille 20'))), 'none', '', 'mot-clé seul'); await is(jpg(seg(0xe1, cat('Exif\0\0', ifd([0x9286, 7, cat('UNICODE\0', Buffer.from('un chat Steps: 20, Sampler: Euler', 'utf16le').swap16())])))), 'ai', 'Stable Diffusion', 'A1111 en JPEG');
  for (const s of ['18.1.1', 'S928BXXU4AXKF', 'HDR+ 1.0.612737039zd', 'Canon EOS R6']) await is(jpg(soft(s)), 'none', '', 'logiciel du téléphone : ' + s); await is(jpg(soft('GIMP 2.10')), 'touched', 'GIMP 2.10', 'GIMP'); await is(Buffer.from('GIF89a' + '0'.repeat(40)), 'blind', '', 'format non lu'); await is(Buffer.from('x'), 'blind', '', 'presque vide'); await is(jpg(seg(0xe1, cat('http://ns.adobe.com/xap/1.0/\0', xmp('dcterms:provenance="https://x.invalid/m.c2pa"')))), 'sealed', '', 'signature gardée ailleurs');
  const whole = jpg(app11(s1)); for (let i = 0; i < 400; i++) { const b = Buffer.from(whole); for (let k = 0; k < 4; k++) b[60 + (i * 131 + k * 977) % (b.length - 70)] = (i * 91 + k * 17) & 255; const q = await inspect(new File([b], 'x')); assert.ok(q.verdict !== 'none' || q.found.length, 'abîmé : jamais « rien trouvé » ' + i); } // jamais bloqué
  const half = jpg(app11(store(ai)).subarray(0, 64018)); await is(half, 'sealed', '', 'signature coupée'); await is(jpg(app11(store(man('p', 'X', [act('c2pa.opened')], [from('absent')])))), 'sealed', '', 'origine absente'); await is(jpg(app11(store(jumb('c2ma', 'z', jumb('c2as', 'c2pa.assertions', jumb('cbor', 'c2pa.actions', box('cbor', Buffer.from([0x9b, 255, 255, 255, 255, 255, 255, 255, 255])))))))), 'sealed', '', 'CBOR piégé');
  console.warn = quiet; console.log('vérifier : ok'); }
// ---------- Liens de partage : vrai SQL, vrai chiffrement, stockage en mémoire ----------
{ const { DatabaseSync } = await import('node:sqlite'), { readFileSync } = await import('node:fs'), { onRequest } = await import('./functions/api/envoi/[[path]].js'), { makeLink, openLink, dropLink } = await import('./envoi.js'), { qr } = await import('./carte.js');
  const db = new DatabaseSync(':memory:'); db.exec(readFileSync(new URL('stats.sql', import.meta.url), 'utf8')); const wrap = (sql, v = []) => ({ bind: (...a) => wrap(sql, a), run: async () => db.prepare(sql).run(...v), first: async () => db.prepare(sql).get(...v) ?? null }), store = new Map();
  const env = { STATS: { prepare: sql => wrap(sql), batch: async l => Promise.all(l.map(q => q.run())) }, ENVOIS: { put: async (k, b) => { store.set(k, new Uint8Array(await new Response(b).arrayBuffer())); }, get: async k => (store.has(k) ? { body: new Blob([store.get(k)]).stream() } : null), delete: async l => { for (const k of l) store.delete(k); } } };
  const real = globalThis.fetch, call = async (path, o = {}) => { const size = o.body?.size ?? o.body?.length; return onRequest({ env, params: { path: path.split('/').filter(Boolean) }, waitUntil: () => {}, request: new Request('https://x.invalid/', { ...o, ...(o.body ? { duplex: 'half' } : {}), headers: { ...o.headers, ...(size ? { 'content-length': String(size) } : {}) } }) }); };
  globalThis.fetch = (u, o) => call(String(u).replace('api/envoi', ''), o); globalThis.location = { href: 'https://virage.invalid/' };
  try {
    const q = await makeLink([new File(['bonjour'], 'été.jpg'), new File([new Uint8Array(5000).fill(3)], 'b.png')]), code = q.url.split('#')[1]; assert.equal(q.url.length, 'https://virage.invalid/envoi#'.length + 38); const box = await openLink(code); assert.deepEqual(box.files, [{ name: 'été.jpg', size: 7 }, { name: 'b.png', size: 5000 }]); assert.equal(new TextDecoder().decode(await box.get(0)), 'bonjour'); assert.equal((await box.get(1)).byteLength, 5000);
    assert.ok(![...store.values()].some(b => Buffer.from(b).includes('bonjour') || Buffer.from(b).includes('jpg')), 'rien de lisible sur le serveur'); const flip = (code.at(-2) === 'A' ? 'B' : 'A'); await assert.rejects(openLink(code.slice(0, -2) + flip + code.at(-1)), { name: 'OperationError' });
    const a = store.get(q.id + '/1'); store.set(q.id + '/1', store.get(q.id + '/2')); await assert.rejects((await openLink(code)).get(0), { name: 'OperationError' }, 'deux morceaux échangés sont refusés'); store.set(q.id + '/1', a);
    const st = async (...x) => (await call(...x)).status; assert.deepEqual([await st('/' + q.id, { method: 'DELETE', headers: { 'x-jeton': 'faux' } }), await st(`/${q.id}/1`, { method: 'PUT', body: 'x'.repeat(35), headers: { 'x-jeton': 'faux' } }), await st(`/${q.id}/1`, { method: 'PUT', body: 'court', headers: { 'x-jeton': q.token } }), await st(`/${q.id}/9`), await st('/../secret'), await st('', { method: 'POST', body: '{"sizes":[50,96000000]}' }), await st('', { method: 'POST', body: '{"sizes":["50",60]}' }), await st('', { method: 'POST', body: 'null' })], [403, 403, 400, 405, 404, 413, 400, 400]);
    db.prepare('UPDATE envois SET until = ?').run(Date.now() - 1); await assert.rejects(openLink(code), { status: 404 }, 'après 7 jours, plus rien'); db.prepare('UPDATE envois SET until = ?, bytes = 4999999000').run(Date.now() + 1e6); assert.equal(await st('', { method: 'POST', body: '{"sizes":[50,5000]}' }), 507); await dropLink(q.id, q.token); assert.equal(store.size, 0); assert.equal(await st(`/${q.id}/0`), 404);
    const old = env.ENVOIS.put; env.ENVOIS.put = async k => { if (k.endsWith('/2')) throw Error('panne'); }; const log = console.error; console.error = () => {}; await assert.rejects(makeLink([new File(['a'], 'a.jpg'), new File(['b'], 'b.jpg')])); console.error = log; env.ENVOIS.put = old; assert.equal(db.prepare('SELECT COUNT(*) AS n FROM envois').get().n, 0, 'un envoi raté ne laisse rien');
  } finally { globalThis.fetch = real; delete globalThis.location; }
  const m = qr('https://virage-photo.pages.dev/envoi#' + 'a'.repeat(38)), { createHash } = await import('node:crypto'); assert.equal(m.length, 49); assert.equal(createHash('sha256').update(m.map(l => l.join('')).join()).digest('hex').slice(0, 12), '1346369c0eea', 'QR relu une fois par ffmpeg (quirc), figé depuis'); assert.throws(() => qr('x'.repeat(120)));
  console.log('liens : ok'); }
// ---------- functions/api/report.js : Discord est remplacé par un faux ----------
{ const { onRequestPost } = await import('./functions/api/report.js'), real = globalThis.fetch, sent = []; globalThis.fetch = async (u, o) => { sent.push([String(u), o]); return new Response('{}'); };
  const post = (b, env = { DISCORD_WEBHOOK: 'https://discord.invalid/hook' }) => onRequestPost({ env, request: new Request('https://x.invalid/api/report', { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b) }) }).then(r => r.status);
  try {
    assert.equal(await post({ kind: 'bug', message: 'Plantage @everyone', id: 'abc123', system: { version: '1' }, screenshot: 'data:image/png;base64,AAAA' }), 200); const f = sent[0][1].body, p = JSON.parse(f.get('payload_json')), { seal, unseal } = await import('./vbug.js'), bytes = async q => new Uint8Array(await q.get('files[1]').arrayBuffer()), { data: v, sealed } = await unseal(await bytes(f)); assert.ok(sealed && v.suspect); assert.match(JSON.stringify(p.embeds[0].fields), /Suspect/);
    assert.deepEqual(p.allowed_mentions, { parse: [] }); assert.ok(!p.embeds[0].description.includes('@everyone')); assert.equal(f.get('files[1]').name, 'bug-abc123.vbug'); assert.equal(v.virage, 1); assert.equal(v.screenshot, 'data:image/png;base64,AAAA'); assert.equal(f.get('files[0]'), null); assert.equal(p.embeds[0].image, undefined); assert.match(JSON.stringify(p.embeds[0].fields), /Dans le fichier/); // capture d'un bug : seulement dans le .vbug
    assert.equal(await post({ kind: 'idea', message: 'bonjour', screenshot: 'data:image/png;base64,AAAA' }), 200); assert.equal(sent.pop()[1].body.get('files[0]').name, 'capture.png'); // une idée n'a pas de .vbug : l'image reste jointe
    assert.equal(await post({ kind: 'note', stars: 4, message: 'très bien' }), 200); for (const [b, c] of [['{', 400], [{ kind: 'note', stars: 4 }, 400], [{ kind: 'x' }, 400], [{ kind: 'note', stars: 9 }, 400], [{ kind: 'bug', message: 'a' }, 400], [{ kind: 'bug', message: 'x'.repeat(7e6) }, 413]]) assert.equal(await post(b), c); assert.equal(await post({ kind: 'idea', message: 'bonjour' }, {}), 503); assert.equal(sent.length, 2);
    { // un rapport de l'app est authentique ; changer un seul octet, n'importe où, le fait refuser
      const box = await seal({ kind: 'bug', message: 'Plantage', id: 'abc123' }), env = { DISCORD_WEBHOOK: 'https://discord.invalid/hook' }, push = async body => (await onRequestPost({ env, request: new Request('https://x.invalid/api/report', { method: 'POST', body }) })).status, before = sent.length;
      assert.equal(await push(box), 200); const g = sent.at(-1)[1].body; assert.match(g.get('payload_json'), /Authentique/); assert.equal((await unseal(await bytes(g))).data.suspect, undefined); assert.ok(!new TextDecoder().decode(box).includes('Plantage'));
      for (const i of [8, 20, box.length - 1]) { const bad = box.slice(); bad[i] ^= 1; assert.equal(await push(bad), 400); await assert.rejects(unseal(bad), /modifié/); } assert.equal(await push(box.slice(0, 30)), 400); assert.equal(await push(box.slice(0, 7)), 400); const top = box.slice(); top[0] ^= 1; assert.equal(await push(top), 400); assert.equal(sent.length, before + 1); sent.length = 2;
    }
    { // limites : 2 idées par jour, 5 envois par heure, 40 avec un code
      const old = globalThis.caches, kept = new Map(); globalThis.caches = { default: { match: async k => kept.get(k.url)?.clone(), put: async (k, v) => { kept.set(k.url, v); } } }; const env = { DISCORD_WEBHOOK: 'https://discord.invalid/hook', BETA_CODES: 'ami-1, ami-2' }, idea = beta => post({ kind: 'idea', message: 'bonjour', beta }, env);
      try { assert.deepEqual([await idea(), await idea(), await idea()], [200, 200, 429]); assert.equal(await post({ kind: 'bug', message: 'bonjour' }, env), 200); kept.clear(); const bug = beta => post({ kind: 'bug', message: 'bonjour', beta }, env); assert.deepEqual([await bug(), await bug(), await bug(), await bug(), await bug('ami-1')], [200, 200, 200, 429, 200]); kept.clear(); const note = () => post({ kind: 'note', stars: 5, message: 'super' }, env); assert.deepEqual([await note(), await note()], [200, 429]); kept.clear(); assert.deepEqual([await idea(), await idea(), await idea(), await idea()], [200, 200, 429, 429]); assert.equal(await idea('faux'), 403); assert.equal(await idea('faux'), 429); for (let i = 0; i < 40; i++) assert.equal(await idea('ami-2'), 200); assert.equal(await idea('ami-2'), 429); assert.ok(!JSON.stringify([...sent.at(-1)[1].body.entries()]).includes('ami-2')); assert.equal(await post({ kind: 'idea', message: 'bonjour', beta: 'x' }, { ...env, BETA_CODES: undefined }), 429); } finally { globalThis.caches = old; }
    }
    // Message privé par le bot, puis bouton « Supprimer » avec confirmation. Vraie signature, faux Discord.
    const { onRequestPost: click } = await import('./functions/api/interact.js'), pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']), toHex = b => Buffer.from(b).toString('hex'), env = { DISCORD_BOT_TOKEN: 'essai', DISCORD_USER_ID: '42\n', DISCORD_PUBLIC_KEY: toHex(await crypto.subtle.exportKey('raw', pair.publicKey)) };
    sent.length = 0; globalThis.fetch = async (u, o) => { sent.push([String(u), o]); return Response.json({ id: '99' }); }; assert.equal(await post({ kind: 'idea', message: 'bonjour' }, env), 200); assert.equal(JSON.parse(sent[0][1].body).recipient_id, '42'); assert.equal(JSON.parse(sent[1][1].body.get('payload_json')).components[0].components[0].custom_id, 'del');
    let later; const tap = async (o, bad) => { const body = JSON.stringify(o), sig = toHex(await crypto.subtle.sign('Ed25519', pair.privateKey, new TextEncoder().encode('7' + body))); const r = await click({ env, waitUntil: p => { later = p; }, request: new Request('https://x.invalid/api/interact', { method: 'POST', body: bad ? body + ' ' : body, headers: { 'x-signature-ed25519': sig, 'x-signature-timestamp': '7' } }) }); return r.ok ? r.json() : r.status; }, by = (custom_id, id = '42') => ({ type: 3, data: { custom_id }, user: { id }, application_id: 'app', token: 'jeton' });
    sent.length = 0; assert.deepEqual(await tap({ type: 1 }), { type: 1 }); assert.equal(await tap({ type: 1 }, true), 401); assert.deepEqual((await tap(by('del'))).data.components[0].components.map(b => b.custom_id), ['del_yes', 'del_no']); assert.equal((await tap(by('del_no'))).data.components[0].components[0].custom_id, 'del'); assert.equal((await tap(by('del_yes', '43'))).type, 4); assert.equal(later, undefined); assert.equal(sent.length, 0);
    assert.equal((await tap(by('del_yes'))).type, 6); await later; assert.equal(sent.length, 1); assert.equal(sent[0][1].method, 'DELETE'); assert.ok(sent[0][0].endsWith('/app/jeton/messages/@original')); console.log('boutons Discord ok');
  } finally { globalThis.fetch = real; } }
// ---------- shot.js : secouer, sans se tromper avec la marche ----------
{ const { shaker } = await import('./shot.js'), run = (amp, hz, secs) => { let n = 0; const s = shaker(() => n++); for (let t = 0; t < secs * 1000; t += 16) s(amp * Math.sin(t / 1000 * hz * 2 * Math.PI), 1, 2, t); return n; };
  assert.ok(run(25, 4, 2) >= 1); assert.equal(run(6, 2, 30), 0); assert.equal(run(25, .7, 20), 0); assert.equal(run(40, 4, .3), 0); assert.ok(run(25, 4, 7) <= 3); }
// ---------- masks.js, wheel.js ----------
const K = await import('./masks.js'), dotMask = new Uint8Array(40 * 30); for (let y = 10; y < 20; y++) for (let x = 10; x < 20; x++) dotMask[y * 40 + x] = 255; dotMask[5 * 40 + 35] = 255;
const count = a => a.reduce((t, v) => t + (v > 127), 0); assert.ok(count(K.grow(dotMask, 40, 30, 3, 0)) > 220 && count(K.grow(dotMask, 40, 30, -3, 0)) === 16); assert.equal(K.grow(dotMask, 40, 30, 0, 0), dotMask);
assert.equal(count(K.part(dotMask, 40, 30, 12, 12)), 100); assert.equal(K.part(dotMask, 40, 30, 2, 2), null); assert.deepEqual(K.bounds(K.part(dotMask, 40, 30, 12, 12), 40, 30), [.25, 1 / 3, .5, 2 / 3]);
const land = image(60, 40, (x, y) => (y < 20 ? [100 + y * 4, 160, 230] : [70, 110, 50])), up = K.sky(land); assert.ok(up[5 * 60 + 30] > 200 && up[30 * 60 + 30] < 10); assert.equal(K.sky(image(60, 40, () => [70, 110, 50])), null); // ciel, puis pas de ciel
const leak = K.sky(image(60, 40, (x, y) => (x > 19 && x < 31 && y > 4 && y < 16 ? [222, 170, 140] : y === 10 && x > 9 && x < 20 ? [120 + (x - 9) * 10, 165, 230 - (x - 9) * 9] : [120, 160, 230]))); assert.ok(leak[10 * 60 + 25] < 10 && leak[30 * 60 + 30] > 200); // un bord flou ne laisse pas entrer le visage
const spots = image(40, 30, (x, y) => ((x < 10 || x > 30) && y > 5 ? [200, 40, 40] : [30, 90, 200])), near1 = count(K.flood(spots, 4, 20, 20)), all1 = count(K.flood(spots, 4, 20, 20, false)); assert.ok(near1 > 200 && near1 < 290 && all1 > near1 * 1.6, `${near1} ${all1}`);
const C = await import('./wheel.js'); for (const h of ['#ff0000', '#12ab7f', '#ffffff', '#000000', '#7a5cff']) assert.equal(C.fromHsv(...C.toHsv(h)), h); assert.equal(C.matching('#ff0000')[0], '#00ffff');
for (const persV of [-100, 40, 100]) for (const persH of [-100, 0, 100]) for (const dist of [-100, 0, 100]) for (const p of [[0, 0], [1, 0], [0, 1], [1, 1], [.5, 0], [.3, .9]]) for (const q of M.warp({ persV, persH, dist }, p, 600, 400)) assert.ok(q > -1e-9 && q < 1 + 1e-9);
M.warp({}, [.2, .7], 6, 4).forEach((q, i) => near(q, [.2, .7][i]));
const box = { w: 4, h: 3, n: 1, d: Uint8Array.from([0, 0, 0, 0, 0, 9, 8, 0, 0, 0, 0, 0]) }; assert.deepEqual([...K.shift(box, 1, 1).d], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 8]); assert.deepEqual([...K.shift(box, -1, -1).d], [9, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); assert.equal(K.bounds(K.shift(box, 9, 0).d, 4, 3), null);
assert.deepEqual([...K.mix({ ...box, d: box.d.map(v => v && 255) }, { ...box, d: box.d.map((_, i) => (i === 5 ? 255 : 0)) }, 'cut').d], [0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0, 0]);
{ const V = await import('./film.js'); assert.deepEqual(V.shape(4000, 3000, 0), [1440, 1080]); assert.deepEqual(V.shape(4000, 3000, 9 / 16), [1080, 1920]); for (const [w, h] of [[9000, 900], [333, 777], [1, 1]]) for (const v of V.shape(w, h, 0)) assert.ok(v % 2 === 0 && v >= 2 && v <= 1920); assert.ok(V.ease(-1) === 0 && V.ease(2) === 1);
  for (const n of [2, 5, 12]) for (const kind of ['fade', 'cut']) { let was = 0; for (let t = 0; t <= 1; t += .001) { const q = V.turn(n, t, 8, kind); assert.ok(q.i >= was && q.i < n && q.k >= 0 && q.k <= 1 && q.now >= 0 && q.now <= 1.0001 && !(q.k && q.i === n - 1)); was = q.i; } assert.equal(was, n - 1); } // chaque photo passe, dans l'ordre
  assert.deepEqual(V.wrap({ measureText: s => ({ width: s.length }) }, 'un deux trois\nquatre', 8), ['un deux', 'trois', 'quatre']); }
{ const { ARTS, artCode } = await import('./arts.js'), fs = await import('node:fs'); const code = fs.readFileSync('engine.js', 'utf8'); Object.keys(ARTS).forEach((k, i) => { assert.equal(artCode(k), i + 1); assert.ok(code.includes(`uArt==${i + 1}`) , k); }); assert.equal(artCode(''), 0); }
// Traduction : mêmes valeurs insérées des deux côtés.
const marks = q => (q.match(/\{\d\}/g) ?? []).sort().join(); for (const [fr, en] of Object.entries((await import('./lang/en.js')).default)) { assert.equal(marks(en), marks(fr), fr); assert.ok(en.trim(), fr); }
console.log('ok');

{ // fusion de photos : recalage à main levée, passants, bruit, HDR
  const X = await import('./merge.js'), W = 420, H = 300, tex = (x, y) => 120 + 45 * Math.sin(x / 7 + Math.sin(y / 11) * 2) + 40 * Math.cos(y / 6 + x / 23) + 25 * Math.sin((x * y) / 900), shot = (f, g = v => v, extra) => { const data = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = g(tex(...f(x, y))), i = (y * W + x) * 4, p = extra?.(x, y); data[i] = data[i + 1] = data[i + 2] = p ?? v; data[i + 3] = 255; } return { data, w: W, h: H }; };
  const A = shot((x, y) => [x, y]), r = .012, inv = (x, y) => { const X1 = x - 9.4, Y1 = y + 5.7; return [Math.cos(r) * X1 + Math.sin(r) * Y1, -Math.sin(r) * X1 + Math.cos(r) * Y1]; }; // B(T(p)) = A(p), T : rotation r puis décalage (9.4, -5.7)
  const T = X.align(A, shot(inv, v => v * .55, (x, y) => (x > 60 && x < 120 && y > 90 && y < 200 ? 20 : undefined))); near(T.x, 9.4, .4); near(T.y, -5.7, .4); near(T.b, r, .002); near(T.a, 1, .004);
  { // panorama : vues en vraie perspective, dans le désordre, plus une photo qui n'a rien à voir
    const w = 420, h = 320, f = 330, wall = (t, v) => { t *= 300; v *= 300; let s = 128; for (let n = 1; n < 9; n++) s += 16 * Math.sin((t * Math.cos(n * 2.4) + v * Math.sin(n * 2.4)) / (5 + n * 2.7) + n * n + Math.sin(t / (31 + n * 5)) * 2); return s; };
    const view = (yaw, pitch, ex, odd = 0) => { const data = new Uint8ClampedArray(w * h * 4), [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x + .5 - w / 2, y0 = y + .5 - h / 2, Y = cp * y0 - sp * f, Z = sp * y0 + cp * f, wx = cy * X + sy * Z, wz = cy * Z - sy * X, g = wall(Math.atan2(wx, wz) + odd, Y / Math.hypot(wx, wz) + odd * 3) * ex; data.set([g, g * .9, g * .8, 255], (y * w + x) * 4); } return { data, w, h }; };
    const yaws = [.55, 0, -.52], pics = [view(yaws[0], .012, 1.1), view(yaws[1], 0, 1), view(yaws[2], -.015, .9)], plan = X.panorama(pics), got = plan.at.map(R => Math.atan2(R[2], R[8])); assert.ok(Math.abs(plan.f / f - 1) < .06, `focale ${plan.f}`); for (const i of [0, 2]) assert.ok(Math.abs(got[i] - got[1] - yaws[i]) < .02, `angle ${got}`); assert.ok(plan.width / plan.height > 2);
    const W = 600, H = Math.round(W * plan.height / plan.width), out = X.drawPanorama(plan, pics, pics.map((p, i) => X.soften(p, plan.gain[i])), W, H, new Uint8ClampedArray(W * H * 4)); let off = 0, n = 0; for (let y = 4; y < H - 4; y += 3) for (let x = 4; x < W - 4; x += 3) { const s = plan.width / W, d = [plan.x + (x + .5) * s, plan.y + (y + .5) * s].map(v => v / plan.f); off += Math.abs(out[(y * W + x) * 4] - wall(d[0] + got[1] * 0 - got[1], d[1])); n++; } assert.ok(off / n < 14, `écart ${off / n}`); for (let i = 3; i < out.length; i += 4) if (out[i] !== 255) assert.fail('trou');
    assert.throws(() => X.panorama([pics[0], view(9, 0, 1, 40), pics[1]]), e => e.apart.join() === '1'); console.log('panorama ok');
  }
  const px = (...v) => new Uint8ClampedArray([...v, 255]), one = (k, ...l) => X.stackPixels(k, l, new Uint8ClampedArray(4))[0]; assert.equal(one('people', px(100, 0, 0), px(10, 0, 0), px(102, 0, 0)), 100); assert.equal(one('light', px(9, 0, 0), px(250, 0, 0)), 250); near(one('clean', px(100, 0, 0), px(104, 0, 0), px(250, 0, 0)), 102, 1); assert.equal(one('long', px(100, 0, 0), px(200, 0, 0)), 150); assert.equal(X.stackPixels('people', [px(80, 0, 0), new Uint8ClampedArray(4)], new Uint8ClampedArray(4))[0], 80);
  const same = await X.blend('hdr', 2, W, H, () => A.data, new Uint8ClampedArray(W * H * 4)); let worst = 0; for (let i = 0; i < same.length; i++) worst = Math.max(worst, Math.abs(same[i] - A.data[i])); assert.ok(worst <= 1, 'deux photos identiques redonnent la même : ' + worst);
}
{ // infos de prise de vue : relues, réécrites, sans le lieu si on n'en veut pas
  const E = await import('./exif.js'), str = s => new TextEncoder().encode(s + '\0'), info = { main: [[0x10f, 2, 6, str('Canon')], [0x110, 2, 3, str('R5')]], shot: [[0x8827, 3, 1, new Uint8Array([144, 1])], [0x9003, 2, 20, str('2026:12:23 10:00:00')]], gps: [[1, 2, 2, str('N')], [2, 5, 3, new Uint8Array(24).fill(1)]] };
  const plain = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xda, 7]), all = E.writeExif(plain, info, true), no = E.writeExif(plain, info, false); assert.deepEqual(E.readExif(all), info); assert.deepEqual(E.readExif(no), { ...info, gps: [] }); assert.deepEqual([...all.slice(-3)], [0xff, 0xda, 7]); assert.deepEqual([...all.slice(0, 10)], [0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xe1]);
  assert.equal(E.readExif(plain), null); for (let i = 0; i < 300; i++) { const bad = all.slice(); for (let k = 0; k < 8; k++) bad[20 + (i * 37 + k * 53) % (bad.length - 20)] = (i * 91 + k * 17) & 255; E.readExif(bad); } // un fichier abîmé ne casse rien
}
console.log('fusion et infos ok');

{ // netteté, infos en clair, sans donnée absurde
  const M = await import('./math.js'), E = await import('./exif.js'), W = 200, img = f => { const d = new Uint8ClampedArray(W * W * 4); for (let i = 0; i < W * W; i++) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = f(i % W, i / W | 0); return d; };
  assert.ok(M.sharpness(img((x, y) => (x + y) % 8 < 4 ? 40 : 220), W, W) > 3 * M.sharpness(img((x, y) => 130 + 90 * Math.sin((x + y) / 6)), W, W)); const half = M.sharpness(img((x, y) => (x < 100 && (x + y) % 8 < 4 ? 40 : 220)), W, W); assert.ok(half > 100, 'un fond uni ne fait pas baisser la note');
  const r = (...v) => { const b = new Uint8Array(v.length * 4), d = new DataView(b.buffer); v.forEach((q, i) => d.setUint32(i * 4, q, true)); return b; }, s = t => new TextEncoder().encode(t + '\0'), q = E.facts({ main: [[0x10f, 2, 6, s('Canon')], [0x110, 2, 9, s('Canon R5')]], shot: [[0x829a, 5, 1, r(1, 250)], [0x829d, 5, 1, r(28, 10)], [0x8827, 3, 1, new Uint8Array([144, 1])], [0x9003, 2, 20, s('2026:12:23 10:05:00')], [0x920a, 5, 1, r(50, 0)]], gps: [[1, 2, 2, s('S')], [2, 5, 3, r(10, 1, 30, 1, 0, 1)], [3, 2, 2, s('E')], [4, 5, 3, r(2, 1, 0, 1, 0, 1)]] });
  assert.equal(q.camera, 'Canon R5'); assert.equal(q.speed, '1/250 s'); assert.equal(q.open, 'f/2.8'); assert.equal(q.iso, 'ISO 400'); assert.equal(q.zoom, undefined); assert.equal(q.date.getMinutes(), 5); near(q.lat, -10.5, 1e-9); near(q.lon, 2, 1e-9); assert.deepEqual(E.facts(null), {});
}
console.log('tri ok');

{ // yeux rouges et couleurs précises
  const T = await import('./tools.js'), M = await import('./math.js'), W = 120, face = (spots, bg = [214, 160, 138]) => { const d = new Uint8ClampedArray(W * W * 4); for (let i = 0; i < W * W; i++) { const x = i % W, y = i / W | 0, s = spots.find(([a, b, r]) => (x - a) ** 2 + (y - b) ** 2 < r * r); d.set([...(s ? (Math.hypot(x - s[0] - 2, y - s[1] + 2) < s[2] / 4 ? [250, 245, 240] : [205, 48, 52]) : bg), 255], i * 4); } return d; };
  const q = T.redSpot(face([[40, 60, 9], [90, 60, 9]]), W, W, 44, 57); near(q.x, 40.5, 1); near(q.y, 60.5, 1); near(q.r, 9, 1); assert.equal(T.redSpot(face([]), W, W, 60, 60), null, 'la peau n\'est pas un œil rouge'); assert.equal(T.redSpot(face([], [190, 30, 30]), W, W, 60, 60), null, 'un pull rouge non plus'); assert.equal(T.redSpot(face([[100, 100, 5]]), W, W, 20, 20), null, 'trop loin du doigt');
  const [L, a, b] = M.toLab('#ff0000'); near(L, .628, .002); near(a, .225, .002); near(b, .126, .002);
  const def = {}, c = T.cleanLook({ points: [{ c: '#12aB34', h: 500, s: 'x', w: 10 }, { c: 'red' }, null] }, def).points; assert.deepEqual(c, [{ c: '#12aB34', h: 100, s: 0, l: 0, w: 10 }]); assert.equal(T.cleanLook({ points: 'x' }, def).points, undefined); assert.equal(T.cleanLook({ points: Array(30).fill({ c: '#000000' }) }, def).points.length, 8);
  const line = [[0, 0], [1, 1]], look = points => ({ curve: { rgb: line, r: line, g: line, b: line }, points }), P = [{ c: '#112233', h: 40, s: -20, l: 0, w: 40 }]; assert.deepEqual(T.blend(look([]), look(P), 1).points, P); assert.equal(T.blend(look([]), look(P), .5).points[0].h, 20); assert.deepEqual(T.blend(look(P), look([]), 1).points, []); assert.deepEqual(T.blend(look(P), look(P), .3).points, P);
}
console.log('yeux et couleurs précises ok');
{ // marque IA : écrite puis relue par « Vérifier l'image », dans les trois formats, sans toucher à l'image
  const { mark } = await import('./exif.js'), { inspect } = await import('./check.js'), { byAI, cleanEdit } = await import('./project.js'), { crc } = await import('./zip.js'), s = t => [...t].map(c => c.charCodeAt(0)), be = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255], chunk = (t, d) => [...be(d.length), ...s(t), ...d, ...be(crc([...s(t), ...d]))];
  const jpg = [255, 216, 255, 224, 0, 4, 1, 1, 255, 225, 0, 22, ...s('Exif\0\0MM\0*\0\0\0\x08'), 0, 0, 0, 0, 0, 0, 255, 218, 0, 2, 7, 255, 217], png = [137, ...s('PNG\r\n\x1a\n'), ...chunk('IHDR', Array(13).fill(1)), ...chunk('IEND', [])], riff = (...d) => { const n = d.length + 4; return [...s('RIFF'), n & 255, n >> 8, 0, 0, ...s('WEBP'), ...d]; };
  const lossy = riff(...s('VP8 '), 10, 0, 0, 0, 0, 0, 0, 157, 1, 42, 44, 1, 200, 0), lossless = riff(...s('VP8L'), 5, 0, 0, 0, 47, 299 & 255, 299 >> 8 | (199 & 3) << 6, 199 >> 2, 16, 0), wide = riff(...s('VP8X'), 10, 0, 0, 0, 16, 0, 0, 0, 43, 1, 0, 199, 0, 0, ...s('VP8 '), 2, 0, 0, 0, 1, 2);
  for (const [name, b] of Object.entries({ jpg, png, lossy, lossless, wide })) for (const [ai, want] of [['edited', 'edited'], ['made', 'made']]) { const out = mark(new Uint8Array(b), ai), q = await inspect(new File([out], 'a.' + (/^(jpg|png)$/.test(name) ? name : 'webp'))); assert.equal(q.verdict, want, name);
    if (out[0] === 82) { const v = new DataView(out.buffer); assert.equal(v.getUint32(4, true), out.length - 8); assert.equal(String.fromCharCode(...out.slice(12, 16)), 'VP8X'); assert.ok(out[20] & 4); assert.equal(!!(out[20] & 16), name !== 'lossy', name + ' transparence'); assert.deepEqual([...out.slice(24, 30)], [43, 1, 0, 199, 0, 0], name + ' taille'); } }
  assert.deepEqual([...mark(new Uint8Array(jpg), '')], jpg); assert.deepEqual([...mark(new Uint8Array([1, 2, 3]), 'made')], [1, 2, 3]); assert.equal(mark(new Uint8Array(jpg), 'made')[9], 225, "l'EXIF reste devant");
  const none = { heals: [], strokes: [{ ai: 1 }], layers: [{ t: 'img' }] }; assert.ok(!byAI(none), "des couleurs reprises d'un modèle ne viennent pas d'une IA"); assert.ok(byAI({ ...none, strokes: [{ ai: 1, gen: 1 }] })); assert.ok(byAI({ ...none, heals: [{ ai: 1 }] })); assert.ok(!byAI({ ...none, heals: [{ ai: 1, cov: 1 }] }), "cacher n'est pas une retouche IA"); assert.equal(cleanEdit({ heals: [{ id: 'abc', ai: 1, cov: 1, x: 0, y: 0, w: 1, h: 1 }] }, {}).heals[0].cov, 1); assert.ok(byAI({ ...none, layers: [{ gen: true }] })); assert.ok(byAI({ ...none, layers: [{ src: { e: { ...none, heals: [{ ai: 1 }] } } }] }));
  const kept = cleanEdit({ strokes: [{ m: 'abc', ai: 1, gen: 1, c: '#ffffff', p: [0, 0, 1] }], layers: [{ t: 'img', id: 'abc', w: 5, h: 5, gen: true }] }, {}); assert.equal(kept.strokes[0].gen, 1); assert.equal(kept.layers[0].gen, true);
  const { readFileSync } = await import('node:fs'), at = (f, r) => r.exec(readFileSync(new URL(f, import.meta.url), 'utf8'))[1]; assert.equal(at('./app.js', /const APK = '([\d.]+)'/), at('./apps/android/app/build.gradle', /versionName '([\d.]+)'/), "le numéro de l'appli Android");
}
{ const { readable } = await import('./carte.js'); assert.equal(readable('#111111'), '#111111'); for (const c of ['#ffffff', '#f2d14b', '#ff0000']) { const v = parseInt(readable(c).slice(1), 16), l = [v >> 16, v >> 8 & 255, v & 255].reduce((n, q, i) => n + [.2126, .7152, .0722][i] * ((q / 255 + .055) / 1.055) ** 2.4, 0); assert.ok(1.05 / (l + .05) > 2.9, c); } }
console.log('marque IA ok');
{ // scanner : la feuille est trouvée, remise à plat et nettoyée
  const C = await import('./scan.js'), W = 400, H = 300, want = [[.2, .15], [.75, .22], [.85, .9], [.12, .8]], f = C.warp(want); want.forEach((p, i) => [[0, 0], [1, 0], [1, 1], [0, 1]].forEach((q, j) => { if (i === j) f(...q).forEach((v, k) => near(v, p[k], 1e-9)); }));
  const data = new Uint8ClampedArray(W * H * 4).fill(255), dot = (u, v) => { const [x, y] = f(u, v); return [x * W, y * H]; }; for (let i = 0; i < W * H; i++) { data[i * 4] = 120; data[i * 4 + 1] = 80; data[i * 4 + 2] = 50; } // table en bois
  for (let v = 0; v < 1; v += .0015) for (let u = 0; u < 1; u += .0015) { const [x, y] = dot(u, v), o = ((y | 0) * W + (x | 0)) * 4, ink = v > .3 && v < .34 && u > .2 && u < .8, light = 235 - 90 * u; data[o] = ink ? 30 : light; data[o + 1] = ink ? 30 : light; data[o + 2] = ink ? 30 : light * .92; } // feuille à l'ombre d'un côté, avec une ligne d'encre
  const got = C.findPage({ data, width: W, height: H }); assert.ok(got, 'feuille trouvée'); got.forEach(([x, y], i) => { near(x, want[i][0], .012); near(y, want[i][1], .012); });
  assert.equal(C.findPage({ data: new Uint8ClampedArray(W * H * 4).fill(40), width: W, height: H }), null, 'image sombre sans feuille'); assert.ok(C.convex(C.EDGE)); assert.ok(!C.convex([C.EDGE[0], C.EDGE[2], C.EDGE[1], C.EDGE[3]]), 'coins croisés');
  assert.deepEqual(C.sizeOf([[0, 0], [1, 0], [1, 1], [0, 1]], 1000, 1350, 3508), [2481, 3508], 'proche du A4'); assert.deepEqual(C.sizeOf([[0, 0], [1, 0], [1, 1], [0, 1]], 1000, 1000, 500), [500, 500]);
  for (const mode of ['color', 'ink']) { const r = C.flatten({ data, width: W, height: H }, got, 280, 396), at = (u, v) => r.data[(Math.round(v * 396) * 280 + Math.round(u * 280)) * 4]; C.clean(r, mode); for (const u of [.1, .5, .9]) for (const v of [.1, .6, .92]) assert.ok(at(u, v) > 235, `papier ${mode} ${u} ${v} : ${at(u, v)}`); assert.ok(at(.5, .32) < 60, 'encre ' + at(.5, .32)); }
}
{ // PDF à trois pages : chaque objet est bien là où la table le dit
  const X = await import('./export.js'), s = new TextDecoder('latin1').decode(await X.pdf([[300, 600], [600, 300], [1811, 2560]].map(([w, h], i) => ({ jpeg: new Uint8Array(5 + i), w, h }))).arrayBuffer()), at = [...s.slice(s.lastIndexOf('xref\n0')).matchAll(/^(\d{10}) 00000 n/gm)].map(m => +m[1]);
  assert.equal(at.length, 11); at.forEach((o, i) => assert.ok(s.startsWith(`${i + 1} 0 obj`, o), 'objet ' + (i + 1))); assert.ok(s.includes('/Count 3')); assert.equal(+/startxref\n(\d+)/.exec(s)[1], s.lastIndexOf('xref\n0')); assert.ok(/MediaBox\[0 0 595\.\d+ 841\.89\]/.test(s), 'A4');
}
console.log('scanner ok');
{ // Cacher : rien de la zone peinte ne reste, et les carrés ne laissent qu'une moyenne
  const { cover } = await import('./heal.js'), { wifiText } = await import('./carte.js'), gw = 60, gh = 40, hole = Uint8Array.from({ length: gw * gh }, (_, i) => +(i % gw > 40 && i % gw < 58 && i / gw > 20 && i / gw < 38)), image = { data: Uint8ClampedArray.from({ length: gw * gh * 4 }, (_, i) => (i >> 2) % 2 * 255) };
  for (const black of [true, false]) { const [at, m] = cover(hole, image, gw, gh, black), seen = new Set(); hole.forEach((v, i) => { if (!v) return; const p = (Math.floor(i / gw - at.y * gh + 1e-6) * m.w + Math.round(i % gw - at.x * gw)) * 4; assert.equal(m.d[p + 3], 255); seen.add(m.d[p]); }); assert.ok(at.cov); assert.ok(black ? seen.size === 1 && seen.has(0) : [...seen].every(v => v > 90 && v < 165), 'carrés moyens'); }
  assert.equal(cover(new Uint8Array(gw * gh), image, gw, gh), null); assert.equal(wifiText('Chez;moi', 'a"b\\c:d'), 'WIFI:T:WPA;S:Chez\\;moi;P:a\\"b\\\\c\\:d;;'); assert.equal(wifiText('Libre', ''), 'WIFI:T:nopass;S:Libre;;'); assert.equal(wifiText('', 'x'), '');
}
console.log('cacher et wifi ok');
{ // Projet rangé dans une photo : la photo reste une photo, le projet ressort entier ; une photo normale n'en contient pas
  const { wrap, inside } = await import('./project.js'), jpeg = new Uint8Array([255, 216, 1, 2, 3, 255, 217]), all = new Blob(['VIRAGE01', new Uint8Array(300).fill(7)]), f = new File([wrap(jpeg, all)], 'plage.virage.jpg', { type: 'image/jpeg' }), got = await inside(f);
  assert.deepEqual(new Uint8Array(await f.slice(0, 7).arrayBuffer()), jpeg); assert.equal(got.name, 'plage.virage'); assert.equal(got.photo, f); assert.deepEqual(await got.arrayBuffer(), await all.arrayBuffer());
  assert.equal(await inside(new File([jpeg, new Uint8Array(90)], 'a.jpg', { type: 'image/jpeg' })), null); assert.equal(await inside(new File([jpeg, 'VIRAGEIN', new Uint32Array([4e9])], 'coupe-pendant-un-envoi.jpg')), null);
}
console.log('projet dans une photo ok');
{ // QR code : un fond foncé est éclairci, et l'encre garde un contraste de 3 avec lui
  const { readable, pale, QRS, DOTS, EYES, FRAMES, SHAPES } = await import('./carte.js'), lum = c => [1, 3, 5].reduce((n, i, k) => { const q = parseInt(c.slice(i, i + 2), 16) / 255; return n + [.2126, .7152, .0722][k] * (q <= .04045 ? q / 12.92 : ((q + .055) / 1.055) ** 2.4); }, 0);
  for (const c of ['#000000', '#d8455b', '#0000ff', '#f2d14b', '#ffffff']) { const f = lum(pale(c)); assert.ok(f >= .3, c); for (const i of ['#ffffff', '#f2d14b', '#111111']) assert.ok((f + .05) / (lum(readable(i, f)) + .05) >= 3, i + ' sur ' + c); } assert.equal(pale('#ffffff'), '#ffffff'); for (const c of ['#d8455b', '#3f8fd0', '#8f6bd8', '#8a5a3c']) assert.equal(readable(c), c, 'couleur choisie gardée');
  for (const [n, l] of Object.entries(QRS)) assert.ok(l.dots in DOTS && (l.frame in FRAMES || l.frame in SHAPES) && (!l.eye || l.eye in EYES), n);
}
console.log('qr perso ok');
for (const k of ['ring', 'stack', 'loose']) for (const n of [1, 3, 5, 8]) for (const [w, h] of [[1080, 1350], [1920, 1080], [1080, 1080]]) for (const o of Y.arrange(k, n, w, h, 'pola')) { // polaroïd : carré, et la carte entière, bande du bas comprise, reste dans l'image
  const g = Math.max(w, h), s = o.s * g, m = s * o.bw / 100, r = o.a * Math.PI / 180, hw = s / 2 + m, ys = [-s / 2 - m, s / 2 + 4 * m]; assert.equal(o.ar, 1);
  for (const u of [-hw, hw]) for (const v of ys) { const X = o.x * w + u * Math.cos(r) - v * Math.sin(r), Z = o.y * h + u * Math.sin(r) + v * Math.cos(r); assert.ok(Math.abs(X) <= w * .505 && Math.abs(Z) <= h * .505, JSON.stringify([k, n, w, h, X / w, Z / h])); }
}
console.log('polaroïds ok');
{ // habillage changé à la main : appliqué aux photos, sans rien d'étranger sur le calque ; une photo penchée reste dans sa case
  const [a] = Y.arrange('grid', 1, 1000, 1000, 'pola', null, { own: { ar: 0, bd: '', pola: false, rd: 30, bg: ['#fff'], tilt: 10 } }); assert.ok(!a.bd && !a.pola && a.rd === 30 && !('bg' in a) && !('tilt' in a) && a.a === -10); assert.equal(Y.backdrop('pola', false), false); assert.equal(Y.backdrop('pola', ['#123456']).c, '#123456'); assert.equal(Y.backdrop('pola').c, Y.SKINS.pola.bg[0]);
  for (const ar of [.75, 1, 4 / 3]) for (const o of Y.arrange('grid', 4, 1600, 900, 'none', null, { gap: 0, own: { ar, tilt: 15 } })) { const t = Math.abs(o.a) * Math.PI / 180, w = o.s * 1600, h = w / ar; assert.ok(w * Math.cos(t) + h * Math.sin(t) <= 801 && w * Math.sin(t) + h * Math.cos(t) <= 451); }
}
{ const { angleOf } = await import('./carte.js'); assert.deepEqual([undefined, '', 'v', 'h', 0, 200].map(angleOf), [45, 45, 90, 0, 0, 200], 'dégradé du QR code : anciens sens et angle libre'); }
console.log('habillage ok');
