// #3113: 4.1 이 순간을 다른 트리로 옮기면 그 순간의 5 값도 같은 저장에서 따라간다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryV5TreeExtrasRepo } from '../server/testing/memory-v5-tree-extras-repo.js';
import { createV5TreeExtrasService } from '../server/v5-tree-extras-service.js';
import { momentMoves } from '../server/moment-extras-move.js';
import { createTree, addMoment, removeMoment } from '../public/v41/domain.mjs';

const PRODUCT = 'lovetree';
const CLOCK = '2026-12-01T00:00:00.000Z';
const LATER = '2026-12-02T00:00:00.000Z';
const base = { subject: '가', note: '한마디', emotion: '설렘', date: '2026-12-01', url: '' };

function principal(subjectId = 'owner') {
  return { productId: PRODUCT, subjectId };
}

function makeTree(title) {
  return createTree({ ...base, title }, CLOCK);
}

function withChild(tree) {
  const grown = addMoment(tree, { ...base, title: '옮길 순간', relation: '이어' }, tree.moments[0].id, CLOCK);
  return { tree: grown, rootId: grown.moments[0].id, momentId: grown.moments.at(-1).id };
}

function stateOf(...trees) {
  return { version: 1, trees, prefs: {} };
}

function relocated(from, to, momentId, createdAt = null) {
  const moment = from.moments.find((item) => item.id === momentId);
  const moved = { ...moment, parentId: to.moments[0].id, relation: '', links: [] };
  if (createdAt) moved.createdAt = createdAt;
  const nextFrom = { ...from, updatedAt: LATER, moments: from.moments.filter((item) => item.id !== momentId) };
  const nextTo = { ...to, updatedAt: LATER, moments: [...to.moments, moved] };
  return { from: nextFrom, to: nextTo, moment: moved };
}

function setup() {
  const repo = createMemoryWorkspaceRepo();
  const extras = createMemoryV5TreeExtrasRepo();
  let moves = 0;
  const real = extras.moveMomentValues.bind(extras);
  extras.moveMomentValues = (input, client) => {
    moves += 1;
    return real(input, client);
  };
  const service = createWorkspaceService({ repo, productId: PRODUCT, treeExtras: extras });
  const extrasService = createV5TreeExtrasService({ repo: extras, workspaceRepo: repo, productId: PRODUCT });
  const who = principal();
  const put = (state, expectedRevision, clientKey) => service.write(who, { state, expectedRevision, clientKey });
  const patch = (fields, expectedRevision, clientKey) => service.patch(who, { ...fields, expectedRevision, clientKey });
  return { repo, extras, extrasService, service, who, put, patch, moved: () => moves };
}

async function seedExtras(extras, who, treeId, momentId, rootId, { memoOpen = false, dest = false, prior = null } = {}) {
  const moments = dest
    ? (prior ? { [momentId]: prior } : {})
    : {
      [rootId]: { memo: '뿌리 메모', shape: '하트' },
      [momentId]: { memo: '비밀 메모', shape: '별', start: 1.25, hit: 2, end: 3.5, ticks: [{ line: 0, t: 1.5, who: '나' }] }
    };
  await extras.save({
    productId: who.productId, subjectId: who.subjectId, treeId,
    extras: {
      skin: dest ? 'mind' : 'book', memoOpen, stayMomentKey: dest ? '' : momentId,
      extra: {
        looks: dest ? {} : { shown: [momentId], board: { spots: { [momentId]: [1, 2, 3] }, ties: [{ a: rootId, b: momentId, why: '까닭' }] } },
        loose: dest ? [] : [{ memoKey: 'loose1', text: '떼어 둔 글', from: momentId }],
        moments
      }
    }
  });
}

