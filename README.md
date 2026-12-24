# Sabin Baral's portfolio

The source of [sabinbaral.dev](https://sabinbaral.dev/), covering polymer research, lab automation, and engineering projects. It is plain HTML, CSS, and JavaScript, with nothing to install or build.

## Preview it

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Update it

**Résumé.** Replace `assets/profile/Sabin-Baral-Resume.pdf` and keep the file name.

**Publications.** In `index.html`, copy a `paper-card` in the Publications section and edit it. If the paper has a DOI, also add it to the `application/ld+json` block at the top of the file, which is what search engines read.

**Pictures.** Put the original in `assets/projects/<project>/`, then run:

```bash
python3 scripts/build-previews.py
```

This makes the small copies the page shows (it needs ImageMagick and ffmpeg). If you replaced a picture and kept its name, that's all. For a new one, check that a pattern in `PREVIEWS` at the top of the script covers it, then copy a neighboring button in `index.html`. The picture's `alt` text is also its caption.

**3D-printed designs.** Add the photo to `assets/projects/3d_printing/` and a row to `image-index.csv` in the same folder, then run the same command. The gallery updates itself.

**Videos.** Keep them at 1080p or below so they start quickly. Files ending in `_original.mp4` are ignored by Git, so full-size originals can stay next to the smaller ones:

```bash
ffmpeg -i demo_original.mp4 -vf scale=-2:1080 -c:v libx264 -crf 23 -c:a copy -movflags +faststart demo.mp4
```

**Projects.** Each project dialog has a `data-project` name, which is also its link: `https://sabinbaral.dev/#project-cms-tracker`.

## Publish it

GitHub Pages serves the `main` branch, so merging into `main` updates the live site.
