# -*- coding: utf-8 -*-
"""소품: 꼭대기 별 자리, 리본, 선물 상자, 깔개, 불빛."""
import math
import numpy as np
import cv2
from brush import F32, col, ramp, bez2, bez3, mixc, ribbon, smooth, Mask

WHITE = col(255, 255, 255)


def round_mask(m, c, radius):
    a = cv2.GaussianBlur(m.a, (0, 0), radius * c.S)
    return Mask(m.x0, m.y0, np.clip((a - 0.5) * (radius * c.S * 1.2) + 0.5, 0, 1).astype(F32))


def glow(c, x, y, r, color=(255, 190, 96), a=0.3, core=None, clip=None):
    c.dab(x, y, r, col(color), alpha=a * 0.45, mode='screen', gauss=True, clip=clip)
    c.dab(x, y, r * 0.55, col(color), alpha=a * 0.8, mode='screen', gauss=True, clip=clip)
    c.dab(x, y, r * 0.26, mixc(col(color), WHITE, 0.4), alpha=a, mode='screen', gauss=True, clip=clip)
    if core is not None:
        c.dab(x, y, core, col(255, 250, 230), alpha=1.0, hard=0.4, clip=clip)


def star_points(cx, cy, ro, ri, rot=-math.pi / 2):
    pts = []
    for i in range(10):
        r = ro if i % 2 == 0 else ri
        a = rot + i * math.pi / 5
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return np.array(pts, F32)


def paint_star(c, cx, cy, ro, rim=0.17, inner=0.53, gold=(238, 180, 76), fill_top=(253, 240, 220),
               fill_bot=(246, 214, 200), glow_col=(255, 206, 120), rays=True, glow_a=1.0):
    """꼭대기 별 자리. 금빛 테두리만 칠하고 안은 비워 둔다(첫 순간 사진이 들어간다)."""
    rng = c.rng
    ri = ro * inner
    for (r, a) in ((ro * 3.0, 0.20), (ro * 1.9, 0.26), (ro * 1.25, 0.3)):
        c.dab(cx, cy, r, col(glow_col), alpha=a * glow_a, mode='screen', gauss=True)
    if rays:
        for i, a in enumerate(np.linspace(-math.pi * 0.93, -math.pi * 0.07, 9)):
            if i == 4:
                continue
            r0 = ro * (1.22 + 0.05 * (i % 2)); r1 = ro * (1.48 + 0.1 * (i % 2))
            xm = cx + (r0 + r1) / 2 * math.cos(a); ym = cy + (r0 + r1) / 2 * math.sin(a)
            c.stroke(xm, ym, a, r1 - r0, ro * 0.045, col(255, 232, 156), alpha=0.9, bristle=0.1, dry=0.1, cvar=0)
    outer = round_mask(c.poly(star_points(cx, cy, ro, ri)), c, ro * 0.07)
    g = col(gold)

    def gold_fn(X, Y):
        # 왼쪽 위에서 빛이 온다
        t = np.clip(0.5 + ((X - cx) * 0.55 + (Y - cy) * 0.85) / (2 * ro), 0, 1)
        return ramp([(0, (255, 232, 150)), (0.45, g), (1, (186, 116, 44))], t)

    def ang_fn(X, Y):
        return np.arctan2(Y - cy, X - cx) + math.pi / 2

    # 그늘
    c.dab(cx + ro * 0.06, cy + ro * 0.1, ro * 1.02, col(40, 14, 10), alpha=0.35, hard=0.2)
    c.fill(outer, gold_fn, ang_fn, size=(ro * 0.34, ro * 0.07), density=2.4, alpha=0.8, jitter=10, ang_jit=0.25)
    k = 1 - rim
    inner_m = round_mask(c.poly(star_points(cx, cy, ro * k, ri * k * 0.97)), c, ro * 0.05)

    def fill_fn(X, Y):
        t = np.clip(0.5 + (Y - cy) / (1.7 * ro), 0, 1)[..., None]
        return mixc(col(fill_top), col(fill_bot), t)

    # 테두리 안쪽 그림자 선
    edge = round_mask(c.poly(star_points(cx, cy, ro * (k + 0.03), ri * (k + 0.03) * 0.97)), c, ro * 0.05)
    c.flat(edge, col(150, 86, 36), 0.75)
    c.fill(inner_m, fill_fn, ang=0.5, size=(ro * 0.5, ro * 0.12), density=1.6, alpha=0.55, jitter=3, hue_jit=1.5)
    # 테두리의 밝은 선: 위쪽 모서리
    P = star_points(cx, cy, ro * 0.955, ri * 0.955)
    for i in range(10):
        a, b = P[i], P[(i + 1) % 10]
        mx, my = (a[0] + b[0]) / 2 - cx, (a[1] + b[1]) / 2 - cy
        lit = (-mx * 0.5 - my * 0.85) / ro
        if lit > 0.05:
            p0 = a + (b - a) * 0.28; p1 = a + (b - a) * 0.78
            c.lines([np.array([p0, p1], F32)], col(255, 248, 206), width=ro * 0.035, alpha=min(1.0, 0.45 + lit))
    for i in range(0, 10, 2):
        a = -math.pi / 2 + i * math.pi / 5
        if math.sin(a) < 0.3:
            c.dab(cx + ro * 0.86 * math.cos(a), cy + ro * 0.86 * math.sin(a), ro * 0.045, col(255, 255, 240), alpha=0.95, hard=0.3)
    return dict(cx=cx, cy=cy, ro=ro, ri=ri, photo_scale=k * 0.97)


