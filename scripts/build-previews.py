#!/usr/bin/env python3
"""Build the small image copies the site shows in place of the full-size originals.

Run it after adding or replacing an image, video, or logo:

    python3 scripts/build-previews.py

It also checks assets/projects/3d_printing/image-index.csv and writes gallery.json from it.
Needs ImageMagick (identify, convert) and ffmpeg. Original files are never changed.
"""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import csv
import json
import os
import subprocess

ROOT = Path(__file__).resolve().parents[1]
PROJECTS = ROOT / 'assets/projects'
OUTPUT = ROOT / 'assets/optimized'

# Project pictures on the homepage and at the top of each project: name -> (source, width).
CARDS = {
    'block-copolymer': ('block_copolymer/project-1.jpg', 900),
    'cms-tracker': ('cms_tracker/cms_tracker.jpg', 1000),
    'autonomous-instrumentation': ('autonomous_lab/spectrometer_setup.jpg', 1000),
    'autonomous': ('autonomous_lab/autonomous.jpg', 1000),
    'veriscript': ('veriscript/veriscript.jpg', 700),
    'solar-cells': ('solar_cells/project-2_HD.png', 1000),
}

# Copies named <file>-<width>.webp. Galleries show the small one. script.js finds the 2000 px one by its name.
VIEWER = 2000
PREVIEWS = {
    'block_copolymer/project-1.jpg': (VIEWER,),
    'cms_tracker/cms_tracker.jpg': (VIEWER,),
    'cms_tracker/Final_slides_*.jpg': (480, VIEWER),
    'autonomous_lab/autonomous.jpg': (VIEWER,),
    'autonomous_lab/spectrometer_setup.jpg': (800, VIEWER),
    'autonomous_lab/stage_contact.jpg': (800, VIEWER),
    'veriscript/veriscript.jpg': (VIEWER,),
    'veriscript/showcase*.jpg': (480, VIEWER),
    'veriscript/more_info*.jpg': (480, VIEWER),
    'solar_cells/project-2_HD.png': (VIEWER,),
}

# Still picture shown before a video plays: video -> time in seconds.
POSTERS = {
    'block_copolymer/System_Operations_High_Throughput.mp4': 5,
    'autonomous_lab/Full_workflow.mp4': 60,
    'autonomous_lab/homing_demo.mp4': 5,
    'veriscript/demo_2x.mp4': 62,
}

# Logos are shown up to 72 px tall and icons up to 48 px, so these cover high-density screens.
LOGOS = {'USM.png': [], 'LBNL.jpg': [], 'BNL.png': [],
         'ANL.png': ['-gravity', 'West', '-chop', '3x0']}  # The source has a stray line on its left edge.
ICONS = ('icon-characterization', 'icon-design', 'icon-programming', 'linkedin', 'github')

PRINTING = PROJECTS / '3d_printing'
PRINTING_CSV = PRINTING / 'image-index.csv'
PRINTING_COLUMNS = ['original_filename', 'portfolio_filename', 'display_title', 'gallery_category']
PRINTING_FEATURED = 'automated-four-point-probe-motorized-mount.jpg'


def convert(source, destination, *options, data=None):
    """Run ImageMagick, creating the destination folder first."""
    destination.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['convert', str(source), *options, str(destination)], input=data, check=True,
                   env={**os.environ, 'MAGICK_THREAD_LIMIT': '1'})
    return destination


def webp(source, destination, width, quality=82, data=None):
    return convert(source, destination, '-auto-orient', '-strip', '-resize', f'{width}x>',
                   '-quality', str(quality), data=data)


def poster(video, seconds):
    frame = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-ss', str(seconds), '-i', str(PROJECTS / video),
                            '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'],
                           check=True, capture_output=True).stdout
    destination = OUTPUT / Path(video).with_name(Path(video).stem + '-poster.webp')
    return webp('png:-', destination, 1000, 76, data=frame)


def dimensions(path):
    return tuple(map(int, subprocess.check_output(
        ['identify', '-ping', '-format', '%w %h', str(path)], text=True).split()))


