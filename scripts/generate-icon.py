#!/usr/bin/env python3
"""Generate the Pay2Smart launcher icons without external image libraries.

Draws the Pay2Smart ink rounded square with the circular rupee mark and its
speed lines, supersampled 4x for smooth edges. Writes the 512px bundle icon
plus the five Android legacy mipmaps. Run: python3 scripts/generate-icon.py
"""
import math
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

# Geometry in the 486 x 298 artwork coordinate space (see assets/logo.svg).
CIRCLE = (337.0, 148.5, 148.0)
BARS = [
    (144.55, 74.7, 430.0, 106.8, 16.0),
    (112.06, 138.4, 430.0, 170.4, 16.0),
    (154.33, 201.6, 430.0, 233.6, 16.0),
]
PILLS = [
    (1.0, 138.3, 84.05, 170.2, 15.95),
    (73.57, 201.6, 135.16, 233.8, 16.1),
]
SLOTS = [
    (-59.0, 43.4, 269.0, 74.7, 15.65),
    (-59.0, 106.8, 236.1, 138.4, 15.8),
    (-59.0, 170.4, 253.25, 201.6, 15.6),
]
RUPEE = [
    (299.25, 63.34), (295.87, 65.37), (290.82, 78.37), (290.53, 84.37),
    (291.84, 86.37), (325.25, 87.02), (333.25, 88.2), (346.04, 94.37),
    (352.95, 103.37), (298.25, 104.7), (294.85, 108.37), (290.8, 119.37),
    (291.25, 126.72), (295.25, 127.9), (355.25, 127.76), (356.44, 129.37),
    (354.81, 135.37), (350.25, 143.18), (345.96, 147.37), (340.25, 150.58),
    (331.25, 153.39), (323.25, 154.3), (294.25, 155.22), (293.14, 157.37),
    (293.68, 177.37), (356.25, 249.58), (359.25, 250.9), (393.25, 250.52),
    (393.58, 247.37), (332.32, 177.37), (353.25, 172.7), (362.25, 168.6),
    (370.25, 162.8), (380.54, 150.37), (384.56, 141.37), (388.25, 127.95),
    (407.25, 127.69), (410.96, 125.37), (416.92, 110.37), (416.72, 105.37),
    (414.25, 104.2), (387.25, 104.13), (379.36, 87.37), (406.25, 86.9),
    (410.25, 85.6), (416.96, 70.37), (416.72, 64.37), (414.25, 63.07),
]
RUPEE_BOUNDS = (290.0, 62.0, 418.0, 252.0)
CANVAS_W, CANVAS_H = 486.0, 298.0
MARK_RATIO = 0.72


def in_rounded_rect(x, y, x0, y0, x1, y1, r):
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def in_rupee(x, y):
    x0, y0, x1, y1 = RUPEE_BOUNDS
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    inside = False
    n = len(RUPEE)
    j = n - 1
    for i in range(n):
        xi, yi = RUPEE[i]
        xj, yj = RUPEE[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def in_mark(x, y):
    cx, cy, r = CIRCLE
    inside = (x - cx) ** 2 + (y - cy) ** 2 <= r * r
    if not inside:
        for bar in BARS:
            if in_rounded_rect(x, y, *bar):
                inside = True
                break
    if not inside:
        for pill in PILLS:
            if in_rounded_rect(x, y, *pill):
                inside = True
                break
    if not inside:
        return False
    for slot in SLOTS:
        if in_rounded_rect(x, y, *slot):
            return False
    return not in_rupee(x, y)


def in_tile(x, y, size, radius):
    if x < 0 or x > size or y < 0 or y > size:
        return False
    cx = min(max(x, radius), size - radius)
    cy = min(max(y, radius), size - radius)
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius


def chunk(tag, data):
    return (
        struct.pack(">I", len(data))
        + tag
        + data
        + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    )


def render(size):
    radius = size * 0.219
    scale = size * MARK_RATIO / CANVAS_W
    off_x = (size - CANVAS_W * scale) / 2.0
    off_y = (size - CANVAS_H * scale) / 2.0
    step = 1.0 / SS
    rows = []
    for py in range(size):
        row = bytearray()
        for px in range(size):
            red = green = blue = opaque = 0
            for sy in range(SS):
                ty = py + (sy + 0.5) * step
                my = (ty - off_y) / scale
                for sx in range(SS):
                    tx = px + (sx + 0.5) * step
                    if not in_tile(tx, ty, size, radius):
                        continue
                    mx = (tx - off_x) / scale
                    if in_mark(mx, my):
                        red += PAPER[0]
                        green += PAPER[1]
                        blue += PAPER[2]
                    else:
                        red += INK[0]
                        green += INK[1]
                        blue += INK[2]
                    opaque += 1
            n = SS * SS
            if opaque:
                row.extend(
                    (
                        red // opaque,
                        green // opaque,
                        blue // opaque,
                        opaque * 255 // n,
                    )
                )
            else:
                row.extend(TRANSPARENT)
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
