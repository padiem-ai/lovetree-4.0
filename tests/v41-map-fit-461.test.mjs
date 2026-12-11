// #461 관계 지도를 화면에 맞게 펼치기 — 배치 계산(LT56Model)을 실제 예시 트리로 **실행**해서 본다.
// 기준(이슈 #461 확인 항목): 처음 열었을 때 모든 순간이 화면(지도 상자) 안, 서로 겹치지 않음,
// 상자의 70% 이상을 쓰고 빈 띠가 한쪽으로 쏠리지 않음, 이름표는 서로·점과 겹치지 않음.
// 지도 상자 값은 1440·1024·390 실측(예시 트리, 로그아웃)에서 잰 덮개(머리·안내 문구·왼쪽 패널·아래 줄)로 만든다.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis;
await import('../public/v41/views/network/network-model.js');
const M = globalThis.LT56Model;
const { designData } = await import('../public/v41/example.mjs');

// 예시 트리를 n개로: 첫 순간에서 다음·갈래를 따라 너비 우선으로 n개(이어진 모양 유지) — 화면 측정과 같은 규칙.
function exampleTree(n) {
  const all = designData.moments, by = Object.fromEntries(all.map(m => [m.id, m]));
  const first = all.find(m => m.first) || all[0];
  const order = [], seen = new Set([first.id]), q = [first.id];
  while (q.length && order.length < n) { const id = q.shift(); order.push(id); for (const t of [by[id].next, by[id].branch]) if (t && !seen.has(t)) { seen.add(t); q.push(t); } }
  const keep = new Set(n >= all.length ? all.map(m => m.id) : order);
  const moments = all.filter(m => keep.has(m.id)).map(m => ({ id: m.id, title: m.title, first: !!m.first }));
  const edges = all.filter(m => keep.has(m.id)).flatMap(m => [m.next, m.branch].filter(t => t && keep.has(t)).map(to => ({ kind: 'parent', from: m.id, to, reason: m.whyNext || '' })));
  return { moments, edges };
}

// 값으로 적어 둔다(예전 코드에 같은 시험을 돌려도 상자 계산이 아니라 배치 자체로 비교되게). 아래 시험이 fitBox와 같은지 본다.
const SCREENS = {
  1440: { x: 256, y: 181, w: 1166, h: 636 },
  1024: { x: 256, y: 176, w: 750, h: 509 },
  390: { x: 16, y: 196, w: 356, h: 491 }
};

test('#461 지도 상자 값은 실측 덮개로 만든 fitBox 결과와 같다', () => {
  assert.deepEqual(M.fitBox(1438, 833, { top: 165, left: 240 }, 16), SCREENS[1440]);
  assert.deepEqual(M.fitBox(1022, 701, { top: 160, left: 240 }, 16), SCREENS[1024]);
  assert.deepEqual(M.fitBox(388, 785, { top: 180, bottom: 82 }, 16), SCREENS[390]);
});

function check(points, box, radius, label, extra = [], fill = true) {
  const ids = Object.keys(points);
  for (const id of ids) {
    const p = points[id], r = radius(id);
    assert.ok(p.x - r >= box.x - 0.01 && p.x + r <= box.x + box.w + 0.01 && p.y - r >= box.y - 0.01 && p.y + r <= box.y + box.h + 0.01, `${label}: ${id} 상자 안`);
  }
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = points[ids[i]], b = points[ids[j]];
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= radius(ids[i]) + radius(ids[j]) - 0.01, `${label}: ${ids[i]}·${ids[j]} 겹침`);
    }
    for (const h of extra) assert.ok(Math.hypot(points[ids[i]].x - h.x, points[ids[i]].y - h.y) >= radius(ids[i]) + h.r - 0.01, `${label}: ${ids[i]}이 묶음 점과 겹침`);
  }
  const xs = ids.map(id => points[id].x), ys = ids.map(id => points[id].y);
  const l = Math.min(...xs) - box.x, r = box.x + box.w - Math.max(...xs), t = Math.min(...ys) - box.y, b = box.y + box.h - Math.max(...ys);
  if (fill && ids.length >= 5) {
    assert.ok((Math.max(...xs) - Math.min(...xs)) / box.w >= 0.7, `${label}: 가로 70% 이상 (${((Math.max(...xs) - Math.min(...xs)) / box.w * 100).toFixed(0)}%)`);
    assert.ok((Math.max(...ys) - Math.min(...ys)) / box.h >= 0.7, `${label}: 세로 70% 이상 (${((Math.max(...ys) - Math.min(...ys)) / box.h * 100).toFixed(0)}%)`);
  }
  assert.ok(Math.abs(l - r) <= box.w * 0.15 && Math.abs(t - b) <= box.h * 0.15, `${label}: 빈 띠 쏠림 (좌${l.toFixed(0)}·우${r.toFixed(0)}·위${t.toFixed(0)}·아래${b.toFixed(0)})`);
}

