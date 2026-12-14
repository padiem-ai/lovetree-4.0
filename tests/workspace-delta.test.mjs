import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { addMoment, createTree, validateState, normalizePrefs, EMPTY_STATE, MAX_MOMENTS, MAX_TREES } from '../src/domain.js';
import { createApiHandler } from '../server/http.js';
import { createWorkspaceService, readStoredDocument } from '../server/workspace-service.js';
import { repairTreeValues } from '../server/workspace-stored.js';
import { createShareHandler, createShareService } from '../server/share-service.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { ApiError } from '../server/errors.js';
import { OPEN_PREVIEW_MIN_OTHER_MOMENTS, openPreviewOf } from '../server/workspace-summary.js';

/**
 * PATCH 보유 저장(트리 단위 델타, #1815 1차)의 메모리 시험.
 * PostgreSQL 판은 tests/workspace-delta-postgres.test.mjs가 같은 내용을 실제 DB에서 확인한다.
 * 메모리는 동시 잠금이 아니라 단일 스레드 직렬화 모형이므로 PG 통과를 대신 주장하지 않는다.
 */
const PRODUCT = 'lovetree-test';
const CLOCK = '2026-10-27T00:00:00.000Z';
const base = { subject: '윤슬', note: '오래 기억하고 싶은 마음', emotion: '설렘', date: '2026-10-27', url: '' };

function buildHandle({ repo = createMemoryWorkspaceRepo(), subjectId = 'usr_a', maxBodyBytes, workspaceMaxBodyBytes } = {}) {
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const handle = createApiHandler({ authenticate: async () => ({ productId: PRODUCT, subjectId }), service, productId: PRODUCT, maxBodyBytes, workspaceMaxBodyBytes });
  const entry = { handle, repo, subjectId };
  entry.put = (payload, extra = {}) => handle({
    method: 'PUT', path: '/api/workspace', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...payload, expectedSubject: subjectId }), ...extra
  });
  entry.patch = (payload, extra = {}) => handle({
    method: 'PATCH', path: '/api/workspace', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...payload, expectedSubject: subjectId }), ...extra
  });
  entry.get = (extra = {}) => handle({ method: 'GET', path: '/api/workspace', headers: {}, ...extra });
  entry.getFeatures = (features) => handle({ method: 'GET', path: '/api/workspace', headers: {}, query: new URLSearchParams({ features }) });
  return entry;
}

function twoTrees() {
  const first = createTree({ ...base, title: '첫 트리' }, CLOCK);
  const second = createTree({ ...base, title: '둘째 트리' }, CLOCK);
  return { first, second, state: { version: 1, trees: [first, second] } };
}
function editedFirst(first) {
  return addMoment(first, { ...base, title: '새 순간' }, first.moments[0].id, CLOCK);
}

test('#1815 PATCH: 트리 하나만 바꾸면 그 트리만 바뀌고 다른 트리는 그대로다', async () => {
  const { handle, put, patch, get } = buildHandle();
  const { first, second } = twoTrees();
  assert.equal((await put({ state: { version: 1, trees: [first, second] }, expectedRevision: 0, clientKey: 'k-1' })).status, 200);
  const firstNext = editedFirst(first);
  const res = await patch({ trees: { upsert: [firstNext] }, expectedRevision: 1, clientKey: 'k-2' });
  assert.equal(res.status, 200);
  assert.equal(res.body.revision, 2);
  const read = await get();
  assert.equal(read.status, 200);
  const trees = read.body.state.trees;
  assert.deepEqual(trees.find(t => t.id === first.id), validateState({ version: 1, trees: [firstNext] }).trees[0]);
  assert.deepEqual(trees.find(t => t.id === second.id), validateState({ version: 1, trees: [second] }).trees[0]);
  assert.deepEqual(trees.map(t => t.id), [first.id, second.id], '순서는 그대로다');
});

test('#1815 순간 상한까지 저장하고, 넘으면 전체 저장과 변경 저장 모두 안내한다', async () => {
  const { put, patch, get } = buildHandle();
  // 순간 한도가 100000이라 addMoment를 한 개씩 돌리면 O(n²)로 느려진다 — 같은 모양의 순간을 바로 만들어 둔다.
  const almostFull = fullTree('한도 시험', MAX_MOMENTS - 1);
  const stateOf = tree => ({ version: 1, trees: [tree] });
  const initial = await put({ state: stateOf(almostFull), expectedRevision: 0, clientKey: 'limit-below' });
  assert.equal(initial.status, 200);
  assert.equal((await get()).body.state.trees[0].moments.length, MAX_MOMENTS - 1);

  const full = editedFirst(almostFull);
  const filled = await patch({ trees: { upsert: [full] }, expectedRevision: 1, clientKey: 'limit-exact' });
  assert.equal(filled.status, 200);
  const copy = { ...full.moments.at(-1), id: 'limit-over' };
  const over = { ...full, moments: [...full.moments, copy] };
  const rejected = [
    await put({ state: stateOf(over), expectedRevision: 2, clientKey: 'limit-over-put' }),
    await patch({ trees: { upsert: [over] }, expectedRevision: 2, clientKey: 'limit-over-patch' })
  ];
  for (const result of rejected) {
    assert.equal(result.status, 400);
    assert.deepEqual(result.body.error, {
      code: 'invalid_document',
      message: `한 트리에는 ${MAX_MOMENTS}개의 순간까지 담을 수 있어요.`
    });
  }
  const read = await get();
  assert.equal(read.body.revision, 2);
  assert.equal(read.body.state.trees[0].moments.length, MAX_MOMENTS);
});

test('#1815 PATCH: 버전이 어긋난 동시 수정은 PUT과 같은 충돌로 거절된다(409 revision_conflict)', async () => {
  const { handle, put, patch } = buildHandle();
  const { first } = twoTrees();
  await put({ state: { version: 1, trees: [first] }, expectedRevision: 0, clientKey: 'k-1' });
  const stale = await patch({ trees: { upsert: [editedFirst(first)] }, expectedRevision: 0, clientKey: 'k-2' });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.error.code, 'revision_conflict');
  assert.equal(stale.body.error.currentRevision, 1, 'PUT과 같은 현재 개정 표시를 돌려준다');
});

test('#1815 PATCH: 주인만 수정할 수 있다(남의 트리·계정 불일치 거절)', async () => {
  const repo = createMemoryWorkspaceRepo();
  const owner = buildHandle({ repo, subjectId: 'usr_a' });
  const other = buildHandle({ repo, subjectId: 'usr_b' });
  const { first } = twoTrees();
  await owner.put({ state: { version: 1, trees: [first] }, expectedRevision: 0, clientKey: 'k-1' });
  await other.put({ state: { version: 1, trees: [createTree({ ...base, title: '내 트리' }, CLOCK)] }, expectedRevision: 0, clientKey: 'k-1' });
  // 남의 트리를 지우려 하면 자기 문서에 없는 id라 거절한다.
  const steal = await other.patch({ trees: { remove: [first.id] }, expectedRevision: 1, clientKey: 'k-2' });
  assert.equal(steal.status, 404);
  assert.equal(steal.body.error.code, 'tree_not_found');
  // 계정 식별자가 인증과 다르면 PUT과 같은 401이다.
  const wrong = await owner.handle({
    method: 'PATCH', path: '/api/workspace', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ trees: { remove: [] }, expectedRevision: 1, clientKey: 'k-3', expectedSubject: 'usr_b' })
  });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error.code, 'account_changed');
});

test('#1815 PATCH: 없는 트리를 지우면 404다', async () => {
  const { handle, put, patch } = buildHandle();
  const { first } = twoTrees();
  await put({ state: { version: 1, trees: [first] }, expectedRevision: 0, clientKey: 'k-1' });
  const res = await patch({ trees: { remove: ['no-such-tree'] }, expectedRevision: 1, clientKey: 'k-2' });
  assert.equal(res.status, 404);
  assert.equal(res.body.error.code, 'tree_not_found');
});

test('#1815 PATCH: 작업공간 본문 한도를 넘으면 거절된다(413)', async () => {
  // #1870: 작업공간 경로는 따로 큰 한도(기본 160MiB)를 쓴다. 한도 판정 자체는 낮춘 한도로
  // 같은 방식(본문 크기 > 한도)으로 확인한다 — 실제 기본값 통과·초과는 storage-api 시험이 잰다.
  const { handle } = buildHandle({ workspaceMaxBodyBytes: 4 * 1024 * 1024 });
  // 크기 검사는 JSON 해석보다 먼저 걸린다 — 채운 본문으로 한도를 확인한다.
  const huge = JSON.stringify({ trees: { upsert: [], remove: [] }, expectedRevision: 0, clientKey: 'k-huge', expectedSubject: 'usr_a', pad: 'x'.repeat(4 * 1024 * 1024) });
  assert.ok(Buffer.byteLength(huge) > 4 * 1024 * 1024);
  const res = await handle({ method: 'PATCH', path: '/api/workspace', headers: { 'content-type': 'application/json' }, body: huge });
  assert.equal(res.status, 413);
  assert.equal(res.body.error.code, 'payload_too_large');
});

test('#1815 PATCH: PATCH 뒤 GET 결과는 PUT 전체 저장과 같은 모양이다', async () => {
  const { handle, put, patch, get } = buildHandle();
  const { first, second } = twoTrees();
  await put({ state: { version: 1, trees: [first, second] }, expectedRevision: 0, clientKey: 'k-1' });
  const firstNext = editedFirst(first);
  const saved = await patch({ trees: { upsert: [firstNext] }, expectedRevision: 1, clientKey: 'k-2' });
  assert.equal(saved.status, 200);
  const read = await get();
  assert.equal(read.status, 200);
  assert.equal(read.body.revision, 2);
  assert.deepEqual(Object.keys(read.body).sort(), ['revision', 'savedAt', 'state', 'subject'], 'PUT GET과 같은 응답 모양이다');
  assert.equal(typeof read.body.savedAt, 'string');
  assert.equal(read.body.subject, 'usr_a');
  // 기대값: 전체 PUT으로 저장한 결과와 같은 상태다.
  const expected = validateState({ version: 1, trees: [firstNext, second] });
  assert.deepEqual(read.body.state, expected);
});

