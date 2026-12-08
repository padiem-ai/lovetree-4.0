import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createApiHandler } from '../server/http.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemberSession } from '../public/v41/member-session.mjs';
import { createTagSave } from '../public/v41/shell/tag-save.mjs';
import { createWorkspaceApi } from '../public/v41/api.mjs';
import { createTree, validateState } from '../public/v41/domain.mjs';
import { serializeState, diffStateByTree } from '../public/v41/state-serial.mjs';

/**
 * #2373: 태그 저장 시험(서버 메모리 저장소 + 실제 핸들러 경유).
 * - 처음부터 태그를 넣어 PUT/PATCH로 저장하면 GET에서도 남는다.
 * - 이미 저장된 순간에 태그만 바꿔 보내도 남는다(PUT·PATCH 모두).
 * - 화면 사본이 제자리에서 바뀐 뒤(낡은 사본이 먼저 든 태그) 태그를 붙이면 델타가 태그를 흘려보내지 않는다.
 * - #2355·#2356 보호: 보드 저장이 태그를 옛 값으로 되돌리지 않는다.
 */
const PRODUCT = 'lovetree-test';
const CLOCK = '2026-10-27T00:00:00.000Z';
const base = { subject: '윤슬', note: '오래 기억하고 싶은 마음', emotion: '설렘', date: '2026-10-27', url: '' };
const TAG = '가수:시험';
const kwOf = (state, momentId) =>
  state?.trees?.flatMap(t => t.moments || []).find(m => m.id === momentId)?.keywords ?? [];

function tagged(tree) {
  return { ...tree, moments: tree.moments.map(m => m.id === tree.moments[0].id ? { ...m, keywords: [TAG] } : m) };
}

function handleOf() {
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const handle = createApiHandler({ authenticate: async () => ({ productId: PRODUCT, subjectId: 'usr_a' }), service, productId: PRODUCT });
  const put = (payload) => handle({ method: 'PUT', path: '/api/workspace', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, expectedSubject: 'usr_a' }) });
  const patch = (payload) => handle({ method: 'PATCH', path: '/api/workspace', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, expectedSubject: 'usr_a' }) });
  const get = () => handle({ method: 'GET', path: '/api/workspace', headers: {} });
  return { repo, service, handle, put, patch, get };
}

test('#2373 서버: 처음부터 태그를 넣어 PUT하면 GET에도 남는다', async () => {
  const { put, get } = handleOf();
  const tree = tagged(createTree({ ...base, title: '시험 트리' }, CLOCK));
  const mid = tree.moments[0].id;
  assert.equal((await put({ state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'k-1' })).status, 200);
  assert.deepEqual(kwOf((await get()).body.state, mid), [TAG]);
});

test('#2373 서버: 이미 저장된 순간에 태그만 바꿔 PUT하면 남는다', async () => {
  const { put, get } = handleOf();
  const tree = createTree({ ...base, title: '시험 트리' }, CLOCK);
  const mid = tree.moments[0].id;
  assert.equal((await put({ state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'k-1' })).status, 200);
  assert.deepEqual(kwOf((await get()).body.state, mid), []);
  const next = tagged(tree);
  assert.equal((await put({ state: { version: 1, trees: [next] }, expectedRevision: 1, clientKey: 'k-2' })).status, 200);
  assert.deepEqual(kwOf((await get()).body.state, mid), [TAG], '태그만 바꾼 PUT이 남는다');
});

test('#2373 서버: 이미 저장된 순간에 태그만 바꿔 PATCH하면 남는다', async () => {
  const { put, patch, get } = handleOf();
  const tree = createTree({ ...base, title: '시험 트리' }, CLOCK);
  const mid = tree.moments[0].id;
  assert.equal((await put({ state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'k-1' })).status, 200);
  const res = await patch({ trees: { upsert: [tagged(tree)] }, expectedRevision: 1, clientKey: 'k-2' });
  assert.equal(res.status, 200);
  assert.deepEqual(kwOf((await get()).body.state, mid), [TAG], '태그만 바꾼 PATCH가 남는다');
});

