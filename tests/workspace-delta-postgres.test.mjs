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

// #2975: 운영 크기(트리 5·순간 40·공유 2·댓글 3)의 PostgreSQL 시험 자료로 저장 응답 전후와 뒤처리를 확인한다.
import { performance } from 'node:perf_hooks';
import { createPool } from '../server/db/postgres.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createShareShowPendingRepo } from '../server/db/share-show-pending-postgres.js';
import { createTreeVisibilityRepo } from '../server/db/tree-visibility-postgres.js';
import { createTreeDiscoverRepo } from '../server/db/tree-discover-postgres.js';
import { createStageIndexRepo } from '../server/db/stage-index-postgres.js';
import { createDiscoverProjectionRepo } from '../server/db/discover-projection-postgres.js';
import { createTranslationRepo } from '../server/db/translations-postgres.js';
import { createV5PlaysRepo } from '../server/db/v5-plays-postgres.js';
import { createTextTranslationService } from '../server/text-translation.js';
import { createV5PlayService } from '../server/v5-play-service.js';
import { createShareService } from '../server/share-service.js';
import { createWorkspaceAfterCommit } from '../server/workspace-after-commit.js';

const vid2975 = i => 'vid' + String(i).padStart(8, '0');
function tree2975(index, count = 8) {
  const when = '2026-11-01T00:00:00.000Z';
  let tree = createTree({ ...base, title: `트리 ${index}`, url: `https://www.youtube.com/watch?v=${vid2975(index * 100)}` }, when);
  for (let i = 1; i < count; i += 1) {
    tree = addMoment(tree, { ...base, title: `순간 ${index}-${i}`, emotion: '위로', url: `https://www.youtube.com/watch?v=${vid2975(index * 100 + i)}` }, tree.moments[0].id, when);
  }
  return tree;
}
function make2975Services(pool, translationOverride = null) {
  const workspaceRepo = createWorkspaceRepo(pool);
  const shareRepo = createShareRepo(pool);
  const visibilityRepo = createTreeVisibilityRepo(pool);
  const discoverRepo = createTreeDiscoverRepo(pool);
  const pendingShowSync = createShareShowPendingRepo(pool);
  const stageIndex = createStageIndexRepo(pool);
  const discoverProjection = createDiscoverProjectionRepo(pool);
  const shareService = createShareService({ shareRepo, workspaceRepo, visibilityRepo, discoverRepo, stageIndex, pendingShowSync, discoverProjection, productId: PRODUCT });
  const translationRepo = createTranslationRepo(pool);
  const realTranslation = createTextTranslationService({ repo: translationRepo, shareRepo, communityRepo: null, workspaceRepo, visibilityRepo, productId: PRODUCT });
  const translationService = translationOverride ? translationOverride(realTranslation) : realTranslation;
  const playsRepo = createV5PlaysRepo(pool);
  const v5PlayService = createV5PlayService({ repo: playsRepo, workspaceRepo, productId: PRODUCT });
  return { workspaceRepo, shareRepo, visibilityRepo, discoverRepo, pendingShowSync, stageIndex, discoverProjection, shareService, translationService, v5PlayService };
}