test('#1815 PATCH: 되묻기(같은 키·같은 내용)는 새 개정을 만들지 않고, 삭제를 다시 보내도 안전하다', async () => {
  const { handle, put, patch, get } = buildHandle();
  const { first, second } = twoTrees();
  await put({ state: { version: 1, trees: [first, second] }, expectedRevision: 0, clientKey: 'k-1' });
  const delta = { trees: { remove: [second.id] }, expectedRevision: 1, clientKey: 'k-del' };
  const firstRes = await patch(delta);
  assert.equal(firstRes.status, 200);
  assert.equal(firstRes.body.revision, 2);
  const retry = await patch(delta);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.revision, 2, '같은 요청은 같은 개정으로 돌려준다');
  const read = await get();
  assert.deepEqual(read.body.state.trees.map(t => t.id), [first.id]);
  const conflict = await patch({ trees: { remove: [first.id] }, expectedRevision: 1, clientKey: 'k-del' });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.error.code, 'client_key_conflict');
});

test('#1815 PATCH: 새 트리·순서·설정은 델타로 바꾸고, GET 기능 표시에 delta-writes가 붙는다', async () => {
  const { handle, put, patch, get, getFeatures } = buildHandle();
  const { first, second } = twoTrees();
  await put({ state: { version: 1, trees: [first, second] }, expectedRevision: 0, clientKey: 'k-1' });
  const third = createTree({ ...base, title: '셋째 트리' }, CLOCK);
  const prefs = { ...EMPTY_STATE().prefs, titleDisplay: 'mine' };
  const res = await patch({
    trees: { upsert: [third] },
    treeOrder: [second.id, third.id, first.id],
    prefs,
    expectedRevision: 1, clientKey: 'k-2'
  });
  assert.equal(res.status, 200);
  const read = await get();
  assert.deepEqual(read.body.state.trees.map(t => t.id), [second.id, third.id, first.id]);
  assert.equal(read.body.state.prefs.titleDisplay, 'mine');
  assert.equal((await getFeatures('bound-writes,delta-writes')).body.deltaWrites, true);
  assert.equal((await getFeatures('bound-writes,delta-writes')).body.writeSubjectBound, true);
  assert.equal(Object.hasOwn((await getFeatures('delta-writes')).body, 'writeSubjectBound'), false);
  assert.equal(Object.hasOwn((await get()).body, 'deltaWrites'), false);
});

test('#1815 PATCH: 전체 PUT 경로는 그대로 남아 있고 변하지 않았다(회귀)', async () => {
  const { handle, put, patch, get } = buildHandle();
  const { first } = twoTrees();
  assert.equal((await put({ state: { version: 1, trees: [first] }, expectedRevision: 0, clientKey: 'k-1' })).status, 200);
  const state = validateState({ version: 1, trees: [editedFirst(first)] });
  const saved = await put({ state, expectedRevision: 1, clientKey: 'k-2' });
  assert.equal(saved.status, 200);
  const read = await get();
  assert.equal(read.body.revision, 2);
  assert.deepEqual(read.body.state, state);
  // PATCH를 모르는 쪽은 메서드가 없다— 서비스 형태 검사가 아니라 405가 나오는지 핸들러로 확인한다.
  const odd = await handle({ method: 'DELETE', path: '/api/workspace', headers: {} });
  assert.equal(odd.status, 405);
});

test('#1815 PATCH: 빈 요청·겹침·모르는 필드는 400이다', async () => {
  const { handle, put, patch } = buildHandle();
  const { first } = twoTrees();
  await put({ state: { version: 1, trees: [first] }, expectedRevision: 0, clientKey: 'k-1' });
  const empty = await patch({ trees: { upsert: [], remove: [] }, expectedRevision: 1, clientKey: 'k-e' });
  assert.equal(empty.status, 400);
  const overlap = await patch({ trees: { upsert: [first], remove: [first.id] }, expectedRevision: 1, clientKey: 'k-o' });
  assert.equal(overlap.status, 400);
  const unknown = await handle({
    method: 'PATCH', path: '/api/workspace', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ trees: { remove: [first.id] }, expectedRevision: 1, clientKey: 'k-x', expectedSubject: 'usr_a', state: { version: 1, trees: [] } })
  });
  assert.equal(unknown.status, 400);
  assert.ok(unknown instanceof Object && unknown.body?.error?.code !== 'internal_error');
});

test('#1815 PATCH: 요청 크기가 PUT 전체보다 작다(300×50에서 1개 트리)', async () => {
  // 실제 300×50 문서는 9.58MB라 기본 본문 한도(4MiB)에 걸린다. 델타는 1개 트리만 보내므로 같은 상황에서 통과한다.
  // 델타 본문 바이트가 전체 PUT 본문보다 크게 작은지 확인한다.
  const { handle, put, patch } = buildHandle();
  const first = createTree({ ...base, title: '첫 트리' }, CLOCK);
  const many = [first];
  for (let i = 1; i < 50; i += 1) {
    let tree = many[i - 1];
    // 300개 순간을 채우려면 오래 걸리므로 작은 트리로 바이트만 비교한다.
    many.push(createTree({ ...base, title: `트리 ${i}` }, CLOCK));
  }
  await put({ state: { version: 1, trees: many }, expectedRevision: 0, clientKey: 'k-1' });
  const firstNext = editedFirst(first);
  const putBytes = Buffer.byteLength(JSON.stringify({ state: { version: 1, trees: [firstNext, ...many.slice(1)] }, expectedRevision: 1, clientKey: 'k-put', expectedSubject: 'usr_a' }));
  const patchBytes = Buffer.byteLength(JSON.stringify({ trees: { upsert: [firstNext] }, expectedRevision: 1, clientKey: 'k-patch', expectedSubject: 'usr_a' }));
  assert.ok(patchBytes < putBytes / 10, `델타(${patchBytes})는 전체(${putBytes})보다 크게 작다`);
});

// ---------------------------------------------------------------- #1871 트리 단위 읽기·부분 검증 저장

const seed = (repo, subjectId, doc) => repo.commit({ productId: PRODUCT, subjectId, doc, expectedRevision: 0, clientKey: `seed-${subjectId}`, requestHash: 'seed' });
const query = (handle, params) => handle({ method: 'GET', path: '/api/workspace', headers: {}, query: new URLSearchParams(params) });
function deviantTree(title = '어긋난 트리') {
  const tree = createTree({ ...base, title }, CLOCK);
  const grown = addMoment(tree, { ...base, title: '둘째 줄기', relation: '이유' }, tree.moments[0].id, CLOCK);
  return { ...grown, moments: grown.moments.map(m => m.id === grown.moments[1].id ? { ...m, parentId: null } : m) };
}
function fullTree(title, count) {
  const seed = grownTree(title, 1);
  const template = seed.moments.at(-1);
  const moments = Array.from({ length: count - seed.moments.length }, (_, index) => ({ ...template, id: `full-${index}` }));
  return { ...seed, moments: [...seed.moments, ...moments] };
}

function grownTree(title, extra = 2) {
  let tree = createTree({ ...base, title }, CLOCK);
  for (let i = 0; i < extra; i += 1) tree = addMoment(tree, { ...base, title: `${title} 순간 ${i + 1}`, relation: '이어서' }, tree.moments[0].id, CLOCK);
  return tree;
}

test('#1871 요약: 트리 겉 정보와 개수·표지만 오고 순간 목록은 오지 않는다', async () => {
  const { put, handle } = buildHandle();
  const first = grownTree('첫 트리', 3);
  const second = { ...grownTree('둘째 트리', 1), coverMomentId: '' };
  const cover = first.moments[2];
  await put({ state: { version: 1, trees: [{ ...first, coverMomentId: cover.id }, second] }, expectedRevision: 0, clientKey: 'k-1' });
  const res = await query(handle, { view: 'summary', features: 'bound-writes,delta-writes' });
  assert.equal(res.status, 200);
  assert.equal(res.body.summary, true);
  assert.equal(res.body.revision, 1);
  assert.equal(res.body.subject, 'usr_a');
  assert.equal(res.body.writeSubjectBound, true);
  assert.equal(res.body.deltaWrites, true);
  assert.equal(typeof res.body.prefs.theme, 'string');
  assert.deepEqual(res.body.trees.map(tree => tree.id), [first.id, second.id]);
  const [a, b] = res.body.trees;
  assert.equal(Object.hasOwn(a, 'moments'), false, '순간 목록은 보내지 않는다');
  assert.equal(a.momentCount, 4);
  assert.equal(a.title, first.title);
  assert.equal(a.coverMomentId, cover.id);
  assert.equal(a.cover.id, cover.id, '표지 순간 하나만 함께 온다');
  assert.equal(a.root.id, first.moments[0].id, '시작 순간 하나만 함께 온다');
  assert.equal(b.momentCount, 2);
  assert.equal(b.cover, null);
  assert.ok(JSON.stringify(res.body).length < JSON.stringify((await handle({ method: 'GET', path: '/api/workspace', headers: {} })).body).length, '요약이 전체보다 작다');
});

