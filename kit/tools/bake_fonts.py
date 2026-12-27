#!/usr/bin/env python3
"""bake_fonts.py - draws the glyph atlases in kit/runtime/fonts from the Barlow files in art/fonts.

    python3 kit/tools/bake_fonts.py        (needs Pillow; only when a font or size changes, never in the car)

The atlas format is the one kit/runtime/fonts.js reads: per size a zlib + base64 alpha picture and, per character,
[x, y, w, h, offset x, offset y from the baseline, advance]. "cacheKey" keeps these atlases apart from the other
apps' in the renderer they share."""
import base64, json, os, zlib
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC, OUT = os.path.join(ROOT, 'art', 'fonts'), os.path.join(ROOT, 'kit', 'runtime', 'fonts')
TEXT = ''.join(chr(c) for c in range(32, 127)) + '°·–—…×±²'
NUM = '0123456789.,:-+%°/ '
GEAR = '0123456789NRPDSM-'
FAMILIES = {
    'label': ('Barlow-500.ttf', [(18, TEXT), (24, TEXT), (32, TEXT), (44, TEXT), (60, TEXT)], False),
    'bold': ('Barlow-600.ttf', [(24, TEXT), (32, TEXT), (44, TEXT), (60, TEXT), (84, TEXT)], False),
    'light': ('Barlow-500.ttf', [(32, TEXT), (64, TEXT)], False),
    'num': ('BarlowSemiCondensed-600.ttf', [(32, NUM), (48, NUM), (72, NUM), (104, NUM), (144, NUM), (200, NUM)], True),
    'gear': ('BarlowSemiCondensed-600.ttf', [(140, GEAR), (220, GEAR), (330, GEAR)], True),
}


def bake(file, size, chars, tabular):
    font = ImageFont.truetype(os.path.join(SRC, file), size, layout_engine=ImageFont.Layout.BASIC)
    ascent, descent = font.getmetrics()
    digit = max(font.getlength(c) for c in '0123456789')
    glyphs, items = {}, []
    for ch in chars:
        adv = font.getlength(ch)
        x0, y0, x1, y1 = font.getbbox(ch, anchor='ls')
        shift = 0
        if tabular and ch.isdigit():                    # every digit as wide as the widest: numbers don't jump about
            shift, adv = (digit - adv) / 2, digit
        w, h = max(0, x1 - x0), max(0, y1 - y0)
        items.append((ch, x0, y0, w + 2 if w else 0, h + 2 if h else 0, shift, adv))
    x = y = row = 0
    for ch, x0, y0, w, h, shift, adv in sorted(items, key=lambda q: -q[4]):
        if x + w > 1024:
            x, y, row = 0, y + row + 1, 0
        glyphs[str(ord(ch))] = [x, y, w, h, round(x0 - 1 + shift, 2), y0 - 1, round(adv, 2)] if w else [0, 0, 0, 0, 0, 0, round(adv, 2)]
        x += w + 1
        row = max(row, h)
    H = y + row + 1
    img = Image.new('L', (1024, H), 0)
    d = ImageDraw.Draw(img)
    for ch, x0, y0, w, h, shift, adv in items:
        if w:
            g = glyphs[str(ord(ch))]
            d.text((g[0] + 1 - x0, g[1] + 1 - y0), ch, font=font, fill=255, anchor='ls')
    return {'size': size, 'ascent': ascent, 'descent': descent, 'atlasW': 1024, 'atlasH': H, 'glyphs': glyphs,
            'alpha': base64.b64encode(zlib.compress(img.tobytes(), 9)).decode()}


for name, (file, sizes, tab) in FAMILIES.items():
    j = {'family': name, 'source': file + ' (Barlow, SIL Open Font License 1.1)', 'cacheKey': 'mp1', 'sizes': [bake(file, s, c, tab) for s, c in sizes]}
    with open(os.path.join(OUT, name + '.json'), 'w', newline='\n') as f:
        json.dump(j, f, separators=(',', ':'))
    print(name, [(s['size'], s['atlasH']) for s in j['sizes']], os.path.getsize(os.path.join(OUT, name + '.json')) // 1024, 'KiB')