test('같은 번호라도 만든 시각이 다르면 옮긴 것이 아니다', () => {
  const before = [{ id: 'a', moments: [{ id: 'm', createdAt: CLOCK }] }, { id: 'b', moments: [{ id: 'r', createdAt: CLOCK }] }];
  const moved = [{ id: 'a', moments: [] }, { id: 'b', moments: [{ id: 'r', createdAt: CLOCK }, { id: 'm', createdAt: CLOCK }] }];
  const reborn = [{ id: 'a', moments: [] }, { id: 'b', moments: [{ id: 'r', createdAt: CLOCK }, { id: 'm', createdAt: LATER }] }];
  const both = [{ id: 'a', moments: [{ id: 'm', createdAt: CLOCK }] }, { id: 'b', moments: [{ id: 'm', createdAt: CLOCK }] }];
  assert.deepEqual(momentMoves(before, moved), [{ id: 'm', from: 'a', to: 'b' }]);
  assert.deepEqual(momentMoves(before, reborn), []);
  assert.deepEqual(momentMoves(both, moved), []);
  assert.deepEqual(momentMoves(before, before), []);
});

test('작업 기록 저장이 그 순간의 값만 받는 트리로 옮긴다', async () => {
  const { extras, who, put, moved } = setup();
  const origin = withChild(makeTree('원래'));
  const dest = makeTree('받는');
  await put(stateOf(origin.tree, dest), 0, 'boot');
  await seedExtras(extras, who, origin.tree.id, origin.momentId, origin.rootId);
  const next = relocated(origin.tree, dest, origin.momentId);
  await put(stateOf(next.from, next.to), 1, 'move');
  const source = await extras.get({ ...who, treeId: origin.tree.id });
  const target = await extras.get({ ...who, treeId: dest.id });
  assert.equal(moved(), 1);
  assert.equal(source.moments[origin.momentId], undefined);
  assert.equal(source.moments[origin.rootId].memo, '뿌리 메모');
  assert.deepEqual(source.looks.shown, [origin.momentId]);
  assert.deepEqual(source.looks.board.spots[origin.momentId], [1, 2, 3]);
  assert.equal(source.looks.board.ties[0].b, origin.momentId);
  assert.equal(source.stayMomentKey, origin.momentId);
  assert.equal(source.loose[0].from, origin.momentId);
  assert.equal(source.skin, 'book');
  assert.equal(target.moments[origin.momentId].memo, '비밀 메모');
  assert.equal(target.moments[origin.momentId].shape, '별');
  assert.equal(target.moments[origin.momentId].start, 1.25);
  assert.deepEqual(target.moments[origin.momentId].ticks, [{ line: 0, t: 1.5, who: '나' }]);
  assert.equal(target.skin, '');
  assert.equal(target.memoOpen, false);
  assert.deepEqual(target.looks, {});
  assert.equal(target.stayMomentKey, '');
  assert.deepEqual(target.loose, []);
});

test('받는 트리에 값이 있으면 덮지 않고 한 번 더 옮겨도 같다', async () => {
  const { extras, who, put, moved } = setup();
  const origin = withChild(makeTree('원래'));
  const dest = makeTree('받는');
  await put(stateOf(origin.tree, dest), 0, 'boot');
  await seedExtras(extras, who, origin.tree.id, origin.momentId, origin.rootId);
  await seedExtras(extras, who, dest.id, origin.momentId, dest.moments[0].id, { dest: true, memoOpen: true, prior: { memo: '이미 있음', shape: '물방울' } });
  const next = relocated(origin.tree, dest, origin.momentId);
  await put(stateOf(next.from, next.to), 1, 'move');
  const target = await extras.get({ ...who, treeId: dest.id });
  const source = await extras.get({ ...who, treeId: origin.tree.id });
  assert.equal(target.moments[origin.momentId].memo, '이미 있음');
  assert.equal(target.moments[origin.momentId].shape, '물방울');
  assert.equal(target.memoOpen, true);
  assert.equal(target.skin, 'mind');
  assert.equal(source.moments[origin.momentId], undefined);
  assert.equal(moved(), 1);
  const again = extras.moveMomentValues({ productId: who.productId, subjectId: who.subjectId, moves: [{ id: origin.momentId, from: origin.tree.id, to: dest.id }] });
  assert.deepEqual(again, { updates: 0, inserts: 0 });
  assert.equal((await extras.get({ ...who, treeId: dest.id })).moments[origin.momentId].memo, '이미 있음');
});

