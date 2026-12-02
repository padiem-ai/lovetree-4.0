# -*- coding: utf-8 -*-
"""밝은 정원: 햇빛 번지는 숲, 흰 울타리와 기둥, 꽃 덩굴, 수국, 잔디, 돌바닥, 들꽃."""
import math
import numpy as np
from brush import F32, col, ramp, bez2, bez3, mixc, ribbon, smooth, Mask
from props import glow, WHITE, round_mask
import room as R


def backdrop(c, W, H, horizon, sun=(0.5, 0.12), seed=3):
    rng = np.random.default_rng(seed)
    L, T, R, B = c.L, c.T, c.R, c.B

    def fn(X, Y):
        t = np.clip(Y / horizon, 0, 1)
        sky = ramp([(0, (253, 248, 228)), (0.45, (238, 244, 214)), (1, (206, 228, 176))], t)
        g = np.clip((Y - horizon) / (H - horizon), 0, 1)
        lawn = ramp([(0, (176, 208, 132)), (1, (128, 174, 92))], g)
        return np.where((Y < horizon)[..., None], sky, lawn)

    c.fill(c.rect(L, T, R, B), fn, ang=lambda X, Y: 0.3 + 0.5 * np.sin(X / 260.0), size=(90, 30), density=1.6, alpha=0.5, jitter=4, hue_jit=2)
    # 멀리 번진 나무와 햇빛 조각
    for i in range(150):
        px = rng.uniform(L - 60, R + 60); py = rng.uniform(T - 40, horizon + 20)
        edge = min(1.0, abs(px / W - 0.5) * 2)
        if rng.random() > 0.25 + 0.75 * edge ** 0.7:
            continue
        r = rng.uniform(60, 190) * (0.6 + 0.6 * edge)
        tone = rng.random()
        cc = mixc(col(120, 168, 104), col(196, 220, 150), tone)
        c.dab(px, py, r, cc, alpha=rng.uniform(0.22, 0.5), gauss=True)
    for i in range(110):
        px = rng.uniform(L, R); py = rng.uniform(T, horizon)
        r = rng.uniform(8, 34)
        c.dab(px, py, r, col(255, 252, 214), alpha=rng.uniform(0.12, 0.4), hard=0.25, mode='screen')
    sx, sy = sun[0] * W, sun[1] * H
    for (r, a) in ((H * 0.75, 0.35), (H * 0.45, 0.4), (H * 0.22, 0.5)):
        c.dab(sx, sy, r, col(255, 250, 214), alpha=a, mode='screen', gauss=True)
    for i in range(18):
        a = -math.pi / 2 + (i - 8.5) * 0.19
        c.stroke(sx + math.cos(a) * H * 0.2, sy + math.sin(a) * H * 0.2, a, H * 0.34, 14, col(255, 252, 226),
                 alpha=0.10, bristle=0.4, dry=0.5, mode='screen', cvar=0)


def hedge(c, x0, x1, y0, y1, seed=1, dark=(96, 146, 88), light=(160, 198, 118)):
    rng = np.random.default_rng(seed)
    n = int((x1 - x0) * (y1 - y0) / 900)
    for i in range(n):
        px = rng.uniform(x0, x1); py = rng.uniform(y0, y1)
        t = 1 - (py - y0) / (y1 - y0)
        c.dab(px, py, rng.uniform(16, 40), mixc(col(dark), col(light), np.clip(t * 0.8 + rng.normal(0, 0.2), 0, 1)),
              alpha=rng.uniform(0.35, 0.7), hard=0.2)


