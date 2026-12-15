"""Membuat ikon Kilat (petir di kotak membulat) tanpa dependensi: PNG + ICO multi-ukuran.
Jalankan: python3 scripts/gen-icons.py"""
import struct, zlib, os

BOLT = [(0.58, 0.12), (0.30, 0.54), (0.47, 0.54), (0.40, 0.88), (0.72, 0.44), (0.54, 0.44)]

def inside(px, py):
    c, j = False, len(BOLT) - 1
    for i in range(len(BOLT)):
        xi, yi = BOLT[i]; xj, yj = BOLT[j]
        if (yi > py) != (yj > py) and px < (xj - xi) * (py - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c

def rrect(px, py, r=0.22):
    x, y = min(px, 1 - px), min(py, 1 - py)
    return x >= r or y >= r or (r - x) ** 2 + (r - y) ** 2 <= r * r

def png_bytes(size):
    s = 4 if size >= 64 else 8  # supersampling lebih banyak untuk ukuran kecil
    n = size * s
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            r = g = b = a = 0
            for sy in range(s):
                for sx in range(s):
                    px, py = (x * s + sx + 0.5) / n, (y * s + sy + 0.5) / n
                    if not rrect(px, py):
                        continue
                    if inside(px, py):
                        cr, cg, cb = 255, 205, 40
                    else:
                        cr, cg, cb = int(38 + 20 * py), int(40 + 20 * py), int(62 + 30 * py)
                    r += cr; g += cg; b += cb; a += 1
            if a:
                row += bytes([r // a, g // a, b // a, round(255 * a / (s * s))])
            else:
                row += bytes(4)
        rows.append(bytes(row))
    def chunk(t, d):
        c = struct.pack('>I', len(d)) + t + d
        return c + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(b''.join(rows), 9)) + chunk(b'IEND', b''))

def ico_bytes(sizes):
    imgs = [png_bytes(s) for s in sizes]
    out = struct.pack('<HHH', 0, 1, len(sizes))
    offset = 6 + 16 * len(sizes)
    for s, d in zip(sizes, imgs):
        out += struct.pack('<BBBBHHII', s % 256, s % 256, 0, 0, 1, 32, len(d), offset)
        offset += len(d)
    return out + b''.join(imgs)

if __name__ == '__main__':
    here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
    open(os.path.join(here, 'icon.png'), 'wb').write(png_bytes(256))
    open(os.path.join(here, 'tray.png'), 'wb').write(png_bytes(32))
    open(os.path.join(here, 'icon.ico'), 'wb').write(ico_bytes([16, 20, 24, 32, 40, 48, 64, 128, 256]))
    print('ikon dibuat di', os.path.normpath(here))
