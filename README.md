<a href="https://virage-photo.pages.dev"><img src=".github/assets/banner.svg" alt="Virage, the complete photo editor that runs in your browser" width="100%"></a>

<p align="center">
  Free, no account, no watermark. Your photos stay on your device unless you choose to share them.
</p>

<h3 align="center">
  <a href="https://virage-photo.pages.dev">Open Virage</a> &nbsp;&nbsp;
  <a href="#install">Install</a> &nbsp;&nbsp;
  <a href="#run-it-locally">Run it locally</a> &nbsp;&nbsp;
  <a href="README.fr.md">Français</a>
</h3>

![The same landscape before and after the Cyanotype style, split down the middle](.github/assets/compare.webp)

## Open the page, drop a photo

- **Nothing to upload.** Editing happens on your graphics card, and the AI tools run on your device too.
- **Nothing to install.** Add it to your device if you want it offline and in your menu.
- **Your files keep working.** RAW, HEIC, TIFF and JPEG XL open directly. Lightroom presets, Photoshop curves and `.cube` filters import.

## Start from a style, then make it yours

<img src=".github/assets/styles.webp" alt="The Neon style applied, with a preview of every cinema style" width="100%">

There are 44 built-in styles, previewed on your own photo. Set the strength, then adjust light, curves, colour, detail and perspective, or work on up to six separate areas.

<table>
  <tr>
    <td width="50%"><img src=".github/assets/layers.webp" alt="A text layer reading Golden hour placed on the photo"></td>
    <td width="50%"><img src=".github/assets/effects.webp" alt="The comic book effect, with thumbnails of the other artistic effects"></td>
  </tr>
  <tr>
    <td valign="top"><b>Layers.</b> Text, shapes, images and gradients, each with its own mask and settings. Text can slide behind a person.</td>
    <td valign="top"><b>Artistic effects.</b> Comic book, stained glass, VHS, sketch, thermal and more.</td>
  </tr>
</table>

## AI that stays on your device

Tap a person to cut them out. Blur or replace the background, erase a passer-by, or colourise a black and white photo. Each model downloads the first time you use it, then works offline.

## Beyond editing

- **Share by link.** Photos are encrypted on your device before they go out, and the link expires after 7 days.
- **Check an image.** See whether a picture carries traces of AI or editing.
- **Scan a document** and save several pages as one PDF.
- **Make a QR code** in your colours, with your logo, as a layer on your photo.

## The same editor on your phone

<p align="center">
  <img src=".github/assets/phone-styles.webp" alt="Choosing a style on a phone" width="32%"> &nbsp;&nbsp;
  <img src=".github/assets/phone-light.webp" alt="Adjusting the light on a phone" width="32%">
</p>

Save your work as a `.virage` project and pick it up on another device. When you're done, export to JPEG, PNG, WebP, AVIF, JPEG XL, 16-bit TIFF, BMP or PDF.

## Install

Both apps are also in the [latest release](https://github.com/StazixLS/virage/releases/latest). Virage updates itself, and works offline once it has been opened. AI models download the first time you use them.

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
| `site/engine.js` | Computes the image on the graphics card |
| `site/app.js` | Interface |
| `site/ai.js`, `site/ia/` | AI tools and their models |
| `site/export.js`, `site/project.js` | Image formats and `.virage` projects |

Hosting, the feedback form and the app stores are covered in the [French README](README.fr.md).

## Licence

Free to use, for personal and professional work, and the images you make are yours. The code is **not open source**: all rights reserved, see [LICENSE.txt](LICENSE.txt). Virage includes [third-party libraries and models](site/vendor/LISEZMOI.md) under their own licences.
