# -*- coding: utf-8 -*-
"""밤의 방: 벽, 마루, 눈 내리는 창, 랜턴과 초, 담요, 선반과 소품, 덩굴."""
import math
import numpy as np
import cv2
from brush import F32, col, ramp, bez2, bez3, mixc, ribbon, smooth, Mask
from props import glow, WHITE, paint_bow, round_mask


def wood(c, m, base, ang, size=(46, 7), lit=None, jitter=7, grain=10, density=2.0, alpha=0.8):
    base = col(base)
    fn = (lambda X, Y: base * lit(X, Y)[..., None]) if lit is not None else base
    c.fill(m, fn, ang=ang, size=size, density=density, alpha=alpha, jitter=jitter, ang_jit=0.05, hue_jit=2)
    rng = c.rng
    ys, xs = np.nonzero(m.a > 0.5)
    if len(xs) == 0:
        return
    for i in range(grain):
        j = rng.integers(0, len(xs))
        x = (xs[j] + m.x0) / c.S; y = (ys[j] + m.y0) / c.S
        ln = size[0] * rng.uniform(0.8, 2.2)
        dx, dy = math.cos(ang) * ln / 2, math.sin(ang) * ln / 2
        c.lines([np.array([(x - dx, y - dy), (x + dx, y + dy)], F32)], base * (0.55 if rng.random() < 0.7 else 1.35),
                width=1.2, alpha=0.4, clip=m)


def flame(c, x, y, s=1.0, glow_r=110, glow_a=0.34):
    """촛불. (x,y) 심지 끝."""
    glow(c, x, y - 9 * s, glow_r, (255, 176, 84), glow_a)
    outer = smooth([(x, y + 2 * s), (x - 5.5 * s, y - 6 * s), (x - 3 * s, y - 15 * s), (x, y - 25 * s),
                    (x + 3 * s, y - 15 * s), (x + 5.5 * s, y - 6 * s)], n=8, closed=True)
    c.flat(c.poly(outer, feather=0.8 * s), col(255, 170, 60), 0.95)
    inner = smooth([(x, y), (x - 3.4 * s, y - 6 * s), (x - 1.6 * s, y - 13 * s), (x, y - 19 * s),
                    (x + 1.6 * s, y - 13 * s), (x + 3.4 * s, y - 6 * s)], n=8, closed=True)
    c.flat(c.poly(inner, feather=0.6 * s), col(255, 236, 160), 0.95)
    c.dab(x, y - 6 * s, 2.6 * s, col(255, 255, 240), alpha=0.95, ry=5 * s, hard=0.2)
    c.lines([np.array([(x, y + 1 * s), (x, y + 5 * s)], F32)], col(40, 24, 20), width=1.3 * s, alpha=0.9)
    c.n += 2


def pillar_candle(c, x, y, w, h, body=(240, 226, 200)):
    """굵은 초. (x,y) 바닥 가운데."""
    body = col(body)
    m = c.poly(np.vstack([[(x - w / 2, y), (x - w / 2, y - h)],
                          smooth([(x - w / 2, y - h), (x, y - h - 4), (x + w / 2, y - h)], n=6),
                          [(x + w / 2, y - h), (x + w / 2, y)]]))

    def fn(X, Y):
        u = (X - x) / (w / 2)
        t = np.clip((y - Y) / h, 0, 1)
        sh = (1.0 - 0.34 * np.abs(u) ** 1.5) * (0.62 + 0.5 * t ** 1.4)
        warm = col(255, 214, 150)
        return mixc(body * sh[..., None], warm, (0.5 * t ** 3)[..., None])

    c.fill(m, fn, ang=math.pi / 2, size=(h * 0.4, 5), density=2.4, alpha=0.8, jitter=5, ang_jit=0.06)
    c.dab(x, y - h, w * 0.42, col(255, 232, 170), alpha=0.8, ry=4.5, hard=0.3)
    flame(c, x, y - h - 6, 1.15, glow_r=130)


def votive(c, x, y, w, h, heart=False):
    """빛나는 유리 초 그릇. (x,y) 바닥 가운데."""
    glow(c, x, y - h * 0.5, w * 2.6, (255, 170, 80), 0.3)
    m = round_mask(c.rect(x - w / 2, y - h, x + w / 2, y), c, 3)

    def fn(X, Y):
        d = np.hypot((X - x) / (w * 0.5), (Y - (y - h * 0.45)) / (h * 0.55))
        return ramp([(0, (255, 244, 196)), (0.55, (255, 196, 104)), (1, (206, 110, 46))], d)

    c.fill(m, fn, ang=math.pi / 2, size=(h * 0.4, 5), density=2.2, alpha=0.8, jitter=6)
    rng = c.rng
    for i in range(int(w * h / 70)):
        px = x + rng.uniform(-w * 0.42, w * 0.42); py = y - rng.uniform(h * 0.1, h * 0.9)
        c.dab(px, py, 1.6 + rng.random() * 1.4, col(255, 250, 220), alpha=0.75, hard=0.3, clip=m)
    if heart:
        hx, hy, s = x, y - h * 0.5, w * 0.2
        hp = smooth([(hx, hy + s), (hx - s * 1.1, hy - s * 0.1), (hx - s * 0.55, hy - s * 0.9), (hx, hy - s * 0.35),
                     (hx + s * 0.55, hy - s * 0.9), (hx + s * 1.1, hy - s * 0.1)], n=6, closed=True)
        c.flat(c.poly(hp), col(255, 252, 226), 0.9)
    c.lines([np.array([(x - w / 2 + 2, y - h + 3), (x - w / 2 + 2, y - 4)], F32)], col(255, 250, 230), width=1.6, alpha=0.6)
    c.lines([np.array([(x - w / 2, y - h), (x + w / 2, y - h)], F32)], col(255, 236, 190), width=1.8, alpha=0.8)


