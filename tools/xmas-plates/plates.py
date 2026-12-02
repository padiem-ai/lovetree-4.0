# -*- coding: utf-8 -*-
"""#1423 크리스마스 트리 바탕 그림을 붓질로 그린다(바깥 그림 생성 도구를 쓰지 않는다).

다시 만들기(파이썬 3.11, numpy·opencv-python·pillow):
  python tools/xmas-plates/plates.py wide-night 2 <그림 폴더>
  python tools/xmas-plates/plates.py phone-night 2 <그림 폴더>
  python tools/xmas-plates/plates.py wide-garden 2 <그림 폴더>
  python tools/xmas-plates/plates.py phone-garden 2 <그림 폴더>
  python tools/xmas-plates/export.py <그림 폴더> public/v41/views/tree public/v41/views/tree/xmas-plates.mjs
둘째 값은 그리는 배율이다(2배로 그려 반으로 줄여 저장). 씨앗이 고정이라 같은 그림이 나온다."""
import sys, os, time, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import cv2
from brush import Canvas, col, mixc, ramp, bez2, bez3, smooth, ribbon, F32
from tree import Fir, paint_trunk, NIGHT, GARDEN
import garden as G
from props import paint_star, paint_bow, paint_gift, paint_rug, glow, WHITE, round_mask
import room as R
Rm = R

# 휴대폰 그림의 바깥 여백(왼쪽, 위, 오른쪽, 아래): 무대 비율이 달라도 빈 띠가 생기지 않게 한다.
PHONE_BLEED = (40, 30, 40, 20)
# 넓은 화면 그림의 좌우 여백: 앱 틀 안의 납작한 무대(가로가 세로의 2.4배쯤)까지 덮는다.
WIDE_BLEED = (360, 0, 360, 0)


def vignette(c, strength=0.3, cx=0.5, cy=0.52):
    h, w = c.h, c.w
    xs = (np.arange(w, dtype=F32) / w - cx) / 0.72
    ys = ((np.arange(h, dtype=F32) / h - cy) / 0.72)[:, None]
    d = np.clip(np.sqrt(xs * xs + ys * ys) - 0.55, 0, 1)
    c.img *= (1 - strength * d * d * 2.2)[..., None].clip(0.35, 1)


def bow_tail(y, h, tails=1.0):
    """별 아래 리본의 꼬리가 끝나는 높이(props.paint_bow 의 꼬리 끝과 같은 식)."""
    return round(y + 1.95 * h * tails, 1)


def paint_tree_garden(c, f, plan=True, blossoms=0.6, bows=6):
    """정원 나무: 눈 대신 흰 꽃과 크림 리본을 단다."""
    if plan:
        f.plan_garland()
    f.paint_core()
    f.paint_layer(30, 92, (0.0, 0.06), (0.14, 0.30), extra=14)
    f.paint_layer(44, 100, (0.05, 0.14), (0.36, 0.58), extra=20, shadow=0.26)
    f.paint_edges()
    f.paint_layer(60, 96, (0.16, 0.28), (0.64, 0.98), extra=22, shadow=0.42, lit_stem=True)
    f.paint_crown()
    rng = f.rng
    k = f.k
    tips = [t for t in f.tips]
    for (x, y, phi, Lb, u) in tips:
        if rng.random() < blossoms:
            G.blossom(c, x - math.sin(phi) * 26 * k + rng.normal(0, 5), y - math.cos(phi) * 26 * k + rng.normal(0, 5), rng.uniform(9, 13) * k, rot=rng.uniform(0, 6.28))
    rng.shuffle(tips)
    for (x, y, phi, Lb, u) in tips[:bows]:
        G.small_bow(c, x - math.sin(phi) * 50 * k, y - math.cos(phi) * 50 * k, 22 * k)
    f.paint_garland(wire_col=(226, 190, 110), glow=(255, 226, 150), day=True)


def paint_tree(c, f, snow=0.55, berries=7, cones=3, crown=True, plan=True):
    if plan:
        f.plan_garland()
    f.paint_core()
    f.paint_layer(30, 92, (0.0, 0.05), (0.12, 0.26), extra=14)
    f.paint_layer(44, 100, (0.04, 0.12), (0.34, 0.56), extra=20, shadow=0.3)
    f.paint_edges()
    f.paint_layer(60, 96, (0.14, 0.26), (0.62, 0.96), extra=22, shadow=0.5, lit_stem=True)
    if crown:
        f.paint_crown()
    rng = f.rng
    for (x, y, phi, Lb, u) in f.tips:
        if rng.random() < snow:
            a = math.atan2(math.cos(phi), math.sin(phi))
            f.snow_clump(x - math.sin(phi) * 24, y - math.cos(phi) * 24 - 5, a, 0.95)
    tips = [t for t in f.tips]
    rng.shuffle(tips)
    for (x, y, phi, Lb, u) in tips[:berries]:
        f.berries(x - math.sin(phi) * 46 + rng.normal(0, 6), y - math.cos(phi) * 46 + 6, 1.0)
    for (x, y, phi, Lb, u) in tips[berries:berries + cones]:
        f.cone(x - math.sin(phi) * 58, y - math.cos(phi) * 58 + 10, 1.0, rot=rng.uniform(-0.5, 0.5))
    f.paint_garland()


