# -*- coding: utf-8 -*-
"""솔잎 나무: 깃털 모양 가지를 어두운 속부터 밝은 앞쪽까지 겹겹이 놓고,
가지마다 솔잎을 한 올씩 긋는다."""
import math
import numpy as np
import cv2
from brush import F32, col, ramp, bez2, mixc, Lights, smooth

NIGHT = dict(
    cool=[(0, (6, 17, 15)), (0.2, (12, 34, 25)), (0.4, (24, 58, 36)), (0.6, (46, 90, 46)),
          (0.8, (88, 130, 60)), (1, (156, 180, 92))],
    warm=[(0, (18, 20, 10)), (0.2, (38, 44, 18)), (0.4, (74, 82, 28)), (0.6, (122, 124, 42)),
          (0.8, (182, 170, 64)), (1, (240, 220, 120))],
    stem=(46, 32, 22), stem_lit=(150, 104, 58), core=(6, 17, 16), core2=(12, 30, 24))

GARDEN = dict(
    cool=[(0, (26, 62, 40)), (0.2, (40, 90, 50)), (0.4, (62, 120, 58)), (0.6, (96, 152, 70)),
          (0.8, (148, 190, 96)), (1, (212, 230, 150))],
    warm=[(0, (38, 68, 36)), (0.2, (56, 98, 44)), (0.4, (88, 130, 54)), (0.6, (130, 164, 68)),
          (0.8, (184, 202, 96)), (1, (238, 238, 156))],
    stem=(84, 62, 40), stem_lit=(156, 120, 72), core=(30, 70, 44), core2=(46, 94, 54), shade=(22, 56, 34))

NB = 16   # 밝기 단계
NWB = 4   # 따뜻함 단계