def lantern(c, x, y, w, h):
    """랜턴. (x,y) 바닥 가운데, w 몸통 너비, h 몸통 높이."""
    rng = c.rng
    glow(c, x, y - h * 0.5, w * 3.4, (255, 168, 76), 0.42)
    dark = col(30, 20, 20); edge = col(150, 96, 56)
    # 바닥판
    c.fill(c.rect(x - w * 0.6, y - 9, x + w * 0.6, y), dark * 1.2, ang=0.0, size=(30, 4), density=2.2, alpha=0.9, jitter=4)
    body = c.rect(x - w / 2, y - h - 9, x + w / 2, y - 9)

    def glass(X, Y):
        d = np.hypot((X - x) / (w * 0.62), (Y - (y - h * 0.42)) / (h * 0.62))
        return ramp([(0, (255, 246, 200)), (0.35, (255, 214, 126)), (0.75, (236, 146, 60)), (1, (150, 70, 30))], d)

    c.fill(body, glass, ang=math.pi / 2, size=(h * 0.3, 7), density=2.2, alpha=0.75, jitter=6)
    # 안의 초
    cw, ch = w * 0.26, h * 0.34
    cm = c.rect(x - cw / 2, y - 9 - ch, x + cw / 2, y - 9)
    c.fill(cm, lambda X, Y: mixc(col(255, 240, 206), col(232, 180, 120), np.clip((Y - (y - 9 - ch)) / ch, 0, 1)[..., None]),
           ang=math.pi / 2, size=(ch * 0.5, 4), density=2.2, alpha=0.85, jitter=4)
    flame(c, x, y - 9 - ch - 5, 1.35, glow_r=w * 1.3, glow_a=0.5)
    # 별 무늬 창살: 가운데 세로·가로 살과 테
    bars = [((x - w / 2, y - h - 9), (x - w / 2, y - 9)), ((x + w / 2, y - h - 9), (x + w / 2, y - 9)),
            ((x - w / 2, y - h - 9), (x + w / 2, y - h - 9)), ((x - w / 2, y - 9), (x + w / 2, y - 9)),
            ((x, y - h - 9), (x, y - 9))]
    for (a, b) in bars:
        c.lines([np.array([a, b], F32)], dark, width=w * 0.085, alpha=0.96)
    c.lines([np.array([(x - w / 2, y - 9 - h * 0.62), (x + w / 2, y - 9 - h * 0.62)], F32)], dark, width=w * 0.05, alpha=0.9)
    # 오른쪽 모서리의 따뜻한 빛
    c.lines([np.array([(x + w / 2 + 2, y - h - 6), (x + w / 2 + 2, y - 12)], F32)], edge, width=2.0, alpha=0.75)
    c.lines([np.array([(x + 1.5, y - h - 6), (x + 1.5, y - 12)], F32)], edge * 0.8, width=1.2, alpha=0.5)
    # 지붕
    ry0 = y - h - 9
    roof = [(x - w * 0.66, ry0), (x + w * 0.66, ry0), (x + w * 0.2, ry0 - h * 0.34), (x - w * 0.2, ry0 - h * 0.34)]
    rm = c.poly(roof)

    def roof_fn(X, Y):
        u = (X - x) / (w * 0.66)
        return mixc(col(34, 22, 22), col(120, 74, 46), np.clip(0.5 + 0.6 * u, 0, 1)[..., None])

    c.fill(rm, roof_fn, ang=math.pi / 2 + 0.1, size=(h * 0.2, 5), density=2.4, alpha=0.85, jitter=5)
    for i in range(7):
        px = x + rng.uniform(-w * 0.42, w * 0.42); py = ry0 - rng.uniform(h * 0.06, h * 0.26)
        if abs(px - x) < w * (0.62 - 0.46 * (ry0 - py) / (h * 0.34)):
            c.dab(px, py, 2.0, col(255, 216, 130), alpha=0.95, hard=0.3)
            c.dab(px, py, 6.0, col(255, 180, 90), alpha=0.35, mode='screen', gauss=True)
    c.lines([np.array([(x - w * 0.66, ry0), (x + w * 0.66, ry0)], F32)], dark * 0.8, width=4.0, alpha=0.95)
    capm = c.rect(x - w * 0.14, ry0 - h * 0.34 - 10, x + w * 0.14, ry0 - h * 0.34)
    c.fill(capm, col(60, 38, 32), ang=0.0, size=(12, 4), density=2.4, alpha=0.9, jitter=4)
    ring = np.stack([x + 12 * np.cos(np.linspace(0, 2 * math.pi, 24)), ry0 - h * 0.34 - 21 + 11 * np.sin(np.linspace(0, 2 * math.pi, 24))], 1)
    c.lines([ring], col(70, 46, 36), width=3.2, alpha=0.95)
    c.lines([ring[14:22]], col(170, 112, 66), width=1.4, alpha=0.8)