// #951 ②: 순간 8개 이하는 상자를 꽉 채우지 않고 화면 가운데 작은 무리로 모인다(선 ≤240px) — 예전 '70% 이상' 기준은
// 순간이 많은 판(15·40)에만 남긴다. 작은 판은 아래 '작은 무리' 시험이 가운데·상한으로 잰다.
// #2546 PC 개정: 넓은 상자(폭 >640px)에서는 작은 무리도 덩어리 상자 폭·높이가 상자의 70~85%가 되게 키운다 —
// 넓은 화면의 '선 ≤240px·무게중심 가운데' 기준은 걷고 '덩어리 상자 70~85%·덩어리 상자 가운데 ±10%'로 바꾼다(좁은 상자는 종전 기준 그대로).
for (const [screen, box] of Object.entries(SCREENS)) {
  for (const n of [5, 15, 40]) {
    if (n <= 8) {
      test(`#951 ② 그물형 ${screen}·순간 ${n}: 가운데 작은 무리(겹침 없음·상자 안)`, () => {
        const { moments } = exampleTree(n);
        const L = M.networkLayout(moments, { box, dotR: 5, firstR: 20, gap: 8, hubR: 9 });
        const firstId = moments.find(m => m.first).id;
        check(L.points, box, id => (id === firstId ? 20 : L.dotR), `작은 무리 ${screen}·${n}`, L.hubs.map(h => ({ x: h.x, y: h.y, r: L.hubR })), false);
        assert.ok(L.compact, '순간 8개 이하는 작은 무리 배치');
        const xs = Object.keys(L.points).map(id => L.points[id].x), ys = Object.keys(L.points).map(id => L.points[id].y);
        const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
        if (box.w > 640) {
          assert.ok(bw / box.w >= 0.7 && bw / box.w <= 0.85 && bh / box.h >= 0.7 && bh / box.h <= 0.85, `덩어리 상자 70~85% (가로 ${(bw / box.w * 100).toFixed(1)}%·세로 ${(bh / box.h * 100).toFixed(1)}%)`);
          const bcx = (Math.min(...xs) + Math.max(...xs)) / 2, bcy = (Math.min(...ys) + Math.max(...ys)) / 2;
          assert.ok(Math.abs(bcx - (box.x + box.w / 2)) <= box.w * 0.1 && Math.abs(bcy - (box.y + box.h / 2)) <= box.h * 0.1, `덩어리 상자 중심 가운데 ±10% (${bcx.toFixed(0)},${bcy.toFixed(0)})`);
        } else {
          assert.ok(bw <= 240 && bh <= 240, `선 상한 240px (${Math.round(bw)}×${Math.round(bh)})`);
          const cx = xs.reduce((a, b) => a + b, 0) / xs.length, cy = ys.reduce((a, b) => a + b, 0) / ys.length;
          assert.ok(Math.abs(cx - (box.x + box.w / 2)) <= box.w * 0.1 && Math.abs(cy - (box.y + box.h / 2)) <= box.h * 0.1, `무리 중심 가운데 ±10% (${cx.toFixed(0)},${cy.toFixed(0)})`);
        }
        assert.ok(!L.hubs.length, '작은 무리는 묶음 점을 그리지 않는다');
      });
      continue;
    }
    test(`#461 그물형 ${screen}·순간 ${n}: 상자 안·겹침 없음·70% 이상·쏠림 없음`, () => {
      const { moments } = exampleTree(n);
      const L = M.networkLayout(moments, { box, dotR: 5, firstR: 20, gap: 8, hubR: 9 });
      const firstId = moments.find(m => m.first).id;
      check(L.points, box, id => (id === firstId ? 20 : L.dotR), `그물 ${screen}·${n}`, L.hubs.map(h => ({ x: h.x, y: h.y, r: L.hubR })));
      assert.ok(L.dotR >= 3, '점이 너무 작아지지 않는다');
      if (Number(screen) >= 1024) assert.ok(L.cols >= L.rows, '넓은 화면은 가로로 펼친다');
      else assert.ok(L.rows >= L.cols, '세로로 긴 화면은 세로로 펼친다');
    });
    test(`#461 동심원 ${screen}·순간 ${n}: 상자 안·겹침 없음·70% 이상·쏠림 없음`, () => {
      const { moments, edges } = exampleTree(n);
      const nodeR = Number(screen) <= 640 ? 4.2 : 4.6;
      const L = M.concentricLayout(moments, edges, { box, nodeR, firstR: 20, gap: 8 });
      check(L.points, box, id => (id === L.firstId ? Math.min(1, L.scale) * 20 : L.dotR), `동심원 ${screen}·${n}`);
      assert.ok(L.dotR >= 3, '점이 너무 작아지지 않는다');
      assert.ok(L.maxLevel <= 16, `40개 예시가 수십 겹이 되지 않는다(${L.maxLevel}겹)`);
    });
  }
}

