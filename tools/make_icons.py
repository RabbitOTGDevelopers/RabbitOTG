#!/usr/bin/env python3
"""Builds every logo and icon file the website and the two apps use, from the brand kit in brand/.
Run it again after the brand kit changes:   pip install pillow   then   python3 tools/make_icons.py

Website (public/): favicon.ico, assets/favicon-32.png, favicon-192.png, apple-touch-icon.png, rabbit-icon.png (chat button),
  rabbit-icon-card.png (service cards), rabbitotg-logo.webp (nav and footer). New names on purpose: /assets/* is cached for a
  year (public/_headers), so a changed image needs a new file name. Rename again if these ever change.
Apps: assets/rabbit-mark.png (start and sign-in screens), Android launcher icons (classic and adaptive), splash logo and
  the white notification icon (ic_stat_rabbit),
  iOS app icons and launch image. The customer app uses the light app icon, the worker app the dark one.
The kit's own files are used as supplied (brand guidelines: never redraw the logo); this only resizes them, trims empty
  margins, and fills the small transparent corners of the app icons where iOS needs a full square."""
import json, pathlib
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
KIT = ROOT / 'brand'
ICON = Image.open(KIT / 'logo' / 'RabbitOTG_icon.png').convert('RGBA')       # the rabbit on its own, transparent
LOGO = Image.open(KIT / 'logo' / 'RabbitOTG_logo_full.png').convert('RGBA')  # rabbit, wordmark and tagline
APP = {k: Image.open(KIT / 'icons' / f'app_icon_{k}_1024.png').convert('RGBA') for k in ('light', 'dark')}
written = []

def save(im, path, **kw):
    path = pathlib.Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, **kw); written.append(path.relative_to(ROOT))

def fit(im, w, h):
    """Resize to fit inside w x h, centred on a transparent canvas of exactly that size."""
    im = im.crop(im.getbbox()); s = min(w / im.width, h / im.height)
    im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
    out = Image.new('RGBA', (w, h)); out.alpha_composite(im, ((w - im.width) // 2, (h - im.height) // 2)); return out

def by_height(im, h):
    im = im.crop(im.getbbox()); return im.resize((round(im.width * h / im.height), h), Image.LANCZOS)

def full_bleed(icon, pad=0):
    """The app icon as an opaque square: its background (white, or the dark icon's navy gradient) is fitted from the
    pixels just inside the edge and painted underneath, so the transparent rounded corners disappear. pad (in 1024ths)
    extends that background outwards, for Android's adaptive icon, which shows only the middle of a larger square."""
    n = icon.width; px = icon.load(); pts = []
    for i in range(0, n, 8):                       # a band 24 to 64 px inside each edge: background only, no rabbit
        for d in range(24, 64, 8):
            for x, y in ((i, d), (i, n - 1 - d), (d, i), (n - 1 - d, i)):
                r, g, b, a = px[x, y]
                if a == 255: pts.append((x / n, y / n, (r, g, b)))
    # least squares for colour = c0 + c1 x + c2 y + c3 xy (a gentle diagonal gradient)
    rows = [(1, x, y, x * y) for x, y, _ in pts]
    def solve(ch):
        A = [[sum(r[i] * r[j] for r in rows) for j in range(4)] for i in range(4)]
        v = [sum(r[i] * p[2][ch] for r, p in zip(rows, pts)) for i in range(4)]
        for c in range(4):                          # Gauss-Jordan, tiny 4x4 system
            m = max(range(c, 4), key=lambda k: abs(A[k][c])); A[c], A[m] = A[m], A[c]; v[c], v[m] = v[m], v[c]
            for k in range(4):
                if k != c and A[c][c]:
                    f = A[k][c] / A[c][c]; A[k] = [a - f * b for a, b in zip(A[k], A[c])]; v[k] -= f * v[c]
        return [v[i] / A[i][i] for i in range(4)]
    co = [solve(c) for c in range(3)]
    size = n + 2 * pad; bg = Image.new('RGB', (size, size)); bp = bg.load()
    for y in range(size):
        for x in range(size):
            u, w = (x - pad) / n, (y - pad) / n
            bp[x, y] = tuple(max(0, min(255, round(c[0] + c[1] * u + c[2] * w + c[3] * u * w))) for c in co)
    bg = bg.convert('RGBA'); bg.alpha_composite(icon, (pad, pad)); return bg.convert('RGB')

# ---------- website ----------
P = ROOT / 'public'
ico = Image.open(KIT / 'icons' / 'favicon.ico'); ico.save(P / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)]); written.append((P / 'favicon.ico').relative_to(ROOT))
for src, dst in (('favicon_32.png', 'favicon-32.png'), ('favicon_192.png', 'favicon-192.png'), ('favicon_180.png', 'apple-touch-icon.png')):
    save(Image.open(KIT / 'icons' / src), P / 'assets' / dst, optimize=True)