test('#1871 요약: 기록이 없는 계정은 빈 요약이고, 계약 밖 질의는 400이다', async () => {
  const { handle } = buildHandle();
  const empty = await query(handle, { view: 'summary' });
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.trees, []);
  assert.equal(empty.body.revision, 0);
  assert.equal(empty.body.themeMissing, true);
  for (const params of [{ view: 'full' }, { view: 'summary', tree: 'x' }, { tree: '../etc' }, { tree: 'a'.repeat(81) }]) {
    const bad = await query(handle, params);
    assert.equal(bad.status, 400, JSON.stringify(params));
    assert.equal(bad.body.error.code, 'invalid_request');
  }
});

test('#1871 트리 읽기: 전체 읽기와 같은 트리를 한 개만 준다', async () => {
  const { put, handle, get } = buildHandle();
  const first = grownTree('첫 트리', 2), second = grownTree('둘째 트리', 3);
  await put({ state: { version: 1, trees: [first, second] }, expectedRevision: 0, clientKey: 'k-1' });
  const res = await query(handle, { tree: second.id });
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['revision', 'savedAt', 'subject', 'tree']);
  assert.equal(res.body.revision, 1);
  assert.deepEqual(res.body.tree, (await get()).body.state.trees.find(tree => tree.id === second.id));
  assert.equal((await query(handle, { tree: 'nope' })).status, 404);
  assert.equal((await query(handle, { tree: 'nope' })).body.error.code, 'tree_not_found');
});

test('#1871 트리 읽기: 읽을 수 없는 트리는 422이고 내용은 새지 않는다. 다른 트리는 열린다', async () => {
  const repo = createMemoryWorkspaceRepo();
  const { handle } = buildHandle({ repo });
  const good = grownTree('멀쩡한 트리', 1), bad = deviantTree('둘째 줄기 트리');
  await seed(repo, 'usr_a', { version: 1, trees: [bad, good] });
  const unreadable = await query(handle, { tree: bad.id });
  assert.equal(unreadable.status, 422);
  assert.equal(unreadable.body.error.code, 'tree_unreadable');
  assert.equal(JSON.stringify(unreadable.body).includes('둘째 줄기'), false);
  assert.equal((await query(handle, { tree: good.id })).status, 200);
});

test('#1871 트리 읽기·요약: 문서의 inbox는 하나만 참이다(앞선 트리가 이긴다)', async () => {
  const repo = createMemoryWorkspaceRepo();
  const { handle, get } = buildHandle({ repo });
  const a = { ...grownTree('앞 모음', 0), inbox: true }, b = { ...grownTree('뒤 모음', 0), inbox: true };
  await seed(repo, 'usr_a', { version: 1, trees: [a, b] });
  const full = (await get()).body.state.trees;
  assert.deepEqual(full.map(tree => tree.inbox), [true, false]);
  const summary = (await query(handle, { view: 'summary' })).body.trees;
  assert.deepEqual(summary.map(tree => tree.inbox), [true, false]);
  assert.equal((await query(handle, { tree: b.id })).body.tree.inbox, false);
  assert.equal((await query(handle, { tree: a.id })).body.tree.inbox, true);
});

test('#1871 요약·트리 읽기는 저장소 문서를 바꾸지 않고, 남의 계정 트리는 볼 수 없다', async () => {
  const repo = createMemoryWorkspaceRepo();
  const owner = buildHandle({ repo, subjectId: 'usr_a' });
  const other = buildHandle({ repo, subjectId: 'usr_b' });
  const tree = grownTree('내 트리', 1);
  await owner.put({ state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'k-1' });
  const before = JSON.stringify((await repo.load({ productId: PRODUCT, subjectId: 'usr_a' })).doc);
  await query(owner.handle, { view: 'summary' });
  await query(owner.handle, { tree: tree.id });
  assert.equal(JSON.stringify((await repo.load({ productId: PRODUCT, subjectId: 'usr_a' })).doc), before);
  assert.equal((await query(other.handle, { tree: tree.id })).status, 404, '다른 계정에는 없는 트리다');
  assert.deepEqual((await query(other.handle, { view: 'summary' })).body.trees, []);
});

test('#1871 부분 검증 PATCH: 바뀐 트리만 검증하고, 읽을 수 없는 다른 트리는 그 자리에 원본 그대로 남는다', async () => {
  const repo = createMemoryWorkspaceRepo();
  const { patch, get } = buildHandle({ repo });
  const bad = deviantTree('격리될 트리'), a = grownTree('가 트리', 1), b = grownTree('나 트리', 1);
  await seed(repo, 'usr_a', { version: 1, trees: [a, bad, b] });
  const aNext = editedFirst(a);
  const res = await patch({ trees: { upsert: [aNext] }, expectedRevision: 1, clientKey: 'k-2' });
  assert.equal(res.status, 200);
  const stored = (await repo.load({ productId: PRODUCT, subjectId: 'usr_a' })).doc;
  assert.deepEqual(stored.trees.map(tree => tree.id), [a.id, bad.id, b.id], '격리 트리도 제자리에 있다(순서가 바뀌지 않는다)');
  assert.deepEqual(stored.trees[1], bad, '읽을 수 없는 트리 원본은 손대지 않는다');
  assert.deepEqual(stored.trees[2], b, '바뀌지 않은 트리 원본은 그대로다');
  const read = await get();
  assert.equal(read.body.quarantined, 1);
  assert.deepEqual(read.body.state.trees.map(tree => tree.id), [a.id, b.id]);
  assert.equal(read.body.state.trees[0].moments.length, aNext.moments.length);
});

test('#1871 부분 검증 PATCH: 결과가 전체 PUT 저장과 같다(새 트리·삭제·같은 내용 되보내기·설정)', async () => {
  const first = grownTree('첫 트리', 2), second = grownTree('둘째 트리', 1), third = grownTree('셋째 트리', 0);
  const firstNext = editedFirst(first);
  const prefs = { ...EMPTY_STATE().prefs, titleDisplay: 'video' };
  const added = createTree({ ...base, title: '새 트리' }, CLOCK);
  const scenarios = [
    { name: '한 트리 수정', patch: { trees: { upsert: [firstNext] } }, expected: [firstNext, second, third] },
    { name: '새 트리 추가', patch: { trees: { upsert: [added] } }, expected: [first, second, third, added] },
    { name: '트리 삭제', patch: { trees: { remove: [second.id] } }, expected: [first, third] },
    { name: '같은 내용 되보내기', patch: { trees: { upsert: [second] }, prefs }, expected: [first, second, third], prefs },
    { name: '수정과 삭제를 함께', patch: { trees: { upsert: [firstNext], remove: [third.id] } }, expected: [firstNext, second] }
  ];
  for (const scenario of scenarios) {
    const viaPatch = buildHandle(), viaPut = buildHandle();
    await viaPatch.put({ state: { version: 1, trees: [first, second, third] }, expectedRevision: 0, clientKey: 'k-1' });
    const patched = await viaPatch.patch({ ...scenario.patch, expectedRevision: 1, clientKey: 'k-2' });
    assert.equal(patched.status, 200, scenario.name);
    const got = (await viaPatch.get()).body.state;
    await viaPut.put({ state: { version: 1, trees: scenario.expected, ...(scenario.prefs ? { prefs: scenario.prefs } : {}) }, expectedRevision: 0, clientKey: 'k-1' });
    assert.deepEqual(got.trees, (await viaPut.get()).body.state.trees, scenario.name);
    if (scenario.prefs) assert.equal(got.prefs.titleDisplay, 'video', scenario.name);
  }
});

test('#1871 부분 검증 PATCH: inbox는 여러 트리에 걸쳐 하나만 참이다(PUT과 같은 결과)', async () => {
  const keep = { ...grownTree('모아둔 순간', 1), inbox: true };
  const other = grownTree('다른 트리', 1);
  const viaPatch = buildHandle(), viaPut = buildHandle();
  await viaPatch.put({ state: { version: 1, trees: [other, keep] }, expectedRevision: 0, clientKey: 'k-1' });
  const claimed = { ...other, inbox: true };
  const patched = await viaPatch.patch({ trees: { upsert: [claimed] }, expectedRevision: 1, clientKey: 'k-2' });
  assert.equal(patched.status, 200);
  await viaPut.put({ state: { version: 1, trees: [claimed, keep] }, expectedRevision: 0, clientKey: 'k-1' });
  const got = (await viaPatch.get()).body.state.trees;
  assert.deepEqual(got, (await viaPut.get()).body.state.trees);
  assert.deepEqual(got.map(tree => tree.inbox), [true, false], '앞선 트리가 이기고 뒤의 inbox는 거짓으로 정리된다');
});

test('#1871 부분 검증 PATCH: 트리 수 상한을 넘는 합침은 400이고 저장은 바뀌지 않는다', async () => {
  const { put, patch, get } = buildHandle();
  const trees = Array.from({ length: MAX_TREES }, (_, index) => createTree({ ...base, title: `트리 ${index}` }, CLOCK));
  await put({ state: { version: 1, trees }, expectedRevision: 0, clientKey: 'k-1' });
  const over = await patch({ trees: { upsert: [createTree({ ...base, title: '한도 넘김' }, CLOCK)] }, expectedRevision: 1, clientKey: 'k-2' });
  assert.equal(over.status, 400);
  assert.equal(over.body.error.code, 'invalid_document');
  assert.equal((await get()).body.revision, 1);
});

test('#1871 부분 검증 PATCH: 저장 뒤 훅에는 바뀐 트리 id만 간다', async () => {
  const seen = [];
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: PRODUCT, onCommit: event => seen.push(event) });
  const principal = { productId: PRODUCT, subjectId: 'usr_a' };
  const a = grownTree('가', 1), b = grownTree('나', 1);
  await service.write(principal, { state: { version: 1, trees: [a, b] }, expectedRevision: 0, clientKey: 'k-1' });
  seen.length = 0;
  await service.patch(principal, { trees: { upsert: [editedFirst(a), b] }, expectedRevision: 1, clientKey: 'k-2' });
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].changedTreeIds, [a.id], '내용이 같은 트리(나)는 바뀐 것으로 세지 않는다');
});

