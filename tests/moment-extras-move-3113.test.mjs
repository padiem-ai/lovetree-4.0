// #3113: 4.1 이 순간을 다른 트리로 옮기면 그 순간의 5 값도 같은 저장에서 따라간다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createWorkspaceService } from '../server/workspace-service.js';
import { startV5Server } from './helpers/v5-server-2840.mjs';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryV5TreeExtrasRepo } from '../server/testing/memory-v5-tree-extras-repo.js';
import { createV5TreeExtrasService } from '../server/v5-tree-extras-service.js';
import { momentMoves } from '../server/moment-extras-move.js';
import { createTree, addMoment, removeMoment } from '../public/v41/domain.mjs';
import { createMemoryV5PlaysRepo } from '../server/testing/memory-v5-play-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryV5PlayCountsRepo } from '../server/testing/memory-v5-play-counts-repo.js';
import { createV5PlayCountService } from '../server/v5-play-social-service.js';
import { DAY, TREE, VALUES, keptScenario, keptServer, mo, treeOf } from './helpers/kept-values-scenario.mjs';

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
      [rootId]: { memo: '뿌리 속마음', shape: '하트' },
      [momentId]: { memo: '비밀 속마음', shape: '별', start: 1.25, hit: 2, end: 3.5, ticks: [{ line: 0, t: 1.5, who: '나' }] }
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
  assert.equal(source.moments[origin.rootId].memo, '뿌리 속마음');
  assert.deepEqual(source.looks.shown, [origin.momentId]);
  assert.deepEqual(source.looks.board.spots[origin.momentId], [1, 2, 3]);
  assert.equal(source.looks.board.ties[0].b, origin.momentId);
  assert.equal(source.stayMomentKey, origin.momentId);
  assert.equal(source.loose[0].from, origin.momentId);
  assert.equal(source.skin, 'book');
  assert.equal(target.moments[origin.momentId].memo, '비밀 속마음');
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
  assert.equal(target.moments[origin.momentId].ticks, undefined);
  assert.equal(target.memoOpen, true);
  assert.equal(target.skin, 'mind');
  assert.equal(source.moments[origin.momentId], undefined);
  assert.equal(source.loose.filter((item) => item.text === '비밀 속마음' && item.from === origin.momentId).length, 1);
  assert.equal(moved(), 1);
  const again = extras.moveMomentValues({ productId: who.productId, subjectId: who.subjectId, moves: [{ id: origin.momentId, from: origin.tree.id, to: dest.id }] });
  assert.deepEqual(again, { updates: 0, inserts: 0 });
  const sourceAgain = await extras.get({ ...who, treeId: origin.tree.id });
  assert.equal(sourceAgain.loose.filter((item) => item.text === '비밀 속마음').length, 1);
  assert.equal((await extras.get({ ...who, treeId: dest.id })).moments[origin.momentId].memo, '이미 있음');
});

test('속마음은 닫은 트리에서 속마음은 연 트리로 옮기면 속마음은 원래 트리에 남고 받는 쪽에는 없다', async () => {
  const { extras, extrasService, who, put } = setup();
  const origin = withChild(makeTree('원래'));
  const dest = makeTree('받는');
  await put(stateOf(origin.tree, dest), 0, 'boot');
  await seedExtras(extras, who, origin.tree.id, origin.momentId, origin.rootId, { memoOpen: false });
  await seedExtras(extras, who, dest.id, origin.momentId, dest.moments[0].id, { dest: true, memoOpen: true });
  const next = relocated(origin.tree, dest, origin.momentId);
  await put(stateOf(next.from, next.to), 1, 'move');
  const source = await extras.get({ ...who, treeId: origin.tree.id });
  const target = await extras.get({ ...who, treeId: dest.id });
  assert.equal(target.memoOpen, true);
  assert.equal(target.moments[origin.momentId].memo, undefined);
  assert.equal(target.moments[origin.momentId].ticks, undefined);
  assert.equal(target.moments[origin.momentId].shape, '별');
  assert.equal(target.moments[origin.momentId].start, 1.25);
  assert.deepEqual(target.looks, {});
  assert.equal(source.moments[origin.momentId], undefined);
  assert.equal(source.loose.filter((item) => item.text === '비밀 속마음' && item.from === origin.momentId).length, 1);
  assert.deepEqual(source.looks.board.spots[origin.momentId], [1, 2, 3]);
  assert.equal(source.looks.board.ties[0].why, '까닭');
  assert.equal(source.stayMomentKey, origin.momentId);
  const own = await extrasService.readOwn({ subjectId: who.subjectId, treeId: origin.tree.id });
  assert.ok(own.loose.some((item) => item.text === '비밀 속마음' && item.from === origin.momentId));
  const seen = await extrasService.readOwn({ subjectId: who.subjectId, treeId: dest.id });
  assert.equal(seen.moments[origin.momentId].memo, undefined);
  assert.equal(JSON.stringify(seen).includes('비밀 속마음'), false);
  assert.equal(JSON.stringify(seen).includes('까닭'), false);
});

