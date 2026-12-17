import { networkSource } from './helpers/network-source.mjs';
// 관계 지도 계산 한 벌 시험(#231). 화면이 부르는 같은 파일을 그대로 실행해 검사한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';

globalThis.window = globalThis;
await import('../public/v41/views/network/network-model.js');
const M = globalThis.LT56Model;
const SCREEN = networkSource();
const HTML = fs.readFileSync(new URL('../public/v41/views/track56-network.html', import.meta.url), 'utf8');

test('0. 계산 한 벌은 화면이 실제로 부르는 함수만 노출하고, 모델을 먼저 부른다', () => {
  assert.deepEqual(Object.keys(M).sort(), ['bezierGeometry', 'bezierPoint', 'branchPoint', 'clusterSpan', 'concentricLayout', 'emotionGroups', 'fitBox', 'flightOrder', 'gridFor', 'groupSizeFor', 'labelTitle', 'monthGroups', 'networkLayout', 'originPath', 'pathEmphasis', 'pickGroups', 'placeLabels', 'relationText', 'routeEdges', 'shortTitle', 'tagGroups', 'tagLayout', 'timeLayout', 'timeOrder', 'treeLevels']);
  assert.ok(HTML.indexOf('network-model.js') < HTML.indexOf('network.js'), '모델을 화면보다 먼저 부른다');
});

test('1. 갈래 점: 진행률 0이면 중심에 붙고, 갈래가 홀수/짝수면 좌우로 다르게 휜다', () => {
  const c = { x: 100, y: 200, spread: 100 };
  const start = M.branchPoint(c, 0, 0, 5, 0);
  assert.equal(start.x, 100 + Math.cos(0) * 16 + Math.sin(0) * 12);
  assert.equal(start.y, 200 + Math.sin(0) * 16 * 0.8 + Math.cos(0) * 10);
  const even = M.branchPoint(c, 0, 2, 5, 0);
  const odd = M.branchPoint(c, 0, 2, 5, 1);
  assert.notDeepEqual(even.y, odd.y);
  // 같은 입력은 같은 점(순수 계산).
  assert.deepEqual(M.branchPoint(c, 0, 2, 5, 1), odd);
});

test('2. 묶음 나누기: 한 묶음 7개 안팎·묶음은 최대 6개, 작은 트리는 억지로 쪼개지 않는다(#461)', () => {
  assert.equal(M.groupSizeFor(40), 7);
  assert.equal(M.groupSizeFor(36), 6);
  assert.equal(M.groupSizeFor(15), 5, '15개 → 3묶음');
  assert.equal(M.groupSizeFor(5), 5, '5개 → 한 묶음');
  assert.equal(M.groupSizeFor(1), 1);
  assert.equal(M.groupSizeFor(0), 1);
});

test('3. 묶음 이름·개수(#461): 첫 순간 제목으로 "…부터 n개", 순간 목록이 없으면 번호 범위', () => {
  assert.deepEqual(M.clusterSpan(0, 7, 40), { name: '순간 01–07', sub: '', count: 7 });
  assert.deepEqual(M.clusterSpan(5, 7, 40), { name: '순간 36–40', sub: '', count: 5 });
  assert.equal(M.clusterSpan(5, 7, 36).count, 1);
  // 순간보다 묶음이 많으면 개수는 0(음수 아님).
  assert.equal(M.clusterSpan(6, 7, 36).count, 0);
  const moments = Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, title: i === 0 ? '첫인상' : i === 7 ? '의자에 앉은 모습' : `t${i}` }));
  assert.equal(M.clusterSpan(0, 7, 9, moments).name, '첫인상부터 7개');
  assert.equal(M.clusterSpan(1, 7, 9, moments).name, '의자에 앉은…부터 2개', '긴 제목은 잘라 …');
  assert.equal(M.clusterSpan(0, 1, 1, [{ title: '첫인상' }]).name, '첫인상', '한 개뿐이면 제목만');
  assert.equal(M.shortTitle('  짧음 '), '짧음');
});

test('4. 지도 상자(#461): 덮개를 뺀 남는 곳, 너무 좁으면 창 전체(음수·0 크기 없음)', () => {
  assert.deepEqual(M.fitBox(1440, 830, { top: 160, left: 240, right: 0, bottom: 0 }, 16), { x: 256, y: 176, w: 1168, h: 638 });
  // 아래 줄(모바일)도 뺀다.
  assert.deepEqual(M.fitBox(390, 785, { top: 180, bottom: 80 }, 16), { x: 16, y: 196, w: 358, h: 493 });
  // 준비 중인 낮은 iframe: 덮개를 빼면 남는 곳이 없다 → 창 전체, 그래도 40px 바닥.
  const tiny = M.fitBox(390, 240, { top: 180, bottom: 80 }, 16);
  assert.deepEqual(tiny, { x: 8, y: 8, w: 374, h: 224 });
  const zero = M.fitBox(0, 0, {}, 16);
  assert.ok(zero.w >= 40 && zero.h >= 40, '크기는 늘 양수');
});

// 5. 연결선 베지에 분기 표.
//  종류                         | bend
//  bridge·bridgeSecondary·origin | min(64, |dx|*0.10+18)
//  그 밖(parent·related·…)      | 12
test('5. 연결선 베지에: 종류별 굽힘과 조절점', () => {
  const A = { x: 0, y: 0 }, B = { x: 200, y: 100 };
  const near = (a, b) => Math.abs(a - b) < 1e-9;
  const plain = M.bezierGeometry(A, B, 'parent');
  assert.ok(near(plain.cp1.x, 0 + 200 * 0.34 + 12), 'parent cp1.x');
  assert.ok(near(plain.cp1.y, 100 * 0.28), 'parent cp1.y');
  assert.ok(near(plain.cp2.x, 200 - 200 * 0.30 - 12 * 0.55), 'parent cp2.x');
  assert.ok(near(plain.cp2.y, 100 - 100 * 0.26), 'parent cp2.y');
  const bridge = M.bezierGeometry(A, B, 'bridge');
  assert.ok(near(bridge.cp1.x, 200 * 0.34 + 38), 'bridge cp1.x');
  // dx가 아주 크면 굽힘은 64에서 멈춘다.
  assert.ok(near(M.bezierGeometry({ x: 0, y: 0 }, { x: 5000, y: 0 }, 'origin').cp1.x, 5000 * 0.34 + 64));
  // 왼쪽으로 가면 부호가 뒤집힌다.
  assert.ok(near(M.bezierGeometry({ x: 200, y: 0 }, { x: 0, y: 0 }, 'bridge').cp1.x, 200 - 200 * 0.34 - 38));
});

test('6. 묶음 칸(#461): 넓은 화면은 가로로, 좁고 긴 화면은 세로로 — 칸은 정사각형에 가깝게', () => {
  assert.deepEqual(M.gridFor(6, 1168, 638), { cols: 3, rows: 2 }, '1440: 가로 3칸 × 2줄');
  assert.deepEqual(M.gridFor(6, 356, 500), { cols: 2, rows: 3 }, '390: 2칸 × 3줄');
  assert.deepEqual(M.gridFor(3, 1168, 638), { cols: 3, rows: 1 }, '넓으면 한 줄로');
  assert.deepEqual(M.gridFor(1, 300, 900), { cols: 1, rows: 1 });
  assert.deepEqual(M.gridFor(0, 300, 300), { cols: 1, rows: 1 }, '빈 트리 방어');
});

