import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspaceService, readStoredDocument } from '../server/workspace-service.js';
import { buildDiscoverSummary, buildDiscoverViews } from '../server/discover-card.js';
import { createApiHandler } from '../server/http.js';
import { createShareHandler, createShareService } from '../server/share-service.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryTreeDiscoverRepo } from '../server/testing/memory-tree-discover-repo.js';
import { createTree, addMoment, removeMoment, linkMoments, validateState } from '../src/domain.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';

const principal = { productId: 'test', subjectId: 'owner' };
const state = (...trees) => ({ version: 1, trees, prefs: {} });
const args = { subject: 'A', date: '2026-01-01', note: 'n', emotion: '기쁨' };
const make = (title = 'A') => createTree({ ...args, title });
const add = (tree, title, parentId = tree.moments[0].id) => addMoment(tree, { ...args, title, relation: '관계' }, parentId);
function setup(options = {}) {
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: 'test', ...options });
  const put = (state, expectedRevision, clientKey = `put-${expectedRevision}`) => service.write(principal, { state, expectedRevision, clientKey });
  const patch = (fields, expectedRevision, clientKey = `patch-${expectedRevision}`) => service.patch(principal, { ...fields, expectedRevision, clientKey });
  const read = async () => (await service.read(principal)).state;
  return { repo, service, put, patch, read };
}

test('old PUT deletion atomically keeps the original tree at its index and is replayable', async () => {
  const { put, read, repo } = setup();
  const a = make(), b = make('비공개 원본');
  await put(state(a, b), 0);
  const result = await put(state(a), 1);
  const [entry] = result.state.trash;
  assert.ok(entry.id);
  assert.ok(Number.isFinite(Date.parse(entry.deletedAt)));
  assert.deepEqual({ ...entry, id: null, deletedAt: null }, { id: null, deletedAt: null, kind: 'tree', title: b.title, index: 1, tree: validateState(state(b)).trees[0] });
  assert.deepEqual(result.state, await read());
  assert.deepEqual((await repo.load(principal)).doc.trash, [entry]);
  assert.deepEqual(await put(state(a), 1), result);
});

test('PATCH stores only the deleted moment, not a moved moment', async () => {
  const { put, patch, read } = setup();
  const a = add(add(make(), '이동'), '삭제'), b = make('B');
  const [root, moved, gone] = a.moments;
  await put(state(a, b), 0);
  const result = await patch({ trees: { upsert: [{ ...a, moments: [root] }, { ...b, moments: [...b.moments, { ...moved, parentId: b.moments[0].id }] }] } }, 1);
  assert.deepEqual(result.state, await read());
  assert.equal(result.state.trash.length, 1);
  const [entry] = result.state.trash;
  assert.deepEqual([entry.kind, entry.treeId, entry.momentId, entry.index, entry.moment.parentId, entry.moment.relation], ['moment', a.id, gone.id, 2, root.id, gone.relation]);
});

test('direct replacement is ignored and an existing item cannot be erased on PUT or PATCH', async () => {
  const { put, patch, read, service } = setup();
  const tree = make('비공개 원본');
  await put({ ...state(tree), trash: [{ id: 'forged' }] }, 0);
  assert.deepEqual((await read()).trash, []);
  const deleted = await patch({ trees: { remove: [tree.id] }, trash: [{ id: 'forged' }] }, 1);
  assert.equal(deleted.state.trash.length, 1);
  assert.equal(deleted.state.trash[0].tree.id, tree.id);
  const erased = await put({ ...state(), trash: [] }, 2);
  assert.deepEqual(erased.state.trash, deleted.state.trash);
  await patch({ trees: {}, prefs: {}, trash: [] }, 3);
  assert.deepEqual((await read()).trash, deleted.state.trash);
  assert.doesNotMatch(JSON.stringify(await service.readSummary(principal)), /비공개 원본/);
  assert.doesNotMatch(JSON.stringify(await service.read({ ...principal, subjectId: 'other' })), /비공개 원본/);
});