test('#1871 호환: 요약 읽기·부분 PATCH 뒤에도 전체 GET·전체 PUT은 같은 모양이다', async () => {
  const { put, patch, get, handle } = buildHandle();
  const a = grownTree('가', 2), b = grownTree('나', 1);
  await put({ state: { version: 1, trees: [a, b] }, expectedRevision: 0, clientKey: 'k-1' });
  assert.equal((await patch({ trees: { upsert: [editedFirst(a)] }, expectedRevision: 1, clientKey: 'k-2' })).status, 200);
  const full = await get();
  assert.deepEqual(Object.keys(full.body).sort(), ['revision', 'savedAt', 'state', 'subject']);
  const again = await put({ state: full.body.state, expectedRevision: 2, clientKey: 'k-3' });
  assert.equal(again.status, 200);
  assert.deepEqual((await get()).body.state, full.body.state);
  const summary = await query(handle, { view: 'summary' });
  assert.equal(summary.body.revision, 3);
  assert.deepEqual(summary.body.trees.map(tree => tree.momentCount), full.body.state.trees.map(tree => tree.moments.length));
});

test('#1871 부분 검증 PATCH와 전체 검증 PATCH는 같은 결과를 낸다(저장 문서·읽기 결과·훅)', async () => {
  const first = grownTree('첫 트리', 2), second = grownTree('둘째 트리', 1), third = { ...grownTree('모아둔 순간', 0), inbox: true };
  const firstNext = editedFirst(first);
  const added = { ...createTree({ ...base, title: '새 트리' }, CLOCK), inbox: true };
  const prefs = { ...EMPTY_STATE().prefs, titleDisplay: 'mine' };
  const scenarios = [
    { name: '한 트리 수정', patch: { trees: { upsert: [firstNext] } } },
    { name: '새 트리 추가', patch: { trees: { upsert: [added] } } },
    { name: '트리 삭제', patch: { trees: { remove: [second.id] } } },
    { name: '같은 내용 되보내기+설정', patch: { trees: { upsert: [second] }, prefs } },
    { name: '수정+삭제+새 inbox', patch: { trees: { upsert: [firstNext, added], remove: [second.id] } } }
  ];
  for (const scenario of scenarios) {
    const hooks = { partial: [], full: [] };
    const run = async kind => {
      const repo = createMemoryWorkspaceRepo();
      let trashId = 0;
      const service = createWorkspaceService({ repo, productId: PRODUCT, now: () => Date.parse(CLOCK),
        makeTrashId: () => `trash-${++trashId}`, onCommit: event => hooks[kind].push(event.changedTreeIds) });
      const principal = { productId: PRODUCT, subjectId: 'usr_a' };
      await service.write(principal, { state: { version: 1, trees: [first, second, third] }, expectedRevision: 0, clientKey: 'k-1' });
      hooks[kind].length = 0;
      const forced = kind === 'full' ? { treeOrder: (await expectedOrder(scenario)) } : {};
      await service.patch(principal, { ...scenario.patch, ...forced, expectedRevision: 1, clientKey: 'k-2' });
      return { stored: (await repo.load({ productId: PRODUCT, subjectId: 'usr_a' })).doc, read: await service.read(principal) };
    };
    // 순서를 보내면 기존 전체 검증 경로로 처리된다 — 부분 경로가 만드는 자연스러운 순서를 그대로 보내 비교한다.
    const expectedOrder = async s => {
      const ids = [first.id, second.id, third.id].filter(id => !(s.patch.trees.remove ?? []).includes(id));
      for (const tree of s.patch.trees.upsert ?? []) if (!ids.includes(tree.id)) ids.push(tree.id);
      return ids;
    };
    const partial = await run('partial'), full = await run('full');
    assert.deepEqual(partial.stored, full.stored, `${scenario.name}: 저장 문서`);
    assert.deepEqual(partial.read.state, full.read.state, `${scenario.name}: 읽기 결과`);
    assert.deepEqual(hooks.partial, hooks.full, `${scenario.name}: 훅이 받는 바뀐 트리`);
  }
});

test('#1871 부분 검증 PATCH: 트리끼리 id가 겹치면 — 같은 id 업서트는 교체, 겹친 저장 문서는 전체 읽기와 같게 읽힌다', async () => {
  const first = grownTree('첫 트리', 1), second = grownTree('둘째 트리', 1);
  // (1) 보낸 트리의 id가 이미 있는 트리와 같으면 그 자리를 교체한다(PUT과 같은 결과).
  const viaPatch = buildHandle(), viaPut = buildHandle();
  await viaPatch.put({ state: { version: 1, trees: [first, second] }, expectedRevision: 0, clientKey: 'k-1' });
  const replacement = { ...grownTree('바뀐 트리', 2), id: second.id };
  assert.equal((await viaPatch.patch({ trees: { upsert: [replacement] }, expectedRevision: 1, clientKey: 'k-2' })).status, 200);
  await viaPut.put({ state: { version: 1, trees: [first, replacement] }, expectedRevision: 0, clientKey: 'k-1' });
  assert.deepEqual((await viaPatch.get()).body.state.trees, (await viaPut.get()).body.state.trees);
  // (2) 겹친 id의 업서트 목록은 400이다.
  const twice = await viaPatch.patch({ trees: { upsert: [replacement, replacement] }, expectedRevision: 2, clientKey: 'k-3' });
  assert.equal(twice.status, 400);
  // (3) 같은 id가 두 번 저장돼 있던 문서(옛 규칙): 다른 트리를 PATCH해도 읽기 결과는 PATCH 전과 같고 나중 것은 계속 빠진 채 보관된다.
  const repo = createMemoryWorkspaceRepo();
  const dup = { ...grownTree('겹친 나중 트리', 1), id: first.id };
  await seed(repo, 'usr_a', { version: 1, trees: [first, dup, second] });
  const owner = buildHandle({ repo });
  const before = (await owner.get()).body;
  assert.equal(before.quarantined, 1);
  assert.equal((await owner.patch({ trees: { upsert: [editedFirst(second)] }, expectedRevision: 1, clientKey: 'k-4' })).status, 200);
  const after = (await owner.get()).body;
  assert.equal(after.quarantined, 1);
  assert.deepEqual(after.state.trees.map(tree => tree.id), [first.id, second.id]);
  assert.deepEqual(after.state.trees[0], before.state.trees[0], '앞선 같은 id 트리가 계속 읽힌다');
  const stored = (await repo.load({ productId: PRODUCT, subjectId: 'usr_a' })).doc;
  assert.equal(stored.trees.some(tree => tree.title === dup.title), true, '나중 트리 원본은 지워지지 않았다');
  // 겹친 id를 새 트리로 교체하면 두 원본 모두 새 트리가 대신한다(전체 읽기의 "나중 것은 격리" 규칙과 같다).
  assert.equal((await owner.patch({ trees: { upsert: [{ ...grownTree('대신 들어온 트리', 0), id: first.id }] }, expectedRevision: 2, clientKey: 'k-5' })).status, 200);
  assert.equal((await owner.get()).body.quarantined, undefined);
});

test('#1871 부분 검증 PATCH: 트리 한도 한 개 아래에 새 트리 1개는 통과하고 한도를 넘기는 하나는 거절된다', async () => {
  const { put, patch, get } = buildHandle();
  const trees = Array.from({ length: MAX_TREES - 1 }, (_, index) => createTree({ ...base, title: `트리 ${index}` }, CLOCK));
  await put({ state: { version: 1, trees }, expectedRevision: 0, clientKey: 'k-1' });
  const last = createTree({ ...base, title: '마지막 한 칸' }, CLOCK);
  assert.equal((await patch({ trees: { upsert: [last] }, expectedRevision: 1, clientKey: 'k-2' })).status, 200);
  assert.equal((await get()).body.state.trees.length, MAX_TREES);
  const over = await patch({ trees: { upsert: [createTree({ ...base, title: '한도 넘김' }, CLOCK)] }, expectedRevision: 2, clientKey: 'k-3' });
  assert.equal(over.status, 400);
  // 하나를 지우면서 새 트리를 넣는 합침은 한도를 넘지 않아 통과한다.
  const swap = await patch({ trees: { upsert: [createTree({ ...base, title: '바꿔 들어옴' }, CLOCK)], remove: [last.id] }, expectedRevision: 2, clientKey: 'k-4' });
  assert.equal(swap.status, 200);
  assert.equal((await get()).body.state.trees.length, MAX_TREES);
});

test('#1871 PATCH 순서 변경(전체 검증 경로)은 PUT과 같은 결과이고, 어긋난 순서는 400이다', async () => {
  const a = grownTree('가', 1), b = grownTree('나', 1), c = grownTree('다', 1);
  const viaPatch = buildHandle(), viaPut = buildHandle();
  const aNext = editedFirst(a);
  await viaPatch.put({ state: { version: 1, trees: [a, b, c] }, expectedRevision: 0, clientKey: 'k-1' });
  const moved = await viaPatch.patch({ trees: { upsert: [aNext] }, treeOrder: [c.id, a.id, b.id], expectedRevision: 1, clientKey: 'k-2' });
  assert.equal(moved.status, 200);
  await viaPut.put({ state: { version: 1, trees: [c, aNext, b] }, expectedRevision: 0, clientKey: 'k-1' });
  assert.deepEqual((await viaPatch.get()).body.state.trees, (await viaPut.get()).body.state.trees);
  for (const treeOrder of [[a.id, b.id], [a.id, b.id, c.id, 'extra'], [a.id, a.id, b.id]]) {
    const bad = await viaPatch.patch({ trees: { upsert: [aNext] }, treeOrder, expectedRevision: 2, clientKey: `k-${treeOrder.length}-${treeOrder[1]}` });
    assert.equal(bad.status, 400, JSON.stringify(treeOrder));
  }
  assert.equal((await viaPatch.get()).body.revision, 2, '거절된 요청은 저장을 바꾸지 않는다');
});