test('7. 경로에 놓인 연결: 이웃한 두 순간을 잇는 연결만 순서대로', () => {
  const pathById = { p1: { id: 'p1', nodes: ['m1', 'm2', 'm3'] } };
  const edges = [
    { id: 'e1', a: 'm1', b: 'm2', pathId: 'p1' },
    { id: 'e2', a: 'm2', b: 'm3', pathId: 'p1' },
    { id: 'e3', a: 'm1', b: 'm3', pathId: 'p1' },
    { id: 'e4', a: 'm2', b: 'm3', pathId: 'other' }
  ];
  assert.deepEqual(M.routeEdges('p1', pathById, edges).map((e) => e.id), ['e1', 'e2']);
  assert.deepEqual(M.routeEdges('nope', pathById, edges), []);
  assert.deepEqual(M.routeEdges('p1', { p1: { id: 'p1', nodes: ['m1'] } }, edges), []);
});

test('8. 화면은 같은 계산을 다시 구현하지 않고 한 벌을 부른다', () => {
  assert.doesNotMatch(SCREEN, /const curve=Math\.sin\(t\*Math\.PI\)/);
  assert.doesNotMatch(SCREEN, /const groupSize=Math\.max\(1,Math\.ceil\(LTDEMO\.moments\.length\/6\)\)/);
  assert.doesNotMatch(SCREEN, /c\.name=`순간 \$\{String\(i\*groupSize\+1\)/);
  assert.doesNotMatch(SCREEN, /let bend=12;if\(\['bridge'/);
  assert.doesNotMatch(SCREEN, /clamp\(Math\.min\(\(vw-26\)/);
  assert.doesNotMatch(SCREEN, /for\(let i=0;i<p\.nodes\.length-1;i\+\+\)/);
  assert.doesNotMatch(SCREEN, /a=-2\.8\+j\*\.78,dist=100\+j\*38/, '#366 나선 배치 공식은 LT56Model.networkLayout 한 벌로 옮겨졌다');
  for (const call of ['LT56Model.pickGroups', 'LT56Model.labelTitle', 'LT56Model.fitBox', 'LT56Model.bezierGeometry', 'LT56Model.placeLabels', 'LT56Model.shortTitle', 'LT56Model.routeEdges', 'LT56Model.networkLayout', 'LT56Model.concentricLayout', 'LT56Model.originPath', 'LT56Model.pathEmphasis', 'LT56Model.bezierPoint', 'LT56Model.relationText']) {
    assert.ok(SCREEN.includes(call), call);
  }
  // #601: 묶음은 감정별 — 화면이 7개씩 자르거나 묶음 이름을 다시 만들지 않는다(모델 한 벌).
  assert.doesNotMatch(SCREEN, /LT56Model\.groupSizeFor/);
  assert.doesNotMatch(SCREEN, /LT56Model\.clusterSpan/);
  // 예시 판본 판단(canPlay)은 그대로 한 곳에 있다.
  assert.match(SCREEN, /const\s+canPlay\s*=\s*LTDEMO\.example;/);
  // #366 성능 원칙(#346): 상시 rAF 루프는 없다 — 상태가 바뀔 때 scheduleDraw 한 번.
  assert.doesNotMatch(SCREEN, /requestAnimationFrame\(loop\)/);
  assert.match(SCREEN, /function scheduleDraw\(\)/);
  // #366: 한 줄 안내·보기 전환 버튼·연결 이유 툴팁·기기 기억이 화면 문서·코드에 있다.
  assert.ok(HTML.includes('묶음 사이는 대표 선만 보여요. 순간을 누르면 지나온 길이 모두 보여요.'), '맨 위 한 줄 안내(#2509 대표 결정 문구)');
  assert.ok(HTML.includes('id="viewNet"') && HTML.includes('id="viewConc"'), '보기 방식 고르기 버튼');
  assert.ok(HTML.includes('id="edgeTip"'), '연결 이유 툴팁');
  assert.match(SCREEN, /lt41\.network\.view/, '보기 선택은 이 기기에 기억된다');
});

// ===== #366 보기별 배치·길 강조(2026-11-10) =====

// 부모 연결 트리: a(첫 순간) → b·c, b → d. e는 부모 연결 없는 방어 케이스, 관련 연결 2개.
const MOMS = [
  { id: 'a', first: true }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }
];
const EDGES = [
  { kind: 'parent', from: 'a', to: 'b', reason: '첫 장면이 이어져서' },
  { kind: 'parent', from: 'a', to: 'c', reason: '' },
  { kind: 'parent', from: 'b', to: 'd', reason: '같은 무대를 다시' },
  { kind: 'related', from: 'c', to: 'd' },
  { kind: 'related', from: 'd', to: 'e' }
];

test('9. 단계 계산: 첫 순간 0단계, 부모 연결로 1·2단계, 관련 연결은 단계가 아니다', () => {
  const t = M.treeLevels(MOMS, EDGES);
  assert.equal(t.firstId, 'a');
  assert.deepEqual([t.levelOf.a, t.levelOf.b, t.levelOf.c, t.levelOf.d], [0, 1, 1, 2]);
  assert.deepEqual(t.childrenOf.a, ['b', 'c']);
  // e는 부모 연결로 닿지 않아 방어적으로 가장 바깥 단계(3)로 물린다(시험 10과 같은 규칙)
  assert.equal(t.levelOf.e, 3);
  assert.equal(t.maxLevel, 3);
});

test('10. 단계 계산 방어: 부모 연결로 닿지 않는 순간은 가장 바깥 단계로 물린다', () => {
  const t = M.treeLevels(MOMS, EDGES);
  assert.equal(t.levelOf.e, 3);
});

test('11. 지나온 길: 첫 순간부터 부모 연결을 따라가고, 관련 연결은 길이 아니다', () => {
  assert.deepEqual(M.originPath('d', MOMS, EDGES), ['a', 'b', 'd']);
  assert.deepEqual(M.originPath('c', MOMS, EDGES), ['a', 'c']);
  assert.deepEqual(M.originPath('a', MOMS, EDGES), ['a']);
  assert.deepEqual(M.originPath('x', MOMS, EDGES), [], '없는 순간');
  assert.deepEqual(M.originPath('e', MOMS, EDGES), ['e'], '길이 끊긴 순간은 자기 자신만');
});

test('12. 길 강조 세기: 밝힌 길이 흐린 나머지보다 크고, 세기는 이 한 곳에 고정된다', () => {
  assert.ok(Object.isFrozen(M.pathEmphasis), 'pathEmphasis는 바꿀 수 없다');
  assert.ok(M.pathEmphasis.lit > M.pathEmphasis.dim, '선 강도');
  assert.ok(M.pathEmphasis.litNode > M.pathEmphasis.dimNode, '점 강도');
  assert.ok(M.pathEmphasis.hubDim < 0.5, '길 강조 중 묶음 허브는 흐리게');
});

test('13. 연결 이유: 앞뒤 공백은 잘라내고, 빈 이유는 ""(화면이 표시를 생략한다)', () => {
  assert.equal(M.relationText({ reason: '  이유  ' }), '이유');
  assert.equal(M.relationText({ reason: '' }), '');
  assert.equal(M.relationText({ reason: null }), '');
  assert.equal(M.relationText({}), '');
  assert.equal(M.relationText(), '');
});

test('14. 그물형 배치(#461): 묶음을 화면 비율 칸에 앉히고, 첫 순간은 첫 칸 맨 위 — 상자 안·겹침 없음', () => {
  const box = { x: 256, y: 176, w: 1168, h: 638 };
  const forty = Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, first: i === 0 }));
  const L = M.networkLayout(forty, { box, dotR: 5, firstR: 20, gap: 8, hubR: 9 });
  assert.equal(L.groupSize, 7);
  assert.deepEqual([L.cols, L.rows], [3, 2], '넓은 화면은 가로 3칸');
  // 첫 순간은 첫 칸의 타원 맨 위(12시) — 순간 수와 상관없이 같은 규칙.
  assert.ok(Math.abs(L.points.m0.x - L.hubs[0].x) < 1e-9 && L.points.m0.y < L.hubs[0].y, '첫 순간은 첫 묶음 맨 위');
  // 지그재그: 둘째 줄은 오른쪽에서 시작(4번째 묶음이 3번째 묶음 바로 아래).
  assert.ok(Math.abs(L.hubs[3].x - L.hubs[2].x) < 1e-9 && L.hubs[3].y > L.hubs[2].y, '둘째 줄은 오른쪽부터');
  for (const p of Object.values(L.points)) {
    assert.ok(p.x - L.dotR >= box.x - 1e-9 && p.x + L.dotR <= box.x + box.w + 1e-9 && p.y - L.dotR >= box.y - 1e-9 && p.y + L.dotR <= box.y + box.h + 1e-9, '상자 안');
  }
  const ids = Object.keys(L.points);
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const a = L.points[ids[i]], b = L.points[ids[j]];
    const ra = ids[i] === 'm0' ? 20 : L.dotR, rb = ids[j] === 'm0' ? 20 : L.dotR;
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= ra + rb, `${ids[i]}·${ids[j]} 겹치지 않음`);
  }
  // 덜 찬 마지막 줄은 가운데로: 순간 15개(3묶음)를 세로 화면에 놓으면 2칸+1칸, 마지막 칸은 가운데.
  const tall = { x: 16, y: 196, w: 358, h: 493 };
  const T = M.networkLayout(forty.slice(0, 15), { box: tall });
  assert.deepEqual([T.cols, T.rows], [2, 2]);
  assert.ok(Math.abs(T.hubs[2].x - (tall.x + tall.w / 2)) < 1e-9, '마지막 줄 한 칸은 가운데(한쪽 빈 띠 없음)');
});

// 동심원 시험 트리: 한 줄로 이어지다 다섯마다 갈라지는 n순간(가지 2 이상), 관련 연결 몇 개.
function treeOf(n) {
  const moments = Array.from({ length: n }, (_, i) => ({ id: `m${i}`, first: i === 0 }));
  const edges = [];
  for (let i = 1; i < n; i++) {
    const parent = i % 5 === 0 ? i - 4 : i - 1;
    edges.push({ kind: 'parent', from: `m${Math.max(0, parent)}`, to: `m${i}`, reason: i % 2 ? '이유 있음' : '' });
    if (i % 7 === 0 && i > 6) edges.push({ kind: 'related', from: `m${i - 6}`, to: `m${i}` });
  }
  return { moments, edges };
}

const sizes = {
  1: { moments: [{ id: 'a', first: true }], edges: [] },
  3: { moments: [{ id: 'a', first: true }, { id: 'b' }, { id: 'c' }], edges: [{ kind: 'parent', from: 'a', to: 'b' }, { kind: 'parent', from: 'a', to: 'c' }] }
};

for (const n of [1, 3, 12, 40]) {
  test(`15. 동심원 배치(순간 ${n}): 첫 순간이 원의 중심·겹침 없음·상자 안·단계는 바깥 원·부모 근처`, () => {
    const { moments, edges } = sizes[n] || treeOf(n);
    for (const [w, h] of [[1440, 900], [390, 780]]) {
      const pad = w < 700 ? 64 : 56;
      const nodeR = w < 700 ? 4.2 : 4.6;
      const L = M.concentricLayout(moments, edges, { width: w, height: h, pad, nodeR, firstR: 20, gap: 8 });
      const pts = Object.values(L.points);
      const first = L.points[L.firstId];
      assert.ok(near(first.x, L.center.x) && near(first.y, L.center.y), '첫 순간은 원의 중심');
      // #461: 원은 상자에 맞춰 키우고(가로·세로 따로, 납작함 2배까지), 범위 가운데를 상자 가운데에 둔다.
      for (const p of pts) {
        assert.ok(p.x - nodeR >= pad - 0.5 && p.x + nodeR <= w - pad + 0.5 && p.y - nodeR >= pad - 0.5 && p.y + nodeR <= h - pad + 0.5, `(${w}×${h}) 상자 밖 점 없음`);
      }
      assert.ok(L.sx <= 2 * Math.min(L.sx, L.sy) + 1e-9 && L.sy <= 2 * Math.min(L.sx, L.sy) + 1e-9, '납작함 2배까지');
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
        assert.ok(d >= 2 * L.dotR - 0.01, `(${w}×${h}) 두 점이 겹치지 않는다 ${d.toFixed(1)} < ${(2 * L.dotR).toFixed(1)}`);
      }
      // 첫 순간(고리까지 firstR)과 1단계는 겹치지 않는다.
      for (const p of pts) if (p !== first) assert.ok(Math.hypot(p.x - first.x, p.y - first.y) >= Math.min(1, L.scale) * 20 + L.dotR - 0.01, '첫 순간 고리와 겹치지 않음');
      const ringR = p => Math.hypot((p.x - L.center.x) / L.sx, (p.y - L.center.y) / L.sy);
      let prevMax = 0;
      for (let lv = 1; lv <= L.maxLevel; lv++) {
        const ring = moments.filter(m => L.levelOf[m.id] === lv && m.id !== L.firstId).map(m => L.points[m.id]);
        if (!ring.length) continue;
        const rs = ring.map(ringR);
        assert.ok(Math.min(...rs) > prevMax, `${lv}단계 원은 이전 단계보다 바깥에 있다`);
        prevMax = Math.max(...rs);
      }
      if (n >= 12) {
        const t = M.treeLevels(moments, edges);
        const angleOf = p => Math.atan2(p.y - L.center.y, p.x - L.center.x);
        for (const parent of Object.keys(t.childrenOf)) {
          const kids = t.childrenOf[parent];
          if (kids.length < 2) continue;
          const lv = L.levelOf[kids[0]];
          const ringIds = moments.map(m => m.id).filter(id => L.levelOf[id] === lv && id !== L.firstId)
            .sort((x, y) => angleOf(L.points[x]) - angleOf(L.points[y]));
          const idx = kids.map(k => ringIds.indexOf(k)).sort((a, b) => a - b);
          const gaps = idx.map((v, i) => { const nxt = idx[(i + 1) % idx.length]; return nxt > v ? nxt - v : ringIds.length - v + nxt; });
          assert.ok(gaps.filter(g => g !== 1).length <= 1, `${parent}의 자식들이 원 위에서 붙어 있다(감김 하나 허용)`);
        }
      }
    }
  });
}

// 닿지 않는 노드 방어: 동심원 배치가 NaN 좌표를 만들 수 없다(#366).
// #461: 부모 연결이 없는 다른 시작 순간은 첫 순간에 기대어 자기 갈래(1단계)를 갖는다 — 예전엔 하나마다 바깥 원을 새로 만들었다.
test('16. 동심원 배치 방어: 부모 연결로 닿지 않는 순간도 유한한 상자 안 좌표를 받고, 원을 하나씩 늘리지 않는다', () => {
  const moments = [{ id: 'a', first: true }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const edges = [{ kind: 'parent', from: 'a', to: 'b', reason: '' }, { kind: 'parent', from: 'c', to: 'd', reason: '' }];
  for (const [w, h] of [[1440, 900], [390, 780]]) {
    const pad = w < 700 ? 64 : 56;
    const L = M.concentricLayout(moments, edges, { width: w, height: h, pad, nodeR: w < 700 ? 4.2 : 4.6 });
    assert.deepEqual([L.levelOf.a, L.levelOf.b, L.levelOf.c, L.levelOf.d], [0, 1, 1, 2], '시작 순간 c는 1단계 갈래, 그 다음 d는 2단계');
    assert.equal(L.maxLevel, 2);
    for (const [id, p] of Object.entries(L.points)) {
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), `${id} 좌표 유한 (${w}×${h})`);
      assert.ok(p.x >= pad - 0.5 && p.x <= w - pad + 0.5 && p.y >= pad - 0.5 && p.y <= h - pad + 0.5, `${id} 상자 안 (${w}×${h})`);
    }
  }
  // 서로만 가리키는 고리(시작 순간 없음)는 가장 바깥에 물려도 좌표가 유한하다.
  const loop = M.concentricLayout([{ id: 'a', first: true }, { id: 'x' }, { id: 'y' }], [{ kind: 'parent', from: 'x', to: 'y' }, { kind: 'parent', from: 'y', to: 'x' }], { width: 800, height: 600 });
  for (const p of Object.values(loop.points)) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
});

// #461 한 줄로만 이어진 트리도 한 방향 바늘이 되지 않고, 상자를 고르게 쓴다.
test('17. 동심원 배치(#461): 한 줄 트리는 돌아가며 놓여 가로·세로를 모두 쓰고, 상자 가운데에 놓인다', () => {
  const chain = Array.from({ length: 5 }, (_, i) => ({ id: `m${i}`, first: i === 0 }));
  const edges = chain.slice(1).map((m, i) => ({ kind: 'parent', from: `m${i}`, to: m.id }));
  const box = { x: 256, y: 176, w: 1168, h: 638 };
  const L = M.concentricLayout(chain, edges, { box, nodeR: 4.6, firstR: 20 });
  const xs = Object.values(L.points).map(p => p.x), ys = Object.values(L.points).map(p => p.y);
  const useW = (Math.max(...xs) - Math.min(...xs)) / box.w, useH = (Math.max(...ys) - Math.min(...ys)) / box.h;
  assert.ok(useW >= 0.7 && useH >= 0.7, `가로 ${useW.toFixed(2)}·세로 ${useH.toFixed(2)} 모두 70% 이상`);
  const left = Math.min(...xs) - box.x, right = box.x + box.w - Math.max(...xs);
  const top = Math.min(...ys) - box.y, bottom = box.y + box.h - Math.max(...ys);
  assert.ok(Math.abs(left - right) < 2 && Math.abs(top - bottom) < 2, '빈 띠가 한쪽으로 쏠리지 않는다');
});

function near(a, b) { return Math.abs(a - b) < 0.02; }

// ---- 이슈 638: 월 묶음 이름은 실제 기록의 'YYYY-MM-DD' 날짜에서도 NaN이 없다(예시 판본 'YYYY.MM.DD'와 섞여도 같은 월) ----
test('월 묶음 이름은 실제 기록 날짜(YYYY-MM-DD)에서도 NaN이 없다(이슈 638)', () => {
  const moments = [
    { id: 'a', date: '2026-11-03', emotion: '설렘' },
    { id: 'b', date: '2026-11-15', emotion: '설렘' },
    { id: 'c', date: '2026-12-01', emotion: '몰입' },
    { id: 'd', date: '2027-01-09', emotion: '그리움' }
  ];
  const groups = M.monthGroups(moments);
  assert.deepEqual(groups.map(group => group.name), ['2026년 11월', '2026년 12월', '2027년 1월']);
  for (const group of groups) assert.doesNotMatch(group.name, /NaN|undefined/);
  assert.deepEqual(groups.map(group => group.ids.length), [2, 1, 1]);
});

test('예시 판본(YYYY.MM.DD)과 실제 기록(YYYY-MM-DD)이 섞여도 같은 월로 묶인다(이슈 638)', () => {
  const groups = M.monthGroups([
    { id: 'a', date: '2026.11.05', emotion: '설렘' },
    { id: 'b', date: '2026-11-20', emotion: '몰입' }
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].name, '2026년 11월');
  assert.deepEqual(groups[0].ids, ['a', 'b']);
});

test('월이 여섯 개를 넘으면 이어 붙이는데도 NaN이 없다(이슈 638)', () => {
  const moments = Array.from({ length: 8 }, (_, i) => ({ id: `m${i}`, date: `2026-${String(i + 1).padStart(2, '0')}-10`, emotion: '설렘' }));
  const groups = M.monthGroups(moments);
  assert.ok(groups.length <= 6);
  for (const group of groups) assert.doesNotMatch(group.name, /NaN|undefined/);
});

test('#1273 3번 시간 순: 첫 고리와 마지막 점·이름표가 화면 안에 있다', () => {
  const box = { x: 16, y: 115, w: 2528, h: 949 };
  const moments = Array.from({ length: 8 }, (_, i) => ({ id: 'm' + i, date: `2026-${String(i + 1).padStart(2, '0')}-10`, emotion: '설렘' }));
  const fit = M.timeLayout(moments, { box, dotR: 5, gap: 8, hubR: 9, inset: 64 });
  const xs = Object.values(fit.points).map((p) => p.x);
  assert.ok(Math.min(...xs) - 48 >= box.x, `첫 순간의 겹친 고리 왼쪽 잘림 0(${Math.round(Math.min(...xs) - 48)})`);
  assert.ok(Math.max(...xs) + 5 <= box.x + box.w, `마지막 점 오른쪽 잘림 0(${Math.round(Math.max(...xs) + 5)})`);
  const labels = M.placeLabels(
    [{ id: 'last', text: '시험 순간 8', x: Math.max(...xs), y: box.y + box.h / 2, r: 5, w: 63, h: 16, dir: { x: -1, y: 0 } }],
    [], { x: box.x - 12, y: box.y - 12, w: box.w + 24, h: box.h + 24 }, { gap: 4, space: 2 }
  );
  assert.equal(labels.length, 1, '마지막 이름표가 화면 밖으로 사라지지 않는다');
  assert.ok(labels[0].rect.r <= box.x + box.w + 12, '이름표 오른쪽 잘림 0');
  assert.match(SCREEN, /timeLayout\(LTDEMO\.moments, \{ box: bounds\.BOX, dotR: 5, gap: 8, hubR: 9, inset: 64 \}\)/, '화면도 같은 여백을 쓴다');
});

test('#1273 3번 시작 이름표는 이어진 선 위에 얹히지 않는다', () => {
  const segments = [{ a: { x: 100, y: 200 }, b: { x: 620, y: 200 }, pad: 3 }];
  const out = M.placeLabels(
    [{ id: 'first', text: '여기서 시작 · 시험 순간 1', x: 120, y: 200, r: 20, w: 160, h: 16, dir: { x: 0, y: -1 }, avoidEdges: true }],
    [], { x: 0, y: 0, w: 800, h: 400 }, { segments, gap: 4, space: 2 }
  );
  assert.equal(out.length, 1, '시작 이름표를 잃지 않는다');
  const r = out[0].rect;
  assert.ok(r.b < 197 || r.t > 203, `선을 가리지 않는다(${JSON.stringify(r)})`);
  assert.match(SCREEN, /n\.first \? \{ x: 0, y: -1 \} : dirOf\(p, centerOf\(n\)\)/, '화면도 시작 이름표를 위쪽부터 잡는다');
});

test('#2290 후속: 선이 이름표 가장자리를 스치는 자리는 걸린 것으로 보고 피한다', () => {
  // 위쪽 자리는 선(y=170)에 5px 스치고, 왼쪽 자리는 다른 점이 막는다 — 아래쪽 자리가 유일하게 완전히 비어 있다.
  const out = M.placeLabels(
    [{ id: 'a', text: '시험 이름표', x: 200, y: 200, r: 5, w: 100, h: 16, dir: { x: 0, y: -1 } }],
    [{ id: 'a', x: 200, y: 200, r: 5 }, { id: 'b', x: 120, y: 200, r: 5 }],
    { x: 0, y: 0, w: 400, h: 400 },
    { segments: [{ a: { x: 0, y: 170 }, b: { x: 400, y: 170 }, pad: 3 }], gap: 4, space: 2 }
  );
  assert.equal(out.length, 1, '이름표가 붙는다');
  assert.equal(out[0].text, '시험 이름표', '전체 이름표가 붙는다');
  assert.ok(out[0].rect.t - 170 >= 6, `선이 이름표에서 6px 이상 떨어진다(${JSON.stringify(out[0].rect)})`);
});

test('#2290 후속: 줄인 이름표(…)도 선·점에 완전히 겹치지 않을 때만 붙고, 아니면 뺀다', () => {
  const blockers = [
    { id: 'nw', x: 183, y: 183, r: 5 }, { id: 'ne', x: 217, y: 183, r: 5 },
    { id: 'sw', x: 183, y: 217, r: 5 }, { id: 'se', x: 217, y: 217, r: 5 }
  ];
  const out = M.placeLabels(
    [{ id: 'a', text: '시험 이름표', x: 200, y: 200, r: 5, w: 100, h: 16, dir: { x: 0, y: -1 } }],
    [{ id: 'a', x: 200, y: 200, r: 5 }, ...blockers],
    { x: 0, y: 0, w: 400, h: 400 },
    { segments: [{ a: { x: 200, y: 0 }, b: { x: 200, y: 400 }, pad: 3 }, { a: { x: 0, y: 200 }, b: { x: 400, y: 200 }, pad: 3 }], gap: 4, space: 2 }
  );
  assert.deepEqual(out, [], '모든 자리가 선·점에 걸리면 줄인 이름표도 붙이지 않는다');
});

test('#1574 짧은 가로 화면의 남은 지도 상자를 유지한다', () => {
  const box = M.fitBox(844, 390, { top: 118, bottom: 162, right: 414 }, 16);
  assert.deepEqual(box, { x: 16, y: 134, w: 398, h: 78 });
});

test('#1574 밀집 시간 순은 여러 줄로 배치해 선택 점까지 겹치지 않는다', () => {
  const dateOf = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10).replaceAll('-', '.');
  const moments = n => Array.from({ length: n }, (_, i) => ({
    id: `m${i}`, first: i === 0, date: dateOf(i)
  }));
  for (const box of [{ x: 16, y: 196, w: 358, h: 491 }, { x: 16, y: 134, w: 398, h: 78 }]) {
    for (const n of [26, 60]) {
      const fit = M.timeLayout(moments(n), { box, dotR: 5, gap: 8, hubR: 9, inset: 64 });
      assert.ok(fit.rows > 1, `${n}개는 여러 줄로 배치`);
      assert.deepEqual(fit.order, moments(n).map(m => m.id), '날짜 순서를 유지한다');
      for (const [i, id] of fit.order.entries()) {
        const p = fit.points[id], r = i === 0 ? Math.max(8, fit.dotR * 1.6) : fit.dotR + 2;
        assert.ok(p.x - r >= box.x && p.x + r <= box.x + box.w && p.y - r >= box.y && p.y + r <= box.y + box.h, `${id} 상자 안`);
        for (const other of fit.order.slice(i + 1)) {
          const q = fit.points[other], rr = other === 'm0' ? Math.max(8, fit.dotR * 1.6) : fit.dotR + 2;
          assert.ok(Math.hypot(p.x - q.x, p.y - q.y) + 0.01 >= r + rr, `${id}·${other} 겹침 0`);
        }
      }
    }
  }
});

test('#1574 부채꼴 60개는 10% 여백을 지키고 선택 점까지 겹치지 않는다', () => {
  const moments = [{ id: 'm0', first: true }, ...Array.from({ length: 59 }, (_, i) => ({ id: `m${i + 1}` }))];
  const edges = moments.slice(1).map(m => ({ kind: 'parent', from: 'm0', to: m.id }));
  const box = { x: 16, y: 134, w: 398, h: 78 };
  const fit = M.networkLayout(moments, { box, dotR: 5, firstR: 20, gap: 8, hubR: 9, edges });
  assert.ok(fit.fan, '부채꼴 배치 유지');
  for (const p of Object.values(fit.points)) {
    assert.ok(p.x >= box.x + box.w * 0.1 - 0.01 && p.x <= box.x + box.w * 0.9 + 0.01, '가로 10% 여백');
    assert.ok(p.y >= box.y + box.h * 0.1 - 0.01 && p.y <= box.y + box.h * 0.9 + 0.01, '세로 10% 여백');
  }
  const entries = Object.entries(fit.points);
  for (const [i, a] of entries.entries()) for (const b of entries.slice(i + 1)) {
    const ra = a[0] === 'm0' ? fit.dotR * 1.5 + 2 : fit.dotR + 2;
    const rb = b[0] === 'm0' ? fit.dotR * 1.5 : fit.dotR;
    assert.ok(Math.hypot(a[1].x - b[1].x, a[1].y - b[1].y) + 0.01 >= ra + rb, `${a[0]}·${b[0]} 겹침 0`);
  }
});

const denseBoxes = [
  ['1440', { x: 256, y: 176, w: 1168, h: 638 }],
  ['844', M.fitBox(844, 390, { top: 118, bottom: 162, right: 414 }, 16)],
  ['390', { x: 16, y: 196, w: 358, h: 491 }]
];
function denseMoments(n) {
  const dateOf = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10).replaceAll('-', '.');
  return Array.from({ length: n }, (_, i) => ({ id: `m${i}`, first: i === 0, date: dateOf(i) }));
}
function assertDensePoints(fit, viewport, label) {
  const entries = Object.entries(fit.points);
  assert.equal(entries.length, label.count, `${label.name}: 모든 순간 좌표`);
  assert.ok(fit.box.w >= viewport.w && fit.box.h >= viewport.h, `${label.name}: 레이아웃 상자는 화면보다 작아지지 않는다`);
  let overlaps = 0;
  for (const [i, [id, p]] of entries.entries()) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), `${label.name}/${id}: 유한한 좌표`);
    const r = id === 'm0' ? Math.max(8, fit.dotR * 1.6) : fit.dotR + 2;
    assert.ok(p.x - r >= fit.box.x - 0.01 && p.x + r <= fit.box.x + fit.box.w + 0.01 &&
      p.y - r >= fit.box.y - 0.01 && p.y + r <= fit.box.y + fit.box.h + 0.01,
    `${label.name}/${id}: 레이아웃 상자 안`);
    for (const [otherId, q] of entries.slice(i + 1)) {
      const rr = otherId === 'm0' ? Math.max(8, fit.dotR * 1.6) : fit.dotR + 2;
      if (Math.hypot(p.x - q.x, p.y - q.y) + 0.01 < r + rr) overlaps++;
    }
  }
  assert.equal(overlaps, 0, `${label.name}: 점 겹침 0`);
}

test('#1640 밀집 시간 순 150·300개는 세 화면 크기에서 겹침 0', () => {
  for (const n of [150, 300]) for (const [name, box] of denseBoxes) {
    const fit = M.timeLayout(denseMoments(n), { box, dotR: 5, gap: 8, hubR: 9, inset: 64 });
    assert.deepEqual(fit.order, denseMoments(n).map(m => m.id), `${name}/${n}: 날짜 순서 유지`);
    assertDensePoints(fit, box, { name: `${name}/${n}/time`, count: n });
  }
});

test('#1640 밀집 부채꼴 150·300개는 세 화면 크기에서 겹침 0', () => {
  for (const n of [150, 300]) for (const [name, box] of denseBoxes) {
    const moments = denseMoments(n);
    const edges = moments.slice(1).map(m => ({ kind: 'parent', from: 'm0', to: m.id }));
    const fit = M.networkLayout(moments, { box, dotR: 5, firstR: 20, gap: 8, hubR: 9, edges });
    assert.ok(fit.fan, `${name}/${n}: 부채꼴 배치 유지`);
    assertDensePoints(fit, box, { name: `${name}/${n}/fan`, count: n });
  }
});

// #1924 60번: 순간 상한이 사실상 없어진 뒤(#1964) 시간 순 배치가 끝나지 않던 것.
// 높이만 늘리던 반복이 줄 사이 최대(180px)에 닿은 뒤로 같은 배치만 되풀이했다(휴대폰 폭 약 800개부터 멈춤).
// 반복이 끝나지 않으면 이 시험 과정도 멈추므로 따로 띄운 과정에서 시간 제한을 두고 돌린다.
test('#1924 60번 밀집 시간 순 800·1200(휴대폰)·2500(넓은 화면)개도 배치가 끝나고 겹침 0', () => {
  const cases = [['390', denseBoxes[2][1], 800], ['390', denseBoxes[2][1], 1200], ['1440', denseBoxes[0][1], 2500]];
  const model = new URL('../public/v41/views/network/network-model.js', import.meta.url).href;
  const code = `globalThis.window = globalThis; await import(${JSON.stringify(model)});
const cases = ${JSON.stringify(cases.map(([, box, n]) => [box, n]))};
const dateOf = i => new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10).replaceAll('-', '.');
const out = cases.map(([box, n]) => globalThis.LT56Model.timeLayout(Array.from({ length: n }, (_, i) => ({ id: 'm' + i, first: i === 0, date: dateOf(i) })), { box, dotR: 5, gap: 8, hubR: 9, inset: 64 }));
process.stdout.write(JSON.stringify(out));`;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 30000, maxBuffer: 64 * 1024 * 1024 });
  assert.equal(run.signal, null, '시간 순 배치가 30초 안에 끝난다(전에는 끝나지 않음)');
  assert.equal(run.status, 0, run.stderr);
  const fits = JSON.parse(run.stdout);
  for (const [i, [name, box, n]] of cases.entries()) {
    assert.deepEqual(fits[i].order, denseMoments(n).map(m => m.id), `${name}/${n}: 날짜 순서 유지`);
    assertDensePoints(fits[i], box, { name: `${name}/${n}/time`, count: n });
  }
});

test('#1871 휴대폰 지도 시간 순 배치는 순간이 늘어도 몇 배씩 느려지지 않는다', t => {
  const options = { box: denseBoxes[2][1], dotR: 5, gap: 8, hubR: 9, inset: 64 };
  const small = denseMoments(400), large = denseMoments(1600);
  // 리눅스에서는 실행 대기 시간을 빼고, 윈도우에서는 짧은 계산에 경과 시간을 쓴다.
  const nowUs = process.platform === 'linux'
    ? () => {
        const { user, system } = process.cpuUsage();
        return user + system;
      }
    : () => performance.now() * 1000;
  const measure = moments => {
    const start = nowUs();
    M.timeLayout(moments, options);
    M.timeLayout(moments, options);
    return nowUs() - start;
  };

  M.timeLayout(small, options);
  M.timeLayout(large, options);
  const pairs = [];
  for (let round = 0; round < 7; round++) {
    let short, long;
    if (round % 2 === 0) {
      short = measure(small);
      long = measure(large);
    } else {
      long = measure(large);
      short = measure(small);
    }
    pairs.push({ short, long, ratio: long / short });
  }
  pairs.sort((a, b) => a.ratio - b.ratio);
  const { short, long, ratio } = pairs[Math.floor(pairs.length / 2)];
  const result = `400개 ${Math.round(short)}us, 1600개 ${Math.round(long)}us, 비율 ${ratio.toFixed(2)}배`;
  t.diagnostic(result);
  assert.ok(ratio < 16, result);
});

// #1924 55번: 지도(꼬리표 묶음)는 클래식 스크립트라 tags.mjs를 부를 수 없어 열쇠 규칙을 옮겨 적었다 — 그 사본이
// 밑줄(_)까지 지워 '카리_나'와 '카리나'를 한 묶음으로 셌다(순간 목록 걸러 보기·꼬리표 정리·graph-model은 다른 칸).
// 같은 값 쌍을 tags.mjs tagKey와 지도 묶음에 함께 넣어 결과가 같은지 본다.
test('#1924 55번 지도 태그 묶음은 tags.mjs tagKey와 같은 열쇠로 센다', async () => {
  const { tagKey } = await import('../public/v41/tags.mjs');
  const pairs = [['Super Shy', 'super shy.'], ['카리_나', '카리나'], ['ＳＵＰＥＲ', 'super'], ['“민지”', '민지'], ['a  b', 'a b'], ['under_score', 'under score'], ['x.y', 'xy'], ['_', 'a']];
  for (const [a, b] of pairs) {
    const moments = [{ id: 'a', keywords: ['멤버:' + a] }, { id: 'b', keywords: ['멤버:' + b] }];
    const together = M.tagGroups(moments).hubs.length === 1;
    assert.equal(together, !!tagKey(a) && tagKey(a) === tagKey(b), `'${a}'·'${b}': 지도 묶음과 태그 열쇠가 같다`);
  }
});

// #2509 지도 선 엉킴 풀기 — 같은 배치 계산을 '예전 배치'(forceGrid: 날짜 순 고리·모든 선)와 새 배치로 돌려 교차 수를 견준다.
// 새 배치: 묶음 안 순간은 이어짐을 따라 깊이 우선 순서로 고리에 앉고, 묶음 사이 선은 묶음을 잇는 대표 선만 늘 그린다.
// 교차는 화면과 같은 베지에(묶음 사이 대표 선은 'bridge' 굽힘)를 16구간으로 나눠, 두 끝 점 12px 안의 맞닿음은 빼고 센다.
const { designData: EXAMPLE } = await import('../public/v41/example.mjs');
function exampleShape() {
  const moments = EXAMPLE.moments.map(m => ({ id: m.id, title: m.title, date: m.date, emotion: m.emotion, first: !!m.first }));
  const edges = EXAMPLE.moments.flatMap(m => [m.next, m.branch].filter(Boolean).map(to => ({ kind: 'parent', from: m.id, to })));
  return { moments, edges };
}
// 실제 쓰임새에 가까운 나무: 대개 바로 앞 순간에, 가끔 조금 전 순간에서 갈라져 붙고, 무대 날짜는 몇 개가 앞뒤로 섞인다.
function branchingShape(n, months, seed) {
  let s = seed >>> 0;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const ids = Array.from({ length: n }, (_, i) => `m${String(i + 1).padStart(2, '0')}`);
  const parent = ids.map((_, i) => (i === 0 ? null : r() < 0.66 ? ids[i - 1] : ids[Math.max(0, i - 1 - Math.floor(r() * Math.min(8, i)))]));
  const day = i => new Date(Date.UTC(2026, 0, 1) + Math.floor((i / Math.max(1, n - 1)) * (months * 30 - 1)) * 86400000).toISOString().slice(0, 10);
  const dates = ids.map((_, i) => day(Math.max(0, Math.min(n - 1, i + (r() < 0.2 ? Math.round((r() - 0.5) * n * 0.5) : 0)))));
  return { moments: ids.map((id, i) => ({ id, title: id, date: dates[i], emotion: '설렘', first: i === 0 })), edges: ids.slice(1).map((id, i) => ({ kind: 'parent', from: parent[i + 1], to: id })) };
}
function crossingsOf(points, list, kindOf) {
  const curves = list.map(e => Array.from({ length: 17 }, (_, i) => M.bezierPoint(M.bezierGeometry(points[e.from], points[e.to], kindOf(e)), i / 16)));
  const hit = (p1, p2, p3, p4) => { const d = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); return d(p3, p4, p1) * d(p3, p4, p2) < 0 && d(p1, p2, p3) * d(p1, p2, p4) < 0; };
  let n = 0;
  for (let i = 0; i < curves.length; i++) for (let j = i + 1; j < curves.length; j++) {
    const A = curves[i], B = curves[j], ends = [A[0], A[16], B[0], B[16]];
    let crossed = false;
    for (let a = 0; a < 16 && !crossed; a++) for (let b = 0; b < 16 && !crossed; b++) {
      if (!hit(A[a], A[a + 1], B[b], B[b + 1])) continue;
      const m = { x: (A[a].x + A[a + 1].x) / 2, y: (A[a].y + A[a + 1].y) / 2 };
      if (!ends.some(p => Math.hypot(p.x - m.x, p.y - m.y) < 12)) crossed = true;
    }
    if (crossed) n++;
  }
  return n;
}
const MAP_BOXES = { 1440: { x: 256, y: 181, w: 1166, h: 636 }, 390: { x: 16, y: 196, w: 356, h: 491 } };
for (const [name, shape, maxAfter] of [['예시 40', exampleShape(), 1], ['갈래 60', branchingShape(60, 10, 2509), 2], ['갈래 40', branchingShape(40, 6, 4040), 2]]) {
  test(`#2509 그물형 ${name}: 묶음 안 선 교차 0, 묶음 사이는 묶음을 잇는 대표 선만, 교차 수가 예전 배치보다 줄었다`, () => {
    const groups = M.pickGroups(shape.moments, shape.edges), groupOf = {};
    groups.forEach((g, i) => g.ids.forEach(id => { groupOf[id] = i; }));
    const between = e => groupOf[e.from] !== groupOf[e.to];
    for (const [width, box] of Object.entries(MAP_BOXES)) {
      const opts = { box, viewportWidth: Number(width), dotR: 5, firstR: 20, gap: 8, hubR: 9, edges: shape.edges, groups: groups.map(g => g.ids) };
      const before = M.networkLayout(shape.moments, { ...opts, forceGrid: true });
      const after = M.networkLayout(shape.moments, opts);
      assert.ok(after.bridgeKeep instanceof Set, `${name} ${width}: 대표 선 묶음을 돌려준다`);
      const shown = shape.edges.filter(e => !between(e) || after.bridgeKeep.has(e.from + '>' + e.to));
      const was = crossingsOf(before.points, shape.edges, () => 'parent');
      const now = crossingsOf(after.points, shown, e => (between(e) ? 'bridge' : 'parent'));
      // 고치기 전 실측(1440·390 화면): 예시 40 163·154쌍, 갈래 60 45·51쌍, 갈래 40 18·16쌍.
      assert.ok(now < was && now <= maxAfter, `${name} ${width}: 교차 ${was}쌍 → ${now}쌍(상한 ${maxAfter})`);
      // 묶음 안 선은 곧은 선분으로 봐도 서로 엇갈리지 않는다(볼록한 고리 위 깊이 우선 순서).
      assert.equal(crossingsOf(after.points, shape.edges.filter(e => !between(e)), () => 'straight'), 0, `${name} ${width}: 묶음 안 선 교차 0`);
      // 대표 선은 묶음 수 - 1개를 넘지 않고, 묶음 사이 연결로 이어지는 묶음은 대표 선만으로도 모두 이어진다.
      assert.ok(after.bridgeKeep.size <= groups.length - 1, `${name} ${width}: 대표 선 ${after.bridgeKeep.size}개 ≤ 묶음 ${groups.length} - 1`);
      const reach = (list) => { const seen = new Set([0]); let grew = true; while (grew) { grew = false; for (const e of list) { const a = groupOf[e.from], b = groupOf[e.to]; if (seen.has(a) !== seen.has(b)) { seen.add(a); seen.add(b); grew = true; } } } return seen.size; };
      assert.equal(reach(shape.edges.filter(e => after.bridgeKeep.has(e.from + '>' + e.to))), reach(shape.edges.filter(between)), `${name} ${width}: 대표 선만으로 이어지는 묶음 수가 같다`);
      // 첫 순간은 여전히 자기 묶음 고리의 12시다(#461).
      const first = shape.moments.find(m => m.first).id, hub = after.hubs[groupOf[first]];
      assert.ok(Math.abs(after.points[first].x - hub.x) < 1e-6 && after.points[first].y < hub.y, `${name} ${width}: 첫 순간은 첫 묶음 맨 위`);
    }
  });
}

