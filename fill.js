// Calculs lourds sur de petites images, lancés dans fill.worker.js. Aucun modèle, aucun envoi : tout vient de la photo.

// Efface un objet : cherche, pour chaque point du trou, l'endroit de la photo qui prolonge le mieux ce qui l'entoure (PatchMatch, plusieurs échelles).
// Renvoie { x, y, w, h, off } : pour chaque point de la fenêtre, le décalage (dx, dy) vers le point à recopier, 0 hors du trou.
// guided : le trou contient déjà une ébauche (celle de l'IA) ; on la suit en la refaisant avec de vrais morceaux de la photo.
export function fillHole({ data, width, height }, hole, seed = 1, guided = false) {
  const R = 3; let rnd = seed * 7919 % 2147483647 || 1; const rand = () => (rnd = rnd * 48271 % 2147483647) / 2147483647;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (hole[y * width + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) throw new Error('rien à effacer');
  const m = Math.max(48, Math.round(1.2 * Math.max(x1 - x0, y1 - y0))); x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(width, x1 + m + 1); y1 = Math.min(height, y1 + m + 1);
  const W = x1 - x0, H = y1 - y0, base = { w: W, h: H, c: new Float32Array(W * H * 3), k: new Uint8Array(W * H) };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, j = (y + y0) * width + x + x0; base.k[i] = hole[j]; for (let q = 0; q < 3; q++) base.c[i * 3 + q] = data[j * 4 + q]; }

  const levels = [base];
  for (let l = base; Math.min(l.w, l.h) > 40 && levels.length < (guided ? 3 : 6);) { // moitié : un point est troué dès qu'un des quatre l'est
    const w = l.w >> 1, h = l.h >> 1, n = { w, h, c: new Float32Array(w * h * 3), k: new Uint8Array(w * h) };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; for (const j of [0, 1, l.w, l.w + 1]) { const s = (2 * y * l.w + 2 * x) + j; n.k[i] |= l.k[s]; for (let q = 0; q < 3; q++) n.c[i * 3 + q] += l.c[s * 3 + q] / 4; } }
    levels.push(n); l = n;
  }
  const sources = l => { // centres dont tout le voisinage est intact
    const { w, h, k } = l, ok = new Uint8Array(w * h), list = [];
    for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) { let bad = 0; for (let j = -R; j <= R && !bad; j++) for (let i = -R; i <= R; i++) bad |= k[(y + j) * w + x + i]; if (!bad) { ok[y * w + x] = 1; list.push(y * w + x); } }
    return { ok, list };
  };
  while (levels.length > 1 && sources(levels.at(-1)).list.length < 60) levels.pop();

  let nnf = null, prev = null;
  for (let n = levels.length - 1; n >= 0; n--) {
    const l = levels[n], { w, h, c, k } = l, { ok, list } = sources(l); if (!list.length) throw new Error("La zone est trop grande par rapport à la photo. Efface l'objet en plusieurs fois.");
    const targets = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let near = 0; for (let j = Math.max(0, y - R); j <= Math.min(h - 1, y + R) && !near; j++) for (let i = Math.max(0, x - R); i <= Math.min(w - 1, x + R); i++) near |= k[j * w + i]; if (near) targets.push(y * w + x); }
    if (!prev && !guided) { // première image : on remplit depuis les bords
      let left = []; const done = Uint8Array.from(k, v => !v); for (let i = 0; i < k.length; i++) if (k[i]) left.push(i);
      while (left.length) { const now = []; left = left.filter(i => { const x = i % w, y = (i / w) | 0, s = [0, 0, 0]; let t = 0; for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const X = x + a, Y = y + b, j = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && done[j]) { t++; for (let q = 0; q < 3; q++) s[q] += c[j * 3 + q]; } } if (!t) return true; now.push([i, s.map(v => v / t)]); return false; }); if (!now.length) break; for (const [i, s] of now) { done[i] = 1; c.set(s, i * 3); } }
    }
    const cur = new Int32Array(w * h).fill(-1), cost = new Float32Array(w * h);
    const dist = (t, s, best) => { // compare deux voisinages ; ce qui est connu compte plus que ce qui est inventé
      const tx = t % w, ty = (t / w) | 0; let d = 0;
      for (let j = -R; j <= R; j++) { const Y = Math.min(h - 1, Math.max(0, ty + j)); for (let i = -R; i <= R; i++) { const a = Y * w + Math.min(w - 1, Math.max(0, tx + i)), b = (s + j * w + i) * 3, e = a * 3, r = c[e] - c[b], g = c[e + 1] - c[b + 1], u = c[e + 2] - c[b + 2]; d += (r * r + g * g + u * u) * (k[a] && !guided ? .35 : 1); } if (d >= best) return Infinity; }
      return d;
    };
    for (const t of targets) { let s = -1; if (prev) { const x = t % w, y = (t / w) | 0, u = Math.min(prev.w - 1, x >> 1), v = Math.min(prev.h - 1, y >> 1), p = nnf[v * prev.w + u]; if (p >= 0) { const X = (p % prev.w) * 2 + (x & 1), Y = ((p / prev.w) | 0) * 2 + (y & 1); if (X < w && Y < h && ok[Y * w + X]) s = Y * w + X; } } cur[t] = s < 0 ? list[(rand() * list.length) | 0] : s; }
    const vote = () => { // chaque point du trou prend la moyenne des voisinages qui le couvrent, les plus ressemblants d'abord
      const sum = new Float32Array(w * h * 3), wt = new Float32Array(w * h), mid = targets.map(t => cost[t]).sort((a, b) => a - b)[targets.length >> 1] + 1;
      for (const t of targets) { const q = Math.exp(-cost[t] / mid * 2) + 1e-6, tx = t % w, ty = (t / w) | 0; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const X = tx + i, Y = ty + j; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const a = Y * w + X; if (!k[a]) continue; const b = (cur[t] + j * w + i) * 3; for (let z = 0; z < 3; z++) sum[a * 3 + z] += c[b + z] * q; wt[a] += q; } }
      for (let i = 0; i < wt.length; i++) if (wt[i]) for (let z = 0; z < 3; z++) c[i * 3 + z] = sum[i * 3 + z] / wt[i];
    };
    if (prev) vote();
    for (let em = 0, turns = n === levels.length - 1 ? 14 : n ? 6 : 3; em < turns; em++) {
      for (const t of targets) cost[t] = dist(t, cur[t], Infinity);
      for (let pass = 0; pass < 3; pass++) {
        const dir = pass % 2 ? 1 : -1;
        for (let a = 0; a < targets.length; a++) {
          const t = targets[dir < 0 ? a : targets.length - 1 - a], tx = t % w, test = s => { if (s >= 0 && s < ok.length && ok[s] && s !== cur[t]) { const d = dist(t, s, cost[t]); if (d < cost[t]) { cost[t] = d; cur[t] = s; } } };
          if (tx + dir >= 0 && tx + dir < w && cur[t + dir] >= 0) test(cur[t + dir] - dir);
          const v = t + dir * w; if (v >= 0 && v < cur.length && cur[v] >= 0) test(cur[v] - dir * w);
          for (let r = Math.max(w, h); r > 1; r /= 2) { const X = Math.round(cur[t] % w + (rand() * 2 - 1) * r), Y = Math.round(((cur[t] / w) | 0) + (rand() * 2 - 1) * r); if (X >= 0 && Y >= 0 && X < w && Y < h) test(Y * w + X); }
        }
      }
      vote();
    }
    nnf = cur; prev = l;
  }
  const off = new Int16Array(W * H * 2);
  for (let i = 0; i < base.k.length; i++) if (base.k[i]) { off[i * 2] = nnf[i] % W - i % W; off[i * 2 + 1] = ((nnf[i] / W) | 0) - ((i / W) | 0); }
  return { x: x0, y: y0, w: W, h: H, off };
}