// ---------------------------------------------------------------- #1871 깨진(읽을 수 없는) 트리 보존
// 서버가 읽지 못해 응답에서 뺀 트리는 어떤 저장 경로를 거쳐도 서버 보관 문서에 그대로 남아야 한다(#986).
// 보존 여부는 바이트 단위로 견준다(저장소에서 다시 읽은 원본을 JSON 바이트로 비교).
const bytesOf = tree => Buffer.from(JSON.stringify(tree), 'utf8');
async function brokenDoc({ valid = 3, inboxLast = false } = {}) {
  const repo = createMemoryWorkspaceRepo();
  const trees = Array.from({ length: valid }, (_, index) => grownTree(`정상 ${index}`, 1));
  if (inboxLast) trees[valid - 1] = { ...trees[valid - 1], inbox: true };
  const broken = deviantTree('읽을 수 없는 트리');
  await seed(repo, 'usr_a', { version: 1, trees: [trees[0], broken, ...trees.slice(1)] });
  const originalBytes = bytesOf((await repo.load({ productId: PRODUCT, subjectId: 'usr_a' })).doc.trees[1]);
  const handle = buildHandle({ repo });
  const storedBroken = async () => (await repo.load({ productId: PRODUCT, subjectId: 'usr_a' })).doc.trees.find(tree => tree.id === broken.id);
  return { repo, trees, broken, originalBytes, storedBroken, ...handle };
}

test('#1871 깨진 트리 보존: 읽기는 뺀 개수만 알리고, 부분 검증 PATCH(다른 트리 수정·삭제·추가)는 원본을 제자리에 그대로 둔다', async () => {
  const h = await brokenDoc();
  const read = (await h.get()).body;
  assert.equal(read.quarantined, 1);
  assert.deepEqual(read.state.trees.map(tree => tree.id), h.trees.map(tree => tree.id), '깨진 트리는 읽기 응답에 없다');
  let revision = read.revision;
  const steps = [
    ['다른 트리 수정', { trees: { upsert: [editedFirst(h.trees[0])] } }],
    ['다른 트리 삭제', { trees: { remove: [h.trees[2].id] } }],
    ['새 트리 추가', { trees: { upsert: [createTree({ ...base, title: '새 트리' }, CLOCK)] } }]
  ];
  for (const [index, [name, patch]] of steps.entries()) {
    const res = await h.patch({ ...patch, expectedRevision: revision, clientKey: `k-step-${index}` });
    assert.equal(res.status, 200, name);
    revision = res.body.revision;
    assert.equal(Buffer.compare(bytesOf(await h.storedBroken()), h.originalBytes), 0, `${name}: 깨진 트리 바이트`);
  }
  const stored = (await h.repo.load({ productId: PRODUCT, subjectId: 'usr_a' })).doc.trees;
  assert.equal(stored[1].id, h.broken.id, '부분 검증 PATCH는 깨진 트리의 자리도 바꾸지 않는다');
});

test('#1871 깨진 트리 보존: 전체 검증 경로(순서 변경·inbox 중복·트리 수 상한 근처)에서도 원본 바이트가 그대로 남는다', async () => {
  // (1) 순서 변경 — 서버가 읽은 트리 순서만 바뀌고 깨진 트리 원본은 문서 끝으로 옮겨 붙는다(내용은 같다).
  const order = await brokenDoc();
  const [a, b, c] = order.trees;
  const reordered = await order.patch({ trees: { upsert: [editedFirst(a)] }, treeOrder: [c.id, a.id, b.id], expectedRevision: 1, clientKey: 'k-order' });
  assert.equal(reordered.status, 200);
  assert.equal(Buffer.compare(bytesOf(await order.storedBroken()), order.originalBytes), 0, '순서 변경: 깨진 트리 바이트');
  assert.deepEqual((await order.get()).body.state.trees.map(tree => tree.id), [c.id, a.id, b.id]);
  assert.equal((await order.get()).body.quarantined, 1);

  // (2) inbox 중복 — 새 inbox 트리가 앞서고 기존 inbox 트리는 거짓으로 정리되는 전체 검증 경로.
  const inbox = await brokenDoc({ inboxLast: true });
  const claimed = { ...inbox.trees[0], inbox: true };
  const claimedRes = await inbox.patch({ trees: { upsert: [claimed] }, expectedRevision: 1, clientKey: 'k-inbox' });
  assert.equal(claimedRes.status, 200);
  assert.deepEqual((await inbox.get()).body.state.trees.map(tree => tree.inbox), [true, false, false]);
  assert.equal(Buffer.compare(bytesOf(await inbox.storedBroken()), inbox.originalBytes), 0, 'inbox 중복: 깨진 트리 바이트');

  // (3) 트리 수 상한 근처 — 읽히는 트리 (한도-1)개 + 깨진 1개. 하나 더하면 저장소는 한도를 넘지만
  // 읽히는 트리는 한도라 통과하고(전체 검증 경로), 읽히는 트리가 한도를 넘는 합침은 400이다.
  const cap = await brokenDoc({ valid: MAX_TREES - 1 });
  const lastAllowed = createTree({ ...base, title: '한도 마지막' }, CLOCK);
  assert.equal((await cap.patch({ trees: { upsert: [lastAllowed] }, expectedRevision: 1, clientKey: 'k-cap-ok' })).status, 200);
  assert.equal((await cap.get()).body.state.trees.length, MAX_TREES);
  assert.equal(Buffer.compare(bytesOf(await cap.storedBroken()), cap.originalBytes), 0, '상한 근처 통과: 깨진 트리 바이트');
  const over = await cap.patch({ trees: { upsert: [createTree({ ...base, title: '한도 넘김' }, CLOCK)] }, expectedRevision: 2, clientKey: 'k-cap-over' });
  assert.equal(over.status, 400);
  assert.equal(Buffer.compare(bytesOf(await cap.storedBroken()), cap.originalBytes), 0, '상한 초과 거절: 깨진 트리 바이트');
  assert.equal((await cap.get()).body.revision, 2, '거절된 요청은 저장을 바꾸지 않는다');
});

test('#1871 깨진 트리 보존: 전체 저장(PUT) — 읽은 그대로 되보내기·다른 트리 수정·트리 삭제·순서 변경 모두 원본 바이트가 남는다', async () => {
  const h = await brokenDoc();
  let { revision, state } = (await h.get()).body;
  const puts = [
    ['읽은 그대로', state],
    ['다른 트리 수정', { ...state, trees: state.trees.map((tree, index) => index === 0 ? editedFirst(tree) : tree) }],
    ['순서 변경', { ...state, trees: [...state.trees].reverse() }],
    ['트리 삭제', { ...state, trees: state.trees.slice(1) }]
  ];
  for (const [index, [name, next]] of puts.entries()) {
    const res = await h.put({ state: next, expectedRevision: revision, clientKey: `k-put-${index}` });
    assert.equal(res.status, 200, name);
    revision = res.body.revision;
    state = validateState(next);
    assert.equal(Buffer.compare(bytesOf(await h.storedBroken()), h.originalBytes), 0, `PUT ${name}: 깨진 트리 바이트`);
    assert.equal((await h.get()).body.quarantined, 1, `PUT ${name}: 여전히 뺀 트리 1개로 알린다`);
  }
});

test('#1871 깨진 트리 보존: 같은 id가 두 번 저장된 문서의 뒤쪽 사본도 전체 저장·PATCH(부분·전체 경로)에서 지워지지 않는다', async () => {
  const first = grownTree('앞 트리', 1), second = grownTree('둘째 트리', 1);
  const shadow = { ...grownTree('같은 id 뒤쪽', 1), id: first.id };
  for (const mode of ['put', 'patch-partial', 'patch-full']) {
    const repo = createMemoryWorkspaceRepo();
    const h = buildHandle({ repo });
    await seed(repo, 'usr_a', { version: 1, trees: [first, shadow, second] });
    const before = bytesOf((await repo.load({ productId: PRODUCT, subjectId: 'usr_a' })).doc.trees[1]);
    const edited = editedFirst(second);
    const res = mode === 'put'
      ? await h.put({ state: { ...(await h.get()).body.state, trees: [first, edited].map(tree => validateState({ version: 1, trees: [tree] }).trees[0]) }, expectedRevision: 1, clientKey: 'k-1' })
      : await h.patch({ trees: { upsert: [edited] }, ...(mode === 'patch-full' ? { treeOrder: [first.id, second.id] } : {}), expectedRevision: 1, clientKey: 'k-1' });
    assert.equal(res.status, 200, mode);
    const stored = (await repo.load({ productId: PRODUCT, subjectId: 'usr_a' })).doc.trees;
    assert.equal(stored.some(tree => Buffer.compare(bytesOf(tree), before) === 0), true, `${mode}: 뒤쪽 사본 바이트가 남아 있다`);
    assert.equal((await h.get()).body.quarantined, 1, `${mode}: 계속 뺀 트리 1개로 읽힌다`);
  }
});