def fence(c, x0, x1, y_top, y_bot, step=46, pw=30, fade=1.0):
    """흰 나무 울타리."""
    white = col(252, 248, 238)
    for ry in (y_top + (y_bot - y_top) * 0.30, y_top + (y_bot - y_top) * 0.76):
        m = c.rect(x0, ry, x1, ry + pw * 0.42)
        c.fill(m, white * 0.93, ang=0.0, size=(70, 5), density=2.0, alpha=0.8 * fade, jitter=3, hue_jit=1, base=0.9 * fade)
        c.lines([np.array([(x0, ry + pw * 0.42), (x1, ry + pw * 0.42)], F32)], col(168, 176, 140), width=2.0, alpha=0.5 * fade)
    x = x0
    i = 0
    while x < x1:
        hgt = (y_bot - y_top) * (1.0 + 0.03 * math.sin(i * 1.7))
        yt = y_bot - hgt
        poly = [(x, y_bot), (x, yt + pw * 0.45), (x + pw / 2, yt), (x + pw, yt + pw * 0.45), (x + pw, y_bot)]
        m = c.poly(poly)

        def fn(X, Y, x=x):
            u = (X - x) / pw
            return white * (1.0 - 0.16 * u - 0.10 * np.clip((Y - y_top) / (y_bot - y_top), 0, 1))[..., None]

        c.fill(m, fn, ang=math.pi / 2, size=(60, 5), density=2.0, alpha=0.8 * fade, jitter=3, hue_jit=1, base=0.92 * fade)
        c.lines([np.array([(x + pw, yt + pw * 0.45), (x + pw, y_bot)], F32)], col(170, 178, 146), width=1.8, alpha=0.55 * fade)
        c.lines([np.array([(x + 1, yt + pw * 0.45), (x + 1, y_bot)], F32)], col(255, 255, 255), width=1.2, alpha=0.7 * fade)
        x += step
        i += 1


def post(c, x, w, y0, y1):
    """흰 기둥."""
    white = col(250, 246, 236)
    m = c.rect(x, y0, x + w, y1)

    def fn(X, Y):
        u = (X - x) / w
        return white * (0.98 - 0.22 * np.abs(u - 0.3) ** 1.2)[..., None] * col(1.0, 0.99, 0.94)

    c.fill(m, fn, ang=math.pi / 2, size=(120, 6), density=2.0, alpha=0.8, jitter=3, hue_jit=1.5)
    c.lines([np.array([(x + w, y0), (x + w, y1)], F32)], col(176, 182, 150), width=2.4, alpha=0.6)
    c.lines([np.array([(x + w * 0.3, y0), (x + w * 0.3, y1)], F32)], col(255, 255, 255), width=2.0, alpha=0.6)


def arch(c, x0, x1, y_spring, rise, w):
    """기둥 위의 둥근 아치."""
    t = np.linspace(math.pi, 2 * math.pi, 60)
    cx = (x0 + x1 + w) / 2; rx = (x1 + w - x0) / 2
    outer = np.stack([cx + rx * np.cos(t), y_spring + rise * np.sin(t)], 1)
    inner = np.stack([cx + (rx - w) * np.cos(t), y_spring + (rise - w * 0.8) * np.sin(t)], 1)[::-1]
    m = c.poly(np.vstack([outer, inner]))
    white = col(250, 246, 236)
    c.fill(m, lambda X, Y: white * (0.9 + 0.1 * np.clip((y_spring - Y) / rise, 0, 1))[..., None],
           ang=lambda X, Y: np.arctan2(Y - y_spring, X - cx) + math.pi / 2, size=(80, 6), density=2.0, alpha=0.8, jitter=3, hue_jit=1.5)
    c.lines([inner], col(176, 182, 150), width=2.4, alpha=0.6)


def blossom(c, x, y, r, rot=0.0, petal=(255, 254, 248), heart=(246, 206, 90), shade=(196, 206, 176), n=5):
    """흰 꽃 한 송이."""
    c.dab(x + r * 0.12, y + r * 0.2, r * 1.05, col(60, 96, 60), alpha=0.28, hard=0.2)
    for i in range(n):
        a = rot + i * 2 * math.pi / n
        px = x + math.cos(a) * r * 0.52; py = y + math.sin(a) * r * 0.52
        c.dab(px + 0.6, py + 0.9, r * 0.5, col(shade), alpha=0.8, ry=r * 0.36, rot=a, hard=0.5)
        c.dab(px, py, r * 0.48, col(petal), alpha=0.97, ry=r * 0.34, rot=a, hard=0.55)
    c.dab(x, y, r * 0.24, col(heart), alpha=1.0, hard=0.5)
    c.dab(x - r * 0.05, y - r * 0.06, r * 0.1, col(255, 240, 170), alpha=0.9, hard=0.3)