def snowy_fir(c, x, y_top, y_bot, w, clip, dark=(22, 44, 64), snow=(206, 220, 244), tiers=7, seed=0):
    """창밖의 눈 덮인 전나무."""
    rng = np.random.default_rng(seed)
    dark = col(dark); snow = col(snow)
    H = y_bot - y_top
    for i in range(tiers):
        t0 = i / tiers; t1 = (i + 1.25) / tiers
        ya = y_top + H * t0; yb = y_top + H * min(1.0, t1)
        hw = w * (0.16 + 0.84 * (i + 1) / tiers)
        tri = [(x, ya - H * 0.02), (x + hw, yb), (x + hw * 0.5, yb - H * 0.012), (x, yb + H * 0.02), (x - hw * 0.5, yb - H * 0.012), (x - hw, yb)]
        m = c.poly(tri).times(clip)
        c.fill(m, lambda X, Y: dark * (0.75 + 0.5 * np.clip((Y - ya) / (yb - ya + 1e-3), 0, 1))[..., None],
               ang=lambda X, Y: math.pi / 2 + (X - x) / (hw + 1e-3) * 0.9, size=(H / tiers * 0.7, 4), density=2.4, alpha=0.85, jitter=6)
        # 층 위에 얹힌 눈
        n = max(3, int(hw / 7))
        for j in range(n):
            u = rng.uniform(-0.92, 0.92)
            px = x + u * hw * rng.uniform(0.45, 1.0)
            frac = abs(px - x) / (hw + 1e-3)
            py = ya + (yb - ya) * frac * 0.92 - 2
            r = (3.5 + 4.0 * rng.random()) * (0.6 + 0.6 * (i + 1) / tiers)
            c.dab(px + 1, py + 2.2, r * 1.05, col(96, 118, 170), alpha=0.7, clip=clip, hard=0.3, ry=r * 0.7)
            c.dab(px, py, r, snow * (0.86 + 0.14 * rng.random()), alpha=0.92, clip=clip, hard=0.4, ry=r * 0.62)
            c.dab(px - 0.5, py - 1.0, r * 0.55, col(248, 250, 255), alpha=0.8, clip=clip, hard=0.3, ry=r * 0.4)


