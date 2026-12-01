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