def wide_night(ss=1.0, seed=5):
    W, H = 1920, 1080
    # 납작한 무대에서도 그림이 양옆을 덮도록 좌우 여백을 더 그린다.
    c = Canvas(W, H, ss=ss, seed=seed, bleed=WIDE_BLEED)
    LX, RX = c.L, c.R
    rng = c.rng
    ax = 960
    FLOOR = 902
    # ---- 벽
    def wall_fn(X, Y):
        d = np.hypot((X - 960) / 980.0, (Y - 500) / 640.0)
        base = mixc(col(44, 37, 78), col(20, 18, 42), np.clip(d, 0, 1)[..., None])
        g1 = np.exp(-(((X - 95) ** 2 + (Y - 640) ** 2) / (2 * 300.0 ** 2)))[..., None] * col(74, 36, 10)
        g2 = np.exp(-(((X - 1720) ** 2 + (Y - 520) ** 2) / (2 * 260.0 ** 2)))[..., None] * col(50, 25, 8)
        return base + g1 + g2
    c.fill(c.rect(LX, 0, RX, FLOOR + 4), wall_fn, ang=lambda X, Y: 0.5 + 0.4 * np.sin(X / 300.0) + 0.3 * np.cos(Y / 260.0),
           size=(84, 26), density=1.8, alpha=0.5, jitter=3, hue_jit=1.5)
    for i in range(46):
        px = rng.uniform(520, 1600); py = rng.uniform(30, 820)
        r = rng.uniform(0.9, 1.9)
        c.dab(px, py, r, col(236, 226, 255), alpha=rng.uniform(0.3, 0.8), hard=0.3)
        if rng.random() < 0.2:
            for a in (0, math.pi / 2):
                c.lines([np.array([(px - 6 * math.cos(a), py - 6 * math.sin(a)), (px + 6 * math.cos(a), py + 6 * math.sin(a))], F32)],
                        col(240, 232, 255), width=1.0, alpha=0.6)
    # 나무 뒤 벽에 번지는 빛
    c.dab(ax, 560, 700, col(150, 92, 112), alpha=0.27, mode='screen', gauss=True, ry=540)
    c.dab(ax, 420, 380, col(170, 110, 100), alpha=0.16, mode='screen', gauss=True, ry=330)
    # ---- 왼쪽 끝 커튼
    R.curtain(c, LX - 10, -20, -70, 716, folds=5, light=(96, 640), taper=50)
    # ---- 창
    gx0, gy0, gx1, gy1 = 84, 62, 448, 664
    R.window(c, gx0, gy0, gx1, gy1)
    R.window_frame(c, gx0, gy0, gx1, gy1, t=26)
    # 창 아래 널벽과 창턱
    R.wood(c, c.rect(LX, 716, 540, FLOOR + 2), (84, 50, 40), math.pi / 2, size=(70, 9),
           lit=lambda X, Y: 0.62 + 0.5 * np.exp(-(((X - 150) ** 2 + (Y - 700) ** 2) / (2 * 220.0 ** 2))), grain=26)
    for bx in range(48 - 82 * 5, 540, 82):
        c.lines([np.array([(bx, 720), (bx, FLOOR)], F32)], col(26, 14, 18), width=2.2, alpha=0.6)
        c.lines([np.array([(bx + 3, 720), (bx + 3, FLOOR)], F32)], col(128, 80, 60), width=1.0, alpha=0.3)
    sill_top = c.poly([(30, 690), (500, 690), (520, 714), (10, 714)])
    R.wood(c, sill_top, (128, 80, 56), 0.0, size=(80, 6),
           lit=lambda X, Y: 0.6 + 0.7 * np.exp(-(((X - 150) ** 2) / (2 * 190.0 ** 2))), grain=10)
    R.wood(c, c.rect(LX, 714, 520, 730), (64, 38, 34), 0.0, size=(80, 5), grain=6)
    c.lines([np.array([(LX, 714), (520, 714)], F32)], col(190, 124, 78), width=1.6, alpha=0.7)
    # ---- 선반
    sx0 = 1642
    SR = 2012          # 선반 오른쪽 끝
    back = c.rect(sx0, 0, SR, 936)
    R.wood(c, back, (62, 37, 32), math.pi / 2, size=(80, 10),
           lit=lambda X, Y: 0.75 + 0.6 * np.exp(-(((X - 1760) ** 2 + (Y - 600) ** 2) / (2 * 230.0 ** 2))), grain=30)
    shelves = [322, 520, 722]
    for sy in shelves:
        glow(c, 1780, sy - 60, 200, (255, 150, 70), 0.10)
    # 옆판
    R.wood(c, c.rect(sx0, 0, sx0 + 30, 936), (96, 60, 46), math.pi / 2, size=(90, 7),
           lit=lambda X, Y: 0.7 + 0.35 * np.exp(-((Y - 520) ** 2) / (2 * 300.0 ** 2)), grain=16)
    c.lines([np.array([(sx0, 0), (sx0, 936)], F32)], col(186, 120, 74), width=2.4, alpha=0.8)
    c.lines([np.array([(sx0 + 30, 0), (sx0 + 30, 936)], F32)], col(20, 10, 14), width=3.0, alpha=0.7)
    for (ty0, ty1) in ((0, 322), (340, 520), (538, 722)):
        c.dab(1796, ty0 + 6, 190, col(4, 2, 6), alpha=0.5, ry=(ty1 - ty0) * 0.34, hard=0.0, clip=back)
    # 맨 위 칸: 책과 유리 초
    R.books(c, 1778, shelves[0], [(26, 176, (210, 192, 166), 0.0), (24, 190, (46, 66, 110), 0.0), (30, 182, (124, 36, 46), 0.0),
                                   (22, 168, (88, 26, 36), 0.02), (28, 186, (150, 46, 50), 0.05), (24, 172, (52, 86, 62), 0.08)])
    R.votive(c, 1716, shelves[0], 56, 64, heart=True)
    # 가운데 칸: 스노볼과 유리 초
    R.snow_globe(c, 1766, shelves[1], 62)
    R.votive(c, 1880, shelves[1], 50, 58, heart=True)
    # 아래 칸: 별 조명과 사슴
    R.star_lamp(c, 1748, shelves[2] - 78, 64)
    R.deer(c, 1866, shelves[2], 104)
    # 선반 널
    for sy in shelves:
        R.wood(c, c.rect(sx0 + 30, sy, SR - 26, sy + 18), (112, 70, 50), 0.0, size=(80, 6),
               lit=lambda X, Y: 0.8 + 0.4 * np.exp(-((X - 1760) ** 2) / (2 * 120.0 ** 2)), grain=6)
        c.lines([np.array([(sx0 + 30, sy), (SR - 26, sy)], F32)], col(214, 146, 90), width=1.8, alpha=0.75)
        c.lines([np.array([(sx0 + 30, sy + 18), (SR - 26, sy + 18)], F32)], col(16, 8, 12), width=3.0, alpha=0.7)
        c.dab(1790, sy + 40, 150, col(6, 2, 6), alpha=0.35, ry=26, hard=0.1)
    c.dab(1780, 600, 300, col(255, 186, 120), alpha=0.5, mode='light', gain=0.4, gauss=True, clip=back)
    # 아래 문짝
    R.wood(c, c.rect(sx0 + 30, 740, SR - 26, 936), (70, 44, 38), math.pi / 2, size=(80, 9), grain=16)
    for dx in (sx0 + 44, 1836):
        c.lines([np.array([(dx, 760), (dx + 136, 760), (dx + 136, 916), (dx, 916), (dx, 760)], F32)], col(24, 12, 16), width=2.4, alpha=0.6)
        c.lines([np.array([(dx + 3, 763), (dx + 133, 763)], F32)], col(140, 90, 64), width=1.0, alpha=0.4)
    # 선반 오른쪽 옆판과 받침
    R.wood(c, c.rect(SR - 26, 0, SR, 936), (84, 52, 42), math.pi / 2, size=(90, 7), grain=14)
    c.lines([np.array([(SR - 26, 0), (SR - 26, 936)], F32)], col(20, 10, 14), width=3.0, alpha=0.6)
    c.lines([np.array([(SR, 0), (SR, 936)], F32)], col(150, 96, 62), width=2.0, alpha=0.6)
    c.dab(SR + 46, 520, 60, col(6, 3, 8), alpha=0.4, ry=520, hard=0.0)
    # ---- 오른쪽 벽: 솔가지 고리 장식
    wx, wy, wr = 2150, 360, 96
    c.dab(wx + 8, wy + 14, wr * 1.35, col(6, 3, 8), alpha=0.4, hard=0.1)
    wf = Fir(c, 0, 0, 10, 10, seed=41, k=1.05)
    for i in range(34):
        a0 = 2 * math.pi * i / 34 + wf.rng.normal(0, 0.05)
        rr = wr * (0.92 + 0.16 * wf.rng.random())
        bx, by = wx + rr * math.cos(a0), wy + rr * math.sin(a0)
        ta = a0 + math.pi / 2 + wf.rng.normal(0, 0.35)
        ln = 58 + 22 * wf.rng.random()
        tip = (bx + ln * math.cos(ta), by + ln * math.sin(ta))
        wf.bough((bx, by), (bx + 0.5 * ln * math.cos(ta - 0.25), by + 0.5 * ln * math.sin(ta - 0.25)), tip,
                 0.14, 0.55 + 0.3 * wf.rng.random(), lit_stem=True, shadow=0.3, mask=False)
    for (ba, bs) in ((0.4, 1.1), (1.9, 1.0), (3.3, 1.1), (4.6, 1.0), (5.6, 1.05)):
        wf.berries(wx + wr * math.cos(ba), wy + wr * math.sin(ba), bs)
    for i in range(14):
        ba = 2 * math.pi * (i + 0.5) / 14
        glow(c, wx + wr * 1.02 * math.cos(ba), wy + wr * 1.02 * math.sin(ba), 26, (255, 180, 84), 0.5, core=2.4)
    paint_bow(c, wx, wy + wr + 6, 44, 28, (182, 30, 40), tails=1.1, shadow=0.3)
    # ---- 오른쪽 바닥의 큰 랜턴
    R.wood(c, c.rect(SR, FLOOR - 22, RX, FLOOR + 2), (58, 36, 44), 0.0, size=(90, 6), grain=6)
    c.dab(2160, 760, 330, col(255, 190, 120), alpha=0.5, mode='light', gain=0.45, gauss=True)
    # ---- 마루
    fm = c.rect(LX, FLOOR, RX, H)
    vp = (960.0, 380.0)
    def floor_fn(X, Y):
        d = np.hypot((X - 960) / 880.0, (Y - 1010) / 230.0)
        return mixc(col(138, 82, 58), col(40, 24, 30), np.clip(d, 0, 1)[..., None])
    c.fill(fm, floor_fn, ang=lambda X, Y: np.arctan2(Y - vp[1], X - vp[0]), size=(96, 10), density=2.0, alpha=0.65, jitter=5, ang_jit=0.05)
    for xb in range(-2600, 4600, 150):
        t = (H - FLOOR) / (H - vp[1]); xt = xb + (vp[0] - xb) * t
        c.lines([np.array([(xb, H), (xt, FLOOR)], F32)], col(14, 8, 14), width=2.2, alpha=0.5)
        c.lines([np.array([(xb + 4, H), (xt + 2, FLOOR)], F32)], col(150, 96, 70), width=1.0, alpha=0.22)
    R.wood(c, c.rect(520, FLOOR - 22, sx0, FLOOR + 2), (58, 36, 44), 0.0, size=(90, 6), grain=14)
    c.lines([np.array([(520, FLOOR - 22), (sx0, FLOOR - 22)], F32)], col(120, 78, 84), width=1.4, alpha=0.5)
    c.lines([np.array([(LX, FLOOR + 2), (RX, FLOOR + 2)], F32)], col(10, 6, 10), width=3.0, alpha=0.6)
    c.dab(2170, 1000, 200, col(6, 3, 8), alpha=0.5, ry=30, hard=0.1)
    R.lantern(c, 2170, 1004, 128, 178)
    c.dab(2170, 1000, 330, col(255, 176, 110), alpha=0.5, mode='light', gain=0.7, gauss=True, ry=90, clip=fm)
    # 마루에 비친 따뜻한 빛
    for (lx, lr, la) in ((960, 620, 0.5), (110, 300, 0.45), (1760, 260, 0.35)):
        c.dab(lx, 960, lr, col(255, 176, 110), alpha=la, mode='light', gain=0.8, gauss=True, ry=110, clip=fm)
    for i in range(60):
        px = rng.uniform(300, 1640); py = rng.uniform(FLOOR + 8, H - 6)
        a = math.atan2(py - vp[1], px - vp[0])
        c.stroke(px, py, a, rng.uniform(50, 130), rng.uniform(2, 5), col(190, 120, 84), alpha=rng.uniform(0.08, 0.2), bristle=0.5, dry=0.5, clip=fm)
    # ---- 깔개
    paint_rug(c, ax, 1000, 616, 60)
    # ---- 왼쪽: 랜턴, 초, 솔가지, 담요
    R.lantern(c, 96, 714, 96, 128)
    c.dab(110, 650, 360, col(255, 190, 120), alpha=0.5, mode='light', gain=0.55, gauss=True)
    R.pillar_candle(c, 204, 712, 46, 74)
    R.votive(c, 268, 712, 36, 40)
    helper = Fir(c, 0, 0, 10, 10, seed=21)
    hr = helper.rng
    for i in range(13):
        t = i / 12.0
        bx = -20 + 380 * t; by = 742 + 34 * math.sin(t * 2.6) + 10 * t
        a = 0.25 + hr.normal(0, 0.5)
        L = 70 + 30 * hr.random()
        tip = (bx + L * math.cos(a), by + L * math.sin(a))
        ctrl = (bx + 0.5 * L * math.cos(a - 0.2), by + 0.5 * L * math.sin(a - 0.2))
        helper.bough((bx, by), ctrl, tip, 0.18, 0.62 + 0.25 * hr.random(), lit_stem=True, shadow=0.35, mask=False)
    for (bx, by) in ((40, 760), (130, 778), (232, 770), (318, 786)):
        helper.berries(bx, by, 1.15)
    # 담요 덮인 소파 팔걸이
    arm = smooth([(LX - 60, 838), (-150, 826), (50, 812), (150, 800), (238, 826), (296, 890), (322, 990), (334, 1100), (LX - 60, 1100)], n=8, closed=True)
    am = c.poly(arm)
    def blanket_fn(X, Y):
        lit = np.exp(-(((X - 120) ** 2 + (Y - 800) ** 2) / (2 * 150.0 ** 2)))
        sh = 0.50 + 0.85 * lit - 0.26 * np.clip((Y - 900) / 200.0, 0, 1) - 0.22 * np.clip((X - 200) / 130.0, 0, 1)
        return col(122, 28, 38) * sh[..., None]
    c.fill(am, blanket_fn, ang=lambda X, Y: 0.9 + (X - 150) / 500.0, size=(44, 9), density=2.2, alpha=0.8, jitter=7)
    for i in range(-18, 22):
        off = i * 46
        p = bez2((-60 + off, 760), (40 + off, 900), (10 + off, 1110), 14)
        c.lines([p], col(48, 8, 18), width=15, alpha=0.5, clip=am)
        c.lines([p + np.array([23, 0], F32)], col(190, 60, 60), width=6, alpha=0.4, clip=am)
        c.lines([p + np.array([9, 0], F32)], col(232, 204, 166), width=1.5, alpha=0.6, clip=am)
    for i in range(0, 12):
        yy = 790 + i * 40
        p = bez2((LX - 60, yy + 44), (60, yy - 14), (380, yy + 60), 20)
        c.lines([p], col(48, 8, 18), width=15, alpha=0.5, clip=am)
        c.lines([p + np.array([0, 21], F32)], col(190, 60, 60), width=6, alpha=0.4, clip=am)
        c.lines([p + np.array([0, 9], F32)], col(232, 204, 166), width=1.5, alpha=0.6, clip=am)
    c.dab(130, 812, 170, col(255, 196, 120), alpha=0.5, mode='light', gain=0.6, gauss=True, clip=am)
    for (fx0, fy0, fx1, fy1, fx2, fy2, wd) in ((170, 820, 230, 930, 240, 1090, 34), (60, 1010, 150, 1040, 300, 1010, 30), (250, 860, 290, 960, 300, 1080, 22)):
        fold = bez2((fx0, fy0), (fx1, fy1), (fx2, fy2), 20)
        c.curve(fold, wd, col(20, 2, 10), alpha=0.5, clip=am, feather=8)
        c.curve(fold - np.array([wd * 0.8, 4], F32), wd * 0.5, col(255, 160, 136), alpha=0.2, clip=am, feather=6)
    c.lines([smooth([(50, 812), (150, 800), (238, 826), (296, 890)], n=10)], col(255, 170, 130), width=2.2, alpha=0.5)
    edge = smooth([(238, 826), (296, 890), (322, 990), (334, 1100)], n=14)
    for p in edge[::1]:
        for q in range(2):
            ox = hr.uniform(-2, 2)
            c.lines([np.array([(p[0] + ox, p[1]), (p[0] + ox + hr.uniform(7, 15), p[1] + hr.uniform(8, 16))], F32)],
                    col(228, 208, 178) * hr.uniform(0.7, 1.0), width=1.6, alpha=0.9)
    # 뜨개 쿠션
    pil = smooth([(-150, 900), (-70, 858), (60, 846), (128, 880), (116, 990), (40, 1030), (-90, 1034), (-158, 980)], n=8, closed=True)
    pm = c.poly(pil)
    c.dab(70, 960, 130, col(10, 2, 8), alpha=0.55, ry=110, hard=0.05, clip=am)
    def pillow_fn(X, Y):
        d = np.hypot((X + 10) / 150.0, (Y - 938) / 105.0)
        lit = np.exp(-(((X - 62) ** 2 + (Y - 892) ** 2) / (2 * 80.0 ** 2)))
        sh = 0.46 + 0.62 * lit + 0.12 * (1 - np.clip(d, 0, 1))
        return mixc(col(150, 118, 100), col(250, 240, 222), np.clip(sh, 0, 1)[..., None])
    c.fill(pm, pillow_fn, ang=1.3, size=(15, 6), density=2.8, alpha=0.8, jitter=6)
    # 꽈배기 뜨개 결
    for ix in range(-7, 9):
        bx = -34 + ix * 19
        for iy in range(26):
            py = 846 + iy * 7.4
            px = bx + 3.2 * math.sin(iy * 0.9) + (py - 930) * 0.05
            lean = 1 if (iy % 2 == 0) else -1
            c.lines([np.array([(px - 5 * lean, py - 3), (px + 5 * lean, py + 4)], F32)], col(126, 98, 84), width=2.6, alpha=0.36, clip=pm)
            c.lines([np.array([(px - 5 * lean, py - 4.6), (px + 5 * lean, py + 2.4)], F32)], col(255, 250, 240), width=1.5, alpha=0.5, clip=pm)
        c.lines([np.array([(bx + 9.5, 846), (bx + 9.5 + 9, 1040)], F32)], col(110, 84, 74), width=1.6, alpha=0.3, clip=pm)
    for (dx, dy, rr, aa) in ((122, 950, 46, 0.5), (60, 1026, 70, 0.5), (-130, 960, 50, 0.45), (110, 870, 30, 0.25)):
        c.dab(dx, dy, rr, col(96, 60, 56), alpha=aa, ry=rr * 1.3, hard=0.0, clip=pm)
    c.dab(52, 890, 70, col(255, 236, 200), alpha=0.35, mode='screen', gauss=True, clip=pm)
    c.lines([smooth([(-70, 858), (60, 846), (128, 880)], n=8)], col(255, 236, 200), width=2.0, alpha=0.6)
    # ---- 나무
    TOP, BOTTOM, HW = 166, 868, 533
    c.dab(ax, 992, 130, col(6, 3, 6), alpha=0.6, ry=22, hard=0.1)
    paint_trunk(c, ax, 800, 992, 34, 52)
    f = Fir(c, ax, TOP, BOTTOM, HW, power=0.8, seed=3, k=1.0)
    f.lights.add(ax, 120, 110, 0.55)
    paint_tree(c, f)
    # 나무 아래 그늘과 바닥에 번지는 빛
    c.dab(ax, 1000, 520, col(255, 190, 110), alpha=0.5, mode='light', gain=0.35, gauss=True, ry=90)
    # ---- 선물
    gifts = {}
    gifts['bundle'] = paint_gift(c, 572, 930, 176, 108, 64, (170, 34, 40), (238, 190, 100), bowc=(240, 196, 104), side=1.0, bow_scale=1.1)
    paint_gift(c, 500, 976, 84, 64, 36, (52, 86, 62), (232, 188, 104), bowc=(236, 190, 100), side=1.0)
    paint_gift(c, 744, 966, 118, 80, 44, (240, 224, 198), (178, 36, 44), bowc=(186, 40, 46), pattern='dots', pat_col=(222, 176, 96), side=1.0)
    paint_gift(c, 1226, 922, 150, 116, 56, (238, 222, 194), (182, 40, 46), bowc=(190, 42, 48), pattern='trees', pat_col=(66, 112, 72), side=-1.0, bow_scale=1.05)
    paint_gift(c, 1080, 950, 142, 86, 50, (58, 92, 66), (236, 190, 102), bowc=(240, 196, 104), side=-1.0)
    paint_gift(c, 1150, 994, 124, 54, 40, (150, 34, 42), (236, 190, 102), bowc=(240, 196, 104), pattern='plaid', pat_col=(70, 12, 22), side=-1.0, bow_scale=0.9)
    # ---- 별과 리본
    star = paint_star(c, ax, 114, 76)
    paint_bow(c, ax, 196, 60, 38, (182, 30, 40), tails=1.0)
    # ---- 덩굴
    R.ivy(c, [(1700, -10), (1668, 90), (1700, 190), (1656, 290), (1690, 380), (1650, 470), (1668, 540)], n=26, seed=5, lights=5)
    R.ivy(c, [(1790, -10), (1810, 50), (1770, 110), (1800, 150)], n=9, seed=7, lights=1, size=(14, 24))
    # 마무리: 따뜻한 빛을 엷게 덧바른다
    for (gx, gy, gr, ga) in ((110, 640, 520, 0.10), (1770, 560, 460, 0.08), (960, 600, 760, 0.07)):
        c.dab(gx, gy, gr, col(255, 170, 90), alpha=ga, mode='screen', gauss=True)
    vignette(c, 0.34)
    meta = dict(kind='wide-night', size=[W, H], axis=ax, top=TOP, bottom=BOTTOM, half=HW, power=0.8, star=star, bow=196, bow_tail=bow_tail(196, 38),
                gift=gifts['bundle'], bulbs=[[round(x, 1), round(y, 1)] for (x, y, r) in f.bulbs])
    return c, f, meta