test('#2509 성긴 지도(점 2~3개): 첫 순간 옆 두 점을 잇는 선이 첫 순간을 가로지르지 않는다', () => {
  for (const box of Object.values(MAP_BOXES)) {
    const moments = [{ id: 'a', first: true }, { id: 'b' }, { id: 'c' }];
    const edges = [{ kind: 'parent', from: 'a', to: 'b' }, { kind: 'parent', from: 'b', to: 'c' }];
    const L = M.networkLayout(moments, { box, dotR: 5, firstR: 20, gap: 8, hubR: 9, edges });
    assert.ok(L.compact, '작은 무리 배치');
    const { a, b, c } = L.points;
    const t = Math.max(0, Math.min(1, ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) / ((c.x - b.x) ** 2 + (c.y - b.y) ** 2)));
    const gapToFirst = Math.hypot(a.x - (b.x + t * (c.x - b.x)), a.y - (b.y + t * (c.y - b.y)));
    assert.ok(gapToFirst >= 20 + 8, `b→c 선과 첫 순간(고리 20px) 사이 ${gapToFirst.toFixed(1)}px`);
    // #2546 PC 개정: 넓은 상자(폭 >640px)에서는 무게중심이 아니라 덩어리 상자 가운데를 상자 가운데에 맞춘다(넓은 화면의 무게중심 기준을 덩어리 상자 기준으로 바꾼다). 좁은 상자는 종전 무게중심 그대로.
    if (box.w > 640) {
      const bcx = (Math.min(a.x, b.x, c.x) + Math.max(a.x, b.x, c.x)) / 2, bcy = (Math.min(a.y, b.y, c.y) + Math.max(a.y, b.y, c.y)) / 2;
      assert.ok(Math.abs(bcx - (box.x + box.w / 2)) < 1e-6 && Math.abs(bcy - (box.y + box.h / 2)) < 1e-6, '덩어리 상자 가운데가 상자 가운데');
    } else {
      const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3;
      assert.ok(Math.abs(cx - (box.x + box.w / 2)) < 1e-6 && Math.abs(cy - (box.y + box.h / 2)) < 1e-6, '무리 가운데가 상자 가운데');
    }
  }
});

