#!/usr/bin/env python3
"""make_car.py - cuts the car out of its green picture and makes the pictures the app shows.

    python3 tools/make_car.py [picture.png]      (default art/car-source.png; needs Pillow, numpy, scipy)

To use another car: put its picture on a plain green (0,255,0) background, front view, in place of
art/car-source.png, run this, and build again. Headlights that are lit in purple are found by themselves for the
light-up when the app opens; a car without them simply has no light-up.

The left seat's badge says M3: its lettering is scrambled in the source picture, so it is taken out, and drawn anew in the
app's Barlow font at each size (BADGE below; only for this picture).

Writes apps/m_power/car8.png, car8full.png and car7.png (the car at the sizes drawn), lights8.png and lights7.png."""
import os, sys, zlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage as ni

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(ROOT, 'apps', 'm_power')
WIDTH = {'8': 864, '8full': 1060, '7': 748}     # exactly as wide as they are drawn: iDrive 8, its full screen, iDrive 7

src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'art', 'car-source.png')
a = np.asarray(Image.open(src).convert('RGB')).astype(np.float64)

# the badge on the left seat, in the source picture's pixels: its old lettering (x0, y0, x1, y1), the middle of its dark
# panel, how tall its letters are, and what identifies this very picture
BADGE = {'old': (527, 226, 566, 238), 'middle': (545.8, 231.6), 'tall': 7.4, 'crc': 0x75efcaa5,
         'text': 'M3', 'font': 'Barlow-600.ttf', 'light': (184, 187, 192), 'glow': 0.24}
bx0, by0, bx1, by1 = BADGE['old']
old = a[by0:by1, bx0:bx1].copy()
badge = old.size > 0 and zlib.crc32(old.astype(np.uint8).tobytes()) == BADGE['crc']
if badge:
    # only the letters' own pixels: filled in smoothly from the panel around them, every other pixel stays
    letters = np.zeros(old.shape[:2], bool)
    letters[2:-1, 2:-3] = ni.binary_dilation(old.max(axis=2) > 25, iterations=1)[2:-1, 2:-3]
    fill = old.copy()
    fill[letters] = old[~letters].mean(axis=0)
    for _ in range(600):
        fill[letters] = ni.uniform_filter(fill, size=(3, 3, 1), mode='nearest')[letters]
    a[by0:by1, bx0:bx1] = fill
bg = np.median(np.concatenate([a[:12].reshape(-1, 3), a[-12:].reshape(-1, 3)]), axis=0)
R, G, B = a[..., 0], a[..., 1], a[..., 2]
full = bg[1] - max(bg[0], bg[2])
excess = G - np.maximum(R, B)                       # how much more green than anything else
t = np.clip(excess / full, 0, 1)                    # share of the background in a pixel

# the background: strongly green areas that reach the picture's edge, and holes in the outline (mirror stalks)
strong = t > 0.55
lab, n = ni.label(strong)
edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
sizes = ni.sum(strong, lab, range(1, n + 1))
keep = [i for i in range(1, n + 1) if i in edge or sizes[i - 1] > 12]
outside = np.isin(lab, keep)
near = ni.binary_dilation(outside, iterations=5)    # only here a pixel can be part car, part background
alpha = np.where(outside, 0, np.where(near, 1 - t, 1.0))
alpha = np.where(alpha < 0.06, 0, alpha)
alpha = np.where(alpha > 0.94, 1, alpha)

# take the background's share out of the edge pixels, then any green left (its reflection on paint and glass)
with np.errstate(divide='ignore', invalid='ignore'):
    f = np.where(alpha[..., None] > 0, (a - (1 - alpha[..., None]) * bg) / np.maximum(alpha[..., None], 1e-3), 0)
f = np.clip(f, 0, 255)
f[..., 1] = np.minimum(f[..., 1], (f[..., 0] + f[..., 2]) / 2 * 1.0 + 0.0 * f[..., 1]) * (f[..., 1] > (f[..., 0] + f[..., 2]) / 2) \
    + f[..., 1] * (f[..., 1] <= (f[..., 0] + f[..., 2]) / 2)
