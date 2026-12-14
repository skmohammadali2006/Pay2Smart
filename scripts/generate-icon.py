#!/usr/bin/env python3
"""Generate the Pay2Smart launcher icons without external image libraries.

Draws the Pay2Smart ink rounded square with three paper growth bars and a spark
dot, supersampled 4x for smooth edges. Writes the 512px bundle icon plus the
five Android legacy mipmaps. Run: python3 scripts/generate-icon.py
"""
import os
import struct
import zlib

SS = 4
ROOT = os.path.join(os.path.dirname(__file__), "..")
OUT = os.path.join(ROOT, "apps", "mobile", "assets", "icon.png")
MIPMAP_DIR = os.path.join(ROOT, "apps", "mobile", "android", "res")
MIPMAPS = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}

INK = (21, 21, 23)
PAPER = (245, 244, 240)
TRANSPARENT = (0, 0, 0, 0)


def in_rounded_rect(x, y, size, radius):
    r = radius
    if x < r and y < r:
        return (x - r) ** 2 + (y - r) ** 2 <= r * r
    if x > size - r and y < r:
        return (x - (size - r)) ** 2 + (y - r) ** 2 <= r * r
    if x < r and y > size - r:
        return (x - r) ** 2 + (y - (size - r)) ** 2 <= r * r
    if x > size - r and y > size - r:
        return (x - (size - r)) ** 2 + (y - (size - r)) ** 2 <= r * r
    return True


def in_bar(bx, by, x0, y0, x1, y1, r):
    if bx < x0 or bx > x1 or by < y0 or by > y1:
        return False
    left = min(max(bx, x0 + r), x1 - r)
    top = min(max(by, y0 + r), y1 - r)
    return (bx - left) ** 2 + (by - top) ** 2 <= r * r


BARS = [
    (16.0, 37.0, 24.0, 52.0, 3.5),
    (28.0, 29.0, 36.0, 52.0, 3.5),
    (40.0, 21.0, 48.0, 52.0, 3.5),
]
SPARK = (46.0, 16.0, 3.6)


def sample(x, y, size):
    # x, y in 0..size float
    radius = size * 0.219
    if not in_rounded_rect(x, y, size, radius):
        return TRANSPARENT
    bx = x / size * 64.0
    by = y / size * 64.0
    for x0, y0, x1, y1, r in BARS:
        if in_bar(bx, by, x0, y0, x1, y1, r):
            return PAPER + (255,)
    cx, cy, cr = SPARK
    if (bx - cx) ** 2 + (by - cy) ** 2 <= cr * cr:
        return PAPER + (255,)
    return INK + (255,)


def chunk(tag, data):
    return (
        struct.pack(">I", len(data))
        + tag
        + data
        + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    )


def render(size):
    rows = []
    for py in range(size):
        row = bytearray()
        for px in range(size):
            r = g = b = a = 0
            for sy in range(SS):
                for sx in range(SS):
                    c = sample(px + (sx + 0.5) / SS, py + (sy + 0.5) / SS, size)
                    r += c[0]
                    g += c[1]
                    b += c[2]
                    a += c[3]
            n = SS * SS
            row.extend((r // n, g // n, b // n, a // n))
        rows.append(bytes(row))
    raw = b"".join(b"\x00" + row for row in rows)
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    return png


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "wb") as fh:
        fh.write(render(512))
    print("wrote", os.path.abspath(OUT))

    for density, size in MIPMAPS.items():
        folder = os.path.join(MIPMAP_DIR, f"mipmap-{density}")
        os.makedirs(folder, exist_ok=True)
        path = os.path.join(folder, "ic_launcher.png")
        with open(path, "wb") as fh:
            fh.write(render(size))
        print("wrote", os.path.abspath(path))


if __name__ == "__main__":
    main()