def paint_bow(c, x, y, w, h, base, tails=1.0, knot=1.0, tail_spread=0.62, shadow=0.4):
    """리본 매듭. (x,y) 매듭 가운데, w 고리 한쪽 너비, h 고리 높이."""
    base = col(base)
    pale = float(base.mean()) > 180
    # 밝은 천은 그늘도 따뜻하고 옅게
    dark = base * col(0.70, 0.60, 0.48) if pale else base * 0.36
    mid = base; lite = mixc(base, WHITE, 0.6 if pale else 0.52)
    if shadow > 0:
        c.dab(x, y + h * 0.5, w * 1.25, col(40, 70, 44) if pale else col(4, 8, 8), alpha=shadow, ry=h * 1.25, hard=0.1)
    if tails > 0:
        for s in (-1.0, 1.0):
            p0 = (x + s * 0.06 * w, y + 0.08 * h)
            p1 = (x + s * 0.30 * w * tail_spread / 0.62, y + 0.95 * h * tails)
            p2 = (x + s * tail_spread * w, y + 1.95 * h * tails)
            path = bez2(p0, p1, p2, 18)
            poly = ribbon(path, 0.34 * h, 0.62 * h)
            # 끝을 제비꼬리 모양으로
            end_a, end_b = poly[17], poly[18]
            notch = (np.asarray(p2, F32) - (np.asarray(p2, F32) - np.asarray(p1, F32)) * 0.16)
            poly2 = np.vstack([poly[:18], notch[None, :], poly[18:]])
            m = c.poly(poly2)

            def tail_fn(X, Y, s=s):
                t = np.clip((Y - y) / (1.95 * h * tails), 0, 1)
                u = (X - (x + s * tail_spread * w * t)) / (0.5 * h)
                sh = 0.30 + 0.5 * t + 0.25 * np.cos(u * 2.2) * s * 0.3 - 0.2 * (t < 0.2)
                return ramp([(0, dark), (0.55, mid), (1, lite)], sh)

            ang = math.atan2(p2[1] - p0[1], p2[0] - p0[0])
            c.fill(m, tail_fn, ang=ang, size=(0.8 * h, 0.12 * h), density=2.2, alpha=0.8, jitter=6, ang_jit=0.1)
            c.lines([path[2:-1] + np.array([s * 0.08 * h, 0], F32)], lite, width=0.05 * h, alpha=0.5)
    for s in (-1.0, 1.0):
        top = bez3((x, y - 0.12 * h), (x + s * 0.30 * w, y - 1.02 * h), (x + s * 1.10 * w, y - 0.92 * h),
                   (x + s * 1.0 * w, y - 0.02 * h), 22)
        bot = bez3((x + s * 1.0 * w, y - 0.02 * h), (x + s * 0.96 * w, y + 0.66 * h), (x + s * 0.36 * w, y + 0.52 * h),
                   (x, y + 0.12 * h), 22)
        m = c.poly(np.vstack([top, bot]))

        def loop_fn(X, Y, s=s):
            t = np.clip(np.abs(X - x) / w, 0, 1)
            v = (Y - y) / h
            sh = 0.16 + 0.80 * np.clip(np.sin(t * math.pi), 0, 1) ** 0.8 * (0.62 - 0.5 * v) + 0.12 * t
            return ramp([(0, dark), (0.5, mid), (1, lite)], sh)

        def loop_ang(X, Y, s=s):
            return s * (0.35 * (Y - y) / h) + (0.0 if s > 0 else math.pi)

        c.fill(m, loop_fn, loop_ang, size=(0.55 * w, 0.13 * h), density=2.4, alpha=0.8, jitter=6, ang_jit=0.12)
        # 고리 안쪽 어두운 주름
        c.dab(x + s * 0.30 * w, y - 0.02 * h, 0.26 * w, dark * 0.6, alpha=0.6, ry=0.14 * h, clip=m, hard=0.2)
        for q in range(3):
            aa = -0.5 + 0.45 * q
            px0 = x + s * 0.10 * w; py0 = y + aa * 0.12 * h
            px1 = x + s * 0.50 * w; py1 = y + aa * 0.55 * h
            c.lines([np.array([(px0, py0), (px1, py1)], F32)], dark * 0.8, width=0.035 * h, alpha=0.55, clip=m)
        hl = bez3((x + s * 0.22 * w, y - 0.60 * h), (x + s * 0.45 * w, y - 0.86 * h), (x + s * 0.85 * w, y - 0.80 * h),
                  (x + s * 0.93 * w, y - 0.30 * h), 16)
        c.curve(hl, 0.02 * h, lite, w1=0.02 * h, alpha=0.75, wfn=lambda t: 0.10 * h * np.sin(t * math.pi) + 0.01 * h, clip=m)
        c.lines([np.vstack([top, bot])], dark * 0.9, width=0.03 * h, alpha=0.5)
    km = c.ellipse(x, y, 0.20 * w * knot, 0.30 * h * knot)

    def knot_fn(X, Y):
        sh = 0.62 - 0.5 * (Y - y) / (0.3 * h) * 0.5 - 0.3 * np.abs(X - x) / (0.2 * w)
        return ramp([(0, dark), (0.5, mid), (1, lite)], sh)

    c.fill(km, knot_fn, ang=math.pi / 2, size=(0.3 * h, 0.06 * h), density=2.5, alpha=0.85, jitter=5, ang_jit=0.15)
    c.lines([np.array([(x - 0.2 * w * knot, y - 0.2 * h), (x - 0.2 * w * knot, y + 0.2 * h)], F32),
             np.array([(x + 0.2 * w * knot, y - 0.2 * h), (x + 0.2 * w * knot, y + 0.2 * h)], F32)],
            dark * 0.7, width=0.04 * h, alpha=0.6)