test('5 가 옮기듯 메모를 연 트리로 가도 메모 글은 빼지 않는다', async () => {
  const { extras, who, put } = setup();
  const origin = withChild(makeTree('원래'));
  const dest = makeTree('받는');
  await put(stateOf(origin.tree, dest), 0, 'boot');
  await seedExtras(extras, who, origin.tree.id, origin.momentId, origin.rootId, { memoOpen: false });
  await seedExtras(extras, who, dest.id, origin.momentId, dest.moments[0].id, { dest: true, memoOpen: true });
  const next = relocated(origin.tree, dest, origin.momentId);
  await put(stateOf(next.from, next.to), 1, 'move');
  const target = await extras.get({ ...who, treeId: dest.id });
  assert.equal(target.memoOpen, true);
  assert.equal(target.moments[origin.momentId].memo, '비밀 메모');
});

test('부분 저장으로 옮겨도 같은 값이 간다', async () => {
  const { extras, who, put, patch } = setup();
  const origin = withChild(makeTree('원래'));
  const dest = makeTree('받는');
  await put(stateOf(origin.tree, dest), 0, 'boot');
  await seedExtras(extras, who, origin.tree.id, origin.momentId, origin.rootId);
  await seedExtras(extras, who, dest.id, origin.momentId, dest.moments[0].id, { dest: true });
  const next = relocated(origin.tree, dest, origin.momentId);
  await patch({ trees: { upsert: [next.from, next.to] } }, 1, 'patch-move');
  const target = await extras.get({ ...who, treeId: dest.id });
  assert.equal(target.moments[origin.momentId].memo, '비밀 메모');
  assert.equal(target.skin, 'mind');
  assert.equal((await extras.get({ ...who, treeId: origin.tree.id })).moments[origin.momentId], undefined);
});

test('순간을 지워도 5 값은 남고 되돌리면 다시 보인다', async () => {
  const { extras, extrasService, who, put, patch } = setup();
  const origin = withChild(makeTree('원래'));
  await put(stateOf(origin.tree), 0, 'boot');
  await seedExtras(extras, who, origin.tree.id, origin.momentId, origin.rootId);
  const removed = removeMoment(origin.tree, origin.momentId, LATER);
  const deleted = await put(stateOf(removed), 1, 'del');
  const hidden = await extrasService.readOwn({ subjectId: who.subjectId, treeId: origin.tree.id });
  const raw = await extras.get({ ...who, treeId: origin.tree.id });
  assert.equal(hidden.moments[origin.momentId], undefined);
  assert.equal(raw.moments[origin.momentId].memo, '비밀 메모');
  const entry = deleted.state.trash.find((item) => item.kind === 'moment' && item.momentId === origin.momentId);
  assert.ok(entry);
  await patch({ trashAction: { kind: 'restore', id: entry.id } }, deleted.revision, 'restore');
  const back = await extrasService.readOwn({ subjectId: who.subjectId, treeId: origin.tree.id });
  assert.equal(back.moments[origin.momentId].memo, '비밀 메모');
  assert.equal(back.moments[origin.momentId].shape, '별');
  assert.deepEqual(back.moments[origin.momentId].ticks, [{ line: 0, t: 1.5, who: '나' }]);
});

