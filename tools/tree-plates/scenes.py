# -*- coding: utf-8 -*-
"""#1903 굵은 나무 바탕 그림을 붓질로 그린다(바깥 그림 생성 도구를 쓰지 않는다).

다시 만들기(파이썬 3.11, numpy·opencv-python·pillow):
  python tools/tree-plates/scenes.py wide-night 2 <그림 폴더>
  python tools/tree-plates/scenes.py phone-night 2 <그림 폴더>
  python tools/tree-plates/scenes.py wide-garden 2 <그림 폴더>
  python tools/tree-plates/scenes.py phone-garden 2 <그림 폴더>
둘째 값은 그리는 배율이다(2배로 그려 반으로 줄여 저장). 씨앗이 고정이라 같은 그림이 나온다.
붓질 엔진과 정원 소품은 tools/xmas-plates 의 것을 함께 쓴다."""
import sys, os, time, math, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
for extra in ('xmas-plates', 'painter'):
    p = os.path.join(HERE, '..', extra)
    if os.path.isdir(p):
        sys.path.insert(1, p)
import numpy as np
import cv2
from brush import Canvas, col, mixc, ramp, bez2, bez3, smooth, ribbon, F32
from props import glow, WHITE
import garden as G
import room as Rm
from bigtree import BigTree, NIGHT, GARDEN

PHONE_BLEED = (40, 30, 40, 20)
WIDE_BLEED = (360, 0, 360, 0)
# 밤과 정원은 같은 나무다: 화면 크기마다 나무 씨앗을 하나로 고정한다.
WIDE_TREE_SEED = 24
PHONE_TREE_SEED = 57


def vignette(c, strength=0.3, cx=0.5, cy=0.52):
    h, w = c.h, c.w
    xs = (np.arange(w, dtype=F32) / w - cx) / 0.72
    ys = ((np.arange(h, dtype=F32) / h - cy) / 0.72)[:, None]
    d = np.clip(np.sqrt(xs * xs + ys * ys) - 0.55, 0, 1)
    c.img *= (1 - strength * d * d * 2.2)[..., None].clip(0.35, 1)


# ---------------------------------------------------------------- 밤
def night_sky(c, W, H, horizon, moon, seed=11, moon_r=44.0, full_moon=False):
    rng = np.random.default_rng(seed)
    L, T, R, B = c.L, c.T, c.R, c.B

    def sky(X, Y):
        t = np.clip((Y - T) / (horizon - T), 0, 1)
        return ramp([(0, (8, 9, 34)), (0.4, (20, 18, 62)), (0.75, (48, 36, 98)), (1, (96, 68, 128))], t)

    c.fill(c.rect(L, T, R, horizon + 6), sky, ang=lambda X, Y: 0.12 * np.sin(X / 300.0), size=(120, 30), density=1.5,
           alpha=0.55, jitter=3, hue_jit=1.5)
    # 엷은 구름
    for i in range(7):
        cx = rng.uniform(L, R); cy = rng.uniform(T + 20, horizon * 0.55)
        if abs(cx - W / 2) < W * 0.2 and rng.random() < 0.6:
            continue
        wd = rng.uniform(160, 340)
        for k in range(10):
            px = cx + rng.normal(0, wd * 0.4); py = cy + rng.normal(0, 14)
            c.dab(px, py, rng.uniform(60, 130), col(64, 52, 112), alpha=rng.uniform(0.14, 0.3), ry=rng.uniform(16, 30), gauss=True)
        for k in range(5):
            px = cx + rng.normal(0, wd * 0.35); py = cy - 10 + rng.normal(0, 8)
            c.dab(px, py, rng.uniform(50, 90), col(128, 108, 176), alpha=rng.uniform(0.07, 0.15), ry=rng.uniform(7, 12), gauss=True)
    # 별
    for i in range(int(520 * (R - L) / 2640)):
        px = rng.uniform(L, R); py = T + rng.random() ** 1.25 * (horizon - T) * 0.92
        c.dab(px, py, 0.8 + rng.random() ** 2 * 1.5, col(228, 234, 255), alpha=0.3 + 0.65 * rng.random(), hard=0.3)
    for i in range(int(26 * (R - L) / 2640)):
        px = rng.uniform(L, R); py = T + rng.random() * (horizon - T) * 0.7
        s = rng.uniform(4, 8)
        glow(c, px, py, s * 2.6, (190, 204, 255), 0.4, core=1.5)
        c.lines([np.array([(px - s, py), (px + s, py)], F32), np.array([(px, py - s), (px, py + s)], F32)], col(236, 240, 255), width=0.9, alpha=0.6)
    # 달
    mx, my = moon
    for (r, a) in ((moon_r * 6.0, 0.14), (moon_r * 3.2, 0.2), (moon_r * 1.8, 0.28)):
        c.dab(mx, my, r, col(210, 200, 255), alpha=a, mode='screen', gauss=True)
    disc = c.ellipse(mx, my, moon_r, moon_r)
    if not full_moon:
        disc = disc.minus(c.ellipse(mx - moon_r * 0.46, my - moon_r * 0.22, moon_r * 0.94, moon_r * 0.94, feather=1.2))
    c.fill(disc, lambda X, Y: mixc(col(255, 246, 214), col(236, 214, 170), np.clip(0.5 + ((X - mx) + (Y - my)) / (2.6 * moon_r), 0, 1)[..., None]),
           ang=0.9, size=(moon_r * 0.6, moon_r * 0.2), density=2.6, alpha=0.75, jitter=4)
    if full_moon:
        for (dx, dy, r) in ((-0.3, -0.2, 0.22), (0.25, 0.1, 0.3), (-0.1, 0.4, 0.18), (0.35, -0.38, 0.14)):
            c.dab(mx + dx * moon_r, my + dy * moon_r, r * moon_r, col(222, 200, 164), alpha=0.5, hard=0.2, clip=disc)