test('두 트리가 모두 속마음은 열었거나 받는 트리가 닫혀 있으면 속마음도 함께 간다', async () => {
  const { extras, who, put } = setup();
  const origin = withChild(makeTree('원래'));
  const dest = makeTree('받는');
  await put(stateOf(origin.tree, dest), 0, 'boot');
  await seedExtras(extras, who, origin.tree.id, origin.momentId, origin.rootId, { memoOpen: true });
  await seedExtras(extras, who, dest.id, origin.momentId, dest.moments[0].id, { dest: true, memoOpen: true });
  const next = relocated(origin.tree, dest, origin.momentId);
  await put(stateOf(next.from, next.to), 1, 'both-open');
  const target = await extras.get({ ...who, treeId: dest.id });
  const source = await extras.get({ ...who, treeId: origin.tree.id });
  assert.equal(target.moments[origin.momentId].memo, '비밀 속마음');
  assert.deepEqual(target.moments[origin.momentId].ticks, [{ line: 0, t: 1.5, who: '나' }]);
  assert.equal(source.loose.filter((item) => item.text === '비밀 속마음').length, 0);
});

test('떼어 둔 속마음이 200개이거나 글이 2000자를 넘으면 원래 순간 값에 남긴다', async () => {
  const { extras, who, put } = setup();
  const origin = withChild(makeTree('원래'));
  const dest = makeTree('받는');
  await put(stateOf(origin.tree, dest), 0, 'boot');
  const full = Array.from({ length: 200 }, (_, i) => ({ memoKey: 'k' + i, text: '옛' + i, from: 'old' + i }));
  await extras.save({
    productId: who.productId, subjectId: who.subjectId, treeId: origin.tree.id,
    extras: {
      skin: 'book', memoOpen: false,
      extra: { loose: full, moments: { [origin.momentId]: { memo: '비밀 속마음', shape: '별', ticks: [{ line: 0, t: 1.5 }] } } }
    }
  });
  await seedExtras(extras, who, dest.id, origin.momentId, dest.moments[0].id, { dest: true, memoOpen: true });
  const next = relocated(origin.tree, dest, origin.momentId);
  await put(stateOf(next.from, next.to), 1, 'full');
  const source = await extras.get({ ...who, treeId: origin.tree.id });
  const target = await extras.get({ ...who, treeId: dest.id });
  assert.equal(source.loose.length, 200);
  assert.equal(source.moments[origin.momentId].memo, '비밀 속마음');
  assert.equal(target.moments[origin.momentId].memo, undefined);
  assert.equal(target.moments[origin.momentId].shape, '별');
  const long = '나'.repeat(2001);
  const origin2 = withChild(makeTree('긴 원래'));
  const dest2 = makeTree('긴 받는');
  await put(stateOf(origin2.tree, dest2, next.from, next.to), 2, 'boot-long');
  await extras.save({
    productId: who.productId, subjectId: who.subjectId, treeId: origin2.tree.id,
    extras: { memoOpen: false, extra: { loose: [], moments: { [origin2.momentId]: { memo: long, shape: '하트' } } } }
  });
  await extras.save({
    productId: who.productId, subjectId: who.subjectId, treeId: dest2.id,
    extras: { memoOpen: true, skin: 'mind', extra: { moments: {} } }
  });
  const movedLong = relocated(origin2.tree, dest2, origin2.momentId);
  await put(stateOf(movedLong.from, movedLong.to, next.from, next.to), 3, 'long');
  const held = await extras.get({ ...who, treeId: origin2.tree.id });
  const opened = await extras.get({ ...who, treeId: dest2.id });
  assert.equal(held.loose.length, 0);
  assert.equal(held.moments[origin2.momentId].memo, long);
  assert.equal(opened.moments[origin2.momentId].memo, undefined);
  assert.equal(opened.moments[origin2.momentId].shape, '하트');
});

