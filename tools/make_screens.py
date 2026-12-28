#!/usr/bin/env python3
"""
make_screens.py - docs/screens from the pictures tests/look.js makes:
  ONLY="..." node tests/look.js 8 OUT/v8; node tests/look.js 7 OUT/v7; python3 tools/make_screens.py OUT
"""
import os
import sys
from PIL import Image

OUT, HERE = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'docs', 'screens')
THEMES, PAGES = ['fiona', 'kyalami', 'm_blue', 'stealth'], ['overview', 'power', 'data']


def pic(screen, name, w):
    im = Image.open(os.path.join(OUT, screen, name + '.png')).convert('RGB')
    return im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)


def sheet(file, rows, gap=10):
    w, h = rows[0][0].size
    out = Image.new('RGB', (len(rows[0]) * (w + gap) - gap, len(rows) * (h + gap) - gap), (90, 90, 90))
    for y, row in enumerate(rows):
        for x, im in enumerate(row):
            out.paste(im, (x * (w + gap), y * (h + gap)))
    out.save(os.path.join(HERE, file), quality=88)


for page in PAGES:
    pic('v8', page + '-fiona', 1150).save(os.path.join(HERE, page + '.jpg'), quality=88)
for page, name in [('fuelair', 'fuelair-demo'), ('trips', 'trips-demo'), ('timer', 'timer-some'), ('details', 'details-demo'), ('warmup', 'warmup-demo'), ('health', 'health-read')]:
    pic('v8', name, 1150).save(os.path.join(HERE, page + '.jpg'), quality=88)
sheet('hot.jpg', [[pic('v8', 'power-hot-fiona', 688), pic('v8', 'power-slip', 688)]])
sheet('colors.jpg', [[pic('v8', 'overview-paint-' + c, 688) for c in r] for r in (('isle', 'portimao'), ('saopaulo', 'alpine'))])
sheet('themes.jpg', [[pic('v8', p + '-' + t, 688) for p in PAGES[:2]] for t in THEMES])
sheet('idrive8.jpg', [[pic('v8', p + '-' + t, 1150) for p in PAGES] for t in THEMES])
sheet('idrive8-full-screen.jpg', [[pic('v8', p + '-' + t + '-full', 1150) for p in PAGES] for t in THEMES])
sheet('idrive7.jpg', [[pic('v7', p + '-' + t, 900) for p in PAGES] for t in THEMES])
