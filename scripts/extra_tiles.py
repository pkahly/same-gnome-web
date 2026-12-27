#!/usr/bin/env python3
"""Makes the sheets in assets/ that extend each theme past its first four objects.

Requires numpy and Pillow. Usage: scripts/extra_tiles.py path/to/slingshot-web

A sheet has a row for each object and a column for each frame of its spin.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

FRAMES = 16
ASSETS = Path(__file__).resolve().parent.parent / 'assets'

# Slingshot's planet numbers, the easiest to tell apart from the others first.
PLANETS = [4, 3, 2, 7, 1, 6, 5, 8]
PLANET_SIZE = 120
# Darkest shading that is evened out, as deeper shadows hold no detail.
MIN_LIGHT = 0.12
# Longitudes, in radians, that are lit well enough to cover the whole globe with, back and forth.
WEST, EAST = np.radians([-60, 30])

STONES = ['#ffc814', '#19d2e6', '#ff7814', '#ff78be', '#f0f0f0', '#a0f01e', '#965a32', '#46464e']

SHAPES = [
    ('#8e5bd9', '<circle r="10"/>'),
    ('#0c9fb5', '<path d="M-10-7H10M-10 0H10M-10 7H10" stroke-width="4.5" stroke-linecap="round"/>'),
    ('#e0559b', '<path d="M0 10.5C-15 0-11-9.5-5.5-9.5-2.5-9.5 0-7 0-5 0-7 2.5-9.5 5.5-9.5 11-9.5 15 0 0 10.5Z"/>'),
    ('#7a4b2a', '<circle r="8.5" fill="none" stroke-width="5"/>'),
    ('#7fae12', '<path d="M4-11.5A11.5 11.5 0 1 0 11.5 4 9 9 0 0 1 4-11.5Z"/>'),
    ('#59616e', '<path d="M-9-10.5H9L-9 10.5H9Z"/>'),
    ('#173a8c', '<path d="M3-12-8 2H-1L-3 12 8-2H1Z"/>'),
    ('#d9c400', '<g stroke="none"><circle cx="-7" cy="-7" r="4.5"/><circle cx="7" cy="-7" r="4.5"/>'
                '<circle cx="-7" cy="7" r="4.5"/><circle cx="7" cy="7" r="4.5"/></g>'),
]


def sample(image, x, y):
    """Bilinear lookup of an image at pixel coordinates."""
    size = image.shape[0]
    x, y = np.clip(x, 0, size - 1.001), np.clip(y, 0, size - 1.001)
    left, top = x.astype(int), y.astype(int)
    fx, fy = (x - left)[..., None], (y - top)[..., None]
    upper = image[top, left] * (1 - fx) + image[top, left + 1] * fx
    lower = image[top + 1, left] * (1 - fx) + image[top + 1, left + 1] * fx
    return upper * (1 - fy) + lower * fy


def planets(source):
    """Spin each picture of a planet as a globe covered in its well-lit side."""
    images = [np.asarray(Image.open(source / f'planet_{n}.png').convert('RGBA'), float) for n in PLANETS]
    size = images[0].shape[0]

    # All are lit from the same side, so what they have in common is the lighting.
    common = np.mean([i[..., :3].mean(axis=2) / np.percentile(i[..., :3], 90) for i in images], axis=0)
    blurred = Image.fromarray(np.uint8(np.clip(common, 0, 1) * 255)).filter(ImageFilter.GaussianBlur(size / 25))
    light = np.asarray(blurred, float)[..., None]
    light = np.clip(light / light.max(), MIN_LIGHT, 1)

    middle, radius = (size - 1) / 2, size * 0.48
    y, x = (np.mgrid[:size, :size] - middle) / radius
    z = np.sqrt(np.clip(1 - x * x - y * y, 0, None))

    sheet = Image.new('RGBA', (FRAMES * PLANET_SIZE, len(images) * PLANET_SIZE))
    for row, image in enumerate(images):
        surface = image[..., :3] / light
        for frame in range(FRAMES):
            angle = 2 * np.pi * frame / FRAMES
            longitude = (np.arctan2(x, z) - angle - WEST) % (2 * (EAST - WEST))
            longitude = np.minimum(longitude, 2 * (EAST - WEST) - longitude) + WEST
            turned = np.sin(longitude) * np.hypot(x, z)
            colour = sample(surface, turned * radius + middle, y * radius + middle) * light
            tile = np.dstack([colour, image[..., 3]]) if frame else image
            tile = Image.fromarray(np.uint8(np.clip(tile, 0, 255)))
            sheet.paste(tile.resize((PLANET_SIZE, PLANET_SIZE), Image.LANCZOS),
                        (frame * PLANET_SIZE, row * PLANET_SIZE))
    return sheet


def stones():
    """Recolour the first original stone, keeping its white reflections."""
    original = np.asarray(Image.open(ASSETS / 'stones.png').convert('RGBA'), float)
    row = original[:original.shape[1] // FRAMES]
    white = row[..., :3].min(axis=2, keepdims=True)
    body = row[..., :3].max(axis=2, keepdims=True) - white
    rows = []
    for colour in STONES:
        tint = np.array([int(colour[i:i + 2], 16) for i in (1, 3, 5)]) / 255
        rows.append(np.dstack([np.clip(white + body * tint * 1.9, 0, 255), row[..., 3]]))
    return Image.fromarray(np.uint8(np.vstack(rows)))


def shapes():
    """White symbols on coloured tiles, in the style of shapes.svg."""
    height = 40 * len(SHAPES)
    lines = [f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '
             f'width="2560" height="{4 * height}" viewBox="0 0 640 {height}">', '<defs>',
             '<rect id="t" width="40" height="40" rx="10"/>']
    lines += [f'<g id="s{i}">{shape}</g>' for i, (_, shape) in enumerate(SHAPES)]
    lines.append('</defs>')
    for i, (colour, _) in enumerate(SHAPES):
        tiles = ''.join(f'<use xlink:href="#t" x="{40 * f}" y="{40 * i}"/>' for f in range(FRAMES))
        lines.append(f'<g fill="{colour}">{tiles}</g>')
    lines.append('<g fill="#fff" stroke="#fff" stroke-width="2.5" stroke-linejoin="round">')
    for i in range(len(SHAPES)):
        lines.append(''.join(
            f'<use xlink:href="#s{i}" transform="translate({40 * f + 20} {40 * i + 20}) rotate({360 * f / FRAMES:g})"/>'
            for f in range(FRAMES)))
    return '\n'.join([*lines, '</g>', '</svg>', ''])


if __name__ == '__main__':
    planets(Path(sys.argv[1]) / 'src/slingshot/data').save(ASSETS / 'planets-extra.webp', quality=88, method=6)
    stones().save(ASSETS / 'stones-extra.png', optimize=True)
    (ASSETS / 'shapes-extra.svg').write_text(shapes())