def paint_gift(c, x, y, w, h, d, body, rib, bowc=None, pattern=None, pat_col=None, side=1.0, band_h=False,
               lit=1.0, bow_scale=1.0, shadow=True, day=False):
    """선물 상자. (x,y) 앞면 왼쪽 위, w·h 앞면 크기, d 깊이. side: 옆면이 보이는 쪽(+1 오른쪽)."""
    rng = c.rng
    body = col(body); rib = col(rib)
    ox, oy = side * d * 0.52, -d * 0.46
    lh = max(9.0, h * 0.17)      # 뚜껑 높이
    ov = 3.0                     # 뚜껑이 몸통보다 나온 폭
    sh_col = col(84, 110, 70) if day else col(8, 3, 8)
    side_tint = col(150, 150, 118) if day else col(120, 70, 40)
    side_k = 0.78 if day else 0.50
    drop = 0.20 if day else 0.40
    if shadow:
        c.dab(x + w / 2 - side * w * 0.22, y + h + 5, w * 0.82, sh_col, alpha=0.42 if day else 0.55, ry=h * 0.16 + 9, hard=0.05)
    # 몸통
    front = c.poly([(x, y + lh), (x + w, y + lh), (x + w, y + h), (x, y + h)])
    ex = x + w if side > 0 else x
    sidep = c.poly([(ex, y + lh), (ex + ox, y + lh + oy), (ex + ox, y + h + oy * 0.62), (ex, y + h)])

    def front_fn(X, Y):
        t = np.clip((Y - y) / h, 0, 1)
        u = np.clip((X - x) / w, 0, 1)
        toward = u if side > 0 else 1 - u          # 나무 쪽이 밝다
        sh = (1.06 - drop * t ** 1.2) * ((0.90 + 0.12 * toward) if day else (0.80 + 0.26 * toward))
        return body * sh[..., None] * lit

    def side_fn(X, Y):
        t = np.clip((Y - y) / h, 0, 1)
        return mixc(body * side_k, side_tint, 0.18)[None, :] * (1.0 - (0.12 if day else 0.3) * t)[..., None] * lit

    c.fill(sidep, side_fn, ang=math.pi / 2, size=(h * 0.4, 6), density=2.2, alpha=0.8, jitter=5, ang_jit=0.1)
    c.fill(front, front_fn, ang=math.pi / 2 + 0.04, size=(h * 0.45, 7), density=2.2, alpha=0.75, jitter=6, ang_jit=0.12)
    fm = front
    pc = mixc(body, WHITE, 0.55) if pat_col is None else col(pat_col)
    if pattern == 'dots':
        for i in range(int(w * h / 380)):
            px, py = x + rng.uniform(6, w - 6), y + lh + rng.uniform(5, h - lh - 5)
            c.dab(px, py, 2.5, pc, alpha=0.85, hard=0.4, clip=fm)
    elif pattern == 'stars':
        for i in range(int(w * h / 800)):
            px, py = x + rng.uniform(8, w - 8), y + lh + rng.uniform(8, h - lh - 8)
            for a in (0.0, math.pi / 2, math.pi / 4, -math.pi / 4):
                ln = 5.0 if a in (0.0, math.pi / 2) else 3.0
                c.lines([np.array([(px - ln * math.cos(a), py - ln * math.sin(a)), (px + ln * math.cos(a), py + ln * math.sin(a))], F32)],
                        pc, width=1.3, alpha=0.9, clip=fm)
    elif pattern == 'trees':
        nx = max(2, int(w / 34)); ny = max(1, int((h - lh) / 40))
        for iy in range(ny):
            for ix in range(nx):
                px = x + (ix + 0.5 + (0.22 if iy % 2 else -0.08)) * w / nx; py = y + lh + (iy + 0.55) * (h - lh) / ny
                if abs(px - (x + w / 2)) < w * 0.14:
                    continue
                c.flat(c.poly([(px, py - 11), (px + 7, py + 3), (px - 7, py + 3)]).times(fm), pc, 0.9)
                c.flat(c.poly([(px, py - 3), (px + 9, py + 10), (px - 9, py + 10)]).times(fm), pc, 0.9)
                c.n += 2
    elif pattern == 'plaid':
        for i in range(int(w / 16) + 1):
            px = x + 6 + i * 16
            c.lines([np.array([(px, y), (px, y + h)], F32)], pc, width=4.5, alpha=0.38, clip=fm)
            c.lines([np.array([(px + 6, y), (px + 6, y + h)], F32)], col(246, 226, 180), width=1.0, alpha=0.6, clip=fm)
        for i in range(int(h / 16) + 1):
            py = y + 6 + i * 16
            c.lines([np.array([(x, py), (x + w, py)], F32)], pc, width=4.5, alpha=0.38, clip=fm)
            c.lines([np.array([(x, py + 6), (x + w, py + 6)], F32)], col(246, 226, 180), width=1.0, alpha=0.6, clip=fm)
    # 비스듬한 윤기
    c.stroke(x + w * (0.30 if side > 0 else 0.70), y + lh + (h - lh) * 0.5, -1.05 * side, h * 1.25, w * 0.15, WHITE,
             alpha=0.075, bristle=0.5, dry=0.3, clip=fm, cvar=0)
    # 뚜껑
    lid_f = c.poly([(x - ov, y), (x + w + ov, y), (x + w + ov, y + lh), (x - ov, y + lh)])
    lx = x + w + ov if side > 0 else x - ov
    lid_s = c.poly([(lx, y), (lx + ox, y + oy), (lx + ox, y + lh + oy), (lx, y + lh)])
    top = c.poly([(x - ov, y), (x + w + ov, y), (x + w + ov + ox, y + oy), (x - ov + ox, y + oy)])
    c.fill(lid_s, mixc(body * (side_k + 0.06), side_tint, 0.18) * lit, ang=math.pi / 2, size=(lh, 5), density=2.4, alpha=0.85, jitter=5)

    def lid_fn(X, Y):
        u = np.clip((X - x) / w, 0, 1)
        toward = u if side > 0 else 1 - u
        return body * (0.96 + 0.20 * toward)[..., None] * lit

    c.fill(lid_f, lid_fn, ang=0.0, size=(w * 0.3, 5), density=2.4, alpha=0.8, jitter=5, ang_jit=0.08)

    def top_fn(X, Y):
        v = np.clip((y - Y) / (-oy + 1e-3), 0, 1)
        return mixc(body, WHITE, 0.26)[None, :] * (1.04 - 0.16 * v)[..., None] * min(1.0, lit * 1.04)

    c.fill(top, top_fn, ang=0.0, size=(w * 0.3, 5), density=2.4, alpha=0.82, jitter=5, ang_jit=0.1)
    # 뚜껑 아래 그늘
    c.lines([np.array([(x - ov, y + lh + 1.5), (x + w + ov, y + lh + 1.5)], F32)], body * (0.62 if day else 0.3), width=3.2, alpha=0.5)
    # 리본 띠
    bw = max(9.0, w * 0.135)
    rx = x + w / 2 - bw / 2
    band = c.rect(rx, y, rx + bw, y + h)

    def rib_fn(X, Y):
        u = (X - rx) / bw
        sh = 0.52 + 0.46 * np.sin(np.clip(u, 0, 1) * math.pi) - 0.28 * (Y - y) / h
        return ramp([(0, rib * (0.74 if day else 0.45)), (0.6, rib), (1, mixc(rib, WHITE, 0.55))], sh)

    c.fill(band, rib_fn, ang=math.pi / 2, size=(h * 0.5, bw * 0.4), density=2.6, alpha=0.85, jitter=5, ang_jit=0.05)
    c.lines([np.array([(rx + bw + 1.2, y + lh), (rx + bw + 1.2, y + h)], F32)], body * (0.62 if day else 0.3), width=1.8, alpha=0.4)
    tband = c.poly([(rx, y), (rx + bw, y), (rx + bw + ox, y + oy), (rx + ox, y + oy)])
    c.fill(tband, mixc(rib, WHITE, 0.3), ang=math.atan2(oy, ox), size=(d * 0.4, bw * 0.4), density=2.6, alpha=0.85, jitter=5)
    if band_h:
        hy = y + lh + (h - lh) * 0.42
        hb = c.rect(x, hy, x + w, hy + bw * 0.9)
        c.fill(hb, rib * 0.92, ang=0.0, size=(w * 0.3, bw * 0.4), density=2.2, alpha=0.85, jitter=5, ang_jit=0.05)
    # 모서리 빛과 그늘
    c.lines([np.array([(x - ov, y), (x + w + ov, y)], F32)], mixc(body, WHITE, 0.65), width=2.0, alpha=0.85)
    c.lines([np.array([(x - ov + ox, y + oy), (x + w + ov + ox, y + oy)], F32)], mixc(body, WHITE, 0.3), width=1.2, alpha=0.5)
    c.lines([np.array([(ex, y + lh), (ex, y + h)], F32)], body * (0.66 if day else 0.34), width=1.8, alpha=0.6)
    c.dab(x + w / 2, y + h, w * 0.62, sh_col, alpha=0.16 if day else 0.34, clip=fm, ry=h * 0.26, hard=0.0)
    if bowc is not None:
        bx = x + w / 2 + ox * 0.5; by = y + oy * 0.5
        bs = bow_scale * max(20.0, w * 0.30)
        paint_bow(c, bx, by - bs * 0.12, bs, bs * 0.60, bowc, tails=0.62, shadow=0.35)
    return dict(x=min(x - ov, x - ov + ox), y=y + oy, w=w + 2 * ov + abs(ox), h=h - oy, fx=x, fy=y, fw=w, fh=h)