test('여러 순간을 한 번에 옮기고 트리를 통째로 합쳐도 속마음은 받는 쪽에 보이지 않는다', async () => {
  const { extras, extrasService, who, put } = setup();
  const origin = makeTree('원래');
  const dest = makeTree('받는');
  let from = origin;
  const ids = [];
  for (let i = 0; i < 3; i += 1) {
    from = addMoment(from, { ...base, title: '순간' + i, relation: '이어' }, origin.moments[0].id, CLOCK);
    ids.push(from.moments.at(-1).id);
  }
  await put(stateOf(from, dest), 0, 'boot');
  const moments = {};
  for (const id of ids) moments[id] = { memo: '비밀 ' + id, shape: '별', ticks: [{ line: 0, t: 1 }] };
  await extras.save({
    productId: who.productId, subjectId: who.subjectId, treeId: from.id,
    extras: { memoOpen: false, extra: { looks: { board: { words: ['보드 글'], spots: { [ids[0]]: [1, 2, 3] } } }, loose: [], moments } }
  });
  await extras.save({
    productId: who.productId, subjectId: who.subjectId, treeId: dest.id,
    extras: { memoOpen: true, skin: 'mind', extra: { moments: {}, looks: {} } }
  });
  const moving = from.moments.filter((item) => ids.includes(item.id)).map((item) => ({ ...item, parentId: dest.moments[0].id, relation: '', links: [] }));
  const nextFrom = { ...from, updatedAt: LATER, moments: from.moments.filter((item) => !ids.includes(item.id)) };
  const nextTo = { ...dest, updatedAt: LATER, moments: [...dest.moments, ...moving] };
  await put(stateOf(nextFrom, nextTo), 1, 'batch');
  const source = await extras.get({ ...who, treeId: from.id });
  const target = await extras.get({ ...who, treeId: dest.id });
  assert.equal(source.loose.length, 3);
  for (const id of ids) {
    assert.equal(target.moments[id].memo, undefined);
    assert.equal(target.moments[id].ticks, undefined);
    assert.equal(target.moments[id].shape, '별');
    assert.equal(source.loose.filter((item) => item.text === '비밀 ' + id && item.from === id).length, 1);
  }
  assert.deepEqual(target.looks, {});
  assert.deepEqual(source.looks.board.words, ['보드 글']);
  const own = await extrasService.readOwn({ subjectId: who.subjectId, treeId: from.id });
  assert.equal(own.loose.length, 3);

  const wholeFrom = withChild(makeTree('통째'));
  const wholeTo = makeTree('합칠');
  await put(stateOf(nextFrom, nextTo, wholeFrom.tree, wholeTo), 2, 'boot-whole');
  await seedExtras(extras, who, wholeFrom.tree.id, wholeFrom.momentId, wholeFrom.rootId, { memoOpen: false });
  await seedExtras(extras, who, wholeTo.id, wholeFrom.momentId, wholeTo.moments[0].id, { dest: true, memoOpen: true });
  const folded = relocated(wholeFrom.tree, wholeTo, wholeFrom.momentId);
  const rootMoved = { ...wholeFrom.tree.moments[0], parentId: null, relation: '', links: [] };
  const child = folded.to.moments.find((item) => item.id === wholeFrom.momentId);
  const merged = { ...folded.to, moments: [rootMoved, { ...child, parentId: rootMoved.id }] };
  await put(stateOf(nextFrom, nextTo, merged), 3, 'whole');
  await extrasService.afterWorkspaceCommit({ subjectId: who.subjectId, doc: { trees: [nextFrom, nextTo, merged] } });
  assert.equal(await extras.get({ ...who, treeId: wholeFrom.tree.id }), null);
  const kept = await extras.get({ ...who, treeId: wholeTo.id });
  assert.equal(kept.moments[wholeFrom.momentId].memo, undefined);
  assert.equal(kept.moments[wholeFrom.rootId].memo, undefined);
  assert.ok(kept.loose.some((item) => item.text === '비밀 속마음' && item.from === wholeFrom.momentId));
  assert.ok(kept.loose.some((item) => item.text === '뿌리 속마음' && item.from === wholeFrom.rootId));
  assert.deepEqual(kept.looks, {});
  const owner = await extrasService.readOwn({ subjectId: who.subjectId, treeId: wholeTo.id });
  assert.equal(JSON.stringify(owner.moments).includes('비밀 속마음'), false);
  assert.ok(owner.loose.some((item) => item.text === '비밀 속마음'));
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
  assert.equal(target.moments[origin.momentId].memo, '비밀 속마음');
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
  assert.equal(raw.moments[origin.momentId].memo, '비밀 속마음');
  const entry = deleted.state.trash.find((item) => item.kind === 'moment' && item.momentId === origin.momentId);
  assert.ok(entry);
  await patch({ trashAction: { kind: 'restore', id: entry.id } }, deleted.revision, 'restore');
  const back = await extrasService.readOwn({ subjectId: who.subjectId, treeId: origin.tree.id });
  assert.equal(back.moments[origin.momentId].memo, '비밀 속마음');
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
  assert.equal((await extras.get({ ...who, treeId: origin.tree.id })).moments[origin.momentId].memo, '비밀 속마음');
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
  assert.equal((await extras.get({ ...who, treeId: origin.tree.id })).moments[origin.momentId].memo, '비밀 속마음');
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
  assert.equal((await extras.get({ ...who, treeId: dest.id })).moments[origin.momentId].memo, '비밀 속마음');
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
    assert.equal(target.moments[origin.momentId].memo, '비밀 속마음');
  } else {
    assert.equal(source.moments[origin.momentId].memo, '비밀 속마음');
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
  for (const id of ids) moments[id] = { memo: '속마음' + id, shape: '별' };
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
  assert.equal(target.moments[ids[0]].memo, '속마음' + ids[0]);
  assert.equal(target.moments[ids[299]].memo, '속마음' + ids[299]);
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

test('원래 트리가 없어지고 받는 트리의 떼어 둔 속마음이 200개이면 저장을 거절한다', async () => {
  const { extras, who, put, repo } = setup();
  const origin = withChild(makeTree('원래'));
  const dest = makeTree('받는');
  const saved = await put(stateOf(origin.tree, dest), 0, 'boot');
  await extras.save({
    productId: who.productId, subjectId: who.subjectId, treeId: origin.tree.id,
    extras: { memoOpen: false, extra: { loose: [], moments: { [origin.momentId]: { memo: '비밀 속마음', shape: '별' } } } }
  });
  const loose = Array.from({ length: 200 }, (_, i) => ({ memoKey: `k${i}memo`, text: `남긴 속마음 ${i}`, from: `x${i}from` }));
  await extras.save({
    productId: who.productId, subjectId: who.subjectId, treeId: dest.id,
    extras: { memoOpen: true, skin: 'mind', extra: { loose, moments: {} } }
  });
  const moved = relocated(origin.tree, dest, origin.momentId);
  await assert.rejects(
    put(stateOf(moved.to), saved.revision, 'vanish'),
    (error) => error.status === 409 && error.code === 'memo_park_full'
  );
  const current = await repo.load({ productId: who.productId, subjectId: who.subjectId });
  assert.equal(current.revision, saved.revision);
  assert.ok(current.doc.trees.some((tree) => tree.id === origin.tree.id));
  const source = await extras.get({ ...who, treeId: origin.tree.id });
  const target = await extras.get({ ...who, treeId: dest.id });
  assert.equal(source.moments[origin.momentId].memo, '비밀 속마음');
  assert.equal(target.memoOpen, true);
  assert.equal(target.loose.length, 200);
  assert.equal(target.loose.some((item) => item.text === '비밀 속마음'), false);
});

test('원래 트리가 없어지고 속마음이 2000자를 넘으면 저장을 거절한다', async () => {
  const { extras, who, put, repo } = setup();
  const origin = withChild(makeTree('긴 원래'));
  const dest = makeTree('긴 받는');
  const saved = await put(stateOf(origin.tree, dest), 0, 'boot-long');
  const long = '가'.repeat(2001);
  await extras.save({
    productId: who.productId, subjectId: who.subjectId, treeId: origin.tree.id,
    extras: { memoOpen: false, extra: { loose: [], moments: { [origin.momentId]: { memo: long, shape: '하트' } } } }
  });
  await extras.save({
    productId: who.productId, subjectId: who.subjectId, treeId: dest.id,
    extras: { memoOpen: true, skin: 'mind', extra: { loose: [], moments: {} } }
  });
  const moved = relocated(origin.tree, dest, origin.momentId);
  await assert.rejects(
    put(stateOf(moved.to), saved.revision, 'vanish-long'),
    (error) => error.status === 409 && error.code === 'memo_park_full'
  );
  const current = await repo.load({ productId: who.productId, subjectId: who.subjectId });
  assert.equal(current.revision, saved.revision);
  assert.equal((await extras.get({ ...who, treeId: origin.tree.id })).moments[origin.momentId].memo, long);
  assert.equal((await extras.get({ ...who, treeId: dest.id })).memoOpen, true);
});

const ROOT_DIR = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC_URL = pathToFileURL(ROOT_DIR + 'public').href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s,c,n){if(s.startsWith('/v41/'))return {url:${JSON.stringify(PUBLIC_URL)}+s,shortCircuit:true};return n(s,c)}`));
const SECRET = '비밀속마음3126';
const BOARD = '보드글3126';
const ASIDE = '속마음은 나만 볼 수 있게 원래 트리에 떼어 두었어요';
const VIDEO = 'dQw4w9WgXcQ';
const clip = (key, start = 3, end = 9, extra = {}) => ({
  momentKey: key, id: VIDEO, start, hit: start + 1.5, end, whole: false, out: false,
  note: '한마디', memo: '', shape: '별', vertical: false, videoTitle: '영상 제목', ...extra
});
const times = (value, word) => JSON.stringify(value).split(word).length - 1;

async function bootClient(origin, from = null) {
  const jar = from ? from.jar : new Map();
  const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const context = vm.createContext({
    console, crypto: globalThis.crypto, btoa, atob, URL, Error, TypeError, RangeError, JSON, Promise, Date, Math, Array, Object, Set, Map, Number, String,
    localStorage: from ? from.context.localStorage : store(), sessionStorage: store(),
    Lang: { now: 'ko' },
    T: (key) => key === 'memoKeptAside' ? ASIDE : key,
    LT: { toast() {} },
    location: { pathname: '/v5/space', search: '', assign() {} },
    fetch: async (url, init = {}) => {
      const method = String(init.method || 'GET').toUpperCase();
      const headers = { ...(init.headers || {}) };
      if (!['GET', 'HEAD'].includes(method) && !headers.origin && !headers.Origin) headers.origin = origin;
      const res = await fetch(new URL(url, origin), { ...init, redirect: 'manual', headers: { ...headers, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
      for (const line of res.headers.getSetCookie()) { const [pair] = line.split(';'); const [k, v] = pair.split('='); if (v) jar.set(k, v); else jar.delete(k); }
      return res;
    }
  });
  for (const file of ['sample-api.js', 'server-api.js']) {
    vm.runInContext(await readFile(ROOT_DIR + 'public/v5/' + file, 'utf8'), context, { filename: file, importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER });
  }
  const api = vm.runInContext('ServerApi', context);
  const login = async (as = '') => { const res = await context.fetch('/auth/login?next=%2Fv5%2F' + (as ? '&as=' + encodeURIComponent(as) : '')); assert.equal(res.status, 302); };
  return {
    api, context, jar, login,
    call: async (method, data) => { const value = await api.call(method, data); return value === undefined ? value : JSON.parse(JSON.stringify(value)); }
  };
}

test('다른 회원과 손님이 받는 트리를 열면 속마음이 없고 주인은 원래 트리에서 본다', async (t) => {
  const server = await startV5Server({ root: ROOT_DIR + 'public' });
  t.after(() => server.close());
  const owner = await bootClient(server.origin);
  await owner.login();
  await owner.call('current');
  const from = await owner.call('save', { tree: { name: '원래', skin: 'mind', moments: [clip('aaaaaaaaaaa')] } });
  const to = await owner.call('save', { tree: { name: '받는', skin: 'mind', moments: [clip('bbbbbbbbbbb')] } });
  await owner.call('add', { treeKey: from.key, moments: [clip('ccccccccccc', 12, 18, { memo: SECRET })] });
  const put = (treeId, extras) => owner.context.fetch('/api/v5/tree-extras', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ treeId, extras })
  });
  assert.equal((await put(from.key, {
    memoOpen: false,
    looks: { board: { words: [BOARD] } },
    moments: { ccccccccccc: { memo: SECRET, shape: '별', ticks: [{ line: 0, t: 1.5, who: '쪽지주인' }] } }
  })).status, 200);
  assert.equal((await put(to.key, { memoOpen: true })).status, 200);
  await owner.call('list');
  const toasts = [];
  owner.context.LT = { toast: (text) => toasts.push(text) };
  await owner.call('move', { treeKey: from.key, momentKey: 'ccccccccccc', toKey: to.key });
  assert.deepEqual(toasts, [ASIDE]);
  const ownSource = await (await owner.context.fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(from.key))).json();
  const ownDest = await (await owner.context.fetch('/api/v5/tree-extras?treeId=' + encodeURIComponent(to.key))).json();
  assert.equal(ownSource.extras.loose.filter((item) => item.text === SECRET && item.from === 'ccccccccccc').length, 1);
  assert.deepEqual(ownSource.extras.looks.board.words, [BOARD]);
  assert.equal(times(ownDest, SECRET), 0);
  assert.equal(times(ownDest, BOARD), 0);
  assert.equal(times(ownDest, '쪽지주인'), 0);
  const sourceScreen = await owner.call('tree', { treeKey: from.key });
  const destScreen = await owner.call('tree', { treeKey: to.key });
  assert.ok(times(sourceScreen, SECRET) >= 1);
  assert.equal(times(destScreen, SECRET), 0);
  assert.equal(times(destScreen, BOARD), 0);
  const local = JSON.parse(owner.context.localStorage.getItem('lt5.extra.subject-a'));
  assert.equal(times(local.trees[to.key], SECRET), 0);
  assert.equal(times(local.unsent?.[to.key] || {}, SECRET), 0);
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: to.key });
  const member = await bootClient(server.origin);
  await member.login('subject-b');
  await member.call('current');
  const guest = await bootClient(server.origin);
  const memberBody = await (await member.context.fetch('/api/v5/tree-extras?shareId=' + encodeURIComponent(shareId))).json();
  const guestBody = await (await guest.context.fetch('/api/v5/tree-extras?shareId=' + encodeURIComponent(shareId))).json();
  const memberScreen = await member.call('tree', { treeKey: shareId });
  const guestScreen = await guest.call('tree', { treeKey: shareId });
  for (const seen of [memberBody, guestBody, memberScreen, guestScreen]) {
    assert.equal(times(seen, SECRET), 0);
    assert.equal(times(seen, BOARD), 0);
    assert.equal(times(seen, '쪽지주인'), 0);
  }
  const painted = memberScreen.moments.find((item) => item.momentKey === 'ccccccccccc');
  assert.equal(painted.memo, '');
  assert.deepEqual(painted.ticks, []);
});

// ---------- #3115 최근 삭제에 있는 동안 5 의 값을 서버가 지킨다 ----------
const keptParts = () => ({ repo: createMemoryWorkspaceRepo(), extras: createMemoryV5TreeExtrasRepo(), plays: createMemoryV5PlaysRepo() });
const withValues = async (more = {}) => { const s = keptServer({ ...keptParts(), ...more }); await s.save(TREE(), treeOf('keptB', [mo(9)])); await s.write(VALUES()); await s.keep('play-a'); return s; };

test('#3115 삭제 → 되돌리기 → 완전 삭제 → 기한 지남: 값이 지켜졌다가 최근 삭제와 함께 없어지고, 다른 회원의 값은 그대로다', async () => {
  const out = await keptScenario(keptParts(), 'other');
  // 순간: 삭제한 동안 가려지고(머무는 순간도), 서버는 값과 차례를 지킨다
  assert.deepEqual(Object.keys(out.cutRead.moments), ['mo1', 'mo2', 'mo4']); assert.equal(out.cutRead.stayMomentKey, ''); assert.equal('keptOrder' in out.cutRead.looks, false);
  assert.equal(out.cutRaw.moments.mo3.memo, '속마음 3'); assert.equal(out.cutRaw.stayMomentKey, 'mo3'); assert.deepEqual(out.cutRaw.looks.keptOrder.ids, ['mo1', 'mo4', 'mo3', 'mo2']);
  assert.deepEqual(out.momentBack, out.before, '되돌리면 값도 보던 차례도 삭제 전과 같다');
  // 트리: 서버에 그대로 있다가 놀이 기록까지 돌아온다
  assert.equal(out.dropRaw.moments.mo1.memo, '속마음 1'); assert.deepEqual(out.dropPlays, ['play-a keptTree', 'play-b keptB']);
  assert.deepEqual(out.treeBack, out.before); assert.deepEqual(out.backPlays, out.dropPlays);
  // 완전히 삭제
  assert.deepEqual(Object.keys(out.momentPurged.moments), ['mo1', 'mo3', 'mo4']); assert.equal(out.momentPurged.loose.length, 1); assert.equal('keptOrder' in out.momentPurged.looks, false);
  assert.deepEqual(Object.keys(out.shell.moments), ['mo4']); assert.deepEqual([out.shell.skin, out.shell.memoOpen, out.shell.play, out.shell.loose, out.shell.looks, out.shell.anniversaryDate, out.shell.stayMomentKey], ['', false, null, [], {}, null, '']); assert.deepEqual(out.shellPlays, ['play-b keptB']);
  assert.equal(out.expired, null); assert.equal(out.expiredTrash, 0);
  assert.deepEqual(out.other, [out.before, ['play-a keptTree']]); assert.deepEqual(out.logs, []);
});

test('#3115 삭제한 뒤 차례를 바꿨으면 바꾼 차례를 지키며 되돌린 순간만 제자리에 끼운다', async () => {
  const s = await withValues();
  await s.without('mo3'); await s.write({ looks: { shown: ['mo2', 'mo1', 'mo4'], shownFrom: ['mo1', 'mo2', 'mo4'] } });
  await s.restore((await s.trash())[0].id); assert.deepEqual((await s.read()).looks.shown, ['mo2', 'mo1', 'mo4', 'mo3']);
  // 둘을 차례로 삭제하고 거꾸로 되돌려도 처음 차례다
  const t = await withValues(); await t.without('mo3'); await t.without('mo2'); const ids = (await t.trash()).map((e) => e.id);
  await t.restore(ids[0]); await t.restore(ids[1]); assert.deepEqual((await t.read()).looks.shown, ['mo1', 'mo4', 'mo3', 'mo2']); assert.equal('keptOrder' in (await t.raw()).looks, false);
});

test('#3115 최근 삭제나 문서를 읽지 못하면 아무 값도 없애지 않는다', async () => {
  const s = await withValues(); await s.drop('keptTree');
  const load = s.repo.load, clean = async () => { await s.extrasService.afterWorkspaceCommit({ subjectId: 'owner', doc: { partial: true } }); await s.playService.afterWorkspaceCommit({ subjectId: 'owner', doc: { partial: true } }); return [!!(await s.raw()), (await s.played()).length]; };
  for (const spoil of [(doc) => { doc.trash = 'broken'; }, (doc) => { doc.trash = [{ id: 'x', kind: 'later-kind', deletedAt: '2026-12-10T00:00:00.000Z' }]; }, (doc) => { doc.trash = [null]; }, (doc) => { doc.trash[0].deletedAt = '언젠가'; }, (doc) => { doc.trees = null; }]) {
    s.repo.load = async (q) => { const row = await load(q); spoil(row.doc); return row; };
    assert.deepEqual(await clean(), [true, 1], String(spoil));
  }
  s.repo.load = async () => null; assert.deepEqual(await clean(), [true, 1]);
  s.repo.load = async () => { throw new Error('down'); }; await assert.rejects(clean()); s.repo.load = load; assert.deepEqual(await clean(), [true, 1]);
  // 최근 삭제를 읽지 못하는 동안의 저장도 삭제한 순간의 값을 덜어 내지 않는다
  await s.restore((await s.trash())[0].id); await s.without('mo3');
  s.repo.load = async (q) => { const row = await load(q); row.doc.trash = [null]; return row; }; await s.write({ skin: 'book' }); s.repo.load = load; assert.equal((await s.raw()).moments.mo3.memo, '속마음 3');
  // 읽지 못해 따로 둔 트리의 값도 그대로다
  await s.extras.save({ productId: PRODUCT, subjectId: 'owner', treeId: 'sealed1', extras: { extra: { moments: { mo7: { memo: '지킬 속마음' } } } } });
  s.repo.load = async (q) => { const row = await load(q); row.doc.quarantinedTrees = [{ id: 'sealed1' }]; return row; }; await clean(); s.repo.load = load; assert.equal((await s.raw('sealed1')).moments.mo7.memo, '지킬 속마음');
});

test('#3115 두 화면에서 동시에 저장해도 서로의 값이 남고, 삭제한 줄 모르는 화면이 보낸 새 속마음은 되돌리면 돌아온다', async () => {
  const s = await withValues();
  // 한 화면이 읽고 저장하는 사이에 다른 화면이 저장을 끝낸다
  const get = s.extras.get; let once = true;
  s.extras.get = async (q) => { const row = await get(q); if (once) { once = false; await s.write({ moments: { mo1: { memo: '다른 화면' } } }); } return row; };
  await s.write({ moments: { mo2: { memo: '이 화면' } } }); s.extras.get = get;
  const both = await s.read(); assert.deepEqual([both.moments.mo1.memo, both.moments.mo2.memo], ['다른 화면', '이 화면']);
  // 읽고 저장하는 사이에 순간이 다른 트리로 옮겨졌다: 두 곳에 남지 않는다
  once = true; s.extras.get = async (q) => { const row = await get(q); if (once) { once = false; const doc = (await s.repo.load(s.who)).doc, [a, b] = doc.trees, m = a.moments.find((x) => x.id === 'mo2'); await s.save({ ...a, moments: a.moments.filter((x) => x !== m) }, { ...b, moments: [...b.moments, { ...m, parentId: 'mo9' }] }); } return row; };
  await s.write({ skin: 'wall' }); s.extras.get = get;
  assert.equal((await s.raw()).moments.mo2, undefined); assert.equal((await s.raw('keptB')).moments.mo2.memo, '이 화면');
  // 삭제한 순간에 늦게 닿은 속마음, 그리고 그 순간을 비우라는 옛 요청
  await s.without('mo3'); await s.write({ moments: { mo3: { memo: '늦게 닿은 새 속마음' } } }); await s.write({ moments: { mo3: null } });
  assert.equal((await s.read()).moments.mo3, undefined); await s.restore((await s.trash())[0].id); assert.equal((await s.read()).moments.mo3.memo, '늦게 닿은 새 속마음');
  await assert.rejects(s.write({ moments: { nowhere: { memo: 'x' } } }), { status: 400 });
  // 읽은 줄이 계속 바뀌면 덮지 않고 알린다
  s.extras.get = async (q) => { const row = await get(q); await s.extras.save({ productId: PRODUCT, ...q, extras: { skin: 'book', extra: {} } }); return row; }; await assert.rejects(s.write({ skin: 'lp' }), { status: 409, code: 'extras_busy' });
});

test('#3115 삭제한 동안 값은 공유 읽기와 공개 놀이 목록에 나가지 않고, 되돌리면 놀이만 다시 보인다', async () => {
  const shareRepo = createMemoryShareRepo(), visibilityRepo = createMemoryTreeVisibilityRepo(), s = await withValues({ shareRepo, visibilityRepo });
  const shareId = 'share' + 'K'.repeat(20); await shareRepo.create({ productId: PRODUCT, shareId, subjectId: 'owner', treeId: 'keptTree', entryMomentId: 'mo1', view: 'book', momentCount: 4 }); await visibilityRepo.set({ productId: PRODUCT, subjectId: 'owner', treeId: 'keptTree', visibility: 'public' });
  const open = () => s.extrasService.readPublic({ shareId, viewerSubjectId: 'guest' }), list = async () => (await s.playService.listPublic({ viewerSubjectId: 'guest' })).plays.length;
  await s.write({ looks: { ...(await s.read()).looks, mv: { mo1: ['stick', ''], mo3: ['letter', 'sky'] } } });      // #3213 순간마다 고른 속마음의 모양
  assert.match(JSON.stringify(await open()), /속마음 3/); assert.equal(await list(), 1);
  await s.without('mo3'); const seen = JSON.stringify(await open()); assert.doesNotMatch(seen, /속마음 3|셋째와 이은 까닭|mo3|keptOrder/); assert.match(seen, /속마음 1.*|둘째와 이은 까닭/);
  assert.doesNotMatch(JSON.stringify(await s.extrasService.readPublic({ shareId, viewerSubjectId: 'owner' })), /속마음 3|keptOrder/);
  await s.drop('keptTree'); await assert.rejects(open(), { status: 404 }); await assert.rejects(s.read(), { status: 403 }); await assert.rejects(s.write({ skin: 'lp' }), { status: 403 }); assert.equal(await list(), 0);
  const load = s.repo.load; await s.restore((await s.trash()).find((e) => e.kind === 'tree').id); assert.equal(await list(), 1);
  s.repo.load = async () => { throw new Error('down'); }; assert.equal(await list(), 0, '확인하지 못하면 공개하지 않는다'); s.repo.load = load;
});

test('#3115 여러 개를 한 번에 빼면 그 값들도 함께 없어지고, 크기 한도는 지금 보이는 값으로 잰다', async () => {
  const s = await withValues(); await s.without('mo2'); await s.without('mo4'); await s.purge(...(await s.trash()).map((e) => e.id));
  assert.deepEqual([(await s.trash()).length, Object.keys((await s.raw()).moments)], [0, ['mo1', 'mo3']]);
  // 지킨 속마음이 커도 저장할 수 있고, 표의 한도까지 차면 까닭을 알린다
  const big = keptServer(keptParts()), many = Array.from({ length: 180 }, (_, i) => mo(100 + i, i ? 100 : null)); await big.save(treeOf('keptTree', many));
  const fill = (from, to) => big.write({ moments: Object.fromEntries(many.slice(from, to).map((m) => [m.id, { memo: '가'.repeat(2000) }])) });
  await fill(0, 80); await assert.rejects(fill(80, 100), { status: 413 });
  const t = (await big.repo.load(big.who)).doc.trees[0]; await big.save({ ...t, moments: t.moments.filter((_, i) => i === 0 || i >= 80) });
  await fill(80, 150); const u = (await big.repo.load(big.who)).doc.trees[0]; await big.save({ ...u, moments: u.moments.filter((_, i) => i === 0 || i > 70) });
  await assert.rejects(fill(150, 180), (e) => e.status === 413 && /최근 삭제를 비우고/.test(e.message)); assert.equal(Object.keys((await big.raw()).moments).length, 150);
  big.later(31 * DAY); await big.service.read(big.who); await big.idle(); assert.equal(Object.keys((await big.raw()).moments).length, 1); await fill(150, 180);
});

test('#3115 삭제한 동안 놀이의 편 기록은 다른 사람 결과·순위에 세어도 누구인지 드러나지 않는다', async () => {
  const shareRepo = createMemoryShareRepo(), visibilityRepo = createMemoryTreeVisibilityRepo();
  const s = keptServer({ ...keptParts(), shareRepo, visibilityRepo });
  await s.save(TREE(), treeOf('keptB', [mo(9)]));
  await shareRepo.create({ productId: PRODUCT, shareId: 'share' + 'P'.repeat(20), subjectId: 'owner', treeId: 'keptTree', entryMomentId: 'mo1', view: 'book', momentCount: 4 });
  await visibilityRepo.set({ productId: PRODUCT, subjectId: 'owner', treeId: 'keptTree', visibility: 'public' });
  let clock = Date.parse('2026-12-10T00:00:00.000Z');
  const social = createV5PlayCountService({ repo: createMemoryV5PlayCountsRepo({ now: () => new Date(clock) }), playRepo: s.plays, productId: PRODUCT, now: () => new Date(clock) });
  const pack = 'laugh-bts', rows = [0, 1, 2, 3, 4, 5, 6, 7];
  for (const who of ['owner', 'p-one', 'p-two', 'p-three', 'p-four']) {
    clock += 1000;
    await s.playService.save({ subjectId: who, body: { clientKey: 'pack-' + who, game: pack, version: 1, result: '끝까지', big: 2, data: { rows }, visibility: who === 'owner' ? 'public' : 'private', ...(who === 'owner' ? { treeId: 'keptTree' } : {}) } });
    await social.record({ subjectId: who, body: { game: pack } });
  }
  const list = async () => (await s.playService.listPublic({ viewerSubjectId: 'guest' })).plays;
  assert.deepEqual((await list()).map((play) => play.owner.handle), ['handle_5'], '삭제 전에는 주인이 공개로 둔 판이 보인다');
  assert.equal((await social.pack(pack)).result.people, 5);
  await s.drop('keptTree'); clock += 61_000;
  assert.deepEqual(await list(), [], '최근 삭제에 있는 트리의 판은 공개 목록에 나오지 않는다');
  const counted = await social.pack(pack), ranked = await social.packs();
  assert.equal(counted.result.people, 5, '다른 사람 결과에는 그대로 세어진다');
  assert.deepEqual(ranked, { packs: [{ pack, people: 5 }] }, '순위에도 그대로 세어진다');
  for (const out of [counted, ranked, { plays: await s.playService.listPublic({ viewerSubjectId: 'owner' }) }]) assert.doesNotMatch(JSON.stringify(out), /owner|handle_5|subject/i);
  await s.restore((await s.trash()).find((entry) => entry.kind === 'tree').id);
  assert.deepEqual((await list()).map((play) => play.owner.handle), ['handle_5'], '되돌리면 다시 보인다');
});

test('#3379 순간을 옮기면 그 순간의 속마음 모양(looks.mv)도 따라가고, 받는 트리에 이미 있으면 덮지 않으며, 되돌리면 돌아온다', async () => {
  const { extras, who, put } = setup();
  const origin = withChild(makeTree('원래'));
  const dest = makeTree('받는');
  await put(stateOf(origin.tree, dest), 0, 'boot');
  await extras.save({
    productId: who.productId, subjectId: who.subjectId, treeId: origin.tree.id,
    extras: { extra: {
      looks: { mv: { [origin.momentId]: ['tv', 'retro'], other: ['stick', ''] }, board: { spots: { [origin.momentId]: [1, 2, 3] } } },
      moments: { [origin.rootId]: { memo: '뿌리' }, [origin.momentId]: { memo: '비밀 속마음', shape: '별' } }
    } }
  });
  await extras.save({ productId: who.productId, subjectId: who.subjectId, treeId: dest.id, extras: { extra: { moments: {}, looks: {} } } });
  const next = relocated(origin.tree, dest, origin.momentId);
  await put(stateOf(next.from, next.to), 1, 'move');
  const source = await extras.get({ ...who, treeId: origin.tree.id });
  const target = await extras.get({ ...who, treeId: dest.id });
  assert.deepEqual(target.looks.mv, { [origin.momentId]: ['tv', 'retro'] }, '속마음 모양이 받는 트리로 따라간다');
  assert.equal(source.looks.mv[origin.momentId], undefined, '원래 트리에는 그 순간의 속마음 모양이 없다');
  assert.deepEqual(source.looks.mv.other, ['stick', ''], '다른 순간의 속마음 모양은 그대로다');
  assert.deepEqual(source.looks.board.spots[origin.momentId], [1, 2, 3], '트리의 보드 배치는 그대로다');
  // 되돌리면 속마음 모양도 원래 트리로 돌아온다
  const back = relocated(next.to, next.from, origin.momentId, CLOCK);
  await put(stateOf(back.from, back.to), 2, 'undo');
  const backSource = await extras.get({ ...who, treeId: origin.tree.id });
  const backTarget = await extras.get({ ...who, treeId: dest.id });
  assert.deepEqual(backSource.looks.mv[origin.momentId], ['tv', 'retro'], '되돌리면 속마음 모양이 돌아온다');
  assert.equal(backTarget.looks.mv[origin.momentId], undefined, '되돌리면 받는 트리에는 그 순간의 속마음 모양이 없다');
});
