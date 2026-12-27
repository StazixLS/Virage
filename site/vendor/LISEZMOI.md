# Bibliothèques incluses, non modifiées

| Dossier | Version | Source | Licence |
|---|---|---|---|
| flashraw | 0.7.0 (npm `flashraw`, fichiers utiles seulement) | https://github.com/ybouane/flashraw | MIT |
| libheif | 1.23.7 (npm `libheif-js`) | https://github.com/catdad-experiments/libheif-js | LGPL-3.0 |
| utif | commit d5f4afe | https://github.com/photopea/UTIF.js | MIT |
| jsquash | avif 2.1.1, jxl 1.3.0, webp 1.5.0 (npm `@jsquash/*`, encodeurs sans threads et décodeur JXL) | https://github.com/jamsinclair/jSquash | Apache-2.0 |

La police `../fonts/archivo.woff2` est Archivo (npm `@fontsource-variable/archivo` 5.3.1), licence OFL-1.1.

# IA, dossier `../ia`

| Fichiers | Modèle | Source | Licence |
|---|---|---|---|
| sujet-*.onnx, sujet-leger.onnx | U²-Net et U²-Net-p, convertis en ONNX (le grand est compressé en 8 bits) | https://github.com/xuebinqin/U-2-Net | Apache-2.0 |
| effacer-*.onnx | MI-GAN | https://github.com/Picsart-AI-Research/MI-GAN | MIT |
| teinte-*.onnx | DDColor tiny, converti en ONNX 256 × 256 et compressé en 8 bits | https://github.com/piddnad/DDColor | Apache-2.0 |
| ort* | onnxruntime-web 1.31.1, non modifié | https://github.com/microsoft/onnxruntime | MIT |

Les fichiers numérotés sont un seul modèle coupé en morceaux de 24 Mo, car certains hébergeurs refusent plus de 25 Mo par fichier. Textes des licences : `../ia/licences`.
