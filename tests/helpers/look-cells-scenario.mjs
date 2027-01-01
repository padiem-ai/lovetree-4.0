// 꾸미기의 칸만 바꾸기(#3376)를 메모리 저장소와 PostgreSQL 저장소에서 똑같이 돌려 보는 차례.
import assert from 'node:assert/strict';
import { createWorkspaceService } from '../../server/workspace-service.js';
import { createV5TreeExtrasService } from '../../server/v5-tree-extras-service.js';

export const PRODUCT = 'lovetree', TREE = 'treeCells3376', OTHER = 'treeOther3376', A = 'momentCellA1', B = 'momentCellB2', C = 'momentCellC3';
const CLOCK = '2026-12-30T00:00:00.000Z';
const moment = (id, parentId = null) => ({ id, parentId, links: [], createdAt: CLOCK, title: id, note: '한마디', emotion: '설렘', date: '2026-12-30', relation: parentId ? '이어' : '', url: '' });
const tree = (id, moments) => ({ id, subject: '가', title: id, openView: 'tree', coverMomentId: '', coverDesign: '', inbox: false, createdAt: CLOCK, updatedAt: CLOCK, moments });
export const cellsState = () => ({ version: 1, trees: [tree(TREE, [moment(A), moment(B, A), moment(C, A)]), tree(OTHER, [moment('momentOther1')])], prefs: {} });
export const SKY = ['letter', 'sky'], HEART = ['tv', 'heart'], NEWS = ['tv', 'news'], BLACK = ['letter', 'black'];
export const NOTES = { '2026-12-31': [{ t: '날짜 메모지', c: 1 }] };

// 한 회원의 트리 둘을 만들고, 저장과 읽기를 돌려준다. cells(set, was) 는 칸만 바꾸기, whole(looks) 는 통째 저장이다.
export async function cellsWorld({ workspaceRepo, extrasRepo, subjectId }) {
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT, treeExtras: extrasRepo });
  await workspace.write({ productId: PRODUCT, subjectId }, {
    state: cellsState(), expectedRevision: 0, clientKey: 'cells-' + subjectId
  });
  const service = createV5TreeExtrasService({ repo: extrasRepo, workspaceRepo, productId: PRODUCT });
  const put = (extras, treeId = TREE, who = subjectId) => service.write({ subjectId: who, body: { treeId, extras } });
  return {
    service, put,
    cells: async (set, was, treeId) => (await put({ lookCells: was ? { set, was } : { set } }, treeId)).looks,
    whole: async (looks, treeId) => (await put({ looks }, treeId)).looks,
    looks: async (treeId = TREE) => (await service.readOwn({ subjectId, treeId }))?.looks ?? null,
    raw: (treeId = TREE) => extrasRepo.get({ productId: PRODUCT, subjectId, treeId })
  };
}

// 두 저장소에서 같아야 하는 결과. 걸음마다 그때의 꾸미기를 적는다.
export async function cellsScenario(world) {
  const { cells, whole, looks, put } = world, out = {};
  await whole({ memoView: 'stick', feelNames: { b: '둘', a: '하나' }, mv: { [A]: SKY } });
  await whole({ dayNotes: NOTES });
  // 서로 다른 칸: 서로의 것을 모르는 두 기기가 차례로 보낸다
  await cells({ [`mv ${B}`]: HEART }); out.apart = await cells({ seeOrder: 'day' });
  // 늦게 닿은 저장: 앞의 둘을 모르는 기기의 칸이 나중에 닿는다
  out.late = await cells({ [`mv ${C}`]: NEWS });
  // 옛 값: 서버의 칸이 그대로일 때만 바꾼다. 열쇠의 차례가 달라도 같은 값이다
  out.same = await cells({ [`mv ${A}`]: BLACK, feelNames: { a: '첫째' } }, { [`mv ${A}`]: SKY, feelNames: { a: '하나', b: '둘' } });
  // 그사이 바뀐 칸은 버리고, 같은 요청의 다른 칸은 바꾼다
  out.moved = await cells({ [`mv ${A}`]: SKY, [`mv ${B}`]: NEWS, seeOrder: 'feel', paper: 'pink' }, { [`mv ${A}`]: SKY, [`mv ${B}`]: null, seeOrder: 'day', paper: null });
  // 지우기
  out.gone = await cells({ [`mv ${C}`]: null, feelNames: null, none: null });
  // 순간의 모양 전부: 옛 값과 함께 보내면 그사이 바뀐 순간은 그대로 둔다
  out.allOld = await cells({ mv: { [C]: SKY }, memoView: 'sub' }, { mv: { [A]: SKY, [B]: HEART }, memoView: 'stick' });
  out.all = await cells({ mv: {} });
  out.back = await cells({ mv: { [A]: SKY, [B]: HEART } });
  // 통째 저장은 전처럼 통째로 바꾸고, 날짜 메모지는 그대로 둔다
  out.whole = await whole({ memoView: 'letter', mv: { [B]: NEWS } });
  out.other = await cells({ [`mv momentOther1`]: SKY }, null, OTHER);
  out.view = Object.keys(await put({ lookCells: { set: { paper: 'mint' } } })).sort();
  out.last = await looks();
  return out;
}