def phone_night(ss=1.0, seed=6):
    W, H = 1080, 1960
    # 화면 비율이 달라도 그림이 무대를 덮도록 바깥 여백을 더 그린다.
    c = Canvas(W, H, ss=ss, seed=seed, bleed=PHONE_BLEED)
    L, T, R, B = c.L, c.T, c.R, c.B
    rng = c.rng
    ax = 540
    FLOOR = 1650
    # ---- 벽
    def wall_fn(X, Y):
        d = np.hypot((X - 540) / 760.0, (Y - 820) / 1100.0)
        base = mixc(col(52, 40, 76), col(22, 18, 40), np.clip(d, 0, 1)[..., None])
        g1 = np.exp(-(((X - 140) ** 2 + (Y - 760) ** 2) / (2 * 320.0 ** 2)))[..., None] * col(84, 42, 12)
        return base + g1
    c.fill(c.rect(L, T, R, FLOOR + 4), wall_fn, ang=lambda X, Y: 0.5 + 0.4 * np.sin(X / 300.0) + 0.3 * np.cos(Y / 260.0),
           size=(90, 28), density=1.8, alpha=0.5, jitter=3, hue_jit=1.5)
    c.dab(ax, 900, 620, col(150, 92, 112), alpha=0.26, mode='screen', gauss=True, ry=900)
    # ---- 창(오른쪽)
    gx0, gy0, gx1, gy1 = 668, 330, 1048, 1010
    Rm.window(c, gx0, gy0, gx1, gy1, moon=(0.30, 0.16), seed=8)
    Rm.window_frame(c, gx0, gy0, gx1, gy1, t=26, cols=2, rows=3)
    Rm.wood(c, c.poly([(600, 1036), (R, 1036), (R, 1062), (590, 1062)]), (126, 80, 56), 0.0, size=(80, 6), grain=8)
    Rm.wood(c, c.rect(600, 1062, R, FLOOR + 2), (78, 48, 42), math.pi / 2, size=(80, 9), grain=20)
    for bx in range(640, int(R), 90):
        c.lines([np.array([(bx, 1066), (bx, FLOOR)], F32)], col(26, 14, 18), width=2.4, alpha=0.6)
    # ---- 커튼(왼쪽)
    Rm.curtain(c, L - 10, 150, 270, 790, folds=5, light=(150, 760), taper=100)
    # ---- 왼쪽 탁자, 책, 랜턴
    Rm.wood(c, c.rect(L - 10, 872, 290, FLOOR + 2), (74, 46, 40), math.pi / 2, size=(90, 9),
           lit=lambda X, Y: 0.7 + 0.5 * np.exp(-((Y - 880) ** 2) / (2 * 160.0 ** 2)), grain=16)
    Rm.wood(c, c.poly([(L - 10, 846), (286, 846), (300, 874), (L - 10, 874)]), (140, 88, 58), 0.0, size=(80, 6),
           lit=lambda X, Y: 0.7 + 0.6 * np.exp(-((X - 140) ** 2) / (2 * 150.0 ** 2)), grain=8)
    c.lines([np.array([(L - 10, 874), (300, 874)], F32)], col(20, 10, 14), width=3.0, alpha=0.7)
    for (bx0, bx1, by0, by1, bc) in ((44, 246, 814, 846, (122, 34, 44)), (58, 232, 784, 814, (214, 196, 168))):
        bm = c.rect(bx0, by0, bx1, by1)
        c.fill(bm, lambda X, Y, bc=bc, by0=by0, by1=by1: col(bc) * (1.05 - 0.4 * np.clip((Y - by0) / (by1 - by0), 0, 1))[..., None],
               ang=0.0, size=(60, 6), density=2.4, alpha=0.85, jitter=5, ang_jit=0.04)
        c.lines([np.array([(bx0 + 14, by0), (bx0 + 14, by1)], F32), np.array([(bx0 + 22, by0), (bx0 + 22, by1)], F32)],
                col(220, 176, 100), width=1.6, alpha=0.75)
        c.lines([np.array([(bx0, by0), (bx1, by0)], F32)], col(255, 230, 190), width=1.4, alpha=0.5)
    Rm.lantern(c, 146, 786, 104, 140)
    c.dab(150, 720, 380, col(255, 190, 120), alpha=0.5, mode='light', gain=0.5, gauss=True)
    helper = Fir(c, 0, 0, 10, 10, seed=31, k=1.5)
    hr = helper.rng
    # 랜턴 위 호랑가시 가지
    for (bx, by, a, ln) in ((20, 560, 0.2, 120), (30, 600, 0.9, 110), (10, 520, -0.5, 100)):
        tip = (bx + ln * math.cos(a), by + ln * math.sin(a))
        helper.bough((bx, by), (bx + 0.5 * ln * math.cos(a - 0.2), by + 0.5 * ln * math.sin(a - 0.2)), tip, 0.2, 0.75, lit_stem=True, shadow=0.3, mask=False)
    for (bx, by) in ((70, 572), (112, 628), (48, 640)):
        helper.berries(bx, by, 1.3)
    # ---- 마루
    fm = c.rect(L, FLOOR, R, B)
    vp = (540.0, 900.0)
    def floor_fn(X, Y):
        d = np.hypot((X - 540) / 620.0, (Y - 1830) / 300.0)
        return mixc(col(140, 84, 58), col(48, 29, 32), np.clip(d, 0, 1)[..., None])
    c.fill(fm, floor_fn, ang=lambda X, Y: np.arctan2(Y - vp[1], X - vp[0]), size=(110, 12), density=2.0, alpha=0.65, jitter=5, ang_jit=0.05)
    for xb in range(-1800, 2900, 190):
        t = (B - FLOOR) / (B - vp[1]); xt = xb + (vp[0] - xb) * t
        c.lines([np.array([(xb, B), (xt, FLOOR)], F32)], col(14, 8, 14), width=2.6, alpha=0.5)
        c.lines([np.array([(xb + 5, B), (xt + 2.5, FLOOR)], F32)], col(150, 96, 70), width=1.2, alpha=0.22)
    c.lines([np.array([(L, FLOOR + 2), (R, FLOOR + 2)], F32)], col(10, 6, 10), width=3.4, alpha=0.6)
    c.dab(540, 1840, 560, col(255, 176, 110), alpha=0.5, mode='light', gain=0.8, gauss=True, ry=140, clip=fm)
    # ---- 깔개
    paint_rug(c, ax, 1852, 506, 74, thick=16)
    # ---- 나무
    TOP, BOTTOM, HW = 250, 1660, 510
    c.dab(ax, 1848, 150, col(6, 3, 6), alpha=0.6, ry=28, hard=0.1)
    paint_trunk(c, ax, 1580, 1848, 44, 64)
    f = Fir(c, ax, TOP, BOTTOM, HW, power=0.5, seed=4, k=1.7)
    f.lights.add(ax, 170, 150, 0.55)
    f.plan_garland(passes=7, start=0.10, end=0.94, sag=0.016, spacing=21.0)
    paint_tree(c, f, plan=False)
    # ---- 선물
    gifts = {}
    paint_gift(c, 70, 1740, 232, 130, 90, (240, 224, 198), (178, 36, 44), bowc=(186, 40, 46), pattern='stars', pat_col=(222, 176, 96), side=1.0)
    paint_gift(c, 232, 1794, 208, 96, 70, (52, 86, 62), (236, 190, 102), bowc=(240, 196, 104), pattern='trees', pat_col=(226, 214, 180), side=1.0)
    paint_gift(c, 764, 1738, 226, 132, 90, (150, 34, 42), (236, 190, 102), bowc=(240, 196, 104), pattern='plaid', pat_col=(34, 70, 46), side=-1.0)
    gifts['bundle'] = paint_gift(c, 634, 1786, 232, 104, 80, (172, 34, 40), (244, 226, 190), bowc=(246, 230, 196), pattern='dots', pat_col=(250, 236, 210), side=-1.0)
    # ---- 별과 리본
    star = paint_star(c, ax, 166, 108)
    paint_bow(c, ax, 290, 86, 54, (182, 30, 40), tails=1.0)
    # ---- 앞쪽: 뜨개 담요와 흐린 불빛
    bl = smooth([(L - 40, 1876), (90, 1850), (230, 1884), (330, 1940), (370, B + 40), (L - 40, B + 40)], n=8, closed=True)
    bm = c.poly(bl, feather=2.0)
    c.dab(150, 1960, 230, col(6, 2, 6), alpha=0.36, ry=70, hard=0.05)
    def knit_fn(X, Y):
        lit = np.exp(-(((X - 130) ** 2 + (Y - 1870) ** 2) / (2 * 180.0 ** 2)))
        return col(150, 30, 40) * (0.52 + 0.75 * lit)[..., None]
    c.fill(bm, knit_fn, ang=0.5, size=(40, 10), density=2.4, alpha=0.8, jitter=8)
    for iy in range(24):
        for ix in range(46):
            px = L - 40 + ix * 14 + (7 if iy % 2 else 0); py = 1826 + iy * 13 + ix * 2.0
            c.lines([np.array([(px - 5, py - 4), (px, py + 4), (px + 5, py - 4)], F32)], col(78, 10, 20), width=2.2, alpha=0.5, clip=bm)
            c.lines([np.array([(px - 5, py - 6), (px, py + 2), (px + 5, py - 6)], F32)], col(232, 96, 90), width=1.2, alpha=0.4, clip=bm)
    for t in np.linspace(0, 1, 46):
        px = L - 30 + 440 * t; py = 1908 + 48 * t + 9 * math.sin(t * 9)
        c.dab(px, py, 11, col(244, 230, 210), alpha=0.9, hard=0.4, clip=bm)
        c.dab(px - 1, py - 2, 6, col(255, 250, 240), alpha=0.7, hard=0.3, clip=bm)
    for (bx, by, br, ba) in ((980, 1850, 120, 0.5), (1040, 1740, 70, 0.4), (900, 1930, 60, 0.36), (1010, 1930, 46, 0.4), (930, 1800, 40, 0.3)):
        c.dab(bx, by, br, col(255, 176, 84), alpha=ba * 0.6, mode='screen', gauss=True)
        c.dab(bx, by, br * 0.5, col(255, 214, 140), alpha=ba, mode='screen', hard=0.3)
    for (gx, gy, gr, ga) in ((150, 760, 560, 0.10), (540, 1000, 900, 0.06)):
        c.dab(gx, gy, gr, col(255, 170, 90), alpha=ga, mode='screen', gauss=True)
    vignette(c, 0.30)
    meta = dict(kind='phone-night', size=[W, H], axis=ax, top=TOP, bottom=BOTTOM, half=HW, power=0.5, star=star, bow=290, bow_tail=bow_tail(290, 54),
                gift=gifts['bundle'], bulbs=[[round(x, 1), round(y, 1)] for (x, y, r) in f.bulbs])
    return c, f, meta


