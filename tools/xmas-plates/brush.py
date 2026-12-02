# -*- coding: utf-8 -*-
"""붓질 엔진: 가상 캔버스에 결이 있는 붓 자국을 겹쳐 칠한다.
좌표는 모두 '설계 단위'(완성 그림의 픽셀)이고, ss 배율로 크게 그린 뒤 줄여서 저장한다."""
import math
import numpy as np
import cv2

F32 = np.float32


def col(*v):
    if len(v) == 1 and isinstance(v[0], str):
        s = v[0].lstrip('#')
        return np.array([int(s[i:i + 2], 16) for i in (0, 2, 4)], F32)
    if len(v) == 1:
        return np.asarray(v[0], F32)
    return np.array(v, F32)


def mixc(a, b, t):
    return a + (b - a) * t


def ramp(stops, t):
    t = np.clip(np.asarray(t, F32), 0, 1)
    pos = np.array([p for p, _ in stops], F32)
    cols = np.stack([np.asarray(c, F32) for _, c in stops])
    out = np.empty(t.shape + (3,), F32)
    for k in range(3):
        out[..., k] = np.interp(t, pos, cols[:, k])
    return out


def bez2(p0, p1, p2, n=24):
    t = np.linspace(0, 1, n, dtype=F32)[:, None]
    p0, p1, p2 = (np.asarray(p, F32) for p in (p0, p1, p2))
    return (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t ** 2 * p2


def bez3(p0, p1, p2, p3, n=32):
    t = np.linspace(0, 1, n, dtype=F32)[:, None]
    p0, p1, p2, p3 = (np.asarray(p, F32) for p in (p0, p1, p2, p3))
    s = 1 - t
    return s ** 3 * p0 + 3 * s * s * t * p1 + 3 * s * t * t * p2 + t ** 3 * p3


def smooth(points, n=12, closed=False):
    P = np.asarray(points, F32)
    if closed:
        Q = np.vstack([P[-1], P, P[0], P[1]])
    else:
        Q = np.vstack([P[0], P, P[-1]])
    out = []
    t = np.linspace(0, 1, n, endpoint=False, dtype=F32)[:, None]
    for i in range(len(Q) - 3):
        a, b, c, d = Q[i], Q[i + 1], Q[i + 2], Q[i + 3]
        out.append(0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2
                          + (-a + 3 * b - 3 * c + d) * t ** 3))
    if not closed:
        out.append(P[-1:])
    return np.vstack(out)


def ribbon(path, w0, w1=None, wfn=None):
    P = np.asarray(path, F32)
    d = np.gradient(P, axis=0)
    nrm = np.stack([-d[:, 1], d[:, 0]], 1)
    nrm /= (np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-6)
    t = np.linspace(0, 1, len(P), dtype=F32)
    if wfn is not None:
        w = wfn(t)
    else:
        w = w0 + ((w0 if w1 is None else w1) - w0) * t
    w = (np.asarray(w, F32) * 0.5)[:, None]
    return np.vstack([P + nrm * w, (P - nrm * w)[::-1]])


def path_len(P):
    d = np.diff(np.asarray(P, F32), axis=0)
    return float(np.hypot(d[:, 0], d[:, 1]).sum())


def resample(P, step):
    P = np.asarray(P, F32)
    d = np.diff(P, axis=0)
    sl = np.hypot(d[:, 0], d[:, 1])
    cum = np.concatenate([[0], np.cumsum(sl)])
    L = cum[-1]
    m = max(2, int(L / step) + 1)
    s = np.linspace(0, L, m)
    return np.stack([np.interp(s, cum, P[:, 0]), np.interp(s, cum, P[:, 1])], 1).astype(F32)


