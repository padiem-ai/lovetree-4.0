// 기억 보드 계산 한 벌 시험(#231). 화면이 부르는 같은 파일(board-model.js)을 그대로 실행해 검사한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// 화면과 같은 조건: 일반 스크립트가 window.LT58Model 하나를 남긴다.
globalThis.window = globalThis;
import '../public/v41/html-escape.mjs'; // A-15: 글자 막기 정본을 먼저 등록한다.
await import('../public/v41/views/board/board-model.js');
const M = globalThis.LT58Model;
const BOARD = fs.readFileSync(new URL('../public/v41/views/board/board.js', import.meta.url), 'utf8');
const EXTRAS = ['board-filters.js', 'board-extras.js', 'board-selection.js', 'board-cinema.js'].map(file =>
  fs.readFileSync(new URL(`../public/v41/views/board/${file}`, import.meta.url), 'utf8')).join('\n');

test('0. 보드 한 벌: 화면이 부르는 함수가 전부 있다', () => {
  assert.deepEqual(Object.keys(M).sort(), ['ORDER_Y_BASE', 'boardSize', 'boardWindowOf', 'cinemaBeats', 'clampView', 'collectPath', 'contentBox', 'dateDescOrder', 'decorationMotion', 'detailButtonState', 'editGuard', 'escapeHTML', 'filterVisible', 'fitBox', 'fitViewBox', 'fitZoom', 'gridColumns', 'gridPosition', 'gridRowTops', 'inBoardWindow', 'isOrderY', 'isPinboardSlot', 'maxCreatedOrder', 'nextConnections', 'orderFromSaved', 'orderOfMoments', 'pinboardSpread', 'rememberView', 'savedView', 'settleColumnGaps', 'slotOf', 'stackLayout', 'startView', 'visibleCards']);
  for (const fn of Object.keys(M)) assert.ok(typeof M[fn] === 'function' || fn === 'ORDER_Y_BASE', fn); // #619-6: ORDER_Y_BASE는 순서 상수(함수가 아니다)
});

test('1. 바둑판 칸 수: 화면 폭이 정한다(#582·#1434) — 1440은 4칸, 390은 2칸, 1920은 6칸(상한)', () => {
  assert.equal(M.gridColumns(1440), 4);
  assert.equal(M.gridColumns(390), 2);
  assert.equal(M.gridColumns(360), 2);
  assert.equal(M.gridColumns(320), 1);
  assert.equal(M.gridColumns(1920), 6);
  assert.equal(M.gridColumns(0), 1);
});

test('2. 바둑판 순서: 날짜 최신순, 같은 날짜면 최근에 만든 순간부터(#582)', () => {
  const ms = [
    { id: 'a', date: '2026-01-02', createdOrder: 1 },
    { id: 'b', date: '2026-01-05', createdOrder: 2 },
    { id: 'c', date: '2026-01-02', createdOrder: 3 },
    { id: 'd', date: '', createdOrder: 9 }
  ];
  assert.deepEqual(M.dateDescOrder(ms), ['b', 'c', 'a', 'd']);
});

test('3. 바둑판 자리: 저장 자리는 그대로 남고(#395 계약) 나머지를 빈 칸에 채운다, 세로 간격은 예약 높이+여백(#553)', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
  const saved = new Map([['a', { col: 2, row: 0 }]]);
  const r = M.pinboardSpread(ids, { cols: 4, saved });
  // a는 사람이 꽂은 자리(2,0)에 그대로, b·c·d가 나머지 첫 줄을 채운다.
  assert.deepEqual(r.get('a'), { col: 2, row: 0 });
  assert.deepEqual(r.get('b'), { col: 0, row: 0 });
  assert.deepEqual(r.get('c'), { col: 1, row: 0 });
  assert.deepEqual(r.get('d'), { col: 3, row: 0 });
  assert.deepEqual(r.get('e'), { col: 0, row: 1 });
  assert.deepEqual(r.get('i'), { col: 0, row: 2 });
  // 자리가 겹치지 않는다.
  const keys = [...r.values()].map((s) => s.col + ':' + s.row);
  assert.equal(new Set(keys).size, keys.length);
  // 줄의 y: 그 줄의 최대 예약 높이 + 여백(#553 규칙) — YouTube(480)가 있는 줄은 516px 간격이 된다.
  const slots2 = new Map([['a', { col: 0, row: 0 }], ['b', { col: 0, row: 1 }], ['c', { col: 1, row: 1 }]]);
  const tops = M.gridRowTops(slots2, (id) => (id === 'a' ? 480 : 424));
  assert.deepEqual(tops, [150, 666], '첫 줄은 480+36 간격으로 벌어진다');
  assert.deepEqual(M.gridPosition(0, tops[0], 0), { x: 150, y: 150, rot: -2 });
  assert.deepEqual(M.gridPosition(1, tops[1], 1), { x: 450, y: 666, rot: 0 });
  // 같은 열 위아래 간격은 위 카드의 예약 높이 이상이다(겹침 없음).
  assert.ok(tops[1] - tops[0] >= 480);
  // 픽셀 → 슬롯(끌어 꽂기): 같은 규칙으로 되새긴다.
  assert.deepEqual(M.slotOf(460, 610), { col: 1, row: 1 });
  assert.deepEqual(M.slotOf(-50, -50), { col: 0, row: 0 });
});

