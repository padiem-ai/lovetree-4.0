# -*- coding: utf-8 -*-
"""굵은 나무: 뿌리에서 위로 넓게 퍼지는 가지, 잎과 꽃, 가지에 감긴 따뜻한 빛을 붓질로 그린다."""
import math
import numpy as np
import cv2
from brush import F32, col, ramp, mixc, ribbon, smooth, Lights
from props import glow, WHITE

NIGHT = dict(
    bark=[(0, (20, 9, 12)), (0.25, (64, 28, 20)), (0.5, (130, 66, 34)), (0.75, (200, 118, 54)), (1, (255, 200, 112))],
    bark_glow=(255, 200, 112),
    leaf=[(0, (12, 30, 26)), (0.28, (40, 66, 34)), (0.55, (98, 116, 44)), (0.8, (176, 172, 62)), (1, (246, 228, 114))],
    leaf_glow=(255, 236, 140),
    petal=(255, 220, 228), petal_shade=(206, 150, 178), heart=(250, 200, 96),
    bulb=(255, 198, 108), wire=(96, 64, 30),
)
GARDEN = dict(
    bark=[(0, (84, 54, 36)), (0.3, (136, 94, 60)), (0.62, (186, 142, 94)), (0.85, (226, 192, 142)), (1, (252, 234, 196))],
    bark_glow=(255, 240, 200),
    leaf=[(0, (66, 114, 62)), (0.3, (104, 154, 78)), (0.6, (150, 192, 100)), (0.82, (194, 220, 130)), (1, (236, 244, 178))],
    leaf_glow=(255, 252, 210),
    petal=(255, 252, 246), petal_shade=(226, 212, 200), heart=(246, 206, 96),
    bulb=(255, 240, 190), wire=(150, 128, 90),
)

LEAF = np.array([(0, 0), (0.2, -0.17), (0.5, -0.25), (0.8, -0.15), (1, 0), (0.8, 0.15), (0.5, 0.25), (0.2, 0.17)], F32)
HALF = np.array([(0, 0), (0.2, -0.17), (0.5, -0.25), (0.8, -0.15), (1, 0), (0.5, -0.03)], F32)


def wrap(a):
    return (a + math.pi) % (2 * math.pi) - math.pi


