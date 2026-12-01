import test from 'node:test';
import assert from 'node:assert/strict';
import { addMoment, createTree, validateState } from '../src/domain.js';
import { createApiHandler } from '../server/http.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { applySchema, createWorkspaceRepo } from '../server/db/postgres.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';

/**
 * PATCH 보유 저장의 실제 PostgreSQL 확인. 로컬에서는 돌리지 않는다(Docker·WSL 금지) —
 * LOVETREE_TEST_DATABASE_URL이 없으면 스킵하고, CI의 PostgreSQL 잡이 수행한다.
 * 내용·기대값은 tests/workspace-delta.test.mjs(메모리)와 같다. DB 구조는 바꾸지 않았다.
 */
const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '';
const skip = DATABASE_URL ? false : '격리된 PostgreSQL 테스트 DB가 없습니다(LOVETREE_TEST_DATABASE_URL 설정 필요). 이 파일의 검증은 미수행입니다.';
const PRODUCT = 'lovetree-test-delta';
const CLOCK = '2026-10-27T00:00:00.000Z';
const base = { subject: '윤슬', note: '오래 기억하고 싶은 마음', emotion: '설렘', date: '2026-10-27', url: '' };

const suffix = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
async function withRepo(run) {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pg = await import('pg');
  const { Pool } = pg.default ?? pg;
  const pool = new Pool({ connectionString: DATABASE_URL, max: 6 });
  try {
    await applySchema(pool);
    await run(createWorkspaceRepo(pool));
  } finally {
    await pool.end();
  }
}

function buildHandle(repo, subjectId, workspaceMaxBodyBytes) {
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const handle = createApiHandler({ authenticate: async () => ({ productId: PRODUCT, subjectId }), service, productId: PRODUCT, workspaceMaxBodyBytes });
  return {
    handle,
    put: (payload) => handle({ method: 'PUT', path: '/api/workspace', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, expectedSubject: subjectId }) }),
    patch: (payload) => handle({ method: 'PATCH', path: '/api/workspace', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, expectedSubject: subjectId }) }),
    get: () => handle({ method: 'GET', path: '/api/workspace', headers: {} })
  };
}

test('#1815 PG PATCH: 트리 하나만 바뀌고 다른 트리는 그대로다', { skip }, async () => {
  await withRepo(async repo => {
    const { put, patch, get } = buildHandle(repo, `usr_p_${suffix()}`);
    const first = createTree({ ...base, title: '첫 트리' }, CLOCK);
    const second = createTree({ ...base, title: '둘째 트리' }, CLOCK);
    assert.equal((await put({ state: { version: 1, trees: [first, second] }, expectedRevision: 0, clientKey: `k-${suffix()}` })).status, 200);
    const firstNext = addMoment(first, { ...base, title: '새 순간' }, first.moments[0].id, CLOCK);
    const res = await patch({ trees: { upsert: [firstNext] }, expectedRevision: 1, clientKey: `k-${suffix()}` });
    assert.equal(res.status, 200);
    assert.equal(res.body.revision, 2);
    const read = await get();
    assert.deepEqual(read.body.state.trees.find(t => t.id === first.id), validateState({ version: 1, trees: [firstNext] }).trees[0]);
    assert.deepEqual(read.body.state.trees.find(t => t.id === second.id), validateState({ version: 1, trees: [second] }).trees[0]);
  });
});

test('#1815 PG PATCH: 버전이 어긋나면 PUT과 같은 409 충돌이다', { skip }, async () => {
  await withRepo(async repo => {
    const { put, patch } = buildHandle(repo, `usr_p_${suffix()}`);
    const first = createTree({ ...base, title: '첫 트리' }, CLOCK);
    await put({ state: { version: 1, trees: [first] }, expectedRevision: 0, clientKey: `k-${suffix()}` });
    const stale = await patch({ trees: { upsert: [addMoment(first, { ...base, title: '새 순간' }, first.moments[0].id, CLOCK)] }, expectedRevision: 0, clientKey: `k-${suffix()}` });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, 'revision_conflict');
    assert.equal(stale.body.error.currentRevision, 1);
  });
});

test('#1815 PG PATCH: 남의 트리는 거절된다(자기 문서에 없는 id는 404)', { skip }, async () => {
  await withRepo(async repo => {
    const owner = buildHandle(repo, `usr_p_${suffix()}`);
    const other = buildHandle(repo, `usr_p_${suffix()}`);
    const first = createTree({ ...base, title: '첫 트리' }, CLOCK);
    await owner.put({ state: { version: 1, trees: [first] }, expectedRevision: 0, clientKey: `k-${suffix()}` });
    await other.put({ state: { version: 1, trees: [createTree({ ...base, title: '내 트리' }, CLOCK)] }, expectedRevision: 0, clientKey: `k-${suffix()}` });
    const steal = await other.patch({ trees: { remove: [first.id] }, expectedRevision: 1, clientKey: `k-${suffix()}` });
    assert.equal(steal.status, 404);
    assert.equal(steal.body.error.code, 'tree_not_found');
  });
});