def printing_rows():
    """Read the 3D-printing index, stopping on anything the gallery could not show."""
    with PRINTING_CSV.open(newline='', encoding='utf-8-sig') as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames != PRINTING_COLUMNS:
            raise ValueError(f'Expected CSV columns {PRINTING_COLUMNS}; got {reader.fieldnames}')
        rows = list(reader)
    if not rows:
        raise ValueError('The image index is empty.')
    for column in ('original_filename', 'portfolio_filename'):
        duplicates = [name for name, count in Counter(row[column] for row in rows).items() if count > 1]
        if duplicates:
            raise ValueError(f'Duplicate {column}: {duplicates}')
    for row in rows:
        if any(not row[column].strip() for column in PRINTING_COLUMNS):
            raise ValueError(f'Empty metadata field: {row}')
        name = row['portfolio_filename']
        if Path(name).name != name or not (PRINTING / name).is_file():
            raise ValueError(f'Missing image: {name}. Copy it into {PRINTING.relative_to(ROOT)} first.')
    return rows


def printing_widths(name):
    """Thumbnail sizes for the browser to choose from. The viewer copy is separate."""
    return (360, 720, 1200) if name == PRINTING_FEATURED else (360, 720)


def printing_preview(name, width):
    return OUTPUT / '3d_printing' / f'{Path(name).stem}-{width}.webp'


def write_printing_gallery(rows):
    images = []
    for row in rows:
        source = PRINTING / row['portfolio_filename']
        width, height = dimensions(source)
        variants = []
        for requested in printing_widths(source.name):
            preview = printing_preview(source.name, requested)
            variants.append(('./' + preview.relative_to(ROOT).as_posix(), *dimensions(preview)))
        images.append({**row, 'src': './' + source.relative_to(ROOT).as_posix(), 'width': width, 'height': height,
                       'thumbnail': variants[0][0], 'thumbnail_width': variants[0][1], 'thumbnail_height': variants[0][2],
                       'srcset': ', '.join(f'{src} {preview_width}w' for src, preview_width, _ in variants)})
    counts = Counter(row['gallery_category'] for row in rows)
    first = list(counts)
    categories = [{'name': name, 'count': counts[name]}
                  for name in sorted(counts, key=lambda name: (-counts[name], first.index(name)))]
    data = {'source': PRINTING_CSV.name, 'image_count': len(images), 'featured_filename': PRINTING_FEATURED,
            'categories': categories, 'images': images}
    (PRINTING / 'gallery.json').write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def main():
    rows = printing_rows()
    jobs = []
    for name, (source, width) in CARDS.items():
        jobs.append((webp, PROJECTS / source, OUTPUT / f'{name}.webp', width))
    for pattern, widths in PREVIEWS.items():
        sources = sorted(PROJECTS.glob(pattern))
        if not sources:
            raise ValueError(f'No image matches {pattern}')
        for source in sources:
            for width in widths:
                jobs.append((webp, source, OUTPUT / source.relative_to(PROJECTS).with_name(f'{source.stem}-{width}.webp'), width))
    for row in rows:
        name = row['portfolio_filename']
        for width in (*printing_widths(name), VIEWER):
            jobs.append((webp, PRINTING / name, printing_preview(name, width), width))
    for video, seconds in POSTERS.items():
        jobs.append((poster, video, seconds))
    for name, extra in LOGOS.items():
        jobs.append((convert, ROOT / 'assets/collaborators' / name, OUTPUT / 'logos' / f'{Path(name).stem}.webp',
                     '-strip', *extra, '-resize', '600x216>', '-quality', '88'))
    icons = ROOT / 'assets/icons'
    for name in ICONS:
        jobs.append((convert, icons / f'{name}.png', OUTPUT / 'icons' / f'{name}.webp',
                     '-strip', '-resize', '96x96', '-define', 'webp:lossless=true'))
    jobs.append((convert, icons / 'favicon.png', OUTPUT / 'icons/favicon-144.png', '-strip', '-resize', '144x144'))
    # iPhones show transparency as black, so this one gets a white background.
    jobs.append((convert, icons / 'favicon.png', OUTPUT / 'icons/apple-touch-icon.png',
                 '-strip', '-resize', '180x180', '-background', 'white', '-alpha', 'remove', '-alpha', 'off'))
    with ThreadPoolExecutor(6) as pool:
        for future in [pool.submit(*job) for job in jobs]:
            future.result()
    write_printing_gallery(rows)
    print(f'Built {len(jobs)} preview files and a gallery of {len(rows)} 3D-printed designs.')


if __name__ == '__main__':
    main()