save(by_height(ICON, 130), P / 'assets' / 'rabbit-icon.png', optimize=True)               # chat button, shown 42 px wide
save(fit(ICON, 100, 92), P / 'assets' / 'rabbit-icon-card.png', optimize=True)             # service cards, shown 50 x 46
save(by_height(LOGO, 168), P / 'assets' / 'rabbitotg-logo.webp', quality=92, method=6)    # nav (46 px tall) and footer, sharp at 3x

# ---------- apps ----------
for app, kind in (('customer', 'light'), ('worker', 'dark')):
    A = ROOT / 'apps' / app
    save(by_height(ICON, 300), A / 'assets' / 'rabbit-mark.png', optimize=True)          # start and sign-in screens (72 px tall)
    res = A / 'android' / 'app' / 'src' / 'main' / 'res'
    bleed = full_bleed(APP[kind], pad=256)                                                 # 1536 px: the icon fills the middle 2/3
    for dpi, s in (('mdpi', 1), ('hdpi', 1.5), ('xhdpi', 2), ('xxhdpi', 3), ('xxxhdpi', 4)):
        save(APP[kind].resize((round(48 * s),) * 2, Image.LANCZOS), res / f'mipmap-{dpi}' / 'ic_launcher.png', optimize=True)
        save(bleed.resize((round(108 * s),) * 2, Image.LANCZOS), res / f'mipmap-{dpi}' / 'ic_launcher_background.png', optimize=True)
        save(fit(ICON, round(120 * s), round(92 * s)), res / f'drawable-{dpi}' / 'launch_logo.png', optimize=True)
    # notification icon (status bar): Android shows only the shape, in white. This is the official rabbit's own outline
    # (its transparency) filled white, not a redraw. 24 dp with 1 dp margin; referenced in AndroidManifest.xml.
    white = Image.new('RGBA', ICON.size, (255, 255, 255, 0)); white.putalpha(ICON.getchannel('A'))
    for dpi, s in (('mdpi', 1), ('hdpi', 1.5), ('xhdpi', 2), ('xxhdpi', 3), ('xxxhdpi', 4)):
        n = round(24 * s); box = Image.new('RGBA', (n, n), (255, 255, 255, 0))
        m = fit(white, n - round(2 * s), n - round(2 * s)); box.alpha_composite(m, ((n - m.width) // 2, (n - m.height) // 2))
        save(box, res / f'drawable-{dpi}' / 'ic_stat_rabbit.png', optimize=True)
    ios = A / 'ios' / 'Runner' / 'Assets.xcassets'
    square = full_bleed(APP[kind])
    for img in json.loads((ios / 'AppIcon.appiconset' / 'Contents.json').read_text())['images']:
        px = round(float(img['size'].split('x')[0]) * int(img['scale'][0]))
        save(square.resize((px, px), Image.LANCZOS), ios / 'AppIcon.appiconset' / img['filename'], optimize=True)
    for scale, name in ((1, 'LaunchImage.png'), (2, 'LaunchImage@2x.png'), (3, 'LaunchImage@3x.png')):
        save(fit(ICON, 120 * scale, 92 * scale), ios / 'LaunchImage.imageset' / name, optimize=True)

print(f'wrote {len(written)} files')
