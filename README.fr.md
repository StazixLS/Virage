# Virage

[English](README.md)

![Une photo ouverte dans Virage](stores/captures/pc-1.png)

Retouche photo gratuite dans le navigateur, installable sur PC, Android, iPhone et iPad : [virage-photo.pages.dev](https://virage-photo.pages.dev). Les photos restent sur l'appareil.

- Lumière, courbes, couleurs, effets, détail, perspective, six zones de réglage
- Isoler un sujet, flouter ou changer le fond, effacer un objet, coloriser du noir et blanc : des IA qui tournent sur l'appareil
- Calques (texte, formes, images, dégradés) à peindre et régler un par un, montages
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

L'application est dans `site/` : `engine.js` calcule l'image sur la carte graphique, `app.js` gère l'interface, `export.js` écrit les fichiers, `ai.js` lance les IA du dossier `ia`, `project.js` lit et écrit les projets. Les bibliothèques incluses sont listées dans [site/vendor/LISEZMOI.md](site/vendor/LISEZMOI.md).

## Mettre en ligne

Tout le dossier `site/` est statique : n'importe quel hébergeur en HTTPS convient. Aucun fichier ne dépasse 25 Mo.

« Ton avis » (notes, bugs, idées) a besoin en plus de la fonction `functions/api/report.js`, faite pour Cloudflare Pages, qui la trouve toute seule. Dans Pages, Settings, Variables and Secrets, ajoute en secret :

- `DISCORD_WEBHOOK` : l'adresse du webhook d'un salon Discord ; ou
- `DISCORD_BOT_TOKEN` et `DISCORD_USER_ID` : un bot qui envoie un message privé. Avec `DISCORD_PUBLIC_KEY` en plus, chaque message a un bouton « Supprimer » (adresse à donner à Discord : `https://<site>/api/interact`).

Limites par adresse : 5 envois par heure, dont 2 idées et 3 bugs par jour, et 1 note par semaine. `BETA_CODES` (facultatif, plusieurs codes séparés par des virgules) les remonte à 40 par heure pour tes testeurs.

Ne mets jamais ces valeurs dans le code. Si le site est hébergé ailleurs, change `REPORT_URL` dans `site/app.js` et ajoute la variable `ALLOW_ORIGIN` avec l'adresse du site.

**Tableau de bord** : `site/tableau.html` montre combien d'appareils ouvrent Virage, sur quel système, et combien de retours arrivent. Les compteurs sont dans une base D1 (`wrangler.toml`, liaison `STATS`), à créer une fois : `wrangler d1 create virage-stats`, puis `wrangler d1 execute virage-stats --remote --file stats.sql`. La page s'ouvre avec la clé `STATS_KEY` (secret, 12 caractères au moins). La changer déconnecte tout le monde.

**Liens de partage** : `functions/api/envoi/` garde les photos chiffrées dans un bucket R2 (`ENVOIS` dans `wrangler.toml`), à créer une fois : `wrangler r2 bucket create virage-envois`, puis `wrangler r2 bucket lifecycle add virage-envois effacer "" --expire-days 8`. Limites : 5 liens par jour et par adresse, 50 photos et 200 Mo par lien, 5 Go en tout. Pour couper un lien signalé : `wrangler d1 execute virage-stats --remote --command "DELETE FROM envois WHERE id = '<numéro>'"`. Pour tout arrêter : enlève le bloc `r2_buckets` et republie.

## Windows, Play Store, App Store

La marche à suivre, les textes et les images sont dans [stores/LISEZMOI.md](stores/LISEZMOI.md).

## Licence

Tous droits réservés, voir [LICENSE.txt](LICENSE.txt). Les composants tiers gardent leur licence.