def night_far(c, W, H, horizon, shore, seed=12):
    """먼 언덕, 물가, 건너편 불빛."""
    rng = np.random.default_rng(seed)
    L, T, R, B = c.L, c.T, c.R, c.B
    xs = np.linspace(L - 10, R + 10, 90)
    u = (xs - L) / (R - L)
    far = np.stack([xs, horizon - 54 - 30 * np.sin(u * 7.0 + 0.6) - 16 * np.sin(u * 17.0 + 1.0)], 1)
    fm = c.poly(np.vstack([far, [(R + 10, horizon + 8), (L - 10, horizon + 8)]]))
    c.fill(fm, lambda X, Y: mixc(col(58, 46, 104), col(36, 32, 80), np.clip((Y - horizon + 90) / 90, 0, 1)[..., None]),
           ang=0.08, size=(70, 12), density=1.8, alpha=0.7, jitter=4)
    near = np.stack([xs, horizon - 18 - 20 * np.sin(u * 5.0 + 2.2) - 9 * np.sin(u * 13.0)], 1)
    nm = c.poly(np.vstack([near, [(R + 10, horizon + 8), (L - 10, horizon + 8)]]))
    c.fill(nm, lambda X, Y: mixc(col(34, 30, 76), col(22, 22, 58), np.clip((Y - horizon + 40) / 46, 0, 1)[..., None]),
           ang=0.05, size=(60, 10), density=1.8, alpha=0.75, jitter=4)
    # 물
    wm = c.rect(L, horizon, R, B + 4)
    c.fill(wm, lambda X, Y: ramp([(0, (46, 44, 104)), (0.4, (28, 32, 82)), (1, (16, 20, 54))], np.clip((Y - horizon) / (shore - horizon), 0, 1)),
           ang=0.0, size=(110, 6), density=2.0, alpha=0.7, jitter=4, ang_jit=0.03)
    for i in range(int(90 * (R - L) / 2640)):
        px = rng.uniform(L, R); py = rng.uniform(horizon + 6, shore)
        c.stroke(px, py, 0.0, rng.uniform(40, 130), 2.0, col(104, 110, 186), alpha=rng.uniform(0.10, 0.28), bristle=0.3, dry=0.5, cvar=3)
    # 건너편 불빛과 물에 비친 빛
    for i in range(int(64 * (R - L) / 2640)):
        px = rng.uniform(L, R); py = horizon - rng.uniform(-1, 9)
        warm = col(255, rng.uniform(170, 214), rng.uniform(96, 140))
        glow(c, px, py, rng.uniform(8, 15), warm, 0.6, core=rng.uniform(1.1, 2.0))
        for k in range(int(rng.integers(2, 5))):
            c.stroke(px + rng.normal(0, 3.0), horizon + rng.uniform(8, 46), rng.normal(0, 0.05), rng.uniform(8, 20), rng.uniform(1.6, 2.6), warm,
                     alpha=rng.uniform(0.14, 0.34), bristle=0.3, dry=0.5, cvar=4, mode='screen')


def ground_line(W, ax, crest, drop):
    return lambda X: crest + drop * np.clip(np.abs(X - ax) / (W * 0.5), 0, 1.6) ** 1.7


