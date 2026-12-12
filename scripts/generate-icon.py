#!/usr/bin/env python3
"""Generate the RechargePay launcher icon without external image libraries.

Draws a navy rounded square with an emerald lightning bolt, supersampled 4x for
smooth edges. Run: python3 scripts/generate-icon.py
"""
import os
import struct
import zlib

SIZE = 512
SS = 4
OUT = os.path.join(os.path.dirname(__file__), "..", "apps", "mobile", "assets", "icon.png")

NAVY = (11, 31, 51)
EMERALD = (16, 185, 129)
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


# Lightning bolt polygon in a 64x64 space, matching the admin favicon.
BOLT = [(36, 6), (16, 36), (29, 36), (26, 58), (47, 26), (34, 26), (36, 6)]


def in_polygon(px, py, poly):
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if (yi > py) != (yj > py) and px < (xj - xi) * (py - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def sample(x, y):
    # x, y in 0..SIZE float
    radius = 112.0
    if not in_rounded_rect(x, y, SIZE, radius):
        return TRANSPARENT
    bx = x / SIZE * 64.0
    by = y / SIZE * 64.0
    if in_polygon(bx, by, BOLT):
        return EMERALD + (255,)
    return NAVY + (255,)


rows = []
for py in range(SIZE):
    row = bytearray()
    for px in range(SIZE):
        r = g = b = a = 0
        for sy in range(SS):
            for sx in range(SS):
                c = sample(px + (sx + 0.5) / SS, py + (sy + 0.5) / SS)
                r += c[0]
                g += c[1]
                b += c[2]
                a += c[3]
        n = SS * SS
        row.extend((r // n, g // n, b // n, a // n))
    rows.append(bytes(row))

raw = b"".join(b"\x00" + row for row in rows)


def chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


png = b"\x89PNG\r\n\x1a\n"
png += chunk(b"IHDR", struct.pack(">IIBBBBB", SIZE, SIZE, 8, 6, 0, 0, 0))
png += chunk(b"IDAT", zlib.compress(raw, 9))
png += chunk(b"IEND", b"")

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "wb") as fh:
    fh.write(png)
print("wrote", os.path.abspath(OUT), len(png), "bytes")