def flower_vine(c, path, n=20, leaf_size=(16, 30), flowers=9, fr=(11, 17), seed=5,
                dark=(74, 126, 70), light=(170, 204, 110), stem=(104, 96, 60)):
    """잎과 흰 꽃이 달린 덩굴."""
    rng = np.random.default_rng(seed)
    P = smooth(path, n=10)
    c.lines([P], col(stem), width=2.6, alpha=0.9)
    idx = np.linspace(2, len(P) - 2, n).astype(int)
    for i, j in enumerate(idx):
        p = P[j]
        d = P[min(len(P) - 1, j + 1)] - P[j - 1]
        th = math.atan2(d[1], d[0])
        side = 1 if i % 2 == 0 else -1
        a = th + side * rng.uniform(0.6, 1.4)
        s = rng.uniform(*leaf_size)
        st = (p[0] + 6 * math.cos(a), p[1] + 6 * math.sin(a))
        c.lines([np.array([p, st], F32)], col(stem), width=1.6, alpha=0.9)
        R.leaf(c, st[0], st[1], s, a + rng.normal(0, 0.2), mixc(col(dark), col(light), rng.random() ** 1.1))
    fi = np.linspace(3, len(P) - 3, flowers).astype(int)
    for j in fi:
        p = P[j]
        blossom(c, p[0] + rng.normal(0, 12), p[1] + rng.normal(0, 12), rng.uniform(*fr), rot=rng.uniform(0, 6.28))


def hydrangea(c, x, y, r, heads=4, seed=2):
    """수국 덤불: 잎 덩어리 위에 흰 꽃 뭉치."""
    rng = np.random.default_rng(seed)
    for i in range(int(r * 0.5)):
        a = rng.uniform(0, 2 * math.pi); d = math.sqrt(rng.random()) * r * 1.15
        px = x + d * math.cos(a); py = y + d * math.sin(a) * 0.8
        R.leaf(c, px, py, rng.uniform(22, 40), rng.uniform(0, 6.28), mixc(col(66, 118, 66), col(150, 190, 100), rng.random()))
    for hd in range(heads):
        a = 2 * math.pi * hd / heads + rng.uniform(-0.4, 0.4)
        hx = x + math.cos(a) * r * 0.55 * rng.uniform(0.5, 1.0); hy = y + math.sin(a) * r * 0.45 * rng.uniform(0.5, 1.0) - r * 0.1
        hr = r * rng.uniform(0.36, 0.46)
        c.dab(hx + 3, hy + 5, hr * 1.05, col(70, 110, 74), alpha=0.4, hard=0.2)
        c.dab(hx, hy, hr, col(226, 232, 214), alpha=0.95, hard=0.5)
        for i in range(int(hr * 1.6)):
            aa = rng.uniform(0, 2 * math.pi); dd = math.sqrt(rng.random()) * hr * 0.95
            px = hx + dd * math.cos(aa); py = hy + dd * math.sin(aa)
            lit = 0.5 - 0.5 * (dd * math.sin(aa)) / hr
            for q in range(4):
                qa = aa + q * math.pi / 2
                c.dab(px + 2.6 * math.cos(qa), py + 2.6 * math.sin(qa), 2.6, mixc(col(208, 218, 196), col(255, 255, 250), lit),
                      alpha=0.95, hard=0.45)
            c.dab(px, py, 1.1, col(214, 220, 150), alpha=0.9, hard=0.4)


def grass(c, x0, x1, y0, y1, n=2600, seed=4, long=22):
    rng = np.random.default_rng(seed)
    for i in range(n):
        px = rng.uniform(x0, x1); py = y0 + rng.random() ** 0.8 * (y1 - y0)
        t = (py - y0) / (y1 - y0)
        ln = long * (0.5 + t) * rng.uniform(0.6, 1.3)
        a = -math.pi / 2 + rng.normal(0, 0.28)
        cc = mixc(col(112, 160, 82), col(206, 228, 140), rng.random() ** 1.4)
        c.stroke(px, py, a, ln, 2.2 + 1.5 * t, cc, alpha=rng.uniform(0.45, 0.85), bristle=0.2, dry=0.2, cvar=5)