test('지우고 같은 번호로 다시 만들면 5 값은 따라가지 않는다', async () => {
  const { extras, who, put, moved } = setup();
  const origin = withChild(makeTree('원래'));
  const dest = makeTree('받는');
  await put(stateOf(origin.tree, dest), 0, 'boot');
  await seedExtras(extras, who, origin.tree.id, origin.momentId, origin.rootId);
  const next = relocated(origin.tree, dest, origin.momentId, LATER);
  await put(stateOf(next.from, next.to), 1, 'reborn');
  assert.equal(moved(), 0);
  assert.equal((await extras.get({ ...who, treeId: origin.tree.id })).moments[origin.momentId].memo, '비밀 메모');
  assert.equal(await extras.get({ ...who, treeId: dest.id }), null);
});

test('값 옮기기가 실패하면 작업 기록도 되돌아간다', async () => {
  const { repo, extras, who, put } = setup();
  const origin = withChild(makeTree('원래'));
  const dest = makeTree('받는');
  await put(stateOf(origin.tree, dest), 0, 'boot');
  await seedExtras(extras, who, origin.tree.id, origin.momentId, origin.rootId);
  extras.moveMomentValues = () => { throw new Error('값을 옮기지 못했다'); };
  const next = relocated(origin.tree, dest, origin.momentId);
  await assert.rejects(() => put(stateOf(next.from, next.to), 1, 'boom'), /값을 옮기지 못했다/);
  const loaded = await repo.load(who);
  assert.equal(loaded.revision, 1);
  assert.equal(loaded.doc.trees[0].moments.some((item) => item.id === origin.momentId), true);
  assert.equal((await extras.get({ ...who, treeId: origin.tree.id })).moments[origin.momentId].memo, '비밀 메모');
});

test('되묻기와 판이 어긋난 저장은 값을 다시 옮기지 않는다', async () => {
  const { extras, who, put, moved } = setup();
  const origin = withChild(makeTree('원래'));
  const dest = makeTree('받는');
  await put(stateOf(origin.tree, dest), 0, 'boot');
  await seedExtras(extras, who, origin.tree.id, origin.momentId, origin.rootId);
  const next = relocated(origin.tree, dest, origin.momentId);
  const saved = await put(stateOf(next.from, next.to), 1, 'move');
  const replay = await put(stateOf(next.from, next.to), 1, 'move');
  assert.equal(replay.revision, saved.revision);
  assert.equal(moved(), 1);
  const edited = stateOf(next.from, next.to);
  edited.trees[1].moments[0].note = '다른 내용';
  await assert.rejects(() => put(edited, 1, 'stale'), (error) => error.code === 'revision_conflict');
  assert.equal(moved(), 1);
  assert.equal((await extras.get({ ...who, treeId: dest.id })).moments[origin.momentId].memo, '비밀 메모');
});

test('두 기기가 같은 판으로 저장하면 이긴 쪽과 5 값이 맞다', async () => {
  const { repo, extras, who, put } = setup();
  const origin = withChild(makeTree('원래'));
  const dest = makeTree('받는');
  await put(stateOf(origin.tree, dest), 0, 'boot');
  await seedExtras(extras, who, origin.tree.id, origin.momentId, origin.rootId);
  const next = relocated(origin.tree, dest, origin.momentId);
  const noteEdit = stateOf(origin.tree, dest);
  noteEdit.trees[0].moments[0].note = '다른 기기';
  const [movedSave, otherSave] = await Promise.allSettled([
    put(stateOf(next.from, next.to), 1, 'device-a'),
    put(noteEdit, 1, 'device-b')
  ]);
  const fulfilled = [movedSave, otherSave].filter((item) => item.status === 'fulfilled');
  const rejected = [movedSave, otherSave].filter((item) => item.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, 'revision_conflict');
  const doc = (await repo.load(who)).doc;
  const onDest = doc.trees.find((tree) => tree.id === dest.id).moments.some((item) => item.id === origin.momentId);
  const source = await extras.get({ ...who, treeId: origin.tree.id });
  const target = await extras.get({ ...who, treeId: dest.id });
  if (onDest) {
    assert.equal(source.moments[origin.momentId], undefined);
    assert.equal(target.moments[origin.momentId].memo, '비밀 메모');
  } else {
    assert.equal(source.moments[origin.momentId].memo, '비밀 메모');
    assert.equal(target, null);
  }
});