def paint_rug(c, cx, cy, rx, ry, base=(236, 220, 198), ring=(170, 46, 50), warm=(1.0, 0.93, 0.86), seed=2, thick=13.0):
    """둥근 털 깔개: 짧은 붓질을 촘촘히 놓아 보풀을 만든다."""
    rng = np.random.default_rng(seed)
    base = col(base) * col(warm)
    c.dab(cx, cy + ry * 0.2 + thick, rx * 1.07, col(6, 3, 8), alpha=0.6, ry=ry * 1.15, hard=0.12)
    # 두께: 아래로 살짝 내린 어두운 옆면
    side = c.ellipse(cx, cy + thick, rx, ry)
    c.fill(side, base * 0.52, ang=0.0, size=(18, 6), density=2.2, alpha=0.85, jitter=7, ang_jit=0.4)
    m = c.ellipse(cx, cy, rx, ry)

    def col_fn(X, Y):
        d = np.sqrt(((X - cx) / rx) ** 2 + ((Y - cy) / ry) ** 2)
        sh = 1.04 - 0.34 * np.clip(d, 0, 1) ** 2.2 - 0.10 * np.clip((Y - cy) / ry, -1, 1)
        return base * sh[..., None]

    def ang_fn(X, Y):
        return np.arctan2((Y - cy) / ry, (X - cx) / rx) + math.pi / 2

    c.fill(m, col_fn, ang_fn, size=(15, 5), density=2.8, alpha=0.8, jitter=10, ang_jit=0.6)
    # 뜨개 결: 동심 타원을 따라 짧은 고리 무늬
    for f in np.arange(0.12, 0.78, 0.085):
        n = int(2 * math.pi * rx * f / 13)
        for i in range(n):
            t = 2 * math.pi * (i + 0.5 * rng.random()) / n
            px = cx + rx * f * math.cos(t); py = cy + ry * f * math.sin(t)
            tang = math.atan2(ry * math.cos(t), -rx * math.sin(t))
            c.stroke(px, py + 1.2, tang, 11, 3.2, base * 0.66, alpha=0.5, bristle=0.2, dry=0.2, clip=m, cvar=4)
            c.stroke(px, py - 0.8, tang, 10, 2.6, mixc(base, WHITE, 0.5), alpha=0.6, bristle=0.2, dry=0.2, clip=m, cvar=4)
    # 붉은 테 두 줄(꼬임 무늬)
    for (f, wd, a) in ((0.905, 10.0, 0.95), (0.80, 5.0, 0.9)):
        n = int(2 * math.pi * rx * f / 7)
        for i in range(n):
            t = 2 * math.pi * (i + rng.random() * 0.3) / n
            px = cx + rx * f * math.cos(t); py = cy + ry * f * math.sin(t)
            tang = math.atan2(ry * math.cos(t), -rx * math.sin(t))
            shade = 0.70 + 0.30 * (1 - (math.sin(t) * 0.5 + 0.5)) + rng.normal(0, 0.06)
            c.stroke(px, py, tang + (0.55 if i % 2 else -0.55), wd * 1.5, wd * (0.5 + 0.25 * abs(math.cos(t))), col(ring) * shade,
                     alpha=a, bristle=0.3, dry=0.2, clip=m, cvar=6)
    # 가장자리 보풀: 두 겹
    for (ff, rr, lightness) in ((1.0, 6.0, 0.86), (0.972, 5.0, 1.0)):
        n = int(2 * math.pi * rx / 6)
        for i in range(n):
            t = 2 * math.pi * (i + rng.random()) / n
            f = ff + rng.normal(0, 0.008)
            px = cx + rx * f * math.cos(t); py = cy + ry * f * math.sin(t)
            sh = (0.70 + 0.30 * (1 - (math.sin(t) * 0.5 + 0.5)) + rng.normal(0, 0.05)) * lightness
            r = rr + 2.4 * rng.random()
            c.dab(px + 0.8, py + 2.2, r, base * 0.5, alpha=0.7, hard=0.3)
            c.dab(px, py, r, mixc(base, WHITE, 0.25) * min(1.0, sh), alpha=0.95, hard=0.4)
            c.dab(px - 0.6, py - 1.2, r * 0.5, mixc(base, WHITE, 0.7) * min(1.0, sh + 0.1), alpha=0.7, hard=0.3)
    return m
