"""The app's icon (own artwork): python3 tools/make_app_icon.py -> apps/m_power/icon.png, 140x140 on nothing."""
import math, os
from PIL import Image, ImageDraw
S = 8; N = 140 * S
im = Image.new('RGBA', (N, N)); d = ImageDraw.Draw(im)
RED, PURPLE, WHITE = (214, 32, 44, 255), (150, 92, 255, 255), (255, 255, 255, 255)
c, cy = 70 * S, 75 * S
box = lambda r: (c - r * S, cy - r * S, c + r * S, cy + r * S)
d.arc(box(56), 138, 318, RED, 9 * S); d.arc(box(56), 322, 402, PURPLE, 9 * S)
for a in range(-132, 133, 33):
    t = math.radians(a); p = lambda r: (c + math.sin(t) * r * S, cy - math.cos(t) * r * S)
    d.line([p(37), p(43)], WHITE, 3 * S)
# an M, drawn from lines
w = 9 * S; x0, x1, y0, y1 = 48 * S, 92 * S, 58 * S, 96 * S
d.polygon([(x0, y1), (x0, y0), (x0 + w, y0), (c, y0 + 21 * S), (x1 - w, y0), (x1, y0), (x1, y1), (x1 - w, y1), (x1 - w, y0 + 15 * S), (c, y0 + 34 * S), (x0 + w, y0 + 15 * S), (x0 + w, y1)], WHITE)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'apps', 'm_power', 'icon.png')
im.resize((140, 140), Image.LANCZOS).save(out, optimize=True)