def night_ground(c, W, H, ax, crest, drop, seed=13, glow_r=560.0):
    rng = np.random.default_rng(seed)
    L, T, R, B = c.L, c.T, c.R, c.B
    gy = ground_line(W, ax, crest, drop)
    xs = np.linspace(L - 10, R + 10, 80)
    gm = c.poly(np.vstack([np.stack([xs, gy(xs)], 1), [(R + 10, B + 10), (L - 10, B + 10)]]))

    def lit(X, Y):
        return np.exp(-((X - ax) / glow_r) ** 2 - ((Y - (crest + 40)) / (glow_r * 0.42)) ** 2)

    def fn(X, Y):
        t = np.clip((Y - gy(X)) / (B - crest), 0, 1)
        base = ramp([(0, (26, 56, 46)), (0.4, (16, 40, 38)), (1, (8, 20, 26))], t)
        g = lit(X, Y)[..., None]
        return base + (col(190, 164, 66) - base) * (0.7 * g)

    c.fill(gm, fn, ang=lambda X, Y: -math.pi / 2 + 0.5 * np.sin(X / 90.0), size=(26, 7), density=2.0, alpha=0.75, jitter=6, ang_jit=0.35)
    # 풀잎
    n = int(5200 * (R - L) / 2640)
    for i in range(n):
        px = rng.uniform(L, R); t = rng.random() ** 0.8
        py = gy(px) + t * (B - gy(px)) - 3
        ln = (10 + 26 * t) * rng.uniform(0.6, 1.3)
        a = -math.pi / 2 + rng.normal(0, 0.3)
        g = float(lit(px, py))
        tone = rng.random() ** 1.5
        cc = mixc(mixc(col(12, 36, 34), col(56, 100, 58), tone), col(226, 206, 96), 0.75 * g * (0.4 + 0.6 * tone))
        c.stroke(px, py, a, ln, 1.8 + 1.6 * t, cc, alpha=rng.uniform(0.45, 0.85), bristle=0.2, dry=0.25, cvar=5)
    return gy, lit


def fireflies(c, box, n, seed=14, warm=(255, 214, 120)):
    rng = np.random.default_rng(seed)
    x0, y0, x1, y1 = box
    for i in range(n):
        px = rng.uniform(x0, x1); py = rng.uniform(y0, y1)
        glow(c, px, py, rng.uniform(10, 22), warm, rng.uniform(0.35, 0.7), core=rng.uniform(1.4, 2.6))


def petals(c, box, n, seed=15, base=(255, 204, 220)):
    rng = np.random.default_rng(seed)
    x0, y0, x1, y1 = box
    for i in range(n):
        px = rng.uniform(x0, x1); py = rng.uniform(y0, y1)
        r = rng.uniform(6, 12); rot = rng.uniform(0, 3.14)
        c.dab(px + 1, py + 1.5, r, col(base) * 0.72, alpha=0.7, ry=r * 0.5, rot=rot, hard=0.5)
        c.dab(px, py, r, col(base), alpha=0.92, ry=r * 0.48, rot=rot, hard=0.55)


def big_flower(c, x, y, r, rot, petal=(255, 206, 226), shade=(196, 132, 170), heart=(252, 206, 110), soft=0.35):
    """앞쪽에 크게 놓이는 꽃(조금 흐리게)."""
    c.dab(x + r * 0.1, y + r * 0.2, r * 1.15, col(12, 26, 30), alpha=0.35, hard=0.1)
    for i in range(5):
        a = rot + i * 2 * math.pi / 5
        px = x + math.cos(a) * r * 0.55; py = y + math.sin(a) * r * 0.55
        c.dab(px + r * 0.04, py + r * 0.06, r * 0.56, col(shade), alpha=0.9, ry=r * 0.44, rot=a, hard=soft)
        c.dab(px, py, r * 0.52, col(petal), alpha=0.95, ry=r * 0.40, rot=a, hard=soft)
        c.dab(x + math.cos(a) * r * 0.82, y + math.sin(a) * r * 0.82, r * 0.26, mixc(col(petal), WHITE, 0.7), alpha=0.6, ry=r * 0.3, rot=a, hard=0.1)
        c.dab(x + math.cos(a) * r * 0.26, y + math.sin(a) * r * 0.26, r * 0.3, col(shade) * 0.86, alpha=0.6, ry=r * 0.18, rot=a, hard=0.1)
        for k in range(3):
            aa = a + (k - 1) * 0.22
            c.stroke(x + math.cos(aa) * r * 0.6, y + math.sin(aa) * r * 0.6, aa, r * 0.62, r * 0.07, mixc(col(petal), WHITE, 0.6), alpha=0.4, bristle=0.5, dry=0.5, cvar=4)
    c.dab(x, y, r * 0.24, col(heart), alpha=1.0, hard=0.4)
    for k in range(7):
        a = rot + k * 0.9
        c.dab(x + math.cos(a) * r * 0.16, y + math.sin(a) * r * 0.16, r * 0.05, col(255, 240, 180), alpha=0.9, hard=0.3)