// #2509 대표 결정(12-10): '이어진 길' 보기 안내 줄은 묶음 사이 대표 선과 길 보는 법을 알린다 — ko 사전 키와 en 짝을 둔다.
test('#2509 이어진 길 안내 줄 문구는 ko·en 사전 키로 있고, 첫 그림의 한국어 문장과 같다', async () => {
  const ko = (await import('../public/v41/i18n/ko.mjs')).default, en = (await import('../public/v41/i18n/en.mjs')).default;
  const sentence = '묶음 사이는 대표 선만 보여요. 순간을 누르면 지나온 길이 모두 보여요.';
  assert.equal(ko['map.heroNetwork'], sentence);
  assert.ok(typeof en['map.heroNetwork'] === 'string' && en['map.heroNetwork'].length > 10 && en['map.heroNetwork'] !== sentence, 'en 짝');
  assert.ok(HTML.includes(sentence + '</p'), '사전이 붙기 전 첫 그림도 같은 문장');
});

// #2240 날아가며 보기 순서: 이어짐 순서(부모 연결 숲, 첫 순간 갈래부터 깊이 우선, 갈림길은 날짜가 빠른 자식부터).
test('#2240 flightOrder: 갈림길에서는 날짜가 빠른 자식 갈래를 끝까지 본 뒤 다음 갈래로 넘어간다', () => {
  // 배열 순서(m2가 먼저)와 날짜 순서(m3이 먼저)가 다르다 — 날짜가 이긴다. m4↔m5 관련 연결은 순서를 바꾸지 못한다.
  const moments = [
    { id: 'm1', first: true, date: '2026-01-01' }, { id: 'm2', date: '2026-01-09' }, { id: 'm3', date: '2026-01-03' },
    { id: 'm4', date: '2026-01-10' }, { id: 'm5', date: '2026-01-04' }, { id: 'm6', date: '2026-01-05' }
  ];
  const edges = [
    { kind: 'parent', from: 'm1', to: 'm2' }, { kind: 'parent', from: 'm1', to: 'm3' }, { kind: 'parent', from: 'm2', to: 'm4' },
    { kind: 'parent', from: 'm3', to: 'm5' }, { kind: 'parent', from: 'm3', to: 'm6' }, { kind: 'related', from: 'm4', to: 'm5' }
  ];
  assert.deepEqual(M.flightOrder(moments, edges), ['m1', 'm3', 'm5', 'm6', 'm2', 'm4']);
  assert.deepEqual(M.flightOrder(moments, [...edges].reverse()), ['m1', 'm3', 'm5', 'm6', 'm2', 'm4'], '연결을 적은 순서와 무관');
  assert.deepEqual(M.flightOrder(moments, edges), M.flightOrder(moments, edges), '같은 데이터면 같은 순서');
});