def window(c, x0, y0, x1, y1, moon=(0.72, 0.36), seed=4):
    """눈 내리는 밤이 보이는 창."""
    rng = np.random.default_rng(seed)
    W = x1 - x0; H = y1 - y0
    glass = c.rect(x0, y0, x1, y1)

    def sky(X, Y):
        t = np.clip((Y - y0) / (H * 0.82), 0, 1)
        return ramp([(0, (13, 18, 50)), (0.5, (26, 38, 88)), (1, (62, 86, 146))], t)

    c.fill(glass, sky, ang=0.15, size=(60, 14), density=1.8, alpha=0.6, jitter=3, hue_jit=1.5)
    # 별
    for i in range(70):
        px = x0 + rng.random() * W; py = y0 + rng.random() ** 1.4 * H * 0.6
        c.dab(px, py, 0.9 + rng.random() * 1.2, col(226, 232, 255), alpha=0.35 + 0.6 * rng.random(), hard=0.3, clip=glass)
    # 달
    mx, my, mr = x0 + moon[0] * W, y0 + moon[1] * H, W * 0.078
    for (r, a) in ((mr * 5.0, 0.16), (mr * 2.8, 0.22), (mr * 1.6, 0.3)):
        c.dab(mx, my, r, col(170, 196, 255), alpha=a, mode='screen', gauss=True, clip=glass)
    mm = c.ellipse(mx, my, mr, mr).times(glass)
    c.fill(mm, lambda X, Y: mixc(col(255, 250, 232), col(226, 214, 196), np.clip(0.5 + ((X - mx) + (Y - my)) / (2.4 * mr), 0, 1)[..., None]),
           ang=0.8, size=(mr * 0.7, mr * 0.22), density=2.6, alpha=0.7, jitter=4)
    for (dx, dy, r) in ((-0.3, -0.2, 0.22), (0.25, 0.1, 0.3), (-0.1, 0.4, 0.18), (0.35, -0.38, 0.14)):
        c.dab(mx + dx * mr, my + dy * mr, r * mr, col(206, 196, 186), alpha=0.5, hard=0.2, clip=mm)
    # 먼 언덕
    hy = y0 + H * 0.70
    xs = np.linspace(x0 - 10, x1 + 10, 40)
    far = np.stack([xs, hy - 26 - 22 * np.sin((xs - x0) / W * 5.2 + 0.6) - 14 * np.sin((xs - x0) / W * 11.0)], 1)
    fm = c.poly(np.vstack([far, [(x1 + 10, y1), (x0 - 10, y1)]])).times(glass)
    c.fill(fm, lambda X, Y: mixc(col(120, 142, 198), col(72, 92, 150), np.clip((Y - hy + 50) / 90, 0, 1)[..., None]),
           ang=0.1, size=(44, 9), density=2.0, alpha=0.7, jitter=5)
    # 먼 숲
    for i in range(16):
        px = x0 + rng.random() * W; base = hy - 30 - 18 * math.sin((px - x0) / W * 5.2 + 0.6) + rng.uniform(8, 30)
        hgt = rng.uniform(26, 54)
        snowy_fir(c, px, base - hgt, base, hgt * 0.34, glass, dark=(34, 50, 96), snow=(170, 190, 232), tiers=4, seed=int(rng.integers(1e6)))
    # 집
    cx, cy = x0 + W * 0.70, y0 + H * 0.775
    bw, bh = W * 0.20, H * 0.075
    c.fill(c.rect(cx - bw / 2, cy - bh, cx + bw / 2, cy).times(glass), col(52, 44, 74), ang=math.pi / 2, size=(16, 5), density=2.4, alpha=0.9, jitter=4)
    roof = [(cx - bw * 0.62, cy - bh), (cx, cy - bh * 2.0), (cx + bw * 0.62, cy - bh)]
    c.fill(c.poly(roof).times(glass), col(196, 210, 240), ang=0.5, size=(18, 5), density=2.6, alpha=0.9, jitter=5)
    c.lines([np.array([roof[1], roof[2]], F32)], col(246, 250, 255), width=2.4, alpha=0.9, clip=glass)
    c.fill(c.rect(cx + bw * 0.22, cy - bh * 2.05, cx + bw * 0.32, cy - bh * 1.35).times(glass), col(60, 46, 66), ang=math.pi / 2, size=(8, 3), density=3, alpha=0.9)
    for wx in (-0.26, 0.02, 0.28):
        wm = c.rect(cx + wx * bw - 5, cy - bh * 0.72, cx + wx * bw + 5, cy - bh * 0.24).times(glass)
        c.flat(wm, col(255, 206, 116), 1.0)
        c.dab(cx + wx * bw, cy - bh * 0.5, 16, col(255, 180, 90), alpha=0.4, mode='screen', gauss=True, clip=glass)
    # 가까운 눈밭
    near = np.stack([xs, y0 + H * 0.86 - 10 * np.sin((xs - x0) / W * 3.3 + 2.0)], 1)
    nm = c.poly(np.vstack([near, [(x1 + 10, y1 + 4), (x0 - 10, y1 + 4)]])).times(glass)
    c.fill(nm, lambda X, Y: mixc(col(196, 212, 244), col(128, 150, 206), np.clip((Y - (y0 + H * 0.84)) / (H * 0.2), 0, 1)[..., None]),
           ang=0.05, size=(50, 9), density=2.0, alpha=0.7, jitter=5)
    # 가까운 전나무
    snowy_fir(c, x0 + W * 0.17, y0 + H * 0.34, y0 + H * 0.93, W * 0.19, glass, tiers=8, seed=11)
    snowy_fir(c, x0 + W * 0.93, y0 + H * 0.52, y0 + H * 0.98, W * 0.16, glass, tiers=7, seed=12)
    snowy_fir(c, x0 + W * 0.45, y0 + H * 0.66, y0 + H * 0.90, W * 0.07, glass, dark=(28, 46, 80), tiers=5, seed=13)
    # 위에서 드리운 눈 덮인 솔가지
    from tree import Fir
    OUT = dict(cool=[(0, (10, 20, 40)), (0.3, (18, 40, 60)), (0.6, (34, 70, 84)), (1, (96, 140, 150))],
               warm=[(0, (10, 20, 40)), (0.3, (18, 40, 60)), (0.6, (34, 70, 84)), (1, (96, 140, 150))],
               stem=(30, 24, 34), stem_lit=(70, 60, 70), core=(8, 16, 30), core2=(12, 24, 40))
    hf = Fir(c, 0, 0, 10, 10, pal=OUT, seed=seed + 9)
    for (bx, by, a, L) in ((x0 + 6, y0 + 8, 0.50, 120), (x0 + 30, y0 + 4, 0.22, 150), (x0 + 120, y0 + 2, 0.75, 84), (x0 + 6, y0 + 60, 0.95, 90)):
        tip = (bx + L * math.cos(a), by + L * math.sin(a))
        ctrl = (bx + 0.5 * L * math.cos(a - 0.25), by + 0.5 * L * math.sin(a - 0.25))
        hf.bough((bx, by), ctrl, tip, 0.2, 0.7, mask=False)
        mid = (bx + 0.62 * L * math.cos(a), by + 0.62 * L * math.sin(a) - 4)
        hf.snow_clump(mid[0], mid[1], a, 0.9, length=L * 0.6)
    # 내리는 눈
    for i in range(210):
        px = x0 + rng.random() * W; py = y0 + rng.random() * H
        r = 0.9 + rng.random() ** 2 * 2.6
        c.dab(px, py, r, col(244, 248, 255), alpha=0.35 + 0.55 * rng.random(), hard=0.15, clip=glass)
    # 유리의 푸른 기운과 비친 빛
    c.flat(glass, col(40, 60, 120), 0.10)
    for i in range(3):
        px = x0 + W * (0.2 + 0.3 * i)
        c.stroke(px, y0 + H * 0.45, math.pi / 2 + 0.5, H * 0.5, 16, col(210, 224, 255), alpha=0.045, bristle=0.5, dry=0.5, clip=glass)
    return glass


