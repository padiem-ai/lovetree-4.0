# -*- coding: utf-8 -*-
"""그린 굵은 나무 그림을 WebP로 줄이고, 그림 속 자리(뿌리의 첫 순간 자리, 가지가 갈라지는 곳, 굵은 가지, 전구)를 좌표로 적는다.
쓰기: python export.py <그림 폴더> <WebP 폴더> <자료 모듈 경로>"""
import sys, os, json, io
import numpy as np
from PIL import Image

SIZES = ['wide', 'phone']
LIMIT_KB = 380


def main(src, webp_dir, module_path):
    os.makedirs(webp_dir, exist_ok=True)
    data = {}
    report = []
    for size in SIZES:
        entry = None
        for theme in ('night', 'garden'):
            kind = size + '-' + theme
            meta = json.load(open(os.path.join(src, kind + '.json'), encoding='utf-8'))
            im = Image.open(os.path.join(src, kind + '.png')).convert('RGB')
            name = 'tree-plate-' + kind + '.webp'
            q = 86
            while True:
                buf = io.BytesIO()
                im.save(buf, 'WEBP', quality=q, method=6)
                if len(buf.getvalue()) <= LIMIT_KB * 1024 or q <= 50:
                    break
                q -= 3
            with open(os.path.join(webp_dir, name), 'wb') as fp:
                fp.write(buf.getvalue())
            # 주된 색: 가장 넓게 칠해진 색 무리의 평균
            arr = np.asarray(im, np.uint8).reshape(-1, 3)
            keys = (arr[:, 0] >> 5).astype(np.int32) * 64 + (arr[:, 1] >> 5).astype(np.int32) * 8 + (arr[:, 2] >> 5)
            top_bin = np.bincount(keys, minlength=512).argmax()
            avg = arr[keys == top_bin].astype(np.float32).mean(0)
            ox, oy = meta.get('origin', [0, 0])
            report.append(dict(kind=kind, file=name, px=list(im.size), kb=round(len(buf.getvalue()) / 1024, 1), quality=q,
                               strokes=meta['strokes'], leaves=meta['leaves'], flowers=meta['flowers'], seconds=meta['seconds']))
            r = meta['root']; cx, cy, rx, ry = meta['canopy']
            here = dict(width=im.size[0], height=im.size[1], axis=meta['axis'] + ox,
                        root=dict(x=round(r['x'] + ox, 1), y=round(r['y'] + oy, 1), w=r['w'], h=r['h']),
                        fork=[round(meta['fork'][0] + ox, 1), round(meta['fork'][1] + oy, 1)],
                        canopy=dict(cx=round(cx + ox, 1), cy=round(cy + oy, 1), rx=rx, ry=ry),
                        limbs=[[[round(x + ox, 1), round(y + oy, 1), w] for (x, y, w) in limb] for limb in meta['limbs']],
                        bulbs=[[round(x + ox, 1), round(y + oy, 1)] for (x, y) in meta['bulbs'][::3]])
            if entry is None:
                entry = dict(here, files={}, colors={})
            else:
                # 밤·정원은 같은 나무다: 자리가 다르면 그림을 잘못 그린 것이다
                for key in ('width', 'height', 'axis', 'root', 'fork', 'canopy', 'limbs'):
                    assert entry[key] == here[key], (size, key)
            entry['files'][theme] = '/v41/views/tree/' + name
            entry['colors'][theme] = '#%02x%02x%02x' % tuple(int(round(v)) for v in avg)
        data[size] = entry
    body = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    body = body.replace('},"phone"', '},\n  "phone"').replace('{"wide"', '{\n  "wide"')
    text = ('// #1903 굵은 나무 바탕 그림 자료. tools/tree-plates/export.py 가 그림에서 적어 만든다(손으로 고치지 않는다).\n'
            '// 좌표는 그림 픽셀. root 는 뿌리의 첫 순간 자리(가운데와 크기), fork 는 가지가 갈라지는 곳,\n'
            '// canopy 는 가지가 퍼지는 범위, limbs 는 굵은 가지의 길([가로, 세로, 굵기]), bulbs 는 전구 자리.\n'
            'export const TREE_PLATES = Object.freeze(' + body + ');\n')
    with open(module_path, 'w', encoding='utf-8', newline='\n') as fp:
        fp.write(text)
    with open(os.path.join(src, 'export-report.json'), 'w', encoding='utf-8') as fp:
        json.dump(report, fp, ensure_ascii=False, indent=1)
    for r in report:
        print(r)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3])
