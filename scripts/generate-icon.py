#!/usr/bin/env python3
"""Efe Spor Takip logosu: OLED siyah zemin + kalın lime E (orta kol parlak).
SVG kaynak: assets/logo.svg. Bu betik PNG boyutlarını üretir (Pillow gerekir).
Geometri (1024 birim): omurga x272-390, kollar y252-370 / 453-571 / 654-772,
kol ucu x752, orta kol x662'de biter, köşe yarıçapı 30."""
import os
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(__file__), "..")
LIME = (163, 230, 53, 255)
GLOW = (217, 249, 157, 255)
BLACK = (6, 7, 8, 255)
SS = 4


def draw_mark(img):
    S = img.size[0]
    u = S / 1024.0
    d = ImageDraw.Draw(img)

    def R(x0, y0, x1, y1, fill):
        d.rounded_rectangle([x0 * u, y0 * u, x1 * u, y1 * u], radius=30 * u, fill=fill)

    R(272, 252, 390, 772, LIME)   # omurga
    R(272, 252, 752, 370, LIME)   # üst kol
    R(272, 654, 752, 772, LIME)   # alt kol
    R(272, 453, 662, 571, GLOW)   # orta kol (parlak)
    return img


def icon(size, bg=True, scale=1.0):
    S = size * SS
    img = Image.new("RGBA", (S, S), BLACK if bg else (0, 0, 0, 0))
    if scale != 1.0:
        inner = draw_mark(Image.new("RGBA", (S, S), (0, 0, 0, 0)))
        n = int(S * scale)
        inner = inner.resize((n, n), Image.LANCZOS)
        img.alpha_composite(inner, ((S - n) // 2, (S - n) // 2))
    else:
        draw_mark(img)
    return img.resize((size, size), Image.LANCZOS)


def save(img, rel):
    path = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)
    print(rel, img.size)


# Ana ikonlar (workflow assets/icon.png'yi legacy mipmap'lere kopyalar)
save(icon(1024), "assets/icon.png")
# Adaptive foreground: şeffaf, işaret güvenli bölge (66/108 daire) içinde kalsın diye %85
save(icon(1024, bg=False, scale=0.85), "assets/icon-foreground.png")
save(Image.new("RGBA", (1024, 1024), BLACK), "assets/icon-background.png")
# Android yoğunlukları (capacitor:sync:after hook'u bunları res/ altına kopyalar)
for dens, fg, legacy in [("mdpi", 108, 48), ("hdpi", 162, 72), ("xhdpi", 216, 96),
                         ("xxhdpi", 324, 144), ("xxxhdpi", 432, 192)]:
    save(icon(fg, bg=False, scale=0.85), f"assets/android-res/mipmap-{dens}/ic_launcher_foreground.png")
    save(icon(legacy), f"assets/android-res/mipmap-{dens}/ic_launcher.png")
    save(icon(legacy), f"assets/android-res/mipmap-{dens}/ic_launcher_round.png")
# Web / favicon
save(icon(512), "public/icon-512.png")
save(icon(192), "public/icon-192.png")
save(icon(180), "public/apple-touch-icon.png")