def window_frame(c, x0, y0, x1, y1, t=26, cols=2, rows=3, bar=13, warm_side=1.0):
    """나무 창틀과 창살, 창살 위에 쌓인 눈."""
    rng = c.rng
    base = col(86, 52, 42)
    def lit_v(X, Y):
        # 아래 왼쪽 랜턴 쪽이 밝고 위로 갈수록 가라앉는다
        return 0.62 + 0.62 * np.exp(-(((X - x0) ** 2 + (Y - y1) ** 2) / (2 * 260.0 ** 2))) + 0.14 * np.clip((X - x1) / 30.0, 0, 1)
    # 바깥 틀
    frames = [((x0 - t, y0 - t, x0, y1 + t), math.pi / 2), ((x1, y0 - t, x1 + t, y1 + t), math.pi / 2),
              ((x0 - t, y0 - t, x1 + t, y0), 0.0), ((x0 - t, y1, x1 + t, y1 + t), 0.0)]
    for (r, a) in frames:
        wood(c, c.rect(*r), base, a, size=(60, 7), lit=lit_v, grain=8)
    W = x1 - x0; H = y1 - y0
    for i in range(1, cols):
        bx = x0 + W * i / cols
        wood(c, c.rect(bx - bar / 2, y0, bx + bar / 2, y1), base * 0.95, math.pi / 2, size=(60, 5), grain=5)
        c.lines([np.array([(bx + bar / 2, y0), (bx + bar / 2, y1)], F32)], col(170, 104, 62), width=1.6, alpha=0.7)
        c.lines([np.array([(bx - bar / 2, y0), (bx - bar / 2, y1)], F32)], col(30, 18, 20), width=1.6, alpha=0.6)
    for j in range(1, rows):
        by = y0 + H * j / rows
        wood(c, c.rect(x0, by - bar / 2, x1, by + bar / 2), base * 0.95, 0.0, size=(60, 5), grain=5)
        c.lines([np.array([(x0, by + bar / 2), (x1, by + bar / 2)], F32)], col(30, 18, 20), width=1.6, alpha=0.6)
    # 안쪽 모서리 빛(나무 쪽에서 오는 따뜻한 빛)과 그늘
    c.lines([np.array([(x1 + t, y0 - t), (x1 + t, y1 + t)], F32)], col(196, 122, 70), width=2.6, alpha=0.8)
    c.lines([np.array([(x1 + 1, y0), (x1 + 1, y1)], F32)], col(24, 14, 18), width=2.4, alpha=0.7)
    c.lines([np.array([(x0, y0), (x0, y1)], F32)], col(150, 92, 58), width=2.0, alpha=0.6)
    c.lines([np.array([(x0, y0), (x1, y0)], F32)], col(24, 14, 18), width=3.0, alpha=0.7)
    c.lines([np.array([(x0 - t, y0 - t), (x1 + t, y0 - t)], F32)], col(150, 92, 58), width=1.6, alpha=0.5)
    # 창살과 아래 틀에 쌓인 눈: 칸마다 이어진 덩이, 모서리로 갈수록 높게 쌓인다
    ledges = [y1] + [y0 + H * j / rows - bar / 2 for j in range(1, rows)]
    for ly in ledges:
        for q in range(cols):
            px0 = x0 + W * q / cols + (bar / 2 if q > 0 else 0)
            px1 = x0 + W * (q + 1) / cols - (bar / 2 if q < cols - 1 else 0)
            n = max(6, int((px1 - px0) / 14))
            xs = np.linspace(px0, px1, n)
            u = np.minimum(xs - px0, px1 - xs)
            hgt = 5 + 13 * np.exp(-u / 26.0) + 3.5 * rng.random(n)
            top = smooth(np.stack([xs, ly - hgt], 1), n=5)
            m = c.poly(np.vstack([top, [(px1, ly + 1), (px0, ly + 1)]]))

            def sfn(X, Y, ly=ly):
                return mixc(col(120, 144, 198), col(244, 248, 255), np.clip((ly - Y) / 12.0, 0, 1)[..., None])

            c.fill(m, sfn, ang=0.0, size=(14, 4), density=2.6, alpha=0.85, jitter=4, ang_jit=0.3, hue_jit=1.5)
            c.lines([top], col(255, 255, 255), width=1.6, alpha=0.75)