async function seed2975(pool, services, subjectId) {
  const { workspaceRepo, shareRepo, visibilityRepo, discoverRepo, stageIndex, shareService, v5PlayService } = services;
  const trees = Array.from({ length: 5 }, (_, i) => tree2975(i + 1));
  const seedWs = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  await seedWs.write({ productId: PRODUCT, subjectId }, { state: { version: 1, trees }, expectedRevision: 0, clientKey: `seed-${subjectId}` });
  const shares = [];
  for (const index of [0, 4]) {
    const tree = trees[index];
    const shareId = (`s2975${index}${subjectId}`).replace(/[^A-Za-z0-9_-]/g, '').padEnd(24, 'x').slice(0, 24);
    await shareRepo.create({ productId: PRODUCT, subjectId, shareId, treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: tree.moments.length });
    await visibilityRepo.set({ productId: PRODUCT, subjectId, treeId: tree.id, visibility: 'public' });
    await discoverRepo.set({ productId: PRODUCT, subjectId, treeId: tree.id, discover: true });
    shares.push({ shareId, treeId: tree.id });
  }
  for (let i = 0; i < 3; i += 1) {
    await pool.query(`INSERT INTO lovetree_community_comments(product_id, comment_id, share_id, subject_id, body, client_key, target_kind, moment_id)
      VALUES ($1,$2,$3,$4,$5,$6,'tree','')`,
      [PRODUCT, `c2975-${subjectId}-${i}`, shares[0].shareId, `reader-${i}`, `댓글 ${i}`, `ck-${subjectId}-${i}`]);
  }
  for (let i = 0; i < 3; i += 1) {
    await v5PlayService.save({ subjectId, body: { clientKey: `pk-${subjectId}-${i}`, treeId: trees[4].id, game: 'laugh', mode: '', result: '웃었다', turns: [] } });
  }
  const hash = 'a'.repeat(64);
  await pool.query(`INSERT INTO lovetree_text_translations(product_id, author_subject_id, source_kind, source_id, source_hash, target_lang, source_language, status, translated_text, lease_expires_at)
    VALUES ($1,$2,'tree_title',$3,$4,'en','ko','ready','Tree 5',NULL)`, [PRODUCT, subjectId, trees[4].id, hash]);
  for (let i = 0; i < 4; i += 1) {
    await pool.query(`INSERT INTO lovetree_text_translations(product_id, author_subject_id, source_kind, source_id, source_hash, target_lang, source_language, status, translated_text, lease_expires_at)
      VALUES ($1,$2,'moment_title',$3,$4,'en','ko','ready','Moment',NULL)`, [PRODUCT, subjectId, trees[4].moments[i].id, hash]);
  }
  await stageIndex.reconcile({ productId: PRODUCT, subjectId });
  await shareService.afterSave(subjectId);
  await shareService.waitForShowSync();
  return { trees, shares };
}

function api2975(service, subjectId) {
  const handle = createApiHandler({ authenticate: async () => ({ productId: PRODUCT, subjectId }), service, productId: PRODUCT });
  return {
    patch: (payload) => handle({ method: 'PATCH', path: '/api/workspace', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, expectedSubject: subjectId }) })
  };
}
const median2975 = list => { const sorted = [...list].sort((a, b) => a - b); return sorted[Math.floor(sorted.length / 2)]; };