def corner_flowers(c, spots, seed=16, night=True, blur=3.2):
    """앞쪽 귀퉁이의 꽃과 잎. 가까이 있어 조금 흐리게 보인다."""
    rng = np.random.default_rng(seed)
    before = c.img.copy()
    dark = (16, 44, 40) if night else (78, 128, 72)
    light = (72, 124, 74) if night else (156, 198, 110)
    for (x, y, r) in spots:
        for k in range(int(rng.integers(5, 9))):
            a = rng.uniform(-2.7, -0.4)
            s = r * rng.uniform(1.0, 1.8)
            lx = x + rng.normal(0, r * 0.7); ly = y + r * 0.9 + rng.normal(0, r * 0.3)
            cc = mixc(col(dark), col(light), rng.random())
            ca, sa = math.cos(a), math.sin(a)
            body = np.array([(0, 0), (0.2, -0.17), (0.5, -0.25), (0.8, -0.15), (1, 0), (0.8, 0.15), (0.5, 0.25), (0.2, 0.17)], F32) * s
            Q = np.stack([lx + body[:, 0] * ca - body[:, 1] * sa, ly + body[:, 0] * sa + body[:, 1] * ca], 1)
            m = c.poly(Q)
            c.fill(m, lambda X, Y, cc=cc, lx=lx, ly=ly, ca=ca, sa=sa, s=s: cc * (0.8 + 0.5 * np.clip((-(X - lx) * sa + (Y - ly) * ca) / (-0.25 * s), -1, 1))[..., None],
                   ang=a, size=(s * 0.5, s * 0.1), density=2.2, alpha=0.8, jitter=6, ang_jit=0.15)
            c.lines([np.array([(lx, ly), (lx + ca * s, ly + sa * s)], F32)], mixc(cc, WHITE, 0.3), width=1.6, alpha=0.5, clip=m)
    for (x, y, r) in spots:
        n = int(rng.integers(1, 3))
        for q in range(n):
            fx = x + (q * r * 1.5 if q else 0) + rng.normal(0, 4); fy = y - (q * r * 0.6) + rng.normal(0, 4)
            rr = r * (1.0 if q == 0 else 0.7)
            if night:
                big_flower(c, fx, fy, rr, rng.uniform(0, 6.28), petal=mixc(col(255, 200, 222), col(228, 198, 255), rng.random() * 0.6))
            else:
                big_flower(c, fx, fy, rr, rng.uniform(0, 6.28), petal=mixc(col(255, 226, 232), col(255, 252, 244), rng.random()), shade=(226, 186, 194), soft=0.45)
    # 방금 칠한 곳만 번지게 한다
    diff = np.abs(c.img - before).sum(2)
    m = cv2.GaussianBlur((diff > 6).astype(F32), (0, 0), blur * c.S * 1.5)
    soft = cv2.GaussianBlur(c.img, (0, 0), blur * c.S)
    c.img += (soft - c.img) * np.clip(m * 1.6, 0, 1)[..., None]


def hollow(c, ax, y, w, h, night=True):
    """뿌리 사이의 빛나는 자리: 첫 순간이 놓이는 곳."""
    warm = (255, 196, 104) if night else (255, 236, 180)
    for (r, a) in ((w * 2.3, 0.22), (w * 1.5, 0.30), (w * 0.9, 0.42)):
        c.dab(ax, y, r, col(warm), alpha=a * (1.0 if night else 0.75), mode='screen', gauss=True, ry=r * 0.8)
    arch = smooth([(ax - w * 0.5, y + h * 0.5), (ax - w * 0.52, y - h * 0.1), (ax - w * 0.3, y - h * 0.5), (ax, y - h * 0.6),
                   (ax + w * 0.3, y - h * 0.5), (ax + w * 0.52, y - h * 0.1), (ax + w * 0.5, y + h * 0.5)], n=8)
    m = c.poly(arch, feather=14.0)

    def fn(X, Y):
        d = np.sqrt(((X - ax) / (w * 0.5)) ** 2 + ((Y - y) / (h * 0.6)) ** 2)
        return ramp([(0, (255, 248, 214)), (0.5, warm), (1, (214, 132, 60) if night else (236, 204, 150))], d)

    c.flat(m, fn, 0.78)
    for i in range(140):
        a = c.rng.uniform(0, 2 * math.pi); d = math.sqrt(c.rng.random()) * 0.5
        px = ax + math.cos(a) * d * w; py = y + math.sin(a) * d * h * 1.1
        c.stroke(px, py, math.pi / 2 + c.rng.normal(0, 0.2), c.rng.uniform(14, 30), 4, col(255, 244, 204) if d < 0.25 else col(warm),
                 alpha=0.22, bristle=0.4, dry=0.5, mode='screen', cvar=3)
    c.dab(ax, y, w * 0.34, col(255, 250, 220), alpha=0.55, mode='screen', gauss=True, ry=h * 0.36)
    # 위로 번지는 빛줄기
    for i in range(9):
        a = -math.pi / 2 + (i - 4) * 0.2
        c.stroke(ax + math.cos(a) * h * 0.5, y + math.sin(a) * h * 0.7, a, h * 1.5, 9, col(warm), alpha=0.09, bristle=0.4, dry=0.6, mode='screen', cvar=0)


