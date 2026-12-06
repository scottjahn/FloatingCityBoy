# Generates the FloatingCityBoy app icons (run: python tools/make_icons.py)
# A blocky boat riding a wave under a stormy sky with a lightning bolt.
import math, os
from PIL import Image, ImageDraw, ImageFilter

S = 1024
OUT = os.path.join(os.path.dirname(__file__), '..', 'icons')

def lerp(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

def art(full_bleed):
    im = Image.new('RGB', (S, S))
    d = ImageDraw.Draw(im)
    # storm-to-dusk sky
    for y in range(S):
        t = y / S
        d.line([(0, y), (S, y)], fill=lerp((22, 34, 54), (70, 120, 160), t ** 1.3))
    # sun glow behind the boat
    glow = Image.new('L', (S, S), 0)
    ImageDraw.Draw(glow).ellipse([260, 200, 780, 720], fill=200)
    glow = glow.filter(ImageFilter.GaussianBlur(110))
    im = Image.composite(Image.new('RGB', (S, S), (255, 190, 90)), im, glow)
    d = ImageDraw.Draw(im)
    # lightning bolt
    bolt = [(760, 60), (690, 260), (750, 260), (650, 470), (700, 300), (640, 300), (700, 60)]
    d.polygon(bolt, fill=(255, 244, 170))
    # boat: voxel hull, deck, cabin, mast and sail
    cx, wl, u = 512, 640, 56     # centre x, waterline y, block size
    def block(gx, gy, col):
        x, y = cx + gx * u, wl - gy * u
        d.rectangle([x, y - u, x + u - 1, y - 1], fill=col)
        d.rectangle([x, y - u, x + u - 1, y - u + 8], fill=lerp(col, (255, 255, 255), 0.25))
        d.rectangle([x + u - 8, y - u, x + u - 1, y - 1], fill=lerp(col, (0, 0, 0), 0.25))
    hull = (59, 114, 176); steel = (141, 150, 159); wood = (168, 116, 63); rub = (38, 40, 43)
    for gx in range(-5, 5): block(gx, 0, hull)
    for gx in range(-6, 6): block(gx, 1, rub if gx in (-6, 5) else hull)
    for gx in range(-6, 6): block(gx, 2, wood)
    for gx in range(-2, 1):
        block(gx, 3, steel); block(gx, 4, steel)
    for gy in range(3, 9): d.rectangle([cx + 2 * u + 22, wl - gy * u - u, cx + 2 * u + 34, wl - gy * u], fill=(90, 70, 50))
    d.polygon([(cx + 2 * u + 40, wl - 8 * u - 20), (cx + 2 * u + 40, wl - 3 * u - 20), (cx + 5 * u, wl - 3 * u - 20)], fill=(242, 235, 217))
    # sea with a curling wave
    sea = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sea)
    pts = [(0, S)]
    for x in range(0, S + 1, 8):
        pts.append((x, wl - 20 + 26 * math.sin(x / 70) + 14 * math.sin(x / 23)))
    pts.append((S, S))
    sd.polygon(pts, fill=(22, 96, 140, 255))
    for x in range(0, S + 1, 8):
        y = wl - 20 + 26 * math.sin(x / 70) + 14 * math.sin(x / 23)
        sd.ellipse([x - 9, y - 9, x + 9, y + 9], fill=(225, 242, 255, 255))
    for i in range(3):
        y0 = wl + 90 + i * 90
        sd.line([(80 + i * 60, y0), (S - 80 - i * 60, y0)], fill=(60, 140, 190, 255), width=10)
    im.paste(sea, (0, 0), sea)
    if not full_bleed:
        mask = Image.new('L', (S, S), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=200, fill=255)
        bg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
        bg.paste(im, (0, 0), mask)
        return bg
    return im

os.makedirs(OUT, exist_ok=True)
a = art(False); m = art(True)
for n in (192, 512):
    a.resize((n, n), Image.LANCZOS).save(os.path.join(OUT, f'icon-{n}.png'))
    m.resize((n, n), Image.LANCZOS).save(os.path.join(OUT, f'maskable-{n}.png'))
m.resize((180, 180), Image.LANCZOS).save(os.path.join(OUT, 'apple-touch-icon.png'))
print('ok')
