import test from 'node:test';
import assert from 'node:assert/strict';
import { addMoment, createTree, validateState, EMPTY_STATE } from '../src/domain.js';
import { createApiHandler } from '../server/http.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { ApiError } from '../server/errors.js';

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
  const trees = Array.from({ length: 50 }, (_, index) => createTree({ ...base, title: `트리 ${index}` }, CLOCK));
  await put({ state: { version: 1, trees }, expectedRevision: 0, clientKey: 'k-1' });
  const over = await patch({ trees: { upsert: [createTree({ ...base, title: '쉰한 번째' }, CLOCK)] }, expectedRevision: 1, clientKey: 'k-2' });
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
      const service = createWorkspaceService({ repo, productId: PRODUCT, onCommit: event => hooks[kind].push(event.changedTreeIds) });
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

test('#1871 부분 검증 PATCH: 트리 49개에 새 트리 1개는 50개로 통과하고 쉰한 번째는 거절된다', async () => {
  const { put, patch, get } = buildHandle();
  const trees = Array.from({ length: 49 }, (_, index) => createTree({ ...base, title: `트리 ${index}` }, CLOCK));
  await put({ state: { version: 1, trees }, expectedRevision: 0, clientKey: 'k-1' });
  const fiftieth = createTree({ ...base, title: '쉰 번째' }, CLOCK);
  assert.equal((await patch({ trees: { upsert: [fiftieth] }, expectedRevision: 1, clientKey: 'k-2' })).status, 200);
  assert.equal((await get()).body.state.trees.length, 50);
  const over = await patch({ trees: { upsert: [createTree({ ...base, title: '쉰한 번째' }, CLOCK)] }, expectedRevision: 2, clientKey: 'k-3' });
  assert.equal(over.status, 400);
  // 하나를 지우면서 새 트리를 넣는 합침은 50개를 넘지 않아 통과한다.
  const swap = await patch({ trees: { upsert: [createTree({ ...base, title: '바꿔 들어옴' }, CLOCK)], remove: [fiftieth.id] }, expectedRevision: 2, clientKey: 'k-4' });
  assert.equal(swap.status, 200);
  assert.equal((await get()).body.state.trees.length, 50);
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