class Mask:
    __slots__ = ('x0', 'y0', 'a')

    def __init__(self, x0, y0, a):
        self.x0, self.y0, self.a = int(x0), int(y0), a

    @property
    def x1(self):
        return self.x0 + self.a.shape[1]

    @property
    def y1(self):
        return self.y0 + self.a.shape[0]

    def _place(self, x0, y0, x1, y1):
        out = np.zeros((y1 - y0, x1 - x0), F32)
        ax0, ay0 = max(x0, self.x0), max(y0, self.y0)
        ax1, ay1 = min(x1, self.x1), min(y1, self.y1)
        if ax1 > ax0 and ay1 > ay0:
            out[ay0 - y0:ay1 - y0, ax0 - x0:ax1 - x0] = \
                self.a[ay0 - self.y0:ay1 - self.y0, ax0 - self.x0:ax1 - self.x0]
        return out

    def minus(self, other):
        return Mask(self.x0, self.y0, self.a * (1 - other._place(self.x0, self.y0, self.x1, self.y1)))

    def times(self, other):
        return Mask(self.x0, self.y0, self.a * other._place(self.x0, self.y0, self.x1, self.y1))

    def plus(self, other):
        x0, y0 = min(self.x0, other.x0), min(self.y0, other.y0)
        x1, y1 = max(self.x1, other.x1), max(self.y1, other.y1)
        return Mask(x0, y0, np.maximum(self._place(x0, y0, x1, y1), other._place(x0, y0, x1, y1)))