def curtain(c, x0, y0, x1, y1, base=(206, 186, 160), folds=5, light=(150, 800), taper=90):
    """천 커튼: 세로 주름을 따라 밝고 어두운 띠를 번갈아 칠한다."""
    base = col(base)
    poly = [(x0, y0), (x1, y0), (x1 - taper * 0.25, (y0 + y1) / 2), (x1 - taper, y1), (x0, y1)]
    m = c.poly(poly)
    lx, ly = light

    def fn(X, Y):
        t = np.clip((Y - y0) / (y1 - y0), 0, 1)
        wd = (x1 - x0) - taper * t
        u = np.clip((X - x0) / np.maximum(wd, 1), 0, 1) * folds
        f = u - np.floor(u)
        fold = 0.50 + 0.5 * np.sin(f * math.pi) ** 1.5
        lit = np.exp(-(((X - lx) ** 2 + (Y - ly) ** 2) / (2 * 300.0 ** 2)))
        sh = fold * (0.42 + 0.75 * lit)
        return mixc(col(52, 34, 34), base * col(1.0, 0.92, 0.82), np.clip(sh, 0, 1)[..., None])

    c.fill(m, fn, ang=math.pi / 2, size=(110, 7), density=2.2, alpha=0.75, jitter=5, ang_jit=0.04)
    rng = c.rng
    for i in range(1, folds):
        fx = x0 + (x1 - x0) * i / folds
        p = bez2((fx, y0), (fx - taper * 0.2 * i / folds, (y0 + y1) / 2), (fx - taper * i / folds, y1), 20)
        c.lines([p], col(40, 26, 28), width=3.0, alpha=0.45, clip=m)
    # 뜨개 결
    for i in range(int((y1 - y0) / 9)):
        yy = y0 + i * 9 + rng.uniform(-1, 1)
        c.lines([np.array([(x0, yy), (x1, yy + rng.uniform(-3, 3))], F32)], col(255, 240, 214), width=1.0, alpha=0.08, clip=m)
    return m


def books(c, x0, y_base, items):
    """책등 몇 권(글자 없음). items: (너비, 높이, 색, 기울기)."""
    x = x0
    for (w, h, colr, lean) in items:
        colr = col(colr)
        dx = lean * h
        poly = [(x, y_base), (x + w, y_base), (x + w + dx, y_base - h), (x + dx, y_base - h)]
        m = c.poly(poly)

        def fn(X, Y, x=x, w=w, colr=colr):
            u = (X - x) / w
            return colr * (0.66 + 0.5 * np.clip(np.sin(np.clip(u, 0, 1) * math.pi), 0, 1) ** 0.7)[..., None]

        c.fill(m, fn, ang=math.pi / 2, size=(h * 0.35, 4), density=2.4, alpha=0.85, jitter=5, ang_jit=0.04)
        for f in (0.16, 0.22, 0.8):
            yy = y_base - h * f
            c.lines([np.array([(x + dx * f + 1.5, yy), (x + w + dx * f - 1.5, yy)], F32)], col(214, 170, 96), width=1.5, alpha=0.75, clip=m)
        c.lines([np.array([(x, y_base), (x + dx, y_base - h)], F32)], colr * 0.4, width=1.5, alpha=0.7)
        x += w + 1.5
    return x