test('#2240 flightOrder: 모든 순간이 한 번씩, 첫 순간부터 — 연결 없는 순간·이어지지 않는 갈래·빈 지도도 안전하다', () => {
  const moments = [
    { id: 'a', first: true, date: '2026-02-01' }, { id: 'b', date: '2026-02-02' }, { id: 'lone2', date: '2026-02-04' },
    { id: 'lone1', date: '2026-02-03' }, { id: 'x', date: '2026-01-01' }, { id: 'y', date: '2026-01-02' }
  ];
  const edges = [{ kind: 'parent', from: 'a', to: 'b' }, { kind: 'parent', from: 'x', to: 'y' }, { kind: 'parent', from: 'a', to: 'a' }, { kind: 'parent', from: 'ghost', to: 'b' }];
  const order = M.flightOrder(moments, edges);
  assert.deepEqual(order, ['a', 'b', 'x', 'y', 'lone1', 'lone2'], '첫 순간 갈래 → 닿지 않는 갈래 → 연결 없는 순간(날짜 순)');
  assert.equal(new Set(order).size, moments.length);
  assert.deepEqual(M.flightOrder([], []), []);
  const apart = [{ id: 'p', first: true, date: '2026-03-03' }, { id: 'q', date: '2026-03-01' }, { id: 'r', date: '2026-03-02' }];
  assert.deepEqual(M.flightOrder(apart, []), ['q', 'r', 'p'], '이어진 길이 없으면 날짜 순서(#2296)');
  assert.deepEqual(M.flightOrder([{ id: 'only', first: true }], undefined), ['only']);
  // 부모가 둘로 적힌 이상 데이터와 고리: 빠짐없이 한 번씩.
  const loop = [{ id: 'p', first: true }, { id: 'q' }, { id: 'r' }];
  const odd = M.flightOrder(loop, [{ kind: 'parent', from: 'p', to: 'q' }, { kind: 'parent', from: 'r', to: 'q' }, { kind: 'parent', from: 'q', to: 'r' }]);
  assert.deepEqual([...odd].sort(), ['p', 'q', 'r']);
});

test('#2240 flightOrder: 깊은 사슬 2만 개도 넘치지 않고, 60개는 한 번에 100ms 안에 센다', () => {
  const chain = Array.from({ length: 20000 }, (_, i) => ({ id: 'c' + i, first: i === 0, date: '2026-01-01' }));
  const links = chain.slice(1).map((m, i) => ({ kind: 'parent', from: 'c' + i, to: m.id }));
  const long = M.flightOrder(chain, links);
  assert.equal(long.length, 20000);
  assert.equal(long[19999], 'c19999');
  const sixty = Array.from({ length: 60 }, (_, i) => ({ id: 'n' + i, first: i === 0, date: '2026-03-' + String(1 + (i % 28)).padStart(2, '0') }));
  const tree = sixty.slice(1).map((m, i) => ({ kind: 'parent', from: 'n' + Math.floor(i / 2), to: m.id }));
  const t0 = performance.now();
  const order = M.flightOrder(sixty, tree);
  assert.ok(performance.now() - t0 < 100, '60순간 순서 계산 100ms 안');
  assert.equal(new Set(order).size, 60);
  assert.equal(order[0], 'n0');
});