// #2546 PC: 순간 3·8개에서는 덩어리 상자 폭·높이가 넓은 상자의 70~85%이고, 순간이 많으면(40개) 종전 그물 배치 그대로 둔다.
for (const n of [3, 8]) {
  test(`#2546 PC 그물형 1440·순간 ${n}: 덩어리 상자 70~85%·덩어리 상자 중심 가운데·겹침 없음`, () => {
    const box = SCREENS[1440];
    const { moments, edges } = exampleTree(n);
    const L = M.networkLayout(moments, { box, viewportWidth: 1440, dotR: 5, firstR: 20, gap: 8, hubR: 9, edges });
    const firstId = moments.find(m => m.first).id;
    check(L.points, box, id => (id === firstId ? 20 : L.dotR), `PC 작은 무리 ${n}`, L.hubs.map(h => ({ x: h.x, y: h.y, r: L.hubR })), false);
    assert.ok(L.compact && !L.hubs.length, '순간 8개 이하는 작은 무리 배치(묶음 점 없음)');
    const xs = Object.values(L.points).map(p => p.x), ys = Object.values(L.points).map(p => p.y);
    const wp = (Math.max(...xs) - Math.min(...xs)) / box.w, hp = (Math.max(...ys) - Math.min(...ys)) / box.h;
    assert.ok(wp >= 0.7 && wp <= 0.85 && hp >= 0.7 && hp <= 0.85, `덩어리 상자 70~85% (가로 ${(wp * 100).toFixed(1)}%·세로 ${(hp * 100).toFixed(1)}%)`);
    const bcx = (Math.min(...xs) + Math.max(...xs)) / 2, bcy = (Math.min(...ys) + Math.max(...ys)) / 2;
    assert.ok(Math.abs(bcx - (box.x + box.w / 2)) <= box.w * 0.1 && Math.abs(bcy - (box.y + box.h / 2)) <= box.h * 0.1, `덩어리 상자 중심 가운데 ±10% (${bcx.toFixed(0)},${bcy.toFixed(0)})`);
  });
}