class Canvas:
    def __init__(self, W, H, ss=1.0, seed=7, bleed=(0, 0, 0, 0)):
        """bleed: 설계 영역 바깥으로 더 그리는 여백(왼쪽, 위, 오른쪽, 아래). 좌표는 설계 영역 기준 그대로 쓴다."""
        self.W, self.H, self.S = W, H, float(ss)
        self.ox, self.oy = float(bleed[0]), float(bleed[1])
        self.FW, self.FH = W + bleed[0] + bleed[2], H + bleed[1] + bleed[3]
        self.L, self.T, self.R, self.B = -bleed[0], -bleed[1], W + bleed[2], H + bleed[3]
        self.w, self.h = int(round(self.FW * ss)), int(round(self.FH * ss))
        self.img = np.zeros((self.h, self.w, 3), F32)
        self.rng = np.random.default_rng(seed)
        self.n = 0

    # ---------- 낮은 수준
    def _bounds(self, x0, y0, x1, y1, clip=None):
        x0 = max(0, x0); y0 = max(0, y0); x1 = min(self.w, x1); y1 = min(self.h, y1)
        if clip is not None:
            x0 = max(x0, clip.x0); y0 = max(y0, clip.y0)
            x1 = min(x1, clip.x1); y1 = min(y1, clip.y1)
        if x1 <= x0 or y1 <= y0:
            return None
        return x0, y0, x1, y1

    def _blend(self, b, a, color, mode='normal', clip=None, gain=1.0):
        x0, y0, x1, y1 = b
        if clip is not None:
            a = a * clip.a[y0 - clip.y0:y1 - clip.y0, x0 - clip.x0:x1 - clip.x0]
        reg = self.img[y0:y1, x0:x1]
        a3 = a[..., None]
        color = np.asarray(color, F32)
        if mode == 'normal':
            reg += (color - reg) * a3
        elif mode == 'screen':
            reg += (255.0 - reg) * (color / 255.0) * a3
        elif mode == 'add':
            reg += color * a3
            np.minimum(reg, 255.0, out=reg)
        elif mode == 'mul':
            reg *= 1.0 - a3 * (1.0 - color / 255.0)
        elif mode == 'light':
            # 있는 색을 밝히는 빛: 색이 살아 있는 채로 환해진다
            reg *= 1.0 + a3 * gain * (color / 255.0)
            np.minimum(reg, 255.0, out=reg)
        else:
            raise ValueError(mode)

    # ---------- 가림판
    def poly(self, pts, feather=0.0):
        S = self.S
        polys = pts if isinstance(pts, list) and np.asarray(pts[0]).ndim == 2 else [pts]
        polys = [(np.asarray(p, F32) + np.array([self.ox, self.oy], F32)) * S for p in polys]
        allp = np.vstack(polys)
        pad = int(feather * S * 3) + 2
        x0 = max(0, int(math.floor(allp[:, 0].min())) - pad)
        y0 = max(0, int(math.floor(allp[:, 1].min())) - pad)
        x1 = min(self.w, int(math.ceil(allp[:, 0].max())) + pad + 1)
        y1 = min(self.h, int(math.ceil(allp[:, 1].max())) + pad + 1)
        if x1 <= x0 or y1 <= y0:
            return Mask(0, 0, np.zeros((1, 1), F32))
        a = np.zeros((y1 - y0, x1 - x0), np.uint8)
        for p in polys:
            q = np.round((p - np.array([x0, y0], F32)) * 16).astype(np.int32)
            cv2.fillPoly(a, [q], 255, cv2.LINE_AA, shift=4)
        if feather > 0:
            a = cv2.GaussianBlur(a, (0, 0), feather * S)
        return Mask(x0, y0, a.astype(F32) / 255.0)

    def rect(self, x0, y0, x1, y1, feather=0.0):
        return self.poly([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], feather)

    def ellipse(self, cx, cy, rx, ry, rot=0.0, feather=0.0, n=72):
        t = np.linspace(0, 2 * math.pi, n, endpoint=False)
        x = rx * np.cos(t); y = ry * np.sin(t)
        cr, sr = math.cos(rot), math.sin(rot)
        return self.poly(np.stack([cx + x * cr - y * sr, cy + x * sr + y * cr], 1), feather)

    def full(self):
        return Mask(0, 0, np.ones((self.h, self.w), F32))

    # ---------- 붓질
    def stroke(self, x, y, ang, length, width, color, alpha=1.0, bristle=0.35, dry=0.3,
               mode='normal', clip=None, cvar=5.0, gain=1.0):
        S = self.S
        cx = (x + self.ox) * S; cy = (y + self.oy) * S
        L = max(length * S * 0.5, 1.0); Wd = max(width * S * 0.5, 0.5)
        ca = math.cos(ang); sa = math.sin(ang)
        ex = abs(L * ca) + abs(Wd * sa) + 1.5; ey = abs(L * sa) + abs(Wd * ca) + 1.5
        b = self._bounds(int(math.floor(cx - ex)), int(math.floor(cy - ey)),
                         int(math.ceil(cx + ex)) + 1, int(math.ceil(cy + ey)) + 1, clip)
        if b is None:
            return
        x0, y0, x1, y1 = b
        xs = np.arange(x0, x1, dtype=F32) - cx
        ys = (np.arange(y0, y1, dtype=F32) - cy)[:, None]
        u = (xs * ca + ys * sa) / L
        v = (-xs * sa + ys * ca) / Wd
        au = np.abs(u)
        prof = np.where(u < 0, np.sqrt(np.clip(1 - au ** 2.5, 0, 1)), np.clip(1 - au ** 3, 0, 1))
        a = np.clip((prof - np.abs(v)) * Wd + 0.5, 0, 1)
        a *= (au < 1)
        cc = np.asarray(color, F32)
        if bristle > 0 or dry > 0 or cvar > 0:
            nb = max(2, int(Wd * 2 / max(1.0, 1.15 * S)) + 1)
            bi = np.clip((v * 0.5 + 0.5) * nb, 0, nb - 1).astype(np.int32)
            r = self.rng.random((3, nb)).astype(F32)
            if bristle > 0:
                a *= (1 - bristle * r[0])[bi]
            if dry > 0:
                end = 1 - dry * 1.6 * r[1] ** 2
                a *= np.clip((end[bi] - u) * L / (1.6 * S) + 0.5, 0, 1)
            if cvar > 0:
                cc = cc + (cvar * (r[2] - 0.5) * 2)[bi][..., None]
        self._blend(b, a * alpha, cc, mode, clip, gain)
        self.n += 1

    def dab(self, x, y, r, color, alpha=1.0, hard=0.0, mode='normal', clip=None, ry=None,
            rot=0.0, gain=1.0, gauss=False):
        S = self.S
        cx = (x + self.ox) * S; cy = (y + self.oy) * S
        rx_ = max(r * S, 0.6); ry_ = max((r if ry is None else ry) * S, 0.6)
        e = max(rx_, ry_) + 1.5
        b = self._bounds(int(math.floor(cx - e)), int(math.floor(cy - e)),
                         int(math.ceil(cx + e)) + 1, int(math.ceil(cy + e)) + 1, clip)
        if b is None:
            return
        x0, y0, x1, y1 = b
        xs = np.arange(x0, x1, dtype=F32) - cx
        ys = (np.arange(y0, y1, dtype=F32) - cy)[:, None]
        if rot:
            cr, sr = math.cos(rot), math.sin(rot)
            u = (xs * cr + ys * sr) / rx_; v = (-xs * sr + ys * cr) / ry_
        else:
            u = xs / rx_; v = ys / ry_
        d = np.sqrt(u * u + v * v)
        if gauss:
            a = np.exp(-(d * 2.1) ** 2)
        else:
            k = max(1e-3, 1 - hard)
            a = np.clip((1 - d) / k, 0, 1)
            if hard < 0.95:
                a = a * a * (3 - 2 * a)
            else:
                a = np.clip((1 - d) * min(rx_, ry_) + 0.5, 0, 1)
        self._blend(b, a * alpha, color, mode, clip, gain)
        self.n += 1

    def flat(self, mask, color, alpha=1.0, mode='normal', gain=1.0):
        b = self._bounds(mask.x0, mask.y0, mask.x1, mask.y1)
        if b is None:
            return
        x0, y0, x1, y1 = b
        a = mask.a[y0 - mask.y0:y1 - mask.y0, x0 - mask.x0:x1 - mask.x0] * alpha
        if callable(color):
            S = self.S
            X = (np.arange(x0, x1, dtype=F32) / S - self.ox)[None, :] + np.zeros((y1 - y0, 1), F32)
            Y = (np.arange(y0, y1, dtype=F32) / S - self.oy)[:, None] + np.zeros((1, x1 - x0), F32)
            color = color(X, Y)
        self._blend(b, a, color, mode, None, gain)

    def fill(self, mask, color, ang=0.0, size=(26, 9), density=1.6, alpha=0.85, jitter=9.0,
             ang_jit=0.3, len_jit=0.45, base=True, bristle=0.4, dry=0.3, hue_jit=3.0,
             mode='normal', n=None, cvar=5.0):
        """가림판 안을 붓 자국으로 채운다. color·ang 는 값이거나 (X,Y)->값 함수."""
        S = self.S
        if base:
            self.flat(mask, color, 1.0 if base is True else base)
        ys, xs = np.nonzero(mask.a > 0.35)
        if len(xs) == 0:
            return
        area = len(xs) / (S * S)
        if n is None:
            n = int(density * area / (size[0] * size[1] * 0.55)) + 1
        idx = self.rng.integers(0, len(xs), n)
        X = (xs[idx] + mask.x0 + self.rng.random(n)) / S - self.ox
        Y = (ys[idx] + mask.y0 + self.rng.random(n)) / S - self.oy
        C = color(X, Y) if callable(color) else np.tile(np.asarray(color, F32), (n, 1))
        A = ang(X, Y) if callable(ang) else np.full(n, ang, F32)
        A = A + self.rng.normal(0, ang_jit, n)
        br = self.rng.normal(0, 1, n)[:, None] * jitter
        hu = self.rng.normal(0, 1, (n, 3)) * hue_jit
        C = np.clip(C + br + hu, 0, 255)
        Ls = size[0] * (1 + len_jit * (self.rng.random(n) * 2 - 1))
        Ws = size[1] * (0.7 + 0.6 * self.rng.random(n))
        al = alpha * (0.75 + 0.25 * self.rng.random(n))
        for i in range(n):
            self.stroke(X[i], Y[i], A[i], Ls[i], Ws[i], C[i], al[i], bristle, dry, mode, mask, cvar)

    def lines(self, segs, color, width=1.0, alpha=1.0, mode='normal', clip=None, gain=1.0):
        """가는 붓 자국 여러 개. segs: (N,2,2) 또는 꺾은선 목록."""
        S = self.S
        if isinstance(segs, np.ndarray) and segs.ndim == 3:
            plist = [segs[i] for i in range(len(segs))]
        else:
            plist = [np.asarray(p, F32) for p in segs]
        if not plist:
            return
        org = np.array([self.ox, self.oy], F32)
        allp = (np.vstack(plist) + org) * S
        th = max(1, int(round(width * S)))
        pad = th + 2
        b = self._bounds(int(math.floor(allp[:, 0].min())) - pad, int(math.floor(allp[:, 1].min())) - pad,
                         int(math.ceil(allp[:, 0].max())) + pad + 1, int(math.ceil(allp[:, 1].max())) + pad + 1, clip)
        if b is None:
            return
        x0, y0, x1, y1 = b
        m = np.zeros((y1 - y0, x1 - x0), np.uint8)
        off = np.array([x0, y0], F32)
        q = [np.round(((np.asarray(p, F32) + org) * S - off) * 16).astype(np.int32).reshape(-1, 1, 2) for p in plist]
        cv2.polylines(m, q, False, 255, th, cv2.LINE_AA, shift=4)
        self._blend(b, m.astype(F32) * (alpha / 255.0), color, mode, clip, gain)
        self.n += len(plist)

    def curve(self, path, w0, color, w1=None, alpha=1.0, wfn=None, mode='normal', clip=None, feather=0.0):
        m = self.poly(ribbon(path, w0, w1, wfn), feather)
        if clip is not None:
            m = m.times(clip)
        self.flat(m, color, alpha, mode)
        self.n += 1
        return m

    def clamp(self):
        np.clip(self.img, 0, 255, out=self.img)

    def to_uint8(self, out_w=None, out_h=None):
        self.clamp()
        im = self.img
        if out_w and (out_w != self.w or out_h != self.h):
            im = cv2.resize(im, (out_w, out_h), interpolation=cv2.INTER_AREA)
        return np.clip(im + 0.5, 0, 255).astype(np.uint8)

    def save(self, path, out_w=None, out_h=None):
        im = self.to_uint8(out_w or self.FW, out_h or self.FH)
        from PIL import Image
        Image.fromarray(im, 'RGB').save(path)