# edge pixels take the colour of the solid car beside them, so no bright or dark fringe is left
solid = ni.binary_erosion(alpha >= 1, iterations=1)
idx = ni.distance_transform_edt(~solid, return_distances=False, return_indices=True)
soft = (alpha < 1)
f[soft] = f[idx[0], idx[1]][soft]
# the outline's last two pixels are speckled in the picture: evened out along the edge
rim = ni.binary_dilation(alpha <= 0, iterations=3) & (alpha > 0)
wgt = ni.gaussian_filter((alpha > 0).astype(float), 1.6)
for k in range(3):
    f[..., k] = np.where(rim, ni.gaussian_filter(np.where(alpha > 0, f[..., k], 0), 1.6) / np.maximum(wgt, 1e-3), f[..., k])

# roof pillars, roof and mirrors: a bright line runs right beside the outline there, and shows every speck of it. Outline and
# colours are evened out along the edge only (each pixel is averaged with those before and after it at the same depth), so
# the line itself stays as sharp as it was. Below the mirrors nothing is touched.
KEEP = 262                                          # the picture's row from which on it is left alone
mix = np.where(near | outside, 1 - t, 1.0)
c0 = a.copy()
c0[..., 1] = np.minimum(c0[..., 1], (c0[..., 0] + c0[..., 2]) / 2)
sure = mix > 0.6
c0 = np.where(sure[..., None], np.clip((c0 - 0) / np.maximum(mix, 0.6)[..., None], 0, 255), 0)
j = ni.distance_transform_edt(~sure, return_distances=False, return_indices=True)
c0 = c0[j[0], j[1]]
sm = ni.gaussian_filter(mix, 1.6)
gy, gx = np.gradient(sm)
gl = np.maximum(np.hypot(gx, gy), 1e-6)
tx, ty = -gy / gl, gx / gl
band = ni.binary_dilation(outside, iterations=6) & ~ni.binary_erosion(outside, iterations=5)
band[KEEP + 8:] = False
py, px = [v.astype(float) for v in np.where(band)]
pick = lambda m, y, x: ni.map_coordinates(m, [y, x], order=1, mode='nearest')
base = pick(sm, py, px)
tot, sa, sc = np.ones(len(py)), mix[band].copy(), c0[band].copy()
for way in (1, -1):
    y, x = py.copy(), px.copy()
    ok = np.ones(len(py))
    for step in range(1, 9):
        dy, dx = pick(ty, y, x), pick(tx, y, x)
        n = np.maximum(np.hypot(dx, dy), 1e-6)
        y, x = y + way * dy / n, x + way * dx / n
        ok = ok * (np.abs(pick(sm, y, x) - base) < 0.12)            # (left the edge: a corner)
        g = ok * np.exp(-step * step / (2 * 3.2 ** 2))
        tot += g; sa += g * pick(mix, y, x)
        for k in range(3):
            sc[:, k] += g * pick(c0[..., k], y, x)
sa, sc = sa / tot, sc / tot[:, None]
sa = np.clip((sa - 0.3) / 0.6, 0, 1)                # the green's faint outermost ring is not car
w = np.clip((KEEP + 8 - py) / 8, 0, 1)
alpha[band] = alpha[band] * (1 - w) + sa * w
f[band] = f[band] * (1 - w[:, None]) + sc * w[:, None]
alpha = np.where(alpha < 0.03, 0, alpha)

ys, xs = np.where(alpha > 0)
x0, x1, y0, y1 = xs.min() - 2, xs.max() + 3, ys.min() - 2, ys.max() + 3
rgba = np.dstack([f, alpha * 255])[y0:y1, x0:x1]
car = Image.fromarray(np.round(rgba).astype(np.uint8), 'RGBA')
print('car', car.size, 'background', bg, 'pieces', len(keep))