test('순간 300개를 한 저장에 옮긴다', async () => {
  const { extras, who, put, moved } = setup();
  const origin = makeTree('원래');
  const dest = makeTree('받는');
  const ids = [];
  let from = origin;
  for (let i = 0; i < 300; i += 1) {
    from = addMoment(from, { ...base, title: '순간' + i, relation: '이어' }, origin.moments[0].id, CLOCK);
    ids.push(from.moments.at(-1).id);
  }
  await put(stateOf(from, dest), 0, 'boot');
  const moments = {};
  for (const id of ids) moments[id] = { memo: '메모' + id, shape: '별' };
  await extras.save({
    productId: who.productId, subjectId: who.subjectId, treeId: from.id,
    extras: { skin: 'book', extra: { looks: { shown: [ids[0]] }, loose: [{ memoKey: 'k', text: '남김', from: ids[0] }], moments } }
  });
  const moving = from.moments.filter((item) => item.id !== origin.moments[0].id).map((item) => ({ ...item, parentId: dest.moments[0].id, relation: '', links: [] }));
  const nextFrom = { ...from, updatedAt: LATER, moments: from.moments.filter((item) => item.id === origin.moments[0].id) };
  const nextTo = { ...dest, updatedAt: LATER, moments: [...dest.moments, ...moving] };
  await put(stateOf(nextFrom, nextTo), 1, 'bulk');
  const source = await extras.get({ ...who, treeId: from.id });
  const target = await extras.get({ ...who, treeId: dest.id });
  assert.equal(moved(), 1);
  assert.equal(Object.keys(source.moments).length, 0);
  assert.equal(Object.keys(target.moments).length, 300);
  assert.equal(target.moments[ids[0]].memo, '메모' + ids[0]);
  assert.equal(target.moments[ids[299]].memo, '메모' + ids[299]);
  assert.deepEqual(source.looks.shown, [ids[0]]);
  assert.equal(source.loose[0].from, ids[0]);
  assert.deepEqual(target.looks, {});
  assert.deepEqual(target.loose, []);
});

test('옮긴 순간이 없으면 5 값 저장소를 건드리지 않는다', async () => {
  const { who, put, service, moved } = setup();
  let tree = createTree({ ...base, title: '가' }, CLOCK);
  const root = tree.moments[0].id;
  for (let i = 0; i < 200; i += 1) tree = addMoment(tree, { ...base, title: '순간' + i, relation: '이어' }, root, CLOCK);
  let other = createTree({ ...base, title: '나' }, CLOCK);
  const otherRoot = other.moments[0].id;
  for (let i = 0; i < 200; i += 1) other = addMoment(other, { ...base, title: '다른' + i, relation: '이어' }, otherRoot, CLOCK);
  await put(stateOf(tree, other), 0, 'boot');
  let rev = 1;
  for (let i = 0; i < 5; i += 1) {
    const loaded = await service.read(who);
    const next = structuredClone(loaded.state);
    next.trees[0].moments[0].note = '예열' + i;
    await put(next, rev, 'w' + i);
    rev += 1;
  }
  assert.equal(moved(), 0);
  const times = [];
  for (let i = 0; i < 40; i += 1) {
    const loaded = await service.read(who);
    const next = structuredClone(loaded.state);
    next.trees[0].moments[0].note = '고침' + i;
    const t0 = performance.now();
    await put(next, rev, 'n' + i);
    times.push(performance.now() - t0);
    rev += 1;
  }
  times.sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)];
  console.log('NO_MOVE_SAVE_MS', JSON.stringify({ n: times.length, medianMs: Number(median.toFixed(3)), minMs: Number(times[0].toFixed(3)), maxMs: Number(times.at(-1).toFixed(3)) }));
  assert.equal(moved(), 0);
  assert.ok(median < 40, '옮기지 않은 저장이 너무 느리다');
});