def patio(c, cx, cy, rx, ry, seed=6):
    """둥근 돌바닥."""
    rng = np.random.default_rng(seed)
    c.dab(cx, cy + ry * 0.2, rx * 1.05, col(86, 124, 70), alpha=0.35, ry=ry * 1.15, hard=0.1)
    m = c.ellipse(cx, cy, rx, ry)
    c.fill(m, col(190, 178, 150), ang=0.0, size=(40, 8), density=2.0, alpha=0.8, jitter=6)
    rings = 5
    for ri in range(rings):
        f0 = ri / rings; f1 = (ri + 1) / rings
        nseg = max(5, int(6 + ri * 6))
        off = rng.random()
        for si in range(nseg):
            a0 = 2 * math.pi * (si + off) / nseg; a1 = 2 * math.pi * (si + 1 + off) / nseg
            pts = []
            for (f, a) in ((f0, a0), (f0, a1), (f1, a1), (f1, a0)):
                ff = f + (0.012 if f == f0 else -0.012) + rng.normal(0, 0.008)
                aa = a + (0.03 if a == a0 else -0.03) / max(0.25, f + 0.1) + rng.normal(0, 0.012)
                pts.append((cx + rx * ff * math.cos(aa), cy + ry * ff * math.sin(aa)))
            if ri == 0:
                pts = [(cx + rx * f1 * 0.94 * math.cos(a), cy + ry * f1 * 0.94 * math.sin(a)) for a in np.linspace(a0 + 0.06, a1 - 0.06, 5)] + [(cx, cy)]
            sm = round_mask(c.poly(pts), c, 2.2).times(m)
            tone = rng.uniform(0.9, 1.06)
            base = mixc(col(240, 230, 208), col(226, 206, 186), rng.random()) * tone
            mx = sum(p[0] for p in pts) / len(pts); my = sum(p[1] for p in pts) / len(pts)
            c.fill(sm, lambda X, Y, base=base, my=my: base * (1.0 - 0.10 * np.clip((Y - my) / 14.0, -1, 1))[..., None],
                   ang=rng.uniform(0, 3.14), size=(22, 6), density=2.0, alpha=0.7, jitter=5)
    return m


def daisy(c, x, y, r, seed=0, stem=90):
    rng = np.random.default_rng(seed)
    sp = bez2((x + rng.uniform(-20, 20), y + stem), (x + rng.uniform(-12, 12), y + stem * 0.5), (x, y), 12)
    c.lines([sp], col(96, 150, 70), width=3.0, alpha=0.95)
    n = 14
    rot = rng.uniform(0, 1)
    c.dab(x + 2, y + 4, r * 1.05, col(70, 110, 60), alpha=0.3, hard=0.2)
    for i in range(n):
        a = rot + i * 2 * math.pi / n
        px = x + math.cos(a) * r * 0.58; py = y + math.sin(a) * r * 0.58 * 0.9
        c.dab(px + 0.8, py + 1.2, r * 0.46, col(206, 212, 196), alpha=0.85, ry=r * 0.17, rot=a, hard=0.5)
        c.dab(px, py, r * 0.44, col(255, 255, 252), alpha=0.97, ry=r * 0.15, rot=a, hard=0.55)
    c.dab(x, y, r * 0.27, col(240, 190, 60), alpha=1.0, ry=r * 0.24, hard=0.5)
    c.dab(x - r * 0.06, y - r * 0.07, r * 0.14, col(255, 228, 120), alpha=0.9, hard=0.3)


def lavender(c, x, y, h, seed=0, lean=0.0):
    rng = np.random.default_rng(seed)
    top = (x + lean * h, y - h)
    sp = bez2((x, y), (x + lean * h * 0.3, y - h * 0.5), top, 14)
    c.lines([sp], col(120, 160, 96), width=2.8, alpha=0.95)
    for i in range(int(h * 0.46 / 7)):
        t = 1 - i * 7 / h
        p = sp[min(13, int(t * 13))]
        for s in (-1, 1):
            px = p[0] + s * rng.uniform(3, 6); py = p[1] + rng.uniform(-2, 2)
            cc = mixc(col(126, 96, 180), col(196, 170, 232), rng.random())
            c.dab(px, py, 6.0, cc * 0.8, alpha=0.92, ry=4.2, hard=0.4)
            c.dab(px - 0.8, py - 1.2, 4.0, cc, alpha=0.95, ry=2.8, hard=0.4)


def small_bow(c, x, y, s, base=(248, 236, 208)):
    from props import paint_bow
    paint_bow(c, x, y, s, s * 0.6, base, tails=0.9, shadow=0.25)