test('#2975 PG 운영 크기 저장: 응답 전 숨김만 하고 번역·놀이·보임·무대는 응답 뒤로 밀며 결국 반영된다', { skip, timeout: 60000 }, async (t) => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 10 });
  const tag = suffix();
  try {
    await applySchema(pool);
    const before = make2975Services(pool);
    const oldSubject = `old-2975-${tag}`;
    const oldSeed = await seed2975(pool, before, oldSubject);
    // 이전 방식(응답 전에 번역 정리·놀이 정리·공유 숨김/무대 색인을 모두 기다림)의 응답 시간.
    const oldHook = async ({ subjectId, doc, changedTreeIds }) => {
      try { await before.translationService.purgeDeletedWorkspaceSources({ subjectId }); } catch (error) { if (error?.code !== '42P01') throw error; }
      try { await before.v5PlayService.afterWorkspaceCommit({ subjectId, doc }); } catch (error) { if (error?.code !== '42P01') throw error; }
      await before.shareService.afterSave(subjectId, changedTreeIds);
    };
    const oldWs = createWorkspaceService({ repo: before.workspaceRepo, productId: PRODUCT, onCommit: oldHook });
    const oldApi = api2975(oldWs, oldSubject);
    const oldTimes = [];
    let oldTree = oldSeed.trees[0], oldRevision = 1;
    for (let i = 0; i < 5; i += 1) {
      oldTree = addMoment(oldTree, { ...base, title: `이전 ${i}`, emotion: '위로', url: `https://www.youtube.com/watch?v=${vid2975(900 + i)}` }, oldTree.moments[0].id, CLOCK);
      const started = performance.now();
      const res = await oldApi.patch({ trees: { upsert: [oldTree] }, expectedRevision: oldRevision, clientKey: `old-${tag}-${i}` });
      oldTimes.push(performance.now() - started);
      assert.equal(res.status, 200);
      oldRevision = res.body.revision;
    }
    await before.shareService.waitForShowSync();

    // 새 방식: 응답 전에는 숨김만, 나머지는 응답 뒤 차례 줄.
    // 응답 시점에 번역 정리·놀이 기록 정리가 아직 안 끝났는지는 시간에 기대지 않고,
    // 아래 트리 삭제 저장 때 두 뒤처리를 게이트로 잠가 둔 채로 확인한다.
    const after = make2975Services(pool);
    const logs = [];
    let holdDeferred = false, releaseDeferred;
    const deferredGate = new Promise(resolve => { releaseDeferred = resolve; });
    const heldTranslation = {
      async purgeDeletedWorkspaceSources(args) {
        if (holdDeferred) await deferredGate;
        return after.translationService.purgeDeletedWorkspaceSources(args);
      }
    };
    const heldPlays = {
      async afterWorkspaceCommit(args) {
        if (holdDeferred) await deferredGate;
        return after.v5PlayService.afterWorkspaceCommit(args);
      }
    };
    const coordinator = createWorkspaceAfterCommit({ ...after, translationService: heldTranslation, v5PlayService: heldPlays, log: (line) => logs.push(line) });
    const subjectId = `new-2975-${tag}`;
    const seed = await seed2975(pool, after, subjectId);
    // #3115: 완전히 삭제·기한 지남의 5 값 정리는 onTrashGone 으로 시작한다(server/index.js 와 같게 잇는다).
    const ws = createWorkspaceService({ repo: after.workspaceRepo, productId: PRODUCT, onCommit: coordinator.onCommit, onAccess: coordinator.onAccess, onTrashGone: coordinator.onTrashGone });
    const api = api2975(ws, subjectId);
    const newTimes = [];
    let tree0 = seed.trees[0], revision = 1;
    for (let i = 0; i < 5; i += 1) {
      tree0 = addMoment(tree0, { ...base, title: `새 ${i}`, emotion: '위로', url: `https://www.youtube.com/watch?v=${vid2975(950 + i)}` }, tree0.moments[0].id, CLOCK);
      const started = performance.now();
      const res = await api.patch({ trees: { upsert: [tree0] }, expectedRevision: revision, clientKey: `new-${tag}-${i}` });
      newTimes.push(performance.now() - started);
      assert.equal(res.status, 200);
      revision = res.body.revision;
    }
    await coordinator.waitForIdle();
    // 응답 뒤 반영: 바뀐 트리의 공유 순간 수와 무대 색인 revision이 최신 저장을 따라간다.
    const share0 = await after.shareRepo.load({ productId: PRODUCT, shareId: seed.shares[0].shareId });
    assert.equal(share0.momentCount, 13, '보임 공유 순간 수가 뒤처리로 반영된다');
    const stageStale = await pool.query('SELECT count(*)::int AS n FROM lovetree_stage_moments WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND source_revision<>$4',
      [PRODUCT, subjectId, seed.trees[0].id, revision]);
    assert.equal(stageStale.rows[0].n, 0, '무대 색인이 뒤처리로 최신 revision에 맞춰진다');
    const newIndexed = await pool.query('SELECT count(*)::int AS n FROM lovetree_stage_moments WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND moment_id=$4',
      [PRODUCT, subjectId, seed.trees[0].id, tree0.moments[tree0.moments.length - 1].id]);
    assert.equal(newIndexed.rows[0].n, 1, '새로 담은 순간도 무대 색인에 결국 들어간다');

    // 트리를 빼는 저장: 공유 숨김·소개 정리·무대 색인 제외는 응답 전에 이미 끝나 있어야 한다.
    // 번역·놀이 기록 뒤처리는 게이트로 잠가 두어, 응답이 빠른 CI에서도 응답 시점에 아직 안 끝났음을 결정적으로 본다.
    holdDeferred = true;
    const removed = await api.patch({ trees: { remove: [seed.trees[4].id] }, expectedRevision: revision, clientKey: `new-remove-${tag}` });
    assert.equal(removed.status, 200);
    revision = removed.body.revision;
    const revoked = await after.shareRepo.load({ productId: PRODUCT, shareId: seed.shares[1].shareId });
    assert.equal(revoked.status, 'revoked', '사라진 트리의 공유는 응답 전에 회수된다');
    const discoverLeft = await pool.query('SELECT count(*)::int AS n FROM lovetree_tree_discover WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3', [PRODUCT, subjectId, seed.trees[4].id]);
    assert.equal(discoverLeft.rows[0].n, 0, '사라진 트리의 소개 행은 응답 전에 정리된다');
    const stageLeft = await pool.query('SELECT count(*)::int AS n FROM lovetree_stage_moments WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3', [PRODUCT, subjectId, seed.trees[4].id]);
    assert.equal(stageLeft.rows[0].n, 0, '사라진 트리의 무대 소속은 응답 전에 빠진다');
    // 번역·놀이 기록 정리는 응답 뒤로 미뤄졌다가 결국 반영된다.
    const translationsMid = await pool.query("SELECT count(*)::int AS n FROM lovetree_text_translations WHERE product_id=$1 AND author_subject_id=$2 AND source_kind IN ('tree_title','moment_title') AND (source_id=$3 OR source_id = ANY($4::text[]))",
      [PRODUCT, subjectId, seed.trees[4].id, seed.trees[4].moments.map(m => m.id)]);
    const playsMid = await pool.query('SELECT count(*)::int AS n FROM lovetree_v5_plays WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3', [PRODUCT, subjectId, seed.trees[4].id]);
    assert.ok(translationsMid.rows[0].n > 0, '응답 시점에는 번역 정리가 아직 뒤처리 줄에 있다(게이트로 잠금)');
    assert.ok(playsMid.rows[0].n > 0, '응답 시점에는 놀이 기록 정리가 아직 뒤처리 줄에 있다(게이트로 잠금)');
    holdDeferred = false;
    releaseDeferred();
    await coordinator.waitForIdle();
    const translationsAfter = await pool.query("SELECT count(*)::int AS n FROM lovetree_text_translations WHERE product_id=$1 AND author_subject_id=$2 AND source_kind IN ('tree_title','moment_title') AND (source_id=$3 OR source_id = ANY($4::text[]))",
      [PRODUCT, subjectId, seed.trees[4].id, seed.trees[4].moments.map(m => m.id)]);
    const playsAfter = await pool.query('SELECT count(*)::int AS n FROM lovetree_v5_plays WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3', [PRODUCT, subjectId, seed.trees[4].id]);
    assert.equal(translationsAfter.rows[0].n, 0, '번역 정리가 뒤처리로 반영된다');
    // #3115: 트리를 빼면 최근 삭제로 들어가고, 그동안은 놀이 기록을 지킨다(되돌리면 그대로 다시 보인다).
    assert.equal(playsAfter.rows[0].n, 3, '최근 삭제에 있는 동안은 놀이 기록을 지킨다');
    assert.deepEqual(logs, []);
    // 최근 삭제에서 완전히 삭제하면 그때 놀이 기록 정리가 뒤처리로 반영된다.
    const trashedTree = removed.body.state.trash.find(entry => entry.kind === 'tree');
    assert.ok(trashedTree, '뺀 트리는 최근 삭제에 있다');
    const purged = await api.patch({ trashAction: { kind: 'purge', id: trashedTree.id }, expectedRevision: revision, clientKey: `new-purge-${tag}` });
    assert.equal(purged.status, 200);
    revision = purged.body.revision;
    await coordinator.waitForIdle();
    const playsGone = await pool.query('SELECT count(*)::int AS n FROM lovetree_v5_plays WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3', [PRODUCT, subjectId, seed.trees[4].id]);
    assert.equal(playsGone.rows[0].n, 0, '최근 삭제에서 완전히 삭제하면 놀이 기록 정리가 뒤처리로 반영된다');
    assert.deepEqual(logs, []);

    const oldMedian = median2975(oldTimes), newMedian = median2975(newTimes);
    t.diagnostic(`#2975 PG 응답(ms) 이전=${oldMedian.toFixed(1)} 이후=${newMedian.toFixed(1)} raw-old=${JSON.stringify(oldTimes.map(v => Math.round(v)))} raw-new=${JSON.stringify(newTimes.map(v => Math.round(v)))}`);
    assert.ok(newMedian < 2000, `운영 크기 저장 응답이 2초 안이다(${newMedian.toFixed(1)}ms)`);
  } finally {
    await pool.end();
  }
});