test('HTTP restore and purge bind account, revision and key and return authoritative state', async () => {
  const { put, patch, read, service } = setup();
  const tree = make();
  await put(state(tree), 0);
  const removed = await patch({ trees: { remove: [tree.id] } }, 1);
  const id = removed.state.trash[0].id;
  const call = (fields, who = principal, subject = who.subjectId, method = 'PATCH') => createApiHandler({ service, authenticate: async () => who, productId: principal.productId })({
    method, path: '/api/workspace', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...fields, expectedSubject: subject })
  });
  const restore = { trashAction: { kind: 'restore', id }, expectedRevision: 2, clientKey: 'restore' };
  const error = async (promise, status, code) => { const result = await promise; assert.deepEqual([result.status, result.body.error?.code], [status, code]); };
  await error(call(restore, { ...principal, subjectId: 'other' }, principal.subjectId), 401, 'account_changed');
  await error(call({ ...restore, expectedRevision: 0 }), 409, 'revision_conflict');
  await error(call({ ...restore, trees: {} }), 400, 'invalid_request');
  await error(call({ ...restore, state: state() }, principal, principal.subjectId, 'PUT'), 400, 'invalid_request');
  await error(call({ ...restore, expectedRevision: 0 }, { ...principal, subjectId: 'other' }), 404, 'trash_not_found');
  const restored = await call(restore);
  assert.equal(restored.status, 200);
  assert.deepEqual(restored.body.state, await read());
  assert.deepEqual(restored.body.state.trees.map(t => t.id), [tree.id]);
  assert.deepEqual(restored.body.state.trash, []);
  assert.deepEqual(await call(restore), restored);
  await error(call({ ...restore, trashAction: { kind: 'purge', id } }), 409, 'client_key_conflict');
  const removedAgain = await patch({ trees: { remove: [tree.id] } }, 3);
  const purge = { trashAction: { kind: 'purge', id: removedAgain.state.trash[0].id }, expectedRevision: 4, clientKey: 'purge' };
  const purged = await call(purge);
  assert.equal(purged.status, 200);
  assert.deepEqual(purged.body.state, await read());
  assert.deepEqual([purged.body.state.trees, purged.body.state.trash], [[], []]);
  assert.deepEqual(await call(purge), purged);
});

test('restores moment position, children, links, path membership and cover without reverting edits', async () => {
  const { put, patch } = setup();
  let a = add(make(), '지울 순간');
  const [root, target] = a.moments;
  a = add(a, '자식', target.id);
  const child = a.moments[2];
  a = linkMoments(a, root.id, target.id);
  a = { ...a, coverMomentId: target.id, paths: [{ id: 'path', name: '길', momentIds: [child.id, target.id, root.id], createdAt: a.createdAt, updatedAt: a.updatedAt }] };
  const normalized = validateState(state(a)).trees[0];
  assert.equal(normalized.paths[0].momentIds.length, 3);
  await put(state(a), 0);
  const removed = await put(state(removeMoment(a, target.id)), 1);
  const live = removed.state.trees[0];
  await patch({ trees: { upsert: [{ ...live, title: '새 제목', moments: live.moments.map(m => m.id === child.id ? { ...m, note: '나중에 고친 글' } : m) }] } }, 2);
  const result = await patch({ trashAction: { kind: 'restore', id: removed.state.trash[0].id } }, 3);
  const out = result.state.trees[0];
  assert.deepEqual(out.moments.map(m => m.id), [root.id, target.id, child.id]);
  assert.deepEqual(out.moments[1], normalized.moments[1]);
  assert.deepEqual([out.moments[2].parentId, out.moments[2].relation, out.moments[2].note], [target.id, child.relation, '나중에 고친 글']);
  assert.deepEqual(out.moments[0].links, [target.id]);
  assert.deepEqual(out.paths[0].momentIds, [child.id, target.id, root.id]);
  assert.deepEqual([out.title, out.coverMomentId, result.restoreNotice], ['새 제목', target.id, undefined]);
});

test('missing parent falls back to the root, appends the moment and clears original relation', async () => {
  const { put, patch } = setup();
  let a = add(make(), '부모');
  const [root, parent] = a.moments;
  a = add(add(a, '자식', parent.id), '유지');
  const [, , target, keep] = a.moments;
  await put(state(a), 0);
  const deleted = await put(state(removeMoment(a, target.id)), 1);
  await put(state(removeMoment(deleted.state.trees[0], parent.id)), 2);
  const restored = await patch({ trashAction: { kind: 'restore', id: deleted.state.trash[0].id } }, 3);
  const moments = restored.state.trees[0].moments;
  assert.equal(restored.restoreNotice, 'parent_missing');
  assert.deepEqual(moments.map(m => m.id), [root.id, keep.id, target.id]);
  assert.deepEqual([moments.at(-1).parentId, moments.at(-1).relation], [root.id, '']);
  assert.deepEqual(restored.state.trash.map(entry => entry.momentId), [parent.id]);
});