test('#461 이름표 자리: 우선순위대로, 서로·점과 겹치지 않게, 상자 안에만 — 자리가 없으면 뺀다', () => {
  const bounds = { x: 0, y: 0, w: 300, h: 200 };
  const cands = [
    { id: 'first', text: '여기서 시작 · 첫인상', x: 100, y: 100, r: 16, w: 110, h: 16, dir: { x: 0, y: -1 } },
    { id: 'b', text: '갈림길', x: 110, y: 104, r: 5, w: 40, h: 16, dir: { x: 1, y: 0 } },
    { id: 'edge', text: '아주 긴 이름표가 상자를 넘는다', x: 295, y: 195, r: 5, w: 280, h: 16, dir: { x: 1, y: 0 } },
    { id: 'c', text: '셋째', x: 60, y: 150, r: 5, w: 30, h: 16, dir: { x: -1, y: 0 } }
  ];
  const obstacles = [{ id: 'first', x: 100, y: 100, r: 16 }, { id: 'b', x: 110, y: 104, r: 5 }, { id: 'c', x: 60, y: 150, r: 5 }, { id: 'd', x: 140, y: 150, r: 5 }];
  const out = M.placeLabels(cands, obstacles, bounds);
  assert.equal(out[0].id, 'first', '첫 순간이 먼저 자리를 잡는다');
  assert.ok(out[0].rect.b <= 100 - 16, '바깥 방향(위)이 먼저');
  assert.ok(!out.some(o => o.id === 'edge'), '상자를 넘는 이름표는 뺀다');
  for (let i = 0; i < out.length; i++) {
    const a = out[i].rect;
    assert.ok(a.l >= 0 && a.r <= 300 && a.t >= 0 && a.b <= 200, `${out[i].id} 상자 안`);
    for (let j = i + 1; j < out.length; j++) { const b = out[j].rect; assert.ok(a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t, `${out[i].id}·${out[j].id} 이름표 겹침`); }
    for (const o of obstacles) { const cx = Math.max(a.l, Math.min(o.x, a.r)), cy = Math.max(a.t, Math.min(o.y, a.b)); assert.ok(Math.hypot(o.x - cx, o.y - cy) >= o.r, `${out[i].id}가 점 ${o.id}을 덮음`); }
  }
});


test('#1574 이름표는 상자 가장자리에서도 안으로 들어가 잘리지 않는다', () => {
  const bounds = { x: 20, y: 30, w: 260, h: 180 };
  const out = M.placeLabels([
    { id: 'right', text: '오른쪽 끝 이름표', x: 272, y: 80, r: 4, w: 90, h: 16, dir: { x: 1, y: 0 } },
    { id: 'bottom', text: '아래 끝 이름표', x: 80, y: 202, r: 4, w: 90, h: 16, dir: { x: 0, y: 1 } }
  ], [{ id: 'right', x: 272, y: 80, r: 4 }, { id: 'bottom', x: 80, y: 202, r: 4 }], bounds, { clamp: true });
  assert.equal(out.length, 2);
  for (const label of out) {
    const r = label.rect;
    assert.ok(r.l >= bounds.x && r.r <= bounds.x + bounds.w && r.t >= bounds.y && r.b <= bounds.y + bounds.h, `${label.id} 잘림 0`);
  }
});


test('#1259 시작 순간 이름표는 선분과 교차하지 않는 방향에 놓인다', () => {
 const bounds={x:0,y:0,w:500,h:350};
 const c={id:'first',text:'여기서 시작 · 긴 제목',x:200,y:150,r:20,w:180,h:16,dir:{x:1,y:0},avoidEdges:true};
 const segments=[{a:{x:200,y:150},b:{x:450,y:160},pad:3}];
 const plain=M.placeLabels([c],[],bounds);
 assert.ok(plain[0].rect.l>200,'기존 우선 방향은 오른쪽');
 const out=M.placeLabels([c],[],bounds,{segments});
 assert.equal(out.length,1,'시작 제목을 유지한다');
 assert.ok(out[0].rect.r<200||out[0].rect.b<147||out[0].rect.t>163,'교차하지 않는 방향');
});

test('휴대폰 시작 이름표는 점 아래에 붙은 채 옆 연결선을 가리지 않는 자리를 고른다', () => {
  const bounds = { x: 0, y: 0, w: 240, h: 90 };
  const root = { id: 'root', text: '여기서 시작', x: 100, y: 20, r: 15, w: 100, h: 16, adjacent: true };
  const options = { slideRoot: true, avoidLimit: 1000 };
  const [plain] = M.placeLabels([root], [], bounds, options);
  assert.equal(plain.rect.l, 50, '빈 곳에서는 가로 가운데를 유지한다');
  const segments = [{ a: { x: 40, y: 65 }, b: { x: 54, y: 36 } }];
  const [moved] = M.placeLabels([root], [], bounds, { ...options, segments });
  assert.equal(moved.rect.t, plain.rect.t, '점 아래의 가까운 자리를 유지한다');
  assert.ok(moved.rect.l - 5 > 54 && moved.rect.l < root.x && moved.rect.r > root.x);
});