test('#1871 깨진 트리 보존의 예외 — 고객이 같은 id로 새 트리를 보내면 새 것이 이긴다(부분·전체 경로 모두)', async () => {
  for (const withOrder of [false, true]) {
    const h = await brokenDoc();
    const replacement = { ...grownTree('다시 만든 트리', 0), id: h.broken.id };
    const res = await h.patch({ trees: { upsert: [replacement] }, ...(withOrder ? { treeOrder: [...h.trees.map(tree => tree.id), h.broken.id] } : {}), expectedRevision: 1, clientKey: 'k-replace' });
    assert.equal(res.status, 200, String(withOrder));
    const got = (await h.get()).body;
    assert.equal(got.quarantined, undefined, '교체되어 더는 빠진 트리가 없다');
    assert.ok(got.state.trees.some(tree => tree.id === h.broken.id));
  }
});

// ---- #1871 첫 열기 읽기(view=open): 큰 계정은 트리 요약 + 고른 트리 하나를 먼저 주고, 그 밖에는 전체 읽기와 같다

// 순간이 많은 트리를 빠르게 만든다(한 줄로 이어진 모양). 저장 문서에 바로 심어 쓴다.
function bulkTree(title, count) {
  const tree = createTree({ ...base, title }, CLOCK);
  const root = tree.moments[0];
  const moments = [root];
  for (let i = 1; i < count; i += 1) moments.push({ ...root, id: `${tree.id.slice(0, 20)}-b${i}`, parentId: moments[i - 1].id, relation: '이어서', title: `${title} ${i}`, links: [] });
  return validateState({ version: 1, trees: [{ ...tree, moments }] }).trees[0];
}
const OPEN_FEATURES = 'bound-writes,delta-writes';

test('#1871 첫 열기 읽기: 다른 트리의 순간이 많은 계정은 트리 요약과 고른 트리 하나만 먼저 준다', async () => {
  const repo = createMemoryWorkspaceRepo();
  const { handle, get } = buildHandle({ repo });
  const trees = ['가', '나', '다', '라'].map(title => bulkTree(title, 600));
  await seed(repo, 'usr_a', { version: 1, trees, prefs: { theme: 'garden' } });
  const full = (await handle({ method: 'GET', path: '/api/workspace', headers: {}, query: new URLSearchParams({ features: OPEN_FEATURES }) })).body;
  const res = await query(handle, { view: 'open', tree: trees[2].id, features: OPEN_FEATURES });
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['deltaWrites', 'open', 'prefs', 'revision', 'savedAt', 'subject', 'summary', 'tree', 'trees', 'writeSubjectBound']);
  assert.equal(res.body.summary, true);
  assert.equal(res.body.open, true);
  assert.equal(res.body.revision, full.revision);
  assert.equal(res.body.subject, 'usr_a');
  assert.deepEqual(res.body.prefs, full.state.prefs, '설정은 전체 읽기와 같은 값이다');
  assert.deepEqual(res.body.trees, (await query(handle, { view: 'summary' })).body.trees, '요약은 요약 읽기와 같다');
  assert.equal(res.body.trees.every(tree => !Object.hasOwn(tree, 'moments')), true, '다른 트리의 순간 목록은 오지 않는다');
  assert.deepEqual(res.body.tree, full.state.trees[2], '고른 트리는 전체 읽기의 그 트리와 같다');
  assert.ok(JSON.stringify(res.body).length < JSON.stringify(full).length / 2, '전체 문서보다 훨씬 작다');
  // 고른 트리가 없거나 문서에 없는 id면 첫 트리를 준다.
  assert.equal((await query(handle, { view: 'open' })).body.tree.id, trees[0].id);
  assert.equal((await query(handle, { view: 'open', tree: 'nope' })).body.tree.id, trees[0].id);
  // 읽기는 저장 문서를 바꾸지 않는다.
  assert.deepEqual((await get()).body, (await handle({ method: 'GET', path: '/api/workspace', headers: {} })).body);
  assert.equal((await repo.load({ productId: PRODUCT, subjectId: 'usr_a' })).revision, 1);
});

test('#1871 첫 열기 읽기: 작은 계정·한 트리에 몰린 계정·경계값은 전체 읽기와 같은 본문이다(요청 한 번)', async () => {
  const fullOf = async handle => (await handle({ method: 'GET', path: '/api/workspace', headers: {}, query: new URLSearchParams({ features: OPEN_FEATURES }) })).body;
  // 기록이 없는 계정
  const empty = buildHandle();
  assert.deepEqual((await query(empty.handle, { view: 'open', features: OPEN_FEATURES })).body, await fullOf(empty.handle));
  // 작은 계정
  const small = buildHandle();
  await small.put({ state: { version: 1, trees: [grownTree('첫 트리', 3), grownTree('둘째 트리', 2)] }, expectedRevision: 0, clientKey: 'k-1' });
  const smallOpen = await query(small.handle, { view: 'open', features: OPEN_FEATURES });
  assert.equal(smallOpen.status, 200);
  assert.deepEqual(smallOpen.body, await fullOf(small.handle));
  assert.equal(Object.hasOwn(smallOpen.body, 'summary'), false);
  // 순간이 한 트리에 몰린 계정: 그 트리를 고르면 다른 트리의 순간이 적다 → 전체 문서. 작은 트리를 고르면 미리보기.
  const repo = createMemoryWorkspaceRepo();
  const lone = buildHandle({ repo });
  const big = bulkTree('큰 트리', OPEN_PREVIEW_MIN_OTHER_MOMENTS + 100), tiny = grownTree('작은 트리', 1);
  await seed(repo, 'usr_a', { version: 1, trees: [big, tiny] });
  assert.deepEqual((await query(lone.handle, { view: 'open', tree: big.id, features: OPEN_FEATURES })).body, await fullOf(lone.handle));
  assert.equal((await query(lone.handle, { view: 'open', tree: tiny.id })).body.open, true);
  // 경계: 고른 트리 밖의 순간이 정확히 기준이면 전체, 하나 넘으면 미리보기다.
  const half = OPEN_PREVIEW_MIN_OTHER_MOMENTS / 2;
  const edge = { version: 1, trees: [grownTree('고른 트리', 1), bulkTree('나', half), bulkTree('다', half)] };
  assert.equal(openPreviewOf(edge, edge.trees[0].id), null);
  const over = { version: 1, trees: [edge.trees[0], edge.trees[1], bulkTree('다', half + 1)] };
  assert.equal(openPreviewOf(over, over.trees[0].id).tree.id, over.trees[0].id);
});

test('#1871 첫 열기 읽기: 고른 트리를 읽을 수 없으면 전체 읽기로 답하고, 계약 밖 질의는 400이다', async () => {
  const repo = createMemoryWorkspaceRepo();
  const { handle } = buildHandle({ repo });
  const bad = deviantTree('둘째 줄기 트리');
  const others = ['가', '나', '다', '라'].map(title => bulkTree(title, 600));
  await seed(repo, 'usr_a', { version: 1, trees: [bad, ...others] });
  const fallback = await query(handle, { view: 'open', tree: bad.id });
  assert.equal(fallback.status, 200);
  assert.equal(Object.hasOwn(fallback.body, 'tree'), false, '읽을 수 없는 트리는 미리보기로 주지 않는다');
  assert.equal(fallback.body.quarantined, 1, '전체 읽기가 뺀 개수를 알린다');
  assert.deepEqual(fallback.body.state.trees.map(tree => tree.id), others.map(tree => tree.id));
  assert.equal(JSON.stringify(fallback.body).includes('둘째 줄기'), false);
  // 읽을 수 있는 트리를 고르면 미리보기가 온다. 요약에는 읽을 수 없는 트리도 겉 정보로 남는다(열 때 판정한다).
  const ok = await query(handle, { view: 'open', tree: others[1].id });
  assert.equal(ok.body.open, true);
  assert.equal(ok.body.tree.id, others[1].id);
  for (const params of [{ view: 'open', tree: '../etc' }, { view: 'open', tree: 'a'.repeat(81) }, { view: 'opened' }, { view: 'summary', tree: others[0].id }]) {
    const res = await query(handle, params);
    assert.equal(res.status, 400, JSON.stringify(params));
    assert.equal(res.body.error.code, 'invalid_request');
  }
  // 첫 열기 읽기를 모르는 서비스(옛 모양)에는 400으로 답한다 — 화면은 전체 읽기로 돌아간다.
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const old = createApiHandler({ authenticate: async () => ({ productId: PRODUCT, subjectId: 'usr_a' }), productId: PRODUCT,
    service: { read: service.read.bind(service), readSummary: service.readSummary.bind(service), readTree: service.readTree.bind(service) } });
  assert.equal((await query(old, { view: 'open' })).status, 400);
  assert.equal((await query(old, { view: 'summary' })).status, 200);
});

test('#1871 첫 열기 읽기: 남의 계정 기록은 보이지 않는다', async () => {
  const repo = createMemoryWorkspaceRepo();
  const mine = buildHandle({ repo, subjectId: 'usr_a' }), other = buildHandle({ repo, subjectId: 'usr_b' });
  const trees = ['가', '나', '다', '라'].map(title => bulkTree(title, 600));
  await seed(repo, 'usr_a', { version: 1, trees });
  const seen = await query(other.handle, { view: 'open', tree: trees[1].id });
  assert.equal(seen.status, 200);
  assert.deepEqual(seen.body.state.trees, [], '다른 계정에는 빈 기록이다');
  assert.equal(JSON.stringify(seen.body).includes(trees[1].id), false);
  assert.equal((await query(mine.handle, { view: 'open', tree: trees[1].id })).body.tree.id, trees[1].id);
});

