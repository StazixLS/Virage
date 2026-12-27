#!/bin/sh
# Publie la dernière version enregistrée dans git sur Cloudflare Pages : sh publier.sh nom-du-site
# « sh publier.sh » tout court prépare seulement le dossier .site
set -e
cd "$(dirname "$0")"
rm -rf .site && mkdir .site
git archive HEAD:site | tar -x -C .site
git archive HEAD LICENSE.txt stores/captures | tar -x -C .site
git rev-parse --short HEAD > .site/version.txt # l'appli ouverte s'en sert pour savoir qu'elle est dépassée
[ -z "$1" ] || npx wrangler pages deploy .site --project-name "$1" --branch main