test('a missing tree is also restored at its original position', async () => {
  const { put, patch } = setup();
  const a = add(make(), '순간'), b = make('B');
  const target = a.moments[1];
  await put(state(a, b), 0);
  const deleted = await put(state(removeMoment(a, target.id), b), 1);
  await patch({ trees: { remove: [a.id] } }, 2);
  const restored = await patch({ trashAction: { kind: 'restore', id: deleted.state.trash[0].id } }, 3);
  assert.equal(restored.restoreNotice, 'tree_restored');
  assert.deepEqual(restored.state.trees.map(t => t.id), [a.id, b.id]);
  assert.deepEqual(restored.state.trees[0].moments.map(m => m.id), a.moments.map(m => m.id));
  assert.deepEqual(restored.state.trash, []);
});

test('retention hides the exact 30-day boundary on reads and persists pruning on writes', async () => {
  let now = Date.parse('2026-10-01T00:00:00.000Z');
  const { repo, put, patch, read } = setup({ now: () => now });
  const a = make(), b = make('B');
  await put(state(a, b), 0);
  const older = await put(state(b), 1);
  now += 1;
  const newer = await patch({ trees: { remove: [b.id] } }, 2);
  const olderId = older.state.trash[0].id;
  const newerId = newer.state.trash.find(entry => entry.id !== olderId).id;
  now += 30 * 86400000 - 1;
  assert.deepEqual((await read()).trash.map(entry => entry.id), [newerId]);
  assert.deepEqual((await repo.load(principal)).doc.trash.map(entry => entry.id), [newerId]);
  assert.equal((await repo.load(principal)).revision, 3);
  await assert.rejects(patch({ trashAction: { kind: 'restore', id: olderId } }, 3, 'expired'), { code: 'trash_not_found' });
  now += 1;
  const saved = await patch({ trees: {}, prefs: {} }, 3);
  assert.deepEqual(saved.state.trash, []);
  assert.deepEqual((await repo.load(principal)).doc.trash, []);
});

test('16 MiB UTF-8 retention evicts the oldest timestamp, not the first array element', async () => {
  const { repo, patch, read } = setup({ now: () => Date.parse('2026-10-30T00:00:00.000Z') });
  const record = (id, day, padding) => ({ id, kind: 'tree', title: id, deletedAt: `2026-10-${day}T00:00:00.000Z`, tree: make(id), index: 0, padding });
  const entries = [record('latest', '29', ''), record('oldest', '12', '가'.repeat(5_592_300)), record('middle', '15', '')];
  assert.ok(Buffer.byteLength(JSON.stringify(entries)) > 16 * 1024 * 1024);
  await repo.commit({ ...principal, doc: { ...state(), trash: entries }, expectedRevision: 0, clientKey: 'legacy', requestHash: 'legacy' });
  assert.deepEqual((await read()).trash.map(entry => entry.id), ['latest', 'middle']);
  assert.deepEqual((await repo.load(principal)).doc.trash.map(entry => entry.id), ['latest', 'middle']);
});

test('deleting a duplicated tree keeps its quarantined shadow private and unmodified', async () => {
  const { repo, patch, read, service } = setup();
  const active = make('활성 트리');
  const shadow = { ...active, title: '격리된 원본' };
  await repo.commit({ ...principal, doc: state(active, shadow), expectedRevision: 0, clientKey: 'legacy', requestHash: 'legacy' });
  const removed = await patch({ trees: { remove: [active.id] } }, 1);
  assert.deepEqual(removed.state.trees, []);
  assert.equal(removed.state.trash.length, 1);
  assert.equal(removed.state.trash[0].tree.title, active.title);
  assert.equal((await service.read(principal)).quarantined, 1);
  const stored = (await repo.load(principal)).doc;
  assert.deepEqual(stored.quarantinedTrees, [shadow]);
  const restored = await patch({ trashAction: { kind: 'restore', id: removed.state.trash[0].id } }, 2);
  assert.deepEqual(restored.state.trees.map(t => t.title), [active.title]);
  assert.deepEqual(restored.state, await read());
  assert.deepEqual((await repo.load(principal)).doc.quarantinedTrees, [shadow]);
});