test('#1871 요약: 마지막 순간 날짜(lastDate)는 전체 읽기에서 센 값과 같다(서재 책 아래 줄이 미리보기에서 움직이지 않게)', async () => {
  const repo = createMemoryWorkspaceRepo();
  const { handle } = buildHandle({ repo });
  const trees = ['가', '나', '다', '라'].map(title => bulkTree(title, 600));
  trees[1].moments[5] = { ...trees[1].moments[5], date: '2026-11-09' };
  trees[2].moments[599] = { ...trees[2].moments[599], date: '2026-12-01' };
  await seed(repo, 'usr_a', { version: 1, trees });
  const full = (await handle({ method: 'GET', path: '/api/workspace', headers: {} })).body.state.trees;
  const summary = (await query(handle, { view: 'summary' })).body.trees;
  const opened = (await query(handle, { view: 'open', tree: trees[3].id })).body.trees;
  const lastDateOf = tree => tree.moments.map(moment => moment.date).sort().at(-1);
  for (const list of [summary, opened]) full.forEach((tree, at) => assert.equal(list[at].lastDate, lastDateOf(tree), `트리 ${at}`));
  assert.deepEqual(summary.map(tree => tree.lastDate), ['2026-10-27', '2026-11-09', '2026-12-01', '2026-10-27']);
});

// ---------------------------------------------------------------- #1871 저장 문서 읽기: 검증은 트리마다 한 번

// 예전 readStoredDocument: 트리마다 검증한 뒤, inbox 정리를 위해 문서 전체를 한 번 더 검증했다. 새 함수가 이것과 같은 결과를 내는지 견주는 기준이다.
function readStoredDocumentBefore(doc, now) {
  if (!doc || doc.version !== 1 || !Array.isArray(doc.trees)) return null;
  const accepted = [], quarantined = [], originals = new Map();
  for (const raw of doc.trees) {
    let single;
    try { single = validateState({ version: 1, trees: [repairTreeValues(raw, now)], prefs: doc.prefs }).trees[0]; }
    catch { quarantined.push(raw); continue; }
    if (accepted.some(tree => tree.id === single.id) || accepted.length >= MAX_TREES) { quarantined.push(raw); continue; }
    accepted.push(single);
    originals.set(single.id, raw);
  }
  return { state: validateState({ version: 1, trees: accepted, prefs: doc.prefs }), quarantined, originals };
}
// 결과를 글자로: 상태·격리 원본·원본 id 순서, 또는 던진 오류 문장.
function scanText(read, doc) {
  try {
    const scan = read(structuredClone(doc), CLOCK);
    return scan === null ? 'null' : JSON.stringify({ state: scan.state, quarantined: scan.quarantined, originals: [...scan.originals.keys()] });
  } catch (error) { return 'throw:' + String(error?.message || error); }
}

// 저장된 문서 모양: 영상·구간·보드 자리·꼬리표·복사·가져오기·방문 출처·연결·표지·길이 섞인 트리.
function richTree(id, count, extra = {}) {
  const momentId = i => id + 'm' + i;
  const moments = Array.from({ length: count }, (_, i) => ({
    id: momentId(i), parentId: i ? momentId(Math.floor((i - 1) / 2)) : null, relation: i ? '이어서 ' + i : '',
    title: '순간 ' + i, note: i % 3 ? '마음 ' + i : '', emotion: ['설렘', '위로', '벅참'][i % 3],
    date: '2026-11-' + String(1 + (i % 28)).padStart(2, '0'),
    url: i % 4 === 0 ? 'https://www.youtube.com/watch?v=abcdEF' + String(i).padStart(5, '0') : i % 4 === 1 ? 'https://example.com/p/' + i : '',
    links: i > 2 && i % 5 === 0 ? [momentId(i - 2)] : [], createdAt: CLOCK,
    ...(i % 4 === 0 ? { mediaMetadata: { title: '영상 ' + i, channel: '채널', thumbnail: 'https://i.ytimg.com/vi/abcdEF' + String(i).padStart(5, '0') + '/hqdefault.jpg', vertical: i % 8 === 0, width: 1280, height: 720 }, startSeconds: 10, endSeconds: i % 8 === 0 ? 5 : 70 } : {}),
    ...(i % 6 === 0 ? { x: i * 10, y: i * 7, rot: 2, pinStyle: 'pin', cardStyle: 'paper', color: 'rose', keywords: ['라이브', '무대'] } : {}),
    ...(i === 3 ? { copiedFrom: 'source3' } : {}), ...(i === 4 ? { importedFrom: 'bookmark' } : {}),
    ...(i === 5 ? { visitSource: { shareId: 'v'.repeat(24), momentId: 'visit1', label: '다른 이름' } } : {})
  }));
  return { id, subject: '대상 ' + id, title: '트리 ' + id, openView: 'tree', coverMomentId: count > 1 ? momentId(1) : '', coverDesign: '', inbox: false,
    createdAt: CLOCK, updatedAt: CLOCK, moments, ...(count > 3 ? { paths: [{ id: id + 'p', title: '길', momentIds: [momentId(0), momentId(1), momentId(3)], createdAt: CLOCK, updatedAt: CLOCK }] } : {}), ...extra };
}
// 읽기에서 갈라지는 경우를 하나씩 담은 문서들(격리·고침·inbox 여럿·같은 id·설정·뼈대 어긋남·트리 상한).
function storedDocuments() {
  const docs = [];
  const add = (name, doc) => docs.push({ name, doc });
  add('보통 문서', { version: 1, trees: [richTree('a', 12), richTree('b', 5)], prefs: { theme: 'garden' } });
  add('inbox 여럿', { version: 1, trees: [richTree('a', 3), richTree('b', 2, { inbox: true }), richTree('c', 2, { inbox: true }), richTree('d', 1, { inbox: true })], prefs: {} });
  add('같은 id 트리', { version: 1, trees: [richTree('a', 3), richTree('a', 4, { title: '그림자' }), richTree('b', 2)], prefs: { theme: 'night' } });
  const broken = richTree('x', 4); broken.moments[2].parentId = 'nowhere';
  const cyclic = richTree('y', 3); cyclic.moments[0].parentId = cyclic.moments[2].id;
  const twoRoots = richTree('z', 3); twoRoots.moments[1].parentId = null;
  const badLink = richTree('w', 4); badLink.moments[3].links = ['missing'];
  add('읽을 수 없는 트리', { version: 1, trees: [richTree('a', 3), broken, cyclic, twoRoots, badLink, null, 5, 'x', {}], prefs: { theme: 'garden' } });
  const repair = richTree('r', 3); delete repair.createdAt; repair.updatedAt = 'not-a-time'; repair.title = ''; repair.subject = '  ';
  add('고칠 수 있는 트리', { version: 1, trees: [repair, richTree('a', 2)], prefs: {} });
  add('설정 이상', { version: 1, trees: [richTree('a', 2)], prefs: { theme: 'neon', unknownKey: 3, titleDisplay: 'both', homeCards: 'odd', startPlace: 'shelf' } });
  add('설정 없음', { version: 1, trees: [richTree('a', 2)] });
  add('빈 문서', { version: 1, trees: [], prefs: {} });
  for (const [name, doc] of [['null', null], ['빈 객체', {}], ['판 2', { version: 2, trees: [] }], ['트리가 배열 아님', { version: 1, trees: {} }]]) add('뼈대 어긋남 ' + name, doc);
  const many = Array.from({ length: MAX_TREES + 2 }, (_, i) => ({ id: 't' + i, subject: '대상', title: '트리', createdAt: CLOCK, updatedAt: CLOCK, moments: [], inbox: i % 3000 === 1 }));
  add('트리 상한 넘음', { version: 1, trees: many, prefs: {} });
  return docs;
}
// 씨앗을 고정한 무작위 흔들기: 보통 문서에서 값 하나를 지우거나 이상한 값으로 바꾼다(같은 씨앗이면 늘 같은 문서).
function shakenDocuments(count, seed = 1871) {
  let state = seed >>> 0;
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const pick = list => list[Math.floor(next() * list.length)];
  const odd = [null, '', 0, -1, 1.5, 'x'.repeat(300), [], {}, true, '2026-13-45', 'https://', ['a'], { url: 1 }];
  const out = [];
  for (let n = 0; n < count; n += 1) {
    const doc = { version: 1, trees: [richTree('a', 9), richTree('b', 6, { inbox: next() < 0.5 }), richTree('c', 4, { inbox: next() < 0.5 })], prefs: { theme: pick(['garden', 'night', 'x']) } };
    for (let k = 1 + Math.floor(next() * 4); k > 0; k -= 1) {
      const tree = pick(doc.trees.filter(item => item && typeof item === 'object')) || doc.trees[0];
      const kind = next();
      const moments = Array.isArray(tree.moments) ? tree.moments.filter(item => item && typeof item === 'object') : [];
      if (kind < 0.35 && moments.length) {
        const moment = pick(moments), keys = Object.keys(moment), key = pick(keys);
        if (next() < 0.4) delete moment[key]; else moment[key] = pick(odd);
      } else if (kind < 0.55) {
        const key = pick(Object.keys(tree));
        if (next() < 0.4) delete tree[key]; else tree[key] = pick(odd);
      } else if (kind < 0.65) doc.trees.push(structuredClone(tree));
      else if (kind < 0.75) tree.inbox = !tree.inbox;
      else if (kind < 0.85) doc.prefs[pick(['theme', 'titleDisplay', 'homeCards', 'dateStyle', 'mystery'])] = pick(odd);
      else if (moments.length > 2) { const moment = pick(moments); moment.links = [...(Array.isArray(moment.links) ? moment.links : []), pick([moment.id, 'missing', moments[0].id])]; }
    }
    out.push({ name: '흔든 문서 ' + n, doc });
  }
  return out;
}