def snow_globe(c, x, y, r):
    """스노볼. (x,y) 받침 바닥 가운데."""
    rng = c.rng
    cy = y - r * 0.42 - r
    bm = c.poly([(x - r * 0.78, y), (x + r * 0.78, y), (x + r * 0.62, y - r * 0.46), (x - r * 0.62, y - r * 0.46)])
    c.fill(bm, lambda X, Y: col(132, 76, 42) * (0.6 + 0.6 * np.clip(0.5 - (X - x) / (1.6 * r), 0, 1))[..., None],
           ang=0.0, size=(r * 0.5, 4), density=2.4, alpha=0.85, jitter=6)
    c.lines([np.array([(x - r * 0.64, y - r * 0.44), (x + r * 0.64, y - r * 0.44)], F32)], col(206, 140, 84), width=2.0, alpha=0.8)
    gm = c.ellipse(x, cy, r, r)

    def inside(X, Y):
        t = np.clip((Y - (cy - r)) / (2 * r), 0, 1)
        return ramp([(0, (58, 72, 118)), (0.6, (96, 112, 160)), (1, (150, 150, 180))], t)

    c.fill(gm, inside, ang=0.6, size=(r * 0.4, 6), density=2.0, alpha=0.7, jitter=5)
    # 눈 바닥
    sm = c.poly(np.vstack([smooth([(x - r, cy + r * 0.52), (x - r * 0.3, cy + r * 0.40), (x + r * 0.4, cy + r * 0.46), (x + r, cy + r * 0.52)], n=6),
                           [(x + r, cy + r), (x - r, cy + r)]])).times(gm)
    c.fill(sm, col(232, 238, 250), ang=0.0, size=(r * 0.3, 5), density=2.4, alpha=0.85, jitter=5)
    # 작은 집
    hx, hy, hw, hh = x + r * 0.12, cy + r * 0.44, r * 0.52, r * 0.34
    c.fill(c.rect(hx - hw / 2, hy - hh, hx + hw / 2, hy).times(gm), col(236, 214, 186), ang=math.pi / 2, size=(10, 4), density=2.6, alpha=0.9, jitter=5)
    c.fill(c.poly([(hx - hw * 0.66, hy - hh), (hx, hy - hh * 2.0), (hx + hw * 0.66, hy - hh)]).times(gm), col(172, 52, 50), ang=0.6, size=(12, 4), density=2.6, alpha=0.9, jitter=6)
    c.lines([np.array([(hx - hw * 0.66, hy - hh), (hx, hy - hh * 2.0), (hx + hw * 0.66, hy - hh)], F32)], col(248, 250, 255), width=2.6, alpha=0.95, clip=gm)
    c.flat(c.rect(hx - 4, hy - hh * 0.7, hx + 4, hy - hh * 0.25).times(gm), col(255, 204, 110), 1.0)
    c.dab(hx, hy - hh * 0.5, 10, col(255, 190, 100), alpha=0.4, mode='screen', gauss=True, clip=gm)
    # 작은 나무
    tx = x - r * 0.42
    for i in range(3):
        ty = cy + r * 0.44 - i * r * 0.2
        ww = r * (0.26 - 0.06 * i)
        c.flat(c.poly([(tx - ww, ty), (tx + ww, ty), (tx, ty - r * 0.34)]).times(gm), col(40, 96, 66), 0.95)
        c.lines([np.array([(tx - ww * 0.8, ty - 2), (tx, ty - r * 0.30), (tx + ww * 0.3, ty - r * 0.18)], F32)], col(240, 246, 255), width=2.0, alpha=0.9, clip=gm)
    for i in range(34):
        a = rng.uniform(0, 2 * math.pi); d = math.sqrt(rng.random()) * r * 0.92
        c.dab(x + d * math.cos(a), cy + d * math.sin(a), 1.0 + rng.random(), col(250, 252, 255), alpha=0.85, hard=0.3, clip=gm)
    # 유리 테와 빛
    t = np.linspace(0, 2 * math.pi, 80)
    ring = np.stack([x + r * np.cos(t), cy + r * np.sin(t)], 1)
    c.lines([ring], col(170, 190, 226), width=2.0, alpha=0.55)
    c.lines([ring[44:60]], col(255, 255, 255), width=3.2, alpha=0.8)
    c.lines([ring[-8:]], col(255, 214, 150), width=2.6, alpha=0.7)
    c.lines([ring[:10]], col(255, 214, 150), width=2.6, alpha=0.7)
    c.dab(x - r * 0.42, cy - r * 0.46, r * 0.2, col(255, 255, 255), alpha=0.55, ry=r * 0.1, rot=-0.7, hard=0.2)
    glow(c, x, cy, r * 1.5, (200, 214, 255), 0.12)


def star_lamp(c, x, y, r):
    """철사 별 조명."""
    glow(c, x, y, r * 2.4, (255, 176, 84), 0.42)
    P = []
    for i in range(10):
        rr = r if i % 2 == 0 else r * 0.46
        a = -math.pi / 2 + i * math.pi / 5
        P.append((x + rr * math.cos(a), y + rr * math.sin(a)))
    P = np.array(P + [P[0]], F32)
    c.flat(c.poly(P[:-1]), col(255, 206, 120), 0.22)
    for i in range(10):
        c.lines([np.array([(x, y), P[i]], F32)], col(255, 220, 150), width=1.3, alpha=0.6)
    c.lines([P], col(190, 110, 50), width=5.0, alpha=0.6)
    c.lines([P], col(255, 226, 150), width=2.6, alpha=1.0)
    for i in range(10):
        c.dab(P[i][0], P[i][1], 2.6, col(255, 250, 226), alpha=1.0, hard=0.3)
        c.dab(P[i][0], P[i][1], 9, col(255, 196, 110), alpha=0.5, mode='screen', gauss=True)
    for i in range(10):
        a, b = P[i], P[i + 1]
        for f in (0.33, 0.66):
            px, py = a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f
            c.dab(px, py, 1.9, col(255, 248, 220), alpha=0.95, hard=0.3)


