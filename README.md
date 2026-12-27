<p align="center">
  <img src="stores/captures/banniere-1024x500.png" alt="Virage, free photo editing on your device" width="640">
</p>

<p align="center">
  <b>A complete photo editor that runs in your browser.</b><br>
  Free, no account, and your photos never leave your device.
</p>

<p align="center">
  <a href="https://virage-photo.pages.dev"><b>Open Virage</b></a> ·
  <a href="https://virage-photo.pages.dev/install">Install it</a> ·
  <a href="#what-it-does">What it does</a> ·
  <a href="#run-it-locally">Run it locally</a> ·
  <a href="README.fr.md">Français</a>
</p>

![A photo open in Virage, with the light sliders, the histogram and the curve](stores/captures/pc-1.png)

## Why Virage

- **Nothing to upload.** Editing happens on your graphics card, and the AI tools run on your device too.
- **Nothing to install.** Open the page and drop a photo. Install it if you want it offline and in your menu.
- **Your files keep working.** It reads RAW, HEIC and TIFF, Lightroom presets, Photoshop curves and `.cube` filters.

## What it does

| | |
|---|---|
| **Adjust** | Light, curves, colour, effects, detail, perspective, and six local adjustment zones |
| **AI, on your device** | Isolate a subject, blur or replace the background, erase an object, colourise black and white |
| **Layers** | Text, shapes, images and gradients, each with its own mask and settings, plus collages |
| **Presets** | Built-in styles, Lightroom `.xmp` and `.lrtemplate`, Photoshop `.acv`, `.cube` |
| **Export** | JPEG, PNG, WebP, AVIF, JPEG XL, 16-bit TIFF, BMP, PDF |
| **Projects** | Save a `.virage` file and pick the edit up on another device |

| Styles | Effects |
|:---:|:---:|
| ![Styles panel with previews of the open photo](stores/captures/pc-2.png) | ![Artistic effects panel](stores/captures/pc-3.png) |

<p align="center">
  <img src="stores/captures/tel-1.png" alt="Virage on a phone" width="24%">&nbsp;
  <img src="stores/captures/tel-2.png" alt="Editing on a phone" width="24%">&nbsp;
  <img src="stores/captures/tel-3.png" alt="Tools on a phone" width="24%">
</p>

## Install

Virage updates itself, and works offline once it has been opened. AI models download the first time you use them.

| Device | How |
|---|---|
| **Windows 10 and 11** | [Installer](https://virage-photo.pages.dev/install), 1 MB, no administrator rights. It isn't signed, so Windows may warn you the first time |
| **Android 8 and later** | [APK](https://virage-photo.pages.dev/install), or "Install app" in Chrome |
| **iPhone and iPad** | In Safari, Share, then "Add to Home Screen" |
| **Mac and Linux** | The install icon in Chrome or Edge |

## Run it locally

You only need Node.js: there are no packages to install and no build step.

```sh
node serve.mjs    # then open http://localhost:5178
node test.mjs     # checks the image maths
```

| File | Role |
|---|---|
| `engine.js` | Computes the image on the graphics card |
| `app.js` | Interface |
| `ai.js`, `ia/` | AI tools and their models |
| `export.js`, `project.js` | Image formats and `.virage` projects |

Hosting, the feedback form and the app stores are covered in the [French README](README.fr.md).

## Licence

Free to use, for personal and professional work, and the images you make are yours. The code is **not open source**: all rights reserved, see [LICENSE.txt](LICENSE.txt). Virage includes [third-party libraries and models](vendor/LISEZMOI.md) under their own licences.
