# -*- coding: utf-8 -*-
"""그린 그림을 WebP로 줄이고, 그림 속 나무 윤곽·별 자리·선물 자리를 좌표로 뽑는다.
쓰기: python export.py <그림 폴더> <WebP 폴더> <자료 모듈 경로>"""
import sys, os, json, io
import numpy as np
import cv2
from PIL import Image

KINDS = [('wide', 0.75), ('phone', 420.0 / 1080.0)]
LIMIT_KB = 380


def outline_from_mask(mask, axis, n=26):
    """솔잎이 빈틈없이 덮인 안쪽 윤곽(좌우 중 좁은 쪽)을 위에서 아래로 잰다."""
    H, W = mask.shape
    cov = cv2.blur((mask > 100).astype(np.float32), (11, 11))
    solid = cov >= 0.55
    ax = int(round(axis))
    half = np.zeros(H, np.float32)
    for y in range(H):
        row = solid[y]
        if not row[ax]:
            continue
        left = ax
        while left > 0 and row[left - 1]:
            left -= 1
        right = ax
        while right < W - 1 and row[right + 1]:
            right += 1
        half[y] = min(ax - left, right - ax)
    ys = np.flatnonzero(half > 3)
    top = int(ys.min())
    peak = float(half.max())
    low = np.flatnonzero(half > peak * 0.55)
    bottom = int(low.max())
    # 삐죽 나온 가지 끝은 빼고, 가까운 줄들 가운데 좁은 편(아래에서 넷째 몫)의 폭을 쓴다
    win = max(3, int(H * 0.012))
    env = np.array([np.percentile(half[max(top, y - win):min(bottom, y + win) + 1], 25) for y in range(top, bottom + 1)], np.float32)
    pts = []
    for y in np.linspace(top, bottom, n):
        i = int(round(y)) - top
        pts.append([round(float(y), 1), round(float(env[min(len(env) - 1, max(0, i))]), 1)])
    # 아래로 갈수록 좁아지지 않게(꼭대기에서 밑으로 넓어지는 나무) 가장 아래 두 점만 예외
    for i in range(1, len(pts) - 2):
        pts[i][1] = max(pts[i][1], pts[i - 1][1] * 0.985)
    return top, bottom, pts


def main(src, webp_dir, module_path):
    os.makedirs(webp_dir, exist_ok=True)
    data = {}
    report = []
    for size, unit in KINDS:
        entry = None
        for theme in ('night', 'garden'):
            kind = size + '-' + theme
            meta = json.load(open(os.path.join(src, kind + '.json'), encoding='utf-8'))
            im = Image.open(os.path.join(src, kind + '.png')).convert('RGB')
            mask = cv2.imread(os.path.join(src, kind + '.mask.png'), cv2.IMREAD_GRAYSCALE)
            name = 'xmas-plate-' + kind + '.webp'
            q = 86
            while True:
                buf = io.BytesIO()
                im.save(buf, 'WEBP', quality=q, method=6)
                if len(buf.getvalue()) <= LIMIT_KB * 1024 or q <= 50:
                    break
                q -= 3
            with open(os.path.join(webp_dir, name), 'wb') as fp:
                fp.write(buf.getvalue())
            # 주된 색: 가장 넓게 칠해진 색 무리의 평균(전체 평균은 탁한 중간색이 되기 쉽다)
            arr = np.asarray(im, np.uint8).reshape(-1, 3)
            keys = (arr[:, 0] >> 5).astype(np.int32) * 64 + (arr[:, 1] >> 5).astype(np.int32) * 8 + (arr[:, 2] >> 5)
            top_bin = np.bincount(keys, minlength=512).argmax()
            avg = arr[keys == top_bin].astype(np.float32).mean(0)
            ox, oy = meta.get('origin', [0, 0])
            top, bottom, pts = outline_from_mask(mask, meta['axis'] + ox)
            report.append(dict(kind=kind, file=name, px=list(im.size), kb=round(len(buf.getvalue()) / 1024, 1), quality=q,
                               strokes=meta['strokes'], needles=meta['needles'], seconds=meta['seconds'],
                               outline_top=top, outline_bottom=bottom, outline_max=max(p[1] for p in pts)))
            if entry is None:
                st = meta['star']; g = meta['gift']
                entry = dict(width=im.size[0], height=im.size[1], unit=round(unit, 6), axis=meta['axis'] + ox,
                             star=dict(cx=st['cx'] + ox, cy=st['cy'] + oy, r=st['ro'], inner=round(st['ri'] / st['ro'], 4), photo=round(st['photo_scale'], 4)),
                             gift=dict(x=round(g['x'] + ox, 1), y=round(g['y'] + oy, 1), w=round(g['w'], 1), h=round(g['h'], 1)),
                             bow=meta['bow'] + oy, bowTail=round(meta['bow_tail'] + oy, 1),
                             outline=pts, bulbs=[[round(x + ox, 1), round(y + oy, 1)] for (x, y) in meta['bulbs'][::4]], files={}, colors={})
            else:
                # 밤·정원은 같은 나무다: 윤곽은 둘 중 좁은 쪽으로 맞춘다
                for a, b in zip(entry['outline'], pts):
                    a[1] = round(min(a[1], b[1]), 1)
            entry['files'][theme] = '/v41/views/tree/' + name
            entry['colors'][theme] = '#%02x%02x%02x' % tuple(int(round(v)) for v in avg)
        data[size] = entry
    body = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    body = body.replace('},"phone"', '},\n  "phone"').replace('{"wide"', '{\n  "wide"')
    text = ('// #1423 바탕 그림 자료. tools/xmas-plates/export.py 가 그림에서 재서 만든다(손으로 고치지 않는다).\n'
            '// 좌표는 그림 픽셀. unit 을 곱하면 화면 배치 단위가 된다. outline 은 [세로, 가운데에서 가장자리까지 폭], bow 는 리본 매듭 높이, bowTail 은 리본 꼬리 끝 높이.\n'
            'export const XMAS_PLATES = Object.freeze(' + body + ');\n')
    with open(module_path, 'w', encoding='utf-8', newline='\n') as fp:
        fp.write(text)
    with open(os.path.join(src, 'export-report.json'), 'w', encoding='utf-8') as fp:
        json.dump(report, fp, ensure_ascii=False, indent=1)
    for r in report:
        print(r)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3])