def build_tree(c, pal, ax, base_y, fork_y, env, limbs, roots, trunk_w, seed, leaf, night, bulb_gap=62.0, bulb=0.34, flowers=0.3, leaf_dense=1.0, glow_at=None):
    t = BigTree(c, pal, env, seed=seed, leaf=leaf, night=night)
    t.set_trunk((ax, base_y), (ax + 6, fork_y - 46), trunk_w[0], trunk_w[1])
    for (sx, sy, deg, length, w0, up) in limbs:
        # 밑동 안에서 위로 솟았다가 제 방향으로 휘어 나간다
        a1 = math.radians(deg); a0 = -math.pi / 2 + (a1 + math.pi / 2) * 0.62
        t.grow((sx, sy), a0, length, w0, 0, order=int(abs(deg)) % 2, up=up, target=a1, bend=1.6)
    for (sx, sy, deg, length, w0, front) in roots:
        t.add_root((sx, sy), math.radians(deg), length, w0, front=front)
    if glow_at is not None:
        t.lm_add(glow_at[0], glow_at[1], glow_at[2], glow_at[3])
    t.plan_bulbs(gap=bulb_gap, strength=bulb)
    t.plan_leaves(dense=leaf_dense)
    t.plan_flowers(share=flowers)
    return t


def paint_tree(t):
    t.paint_leaves('back')
    t.paint_wood()
    t.paint_leaves('mid')
    t.paint_leaves('front')
    t.paint_flowers()


def canopy_glow(c, env, warm=(255, 190, 110), a=0.10):
    """나무 둘레에 번지는 따뜻한 빛."""
    cx, cy, rx, ry = env
    for (k, al) in ((1.15, a), (0.8, a * 1.2), (0.5, a * 1.2)):
        c.dab(cx, cy + ry * 0.15, rx * k, col(warm), alpha=al, mode='screen', gauss=True, ry=ry * k * 1.1)


def tree_meta(t, kind, c, ax, root, fork_y):
    prim = []
    for limb in t.limbs:
        if limb['level'] == 0:
            P = limb['P'][::4]; w = limb['w'][::4]
            prim.append([[round(float(p[0]), 1), round(float(p[1]), 1), round(float(q), 1)] for p, q in zip(P, w)])
    return dict(kind=kind, axis=ax, root=root, fork=[ax, fork_y], canopy=list(t.env), limbs=prim,
                bulbs=[[round(float(x), 1), round(float(y), 1)] for (x, y, s) in t.bulbs],
                leaves=int(len(t.leaves)), flowers=int(len(t.flowers)))


WIDE_LIMBS = [
    (884, 724, -184, 960, 78, 0.10), (904, 696, -160, 900, 82, 0.10), (934, 672, -133, 740, 76, 0.10), (962, 662, -94, 560, 66, 0.05),
    (990, 672, -47, 740, 76, 0.10), (1018, 696, -20, 900, 82, 0.10), (1038, 724, 4, 960, 78, 0.10),
]
WIDE_ROOTS = [
    (846, 884, 171, 430, 76, False), (868, 904, 153, 370, 86, False), (1074, 884, 9, 430, 76, False), (1052, 904, 27, 370, 86, False),
    (896, 912, 136, 270, 84, True), (1024, 912, 44, 270, 84, True), (928, 932, 114, 160, 62, True), (992, 932, 66, 160, 62, True),
]
PHONE_LIMBS = [
    (492, 1196, -164, 520, 50, 0.50), (506, 1150, -136, 560, 54, 0.34), (526, 1124, -108, 540, 50, 0.22),
    (556, 1124, -72, 540, 50, 0.22), (576, 1150, -44, 560, 54, 0.34), (590, 1196, -16, 520, 50, 0.50),
]
PHONE_ROOTS = [
    (476, 1500, 166, 300, 54, False), (492, 1520, 146, 250, 60, False), (604, 1500, 14, 300, 54, False), (588, 1520, 34, 250, 60, False),
    (506, 1526, 126, 170, 56, True), (574, 1526, 54, 170, 56, True),
]


def wide_night(ss=1.0, seed=21):
    W, H = 1920, 1080
    c = Canvas(W, H, ss, seed=seed, bleed=WIDE_BLEED)
    ax = 960
    night_sky(c, W, H, 772, (1716, 140), seed=seed)
    night_far(c, W, H, 772, 880, seed=seed + 1)
    gy, lit = night_ground(c, W, H, ax, 884, 70, seed=seed + 2)
    env = (960, 402, 860, 332)
    canopy_glow(c, env, a=0.15)
    t = build_tree(c, NIGHT, ax, 950, 704, env, WIDE_LIMBS, WIDE_ROOTS, (360, 176), WIDE_TREE_SEED, (20, 33), True, glow_at=(ax, 872, 140, 1.0))
    paint_tree(t)
    root = dict(x=ax, y=872, w=160, h=120)
    hollow(c, ax, root['y'], root['w'], root['h'])
    t.paint_bulbs(r=(26, 40), a=0.66)
    # 뿌리 끝을 덮는 풀과 작은 꽃
    rng = np.random.default_rng(seed + 5)
    for i in range(900):
        px = rng.uniform(520, 1400); py = gy(px) + rng.uniform(34, 130)
        g = float(lit(px, py))
        cc = mixc(mixc(col(26, 62, 42), col(100, 146, 66), rng.random() ** 1.3), col(232, 212, 100), 0.6 * g)
        c.stroke(px, py, -math.pi / 2 + rng.normal(0, 0.3), rng.uniform(14, 32), 2.4, cc, alpha=0.8, bristle=0.2, dry=0.25, cvar=5)
    for i in range(34):
        px = rng.uniform(560, 1360); py = gy(px) + rng.uniform(40, 150)
        G.blossom(c, px, py, rng.uniform(6, 11), rot=rng.uniform(0, 6.28), petal=(255, 232, 238), shade=(206, 160, 184), heart=(250, 204, 100))
    fireflies(c, (c.L, 800, c.R, 1060), 46, seed=seed + 6)
    petals(c, (c.L, 420, c.R, 900), 16, seed=seed + 7)
    corner_flowers(c, [(-290, 990, 46), (-170, 1036, 38), (-30, 1000, 52), (90, 1044, 36), (190, 1010, 30), (1730, 1014, 30), (1830, 1044, 36), (1950, 1000, 52),
                       (2090, 1036, 40), (2210, 990, 46)], seed=seed + 8)
    vignette(c, 0.30)
    return c, t, tree_meta(t, 'wide-night', c, ax, root, 704)


