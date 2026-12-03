#!/usr/bin/env python3
"""Gera os ícones PNG da extensão (python3 scripts/icons.py). Requer Pillow."""
import os
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(__file__), "..", "extension", "icons")
os.makedirs(OUT, exist_ok=True)
S = 512  # desenha grande e reduz (antialias)

img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
# fundo com gradiente diagonal índigo -> ciano
grad = Image.new("RGBA", (S, S))
gp = grad.load()
a, b = (79, 70, 229), (34, 211, 238)
for y in range(S):
    for x in range(S):
        t = (x + y) / (2 * S)
        gp[x, y] = tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3)) + (255,)
mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([16, 16, S - 16, S - 16], radius=110, fill=255)
img.paste(grad, (0, 0), mask)

d = ImageDraw.Draw(img)
W = (255, 255, 255, 255)
# teclado: 3 fileiras de teclas
kx, ky, kw, gap = 92, 150, 52, 14
rows = [6, 6, 0]
for r, n in enumerate(rows[:2]):
    for i in range(n - r):
        x = kx + r * 33 + i * (kw + gap)
        y = ky + r * (kw + gap)
        d.rounded_rectangle([x, y, x + kw, y + kw], radius=12, fill=W)
# barra de espaço
d.rounded_rectangle([150, ky + 2 * (kw + gap), 362, ky + 2 * (kw + gap) + kw], radius=12, fill=W)
# "+" no canto
cx, cy, L, T = 392, 380, 58, 22
d.rounded_rectangle([cx - L, cy - T, cx + L, cy + T], radius=10, fill=(250, 204, 21, 255))
d.rounded_rectangle([cx - T, cy - L, cx + T, cy + L], radius=10, fill=(250, 204, 21, 255))

for size in (16, 32, 48, 128):
    img.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, f"icon{size}.png"))
img.resize((256, 256), Image.LANCZOS).save(os.path.join(OUT, "..", "..", "docs-icon.png"))
print("ok")