test('#1871 저장 문서 읽기: 트리마다 한 번만 검증해도 예전(문서 전체를 한 번 더 검증)과 결과가 글자까지 같다 — 격리·고침·inbox·설정·뼈대·상한·흔든 문서 300개', () => {
  const all = [...storedDocuments(), ...shakenDocuments(300)];
  let quarantinedDocs = 0, inboxFixed = 0;
  for (const { name, doc } of all) {
    const before = scanText(readStoredDocumentBefore, doc), after = scanText(readStoredDocument, doc);
    assert.equal(after, before, name + ': 같은 문서 → 같은 읽기 결과');
    if (/"quarantined":\[[^\]]/.test(after)) quarantinedDocs += 1;
    if (doc?.trees?.filter?.(tree => tree?.inbox === true).length > 1) inboxFixed += 1;
  }
  // 흔든 문서가 실제로 갈래를 지나는지(격리·inbox 정리)도 확인한다 — 모두 멀쩡한 문서만 견주면 시험이 아니다.
  assert.ok(quarantinedDocs >= 30, '격리가 생긴 문서 ' + quarantinedDocs + '개');
  assert.ok(inboxFixed >= 30, 'inbox가 여럿인 문서 ' + inboxFixed + '개');
});

test('#1871 저장 문서 읽기: inbox는 앞선 트리 하나만 참이고, 설정은 정리되며, 읽은 상태는 다시 검증해도 같다', () => {
  const doc = storedDocuments().find(item => item.name === 'inbox 여럿').doc;
  const scan = readStoredDocument(structuredClone(doc), CLOCK);
  assert.deepEqual(scan.state.trees.map(tree => tree.inbox), [false, true, false, false]);
  assert.deepEqual(scan.state.prefs, normalizePrefs({}));
  assert.equal(JSON.stringify(validateState(scan.state)), JSON.stringify(scan.state), '한 번 검증한 결과는 다시 검증해도 같다(두 번째 검증이 할 일이 없다)');
});

// 같은 함수를 쓰는 읽기 응답: 전체 읽기·첫 열기(작은 계정은 전체 본문, 큰 계정은 미리보기)·공유 읽기·방문 읽기와
// 읽을 수 없는 문서의 응답. 바꾸기 전 main에서 뽑은 응답 본문의 sha256과 같아야 한다(같은 입력 → 같은 응답 본문).
async function storedReadResponses() {
  const subjectId = 'usr_read', shareProduct = PRODUCT;
  const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const seed = async (repo, doc, who = subjectId) => {
    const saved = await repo.commit({ productId: PRODUCT, subjectId: who, doc, expectedRevision: 0, clientKey: 'seed-' + who, requestHash: 'seed' });
    assert.equal(saved.status, 'saved');
  };
  const docs = storedDocuments();
  const messy = { version: 1, trees: [...docs.find(item => item.name === '읽을 수 없는 트리').doc.trees, ...docs.find(item => item.name === 'inbox 여럿').doc.trees.slice(1), ...docs.find(item => item.name === '같은 id 트리').doc.trees], prefs: { theme: 'garden', unknownKey: 1 } };
  const large = { version: 1, trees: [richTree('big', 1600), richTree('small', 6, { inbox: true }), richTree('mid', 40, { inbox: true })], prefs: { theme: 'night' } };
  const out = {};
  const workspaceRepo = createMemoryWorkspaceRepo();
  await seed(workspaceRepo, messy);
  await seed(workspaceRepo, large, 'usr_large');
  await seed(workspaceRepo, { version: 2, trees: [] }, 'usr_broken');
  const service = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  const handlerFor = who => createApiHandler({ authenticate: async () => ({ productId: PRODUCT, subjectId: who }), service, productId: PRODUCT });
  const get = async (who, query) => {
    try { const result = await handlerFor(who)({ method: 'GET', path: '/api/workspace', headers: {}, query: new URLSearchParams(query) }); return { status: result.status, body: result.body }; }
    catch (error) { return { status: error.status, code: error.code }; }
  };
  out['전체 읽기'] = await get(subjectId, 'features=bound-writes,delta-writes');
  out['첫 열기(작은 계정, 전체 본문)'] = await get(subjectId, 'view=open&tree=a&features=bound-writes,delta-writes');
  out['첫 열기(큰 계정, 미리보기)'] = await get('usr_large', 'view=open&tree=small&features=bound-writes,delta-writes');
  out['전체 읽기(큰 계정)'] = await get('usr_large', 'features=bound-writes,delta-writes');
  out['읽을 수 없는 문서'] = await get('usr_broken', '');
  const shareRepo = createMemoryShareRepo();
  const shareService = createShareService({ shareRepo, workspaceRepo, productId: shareProduct });
  const shareHandle = createShareHandler({ service: shareService, productId: shareProduct, visitProxyTrusted: () => true, authenticate: async () => { throw new ApiError(401, 'unauthenticated', '로그인 필요'); } });
  // x는 끊긴 부모를 고쳐 읽는 트리(#1434), y(고리)·w(없는 순간과 연결)는 격리되는 트리다.
  const shares = [['a', 'a'.repeat(24)], ['mid', 'm'.repeat(24)], ['x', 'q'.repeat(24)], ['y', 'r'.repeat(24)], ['w', 't'.repeat(24)]];
  for (const [treeId, shareId] of shares) {
    const who = treeId === 'mid' ? 'usr_large' : subjectId;
    const doc = treeId === 'mid' ? large : messy;
    const tree = doc.trees.find(item => item?.id === treeId);
    await shareRepo.create({ productId: shareProduct, subjectId: who, shareId, treeId, entryMomentId: tree.moments[0].id, view: 'book' });
  }
  const publicRead = async (kind, shareId) => {
    try { const result = await shareHandle({ method: 'GET', path: '/api/public/' + kind + '/' + shareId, headers: { 'x-lovetree-client-ip': '192.0.2.1' } }); return { status: result.status, body: result.body }; }
    catch (error) { return { status: error.status, code: error.code }; }
  };
  for (const [treeId, shareId] of shares) {
    out['공유 읽기 ' + treeId] = await publicRead('shares', shareId);
    out['방문 읽기 ' + treeId] = await publicRead('visits', shareId);
  }
  return Object.fromEntries(Object.entries(out).map(([name, value]) => [name, { status: value.status, sha: digest(value) }]));
}

// 바꾸기 전 main(beb9d4b1)에서 뽑은 값이다. 응답 본문을 일부러 바꾸는 변경이면 LT_1871_PRINT_DIGESTS=1로 새 값을 뽑아 까닭과 함께 바꾼다.
// #2017: 방문 읽기 a·mid·x는 서재 책 줄(shelf[])에 영상 표지 줄(videoCover)이 더해져 새 값이다. 기존 표지 줄(cover)은 그대로이고,
// 화면은 시험 보기(cover-thumb)가 켜졌을 때만 videoCover 를 읽는다(공유 읽기·워크스페이스 읽기는 그대로).
const STORED_READ_DIGESTS = {
  '전체 읽기': { status: 200, sha: '18d3f439d77898f9137f3fba569dccde24281789310ef76fe97d0ee21f1f8824' },
  '첫 열기(작은 계정, 전체 본문)': { status: 200, sha: '18d3f439d77898f9137f3fba569dccde24281789310ef76fe97d0ee21f1f8824' },
  '첫 열기(큰 계정, 미리보기)': { status: 200, sha: '1317b62924a2b6fdaafab16c949f706bfb573fa6489782a10dd7677c36743623' },
  '전체 읽기(큰 계정)': { status: 200, sha: '967df8480dcb76f73d33980cb29d0734e5574367599ae88dc91b0190cb85a252' },
  '읽을 수 없는 문서': { status: 500, sha: 'c58750bc7321e16bdcde2f9d2967bc189c1ab2a9c7e0bfb6e85eb7d682531dd5' },
  '공유 읽기 a': { status: 200, sha: '7f40de2e6f1df93a73f482995623ca45a22cbcd77fd2437a896313c88e9a6902' },
  '방문 읽기 a': { status: 200, sha: '2b7b806427ac5330cd619fdc85f4e6e28a46b778614d9ab8d0eafba176b9ac29' },
  '공유 읽기 mid': { status: 200, sha: '4878694b13d8174de33bc72e01c99c18aac55e4aa07cc7e22144b228615b5e33' },
  '방문 읽기 mid': { status: 200, sha: 'cf68b615c2cdb4d2fde9a4ae45a1911dc2ebd41b2cdea5a535bca142d4f33cef' },
  '공유 읽기 x': { status: 200, sha: 'e78789a8aa2ec9e9479bc3bc447da4f4617150a38100bfe02537db1f2a9ae340' },
  '방문 읽기 x': { status: 200, sha: '6e11ff25a89652b5e5a79f6abd2de6fada1c2f76a8fd40722ce9a3756bba2ff4' },
  '공유 읽기 y': { status: 410, sha: '478f5623d5fab80a1733c66280164437eec3c9160f703f4a977670f6ae3a0af4' },
  '방문 읽기 y': { status: 410, sha: '478f5623d5fab80a1733c66280164437eec3c9160f703f4a977670f6ae3a0af4' },
  '공유 읽기 w': { status: 410, sha: '478f5623d5fab80a1733c66280164437eec3c9160f703f4a977670f6ae3a0af4' },
  '방문 읽기 w': { status: 410, sha: '478f5623d5fab80a1733c66280164437eec3c9160f703f4a977670f6ae3a0af4' }
};

test('#1871 저장 문서 읽기: 전체·첫 열기(미리보기)·공유·방문 읽기와 읽을 수 없는 문서의 응답이 바꾸기 전과 같다', async () => {
  const responses = await storedReadResponses();
  if (process.env.LT_1871_PRINT_DIGESTS === '1') console.log('DIGESTS ' + JSON.stringify(responses));
  assert.deepEqual(responses, STORED_READ_DIGESTS);
});