test('#2373 서버: 태그를 빼면 서버에서도 빠진다(PUT·PATCH)', async () => {
  const { put, patch, get } = handleOf();
  const tree = tagged(createTree({ ...base, title: '시험 트리' }, CLOCK));
  const mid = tree.moments[0].id;
  assert.equal((await put({ state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'k-1' })).status, 200);
  assert.deepEqual(kwOf((await get()).body.state, mid), [TAG]);
  const plain = createTree({ ...base, title: '시험 트리' }, CLOCK);
  plain.id = tree.id;
  plain.moments[0].id = mid;
  assert.equal((await patch({ trees: { upsert: [plain] }, expectedRevision: 1, clientKey: 'k-2' })).status, 200);
  assert.deepEqual(kwOf((await get()).body.state, mid), [], 'PATCH로 뺀 태그가 서버에서 빠진다');
});

test('#2373·#2385 직렬화: 새 객체로 바뀐 트리는 지금 모습으로 견주고 되돌리면 빈 델타다', () => {
  const tree = createTree({ ...base, title: '시험 트리' }, CLOCK);
  const mid = tree.moments[0].id;
  const before = { version: 1, trees: [structuredClone(tree)], prefs: {} };
  const serialBefore = serializeState(before);
  const taggedTree = { ...tree, moments: tree.moments.map(m => m.id === mid ? { ...m, keywords: [TAG] } : m) };
  const after = { version: 1, trees: [taggedTree], prefs: {} };
  assert.ok(serializeState(after).includes(TAG), '새 객체 직렬화에 태그가 있다');
  assert.notEqual(serializeState(after), serialBefore);
  const delta = diffStateByTree(before, after);
  assert.equal(delta.trees.upsert.length, 1, '새 객체로 바뀐 트리도 바뀐 트리로 낸다');
  assert.deepEqual(kwOf({ trees: delta.trees.upsert }, mid), [TAG]);
  // 되돌리면 바뀜 없음
  const reverted = { ...tree, moments: tree.moments.map(m => ({ ...m })) };
  assert.equal(diffStateByTree(before, { version: 1, trees: [reverted], prefs: {} }).trees.upsert.length, 0, '되돌리면 바뀐 트리가 없다');
});

