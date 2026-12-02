// #1903: 굵은 나무 바탕 그림 네 장과 그림 속 자리 좌표. 아직 화면에는 쓰지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync, readFileSync, readdirSync } from 'node:fs';
import { TREE_PLATES } from '../public/v41/views/tree/tree-plates.mjs';

const text = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('#1903 굵은 나무 바탕 그림: 네 장이 있고 400KB 이하이며 밤·정원이 같은 나무다', () => {
  assert.deepEqual(Object.keys(TREE_PLATES).sort(), ['phone', 'wide']);
  for (const [kind, plate] of Object.entries(TREE_PLATES)) {
    assert.deepEqual(Object.keys(plate.files).sort(), ['garden', 'night'], kind);
    for (const [theme, file] of Object.entries(plate.files)) {
      assert.equal(file, '/v41/views/tree/tree-plate-' + kind + '-' + theme + '.webp', kind + ' ' + theme);
      const bytes = statSync(new URL('../public' + file, import.meta.url)).size;
      assert.ok(bytes > 20000 && bytes <= 400 * 1024, file + ' ' + bytes);
      assert.match(plate.colors[theme], /^#[0-9a-f]{6}$/, file + ' 바탕색');
    }
    // 밤은 어둡고 정원은 밝다(그림이 오기 전 바탕색으로 쓴다).
    const light = hex => parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);
    assert.ok(light(plate.colors.night) < 200 && light(plate.colors.garden) > 560, kind + ' 바탕색 밝기');
  }
  assert.ok(TREE_PLATES.wide.width > TREE_PLATES.wide.height * 2, '넓은 화면 그림은 가로로 길다');
  assert.ok(TREE_PLATES.phone.height > TREE_PLATES.phone.width * 1.5, '휴대폰 그림은 세로로 길다');
});

test('#1903 그림 속 자리: 뿌리의 첫 순간 자리, 갈라지는 곳, 넓게 퍼지는 굵은 가지, 전구', () => {
  for (const [kind, plate] of Object.entries(TREE_PLATES)) {
    const { width, height, axis, root, fork, canopy } = plate;
    assert.equal(axis, width / 2, kind + ' 나무는 그림 가운데');
    // 뿌리 자리: 가운데 아래쪽, 그림 안.
    assert.equal(root.x, axis, kind + ' 뿌리 자리 가로');
    assert.ok(root.y > height * 0.7 && root.y + root.h / 2 < height, kind + ' 뿌리 자리 세로');
    assert.ok(root.w >= 120 && root.h >= 90, kind + ' 뿌리 자리 크기');
    // 가지는 뿌리 자리 위에서 갈라지고, 그 위로 퍼진다.
    assert.equal(fork[0], axis, kind + ' 갈라지는 곳 가로');
    assert.ok(fork[1] < root.y - root.h / 2 && canopy.cy < fork[1], kind + ' 갈라지는 곳 세로');
    assert.equal(canopy.cx, axis, kind + ' 퍼지는 범위 가운데');
    assert.ok(canopy.cx - canopy.rx >= 0 && canopy.cx + canopy.rx <= width && canopy.cy - canopy.ry >= 0, kind + ' 퍼지는 범위는 그림 안');
    // 굵은 가지 일곱: 밑동에서 시작해 끝으로 갈수록 가늘고, 양옆으로 넓게 퍼진다.
    assert.equal(plate.limbs.length, 7, kind + ' 굵은 가지 수');
    let left = axis, right = axis, top = height;
    for (const limb of plate.limbs) {
      assert.ok(limb.length >= 8, kind + ' 가지 점');
      const [x0, y0, w0] = limb[0];
      assert.ok(Math.abs(x0 - axis) < width * 0.07 && Math.abs(y0 - fork[1]) < height * 0.06, kind + ' 가지는 밑동에서 시작');
      assert.ok(w0 >= 50 && limb.at(-1)[2] < w0 / 3, kind + ' 가지는 끝으로 갈수록 가늘다');
      for (const [x, y, w] of limb) {
        assert.ok(x >= 0 && x <= width && y >= 0 && y <= fork[1] + height * 0.06 && w > 0, kind + ' 가지는 그림 안');
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y);
      }
    }
    assert.ok(axis - left > canopy.rx * 0.8 && right - axis > canopy.rx * 0.8, kind + ' 가지가 양옆으로 넓게 퍼진다');
    assert.ok(top < canopy.cy, kind + ' 가지가 위로 뻗는다');
    // 전구는 가지를 따라 있다.
    assert.ok(plate.bulbs.length >= 60, kind + ' 전구 수');
    for (const [x, y] of plate.bulbs)
      assert.ok(x >= 0 && x <= width && y >= 0 && y < root.y, kind + ' 전구 자리');
  }
});

test('#1903 그림은 아직 화면에서 불러오지 않는다(이 변경은 그림과 자료만 넣는다)', () => {
  const dir = new URL('../public/v41/views/tree/', import.meta.url);
  const names = readdirSync(dir).filter(n => /\.(js|mjs|css)$/.test(n) && n !== 'tree-plates.mjs');
  assert.ok(names.includes('tree.js'), '기존 트리 보기 파일');
  for (const name of names)
    assert.doesNotMatch(readFileSync(new URL(name, dir), 'utf8'), /tree-plate/, name);
  assert.doesNotMatch(text('../public/v41/views/track61-tree.html'), /tree-plate/, '트리 보기 문서');
});

test('#1903 그림을 그리는 코드가 저장소에 있고 밤·정원이 같은 나무 씨앗을 쓴다', () => {
  const scenes = text('../tools/tree-plates/scenes.py');
  for (const kind of ['wide-night', 'phone-night', 'wide-garden', 'phone-garden'])
    assert.ok(scenes.includes("'" + kind + "'"), kind);
  assert.equal((scenes.match(/WIDE_TREE_SEED,/g) || []).length, 2, '넓은 화면 밤·정원 같은 씨앗');
  assert.equal((scenes.match(/PHONE_TREE_SEED,/g) || []).length, 2, '휴대폰 밤·정원 같은 씨앗');
  assert.match(text('../tools/tree-plates/bigtree.py'), /def paint_limb/);
  assert.match(text('../tools/tree-plates/export.py'), /tree-plates\.mjs|TREE_PLATES/);
});