// Accorde les morceaux recopiés à la lumière de l'ébauche : le détail vient de copy, les tons larges de draft. Renvoie un RVBA, opaque dans le trou seulement.
export function relight(draft, { copy, hole }, r) {
  const { width: w, height: h, data: a } = draft, b = copy.data, n = w * h, out = new Uint8Array(n * 4);
  const soft = d => { // moyenne glissante, deux passages dans chaque sens
    let o = new Float32Array(n * 3), t = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[i * 3 + c] = d[i * 4 + c];
    for (let pass = 0; pass < 4; pass++) { const [len, rows, s, u] = pass % 2 ? [h, w, w, 1] : [w, h, 1, w]; for (let j = 0; j < rows; j++) for (let c = 0; c < 3; c++) { const at = i => (j * u + (i < 0 ? 0 : i >= len ? len - 1 : i) * s) * 3 + c; let q = 0; for (let i = -r; i <= r; i++) q += o[at(i)]; for (let i = 0; i < len; i++) { t[at(i)] = q / (2 * r + 1); q += o[at(i + r + 1)] - o[at(i - r)]; } } [o, t] = [t, o]; }
    return o;
  }, A = soft(a), B = soft(b);
  for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.min(255, Math.max(0, hole[i] ? b[i * 4 + c] + A[i * 3 + c] - B[i * 3 + c] : a[i * 4 + c])); out[i * 4 + 3] = hole[i] ? 255 : 0; }
  return out;
}