def wide_garden(ss=1.0, seed=7):
    W, H = 1920, 1080
    c = Canvas(W, H, ss=ss, seed=seed, bleed=WIDE_BLEED)
    LX, RX = c.L, c.R
    rng = c.rng
    ax = 960
    G.backdrop(c, W, H, 760, sun=(0.5, 0.10))
    G.hedge(c, LX, RX, 470, 640, seed=3)
    G.fence(c, LX - 10, RX + 10, 548, 770, step=48, pw=31)
    G.hedge(c, LX, 420, 700, 800, seed=4, dark=(110, 160, 92), light=(176, 208, 126))
    G.hedge(c, 1500, RX, 700, 800, seed=5, dark=(110, 160, 92), light=(176, 208, 126))
    # 기둥과 꽃 덩굴
    G.post(c, 150, 44, -10, 880)
    G.post(c, 1726, 44, -10, 880)
    G.flower_vine(c, [(172, 900), (140, 760), (190, 620), (150, 470), (196, 320), (160, 170), (230, 60), (420, 30)], n=44, flowers=16, seed=11)
    G.flower_vine(c, [(1748, 900), (1784, 760), (1736, 610), (1780, 460), (1730, 310), (1768, 170), (1690, 70), (1500, 30)], n=44, flowers=16, seed=12)
    G.flower_vine(c, [(-10, 60), (120, 110), (240, 70), (360, 130), (470, 90)], n=22, flowers=9, seed=13, leaf_size=(18, 34))
    G.flower_vine(c, [(1930, 60), (1800, 110), (1680, 70), (1560, 130), (1450, 90)], n=22, flowers=9, seed=14, leaf_size=(18, 34))
    G.flower_vine(c, [(LX - 10, 150), (-250, 70), (-130, 140), (-10, 60)], n=20, flowers=8, seed=15, leaf_size=(18, 34))
    G.flower_vine(c, [(RX + 10, 150), (2170, 70), (2050, 140), (1930, 60)], n=20, flowers=8, seed=16, leaf_size=(18, 34))
    G.hydrangea(c, -210, 790, 104, heads=5, seed=6)
    G.hydrangea(c, 2130, 790, 104, heads=5, seed=7)
    G.hydrangea(c, 300, 760, 96, heads=5, seed=2)
    G.hydrangea(c, 96, 850, 84, heads=4, seed=3)
    G.hydrangea(c, 1640, 760, 96, heads=5, seed=4)
    G.hydrangea(c, 1836, 850, 84, heads=4, seed=5)
    G.grass(c, LX, RX, 790, H, n=3300, seed=4)
    G.patio(c, ax, 1002, 640, 66)
    # 나무
    TOP, BOTTOM, HW = 166, 868, 533
    c.dab(ax, 994, 150, col(70, 96, 60), alpha=0.5, ry=22, hard=0.1)
    paint_trunk(c, ax, 800, 992, 34, 52, lit=(1.12, 1.14, 1.12))
    c.dab(ax, 560, 600, col(255, 252, 220), alpha=0.25, mode='screen', gauss=True, ry=480)
    f = Fir(c, ax, TOP, BOTTOM, HW, power=0.8, pal=GARDEN, seed=3, k=1.0)
    f.lights.add(ax, 120, 110, 0.4)
    paint_tree_garden(c, f)
    # 선물(밤 그림과 같은 자리)
    gifts = {}
    gifts['bundle'] = paint_gift(c, 572, 930, 176, 108, 64, (246, 236, 214), (128, 156, 100), bowc=(134, 160, 104), side=1.0, day=True, bow_scale=1.1)
    paint_gift(c, 500, 976, 84, 64, 36, (240, 196, 186), (250, 240, 220), bowc=(252, 242, 222), side=1.0, day=True)
    paint_gift(c, 744, 966, 118, 80, 44, (158, 184, 128), (250, 240, 216), bowc=(252, 242, 220), pattern='dots', pat_col=(250, 244, 226), side=1.0, day=True)
    paint_gift(c, 1226, 922, 150, 116, 56, (248, 238, 214), (236, 204, 132), bowc=(240, 210, 140), pattern='stars', pat_col=(232, 204, 140), side=-1.0, day=True, bow_scale=1.05)
    paint_gift(c, 1080, 950, 142, 86, 50, (150, 178, 122), (250, 240, 216), bowc=(252, 242, 220), side=-1.0, day=True)
    paint_gift(c, 1150, 994, 124, 54, 40, (240, 198, 188), (250, 240, 220), bowc=(252, 242, 222), side=-1.0, day=True, bow_scale=0.9)
    star = paint_star(c, ax, 114, 76, glow_col=(255, 244, 190), glow_a=0.8)
    paint_bow(c, ax, 196, 60, 38, (248, 234, 204), tails=1.0, shadow=0.25)
    # 앞쪽 들꽃
    for i, (dx, dy, dr) in enumerate(((70, 960, 34), (160, 1010, 40), (250, 968, 28), (40, 1044, 30), (330, 1030, 26), (1700, 1020, 26),
                                     (-150, 984, 36), (-270, 1034, 30), (-60, 1040, 26), (2060, 1004, 32), (2200, 1040, 28))):
        G.daisy(c, dx, dy, dr, seed=i)
    for i in range(22):
        G.lavender(c, 1610 + i * 20 + rng.uniform(-6, 6), 1090, rng.uniform(110, 190), seed=20 + i, lean=rng.uniform(-0.12, 0.12))
    for i in range(7):
        G.lavender(c, 380 + i * 18 + rng.uniform(-6, 6), 1092, rng.uniform(80, 130), seed=50 + i, lean=rng.uniform(-0.12, 0.12))
    G.grass(c, LX, 520, 1010, H + 10, n=420, seed=8, long=40)
    G.grass(c, 1420, RX, 1010, H + 10, n=420, seed=9, long=40)
    meta = dict(kind='wide-garden', size=[W, H], axis=ax, top=TOP, bottom=BOTTOM, half=HW, power=0.8, star=star, bow=196, bow_tail=bow_tail(196, 38),
                gift=gifts['bundle'], bulbs=[[round(x, 1), round(y, 1)] for (x, y, r) in f.bulbs])
    return c, f, meta