def scaled(im, w):
    """resized with the alpha taken into account (no dark edge)"""
    if im.width == w:
        return im
    p = np.asarray(im).astype(np.float64)
    p[..., :3] *= p[..., 3:] / 255
    h = round(im.height * w / im.width)
    ch = [Image.fromarray(p[..., i].astype(np.float32), 'F').resize((w, h), Image.LANCZOS) for i in range(4)]
    q = np.dstack([np.asarray(c) for c in ch])
    q[..., :3] /= np.maximum(q[..., 3:], 1) / 255
    return Image.fromarray(np.clip(np.round(q), 0, 255).astype(np.uint8), 'RGBA')


def lettered(im, w):
    """The badge's letters, drawn at the size of this picture. Each fills whole pixels, so its stems are as sharp as can be."""
    s, n = w / car.width, 16                        # n: drawn that much larger, then averaged down
    cx, cy = (BADGE['middle'][0] - x0) * s, (BADGE['middle'][1] - y0) * s
    tall = max(7, round(BADGE['tall'] * s))         # (with fewer pixels an M looks like an H)
    font = ImageFont.truetype(os.path.join(ROOT, 'art', 'fonts', BADGE['font']), 1000)
    cut = []
    for ch in BADGE['text']:
        box = font.getbbox(ch, anchor='ls')
        g = Image.new('L', (box[2] - box[0], box[3] - box[1]))
        ImageDraw.Draw(g).text((-box[0], -box[1]), ch, font=font, fill=255, anchor='ls')
        cut.append(np.asarray(g.resize((round(g.width * tall / g.height) * n, tall * n), Image.LANCZOS)).astype(np.float64)
                   .reshape(tall, n, -1, n).mean(axis=(1, 3)) / 255)
    gap = max(1, round(tall * 0.16))
    wide = sum(g.shape[1] for g in cut) + gap * (len(cut) - 1)
    left, top = round(cx - wide / 2), round(cy - tall / 2)
    ink, x = np.zeros((im.height, im.width)), left
    for g in cut:
        ink[top:top + tall, x:x + g.shape[1]] = g
        x += g.shape[1] + gap
    m = np.maximum(ink, ni.gaussian_filter(ink, tall / 4) * BADGE['glow'])[..., None]
    q = np.asarray(im).astype(np.float64).copy()
    q[..., :3] += (np.array(BADGE['light'], float) - q[..., :3]) * m
    print('  badge', BADGE['text'], tall, 'px tall,', wide, 'wide, at', left, top)
    return Image.fromarray(np.round(q).astype(np.uint8), 'RGBA')


# the purple headlights: lit pixels, and a soft glow round them
c = np.asarray(car).astype(np.float64)
seed = (np.minimum(c[..., 0], c[..., 2]) - c[..., 1] > 40) & (c[..., 2] > 110) & (c[..., 3] > 250)
seed = ni.binary_closing(seed, iterations=3)
lab2, m = ni.label(seed)
big = [i + 1 for i, q in enumerate(ni.sum(seed, lab2, range(1, m + 1))) if q > 250]     # the lit tubes, not stray pixels
tube = np.isin(lab2, big) & (c[..., 2] > 90)
soften = lambda r: np.asarray(Image.fromarray((tube * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float64) / 255
core = soften(0.8)
la = np.clip(np.maximum(core, soften(7) * 0.9 + soften(26) * 1.5), 0, 1)
col = c[..., :3] * core[..., None] + np.array([150, 60, 255.0]) * (1 - core[..., None])
lights = Image.fromarray(np.round(np.dstack([col, la * 255])).astype(np.uint8), 'RGBA')

for k, w in WIDTH.items():
    im = scaled(car, w)
    if w > car.width:                               # larger than the picture: its edges a little crisper again
        im = im.filter(ImageFilter.UnsharpMask(radius=1.6, percent=60, threshold=0))
    if badge:
        im = lettered(im, w)
    im.save(os.path.join(APP, 'car%s.png' % k), optimize=True)
    print('car' + k, im.size, os.path.getsize(os.path.join(APP, 'car%s.png' % k)) // 1024, 'KiB')
    if k != '8full':                                # the lights at half size: they are soft, and only shown for a moment
        scaled(lights, w // 2).save(os.path.join(APP, 'lights%s.png' % k), optimize=True)