PHONE_LIMBS = [
    (478, 1288, -183, 640, 60, 0.30), (494, 1264, -156, 780, 64, 0.20), (516, 1244, -128, 920, 62, 0.12), (540, 1236, -93, 1000, 58, 0.05),
    (564, 1244, -52, 920, 62, 0.12), (586, 1264, -24, 780, 64, 0.20), (602, 1288, 3, 640, 60, 0.30),
]
PHONE_ROOTS = [
    (446, 1574, 171, 330, 66, False), (464, 1594, 153, 290, 74, False), (634, 1574, 9, 330, 66, False), (616, 1594, 27, 290, 74, False),
    (486, 1602, 136, 220, 72, True), (594, 1602, 44, 220, 72, True), (512, 1622, 114, 140, 56, True), (568, 1622, 66, 140, 56, True),
]


def phone_night(ss=1.0, seed=31):
    W, H = 1080, 1920
    c = Canvas(W, H, ss, seed=seed, bleed=PHONE_BLEED)
    ax = 540
    night_sky(c, W, H, 1384, (884, 236), seed=seed, moon_r=46.0, full_moon=True)
    night_far(c, W, H, 1384, 1500, seed=seed + 1)
    gy, lit = night_ground(c, W, H, ax, 1574, 52, seed=seed + 2, glow_r=430.0)
    env = (540, 700, 512, 520)
    canopy_glow(c, env, a=0.15)
    t = build_tree(c, NIGHT, ax, 1640, 1278, env, PHONE_LIMBS, PHONE_ROOTS, (300, 150), PHONE_TREE_SEED, (21, 35), True, glow_at=(ax, 1562, 130, 1.0))
    paint_tree(t)
    root = dict(x=ax, y=1562, w=150, h=116)
    hollow(c, ax, root['y'], root['w'], root['h'])
    t.paint_bulbs(r=(26, 40), a=0.66)
    rng = np.random.default_rng(seed + 5)
    for i in range(700):
        px = rng.uniform(200, 880); py = gy(px) + rng.uniform(34, 130)
        g = float(lit(px, py))
        cc = mixc(mixc(col(26, 62, 42), col(100, 146, 66), rng.random() ** 1.3), col(232, 212, 100), 0.6 * g)
        c.stroke(px, py, -math.pi / 2 + rng.normal(0, 0.3), rng.uniform(14, 32), 2.4, cc, alpha=0.8, bristle=0.2, dry=0.25, cvar=5)
    for i in range(26):
        px = rng.uniform(220, 860); py = gy(px) + rng.uniform(40, 150)
        G.blossom(c, px, py, rng.uniform(6, 11), rot=rng.uniform(0, 6.28), petal=(255, 232, 238), shade=(206, 160, 184), heart=(250, 204, 100))
    fireflies(c, (c.L, 1420, c.R, 1900), 34, seed=seed + 6)
    petals(c, (c.L, 700, c.R, 1560), 12, seed=seed + 7)
    corner_flowers(c, [(10, 1830, 44), (120, 1890, 36), (230, 1850, 28), (860, 1856, 30), (960, 1896, 36), (1070, 1832, 46)], seed=seed + 8)
    vignette(c, 0.28)
    return c, t, tree_meta(t, 'phone-night', c, ax, root, 1278)


# ---------------------------------------------------------------- 정원
def garden_ground(c, x0, x1, y0, y1, n, seed):
    G.grass(c, x0, x1, y0, y1, n=n, seed=seed, long=24)