test('#1815 PG PATCH: 없는 트리를 지우면 404다', { skip }, async () => {
  await withRepo(async repo => {
    const { put, patch } = buildHandle(repo, `usr_p_${suffix()}`);
    const first = createTree({ ...base, title: '첫 트리' }, CLOCK);
    await put({ state: { version: 1, trees: [first] }, expectedRevision: 0, clientKey: `k-${suffix()}` });
    const res = await patch({ trees: { remove: ['no-such-tree'] }, expectedRevision: 1, clientKey: `k-${suffix()}` });
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'tree_not_found');
  });
});

test('#1815 PG PATCH: 작업공간 본문 한도를 넘으면 413이다', { skip }, async () => {
  await withRepo(async repo => {
    // #1870: 작업공간 경로는 따로 큰 한도(기본 160MiB)를 쓴다. 한도 판정은 낮춘 한도로 확인한다.
    const { handle } = buildHandle(repo, `usr_p_${suffix()}`, 4 * 1024 * 1024);
    const subjectId = 'usr_p_size';
    // 크기 검사는 JSON 해석보다 먼저 걸린다 — 채운 본문으로 한도를 확인한다.
    const huge = JSON.stringify({ trees: { upsert: [], remove: [] }, expectedRevision: 0, clientKey: `k-${suffix()}`, expectedSubject: subjectId, pad: 'x'.repeat(4 * 1024 * 1024) });
    const res = await handle({ method: 'PATCH', path: '/api/workspace', headers: { 'content-type': 'application/json' }, body: huge });
    assert.equal(res.status, 413);
    assert.equal(res.body.error.code, 'payload_too_large');
  });
});

test('#1815 PG PATCH: PATCH 뒤 GET 결과는 PUT 전체 저장과 같은 모양이다', { skip }, async () => {
  await withRepo(async repo => {
    const { put, patch, get } = buildHandle(repo, `usr_p_${suffix()}`);
    const first = createTree({ ...base, title: '첫 트리' }, CLOCK);
    const second = createTree({ ...base, title: '둘째 트리' }, CLOCK);
    await put({ state: { version: 1, trees: [first, second] }, expectedRevision: 0, clientKey: `k-${suffix()}` });
    const firstNext = addMoment(first, { ...base, title: '새 순간' }, first.moments[0].id, CLOCK);
    assert.equal((await patch({ trees: { upsert: [firstNext] }, expectedRevision: 1, clientKey: `k-${suffix()}` })).status, 200);
    const read = await get();
    assert.equal(read.status, 200);
    assert.equal(read.body.revision, 2);
    assert.deepEqual(Object.keys(read.body).sort(), ['revision', 'savedAt', 'state', 'subject'], 'PUT GET과 같은 응답 모양이다');
    assert.deepEqual(read.body.state, validateState({ version: 1, trees: [firstNext, second] }));
  });
});

test('#1871 PG: 트리 요약·트리 하나 읽기는 전체 읽기와 같은 내용이고, 부분 검증 PATCH 뒤에도 같다', { skip }, async () => {
  await withRepo(async repo => {
    const subjectId = `usr_p_${suffix()}`;
    const { handle, put, patch, get } = buildHandle(repo, subjectId);
    const root = createTree({ ...base, title: '첫 트리' }, CLOCK);
    const first = addMoment(root, { ...base, title: '둘째 순간' }, root.moments[0].id, CLOCK);
    const second = createTree({ ...base, title: '둘째 트리' }, CLOCK);
    assert.equal((await put({ state: { version: 1, trees: [first, second] }, expectedRevision: 0, clientKey: `k-${suffix()}` })).status, 200);
    const firstNext = addMoment(first, { ...base, title: '셋째 순간' }, first.moments[0].id, CLOCK);
    assert.equal((await patch({ trees: { upsert: [firstNext] }, expectedRevision: 1, clientKey: `k-${suffix()}` })).status, 200);
    const full = (await get()).body;
    const summary = await handle({ method: 'GET', path: '/api/workspace', headers: {}, query: new URLSearchParams({ view: 'summary' }) });
    assert.equal(summary.status, 200);
    assert.equal(summary.body.revision, 2);
    assert.deepEqual(summary.body.trees.map(tree => [tree.id, tree.momentCount]), full.state.trees.map(tree => [tree.id, tree.moments.length]));
    const one = await handle({ method: 'GET', path: '/api/workspace', headers: {}, query: new URLSearchParams({ tree: first.id }) });
    assert.equal(one.status, 200);
    assert.deepEqual(one.body.tree, full.state.trees.find(tree => tree.id === first.id));
    const missing = await handle({ method: 'GET', path: '/api/workspace', headers: {}, query: new URLSearchParams({ tree: 'no-such-tree' }) });
    assert.equal(missing.status, 404);
  });
});
