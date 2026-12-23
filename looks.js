// Styles fournis, rangés par ambiance. Ce sont de simples réglages : tout reste modifiable après.
const line = () => [[0, 0], [1, 1]], rgb = (...p) => ({ rgb: p, r: line(), g: line(), b: line() }), faded = rgb([0, .07], [.25, .24], [.75, .78], [1, .95]), soft = rgb([0, .03], [.3, .33], [.7, .74], [1, .98]), hard = rgb([0, 0], [.25, .17], [.75, .84], [1, 1]);
export const LOOKS = {
  'Tous les jours': {
    'Net et vif': { con: 18, hi: -30, sh: 25, tex: 20, cla: 18, vib: 25, sha: 30 },
    'Naturel': { con: 8, hi: -20, sh: 18, vib: 14, tex: 8 },
    'Lumineux': { exp: .35, hi: -35, sh: 40, wh: 15, vib: 18, con: -5 },
    'Contre-jour': { exp: .25, hi: -65, sh: 75, bl: -12, vib: 15, cla: 10 },
    'Doux': { con: -14, cla: -18, sh: 18, hi: -15, vib: 10, curve: soft },
    'Pop': { con: 22, vib: 45, sat: 8, cla: 14, bl: -12, wh: 10 },
  },
  'Portrait': {
    'Peau douce': { tex: -30, cla: -12, exp: .12, hi: -20, sh: 18, vib: 8, l1: 12, s1: -8 },
    'Studio': { con: 16, hi: -18, sh: 8, tex: -8, l1: 10, s1: -6, vig: -22, sha: 22 },
    'Beige': { temp: 14, sat: -18, con: -10, sh: 22, l1: 10, s3: -45, s5: -35, ghH: 75, ghS: 14 },
    'Hâlé': { temp: 16, tint: 4, vib: 18, s1: 16, l1: -6, hi: -20, ghH: 65, ghS: 14 },
    'Mode froide': { temp: -12, con: 20, sat: -14, l1: 14, bl: -12, gsH: 250, gsS: 16 },
  },
  'Paysage': {
    'Or du soir': { exp: .15, temp: 28, tint: 6, hi: -35, sh: 20, vib: 20, h1: -8, s2: 15, gsH: 260, gsS: 12, ghH: 70, ghS: 25 },
    'Ciel profond': { hi: -55, l5: -30, s5: 24, h5: -4, con: 14, cla: 16, vib: 12 },
    'Forêt': { h3: 14, s3: -18, l3: -12, h2: 18, con: 12, sh: 12, gsH: 160, gsS: 14, temp: -5 },
    'Automne': { h3: -55, h2: -22, s2: 20, s1: 20, temp: 12, con: 12, vib: 14 },
    'Océan': { h4: 10, h5: -12, s4: 24, s5: 14, l5: -8, temp: -8, cla: 12, ghH: 85, ghS: 10 },
    'Neige': { temp: -10, exp: .2, hi: -30, wh: 16, cla: 14, s5: -16, vib: 8 },
    'Désert': { temp: 24, h1: -6, s1: 18, s5: -28, con: 14, cla: 12, ghH: 65, ghS: 18 },
    'Brume froide': { temp: -22, con: -15, deh: -22, sat: -20, bl: 15, gsH: 240, gsS: 18 },
  },
  'Argentique': {
    'Pellicule': { con: -12, hi: -25, sh: 20, sat: -12, gra: 32, curve: faded, gsH: 200, gsS: 14, ghH: 75, ghS: 14 },
    'Diapo': { con: 26, sat: 10, s5: 22, s0: 14, bl: -16, gra: 14, curve: hard },
    'Été 76': { temp: 20, con: -8, sat: -8, curve: faded, ghH: 80, ghS: 28, gsH: 25, gsS: 16, gra: 26, vig: -14 },
    'Instantané': { exp: .2, con: -18, sat: -16, curve: rgb([0, .12], [.3, .34], [.8, .84], [1, .93]), gsH: 215, gsS: 24, ghH: 90, ghS: 20, vig: -20, gra: 18 },
    'Film périmé': { tint: 16, con: -14, sat: -20, curve: faded, gsH: 330, gsS: 26, ghH: 110, ghS: 18, gra: 48, graSize: 40 },
    'Cross': { con: 24, curve: { rgb: line(), r: [[0, 0], [.3, .22], [.7, .8], [1, 1]], g: [[0, 0], [.3, .27], [.7, .76], [1, 1]], b: [[0, .14], [1, .86]] } },
  },
  'Cinéma': {
    'Cinéma': { con: 14, hi: -30, vib: 8, sat: -10, s3: -35, h5: -18, gsH: 215, gsS: 38, ghH: 60, ghS: 30, vig: -18 },
    'Néon': { con: 24, sat: 14, s6: 30, s7: 34, h5: 14, gsH: 285, gsS: 44, ghH: 345, ghS: 24, bl: -14 },
    'Thriller': { exp: -.2, con: 26, sat: -36, temp: -14, gsH: 195, gsS: 34, vig: -32, cla: 20 },
    'Western': { temp: 26, con: 22, sat: -14, s5: -50, s3: -40, gsH: 45, gsS: 22, ghH: 80, ghS: 28, vig: -22 },
    'Nuit américaine': { exp: -1, temp: -36, sat: -28, con: 14, hi: -34, gsH: 262, gsS: 34, vig: -20 },
    'Conte': { cla: -34, vib: 22, sh: 26, ghH: 85, ghS: 22, gsH: 300, gsS: 16, exp: .15 },
  },
  'Couleurs douces': {
    'Pastel': { exp: .3, con: -25, sh: 35, bl: 25, sat: -15, vib: 20, cla: -15, ghH: 20, ghS: 10 },
    'Barbe à papa': { exp: .25, con: -18, vib: 16, h5: 22, h0: -14, gsH: 310, gsS: 24, ghH: 350, ghS: 18, bl: 18 },
    'Menthe': { con: -12, h3: 26, s3: -14, gsH: 180, gsS: 22, ghH: 110, ghS: 10, bl: 14, vib: 10 },
    'Lavande': { con: -12, tint: 8, gsH: 295, gsS: 28, ghH: 320, ghS: 12, bl: 16, sat: -8 },
    'Crème': { temp: 10, sat: -28, con: -14, curve: faded, ghH: 90, ghS: 22 },
  },
  'Noir et blanc': {
    'Noir et blanc': { sat: -100, con: 22, hi: -20, cla: 15 },
    'Noir profond': { sat: -100, con: 45, bl: -35, wh: 20, cla: 30, gra: 28, vig: -28 },
    'Gris perle': { sat: -100, con: -14, sh: 24, bl: 18, exp: .15 },
    'Reportage': { sat: -100, con: 34, tex: 24, cla: 26, gra: 44, graSize: 34 },
    'Sépia': { sat: -100, con: 10, gaH: 72, gaS: 42, gra: 14 },
    'Sélénium': { sat: -100, con: 18, gaH: 330, gaS: 24 },
    'Cyanotype': { sat: -100, con: 20, gaH: 255, gaS: 66, curve: soft },
    'Vanadium': { sat: -100, con: 14, gaH: 160, gaS: 34 },
  },
};
export const PRESETS = Object.assign({}, ...Object.values(LOOKS));