// Colorise : chaque touche de couleur s'étend jusqu'aux contours de la photo (distance qui coûte cher à traverser un bord).
// marks : image RVBA des touches, transparente ailleurs. Renvoie une image RVBA opaque.
export function spread({ data, width: w, height: h }, marks) {
  const n = w * h, y = new Float32Array(n), groups = new Map();
  for (let i = 0; i < n; i++) {
    y[i] = (.2126 * data[i * 4] + .7152 * data[i * 4 + 1] + .0722 * data[i * 4 + 2]) / 255; if (marks[i * 4 + 3] < 200) continue;
    const q = [0, 1, 2].map(c => marks[i * 4 + c]); let g = [...groups.values()].find(v => Math.hypot(...v.c.map((a, c) => a - q[c])) < 14); if (!g && groups.size < 24) groups.set(groups.size, g = { c: q, at: [] }); g?.at.push(i);
  }
  const out = new Uint8ClampedArray(n * 4); if (!groups.size) return out;
  const sum = new Float32Array(n * 3), wt = new Float32Array(n), STEP = .004, TOP = 4096;
  for (const { c, at } of groups.values()) { // Dijkstra à paliers entiers
    const d = new Uint16Array(n).fill(65535), queue = Array.from({ length: TOP }, () => []); for (const i of at) { d[i] = 0; queue[0].push(i); }
    for (let t = 0; t < TOP; t++) for (let z = 0; z < queue[t].length; z++) {
      const i = queue[t][z]; if (d[i] !== t) continue; const x = i % w;
      for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) { if (j < 0 || j >= n) continue; const e = t + 1 + Math.round(Math.max(0, Math.abs(y[j] - y[i]) - .008) / STEP); if (e < d[j] && e < TOP) { d[j] = e; queue[e].push(j); } }
    }
    for (let i = 0; i < n; i++) { const k = 1 / (1 + d[i]) ** 4 + 1e-20; wt[i] += k; for (let q = 0; q < 3; q++) sum[i * 3 + q] += c[q] * k; }
  }
  for (let i = 0; i < n; i++) { for (let q = 0; q < 3; q++) out[i * 4 + q] = sum[i * 3 + q] / wt[i]; out[i * 4 + 3] = 255; }
  return out;
}