export function checkCells(out) {
  assert.deepEqual(out.apart, { memoView: 'stick', feelNames: { a: '하나', b: '둘' }, mv: { [A]: SKY, [B]: HEART }, seeOrder: 'day', dayNotes: NOTES }, '서로 다른 칸은 둘 다 남고 날짜 메모지도 그대로다');
  assert.deepEqual(out.late.mv, { [A]: SKY, [B]: HEART, [C]: NEWS }, '늦게 닿아도 앞의 칸을 지우지 않는다');
  assert.deepEqual([out.same.mv[A], out.same.feelNames], [BLACK, { a: '첫째' }], '서버의 칸이 그대로면 옛 값도 바꾼다');
  assert.deepEqual([out.moved.mv[A], out.moved.mv[B], out.moved.seeOrder, out.moved.paper], [BLACK, HEART, 'feel', 'pink'], '그사이 바뀐 칸만 버린다');
  assert.deepEqual([out.gone.mv, 'feelNames' in out.gone, 'none' in out.gone], [{ [A]: BLACK, [B]: HEART }, false, false]);
  assert.deepEqual([out.allOld.mv, out.allOld.memoView], [{ [A]: BLACK, [C]: SKY }, 'sub'], '옛 값과 함께 보낸 전부 바꾸기: 그대로인 순간(B)은 지우고, 바뀐 순간(A)은 두고, 새 순간(C)은 넣는다');
  assert.deepEqual([out.all.mv, out.back.mv], [{}, { [A]: SKY, [B]: HEART }]);
  assert.deepEqual(out.whole, { memoView: 'letter', mv: { [B]: NEWS }, dayNotes: NOTES }, '통째 저장은 전과 같다');
  assert.deepEqual(out.other, { mv: { momentOther1: SKY } }, '줄이 없던 트리에도 칸만 넣는다');
  assert.deepEqual(out.last, { memoView: 'letter', mv: { [B]: NEWS }, paper: 'mint', dayNotes: NOTES });
}

// 같은 때 들어온 저장들: 서로 다른 칸이 모두 남는다
export async function cellsTogether(world, round) {
  const names = ['paper', 'tv', `mv ${A}`, `mv ${B}`], value = (i) => (names[i].startsWith('mv ') ? ['tv', 'r' + round + i] : 'r' + round + i);
  const before = await world.looks();
  await Promise.all(names.map((name, i) => (i === 0 ? world.put({ moments: { [C]: { memo: '메모 ' + round } } }) : world.cells({ [name]: value(i) }))));
  const after = await world.looks();
  for (let i = 1; i < names.length; i += 1) assert.deepEqual(names[i].startsWith('mv ') ? after.mv[names[i].slice(3)] : after[names[i]], value(i), round + '번째 ' + names[i]);
  assert.deepEqual([after.dayNotes, after.memoView], [before.dayNotes, before.memoView]);
  assert.equal((await world.raw()).moments[C].memo, '메모 ' + round, '같은 때의 메모 저장도 남는다');
}