class BigTree:
    def __init__(self, c, pal, env, seed=3, sun=(-0.45, -0.9), leaf=(22, 36), night=True, step=9.0):
        self.c = c; self.pal = pal; self.env = env
        self.rng = np.random.default_rng(seed)
        s = np.array(sun, F32)
        self.sun = s / float(np.hypot(s[0], s[1]))
        self.leaf_size = leaf; self.night = night; self.step = step
        self.limbs = []; self.roots = []; self.trunk = None
        self.leaves = []; self.flowers = []; self.bulbs = []; self.wires = []
        self.lm = Lights(c.FW, c.FH, cell=6.0)
        self.mask = np.zeros((c.h, c.w), np.uint8)
        self.nleaf = 0

    # ---------- 빛 지도(그림 전체 좌표로 옮겨 쓴다)
    def lm_add(self, x, y, sigma, strength):
        self.lm.add(x + self.c.ox, y + self.c.oy, sigma, strength)

    def lm_at(self, X, Y):
        v = self.lm.at(np.asarray(X) + self.c.ox, np.asarray(Y) + self.c.oy)
        return 1.0 - np.exp(-v)          # 여러 불빛이 겹쳐도 부드럽게 모인다

    def inside(self, p):
        """가지가 자랄 수 있는 곳: 위는 둥글고 아래는 옆으로 넓게 퍼진 지붕 모양."""
        cx, cy, rx, ry = self.env
        dx = abs(p[0] - cx) / rx; dy = p[1] - cy
        if dy < 0:
            return dx ** 2 + (dy / ry) ** 2 <= 1.0
        return dx ** 4 + (dy / (ry * 1.3)) ** 4 <= 1.0

    # ---------- 뼈대
    def path(self, start, ang, length, target=None, bend=0.0, wig=0.12, keep=0.4, clip=True):
        rng = self.rng; step = self.step
        n = max(5, int(length / step))
        pts = [np.array(start, F32)]
        a = ang
        ph = rng.uniform(0, 6.28); fr = rng.uniform(0.8, 1.6)
        for i in range(n):
            t = (i + 1) / n
            if target is not None:
                a += wrap(target - a) * bend * (2.2 * t) / n
            a += wig * math.cos(ph + t * fr * 6.28) * fr * 6.28 / n
            p = pts[-1] + step * np.array([math.cos(a), math.sin(a)], F32)
            if clip and i > n * keep and not self.inside(p):
                break
            pts.append(p)
        return np.array(pts, F32)

    def grow(self, start, ang, length, w0, level, order=0, up=0.3, shade=1.0, target=None, bend=None):
        rng = self.rng
        wig = (0.26, 0.34, 0.42, 0.5)[min(level, 3)]
        P = self.path(start, ang, length, target=(-math.pi / 2 if target is None else target),
                      bend=(up if bend is None else bend), wig=wig)
        m = len(P); t = np.linspace(0, 1, m).astype(F32)
        wmin = (9.0, 5.0, 3.0, 2.0)[min(level, 3)]
        w = np.maximum(w0 * (1 - t) ** 0.8, wmin).astype(F32)
        limb = dict(P=P, w=w, level=level, shade=shade)
        self.limbs.append(limb)
        L = self.step * (m - 1)
        if level < 3:
            spacing = (112, 74, 58)[level]
            k = max(1, int(L / spacing))
            major = 1 if (level == 0 and k >= 3) else -1
            for j in range(k):
                tt = (0.26 if level == 0 else 0.14) + (0.70 if level == 0 else 0.80) * (j + rng.uniform(0.25, 0.75)) / k
                i = min(m - 2, int(tt * (m - 1)))
                d = P[i + 1] - P[i]; th = math.atan2(d[1], d[0])
                side = 1 if (j + order) % 2 == 0 else -1
                spread = rng.uniform(0.34, 0.58) if j == major else rng.uniform(0.5, 1.0)
                ca = th + side * spread
                # 아래로 처지는 가지는 드물다: 대개 위쪽으로 뒤집는다
                if math.sin(ca) > 0.1 and rng.random() < 0.78:
                    ca = th - side * spread
                if j == major:
                    # 굵게 갈라지는 가지
                    cl = L * (1 - tt) * rng.uniform(0.8, 1.0) + 40
                    cw = max(6.0, float(w[i]) * rng.uniform(0.70, 0.80))
                else:
                    ca += wrap(-math.pi / 2 - ca) * (0.30 if level == 0 else 0.2)
                    cl = L * (1 - tt * 0.7) * rng.uniform(0.36, 0.56) + 30
                    cw = max((5.0, 3.0, 2.0)[level], float(w[i]) * rng.uniform(0.5, 0.66))
                # 몇몇 가지는 뒤쪽에 있어 어둡다(깊이)
                cs = shade * (0.62 if (level == 0 and rng.random() < 0.3) else rng.uniform(0.86, 1.0))
                self.grow(P[i], ca, cl, cw, level + 1, j, up=min(0.9, up * 0.6 + 0.3), shade=max(0.5, cs))
        return limb

    def set_trunk(self, base, top, w_base, w_top, sway=14.0):
        n = 44
        t = np.linspace(0, 1, n).astype(F32)
        x = base[0] + (top[0] - base[0]) * t + sway * np.sin(t * math.pi * 1.25 + 0.4) * np.sin(t * math.pi)
        y = base[1] + (top[1] - base[1]) * t
        w = (w_top + (w_base - w_top) * (1 - t) ** 3.0).astype(F32)
        self.trunk = dict(P=np.stack([x, y], 1).astype(F32), w=w, level=-1)
        return self.trunk

    def add_root(self, start, ang, length, w0, front=False):
        side = math.pi if math.cos(ang) < 0 else 0.0
        P = self.path(start, ang, length, target=side, bend=0.55, wig=0.16, clip=False)
        t = np.linspace(0, 1, len(P)).astype(F32)
        w = (w0 * (1 - t) ** 1.15 + 5.0).astype(F32)
        self.roots.append(dict(P=P, w=w, level=-2, front=front))

    # ---------- 전구 줄
    def plan_bulbs(self, gap=60.0, levels=(0, 1), strength=0.2, sigma=30.0):
        rng = self.rng
        k = 0
        for limb in self.limbs:
            if limb['level'] not in levels:
                continue
            P = limb['P']; w = limb['w']
            every = max(2, int(gap / self.step))
            wire = []
            for i in range(1, len(P) - 1):
                d = P[i + 1] - P[i - 1]; th = math.atan2(d[1], d[0])
                nx, ny = -math.sin(th), math.cos(th)
                v = 0.5 * math.sin(i * 0.55 + limb['level'])
                q = (P[i][0] + nx * v * w[i] * 0.5, P[i][1] + ny * v * w[i] * 0.5)
                wire.append(q)
                if i % every == (k % every) and w[i] > 3.2:
                    self.bulbs.append((q[0] + rng.normal(0, 2), q[1] + rng.normal(0, 2), rng.uniform(0.8, 1.2)))
            if len(wire) > 3:
                self.wires.append(np.array(wire, F32))
            k += 1
        for (x, y, s) in self.bulbs:
            self.lm_add(x, y, sigma, strength * s)

    # ---------- 잎과 꽃 자리
    def plan_leaves(self, dense=1.0):
        rng = self.rng; lo, hi = self.leaf_size
        for limb in self.limbs:
            lv = limb['level']
            if lv < 1:
                continue
            P = limb['P']; m = len(P)
            t0 = 0.5 if lv == 1 else (0.2 if lv == 2 else 0.0)
            gap = 3 if lv <= 2 else 2
            side = 1 if rng.random() < 0.5 else -1
            for i in range(int(t0 * m), m - 1, gap):
                if rng.random() > dense:
                    continue
                d = P[i + 1] - P[i]; th = math.atan2(d[1], d[0])
                both = lv >= 2 and rng.random() < 0.5
                for s in ((side, -side) if both else (side,)):
                    a = th + s * rng.uniform(0.5, 1.15)
                    size = rng.uniform(lo, hi) * (0.9 if lv == 1 else 1.0)
                    off = float(limb['w'][i]) * 0.4
                    self.leaves.append([P[i][0] + math.cos(a) * off, P[i][1] + math.sin(a) * off, a, size, rng.random()])
                side = -side
            if lv >= 2:
                d = P[-1] - P[-2]; th = math.atan2(d[1], d[0])
                for q in range(int(rng.integers(3, 6))):
                    a = th + rng.uniform(-0.95, 0.95)
                    self.leaves.append([P[-1][0], P[-1][1], a, rng.uniform(lo, hi) * 1.08, rng.random()])

    def plan_flowers(self, share=0.34, r=(8, 13)):
        rng = self.rng
        for limb in self.limbs:
            if limb['level'] < 2 or rng.random() > share:
                continue
            P = limb['P']
            i = int(rng.uniform(0.35, 1.0) * (len(P) - 1))
            for q in range(int(rng.integers(1, 4))):
                self.flowers.append((P[i][0] + rng.normal(0, 13), P[i][1] + rng.normal(0, 13), rng.uniform(*r), rng.uniform(0, 6.28)))

    # ---------- 칠하기
    def _note(self, m):
        a = (m.a * 255).astype(np.uint8)
        reg = self.mask[m.y0:m.y1, m.x0:m.x1]
        np.maximum(reg, a[:reg.shape[0], :reg.shape[1]], out=reg)

    def paint_limb(self, limb, dense=1.0, shade=1.0):
        c = self.c; rng = self.rng; pal = self.pal
        P = limb['P']; w = limb['w']
        n = len(P)
        if n < 3:
            return
        tt = np.linspace(0, 1, n)
        shade = shade * float(limb.get('shade', 1.0))
        if float(w.max()) < 4.5:
            # 가는 가지: 어두운 줄 위에 밝은 줄
            Lm = float(self.lm_at(P[n // 2][0], P[n // 2][1]))
            dark = ramp(pal['bark'], (0.12 + 0.2 * min(1, Lm)) * shade)
            lite = ramp(pal['bark'], (0.5 + 0.3 * min(1, Lm)) * shade)
            c.lines([P], dark, width=float(w.mean()) + 0.6, alpha=0.95)
            c.lines([P + self.sun * 0.7], lite, width=max(0.9, float(w.mean()) * 0.45), alpha=0.75)
            return
        poly = ribbon(P, 0, wfn=lambda t: np.interp(t, tt, w))
        m = c.poly(poly)
        self._note(m)
        c.flat(m, ramp(pal['bark'], 0.06), 1.0)
        d = np.gradient(P, axis=0)
        th = np.arctan2(d[:, 1], d[:, 0])
        nx, ny = -np.sin(th), np.cos(th)
        sgn = np.sign(nx * self.sun[0] + ny * self.sun[1] + 1e-6)
        for i in range(n - 1):
            wi = float(w[i])
            k = max(1, int(wi / 4.2 * dense))
            V = rng.uniform(-1, 1, k)
            U = rng.random(k)
            px = P[i][0] + U * (P[i + 1][0] - P[i][0]) + nx[i] * V * wi * 0.46
            py = P[i][1] + U * (P[i + 1][1] - P[i][1]) + ny[i] * V * wi * 0.46
            lit = 0.5 + 0.5 * V * sgn[i]
            Lm = np.clip(self.lm_at(px, py), 0, 1.5)
            tone = (0.11 + 0.46 * lit ** 1.3) * (0.55 + 0.45 * (1 - V * V)) * shade + 0.30 * Lm + rng.normal(0, 0.07, k)
            C = ramp(pal['bark'], np.clip(tone, 0, 1))
            g = np.clip(0.30 * Lm, 0, 0.42)[:, None]
            C = C + (col(pal['bark_glow']) - C) * g
            for j in range(k):
                c.stroke(px[j], py[j], th[i] + rng.normal(0, 0.09), max(9.0, wi * 0.95) * rng.uniform(0.7, 1.35),
                         max(1.5, wi * 0.17), C[j], alpha=0.82, bristle=0.45, dry=0.3, clip=m, cvar=6)
        # 나무결: 길게 따라가는 어두운 줄과 밝은 줄
        wm = float(w.max())
        if wm > 12:
            ng = int(3 + wm / 8)
            for g in range(ng):
                v0 = rng.uniform(-0.8, 0.8); ph = rng.uniform(0, 6.28); fr = rng.uniform(0.6, 1.8)
                v = v0 + 0.22 * np.sin(ph + tt * fr * 6.28)
                Q = np.stack([P[:, 0] + nx * v * w * 0.5, P[:, 1] + ny * v * w * 0.5], 1).astype(F32)
                a0 = int(rng.uniform(0, 0.35) * n); a1 = int(rng.uniform(0.6, 1.0) * n)
                if a1 - a0 < 4:
                    continue
                dark = rng.random() < 0.62
                c.lines([Q[a0:a1]], ramp(pal['bark'], 0.02 if dark else 0.92), width=(1.8 if dark else 1.2) * (1 + wm / 110),
                        alpha=(0.6 if dark else 0.36) * (1.0 if self.night else 0.7), clip=m)
        # 빛 받는 가장자리
        edge = np.stack([P[:, 0] + nx * sgn * w * 0.44, P[:, 1] + ny * sgn * w * 0.44], 1).astype(F32)
        c.lines([edge], col(pal['bark_glow']), width=max(1.0, wm * 0.04), alpha=(0.5 if self.night else 0.45) * shade, clip=m)
        # 아래쪽 가장자리의 깊은 그늘
        under = np.stack([P[:, 0] - nx * sgn * w * 0.47, P[:, 1] - ny * sgn * w * 0.47], 1).astype(F32)
        c.lines([under], ramp(pal['bark'], 0.0), width=max(1.2, wm * 0.06), alpha=0.5, clip=m)

    def paint_wood(self):
        """뿌리, 밑동, 가지 순서로 칠한다(뒤에 있는 것부터)."""
        for r in self.roots:
            if not r['front']:
                self.paint_limb(r, dense=1.1, shade=0.9)
        order = sorted(self.limbs, key=lambda l: (-l['level'], 0))
        # 가는 가지부터 칠해 굵은 가지가 위를 덮는다
        for limb in order:
            if limb['level'] >= 2:
                self.paint_limb(limb)
        if self.trunk is not None:
            self.paint_trunk()
        for limb in order:
            if limb['level'] == 1:
                self.paint_limb(limb)
        for limb in order:
            if limb['level'] == 0:
                self.paint_limb(limb, dense=1.15)
        for r in self.roots:
            if r['front']:
                self.paint_limb(r, dense=1.1)

    def paint_trunk(self, strands=5):
        """밑동: 통째로 칠한 위에 서로 감긴 굵은 가닥을 얹어 골과 마루를 만든다."""
        tr = self.trunk
        self.paint_limb(tr, dense=1.2, shade=0.8)
        P = tr['P']; w = tr['w']; n = len(P)
        tt = np.linspace(0, 1, n).astype(F32)
        d = np.gradient(P, axis=0)
        th = np.arctan2(d[:, 1], d[:, 0])
        nx, ny = -np.sin(th), np.cos(th)
        ks = sorted(range(strands), key=lambda k: -abs(k - (strands - 1) / 2))
        for k in ks:
            v0 = -0.70 + 1.40 * k / (strands - 1)
            v = v0 * (0.62 + 0.38 * (1 - tt)) + 0.24 * np.sin(2 * math.pi * (0.8 * tt + k / strands))
            Q = np.stack([P[:, 0] + nx * v * w * 0.5, P[:, 1] + ny * v * w * 0.5], 1).astype(F32)
            ws = (w * (0.33 + 0.05 * np.sin(2 * math.pi * (1.3 * tt + 0.37 * k)))).astype(F32)
            self.paint_limb(dict(P=Q, w=ws, level=-1), dense=1.25, shade=0.9 + 0.1 * (1 - abs(v0)))

    def paint_leaves(self, layer):
        c = self.c; rng = self.rng; pal = self.pal
        back = layer == 'back'
        lo_, hi_ = {'back': (0.0, 0.3), 'mid': (0.3, 0.66), 'front': (0.66, 1.01)}[layer]
        sel = [lf for lf in self.leaves if lo_ <= lf[4] < hi_]
        if not sel:
            return
        A = np.array(sel, F32)
        n = len(A)
        Lm = np.clip(self.lm_at(A[:, 0], A[:, 1]), 0, 1.5)
        cy = self.env[1]; ry = self.env[3]
        high = np.clip((cy + ry - A[:, 1]) / (2 * ry), 0, 1)
        tone = {'back': 0.02, 'mid': 0.16, 'front': 0.32}[layer] + 0.34 * rng.random(n) ** 1.3 + 0.16 * np.minimum(Lm, 1.2) + 0.08 * high
        tone = np.clip(tone, 0, 0.999)
        ca, sa = np.cos(A[:, 2]), np.sin(A[:, 2])
        lit_up = (sa * self.sun[0] - ca * self.sun[1]) > 0   # 위쪽 반이 빛 쪽인가
        bins = 10
        which = (tone * bins).astype(np.int32)
        if back:
            # 잎 뭉치 뒤의 어두운 그늘
            for i in range(0, n, 3):
                c.dab(A[i, 0] + ca[i] * A[i, 3] * 0.5, A[i, 1] + sa[i] * A[i, 3] * 0.5, A[i, 3] * 0.9,
                      ramp(pal['leaf'], 0.0), alpha=0.22, hard=0.1)
        for b in range(bins):
            idx = np.flatnonzero(which == b)
            if len(idx) == 0:
                continue
            t = (b + 0.5) / bins
            base = ramp(pal['leaf'], t)
            polys = []; halves = []; ribs = []
            for i in idx:
                s = A[i, 3]
                R = np.array([[ca[i], sa[i]], [-sa[i], ca[i]]], F32) * s
                org = A[i, :2]
                polys.append(LEAF @ R + org)
                H = HALF if lit_up[i] else HALF * np.array([1, -1], F32)
                halves.append(H @ R + org)
                ribs.append(np.array([org, org + np.array([ca[i], sa[i]], F32) * s], F32))
            c.flat(c.poly(polys), base, 0.97)
            lite = ramp(pal['leaf'], min(1.0, t + 0.16))
            c.flat(c.poly(halves), lite, 0.55)
            c.lines(ribs, ramp(pal['leaf'], min(1.0, t + 0.34)), width=1.1, alpha=0.5)
            c.n += 2 * len(idx)
            # 잎결을 따라 붓 자국
            for i in idx:
                if rng.random() < 0.8:
                    s = A[i, 3]
                    g = min(0.4, 0.22 * float(Lm[i]))
                    cc = mixc(ramp(pal['leaf'], np.clip(t + rng.normal(0.08, 0.08), 0, 1)), col(pal['leaf_glow']), g)
                    off = (-0.09 if lit_up[i] else 0.09) * s
                    c.stroke(A[i, 0] + ca[i] * s * 0.52 + sa[i] * -off, A[i, 1] + sa[i] * s * 0.52 + ca[i] * off, float(A[i, 2]),
                             s * 0.78, s * 0.15, cc, alpha=0.55, bristle=0.5, dry=0.45, cvar=6)
        self.nleaf += n

    def paint_flowers(self):
        c = self.c; pal = self.pal; rng = self.rng
        for (x, y, r, rot) in self.flowers:
            c.dab(x + r * 0.15, y + r * 0.25, r * 1.1, ramp(pal['leaf'], 0.0), alpha=0.3, hard=0.2)
            tint = rng.uniform(0, 1)
            petal = mixc(col(pal['petal']), WHITE, 0.5 * tint)
            for i in range(5):
                a = rot + i * 2 * math.pi / 5
                px = x + math.cos(a) * r * 0.54; py = y + math.sin(a) * r * 0.54
                c.dab(px + 0.7, py + 1.0, r * 0.52, col(pal['petal_shade']), alpha=0.85, ry=r * 0.40, rot=a, hard=0.5)
                c.dab(px, py, r * 0.50, petal, alpha=0.97, ry=r * 0.38, rot=a, hard=0.55)
            c.dab(x, y, r * 0.24, col(pal['heart']), alpha=1.0, hard=0.5)
            c.dab(x - r * 0.05, y - r * 0.06, r * 0.1, col(255, 244, 190), alpha=0.9, hard=0.3)

    def paint_bulbs(self, r=(20, 30), a=0.55, core=(2.2, 3.4)):
        c = self.c; pal = self.pal; rng = self.rng
        for W in self.wires:
            c.lines([W], col(pal['wire']), width=1.3, alpha=0.5)
        for (x, y, s) in self.bulbs:
            glow(c, x, y, rng.uniform(*r) * s, pal['bulb'], a, core=rng.uniform(*core) * (0.8 + 0.2 * s))