def deer(c, x, y, h, body=(236, 226, 210)):
    """작은 사슴 장식. (x,y) 발 아래 가운데, h 키."""
    body = col(body)
    s = h / 100.0
    def fn(X, Y):
        return body * (0.62 + 0.5 * np.clip(0.5 - (X - x) / (60 * s), 0, 1))[..., None] * col(1.0, 0.93, 0.84)
    parts = []
    # 다리
    for lx in (-17, -9, 9, 17):
        parts.append(c.poly([(x + (lx - 2.6) * s, y - 44 * s), (x + (lx + 2.6) * s, y - 44 * s), (x + (lx + 1.8) * s, y), (x + (lx - 1.8) * s, y)]))
    parts.append(c.ellipse(x, y - 50 * s, 24 * s, 12 * s))
    neck = [(x - 22 * s, y - 54 * s), (x - 12 * s, y - 58 * s), (x - 18 * s, y - 80 * s), (x - 27 * s, y - 78 * s)]
    parts.append(c.poly(neck))
    parts.append(c.ellipse(x - 27 * s, y - 82 * s, 9.5 * s, 6.5 * s, rot=0.3))
    parts.append(c.ellipse(x + 23 * s, y - 55 * s, 4 * s, 3 * s))
    m = parts[0]
    for p in parts[1:]:
        m = m.plus(p)
    c.dab(x, y + 2, 26 * s, col(20, 10, 10), alpha=0.5, ry=4 * s, hard=0.2)
    c.fill(m, fn, ang=math.pi / 2, size=(14 * s, 4 * s), density=2.6, alpha=0.85, jitter=5)
    # 뿔
    for sx in (-1, 1):
        bx, by = x - 25 * s + sx * 3 * s, y - 87 * s
        main = bez2((bx, by), (bx + sx * 5 * s, by - 10 * s), (bx + sx * 3 * s, by - 20 * s), 8)
        c.lines([main], body * 0.92, width=2.2 * s, alpha=0.95)
        for f, dl in ((3, 7), (5, 6)):
            p = main[f]
            c.lines([np.array([p, (p[0] + sx * dl * s, p[1] - 5 * s)], F32)], body * 0.92, width=1.8 * s, alpha=0.95)
    c.dab(x - 31 * s, y - 83 * s, 1.3 * s, col(40, 24, 24), alpha=0.9, hard=0.4)


def leaf(c, x, y, size, ang, colr, clip=None):
    """하트 모양 잎."""
    colr = col(colr)
    s = size
    base = np.array([(0, 0), (0.42, -0.36), (0.9, -0.30), (1.0, 0.0), (0.9, 0.30), (0.42, 0.36)], F32) * s
    P = smooth(base, n=6, closed=True)
    ca, sa = math.cos(ang), math.sin(ang)
    Q = np.stack([x + P[:, 0] * ca - P[:, 1] * sa, y + P[:, 0] * sa + P[:, 1] * ca], 1)
    m = c.poly(Q)
    if clip is not None:
        m = m.times(clip)
    tipx, tipy = x + s * ca, y + s * sa

    def fn(X, Y):
        v = (-(X - x) * sa + (Y - y) * ca) / (0.36 * s)
        return colr * (0.82 + 0.3 * np.clip(-v, -1, 1))[..., None]

    c.fill(m, fn, ang=ang, size=(s * 0.6, s * 0.14), density=2.4, alpha=0.85, jitter=6, ang_jit=0.2)
    c.lines([np.array([(x, y), (tipx, tipy)], F32)], mixc(colr, WHITE, 0.4), width=max(1.0, s * 0.05), alpha=0.6, clip=m)


def ivy(c, path, n=22, size=(16, 30), dark=(40, 84, 52), light=(132, 164, 84), seed=5, lights=4, lightmap=None):
    """덩굴: 줄기를 따라 잎을 단다."""
    rng = np.random.default_rng(seed)
    P = smooth(path, n=10)
    c.lines([P], col(52, 40, 28), width=2.2, alpha=0.9)
    idx = np.linspace(2, len(P) - 2, n).astype(int)
    for i, j in enumerate(idx):
        p = P[j]
        d = P[min(len(P) - 1, j + 1)] - P[j - 1]
        th = math.atan2(d[1], d[0])
        side = 1 if i % 2 == 0 else -1
        a = th + side * rng.uniform(0.7, 1.4)
        s = rng.uniform(*size)
        st = (p[0] + 5 * math.cos(a), p[1] + 5 * math.sin(a))
        c.lines([np.array([p, st], F32)], col(60, 48, 30), width=1.5, alpha=0.9)
        t = rng.random()
        colr = mixc(col(dark), col(light), t ** 1.3)
        leaf(c, st[0], st[1], s, a + rng.normal(0, 0.2), colr)
    for i in range(lights):
        j = int(len(P) * (0.12 + 0.8 * (i + 0.5) / lights))
        p = P[j]
        glow(c, p[0], p[1], 34, (255, 180, 84), 0.5, core=2.6)