def phone_garden(ss=1.0, seed=8):
    W, H = 1080, 1960
    c = Canvas(W, H, ss=ss, seed=seed, bleed=PHONE_BLEED)
    L, T, R, B = c.L, c.T, c.R, c.B
    rng = c.rng
    ax = 540
    G.backdrop(c, W, H, 1500, sun=(0.5, 0.09), seed=5)
    G.hedge(c, L, R, 760, 980, seed=3)
    G.fence(c, L - 10, R + 10, 900, 1180, step=62, pw=40)
    # 아치
    G.post(c, 22, 52, 420, 1700)
    G.post(c, 1006, 52, 420, 1700)
    G.arch(c, 22, 1006, 430, 330, 52)
    G.flower_vine(c, [(48, 1700), (10, 1480), (70, 1260), (20, 1040), (76, 820), (30, 620), (90, 440), (210, 250), (420, 150), (540, 120)], n=64, flowers=24, seed=21, leaf_size=(22, 42), fr=(15, 24))
    G.flower_vine(c, [(1032, 1700), (1070, 1480), (1010, 1260), (1060, 1040), (1004, 820), (1050, 620), (990, 440), (870, 250), (660, 150), (540, 120)], n=64, flowers=24, seed=22, leaf_size=(22, 42), fr=(15, 24))
    G.hydrangea(c, 60, 1330, 110, heads=5, seed=2)
    G.hydrangea(c, 1020, 1300, 110, heads=5, seed=4)
    G.grass(c, L, R, 1530, B, n=2600, seed=4, long=30)
    G.patio(c, ax, 1850, 520, 96)
    TOP, BOTTOM, HW = 250, 1660, 510
    c.dab(ax, 1850, 170, col(70, 96, 60), alpha=0.5, ry=30, hard=0.1)
    paint_trunk(c, ax, 1580, 1848, 44, 64, lit=(1.12, 1.14, 1.12))
    c.dab(ax, 900, 640, col(255, 252, 220), alpha=0.22, mode='screen', gauss=True, ry=900)
    f = Fir(c, ax, TOP, BOTTOM, HW, power=0.5, pal=GARDEN, seed=4, k=1.7)
    f.lights.add(ax, 170, 150, 0.4)
    f.plan_garland(passes=7, start=0.10, end=0.94, sag=0.016, spacing=21.0)
    paint_tree_garden(c, f, plan=False)
    gifts = {}
    paint_gift(c, 70, 1740, 232, 130, 90, (248, 238, 214), (128, 156, 100), bowc=(134, 160, 104), side=1.0, day=True)
    paint_gift(c, 232, 1794, 208, 96, 70, (240, 198, 188), (250, 240, 220), bowc=(252, 242, 222), side=1.0, day=True)
    paint_gift(c, 764, 1738, 226, 132, 90, (248, 238, 214), (236, 204, 132), bowc=(240, 210, 140), pattern='stars', pat_col=(232, 204, 140), side=-1.0, day=True)
    gifts['bundle'] = paint_gift(c, 634, 1786, 232, 104, 80, (150, 178, 122), (250, 240, 216), bowc=(252, 242, 220), pattern='dots', pat_col=(250, 244, 226), side=-1.0, day=True)
    star = paint_star(c, ax, 166, 108, glow_col=(255, 244, 190), glow_a=0.8)
    paint_bow(c, ax, 290, 86, 54, (248, 234, 204), tails=1.0, shadow=0.25)
    for i, (dx, dy, dr) in enumerate(((52, 1896, 34), (150, 1926, 40), (300, 1934, 30))):
        G.daisy(c, dx, dy, dr, seed=i, stem=120)
    for i in range(14):
        G.lavender(c, 800 + i * 21 + rng.uniform(-6, 6), B + 15, rng.uniform(170, 280), seed=20 + i, lean=rng.uniform(-0.12, 0.12))
    G.grass(c, L, 420, 1880, B + 10, n=260, seed=8, long=50)
    G.grass(c, 700, R, 1900, B + 10, n=260, seed=9, long=50)
    meta = dict(kind='phone-garden', size=[W, H], axis=ax, top=TOP, bottom=BOTTOM, half=HW, power=0.5, star=star, bow=290, bow_tail=bow_tail(290, 54),
                gift=gifts['bundle'], bulbs=[[round(x, 1), round(y, 1)] for (x, y, r) in f.bulbs])
    return c, f, meta