def stepping_stones(c, pts, seed=4):
    rng = np.random.default_rng(seed)
    for (x, y, rx, ry) in pts:
        c.dab(x + 3, y + 5, rx * 1.06, col(96, 132, 76), alpha=0.4, ry=ry * 1.15, hard=0.2)
        m = c.ellipse(x, y, rx, ry, rot=rng.uniform(-0.15, 0.15))
        base = mixc(col(236, 226, 204), col(214, 200, 178), rng.random())
        c.fill(m, lambda X, Y, base=base, y=y, ry=ry: base * (1.0 - 0.12 * np.clip((Y - y) / ry, -1, 1))[..., None],
               ang=rng.uniform(0, 3.14), size=(26, 6), density=2.0, alpha=0.7, jitter=5)


def rose_arch(c, x0, x1, y_spring, y_base, w=20, seed=9):
    """장미 덩굴이 감긴 흰 아치."""
    G.post(c, x0, w, y_spring, y_base); G.post(c, x1, w, y_spring, y_base)
    rise = (x1 - x0) * 0.5
    G.arch(c, x0, x1, y_spring, rise, w)
    rng = np.random.default_rng(seed)
    cx = (x0 + x1 + w) / 2; rx = (x1 + w - x0) / 2
    pts = [(cx + rx * math.cos(a), y_spring + rise * math.sin(a)) for a in np.linspace(math.pi, 2 * math.pi, 10)]
    path = [(x0 + w / 2, y_base - 20)] + pts + [(x1 + w / 2, y_base - 20)]
    G.flower_vine(c, path, n=34, leaf_size=(14, 24), flowers=0, seed=seed)
    P = smooth(path, n=10)
    for j in np.linspace(3, len(P) - 3, 26).astype(int):
        p = P[j]
        G.blossom(c, p[0] + rng.normal(0, 10), p[1] + rng.normal(0, 10), rng.uniform(9, 14), rot=rng.uniform(0, 6.28),
                  petal=tuple(mixc(col(255, 196, 208), col(255, 236, 232), rng.random())), heart=(250, 214, 150), shade=(214, 150, 164))


def wide_garden(ss=1.0, seed=41):
    W, H = 1920, 1080
    c = Canvas(W, H, ss, seed=seed, bleed=WIDE_BLEED)
    ax = 960
    L, T, R, B = c.L, c.T, c.R, c.B
    G.backdrop(c, W, H, 800, sun=(0.5, 0.08), seed=seed)
    G.hedge(c, L, R, 700, 822, seed=seed + 1)
    G.fence(c, L, R, 752, 868)
    rose_arch(c, 1560, 1760, 640, 880, seed=seed + 2)
    rose_arch(c, 150, 350, 640, 880, seed=seed + 3)
    garden_ground(c, L, R, 850, B + 10, int(5200 * (R - L) / 2640), seed + 4)
    stepping_stones(c, [(1150, 1010, 70, 24), (1280, 1050, 78, 26), (1060, 980, 58, 20)], seed=seed + 5)
    # 나무 밑의 부드러운 그늘
    c.dab(ax, 960, 520, col(84, 128, 70), alpha=0.34, ry=70, hard=0.1)
    env = (960, 402, 860, 332)
    t = build_tree(c, GARDEN, ax, 950, 704, env, WIDE_LIMBS, WIDE_ROOTS, (360, 176), WIDE_TREE_SEED, (20, 33), False, bulb=0.14, flowers=0.5,
                   glow_at=(ax, 872, 140, 0.5))
    paint_tree(t)
    root = dict(x=ax, y=872, w=160, h=120)
    hollow(c, ax, root['y'], root['w'], root['h'], night=False)
    t.paint_bulbs(r=(12, 20), a=0.5, core=(1.6, 2.4))
    rng = np.random.default_rng(seed + 7)
    for i in range(900):
        px = rng.uniform(520, 1400); py = 890 + rng.uniform(20, 120)
        cc = mixc(col(112, 160, 82), col(214, 232, 146), rng.random() ** 1.3)
        c.stroke(px, py, -math.pi / 2 + rng.normal(0, 0.3), rng.uniform(14, 32), 2.4, cc, alpha=0.8, bristle=0.2, dry=0.25, cvar=5)
    for i in range(30):
        px = rng.uniform(560, 1360); py = 900 + rng.uniform(20, 130)
        G.blossom(c, px, py, rng.uniform(6, 11), rot=rng.uniform(0, 6.28))
    for i, (x, y, hgt) in enumerate([(-250, 1060, 150), (-200, 1070, 170), (-140, 1064, 140), (60, 1070, 150), (110, 1076, 170), (1800, 1070, 160), (1850, 1076, 180),
                                     (1900, 1066, 150), (2120, 1070, 160), (2180, 1076, 180)]):
        G.lavender(c, x, y, hgt, seed=seed + 20 + i, lean=rng.uniform(-0.12, 0.12))
    G.hydrangea(c, -60, 930, 90, heads=5, seed=seed + 8)
    G.hydrangea(c, 1990, 930, 96, heads=5, seed=seed + 9)
    for i, (x, y, r) in enumerate([(220, 1010, 20), (300, 1040, 16), (400, 1000, 14), (1540, 1030, 16), (1620, 1000, 20), (1700, 1046, 15), (-320, 1000, 20), (2260, 1010, 20)]):
        G.daisy(c, x, y, r, seed=seed + 40 + i, stem=70)
    petals(c, (L, 300, R, 900), 14, seed=seed + 10, base=(255, 240, 240))
    corner_flowers(c, [(-300, 1040, 40), (0, 1050, 44), (1920, 1050, 44), (2230, 1044, 40)], seed=seed + 11, night=False, blur=2.4)
    return c, t, tree_meta(t, 'wide-garden', c, ax, root, 704)


