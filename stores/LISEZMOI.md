# Mettre Virage sur Windows, Android et Apple

Tout part d'une seule chose : l'app en ligne, en HTTPS. Les boutiques emballent cette adresse.

## 0. Mettre en ligne

Prends Cloudflare Pages plutôt que GitHub Pages. Raisons : la fonction « Ton avis » (Discord) y marche, et le fichier `/.well-known/assetlinks.json` demandé par Android doit être à la racine du domaine, ce qu'une page de projet GitHub ne permet pas.

Pour publier ou mettre à jour : `sh publier.sh nom-du-site`, depuis le dossier du projet, après avoir enregistré avec git.

Dès cette étape, tout le monde peut installer Virage sans boutique, avec le bouton « Installer l'app ».

## 1. Windows (Microsoft Store)

- Compte particulier : gratuit, à ouvrir depuis https://storedeveloper.microsoft.com (pièce d'identité et selfie demandés).
- Réserve le nom « Virage » dans Partner Center et note les trois valeurs « Identité du produit ».
- Sur https://www.pwabuilder.com, donne l'adresse du site, choisis Windows, colle ces trois valeurs, puis envoie le paquet obtenu dans Partner Center.

## 2. Android (Play Store)

- Compte : 25 $ une fois, identité vérifiée.
- Sur PWABuilder, choisis Android. Garde le fichier de clé et ses mots de passe en lieu sûr, jamais dans ce dépôt.
- Envoie le fichier `.aab` dans Play Console.
- Dans Play Console, copie l'empreinte SHA-256 de la clé de signature de l'app (pas celle de la clé d'envoi). Mets-la dans `.well-known/assetlinks.json` avec le nom du paquet. Sans ce fichier, une barre d'adresse reste visible.
- Compte personnel créé après le 13 novembre 2023 : 12 testeurs inscrits pendant 14 jours de suite avant de pouvoir publier.

## 3. iPhone et iPad (App Store)

- Compte : 99 $ par an.
- Il faut un Mac avec Xcode, ou un Mac loué en ligne, pour fabriquer et envoyer l'app.
- Risque de refus : la règle 4.2 d'Apple écarte les sites simplement emballés. Virage a de quoi se défendre (tout marche hors ligne, calcul sur l'appareil), mais rien n'est garanti.
- L'app emballée pour iOS n'a jamais été essayée. À tester sur un vrai iPhone avant de payer : ouvre le site dans Safari, puis « Sur l'écran d'accueil ».

## Textes de la fiche

**Nom** : Virage, retouche photo

**Phrase courte** : Retouche photo gratuite, calques, montages et IA, directement sur ton appareil.

**Description**

> Virage retouche tes photos sur ton appareil. Pas de compte, pas de pub, pas de filigrane.
>
> Lumière, courbes, couleurs, 44 styles, préréglages Lightroom et filtres .cube. Calques avec textes, formes, images et dégradés. Montages, fusion de rafales, vidéos en musique, photos d'identité.
>
> Des IA détourent un sujet, effacent un objet ou mettent en couleurs une vieille photo. Elles se téléchargent à la première utilisation, puis marchent sans connexion.
>
> Lit les RAW, JPEG, PNG, HEIC, TIFF, WebP, AVIF et JPEG XL.

**Name** : Virage, photo editor

**Short text** : Free photo editing, layers, collages and AI, right on your device.

**Description (English)**

> Virage edits your photos on your device. No account, no ads, no watermark.
>
> Light, curves, colours, 44 styles, Lightroom presets and .cube filters. Layers with text, shapes, images and gradients. Collages, burst merging, videos with music, ID photos.
>
> On-device AI cuts out a subject, erases an object or colours an old photo. Each model downloads on first use, then works offline.
>
> Opens RAW, JPEG, PNG, HEIC, TIFF, WebP, AVIF and JPEG XL.

**Images** : dossier `captures` (bannière Play Store 1024×500, PC 1920×1080, téléphone 1080×1920). Icône : `../site/icons/512.png`.

**Questions sur les données** : les photos ne partent que si la personne crée un « Lien Virage » : chiffrées, illisibles pour l'éditeur, effacées après 7 jours. « Ton avis » envoie, si la personne le décide : message, note, contact facultatif, et pour un bug une capture et des infos techniques. Une fois par jour au plus, l'app envoie aussi une statistique anonyme (système, appli installée ou non, première ouverture), qu'on peut désactiver : à déclarer comme « interactions avec l'app », non liées à l'utilisateur. Adresse à donner pour la vie privée : `confidentialite.html` (ou `privacy.html`).

**Apple** : ces captures et cette icône sont prévues pour Windows et Android. App Store Connect demande ses propres tailles : images à refaire à ce moment-là.

Sources vérifiées le 23 décembre 2026 : [Microsoft](https://learn.microsoft.com/en-us/windows/apps/publish/whats-new-individual-developer), [Google, tests](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en), [Google, prix](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en), [Chrome, lien site et app](https://developer.chrome.com/docs/android/trusted-web-activity/android-for-web-devs), [Apple, prix](https://developer.apple.com/programs/enroll/), [Apple, règles](https://developer.apple.com/app-store/review/guidelines/), [PWABuilder, questions](https://github.com/pwa-builder/pwabuilder/blob/main/docs/builder/faq.md).