SCENES = {'wide-night': wide_night, 'phone-night': phone_night, 'wide-garden': wide_garden, 'phone-garden': phone_garden}

if __name__ == '__main__':
    kind = sys.argv[1] if len(sys.argv) > 1 else 'wide-night'
    ss = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
    out = sys.argv[3] if len(sys.argv) > 3 else os.path.join(os.getcwd(), 'xmas-plates-out')
    os.makedirs(out, exist_ok=True)
    t0 = time.time()
    c, f, meta = SCENES[kind](ss)
    meta['strokes'] = int(c.n); meta['needles'] = int(f.needles); meta['seconds'] = round(time.time() - t0, 1); meta['ss'] = ss
    c.save(os.path.join(out, kind + '.png'))
    meta['size'] = [c.FW, c.FH]; meta['origin'] = [c.ox, c.oy]
    cv2.imwrite(os.path.join(out, kind + '.mask.png'), cv2.resize(f.mask, (c.FW, c.FH), interpolation=cv2.INTER_AREA))
    with open(os.path.join(out, kind + '.json'), 'w', encoding='utf-8') as fp:
        json.dump(meta, fp, ensure_ascii=False, indent=1)
    print(kind, 'strokes', c.n, 'needles', f.needles, 'sec', meta['seconds'])