def phone_garden(ss=1.0, seed=51):
    W, H = 1080, 1920
    c = Canvas(W, H, ss, seed=seed, bleed=PHONE_BLEED)
    ax = 540
    L, T, R, B = c.L, c.T, c.R, c.B
    G.backdrop(c, W, H, 1440, sun=(0.5, 0.06), seed=seed)
    G.hedge(c, L, R, 1330, 1470, seed=seed + 1)
    G.fence(c, L, R, 1392, 1516)
    rose_arch(c, 800, 990, 1250, 1530, seed=seed + 2)
    garden_ground(c, L, R, 1500, B + 10, 3600, seed + 4)
    stepping_stones(c, [(640, 1800, 84, 26), (760, 1870, 96, 30), (560, 1740, 66, 20)], seed=seed + 5)
    c.dab(ax, 1650, 430, col(84, 128, 70), alpha=0.34, ry=66, hard=0.1)
    env = (540, 700, 512, 520)
    t = build_tree(c, GARDEN, ax, 1640, 1278, env, PHONE_LIMBS, PHONE_ROOTS, (300, 150), PHONE_TREE_SEED, (21, 35), False, bulb=0.14, flowers=0.5,
                   glow_at=(ax, 1562, 130, 0.5))
    paint_tree(t)
    root = dict(x=ax, y=1562, w=150, h=116)
    hollow(c, ax, root['y'], root['w'], root['h'], night=False)
    t.paint_bulbs(r=(12, 20), a=0.5, core=(1.6, 2.4))
    rng = np.random.default_rng(seed + 7)
    for i in range(700):
        px = rng.uniform(200, 880); py = 1580 + rng.uniform(20, 120)
        cc = mixc(col(112, 160, 82), col(214, 232, 146), rng.random() ** 1.3)
        c.stroke(px, py, -math.pi / 2 + rng.normal(0, 0.3), rng.uniform(14, 32), 2.4, cc, alpha=0.8, bristle=0.2, dry=0.25, cvar=5)
    for i in range(24):
        px = rng.uniform(220, 860); py = 1590 + rng.uniform(20, 130)
        G.blossom(c, px, py, rng.uniform(6, 11), rot=rng.uniform(0, 6.28))
    for i, (x, y, hgt) in enumerate([(30, 1900, 170), (80, 1910, 200), (130, 1900, 160), (180, 1912, 180), (940, 1908, 180), (990, 1914, 200), (1040, 1904, 170)]):
        G.lavender(c, x, y, hgt, seed=seed + 20 + i, lean=rng.uniform(-0.12, 0.12))
    G.hydrangea(c, 30, 1640, 86, heads=5, seed=seed + 8)
    G.hydrangea(c, 1060, 1700, 80, heads=4, seed=seed + 9)
    for i, (x, y, r) in enumerate([(250, 1840, 20), (330, 1880, 16), (420, 1830, 14), (880, 1800, 16), (800, 1790, 13)]):
        G.daisy(c, x, y, r, seed=seed + 40 + i, stem=70)
    petals(c, (L, 600, R, 1560), 12, seed=seed + 10, base=(255, 240, 240))
    return c, t, tree_meta(t, 'phone-garden', c, ax, root, 1278)


SCENES = {'wide-night': wide_night, 'phone-night': phone_night, 'wide-garden': wide_garden, 'phone-garden': phone_garden}

if __name__ == '__main__':
    kind = sys.argv[1] if len(sys.argv) > 1 else 'wide-night'
    ss = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
    out = sys.argv[3] if len(sys.argv) > 3 else os.path.join(HERE, 'out')
    os.makedirs(out, exist_ok=True)
    t0 = time.time()
    c, t, meta = SCENES[kind](ss)
    meta['strokes'] = int(c.n); meta['seconds'] = round(time.time() - t0, 1); meta['ss'] = ss
    c.save(os.path.join(out, kind + '.png'))
    meta['size'] = [c.FW, c.FH]; meta['origin'] = [c.ox, c.oy]
    cv2.imwrite(os.path.join(out, kind + '.mask.png'), cv2.resize(t.mask, (c.FW, c.FH), interpolation=cv2.INTER_AREA))
    with open(os.path.join(out, kind + '.json'), 'w', encoding='utf-8') as fp:
        json.dump(meta, fp, ensure_ascii=False, indent=1)
    print(kind, 'strokes', c.n, 'leaves', meta['leaves'], 'limbs', len(t.limbs), 'bulbs', len(t.bulbs), 'sec', meta['seconds'])