test('removed content is absent from actual share/visit reads and restoring a tree does not republish it', async () => {
  const shareRepo = createMemoryShareRepo();
  let share;
  const { repo, put, patch, read } = setup({ onCommit: ({ subjectId, changedTreeIds }) => share?.afterSave(subjectId, changedTreeIds) });
  share = createShareService({ shareRepo, workspaceRepo: repo, productId: principal.productId });
  const handle = createShareHandler({ service: share, authenticate: async () => principal, productId: principal.productId });
  const publicRead = kind => handle({ method: 'GET', path: `/api/public/${kind}/${shareId}`, headers: {} });
  const tree = add(make('검증 트리'), '삭제될 비밀 순간');
  const shareId = 'real-trash-share'.padEnd(24, 'x');
  await put(state(tree), 0);
  await shareRepo.create({ ...principal, shareId, treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book' });
  const source = { ...principal, shareId, treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book' };
  const project = async () => {
    const scan = readStoredDocument((await repo.load(principal)).doc);
    return { summary: buildDiscoverSummary(scan, source), views: buildDiscoverViews(scan, source) };
  };
  assert.match(JSON.stringify(await project()), /삭제될 비밀 순간/);
  for (const kind of ['shares', 'visits']) assert.match(JSON.stringify((await publicRead(kind)).body), /삭제될 비밀 순간/);
  const removedMoment = await put(state(removeMoment(tree, tree.moments[1].id)), 1);
  assert.match(JSON.stringify((await read()).trash), /삭제될 비밀 순간/);
  const projected = await project();
  assert.ok(projected.summary);
  assert.doesNotMatch(JSON.stringify(projected), /삭제될 비밀 순간|"trash"/);
  for (const kind of ['shares', 'visits']) {
    const res = await publicRead(kind);
    assert.equal(res.status, 200);
    assert.doesNotMatch(JSON.stringify(res.body), /삭제될 비밀 순간|"trash"/);
  }
  const removedTree = await patch({ trees: { remove: [tree.id] } }, 2);
  const entry = removedTree.state.trash.find(item => item.kind === 'tree');
  assert.equal((await project()).summary, null);
  assert.notEqual(entry.id, removedMoment.state.trash[0].id);
  const restored = await patch({ trashAction: { kind: 'restore', id: entry.id } }, 3);
  assert.equal(restored.state.trees[0].id, tree.id);
  for (const kind of ['shares', 'visits']) {
    const res = await publicRead(kind);
    assert.deepEqual([res.status, res.body.error?.code], [410, 'share_revoked']);
    assert.doesNotMatch(JSON.stringify(res.body), /검증 트리|삭제될 비밀 순간|"trash"/);
  }
});

test('a retried trash command returns the current authoritative state after a newer save', async () => {
  const { put, patch, read } = setup();
  const a = make();
  await put(state(a), 0);
  const gone = await put(state(), 1);
  const restore = { trashAction: { kind: 'restore', id: gone.state.trash[0].id } };
  assert.equal((await patch(restore, 2)).revision, 3);
  await put(state({ ...a, title: '나중에 저장된 제목' }), 3);
  const replayed = await patch(restore, 2);
  assert.equal(replayed.revision, 4);
  assert.deepEqual(replayed.state, await read());
  assert.equal(replayed.state.trees[0].title, '나중에 저장된 제목');
});

test('an unreadable draft trash record cannot be restored and remains available to purge', async () => {
  const { repo, patch, read } = setup();
  const invalid = { id: 'draft', kind: 'tree', title: '깨진 초안', index: 0, tree: { id: 'bad' }, deletedAt: new Date().toISOString() };
  await repo.commit({ ...principal, doc: { ...state(), trash: [invalid] }, expectedRevision: 0, clientKey: 'legacy', requestHash: 'legacy' });
  await assert.rejects(patch({ trashAction: { kind: 'restore', id: invalid.id } }, 1), { status: 409, code: 'trash_restore_conflict' });
  assert.deepEqual((await read()).trash, [], 'a malformed draft must not block client document validation');
  assert.deepEqual((await repo.load(principal)).doc.trash, [invalid]);
  const saved = await patch({ trashAction: { kind: 'purge', id: invalid.id } }, 1, 'purge-invalid');
  assert.deepEqual(saved.state.trash, []);
});

test('overlapping requests with the same trash command key commit only once and both succeed', async () => {
  const { repo, put, patch } = setup();
  const tree = make();
  await put(state(tree), 0);
  const removed = await put(state(), 1);
  const request = { trashAction: { kind: 'restore', id: removed.state.trash[0].id } };
  const find = repo.findClaim;
  let entered, unblocked;
  const waiting = new Promise(resolve => { entered = resolve; });
  const blocked = new Promise(resolve => { unblocked = resolve; });
  let first = true;
  repo.findClaim = async key => {
    const claim = await find(key);
    if (first) { first = false; entered(); await blocked; }
    return claim;
  };
  const firstResult = patch(request, 2);
  await waiting;
  const saved = await patch(request, 2);
  unblocked();
  assert.deepEqual(await firstResult, saved);
  assert.equal((await repo.load(principal)).revision, 3);
});

const STAMP = '2026-01-01T00:00:00.000Z';
const pathOf = (id, title, momentIds) => ({ id, title, reflection: '감상', momentIds, createdAt: STAMP, updatedAt: STAMP, public: false });
const treeWithPaths = () => {
  let a = add(add(make(), '둘째'), '셋째');
  const [m1, m2, m3] = a.moments;
  return validateState(state({ ...a, paths: [pathOf('p1', '첫 길', [m1.id, m2.id]), pathOf('p2', '봄날 길', [m2.id, m3.id]), pathOf('p3', '마지막 길', [m1.id])] })).trees[0];
};

test('path deletion keeps the original path in trash and restores it at the original index (PUT)', async () => {
  const { put, patch, read } = setup();
  const a = treeWithPaths();
  await put(state(a), 0);
  const removed = await put(state({ ...a, paths: a.paths.filter(path => path.id !== 'p2') }), 1);
  assert.equal(removed.state.trash.length, 1);
  const [entry] = removed.state.trash;
  const { moments: _m, paths: _p, ...shell } = a;
  assert.deepEqual({ ...entry, id: null, deletedAt: null }, {
    id: null, deletedAt: null, kind: 'path', treeId: a.id, treeIndex: 0, title: '봄날 길',
    tree: shell,
    pathId: 'p2', path: a.paths[1], index: 1
  });
  assert.deepEqual(removed.state.trees[0].paths.map(path => path.id), ['p1', 'p3']);
  const restored = await patch({ trashAction: { kind: 'restore', id: entry.id } }, 2);
  assert.equal(restored.restoreNotice, undefined);
  assert.deepEqual(restored.state.trees[0].paths, a.paths);
  assert.deepEqual(restored.state.trash, []);
  assert.deepEqual(restored.state, await read());
});

test('PATCH path deletion is also kept, and a stale revision cannot overwrite it', async () => {
  const { put, patch, read } = setup();
  const a = treeWithPaths();
  await put(state(a), 0);
  const removed = await patch({ trees: { upsert: [{ ...a, paths: a.paths.filter(path => path.id !== 'p1') }] } }, 1);
  assert.deepEqual(removed.state.trash.map(entry => [entry.kind, entry.pathId]), [['path', 'p1']]);
  await assert.rejects(put(state(a), 1), { code: 'revision_conflict' });
  const after = await read();
  assert.deepEqual(after.trash.map(entry => entry.pathId), ['p1'], '오래된 revision은 휴지통을 지우지 않는다');
  assert.deepEqual(after.trees[0].paths.map(path => path.id), ['p2', 'p3'], '오래된 revision은 되살리지 않는다');
});

test('restoring a path keeps only moments that still exist and says so', async () => {
  const { put, patch } = setup();
  const a = treeWithPaths();
  const [, m2] = a.moments;
  await put(state(a), 0);
  const withoutP2 = { ...a, paths: a.paths.filter(path => path.id !== 'p2') };
  const deleted = await patch({ trees: { upsert: [withoutP2] } }, 1);
  const entry = deleted.state.trash.find(item => item.pathId === 'p2');
  assert.ok(entry, '길 삭제가 휴지통에 남는다');
  await put(state(removeMoment(withoutP2, m2.id)), 2);
  const restored = await patch({ trashAction: { kind: 'restore', id: entry.id } }, 3);
  assert.equal(restored.restoreNotice, 'path_moments_missing');
  const paths = restored.state.trees[0].paths;
  assert.deepEqual(paths.map(path => path.id), ['p1', 'p2', 'p3']);
  assert.deepEqual(paths[1].momentIds, [a.moments[2].id], '지워진 순간은 빠지고 남은 순간만 순서대로 남는다');
  assert.equal(paths[1].title, '봄날 길');
});

test('path trash entries expire after 30 days like other entries', async () => {
  let now = Date.parse('2026-10-01T00:00:00.000Z');
  const { put, patch, read } = setup({ now: () => now });
  const a = treeWithPaths();
  await put(state(a), 0);
  const removed = await patch({ trees: { upsert: [{ ...a, paths: a.paths.filter(path => path.id !== 'p3') }] } }, 1);
  const entry = removed.state.trash.find(item => item.pathId === 'p3');
  assert.ok(entry);
  now += 30 * 86400000 - 1;
  assert.deepEqual((await read()).trash.map(item => item.id), [entry.id]);
  now += 1;
  assert.deepEqual((await read()).trash, []);
  await assert.rejects(patch({ trashAction: { kind: 'restore', id: entry.id } }, 2, 'expired-path'), { code: 'trash_not_found' });
});

test('16 MiB cap evicts the oldest entry even when it is a path', async () => {
  const { repo, read } = setup({ now: () => Date.parse('2026-10-30T00:00:00.000Z') });
  const a = treeWithPaths();
  const pathEntry = {
    id: 'old-path', kind: 'path', title: '봄날 길', deletedAt: '2026-10-12T00:00:00.000Z',
    treeId: a.id, treeIndex: 0, tree: { id: a.id }, pathId: 'p2', path: a.paths[1], index: 1,
    padding: '가'.repeat(5_592_300)
  };
  const treeEntry = { id: 'new-tree', kind: 'tree', title: 'new-tree', deletedAt: '2026-10-29T00:00:00.000Z', tree: make('new-tree'), index: 0 };
  const entries = [pathEntry, treeEntry];
  assert.ok(Buffer.byteLength(JSON.stringify(entries)) > 16 * 1024 * 1024);
  await repo.commit({ ...principal, doc: { ...state(), trash: entries }, expectedRevision: 0, clientKey: 'legacy', requestHash: 'legacy' });
  assert.deepEqual((await read()).trash.map(entry => entry.id), ['new-tree']);
  assert.deepEqual((await repo.load(principal)).doc.trash.map(entry => entry.id), ['new-tree']);
});

// 한 건 상한 4 MiB 경계값 시험용 트리: 서버가 만드는 트리 휴지통 항목의 UTF-8 바이트 수가
// target이 되게 순간 수(거친 조정)와 첫 순간의 마음 한마디 길이(1바이트 단위 조정)를 맞춘다.
const entryBytesOfTree = tree => {
  const normalized = validateState(state(tree)).trees[0];
  const projected = { id: 'x'.repeat(36), deletedAt: '2026-10-01T00:00:00.000Z', kind: 'tree', title: normalized.title, tree: normalized, index: 0 };
  return Buffer.byteLength(JSON.stringify(projected), 'utf8');
};
const rawMoments = (count, rootNote = '') => Array.from({ length: count }, (_, i) => ({
  id: `m${i}`, parentId: i ? `m${i - 1}` : null, title: 't', note: i ? '' : rootNote,
  emotion: '기쁨', date: '2026-01-01', relation: '', url: '', links: [], createdAt: STAMP
}));
function treeWithExactEntryBytes(target) {
  let count = Math.max(1, Math.floor(target / 200));
  for (let attempt = 0; attempt < 20; attempt++) {
    const tree = { id: 'big-tree', subject: '대상', title: '큰 트리', coverMomentId: '', inbox: false, createdAt: STAMP, updatedAt: STAMP, moments: rawMoments(count) };
    const bytes = entryBytesOfTree(tree);
    const diff = target - bytes;
    if (diff >= 0 && diff <= 500) {
      tree.moments = rawMoments(count, 'a'.repeat(diff));
      assert.equal(entryBytesOfTree(tree), target);
      return tree;
    }
    count = Math.max(1, count + Math.ceil(diff / Math.max(1, Math.round(bytes / count))));
  }
  throw new Error('목표 크기에 맞추지 못했어요.');
}

test('a trash item of exactly 4 MiB is kept when its tree is deleted by PUT', async () => {
  const { put, patch, read } = setup({ now: () => Date.parse('2026-10-01T00:00:00.000Z') });
  const tree = treeWithExactEntryBytes(4 * 1024 * 1024);
  await put(state(tree), 0);
  const result = await put(state(), 1);
  assert.deepEqual(result.state.trees, []);
  assert.equal(result.state.trash.length, 1);
  assert.equal(Buffer.byteLength(JSON.stringify(result.state.trash[0]), 'utf8'), 4 * 1024 * 1024);
  const restored = await patch({ trashAction: { kind: 'restore', id: result.state.trash[0].id } }, 2);
  assert.deepEqual(restored.state.trees.map(item => item.id), [tree.id]);
  assert.deepEqual(restored.state.trash, []);
  assert.deepEqual((await read()).trees.map(item => item.id), [tree.id]);
});

test('a trash item of 4 MiB + 1 byte blocks PUT and PATCH deletion and deletes nothing', async () => {
  const { put, patch, read, repo } = setup({ now: () => Date.parse('2026-10-01T00:00:00.000Z') });
  const tree = treeWithExactEntryBytes(4 * 1024 * 1024 + 1);
  await put(state(tree), 0);
  await assert.rejects(put(state(), 1), { status: 413, code: 'trash_item_too_large' });
  assert.deepEqual((await read()).trees.map(item => item.id), [tree.id], 'PUT이 막히면 트리는 그대로 남는다');
  assert.deepEqual((await read()).trash ?? [], []);
  assert.equal((await repo.load(principal)).revision, 1);
  await assert.rejects(patch({ trees: { remove: [tree.id] } }, 1), { status: 413, code: 'trash_item_too_large' });
  assert.deepEqual((await read()).trees.map(item => item.id), [tree.id], 'PATCH이 막히면 트리는 그대로 남는다');
  assert.deepEqual((await read()).trash ?? [], []);
  assert.equal((await repo.load(principal)).revision, 1);
});

test('a pre-existing trash item over 4 MiB but within 16 MiB can still be restored', async () => {
  const { repo, patch, read } = setup({ now: () => Date.parse('2026-10-30T00:00:00.000Z') });
  const tree = treeWithExactEntryBytes(5 * 1024 * 1024);
  const normalized = validateState(state(tree)).trees[0];
  const entry = { id: 'legacy-big', kind: 'tree', title: normalized.title, deletedAt: '2026-10-29T00:00:00.000Z', tree: normalized, index: 0 };
  const entryBytes = Buffer.byteLength(JSON.stringify(entry), 'utf8');
  assert.ok(entryBytes > 4 * 1024 * 1024, '새 상한보다 큰 기존 항목이다');
  assert.ok(entryBytes <= 16 * 1024 * 1024);
  await repo.commit({ ...principal, doc: { ...state(), trash: [entry] }, expectedRevision: 0, clientKey: 'legacy', requestHash: 'legacy' });
  assert.deepEqual((await read()).trash.map(item => item.id), ['legacy-big']);
  const restored = await patch({ trashAction: { kind: 'restore', id: 'legacy-big' } }, 1);
  assert.deepEqual(restored.state.trees.map(item => item.id), [tree.id]);
  assert.deepEqual(restored.state.trash, []);
});

test('#3115 여러 번호를 한 번의 저장으로 완전히 삭제한다: 옛 모양도 받고, 한도와 섞인 모양은 거절하며, 다시 보내도 한 번이다', async () => {
  const gone = [], { put, patch, read, service } = setup({ onTrashGone: (x) => gone.push(x.subjectId) });
  await put(state(...Array.from({ length: 5 }, (_, i) => make('트리 ' + i))), 0);
  const { state: { trash } } = await patch({ trees: { remove: (await read()).trees.slice(0, 4).map((t) => t.id) } }, 1), ids = trash.map((e) => e.id);
  assert.equal(ids.length, 4); assert.deepEqual(gone, []);
  for (const bad of [{ kind: 'purge', ids: [] }, { kind: 'purge', ids: [ids[0], ids[0]] }, { kind: 'purge', ids: ['나쁜 번호'] }, { kind: 'purge', id: ids[0], ids }, { kind: 'restore', ids }, { kind: 'purge', ids: 'x' }, { kind: 'purge', ids: Array.from({ length: 201 }, (_, i) => 'n' + i) }]) await assert.rejects(patch({ trashAction: bad }, 2, 'bad'), { status: 400, code: 'invalid_request' });
  await assert.rejects(patch({ trashAction: { kind: 'purge', ids: ['none1', 'none2'] } }, 2, 'none'), { status: 404, code: 'trash_not_found' });
  await assert.rejects(service.patch({ ...principal, subjectId: 'other' }, { trashAction: { kind: 'purge', ids }, expectedRevision: 0, clientKey: 'other' }), { code: 'trash_not_found' });
  // 이미 빠진 번호가 섞여 있어도 남은 것을 뺀다. 저장은 한 번이다
  const action = { trashAction: { kind: 'purge', ids: ['none1', ...ids.slice(0, 3)] } }, done = await patch(action, 2, 'many');
  assert.deepEqual([done.revision, done.state.trash.map((e) => e.id), done.state.trees.length], [3, [ids[3]], 1]); assert.deepEqual(await patch(action, 2, 'many'), done); assert.deepEqual(gone, ['owner']);
  await assert.rejects(patch({ trashAction: { kind: 'purge', ids: [ids[3]] } }, 2, 'many'), { code: 'client_key_conflict' });
  assert.deepEqual((await patch({ trashAction: { kind: 'purge', id: ids[3] } }, 3)).state.trash, []); assert.deepEqual(gone, ['owner', 'owner']);
});

test('#3115 되돌린 트리는 옛 공유 링크와 둘러보기 소개를 저절로 다시 열지 않는다', async () => {
  const shareRepo = createMemoryShareRepo(), visibilityRepo = createMemoryTreeVisibilityRepo(), discoverRepo = createMemoryTreeDiscoverRepo();
  let share;
  const { repo, put, patch } = setup({ onCommit: ({ subjectId, changedTreeIds }) => share?.afterSave(subjectId, changedTreeIds) });
  share = createShareService({ shareRepo, workspaceRepo: repo, visibilityRepo, discoverRepo, productId: principal.productId });
  const active = async () => (await shareRepo.list({ ...principal, activeOnly: true })).filter((row) => row.treeId === tree.id);
  const tree = add(make('공개하던 트리'), '공개하던 순간');
  await put(state(tree), 0);
  await shareRepo.create({ ...principal, shareId: 'republish-share'.padEnd(24, 'y'), treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book' });
  await visibilityRepo.set({ ...principal, treeId: tree.id, visibility: 'public' });
  await discoverRepo.set({ ...principal, treeId: tree.id, discover: true });
  await share.afterSave(principal.subjectId); await share.waitForShowSync();
  assert.deepEqual([(await active()).length, discoverRepo.isOn(principal.productId, principal.subjectId, tree.id)], [1, true], '삭제 전에는 공유 링크와 소개가 살아 있다');
  const removed = await patch({ trees: { remove: [tree.id] } }, 1);
  await share.waitForShowSync();
  assert.deepEqual([(await active()).length, discoverRepo.isOn(principal.productId, principal.subjectId, tree.id)], [0, false], '삭제하면 공유 링크를 회수하고 소개를 내린다');
  const restored = await patch({ trashAction: { kind: 'restore', id: removed.state.trash.find((entry) => entry.kind === 'tree').id } }, 2);
  await share.waitForShowSync();
  assert.equal(restored.state.trees[0].id, tree.id);
  assert.deepEqual([(await active()).length, discoverRepo.isOn(principal.productId, principal.subjectId, tree.id)], [0, false], '되돌려도 옛 공유 링크와 소개가 다시 열리지 않는다');
  assert.equal((await shareRepo.load({ productId: principal.productId, shareId: 'republish-share'.padEnd(24, 'y') })).status, 'revoked');
});