test('#2290 이름표는 자기 점에서 8px 이내의 자리 중 선·점과 가장 덜 겹치는 곳에 놓인다', () => {
  const bounds = { x: 0, y: 0, w: 400, h: 300 };
  const c = { id: 't', text: '순간 47', x: 200, y: 150, r: 5, w: 60, h: 16, dir: { x: 1, y: 0 } };
  const obstacles = [{ id: 't', x: 200, y: 150, r: 5 }, { id: 'block', x: 240, y: 150, r: 10 }];
  const segments = [{ a: { x: 200, y: 150 }, b: { x: 380, y: 150 }, pad: 3 }];
  const out = M.placeLabels([c], obstacles, bounds, { segments, clamp: true });
  assert.equal(out.length, 1);
  const r = out[0].rect;
  const cx = Math.max(r.l, Math.min(200, r.r)), cy = Math.max(r.t, Math.min(150, r.b));
  assert.ok(Math.hypot(200 - cx, 150 - cy) - 5 <= 8, `점 가장자리에서 8px 이내(${Math.round(Math.hypot(200 - cx, 150 - cy) - 5)})`);
  assert.ok(r.r < 197 || r.t > 153 || r.b < 147, `오른쪽 선 위에 놓지 않는다(${JSON.stringify(r)})`);
});

test('#2290 모든 자리가 겹치면 줄여서 …로 붙이고, 선택하면 전체 이름표를 보인다', () => {
  const bounds = { x: 0, y: 0, w: 300, h: 200 };
  const c = { id: 't', text: '아주 긴 이름표 텍스트', x: 150, y: 100, r: 5, w: 120, h: 16, dir: { x: 1, y: 0 } };
  const obstacles = [
    { id: 't', x: 150, y: 100, r: 5 },
    { id: 'r', x: 185, y: 100, r: 10 }, { id: 'l', x: 110, y: 100, r: 10 },
    { id: 'a', x: 150, y: 75, r: 10 }, { id: 'b', x: 150, y: 125, r: 10 }
  ];
  const out = M.placeLabels([c], obstacles, bounds);
  assert.equal(out.length, 1, '줄인 이름표가 남는다');
  assert.equal(out[0].text, '…');
  assert.equal(out[0].truncated, true);
  const rect = out[0].rect;
  assert.ok(rect.l >= 0 && rect.r <= 300 && rect.t >= 0 && rect.b <= 200, '줄인 이름표도 상자 안');
  const cx = Math.max(rect.l, Math.min(150, rect.r)), cy = Math.max(rect.t, Math.min(100, rect.b));
  assert.ok(Math.hypot(150 - cx, 100 - cy) - 5 <= 8, '줄인 이름표도 점에서 8px 이내');
  // 선택한 순간은 선을 젓는 정도만 겹치면 전체 이름표를 그대로 보인다.
  const c2 = { id: 's', text: '선택한 긴 이름표', x: 60, y: 100, r: 5, w: 120, h: 16, dir: { x: 1, y: 0 } };
  const seg = [{ a: { x: 60, y: 100 }, b: { x: 290, y: 100 }, pad: 3 }];
  const obs2 = [{ id: 's', x: 60, y: 100, r: 5 }, { id: 'a', x: 60, y: 75, r: 10 }, { id: 'b', x: 60, y: 125, r: 10 }];
  const sel = M.placeLabels([c2], obs2, bounds, { segments: seg, selectedId: 's' });
  assert.equal(sel.length, 1);
  assert.equal(sel[0].text, '선택한 긴 이름표', '선택하면 전체를 보인다');
  assert.ok(!sel[0].truncated);
  const unsel = M.placeLabels([c2], obs2, bounds, { segments: seg });
  assert.equal(unsel[0].text, '…', '선택하지 않으면 가장 덜 겹치는 자리에서 줄여 보인다');
});