class Fir:
    def __init__(self, c, ax, top, bottom, hw, power=0.8, pal=NIGHT, seed=3, k=1.0):
        self.c = c; self.ax = ax; self.top = top; self.bottom = bottom
        self.hw = hw; self.power = power; self.pal = pal; self.k = k
        self.rng = np.random.default_rng(seed)
        self.mask = np.zeros((c.h, c.w), np.uint8)
        self.lights = Lights(c.W, c.H)
        self.bulbs = []
        self.wires = []
        self.tips = []
        self.needles = 0
        pal_c = ramp(pal['cool'], np.linspace(0, 1, NB))
        pal_w = ramp(pal['warm'], np.linspace(0, 1, NB))
        self.table = np.zeros((NB, NWB, 3), F32)
        for w in range(NWB):
            self.table[:, w] = mixc(pal_c, pal_w, w / (NWB - 1))
        # 넓은 명암 얼룩: 덩어리마다 밝기가 조금씩 다르다
        g = self.rng.normal(0, 1, (9, 14)).astype(F32)
        self.blot = cv2.resize(g, (self.lights.gw, self.lights.gh), interpolation=cv2.INTER_CUBIC) * 0.075

    def half(self, y):
        t = np.clip((np.asarray(y, F32) - self.top) / (self.bottom - self.top), 0, 1)
        return self.hw * t ** self.power

    # ---------- 전구 줄 자리 잡기 (솔잎보다 먼저: 솔잎이 빛을 받는다)
    def plan_garland(self, passes=5, start=0.15, end=0.92, sag=0.03, spacing=22.0, reach=0.95, front=0.78):
        H = self.bottom - self.top
        pitch = (end - start) * H / (passes - 1 + front)
        th = np.linspace(-math.pi / 2, math.pi / 2, 90)
        for i in range(passes):
            ya = self.top + start * H + i * pitch + pitch * (self.rng.random() - 0.5) * 0.22
            yb = ya + pitch * front * (0.78 + 0.4 * self.rng.random())
            sag_i = sag * (0.6 + 0.9 * self.rng.random())
            s = th / math.pi + 0.5
            s2 = s * s * (3 - 2 * s) * 0.35 + s * 0.65
            wob = 0.016 * H * np.sin(th * (2.3 + 0.9 * self.rng.random()) + i * 1.7 + self.rng.random() * 3)
            y = ya + (yb - ya) * s2 + sag_i * H * np.cos(th) + wob
            x = self.ax + self.half(y) * reach * np.sin(th)
            P = np.stack([x, y], 1).astype(F32)
            self.wires.append(P)
            d = np.diff(P, axis=0); sl = np.hypot(d[:, 0], d[:, 1])
            cum = np.concatenate([[0], np.cumsum(sl)]); L = cum[-1]
            m = int(L / (spacing * self.k))
            dd = (np.arange(m) + 0.5 + (self.rng.random(m) - 0.5) * 0.35) / m * L
            bx = np.interp(dd, cum, P[:, 0]); by = np.interp(dd, cum, P[:, 1])
            for j in range(m):
                self.bulbs.append((float(bx[j]), float(by[j]), (1.0 if (j % 3) else 1.35) * (0.85 + 0.3 * float(self.rng.random()))))
        for (x, y, r) in self.bulbs:
            self.lights.add(x, y, 15 * self.k, 0.55 * r)

    # ---------- 어두운 속
    def silhouette(self, inset=0.86, n=60, drop=0.0):
        ys = np.linspace(self.top + 12 * self.k, self.bottom + drop, n)
        h = self.half(ys) * inset
        left = np.stack([self.ax - h, ys], 1)
        right = np.stack([self.ax + h, ys], 1)[::-1]
        return np.vstack([left, right]).astype(F32)

    def paint_core(self):
        c = self.c
        m = c.poly(self.silhouette(0.9, drop=6 * self.k), feather=7 * self.k)
        core, core2 = col(self.pal['core']), col(self.pal['core2'])
        ax, top, lights = self.ax, self.top, self.lights

        def colfn(X, Y):
            w = np.clip(lights.at(X, Y), 0, 1)[..., None]
            return mixc(core, core2, 0.35) + w * col(30, 26, 8)

        def angfn(X, Y):
            return np.arctan2(Y - top + 60, X - ax)

        c.fill(m, colfn, angfn, size=(30 * self.k, 9 * self.k), density=1.5, alpha=0.8, jitter=5)
        S = c.S
        q = np.round((self.silhouette(0.84) + np.array([c.ox, c.oy], F32)) * S * 16).astype(np.int32)
        cv2.fillPoly(self.mask, [q], 255, cv2.LINE_AA, shift=4)

    # ---------- 솔잎
    def _twig_needles(self, P, nl, sp0, sp1, spacing):
        rng = self.rng
        seg = np.diff(P, axis=0)
        sl = np.hypot(seg[:, 0], seg[:, 1])
        cum = np.concatenate([[0], np.cumsum(sl)])
        L = float(cum[-1])
        if L < 1e-3:
            return None
        m = max(2, int(L / spacing))
        d = (np.arange(m) + rng.random(m) * 0.7) / m * L
        x = np.interp(d, cum, P[:, 0]); y = np.interp(d, cum, P[:, 1])
        i = np.clip(np.searchsorted(cum, d, side='right') - 1, 0, len(seg) - 1)
        th = np.arctan2(seg[i, 1], seg[i, 0])
        t = d / L
        X0 = []; Y0 = []; X1 = []; Y1 = []
        for side in (-1.0, 1.0):
            a = th + side * (sp0 + (sp1 - sp0) * t) + rng.normal(0, 0.11, m)
            l = nl * (1 - 0.55 * t ** 1.8) * (0.74 + 0.5 * rng.random(m))
            X0.append(x); Y0.append(y); X1.append(x + l * np.cos(a)); Y1.append(y + l * np.sin(a))
        for side in (-1.0, 1.0):
            # 안쪽 겹: 더 짧고 줄기 쪽으로 누운 솔잎
            a = th + side * (sp0 + (sp1 - sp0) * t) * 0.48 + rng.normal(0, 0.12, m)
            l = nl * 0.78 * (1 - 0.5 * t ** 1.8) * (0.7 + 0.5 * rng.random(m))
            X0.append(x); Y0.append(y); X1.append(x + l * np.cos(a)); Y1.append(y + l * np.sin(a))
        a = th[-1] + rng.normal(0, 0.25, 3)
        l = nl * 0.6 * (0.7 + 0.5 * rng.random(3))
        X0.append(np.full(3, P[-1, 0])); Y0.append(np.full(3, P[-1, 1]))
        X1.append(P[-1, 0] + l * np.cos(a)); Y1.append(P[-1, 1] + l * np.sin(a))
        return (np.concatenate(X0), np.concatenate(Y0), np.concatenate(X1), np.concatenate(Y1))

    def bough(self, base, ctrl, tip, l0, l1, nl=11.0, side_step=30.0, sides=True, mask=True,
              shadow=0.0, lit_stem=False, thick=1.0, up_gain=0.16):
        """깃털 모양 가지 한 개(가운데 줄기 + 옆 잔가지 몇 개)."""
        c = self.c; rng = self.rng; k = self.k; S = c.S
        stem = bez2(base, ctrl, tip, n=14)
        d = np.diff(stem, axis=0)
        sl = np.hypot(d[:, 0], d[:, 1]); cum = np.concatenate([[0], np.cumsum(sl)])
        Lb = float(cum[-1])
        if Lb < 4:
            return
        twigs = [stem]
        if sides:
            nt = max(0, int(Lb / (side_step * k)))
            for i in range(nt):
                t = 0.08 + 0.55 * (i + rng.random() * 0.8) / max(1, nt)
                dd = t * Lb
                px = float(np.interp(dd, cum, stem[:, 0])); py = float(np.interp(dd, cum, stem[:, 1]))
                j = min(len(d) - 1, int(np.searchsorted(cum, dd, side='right')) - 1)
                th = math.atan2(d[j, 1], d[j, 0])
                side = 1.0 if (i + int(rng.integers(0, 2))) % 2 == 0 else -1.0
                a = th + side * (0.62 - 0.2 * t) + rng.normal(0, 0.08)
                l = (Lb * 0.62 * (1 - t) + 14 * k) * (0.8 + 0.35 * rng.random())
                e = (px + l * math.cos(a), py + l * math.sin(a))
                a2 = a - side * 0.25
                cp = (px + 0.5 * l * math.cos(a2), py + 0.5 * l * math.sin(a2))
                twigs.append(bez2((px, py), cp, e, n=8))
        if shadow > 0:
            # 앞가지 아래에 어두운 그늘을 깔아 겹을 만든다
            for tw in twigs:
                mid = tw[len(tw) // 2]
                a = math.atan2(tw[-1, 1] - tw[0, 1], tw[-1, 0] - tw[0, 0])
                ln = float(np.hypot(tw[-1, 0] - tw[0, 0], tw[-1, 1] - tw[0, 1]))
                c.stroke(mid[0] + 2 * k, mid[1] + 7 * k, a, ln * 1.05, 2.6 * nl * k, col(self.pal.get('shade', (0, 6, 8))),
                         alpha=shadow, bristle=0.2, dry=0.2, cvar=0)
        parts = []
        for tw in twigs:
            r = self._twig_needles(tw, nl * k, 0.86, 0.58, 1.7 * k)
            if r is not None:
                parts.append(r)
        X0 = np.concatenate([p[0] for p in parts]); Y0 = np.concatenate([p[1] for p in parts])
        X1 = np.concatenate([p[2] for p in parts]); Y1 = np.concatenate([p[3] for p in parts])
        n = len(X0)
        axv = np.array([tip[0] - base[0], tip[1] - base[1]], F32)
        al = float(np.hypot(*axv)) + 1e-6
        sg = np.clip(((X0 - base[0]) * axv[0] + (Y0 - base[1]) * axv[1]) / (al * al), 0, 1)
        ln = np.hypot(X1 - X0, Y1 - Y0) + 1e-6
        up = -(Y1 - Y0) / ln
        wm = np.clip(self.lights.at(X0, Y0), 0, 1.3)
        gx = np.clip((X0 / self.lights.cell).astype(np.int32), 0, self.lights.gw - 1)
        gy = np.clip((Y0 / self.lights.cell).astype(np.int32), 0, self.lights.gh - 1)
        lv = (l0 + (l1 - l0) * sg ** 1.1 + up_gain * up + rng.normal(0, 0.05, n)
              + 0.17 * wm * (0.4 + l1) + self.blot[gy, gx] * (0.5 + l1))
        li = np.clip((lv * NB).astype(np.int32), 0, NB - 1)
        wi = np.clip(np.round(np.minimum(wm, 1.0) * 0.8 * (NWB - 1)).astype(np.int32), 0, NWB - 1)
        key = li * NWB + wi
        pad = 4
        org = np.array([c.ox, c.oy], F32)
        x0 = max(0, int((min(X0.min(), X1.min()) + c.ox) * S) - pad); y0 = max(0, int((min(Y0.min(), Y1.min()) + c.oy) * S) - pad)
        x1 = min(c.w, int((max(X0.max(), X1.max()) + c.ox) * S) + pad + 1); y1 = min(c.h, int((max(Y0.max(), Y1.max()) + c.oy) * S) + pad + 1)
        if x1 <= x0 or y1 <= y0:
            return
        reg = c.img[y0:y1, x0:x1]
        u8 = np.ascontiguousarray(np.clip(reg, 0, 255).astype(np.uint8))
        off = np.array([x0, y0], F32)
        th_n = max(1, int(round(1.2 * thick * k * S)))
        sp = [np.round(((tw + org) * S - off) * 16).astype(np.int32).reshape(-1, 1, 2) for tw in twigs]
        stem_col = tuple(float(v) for v in self.pal['stem'])
        cv2.polylines(u8, sp, False, stem_col, max(1, int(round(1.5 * k * S))), cv2.LINE_AA, shift=4)
        pts = np.stack([np.stack([X0, Y0], 1), np.stack([X1, Y1], 1)], 1)
        q = np.round(((pts + org) * S - off) * 16).astype(np.int32)
        order = np.argsort(key, kind='stable')
        ks = key[order]
        bnd = np.flatnonzero(np.diff(ks)) + 1
        starts = np.concatenate([[0], bnd]); ends = np.concatenate([bnd, [n]])
        for s, e in zip(starts, ends):
            kk = int(ks[s])
            cc = self.table[kk // NWB, kk % NWB]
            sel = q[order[s:e]]
            cv2.polylines(u8, [sel[i].reshape(-1, 1, 2) for i in range(len(sel))], False,
                          (float(cc[0]), float(cc[1]), float(cc[2])), th_n, cv2.LINE_AA, shift=4)
        if lit_stem:
            sc = mixc(col(self.pal['stem']), col(self.pal['stem_lit']), min(1.0, 0.15 + l1 * 0.6))
            cv2.polylines(u8, sp, False, tuple(float(v) for v in sc), max(1, int(round(0.8 * k * S))),
                          cv2.LINE_AA, shift=4)
        reg[:] = u8
        if mask:
            mm = np.zeros((y1 - y0, x1 - x0), np.uint8)
            cv2.polylines(mm, [q[i].reshape(-1, 1, 2) for i in range(n)], False, 255, th_n + 2, cv2.LINE_AA, shift=4)
            np.maximum(self.mask[y0:y1, x0:x1], mm, out=self.mask[y0:y1, x0:x1])
        self.needles += n
        c.n += n + len(twigs)

    def _place(self, x, y, u, Lb, l0, l1, **kw):
        """끝점 (x,y)에 닿는 가지를 놓는다. u: 가운데 0, 가장자리 ±1."""
        rng = self.rng
        phi = math.copysign(abs(u) ** 0.62, u) * 1.24 + rng.normal(0, 0.15)
        p_tip = phi * 1.18; p_base = phi * 0.74
        c1 = (x - 0.5 * Lb * math.sin(p_tip), y - 0.5 * Lb * math.cos(p_tip))
        b0 = (c1[0] - 0.5 * Lb * math.sin(p_base), c1[1] - 0.5 * Lb * math.cos(p_base))
        self.bough(b0, c1, (x, y), l0, l1, **kw)
        return phi

    def _grid(self, g, lo=0.06, hi=1.0, inset=0.96, extra=0.0):
        """나무 안에 고르게 흩은 끝점들."""
        rng = self.rng
        H = self.bottom - self.top
        pts = []
        y = self.top + lo * H
        row = 0
        while y <= self.top + hi * H + extra:
            h = float(self.half(min(y, self.bottom))) * inset
            n = int(2 * h / g) + 1
            for i in range(n):
                x = self.ax - h + (i + 0.5 * (row % 2) + rng.uniform(-0.38, 0.38)) * g
                if abs(x - self.ax) <= h:
                    pts.append((x, y + rng.uniform(-0.38, 0.38) * g))
            y += g * 0.82
            row += 1
        rng.shuffle(pts)
        return pts

    def paint_layer(self, g, blen, l0, l1, shadow=0.0, lit_stem=False, lo=0.05, extra=0.0, nl=11.0,
                    thick=1.0, order_by_y=True, mask=True):
        rng = self.rng; k = self.k
        pts = self._grid(g * k, lo=lo, extra=extra)
        if order_by_y:
            pts.sort(key=lambda p: -p[1] + rng.uniform(-g, g) * k * 0.8)
        for (x, y) in pts:
            h = float(self.half(min(y, self.bottom))) + 1e-3
            u = float(np.clip((x - self.ax) / h, -1, 1))
            au = abs(u)
            Lb = blen * k * (0.6 + 0.45 * au) * (0.8 + 0.4 * rng.random()) * min(1.0, 0.45 + h / (210 * k))
            a0 = l0[0] + (l0[1] - l0[0]) * rng.random()
            a1 = l1[0] + (l1[1] - l1[0]) * rng.random()
            self._place(x, y, u, Lb, a0, a1, shadow=shadow, lit_stem=lit_stem, nl=nl, thick=thick, mask=mask)

    def paint_edges(self, step=44.0, blen=104.0, l0=(0.10, 0.2), l1=(0.5, 0.8), reach=(1.0, 1.08)):
        """윤곽에 삐죽 나오는 가지 끝: 삼각형 윤곽을 또렷하게."""
        rng = self.rng; k = self.k
        y = self.bottom + 4 * k
        while y > self.top + 30 * k:
            h = float(self.half(min(y, self.bottom)))
            for side in (-1.0, 1.0):
                yy = y + rng.uniform(-0.3, 0.3) * step * k
                hh = float(self.half(min(yy, self.bottom)))
                r = reach[0] + (reach[1] - reach[0]) * rng.random()
                x = self.ax + side * hh * r
                Lb = blen * k * (0.85 + 0.35 * rng.random()) * min(1.0, 0.45 + hh / (210 * k))
                a0 = l0[0] + (l0[1] - l0[0]) * rng.random(); a1 = l1[0] + (l1[1] - l1[0]) * rng.random()
                phi = self._place(x, yy, side * 0.98, Lb, a0, a1, lit_stem=True, shadow=0.0)
                self.tips.append((x, yy, phi, Lb, side))
            y -= step * k * (0.85 + 0.3 * rng.random())

    def paint_crown(self, n=9):
        """꼭대기: 짧은 가지가 위와 옆으로 뻗는다."""
        rng = self.rng; k = self.k
        for i in range(n):
            a = -math.pi / 2 + (i - (n - 1) / 2) * 0.42 + rng.normal(0, 0.08)
            L = (46 + 26 * rng.random()) * k
            bx, by = self.ax + rng.normal(0, 4) * k, self.top + 34 * k
            tip = (bx + L * math.cos(a), by + L * math.sin(a) + 12 * k)
            ctrl = (bx + 0.5 * L * math.cos(a), by + 0.5 * L * math.sin(a))
            self.bough((bx, by), ctrl, tip, 0.2, 0.75, sides=True, lit_stem=True)

    # ---------- 전구 줄
    def paint_garland(self, wire_col=(214, 170, 96), glow=(255, 170, 70), core=(255, 248, 224), day=False):
        c = self.c; k = self.k
        for P in self.wires:
            c.lines([P], col(110, 84, 44) if day else col(60, 40, 22), width=2.0 * k, alpha=0.5)
            c.lines([P], col(255, 190, 100), width=5.0 * k, alpha=0.10, mode='screen')
            c.lines([P], col(wire_col), width=1.1 * k, alpha=0.85)
        for (x, y, r) in self.bulbs:
            c.dab(x, y, 26 * k * r, col(255, 204, 128), alpha=0.5, mode='light', gain=0.16 if day else 0.42, gauss=True)
        for (x, y, r) in self.bulbs:
            c.dab(x, y, 27 * k * r, col(glow), alpha=0.17, mode='screen', gauss=True)
            c.dab(x, y, 9.0 * k * r, col(255, 224, 150) if day else col(255, 204, 116), alpha=0.8 if day else 0.66, mode='screen', gauss=True)
            if day:
                c.dab(x, y, 5.6 * k * r, col(232, 176, 70), alpha=0.75, hard=0.3)
        for (x, y, r) in self.bulbs:
            c.dab(x, y, 3.7 * k * r, col(core), alpha=1.0, hard=0.45)
            c.dab(x - 0.5 * k, y - 0.6 * k, 1.7 * k * r, col(255, 255, 250), alpha=0.9, hard=0.3)

    # ---------- 눈·열매·솔방울
    def snow_clump(self, x, y, ang, size=1.0, length=46.0):
        """가지 위에 얹힌 눈 덩이: 위는 둥글게 부풀고 아래는 가지를 따라 눕는다."""
        c = self.c; rng = self.rng; k = self.k * size
        L = length * k
        ca, sa = math.cos(ang), math.sin(ang)
        ux, uy = sa, -ca
        if uy > 0:
            ux, uy = -ux, -uy
        n = 9
        ts = np.linspace(-0.5, 0.5, n)
        hts = (1 - (2 * ts) ** 2) ** 0.55 * (8.5 + 5.5 * rng.random(n)) * k
        bx = x + ts * L * ca; by = y + ts * L * sa
        top = np.stack([bx + ux * hts, by + uy * hts], 1)
        low = (1.5 + 2.5 * rng.random(n)) * k
        bot = np.stack([bx - ux * low, by - uy * low], 1)[::-1]
        poly = np.vstack([smooth(top, n=5), smooth(bot, n=5)])
        c.dab(x + 2 * k, y + 5 * k, L * 0.5, col(0, 8, 14), alpha=0.5, ry=7 * k, rot=ang, hard=0.15)
        m = c.poly(poly, feather=0.5 * k)
        wm = float(np.clip(self.lights.at(np.array([x]), np.array([y]))[0], 0, 1))
        hi = mixc(col(250, 252, 255), col(255, 240, 206), 0.6 * wm)
        lo = mixc(col(128, 152, 200), col(176, 150, 130), 0.5 * wm)

        def fn(X, Y):
            hgt = ((X - x) * ux + (Y - y) * uy) / (11 * k)
            return mixc(lo, hi, np.clip(0.25 + 0.8 * hgt, 0, 1)[..., None])

        c.fill(m, fn, ang=ang, size=(11 * k, 4 * k), density=2.6, alpha=0.85, jitter=4, ang_jit=0.4, hue_jit=1.5)
        for i in range(1, n - 1, 2):
            c.dab(top[i, 0] - ux * 2.5 * k, top[i, 1] - uy * 2.5 * k, 3.0 * k, col(255, 255, 255), alpha=0.75, hard=0.25)

    def berries(self, x, y, size=1.0):
        c = self.c; rng = self.rng; k = self.k * size
        a0 = rng.uniform(0, 2 * math.pi)
        for i in range(3):
            d = 5.6 * k
            bx, by = x + d * math.cos(a0 + i * 2.1), y + d * math.sin(a0 + i * 2.1)
            c.dab(bx + 0.8 * k, by + 1.4 * k, 5.8 * k, col(40, 4, 10), alpha=0.8, hard=0.4)
            c.dab(bx, by, 5.0 * k, col(170, 24, 34), alpha=1.0, hard=0.65)
            c.dab(bx - 0.5 * k, by - 0.6 * k, 3.3 * k, col(222, 58, 52), alpha=0.8, hard=0.2)
            c.dab(bx - 1.6 * k, by - 1.8 * k, 1.3 * k, col(255, 214, 200), alpha=0.95, hard=0.3)

    def cone(self, x, y, size=1.0, rot=0.3):
        c = self.c; rng = self.rng; k = self.k * size
        c.dab(x + 1.5 * k, y + 2 * k, 15 * k, col(10, 8, 6), alpha=0.6, ry=19 * k, rot=rot, hard=0.3)
        c.dab(x, y, 13 * k, col(70, 42, 26), alpha=1.0, ry=17 * k, rot=rot, hard=0.7)
        cr, sr = math.cos(rot), math.sin(rot)
        for row in range(7):
            t = row / 6.0
            yy = (-13 + 26 * t) * k
            half = 12.5 * k * math.sqrt(max(0.05, 1 - (2 * t - 1) ** 2 * 0.92))
            m = 2 + int(half / (4.2 * k))
            for i in range(m):
                xx = (-half + 2 * half * (i + (0.5 if row % 2 else 0.0)) / max(1, m - 0.5))
                if abs(xx) > half:
                    continue
                px = x + xx * cr - yy * sr; py = y + xx * sr + yy * cr
                c.dab(px, py + 1.2 * k, 4.0 * k, col(44, 26, 14), alpha=0.9, hard=0.4)
                c.dab(px, py, 3.4 * k, col(120, 80, 50), alpha=0.95, hard=0.45)
                c.dab(px - 0.4 * k, py - 1.2 * k, 2.0 * k, col(186, 142, 98), alpha=0.85, hard=0.3)
                if rng.random() < 0.35:
                    c.dab(px, py - 2.0 * k, 1.5 * k, col(244, 244, 248), alpha=0.8, hard=0.3)


def paint_trunk(c, ax, y0, y1, w0, w1, lit=(1.0, 0.8, 0.6)):
    """나무 밑동: 세로 결을 따라 칠한다."""
    ys = np.linspace(y0, y1, 12)
    t = (ys - y0) / (y1 - y0)
    w = w0 + (w1 - w0) * t ** 2.2
    left = np.stack([ax - w, ys], 1); right = np.stack([ax + w, ys], 1)[::-1]
    m = c.poly(np.vstack([left, right]))

    def colfn(X, Y):
        tt = np.clip((Y - y0) / (y1 - y0), 0, 1)
        ww = w0 + (w1 - w0) * tt ** 2.2
        u = (X - ax) / ww
        sh = np.clip(1.0 - 0.62 * np.abs(u + 0.18) ** 1.6, 0.25, 1.0) * (0.5 + 0.55 * tt)
        base = col(118, 70, 42)
        return base * sh[..., None] * col(lit)

    c.fill(m, colfn, ang=math.pi / 2, size=(26, 5), density=2.2, alpha=0.85, jitter=9, ang_jit=0.09)
    rng = c.rng
    for i in range(24):
        u = rng.uniform(-0.9, 0.9)
        yy0 = rng.uniform(y0, y1 - 20); ln = rng.uniform(14, 44)
        tt = (yy0 - y0) / (y1 - y0)
        ww = w0 + (w1 - w0) * tt ** 2.2
        x = ax + u * ww
        dark = rng.random() < 0.6
        c.lines([np.array([(x, yy0), (x + rng.normal(0, 1.5) + u * 3, yy0 + ln)], F32)],
                col(40, 22, 14) if dark else col(170, 112, 70), width=1.6 if dark else 1.2,
                alpha=0.7 if dark else 0.5, clip=m)
    return m