// 실제 클라이언트(tag-save → member-session → sync-controller) + 실제 서버 핸들러 경유 시험 틀.
async function clientHarness() {
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const handle = createApiHandler({ authenticate: async () => ({ productId: PRODUCT, subjectId: 'usr_a' }), service, productId: PRODUCT });
  const tree = createTree({ ...base, title: '시험 트리' }, CLOCK);
  const momentId = tree.moments[0].id;
  await service.write({ productId: PRODUCT, subjectId: 'usr_a' }, { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-1' });
  const sent = [];
  const fakeFetch = async (url, init = {}) => {
    const u = new URL(url, 'http://test');
    const method = String(init.method || 'GET').toUpperCase();
    const bodyText = typeof init.body === 'string' ? init.body : null;
    if (method === 'PATCH' || method === 'PUT') {
      const parsed = JSON.parse(bodyText);
      const m = method === 'PATCH'
        ? (parsed.trees?.upsert || []).flatMap(t => t.moments || []).find(x => x.id === momentId)
        : parsed.state?.trees?.flatMap(t => t.moments || []).find(x => x.id === momentId);
      sent.push({ method, keywords: m?.keywords ?? null, hasKey: m ? Object.hasOwn(m, 'keywords') : false });
    }
    const res = await handle({ method, path: u.pathname, headers: { 'content-type': 'application/json' }, body: bodyText, query: u.searchParams });
    return { ok: res.status >= 200 && res.status < 300, status: res.status, headers: { get: () => null }, text: async () => JSON.stringify(res.body ?? {}) };
  };
  const api = createWorkspaceApi({ fetchImpl: (url, init) => fakeFetch(init?.method === 'GET' && url === '/api/workspace' ? '/api/workspace?features=bound-writes,delta-writes' : url, init) });
  let shellModel = null;
  const session = createMemberSession({
    api,
    delay: () => new Promise(r => setTimeout(r, 0)),
    makeClientKey: (() => { let i = 0; return () => 'key-' + (++i); })(),
    onState: (state) => { shellModel = state; }
  });
  await session.start();
  const tagSave = createTagSave({ getMember: () => session, getModel: () => shellModel || session.state(), notify: () => {}, frames: () => [] });
  const settle = async () => { await new Promise(r => setTimeout(r, 250)); };
  return { repo, service, tree, momentId, session, tagSave, sent, settle, shellModel: () => shellModel };
}

test('#2373 전체 경로: 태그 붙이기 → 서버에 남고 새로고침(GET) 뒤에도 남는다', async () => {
  const h = await clientHarness();
  const saved = h.tagSave.save({ treeId: h.tree.id, momentId: h.momentId, keywords: [TAG], quiet: true });
  assert.equal(saved.ok, true);
  assert.deepEqual(saved.keywords, [TAG]);
  await h.settle();
  const stored = await h.repo.load({ productId: PRODUCT, subjectId: 'usr_a' });
  assert.deepEqual(kwOf(stored.doc, h.momentId), [TAG], '서버 저장본에 태그가 남는다');
  const read = await h.service.read({ productId: PRODUCT, subjectId: 'usr_a' });
  assert.deepEqual(kwOf(read.state, h.momentId), [TAG], 'GET(새로고침) 뒤에도 태그가 남는다');
  h.session.dispose();
});

test('#2373 전체 경로: 화면 사본이 제자리에서 먼저 든 태그 뒤 두 번째 붙이기가 빼기로 돌지 않는다', async () => {
  const h = await clientHarness();
  // 1차: 태그 붙이기 → 저장 성공
  assert.equal(h.tagSave.save({ treeId: h.tree.id, momentId: h.momentId, keywords: [TAG], quiet: true }).ok, true);
  await h.settle();
  assert.deepEqual(kwOf((await h.repo.load({ productId: PRODUCT, subjectId: 'usr_a' })).doc, h.momentId), [TAG]);
  // 화면(tag-line)이 부모 모델 순간 객체를 제자리에서 갈아끼운다(낡은 사본이 먼저 든 태그 흉내)
  const shell = h.shellModel();
  const m = shell.trees[0].moments.find(x => x.id === h.momentId);
  m.keywords = [TAG];
  // 2차: 같은 태그를 다시 붙인다 — 빼기로 돌면 안 된다
  const second = h.tagSave.save({ treeId: h.tree.id, momentId: h.momentId, keywords: [TAG], quiet: true });
  assert.equal(second.ok, true);
  await h.settle();
  const stored = await h.repo.load({ productId: PRODUCT, subjectId: 'usr_a' });
  assert.deepEqual(kwOf(stored.doc, h.momentId), [TAG], '두 번째 붙이기 뒤에도 태그가 서버에 남는다');
  const read = await h.service.read({ productId: PRODUCT, subjectId: 'usr_a' });
  assert.deepEqual(kwOf(read.state, h.momentId), [TAG]);
  h.session.dispose();
});

test('#2373 전체 경로: 보드 저장(자리만)이 태그를 옛 값으로 되돌리지 않는다(#2355·#2356 보호)', async () => {
  const h = await clientHarness();
  assert.equal(h.tagSave.save({ treeId: h.tree.id, momentId: h.momentId, keywords: [TAG], quiet: true }).ok, true);
  await h.settle();
  // 보드 자동 저장 흉내: 자리만 바꾼 boardSync (태그는 싣지 않음)
  h.session.apply('boardSync', { moments: [{ id: h.momentId, x: 999 }] }, { treeId: h.tree.id });
  await h.settle();
  const stored = await h.repo.load({ productId: PRODUCT, subjectId: 'usr_a' });
  assert.deepEqual(kwOf(stored.doc, h.momentId), [TAG], '보드 저장 뒤에도 태그가 남는다');
  const read = await h.service.read({ productId: PRODUCT, subjectId: 'usr_a' });
  assert.deepEqual(kwOf(read.state, h.momentId), [TAG]);
  h.session.dispose();
});

test('#2373 서버 검증: 태그만 바꾼 본문은 validateState를 통과하고 그대로 남는다', async () => {
  const { put, get } = handleOf();
  const tree = createTree({ ...base, title: '시험 트리' }, CLOCK);
  const mid = tree.moments[0].id;
  assert.equal((await put({ state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'k-1' })).status, 200);
  const next = validateState({ version: 1, trees: [tagged(tree)] });
  assert.equal((await put({ state: next, expectedRevision: 1, clientKey: 'k-2' })).status, 200);
  assert.deepEqual(kwOf((await get()).body.state, mid), [TAG]);
});