class Lights:
    """따뜻한 빛 지도: 전구·촛불 둘레의 밝기를 낮은 해상도로 미리 구해 둔다."""

    def __init__(self, W, H, cell=4.0):
        self.cell = cell
        self.gw, self.gh = int(W / cell) + 2, int(H / cell) + 2
        self.map = np.zeros((self.gh, self.gw), F32)

    def add(self, x, y, sigma, strength=1.0):
        c = self.cell
        r = int(sigma * 3 / c) + 1
        gx, gy = x / c, y / c
        x0, x1 = max(0, int(gx) - r), min(self.gw, int(gx) + r + 1)
        y0, y1 = max(0, int(gy) - r), min(self.gh, int(gy) + r + 1)
        if x1 <= x0 or y1 <= y0:
            return
        xs = (np.arange(x0, x1) - gx) * c
        ys = ((np.arange(y0, y1) - gy) * c)[:, None]
        self.map[y0:y1, x0:x1] += strength * np.exp(-(xs * xs + ys * ys) / (2 * sigma * sigma))

    def at(self, X, Y):
        gx = np.clip((np.asarray(X) / self.cell).astype(np.int32), 0, self.gw - 1)
        gy = np.clip((np.asarray(Y) / self.cell).astype(np.int32), 0, self.gh - 1)
        return self.map[gy, gx]