test('4. 전체 맞춤 배율: 여백 40px·최대 0.92배', () => {
  assert.equal(M.fitZoom(1440, 900), Math.min(1400 / 2400, 860 / 2200, 0.92));
  assert.equal(M.fitZoom(390, 800), Math.min(350 / 2400, 760 / 2200, 0.92));
  assert.equal(M.fitZoom(6000, 6000), 0.92);
});

test('6. 지우기 분기: 예시 판본은 지우고, 실제 기록은 읽기 전용 안내만 한다', () => {
  assert.deepEqual(M.editGuard(true), { blocked: false, message: '' });
  const guard = M.editGuard(false);
  assert.equal(guard.blocked, true);
  assert.equal(guard.message, '읽기 전용에서는 연결을 변경할 수 없어요.');
  // #582: 연결 지우기는 지도가 맡는다 — 보드 모델은 지우기 허용 판단만 남긴다.
});

test('7. 화면(board.js)은 같은 계산을 다시 구현하지 않고 이 한 벌을 부른다', () => {
  // 예전 중복 계산이 남아 있지 않다.
  assert.doesNotMatch(BOARD, /x:150\+\(i%8\)\*280/);
  assert.doesNotMatch(BOARD, /Math\.min\(\(vw-40\)\/2400/);
  assert.doesNotMatch(BOARD, /Math\.min\(140,55\+Math\.abs\(dx\)\*\.08\)/);
  assert.doesNotMatch(BOARD, /connections\.filter\(c=>c\.id!==selectedConn\)/);
  assert.doesNotMatch(BOARD, /function esc\(s\)/);
  // 부르는 자리(6곳)가 있다.
  for (const call of ['LT58Model.escapeHTML', 'LT58Model.gridColumns', 'LT58Model.gridPosition', 'LT58Model.fitZoom', 'LT58Model.editGuard']) {
    assert.ok(BOARD.includes(call), call);
  }
  const layout = M.stackLayout(['m1','m2','m3'], { cols: 2, reservedOf: () => 240 });
  assert.deepEqual([...layout.entries()], [['m1',{col:0,y:150}], ['m2',{col:1,y:150}], ['m3',{col:0,y:426}]], 'visible stack order and reserved spacing are retained');
  // #582: 줄 그리기는 사라진다 — 실 계산(threadPath)을 부르는 곳도 없다.
  assert.doesNotMatch(BOARD, /LT58Model\.threadPath/);
  assert.match(BOARD, /toast\(guard\.message\)/);
});

test('8. 경로 수집: 부모 연결을 따라가고, 순환·끊김에서 멈춘다', () => {
  const cons = [
    { id: 'c1', kind: 'parent', a: 'm1', b: 'm2' },
    { id: 'c2', kind: 'parent', a: 'm2', b: 'm3' },
    { id: 'r1', kind: 'related', a: 'm1', b: 'm9' },
    { id: 'c3', kind: 'parent', a: 'm3', b: 'm1' } // 순환
  ];
  // 순환으로 돌아오면 그 연결까지 기록하고 멈춘다(예전 규칙 그대로).
  assert.deepEqual(M.collectPath('m1', 5, cons), { ids: ['m1', 'm2', 'm3'], cons: ['c1', 'c2', 'c3'] });
  assert.deepEqual(M.collectPath('m3', 5, cons), { ids: ['m3', 'm1', 'm2'], cons: ['c3', 'c1', 'c2'] });
  // 갈래가 여럿이면 첫 연결을 따른다(예전과 같은 규칙).
  const two = [{ id: 'a', kind: 'parent', a: 'm1', b: 'm2' }, { id: 'b', kind: 'parent', a: 'm1', b: 'm3' }];
  assert.deepEqual(M.collectPath('m1', 5, two).ids, ['m1', 'm2']);
  // 상한(순간 수)을 넘겨 돌지 않는다.
  const loop = [{ id: 'x', kind: 'parent', a: 'm1', b: 'm2' }, { id: 'y', kind: 'parent', a: 'm2', b: 'm1' }];
  assert.ok(M.collectPath('m1', 3, loop).ids.length <= 3);
});

test('9. 다음/이전 후보: 고른 순간에 이어진 부모 연결만 고른다', () => {
  const cons = [
    { id: 'c1', kind: 'parent', a: 'm1', b: 'm2' },
    { id: 'c2', kind: 'parent', a: 'm1', b: 'm3' },
    { id: 'r1', kind: 'related', a: 'm1', b: 'm4' },
    { id: 'c3', kind: 'parent', a: 'm3', b: 'm1' }
  ];
  assert.deepEqual(M.nextConnections('next', 'm1', cons).map((c) => c.id), ['c1', 'c2']);
  assert.deepEqual(M.nextConnections('prev', 'm1', cons).map((c) => c.id), ['c3']);
  assert.deepEqual(M.nextConnections('next', 'zzz', cons), []);
});

test('10. 상세 버튼 상태: 연결이 없으면 잠그고 안내 문구를 붙인다', () => {
  assert.deepEqual(M.detailButtonState([], []), { nextDisabled: true, nextTitle: '다음으로 연결된 순간이 없어요', prevDisabled: true });
  assert.deepEqual(M.detailButtonState([{}], [{}]), { nextDisabled: false, nextTitle: '', prevDisabled: false });
});

test('11. 시네마 비트: 순간·연결·이유·갈림·마무리 순서와 길이', () => {
  const moments = [{ id: 'm1', first: true }, { id: 'm2' }];
  const cons = [{ id: 'c1', kind: 'parent', a: 'm1', b: 'm2' }, { id: 'c2', kind: 'parent', a: 'm1', b: 'm3' }];
  const beats = M.cinemaBeats(['m1', 'm2'], moments, cons);
  assert.deepEqual(beats.map((b) => b.type), ['moment', 'connection', 'why', 'branch', 'moment', 'bloom', 'final']);
  assert.equal(beats[0].label, '첫 순간');
  assert.equal(beats[0].dur, 2200);
  assert.equal(beats[1].cid, 'c1');
  assert.equal(beats[1].dur, 2300);
  assert.equal(beats[4].label, 'NEXT 순간');
  assert.equal(beats[4].dur, 1800);
  assert.equal(beats[5].dur, 2300);
  assert.equal(beats[6].dur, 999999);
  // 빈 경로에서도 마무리 비트는 남는다(예전과 같은 모양).
  assert.deepEqual(M.cinemaBeats([], moments, cons).map((b) => b.type), ['bloom', 'final']);
});

test('12. board-extras.js는 같은 계산을 다시 구현하지 않고 한 벌을 부른다', () => {
  assert.doesNotMatch(EXTRAS, /while\(guard\+\+<moments\.length\)/);
  assert.doesNotMatch(EXTRAS, /connections\.filter\(c=>c\.kind==='parent'&&\(dir==='next'/);
  assert.doesNotMatch(EXTRAS, /beats\.push\(\{type:'moment'/);
  assert.doesNotMatch(EXTRAS, /\$\('#nextMoment'\)\.disabled=outs\.length===0/);
  for (const call of ['LT58Model.collectPath', 'LT58Model.nextConnections', 'LT58Model.detailButtonState', 'LT58Model.cinemaBeats']) {
    assert.ok(EXTRAS.includes(call), call);
  }
});

// 13. 목록 필터 판정 — 분기 표(PR 본문) 그대로.
//  미디어 \ 키워드 | all          | 키워드 있음
//  all            | 모두 보임     | 그 키워드를 가진 순간만
//  first          | first인 순간만 | first 이고 키워드도 있는 순간만
//  unconnected    | 연결 없는 순간 | 연결 없고 키워드도 있는 순간
//  recent         | 최근 3개(최대-2 이상) | 최근 3개 중 키워드 있는 순간
//  photo/video/note(link 등) | 그 종류만 | 그 종류 + 키워드
test('13. 목록 필터 판정: 미디어 × 키워드 조건을 표대로 본다', () => {
  const connections = [{ id: 'c1', a: 'm1', b: 'm2' }];
  const mk = (id, extra = {}) => ({ id, type: 'photo', originalType: 'photo', createdOrder: 1, keywords: [], ...extra });
  const m1 = mk('m1', { first: true, createdOrder: 1, keywords: ['첫만남'] });
  const m2 = mk('m2', { createdOrder: 2, keywords: ['무대'] });
  const m3 = mk('m3', { type: 'video', originalType: 'video', createdOrder: 3, keywords: ['첫만남', '무대'] });
  const m4 = mk('m4', { type: 'note', originalType: 'note', createdOrder: 4, keywords: [] });
  const all = [m1, m2, m3, m4];
  const maxOrder = M.maxCreatedOrder(all);
  assert.equal(maxOrder, 4);
  const visible = (filter, keyword = 'all') => all.filter((m) => M.filterVisible(m, { mediaFilter: filter, keywordFilter: keyword, maxOrder }, connections)).map((m) => m.id);

  assert.deepEqual(visible('all'), ['m1', 'm2', 'm3', 'm4']);
  assert.deepEqual(visible('all', '무대'), ['m2', 'm3']);
  assert.deepEqual(visible('first'), ['m1']);
  assert.deepEqual(visible('first', '첫만남'), ['m1']);
  assert.deepEqual(visible('first', '무대'), []);
  assert.deepEqual(visible('unconnected'), ['m3', 'm4']);
  assert.deepEqual(visible('unconnected', '무대'), ['m3']);
  assert.deepEqual(visible('recent'), ['m2', 'm3', 'm4']);
  assert.deepEqual(visible('recent', '첫만남'), ['m3']);
  assert.deepEqual(visible('video'), ['m3']);
  assert.deepEqual(visible('note', '무대'), []);
  assert.deepEqual(visible('photo', '무대'), ['m2']);
  // 종류 판정은 originalType이 없으면 type으로 대신한다.
  assert.equal(M.filterVisible({ id: 'x', type: 'video', createdOrder: 1 }, { mediaFilter: 'video' }, []), true);
  // 필터 값이 없으면(요소 미존재) 전체로 본다 — 예전 `|| 'all'`과 같다.
  assert.equal(M.filterVisible(m1, {}, []), true);
  // 기록 종류(예시/실제)로 갈리지 않는다: 판정 함수에 그런 입력이 없다.
  assert.deepEqual(Object.keys(M).filter((k) => /example|demo|real/i.test(k)), []);
});

test('16. 상시 루프·무한 글로우 애니메이션이 남아 있지 않다(#346 강도 가드)', () => {
  const CSS = fs.readFileSync(new URL('../public/v41/views/board/board.css', import.meta.url), 'utf8');
  assert.ok(!EXTRAS.includes('livingThreadLoop'), '상시 rAF 루프 이름이 남아 있으면 실패');
  assert.ok(!/requestAnimationFrame\(livingThreadLoop\)/.test(EXTRAS), '자기 자신을 다시 거는 루프가 없어야 한다');
  assert.ok(!EXTRAS.includes('LT58Model.threadRedrawStep'), '#582: 줄이 없으므로 실 다시 그리기 예약 판정도 함께 거둔다');
  assert.equal(M.decorationMotion({ dragging: true }), 'paused', 'dragging pauses decorative motion without a no-op scheduling hook');
  assert.doesNotMatch(EXTRAS, /el\.style\.top=m\.y\+'px';rerenderThreads\(\)/, '드래그에서 매 이동마다 바로 그리지 않는다');
  const glow = CSS.match(/\.spaceGlow\{([^}]*)\}/)?.[1] || '';
  assert.ok(glow, '.spaceGlow 규칙이 있어야 한다');
  assert.doesNotMatch(glow, /animation/, '큰 흐림 배경에 무한 애니메이션을 걸지 않는다');
  assert.ok(!CSS.includes('@keyframes spaceBreath'), 'spaceBreath 키프레임이 남아 있으면 실패');
});

test('17. 장식 애니메이션 정지 판정(#346 2단계): 이동·확대·드래그·터치 중에는 멈춘다', () => {
  assert.equal(M.decorationMotion({}), 'running');
  assert.equal(M.decorationMotion(), 'running', '입력 없음 = 그대로 흐른다');
  assert.equal(M.decorationMotion({ pan: true }), 'paused');
  assert.equal(M.decorationMotion({ pinch: true }), 'paused');
  assert.equal(M.decorationMotion({ dragging: true }), 'paused');
  assert.equal(M.decorationMotion({ touches: 2 }), 'paused');
  assert.equal(M.decorationMotion({ touches: 0 }), 'running');
  assert.equal(M.decorationMotion({ pan: true, dragging: true, touches: 1 }), 'paused');
});

test('18. 정지 배선: 셸이 decor-paused를 토글하고, CSS가 장식 애니메이션만 멈춘다', () => {
  const CSS = fs.readFileSync(new URL('../public/v41/views/board/board.css', import.meta.url), 'utf8');
  assert.match(EXTRAS, /LT58Model\.decorationMotion\(\{\s*pan:\s*!!pan,\s*pinch:\s*!!pinch,\s*dragging:\s*!!drag,\s*touches:\s*boardTouches\.size\s*\}\)/, '판정 한 벌을 쓴다');
  assert.match(EXTRAS, /classList\.toggle\('decor-paused'/, '클래스 토글이 있다');
  assert.match(EXTRAS, /addEventListener\('pointerdown',\s*\(\)\s*=>\s*queueMicrotask\(applyDecorMotion\)\)/, '손을 대면 적용');
  assert.match(EXTRAS, /addEventListener\('pointerup',\s*\(\)\s*=>\s*queueMicrotask\(applyDecorMotion\)\)/, '손을 떼면 해제');
  assert.match(CSS, /body\.decor-paused \.pin::after\{animation-play-state:paused\}/, 'the rendered pin pulse pauses while moving');
});

test('14. board-extras.js는 필터 판정을 다시 구현하지 않고 한 벌을 부른다', () => {
  assert.doesNotMatch(EXTRAS, /ok\s*=\s*\(m\.createdOrder\s*\|\|\s*0\)\s*>=\s*maxOrder\s*-\s*2/);
  assert.doesNotMatch(EXTRAS, /ok\s*=\s*!\s*connections\.some\(c\s*=>\s*c\.a\s*===\s*m\.id\s*\|\|\s*c\.b\s*===\s*m\.id\)/);
  assert.doesNotMatch(EXTRAS, /ok\s*=\s*ok\s*&&\s*\(m\.keywords\s*\|\|\s*\[\]\)\.includes\(kf\)/);
  assert.doesNotMatch(EXTRAS, /maxOrder\s*=\s*Math\.max\(\s*\.\.\.\s*moments\.map\(m\s*=>\s*m\.createdOrder/);
  assert.match(EXTRAS, /LT58Model\.filterVisible\(m,\s*state,\s*connections\)/);
  // #1890: 필터 상태는 보드 본문의 한 벌(currentFilterState)에서 만들어 창 밖에서 새로 그린 카드도 같은 판정을 받는다.
  assert.ok(EXTRAS.includes('currentFilterState()'));
  assert.ok(BOARD.includes('LT58Model.maxCreatedOrder(moments)'));
  // DOM 반영(클래스 토글)은 화면에 그대로 남는다.
  assert.match(EXTRAS, /el\.classList\.toggle\('filteredOut',\s*!ok\)/);
});

test('처음 배치(#395 → #582 바둑판): 관계를 버려도 처음 꽂힌 자리는 남는다 — 저장 자리가 있으면 그 칸을 쓴다', () => {
  const ids = Array.from({ length: 14 }, (_, i) => 'm' + i);
  // 관계(줄)는 이제 배치에 아무 영향이 없다: 같은 입력이면 edges와 무관하게 같은 자리.
  const saved = new Map([['m0', { col: 0, row: 0 }], ['m1', { col: 3, row: 1 }]]);
  const withEdges = M.pinboardSpread(ids, { cols: 4, saved: new Map(saved) });
  const noEdges = M.pinboardSpread(ids, { cols: 4, saved: new Map(saved) });
  assert.deepEqual(withEdges.get('m1'), noEdges.get('m1'));
  assert.deepEqual(withEdges.get('m1'), { col: 3, row: 1 });
  // 나머지는 빈 칸에 순서대로 채워진다.
  assert.deepEqual(withEdges.get('m2'), { col: 1, row: 0 });
  assert.equal(withEdges.size, 14);
});

// #460 컴퓨터에서 보드를 읽을 수 있는 크기로 연다.
const chain = (n) => Array.from({ length: n }, (_, i) => ({ id: 'm' + i, x: 150 + i * 300, y: 150, w: 242, h: 300 }));
const grid = (n) => Array.from({ length: n }, (_, i) => ({ id: 'm' + i, x: 150 + (i % 7) * 300, y: 150 + Math.floor(i / 7) * 420, w: 242, h: 300 }));
const VP1440 = { w: 1440, h: 834 }, SAFE1440 = { x: 244, y: 12, w: 810, h: 810 };
const onScreen = (v, c) => ({ x: c.x * v.z + v.x, y: c.y * v.z + v.y, w: c.w * v.z, h: c.h * v.z });
const inside = (r, a) => r.x >= a.x - 0.5 && r.y >= a.y - 0.5 && r.x + r.w <= a.x + a.w + 0.5 && r.y + r.h <= a.y + a.h + 0.5;

test('#460 카드 묶음 사각형과 맞춤: 실제 순간이 있는 곳만 기준으로 한다', () => {
  assert.equal(M.contentBox([]), null);
  assert.deepEqual(M.contentBox([{ x: 100, y: 200, w: 242, h: 300 }, { x: 700, y: 200, w: 242, h: 300 }]), { x: 60, y: 160, w: 922, h: 380 });
  const v = M.fitBox({ x: 0, y: 0, w: 1000, h: 500 }, { x: 0, y: 0, w: 500, h: 500 }, 1);
  assert.equal(v.z, 0.5);
  assert.equal(v.y, 125); // 세로 가운데
  assert.equal(M.fitBox({ x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 1000, h: 1000 }, 0.92).z, 0.92);
});

test('#856: 전체 맞춤은 판 제목 자리도 함께 재는다 — 제목이 화면 왼쪽에서 잘리지 않는다', () => {
  // 실제로 잘리던 모양(1440·밤): 카드가 오른쪽으로 넓게 퍼져 있고 제목은 무대 왼편(88px)에 붙어 있다.
  const cards = [{ x: 340, y: 300, w: 242, h: 300 }, { x: 1200, y: 300, w: 242, h: 300 }, { x: 1700, y: 640, w: 242, h: 300 }];
  const title = { x: 88, y: 76, w: 290, h: 60 };
  const safe = { x: 16, y: 12, w: 1408, h: 936 };
  const without = M.fitViewBox(cards, null, safe, 0.92);
  assert.ok(88 * without.z + without.x < 24, `제목 없이 맞추면 제목이 잘린다(${(88 * without.z + without.x).toFixed(1)}px)`);
  const v = M.fitViewBox(cards, title, safe, 0.92);
  assert.ok(88 * v.z + v.x >= 24, `제목 왼편 ${(88 * v.z + v.x).toFixed(1)}px — 24px 이상`);
  // 제목을 넣었다고 카드가 칸을 벗어나지 않는다.
  const x1 = Math.max(...cards.map((c) => c.x + c.w));
  assert.ok(x1 * v.z + v.x <= safe.x + safe.w + 1, `맨 오른쪽 카드도 칸 안(${(x1 * v.z + v.x).toFixed(1)}px ≤ ${safe.x + safe.w})`);
  // 제목이 없으면(잰 전·없는 화면) 카드만 맞춘다 — 기존 계산과 같다.
  assert.deepEqual(M.fitViewBox(cards, null, safe, 0.92), M.fitBox(M.contentBox(cards), safe, 0.92));
  assert.equal(M.fitViewBox([], null, safe, 0.92), null);
});

test('#856: 처음 자리(초점 보기)에서도 판 제목이 화면 왼쪽에서 잘리지 않는다 — 초점 카드는 칸 안에 남는다', () => {
  // 넓은 판(맞춤 배율이 0.8 미만) → 초점 보기. 초점 카드가 오른쪽에 있으면 제목이 왼쪽 밖으로 밀렸다.
  // 제목을 지킬 자리가 있으면(초점 카드 오른쪽에 빈 칸이 있으면) 24px를 지킨다 — 카드를 우선해야 할
  // 만큼 자리가 없으면(초점 카드가 칸 오른쪽 끝에 닿았으면) 카드를 남긴다.
  const cards = [];
  for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) cards.push({ id: 'm' + (c * 3 + r), x: 340 + c * 560, y: 300 + r * 340, w: 242, h: 300 });
  const title = { x: 88, y: 76, w: 290, h: 60 };
  const safe = { x: 16, y: 12, w: 1408, h: 936 };
  const vp = { w: 1440, h: 960 };
  const v = M.startView({ viewport: vp, safe, cards, focusId: 'm2', firstId: 'm0', title });
  assert.notEqual(v.mode, 'user');
  assert.ok(88 * v.z + v.x >= 24, `제목 왼편 ${(88 * v.z + v.x).toFixed(1)}px — 24px 이상(모드 ${v.mode})`);
  // 초점 카드도 여전히 보이는 칸 안에 있다(제목을 지킨다고 카드를 내치지 않는다).
  const f = cards.find((c) => c.id === 'm2');
  assert.ok((f.x + f.w) * v.z + v.x <= safe.x + safe.w + 1, `초점 카드 오른편 ${( ((f.x + f.w) * v.z + v.x)).toFixed(1)}px ≤ ${safe.x + safe.w}`);
  assert.ok(f.x * v.z + v.x <= safe.x + safe.w, '초점 카드 왼편도 칸 안');
});

test('#460 처음 열 때(1440): 많은 트리는 0.8배(제목 12.8px)로 그 순간 근처, 적은 트리는 한눈에', () => {
  for (const n of [15, 40]) {
    const cards = grid(n);
    const v = M.startView({ viewport: VP1440, safe: SAFE1440, cards, focusId: 'm0' });
    assert.equal(v.mode, 'focus');
    assert.equal(v.z, 0.8);
    assert.ok(16 * v.z >= 12, '카드 제목 12px 이상');
    assert.ok(inside(onScreen(v, cards[0]), SAFE1440), '첫 순간이 도구·상세 창에 가리지 않는다');
    assert.ok(M.visibleCards(v, SAFE1440, cards) >= 6, '보이는 칸에 여러 장');
    // 판(흰 판)이 화면을 채운다: 위·아래·오른쪽 빈 띠 없음(왼쪽은 도구 창 뒤).
    assert.ok(48 * v.z + v.y <= 0 && 2152 * v.z + v.y >= VP1440.h && 2352 * v.z + v.x >= VP1440.w);
  }
  for (const n of [1, 3]) {
    const cards = chain(n);
    const v = M.startView({ viewport: VP1440, safe: SAFE1440, cards, focusId: 'm0' });
    assert.equal(v.mode, 'fit');
    assert.ok(v.z >= 0.8 && v.z <= 1, `${n}개: ${v.z}`);
    for (const c of cards) assert.ok(inside(onScreen(v, c), SAFE1440), `${n}개 모두 보인다`);
  }
  // 마지막으로 보던 순간(가운데쯤)이 있으면 그 근처를 연다.
  const cards = grid(40);
  const v = M.startView({ viewport: VP1440, safe: SAFE1440, cards, focusId: 'm24' });
  assert.ok(inside(onScreen(v, cards[24]), SAFE1440));
  // 세기 증명: 예전 전체 맞춤(무대 2400x2200)은 33%라 제목이 6px도 안 됐다.
  assert.ok(16 * M.fitZoom(1440, 834) < 6);
});

test('#460 처음 열 때(1024·순간 없음): 좁아도 그 순간은 보이고, 순간이 없으면 무대 전체', () => {
  const safe = { x: 244, y: 12, w: 394, h: 676 };
  const cards = chain(5);
  const v = M.startView({ viewport: { w: 1024, h: 700 }, safe, cards, focusId: 'm0' });
  assert.equal(v.z, 0.8);
  assert.ok(inside(onScreen(v, cards[0]), safe));
  const e = M.startView({ viewport: VP1440, safe: SAFE1440, cards: [] });
  assert.equal(e.mode, 'empty');
  assert.equal(e.z, M.fitZoom(1440, 834));
});

test('#460 판 채우기: 판이 칸보다 크면 빈 곳이 드러나지 않게 밀고, 작으면 그대로 둔다', () => {
  const rect = { x: 0, y: 0, w: 1000, h: 1000 }, area = { x: 0, y: 0, w: 500, h: 500 };
  assert.deepEqual(M.clampView({ z: 1, x: 100, y: -900 }, rect, area), { z: 1, x: 0, y: -500 });
  assert.deepEqual(M.clampView({ z: 0.2, x: 100, y: 50 }, rect, area), { z: 0.2, x: 100, y: 50 });
});

test('#460 보던 자리 기억: 트리별로 남기고, 최근 20개만, 이상한 값은 버린다', () => {
  let all = {};
  for (let i = 0; i < 25; i++) all = M.rememberView(all, 't' + i, { cx: 100.4, cy: 200.6, z: 0.8333 }, i);
  assert.equal(Object.keys(all).length, 20);
  assert.ok(!('t0' in all) && 't24' in all);
  assert.deepEqual(all.t24, { cx: 100, cy: 201, z: 0.833, t: 24 });
  assert.deepEqual(M.savedView(all.t24), { cx: 100, cy: 201, z: 0.833 });
  assert.equal(M.savedView(null), null);
  assert.equal(M.savedView({ cx: 1, cy: 2, z: 9 }), null);
  assert.equal(M.savedView({ cx: 'a', cy: 2, z: 1 }), null);
  // 같은 트리를 다시 쓰면 한 개로 남는다.
  all = M.rememberView(all, 't24', { cx: 5, cy: 6, z: 1 }, 99);
  assert.equal(Object.keys(all).length, 20);
  assert.deepEqual(M.savedView(all.t24), { cx: 5, cy: 6, z: 1 });
  assert.equal(M.visibleCards({ z: 1, x: 0, y: 0 }, { x: 0, y: 0, w: 500, h: 500 }, chain(5)), 2);
});

test('#460 화면은 처음 자리·전체 보기·기억을 이 계산으로 하고, 휴대폰(700 미만)은 지금 순간을 읽히는 배율로 둔다(#662)', () => {
  const DETAIL = fs.readFileSync(new URL('../public/v41/views/board/board-detail.js', import.meta.url), 'utf8');
  assert.match(BOARD, /LT58Model\.startView\(/);
  // #856: 전체 맞춤은 모델의 fitViewBox(제목 자리 포함)로 한다 — contentBox 직접 호출을 fitViewBox가 대신한다.
  assert.match(BOARD, /LT58Model\.fitViewBox\(/);
  assert.match(BOARD, /LT58Model\.rememberView\(/);
  // #662(CTO 지시): 좁은 판 초기 화면은 전체 맞춤(40장을 손톱만 하게 몰아 넣음)이 아니라 지금 순간 카드를
  // 읽히는 배율로 크게 보이는 초점 보기다. 판이 아직 없으면(모듈 로드 순서) 전체 맞춤으로 대체한다.
  // #1249: 일반 진입은 첫 카드부터 실제 스크롤, 명시한 순간 진입은 해당 카드에 초점.
  assert.match(BOARD, /function\s+boardStartView\(\{\s*reposition\s*=\s*false\s*\}\s*=\s*\{\}\)\s*\{\s*try\s*\{\s*boardStartViewInner\(\{\s*reposition\s*\}\);[\s\S]*?function\s+boardStartViewInner\(\{\s*reposition\s*=\s*false\s*\}\s*=\s*\{\}\)\s*\{\s*if\s*\(innerWidth\s*<\s*700\)\s*\{\s*const\s+bounds\s*=\s*mobileBoardBounds\(\);[\s\S]*?else\s+if\s*\(bounds\)\s*\{\s*view\.z\s*=\s*1;[\s\S]*?view\.y\s*=\s*boardSafeArea\(\)\.y\s*-\s*bounds\.top;\s*applyView\(false,\s*\{\s*reposition\s*\}\);/);
  assert.match(BOARD, /const\s+keepScroll\s*=\s*!reposition\s*&&\s*viewport\.classList\.contains\('board-scroll'\);\s*const\s+previousScrollTop\s*=\s*viewport\.scrollTop;[\s\S]*?viewport\.scrollTop\s*=\s*keepScroll\s*\?\s*previousScrollTop\s*:\s*Math\.max\(0,\s*mobileBoardBaseY\s*-\s*view\.y\)/);
  // #490: 숨은 프레임(폭 0)에서 한 맞춤은 '전체 보기'가 아니다 — 드러난 뒤 resize가 처음 자리(또는 기억한 자리)를 다시 계산한다.
  assert.match(BOARD, /function\s+boardResize\(\)\s*\{\s*if\s*\(innerWidth\s*<\s*700\s*\|\|\s*cinema\)\s*return;?\s*placeAll\(\);?\s*if\s*\(viewMode\s*===\s*'fit'\)\s*fitAll\(false,\s*\{\s*reposition:\s*false\s*\}\);?\s*else\s+boardStartView\(\);?\s*\}/, "boardResize: 저장 자리 없는 카드 재꽂기 포함")
  assert.match(DETAIL, /boardStartView\(\);applyPathHighlight\(\)/);
  // #2047: 40ms 뒤 다시 계산은 board.js의 예약 함수를 거친다 — 예약이 남아 있는 동안에는 판을 보이지 않는다.
  assert.match(EXTRAS, /scheduleBoardStartView\(40\)/);
  assert.match(BOARD, /function\s+scheduleBoardStartView\(ms\)\s*\{[\s\S]*?setTimeout\(\(\)\s*=>\s*\{[\s\S]*?boardStartView\(\);[\s\S]*?\},\s*ms\)/);
  assert.match(EXTRAS, /addEventListener\('resize',\s*boardResize\)/);
  // 저장소는 try로 감싼다(사생활 창·차단에서도 화면은 뜬다).
  assert.match(BOARD, /function\s+readBoardView\(\)\s*\{[\s\S]*?try\s*\{/);
  assert.match(BOARD, /function\s+writeBoardView\(v\)\s*\{[\s\S]*?try\s*\{/);
  // 확대 단추는 화면 가운데 기준.
  assert.match(BOARD, /\$\('#plusBtn'\)\.onclick\s*=\s*\(\)\s*=>\s*zoomAtCenter\(/);
});

test('#460 판 크기: 순간이 기본 무대 아래까지 놓이면 판을 늘려 카드가 판 밖에 떨어지지 않는다', () => {
  assert.deepEqual(M.boardSize([]), { w: 2400, h: 2200 });
  assert.deepEqual(M.boardSize(grid(15)), { w: 2400, h: 2200 });
  // 예시 트리처럼 아래로 길게 펼쳐진 경우(세로 5610까지)
  assert.deepEqual(M.boardSize([{ x: 150, y: 5610, w: 242, h: 300 }, { x: 1950, y: 360, w: 242, h: 300 }]), { w: 2400, h: 6100 });
  const cards = [...grid(7), { id: 'far', x: 150, y: 5610, w: 242, h: 300 }];
  const world = M.boardSize(cards);
  const v = M.startView({ viewport: VP1440, safe: SAFE1440, cards, world, focusId: 'm0' });
  assert.ok(2 * 48 + 0 <= world.h && (world.h - 48) * v.z + v.y >= VP1440.h, '판이 아래까지 채운다');
});

test('#460 상세 창이 열릴 때 초점은 옮기되 화면(.app)은 굴리지 않는다', () => {
  const a11y = fs.readFileSync(new URL('../public/v41/view-a11y.mjs', import.meta.url), 'utf8');
  assert.match(a11y, /\(focusables\(el\)\[0\] \|\| el\)\.focus\?\.\(\{ preventScroll: true \}\)/);
  // 닫힐 때의 초점 복귀(연 곳 또는 고른 순간 카드)도 화면을 굴리지 않는다.
  assert.match(a11y, /target\.focus\?\.\(\{ preventScroll: true \}\)/);
});

test('#1890 보이는 창: 2000순간 판에서 화면과 그 둘레 한 화면만 그린다 — 화면 안 카드는 빠짐없이 들어간다', () => {
  const ids = Array.from({ length: 2000 }, (_, i) => 'm' + i);
  const slots = M.stackLayout(ids, { cols: 4 });
  const boxes = ids.map(id => ({ id, x: slots.get(id).col * 300 + 150, y: slots.get(id).y, w: 242, h: 330 }));
  const view = { x: -400, y: -2600, z: 0.8 };
  const win = M.boardWindowOf(view, 1440, 900);
  const inside = boxes.filter(b => M.inBoardWindow(b, win));
  assert.ok(inside.length > 0 && inside.length < 150, `창 안 카드 ${inside.length}장`);
  const visibleX0 = -view.x / view.z, visibleX1 = visibleX0 + 1440 / view.z;
  const visibleY0 = -view.y / view.z, visibleY1 = visibleY0 + 900 / view.z;
  for (const b of boxes) {
    const onScreen = b.x < visibleX1 && b.x + b.w > visibleX0 && b.y < visibleY1 && b.y + b.h > visibleY0;
    if (onScreen) assert.ok(M.inBoardWindow(b, win), `화면 안 카드 ${b.id}가 창에 있다`);
  }
  assert.ok(inside.every(b => b.y + b.h > win.y0 - 40 && b.y < win.y1 + 40));
});

test('#1890 보이는 창: 작은 화면도 사방 600px 여분을 두고, 상자 가장자리 40px 여유를 본다', () => {
  const win = M.boardWindowOf({ x: 0, y: 0, z: 1 }, 390, 844);
  assert.equal(win.x0, -600);
  assert.equal(win.y0, -844);
  assert.equal(win.x1, 390 + 600);
  assert.equal(win.y1, 844 + 844);
  // 왼쪽 가장자리: 오른쪽 끝이 창 왼쪽(-600)에서 40px 여유 밖이면 빠진다.
  assert.equal(M.inBoardWindow({ x: -883, y: 10, w: 242, h: 330 }, win), false);
  assert.equal(M.inBoardWindow({ x: -881, y: 10, w: 242, h: 330 }, win), true);
  // 오른쪽 가장자리(x1 = 990): 왼쪽 끝이 990 + 40 = 1030 이상이면 빠진다.
  assert.equal(M.inBoardWindow({ x: 1029, y: 10, w: 242, h: 330 }, win), true);
  assert.equal(M.inBoardWindow({ x: 1031, y: 10, w: 242, h: 330 }, win), false);
});