test('#2975 PG 뒤처리 실패: 한 줄 기록하고 다음 저장 때 다시 시도해 결국 반영한다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 10 });
  const tag = suffix();
  try {
    await applySchema(pool);
    let failOnce = true;
    const services = make2975Services(pool, (real) => ({
      async purgeDeletedWorkspaceSources(args) {
        if (failOnce) {
          failOnce = false;
          throw Object.assign(new Error('secret detail'), { code: 'E_TEST_RETRY' });
        }
        return real.purgeDeletedWorkspaceSources(args);
      }
    }));
    const logs = [];
    const coordinator = createWorkspaceAfterCommit({ ...services, log: (line) => logs.push(line) });
    const subjectId = `fail-2975-${tag}`;
    const seed = await seed2975(pool, services, subjectId);
    const ws = createWorkspaceService({ repo: services.workspaceRepo, productId: PRODUCT, onCommit: coordinator.onCommit });
    const api = api2975(ws, subjectId);
    const first = await api.patch({ trees: { remove: [seed.trees[4].id] }, expectedRevision: 1, clientKey: `fail-1-${tag}` });
    assert.equal(first.status, 200, '뒤처리가 실패해도 저장 응답은 성공한다');
    await coordinator.waitForIdle();
    assert.deepEqual(logs, ['[lovetree-after-commit] translation-cleanup 실패 — E_TEST_RETRY'], '기능·이유만 한 줄 남긴다');
    assert.equal(logs[0].includes(subjectId), false);
    assert.equal(logs[0].includes('secret detail'), false);
    const left = await pool.query('SELECT count(*)::int AS n FROM lovetree_text_translations WHERE product_id=$1 AND author_subject_id=$2 AND source_id=$3', [PRODUCT, subjectId, seed.trees[4].id]);
    assert.equal(left.rows[0].n, 1, '실패한 뒤처리는 아직 반영되지 않았다');

    // 다음 저장 때 실패했던 번역 정리를 다시 시도해 성공한다.
    const nextTree = addMoment(seed.trees[0], { ...base, title: '다음 저장', emotion: '위로', url: `https://www.youtube.com/watch?v=${vid2975(990)}` }, seed.trees[0].moments[0].id, CLOCK);
    const second = await api.patch({ trees: { upsert: [nextTree] }, expectedRevision: first.body.revision, clientKey: `fail-2-${tag}` });
    assert.equal(second.status, 200);
    await coordinator.waitForIdle();
    const cleared = await pool.query('SELECT count(*)::int AS n FROM lovetree_text_translations WHERE product_id=$1 AND author_subject_id=$2 AND source_id=$3', [PRODUCT, subjectId, seed.trees[4].id]);
    assert.equal(cleared.rows[0].n, 0, '다음 저장 때 다시 시도해 번역 정리가 반영된다');
    assert.equal(logs.length, 1, '다시 성공하면 실패 기록을 더하지 않는다');
  } finally {
    await pool.end();
  }
});
