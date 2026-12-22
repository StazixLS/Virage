# Virage

Retouche photo gratuite dans le navigateur, installable sur PC, Android, iPhone et iPad. Les photos restent sur l'appareil.

- Lumière, courbes, couleurs, effets, détail, perspective, six zones de réglage
- Effacer un objet, coloriser du noir et blanc, texte, images, montages
- Préréglages Lightroom (.xmp, .lrtemplate), courbes Photoshop (.acv), filtres .cube
- Lecture des RAW, HEIC, TIFF… ; export JPEG, PNG, WebP, AVIF, JPEG XL, TIFF 16 bits, BMP, PDF
- Projet `.virage` pour reprendre une retouche ailleurs

## Lancer

Il faut Node.js, rien d'autre à installer.

```
node serve.mjs
```

Puis http://localhost:5178. Tests des calculs : `node test.mjs`.

## Fichiers

`engine.js` calcule l'image sur la carte graphique, `app.js` gère l'interface, `export.js` écrit les fichiers, `fill.js` efface et colorise, `project.js` lit et écrit les projets. Les bibliothèques incluses sont listées dans `vendor/LISEZMOI.md`.

## Licence

Tous droits réservés, voir [LICENSE.txt](LICENSE.txt). Les composants tiers gardent leur licence.
