import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { addMoment, createTree, linkMoments, validateState, MAX_UNKNOWN_PREFS } from '../src/domain.js';
import { createApiHandler } from '../server/http.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { applySchema, createPool, createWorkspaceRepo } from '../server/db/postgres.js';
import { createRateLimitRepo } from '../server/db/rate-limit-postgres.js';
import { createRateLimiter, rateRequest, REQUEST_RATE_LIMITS } from '../server/rate-limit.js';
import { createShareVisitsRepo } from '../server/db/share-visits-postgres.js';
import { createShareFlowRepo } from '../server/db/share-flow-postgres.js';
import { createUsageDailyRepo } from '../server/db/usage-daily-postgres.js';
import { createV5PlayCountsRepo } from '../server/db/v5-play-counts-postgres.js';
import { createV5PlaysRepo } from '../server/db/v5-plays-postgres.js';
import { createV5TreeExtrasRepo } from '../server/db/v5-tree-extras-postgres.js';
import { createV5ConsentsRepo } from '../server/db/v5-consents-postgres.js';
import { createShareRepo } from '../server/db/shares-postgres.js';
import { createCommunityRepo } from '../server/db/community-postgres.js';
import { createMomentCommunityRepo } from '../server/db/moment-community-postgres.js';
import { createMyNewsRepo } from '../server/db/my-news-postgres.js';
import { createTreeVisibilityRepo } from '../server/db/tree-visibility-postgres.js';
import { createAgreementsRepo } from '../server/db/agreements-postgres.js';
import { createAccountRepo } from '../server/db/account-postgres.js';
import { createAccountSeenRepo } from '../server/db/account-seen-postgres.js';
import { createHandleRepo } from '../server/db/handles-postgres.js';
import { createPersonaKeyRepo } from '../server/db/persona-keys-postgres.js';
import { assertIsolatedTestDatabase } from '../server/testing/isolated-test-database.js';

/**
 * 실제 PostgreSQL에서만 도는 검증. LOVETREE_TEST_DATABASE_URL이 없으면 스킵한다 —
 * 메모리 모형 테스트(storage-api.test.mjs)로 PostgreSQL 검증을 대신 주장하지 않는다.
 * CI의 postgres job은 skip을 실패로 다루므로 여기 테스트가 건너뛴 채 통과하지 못한다.
 */
const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '';
const skip = DATABASE_URL ? false : '격리된 PostgreSQL 테스트 DB가 없습니다(LOVETREE_TEST_DATABASE_URL 설정 필요). 이 파일의 검증은 미수행입니다.';

const PRODUCT = 'lovetree-test';
const subjectForHandle = new WeakMap();
const CLOCK = '2026-10-27T00:00:00.000Z';
const base = { subject: '윤슬', note: '오래 기억하고 싶은 마음', emotion: '설렘', date: '2026-10-27', url: '' };

function sampleState(title = '첫 목소리') {
  const first = createTree({ ...base, title }, CLOCK);
  const second = addMoment(first, { ...base, title: '함께 부른 노래', relation: '직접 만나고 싶어서' }, first.moments[0].id, CLOCK);
  const third = addMoment(second, { ...base, title: '돌아오는 길', relation: '노래가 남아서' }, second.moments[1].id, CLOCK);
  return { version: 1, trees: [linkMoments(third, second.moments[1].id, third.moments[2].id, CLOCK)] };
}

function buildHandle(repo, subjectId) {
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const authenticate = async () => ({ productId: PRODUCT, subjectId });
  const handle = createApiHandler({ authenticate, service, productId: PRODUCT });
  subjectForHandle.set(handle, subjectId);
  return handle;
}

const put = (handle, payload) => handle({
  method: 'PUT', path: '/api/workspace', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ ...payload, expectedSubject: subjectForHandle.get(handle) })
});
const read = handle => handle({ method: 'GET', path: '/api/workspace', headers: {} });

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

test('schema is repeatable and the first save lands on revision 1', { skip }, async () => {
  await withRepo(async repo => {
    const pg = await import('pg');
    const { Pool } = pg.default ?? pg;
    const second = new Pool({ connectionString: DATABASE_URL, max: 1 });
    try { await applySchema(second); } finally { await second.end(); }

    const subject = `usr_s_${suffix()}`;
    const handle = buildHandle(repo, subject);
    const state = sampleState();
    // #371: 빈 상태에도 prefs 기본값(titleDisplay)이 함께 온다(EMPTY_STATE 계약, tests/v41-title-prefs.test.mjs).
    assert.deepEqual(await read(handle), { status: 200, body: { revision: 0, savedAt: null, state: { version: 1, trees: [], prefs: { theme: 'night', titleDisplay: 'both', displayName: '', accentColor: '', dateStyle: 'dot', startPlace: 'resume', shareView: 'book', shareDiscover: false, treeChipOrder: [], bookDisplay: 'book', shelfView: 'carousel', shelfOpenMode: 'preview', homeMoment: { mode: 'last', treeId: '', momentId: '' } } }, subject, themeMissing: true } });

    assert.equal((await put(handle, { state, expectedRevision: 0, clientKey: `ck-${suffix()}` })).body.revision, 1);
    const loaded = await read(handle);
    assert.deepEqual(loaded.body.state, validateState(state));
    assert.match(loaded.body.savedAt, /^\d{4}-\d{2}-\d{2}T/);
  });
});

test('#1718 PostgreSQL 저장·읽기는 옛 계정 설정을 이전하고 허용 값 밖을 기본값으로 저장한다', { skip }, async () => {
  await withRepo(async repo => {
    const subject = `usr_prefs_${suffix()}`;
    const handle = buildHandle(repo, subject);
    const principal = { productId: PRODUCT, subjectId: subject };
    const unknown = Object.fromEntries(Array.from({length: MAX_UNKNOWN_PREFS + 5}, (_, index) => [`future-${index}`, index]));
    const legacyPrefs = { ...unknown, homeCards: 'popular', boardTheme: 'paper' };
    await repo.commit({ ...principal, doc: { version: 1, trees: [], prefs: legacyPrefs }, expectedRevision: 0, clientKey: `ck-legacy-${suffix()}`, requestHash: '0'.repeat(64) });

    const first = await read(handle);
    assert.equal(first.status, 200);
    assert.equal(first.body.state.prefs.homeCards, 'popular');
    assert.equal(first.body.state.prefs.boardTheme, 'paper');
    assert.equal(Object.keys(first.body.state.prefs).filter(key => key.startsWith('future-')).length, MAX_UNKNOWN_PREFS);
    assert.deepEqual((await repo.load(principal)).doc.prefs, legacyPrefs, 'GET은 저장 원본을 다시 쓰지 않는다');

    const invalid = await put(handle, { state: { ...first.body.state, prefs: { ...first.body.state.prefs, homeCards: 'invalid', boardTheme: 'invalid' } }, expectedRevision: first.body.revision, clientKey: `ck-invalid-${suffix()}` });
    assert.equal(invalid.status, 200);
    const invalidRead = await read(handle);
    assert.equal(invalidRead.body.state.prefs.homeCards, 'mix');
    assert.equal(invalidRead.body.state.prefs.boardTheme, 'auto');
    const invalidStored = (await repo.load(principal)).doc.prefs;
    assert.equal(invalidStored.homeCards, 'mix');
    assert.equal(invalidStored.boardTheme, 'auto');
    assert.equal(Object.keys(invalidStored).filter(key => key.startsWith('future-')).length, MAX_UNKNOWN_PREFS);

    const valid = await put(handle, { state: { ...invalidRead.body.state, prefs: { ...invalidRead.body.state.prefs, homeCards: 'mine', boardTheme: 'night' } }, expectedRevision: invalidRead.body.revision, clientKey: `ck-valid-${suffix()}` });
    assert.equal(valid.status, 200);
    const validRead = await read(handle);
    assert.equal(validRead.body.state.prefs.homeCards, 'mine');
    assert.equal(validRead.body.state.prefs.boardTheme, 'night');
    const validStored = (await repo.load(principal)).doc.prefs;
    assert.equal(validStored.homeCards, 'mine');
    assert.equal(validStored.boardTheme, 'night');
  });
});

test('concurrent saves at the same revision leave exactly one winner', { skip }, async () => {
  await withRepo(async repo => {
    const handle = buildHandle(repo, `usr_c_${suffix()}`);
    const state = sampleState();
    await put(handle, { state, expectedRevision: 0, clientKey: `ck-${suffix()}` });
    const grown = { version: 1, trees: [addMoment(state.trees[0], { ...base, title: '동시에 쓴 순간' }, state.trees[0].moments[0].id, CLOCK)] };
    const results = await Promise.all([
      put(handle, { state: grown, expectedRevision: 1, clientKey: `ck-a-${suffix()}` }),
      put(handle, { state: grown, expectedRevision: 1, clientKey: `ck-b-${suffix()}` })
    ]);
    assert.equal(results.filter(r => r.status === 200).length, 1);
    const loser = results.find(r => r.status === 409);
    assert.equal(loser.body.error.code, 'revision_conflict');
    assert.equal(loser.body.error.currentRevision, 2);
    assert.equal((await read(handle)).body.revision, 2);
  });
});

test('a replay returns the first result and a different request under the same key is refused', { skip }, async () => {
  await withRepo(async repo => {
    const handle = buildHandle(repo, `usr_r_${suffix()}`);
    const key = `ck-${suffix()}`;
    const state = sampleState();
    const payload = { state, expectedRevision: 0, clientKey: key };
    const first = await put(handle, payload);
    const replay = await put(handle, payload);
    assert.deepEqual(replay.body, first.body);

    const clash = await put(handle, { state: sampleState('다른 첫 순간'), expectedRevision: 0, clientKey: key });
    assert.equal(clash.status, 409);
    assert.equal(clash.body.error.code, 'client_key_conflict');
    assert.equal((await read(handle)).body.revision, 1);
  });
});

test('a rejected revision leaves no claim behind so the refused key can succeed', { skip }, async () => {
  await withRepo(async repo => {
    const handle = buildHandle(repo, `usr_p_${suffix()}`);
    const state = sampleState();
    const grown = { version: 1, trees: [addMoment(state.trees[0], { ...base, title: '한 번 더' }, state.trees[0].moments[0].id, CLOCK)] };
    await put(handle, { state, expectedRevision: 0, clientKey: `ck-${suffix()}` });

    const refusedKey = `ck-refused-${suffix()}`;
    const rejected = await put(handle, { state: grown, expectedRevision: 0, clientKey: refusedKey });
    assert.equal(rejected.body.error.code, 'revision_conflict');

    const retry = await put(handle, { state: grown, expectedRevision: 1, clientKey: refusedKey });
    assert.equal(retry.status, 200);
    assert.equal(retry.body.revision, 2);
    assert.equal((await read(handle)).body.revision, 2);
  });
});

test('separate subjects keep separate documents and never share a request key', { skip }, async () => {
  await withRepo(async repo => {
    const handleA = buildHandle(repo, `usr_a_${suffix()}`);
    const handleB = buildHandle(repo, `usr_b_${suffix()}`);
    const stateA = sampleState('첫 목소리');
    const stateB = sampleState('같은 키 다른 사용자');
    const sharedKey = `ck-shared-${suffix()}`;

    await put(handleA, { state: stateA, expectedRevision: 0, clientKey: `ck-a-${suffix()}` });
    assert.equal((await read(handleB)).body.revision, 0);

    // 다른 사용자의 같은 clientKey는 충돌이 아니라 독립적인 요청이다.
    const savedB = await put(handleB, { state: stateB, expectedRevision: 0, clientKey: sharedKey });
    assert.equal(savedB.status, 200);
    const grownA = { version: 1, trees: [addMoment(stateA.trees[0], { ...base, title: 'A만 보는 순간' }, stateA.trees[0].moments[0].id, CLOCK)] };
    const savedA = await put(handleA, { state: grownA, expectedRevision: 1, clientKey: sharedKey });
    assert.equal(savedA.status, 200);
    assert.equal(savedA.body.revision, 2);

    const loadedA = await read(handleA);
    const loadedB = await read(handleB);
    assert.equal(loadedA.body.revision, 2);
    assert.equal(loadedB.body.revision, 1);
    assert.deepEqual(loadedA.body.state, validateState(grownA));
    assert.deepEqual(loadedB.body.state, validateState(stateB));
    assert.equal(loadedA.body.state.trees[0].moments.some(m => m.title === 'A만 보는 순간'), true);
    assert.equal(loadedB.body.state.trees[0].moments.some(m => m.title === 'A만 보는 순간'), false);
  });
});

test('an invalid document never reaches the table', { skip }, async () => {
  await withRepo(async repo => {
    const handle = buildHandle(repo, `usr_v_${suffix()}`);
    const state = sampleState();
    await put(handle, { state, expectedRevision: 0, clientKey: `ck-${suffix()}` });
    const broken = structuredClone(state);
    broken.trees[0].moments[1].links = ['없는-순간-id'];
    assert.equal((await put(handle, { state: broken, expectedRevision: 1, clientKey: `ck-${suffix()}` })).status, 400);
    const loaded = await read(handle);
    assert.equal(loaded.body.revision, 1);
    assert.deepEqual(loaded.body.state, validateState(state));
  });
});

// #986: 규칙이 바뀐 예전 문서처럼 저장소에 어긋난 트리(시작 순간이 둘)가 남아 있어도
// 읽기는 200으로 정상 트리만 돌려주고, 저장은 격리 원본을 지우지 않는다.
function deviantTree() {
  const tree = createTree({ ...base, title: '어긋난 옛 트리' }, CLOCK);
  const grown = addMoment(tree, { ...base, title: '둘째 줄기', relation: '직접 만나고 싶어서' }, tree.moments[0].id, CLOCK);
  return { ...grown, moments: grown.moments.map(m => m.id === grown.moments[1].id ? { ...m, parentId: null } : m) };
}

test('a stored deviant tree is quarantined on read and kept in storage through a save', { skip }, async () => {
  await withRepo(async repo => {
    const subject = `usr_q_${suffix()}`;
    const handle = buildHandle(repo, subject);
    const state = sampleState();
    const deviant = deviantTree();
    await repo.commit({
      productId: PRODUCT, subjectId: subject,
      doc: { version: 1, trees: [...state.trees, deviant] },
      // 저장소의 요청 해시 열은 64자 제약이 있다 — 심는 문서에도 올바른 모양의 해시를 쓴다.
      expectedRevision: 0, clientKey: `ck-seed-${suffix()}`, requestHash: '0'.repeat(64)
    });

    const first = await read(handle);
    assert.equal(first.status, 200);
    assert.equal(first.body.quarantined, 1, '빠진 트리는 개수만 알린다');
    assert.deepEqual(first.body.state.trees.map(tree => tree.title), ['윤슬'], '정본(#1924 2번, 화면 규칙)은 접미사를 붙이지 않는다');
    assert.equal(JSON.stringify(first.body).includes('둘째 줄기'), false, '격리 원본 내용은 응답에 없다');

    const grown = addMoment(state.trees[0], { ...base, title: '다시 저장한 순간', relation: '직접 만나고 싶어서' }, state.trees[0].moments[0].id, CLOCK);
    assert.equal((await put(handle, { state: { version: 1, trees: [grown] }, expectedRevision: 1, clientKey: `ck-${suffix()}` })).status, 200);

    const stored = (await repo.load({ productId: PRODUCT, subjectId: subject })).doc;
    assert.deepEqual(stored.trees.find(tree => tree.id === deviant.id), deviant, '저장해도 격리 원본이 남아 있다');

    const again = await read(handle);
    assert.equal(again.status, 200);
    assert.equal(again.body.quarantined, 1);
    assert.equal(again.body.state.trees[0].moments.some(m => m.title === '다시 저장한 순간'), true);
  });
});

test('PostgreSQL request counters enforce the window and recover after it expires', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  let at = Date.parse('2026-11-29T00:00:00.000Z');
  try {
    await applySchema(pool);
    const store = createRateLimitRepo(pool, { productId: PRODUCT, now: () => at });
    const key = `rate-${suffix()}`;
    await store.rate({key, limit:2, windowMs:100, message:'잠시 뒤 다시 시도해 주세요.'});
    await store.rate({key, limit:2, windowMs:100, message:'잠시 뒤 다시 시도해 주세요.'});
    at += 99;
    await assert.rejects(() => store.rate({key, limit:2, windowMs:100, message:'잠시 뒤 다시 시도해 주세요.'}), error => error.status === 429 && error.details.retryAfterSeconds > 0);
    at += 1;
    await store.rate({key, limit:2, windowMs:100, message:'잠시 뒤 다시 시도해 주세요.'});
  } finally {
    await pool.end();
  }
});

test('#3135 PostgreSQL 횟수 제한 표에 IP 원문이 없고 같은 IP 는 같은 요약 열쇠로 센다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  const productId = `rate-ip-${suffix()}`, secret = 'v'.repeat(32);
  let at = Date.parse('2026-12-24T23:59:58.000Z');
  const rows = async () => (await pool.query('SELECT scope,count FROM lovetree_rate_limits WHERE product_id=$1 ORDER BY window_start,scope', [productId])).rows;
  try {
    await applySchema(pool);
    const store = createRateLimitRepo(pool, { productId, now: () => at });
    const limiter = createRateLimiter({ store, secret, now: () => at, windowMs: 10_000 });
    const windows = [{ limit: 10, windowMs: 10_000 }];
    const hit = (ip, scope = 'public') => rateRequest(limiter, { productId, scope, clientIp: ip, ipWindows: windows });
    await hit('203.0.113.1');
    let out = await rows();
    assert.equal(out.length, 1);
    assert.equal(out[0].scope.includes('203.0.113.1'), false, '표에 IP 원문이 없다');
    const firstScope = out[0].scope;
    assert.match(firstScope, /\|public\|ip\|[0-9a-f]{64}$/);
    await hit('203.0.113.1');
    out = await rows();
    assert.equal(out.length, 1);
    assert.equal(Number(out[0].count), 2);
    await hit('203.0.113.2');
    out = await rows();
    assert.equal(out.length, 2);
    assert.equal(out.some((row) => row.scope.includes('203.0.113.2')), false);
    await hit('203.0.113.1', 'other');
    assert.equal((await rows()).length, 3, '요청 종류마다 따로 센다');
    await rateRequest(limiter, { productId, scope: 'public', subjectId: 'member', clientIp: '203.0.113.1', accountWindows: windows });
    out = await rows();
    assert.ok(out.some((row) => row.scope === `${productId}|public|account|member`), '로그인한 회원은 전과 같다');
    assert.equal(out.some((row) => row.scope.includes('203.0.113.1')), false);
    at = Date.parse('2026-12-25T00:00:08.000Z');
    await hit('203.0.113.1');
    out = await rows();
    assert.equal(out.filter((row) => row.scope === firstScope).length, 2, '새 창이어도 같은 IP 는 같은 열쇠');
    const all = (await pool.query('SELECT scope FROM lovetree_rate_limits WHERE product_id=$1', [productId])).rows;
    assert.ok(all.every((row) => !row.scope.includes('203.0.113.')));
  } finally {
    await pool.query('DELETE FROM lovetree_rate_limits WHERE product_id = $1', [productId]);
    await pool.end();
  }
});

test('#3135 한 시간에 6번 한도는 도중에 줄을 정리해도 지켜지고, 창이 끝난 줄은 삭제된다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 2 });
  const productId = `rate-${suffix()}`, spec = REQUEST_RATE_LIMITS.v5StorySend.account[0];
  let at = Date.parse('2020-01-01T00:00:00.000Z');
  const rows = async () => (await pool.query('SELECT count FROM lovetree_rate_limits WHERE product_id = $1', [productId])).rowCount;
  try {
    await applySchema(pool);
    assert.deepEqual({ ...spec }, { limit: 6, windowMs: 3_600_000 });
    const store = createRateLimitRepo(pool, { productId, now: () => at });
    const limiter = createRateLimiter({ store });
    const send = () => limiter.rate('story', spec.limit, '잠시 뒤', spec.windowMs);
    for (let turn = 0; turn < 6; turn += 1) { await send(); at += 9 * 60_000; await store.prune(); }
    await assert.rejects(send, error => error.status === 429 && error.details.retryAfterSeconds === 6 * 60);
    at = Date.parse('2020-01-01T01:00:00.000Z');
    await send();
    assert.equal(await rows(), 2);
    await store.prune();
    assert.equal(await rows(), 2, '막 끝난 창까지는 남는다');
    at += 1;
    await store.prune();
    assert.equal(await rows(), 1, '끝난 창의 줄만 삭제된다');
    // 남겨 두는 시간보다 긴 창은 한도가 지켜지지 않으므로 처음부터 받지 않는다.
    await assert.rejects(() => limiter.rate('day', 1, '', 86_400_000), error => error.status === 503);
  } finally {
    await pool.query('DELETE FROM lovetree_rate_limits WHERE product_id = $1', [productId]);
    await pool.end();
  }
});

// ---- #3135: 횟수 세기는 디스크를 기다리지 않지만 정확히 세고, 회원의 것은 확실히 저장한다 ----
test('#3135 같은 자리에서 동시에 100번 와도 정확히 세고, 넘으면 429 와 Retry-After 로 알린다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  const pool = await createPool(DATABASE_URL, { max: 10 });
  const productId = `rate-${suffix()}`, at = Date.parse('2026-12-24T12:00:03.000Z');
  try {
    await applySchema(pool);
    const store = createRateLimitRepo(pool, { productId, now: () => at });
    const all = await Promise.allSettled(Array.from({ length: 100 }, () => store.rate({ key: 'same', limit: 60, windowMs: 10_000, message: '잠시 뒤' })));
    const { rows } = await pool.query('SELECT count FROM lovetree_rate_limits WHERE product_id = $1', [productId]);
    assert.deepEqual(rows.map(row => Number(row.count)), [100], '한 줄에 정확히 100');
    assert.equal(all.filter(one => one.status === 'fulfilled').length, 60, '한도까지만 지나간다');
    assert.ok(all.filter(one => one.status === 'rejected').every(one => one.reason.status === 429 && one.reason.details.retryAfterSeconds === 7));

    const principal = { productId, subjectId: 'member' };
    const handle = createApiHandler({ authenticate: async () => principal, service: {}, productId, usageCounter: { recordViews: () => ({}) }, rateLimiter: createRateLimiter({ store }) });
    const answers = await Promise.all(Array.from({ length: 35 }, () => handle({ method: 'POST', path: '/api/usage/views', headers: {}, body: '{"views":{}}' })));
    assert.equal(answers.filter(one => one.status === 200).length, REQUEST_RATE_LIMITS.selfWrite.account[0].limit);
    const blocked = answers.filter(one => one.status === 429);
    assert.equal(blocked.length, 5);
    assert.ok(blocked.every(one => one.body.error.code === 'rate_limited' && one.headers['retry-after'] === '7'));
  } finally {
    await pool.query('DELETE FROM lovetree_rate_limits WHERE product_id = $1', [productId]);
    await pool.end();
  }
});

test('#3135 세기만 디스크를 기다리지 않고, 회원의 것은 같은 연결에서도 확실히 저장한다', { skip }, async () => {
  assertIsolatedTestDatabase(DATABASE_URL);
  // 연결을 하나만 두어 세기와 저장이 늘 같은 연결을 돌려쓰게 한다.
  const pool = await createPool(DATABASE_URL, { max: 1 });
  const productId = `commit-${suffix()}`, me = 'me', owner = 'owner', shareId = suffix().padEnd(24, 's'), at = new Date();
  const later = new Date(at.getTime() + 60_000), day = at.toISOString().slice(0, 10), hash = 'a'.repeat(64);
  const probe = 'DROP TABLE IF EXISTS lt_commit_probe; DROP FUNCTION IF EXISTS lt_commit_probe_note() CASCADE;';
  try {
    await applySchema(pool);
    // 거래가 끝나는 바로 그때의 설정을 표마다 적는다. 미룬 트리거라 그 거래의 마지막 문장 뒤에 돈다.
    await pool.query(probe + `CREATE TABLE lt_commit_probe (name text, mode text);
      CREATE FUNCTION lt_commit_probe_note() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN INSERT INTO lt_commit_probe VALUES (TG_TABLE_NAME, current_setting('synchronous_commit')); RETURN NULL; END $$;
      DO $$ DECLARE t regclass; BEGIN
        FOR t IN SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = current_schema() AND c.relkind = 'r' AND c.relname LIKE 'lovetree%'
        LOOP EXECUTE format('CREATE CONSTRAINT TRIGGER lt_commit_probe AFTER INSERT OR UPDATE OR DELETE ON %s DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION lt_commit_probe_note()', t); END LOOP;
      END $$;`);
    const mode = async () => (await pool.query('SHOW synchronous_commit')).rows[0].synchronous_commit;
    assert.equal(await mode(), 'on');

    const rates = createRateLimitRepo(pool, { productId }), visits = createShareVisitsRepo(pool), flow = createShareFlowRepo(pool);
    const usage = createUsageDailyRepo(pool), plays = createV5PlayCountsRepo(pool);
    let turn = 0;
    const counters = {
      lovetree_rate_limits: () => rates.rate({ key: 'k', limit: 1000, windowMs: 60_000, message: '' }),
      lovetree_share_visits: () => visits.record({ productId, shareId, hashes: [String(turn).padStart(64, '0')], now: at, expiresAt: later }),
      lovetree_share_flow: () => flow.add({ productId, day, surface: 'v51', step: 'open', audience: 'guest', shareId }),
      lovetree_usage_daily: () => usage.incrementDaily([{ productId, day, metric: 'view_tree', count: 1 }]),
      lovetree_v5_play_counts: () => plays.record({ productId, gameId: 'g', subjectId: 's' + turn, day })
    };
    const community = createMyNewsRepo(createMomentCommunityRepo(createCommunityRepo(pool), pool), pool);
    const accounts = createAccountRepo(pool), keys = createPersonaKeyRepo(pool), shares = createShareRepo(pool);
    const extras = { memoOpen: false, extra: { moments: { 'moment-1': { memo: '나만 보는 메모' } } } };
    const sure = {
      lovetree_workspaces: () => createWorkspaceRepo(pool).commit({ productId, subjectId: owner, doc: { version: 1, trees: [] }, expectedRevision: 0, clientKey: 'c', requestHash: hash }),
      lovetree_shares: () => shares.create({ productId, shareId, subjectId: owner, treeId: 'tree-1', entryMomentId: 'moment-1', view: 'book', momentCount: 3 }),
      lovetree_tree_visibility: () => createTreeVisibilityRepo(pool).set({ productId, subjectId: owner, treeId: 'tree-1', visibility: 'public' }),
      lovetree_v5_tree_extras: () => createV5TreeExtrasRepo(pool).save({ productId, subjectId: owner, treeId: 'tree-1', extras }),
      lovetree_community_comments: async () => {
        await community.createComment({ productId, commentId: suffix(), shareId, subjectId: me, body: '트리 댓글', clientKey: 'a' });
        await community.createMomentComment({ productId, commentId: suffix(), shareId, momentId: 'moment-1', subjectId: me, body: '순간 댓글', clientKey: 'b' });
      },
      lovetree_community_reactions: () => community.setMomentReaction({ productId, shareId, momentId: 'moment-1', subjectId: me, enabled: true }),
      lovetree_community_favorites: () => community.setFavorite({ productId, shareId, subjectId: me, enabled: true }),
      lovetree_community_votes: () => community.recordVote({ productId, targetKind: 'tree', targetId: shareId, subjectId: me }),
      lovetree_community_reports: () => community.createReport({ productId, reportId: suffix(), shareId, subjectId: me, reason: 'spam', clientKey: 'r' }),
      lovetree_community_blocks: () => community.blockOwner({ productId, blockerSubjectId: me, blockedSubjectId: 'someone' }),
      lovetree_community_my_news_reads: () => community.markNewsRead({ productId, subjectId: me, at }),
      lovetree_agreements: () => createAgreementsRepo(pool).add({ productId, subjectId: me, terms: '1', privacy: '1', news: false }),
      lovetree_v5_country_consents: () => createV5ConsentsRepo(pool).setCountryConsent({ productId, subjectId: owner, on: true }),
      lovetree_v5_plays: () => createV5PlaysRepo(pool).save({ productId, subjectId: me, play: { playId: suffix(), clientKey: 'p', game: 'g', version: 1, result: 'r' } }),
      lovetree_account_emails: () => accounts.upsertEmail({ productId, subjectId: me, email: 'me@example.invalid' }),
      lovetree_account_handles: () => createHandleRepo(pool).create({ productId, subjectId: me, handle: 'h' + suffix(), source: 'random' }),
      lovetree_account_seen: () => createAccountSeenRepo(pool).recordSeen({ productId, subjectId: me, seenAt: at }),
      lovetree_persona_sessions: async () => {
        const keyId = 'pk_' + randomBytes(8).toString('hex');
        await keys.insertKey({ keyId, productId, subjectId: me, keyHash: randomBytes(32).toString('hex'), keyPrefix: 'pk_0', at });
        await keys.createSession({ sessionHash: randomBytes(32).toString('hex'), productId, subjectId: me, keyId, expiresAt: later, at });
      }
    };
    for (const [name, save] of Object.entries(sure)) {
      if (name !== 'lovetree_workspaces' && name !== 'lovetree_shares') for (const count of Object.values(counters)) { turn += 1; await count(); assert.equal(await mode(), 'on', '세고 나면 연결의 설정이 돌아온다'); }
      await save();
    }
    // 실패해 되돌린 세기도 설정을 남기지 않는다.
    await assert.rejects(usage.incrementDaily([{ productId, day: '날짜 아님', metric: 'view_tree', count: 1 }]));
    assert.equal(await mode(), 'on');

    const { rows } = await pool.query('SELECT name, array_agg(DISTINCT mode) AS modes FROM lt_commit_probe GROUP BY name');
    const seen = Object.fromEntries(rows.map(row => [row.name, row.modes]));
    const quick = [...Object.keys(counters), 'lovetree_share_visit_dedup'];
    for (const name of quick) assert.deepEqual(seen[name], ['off'], name + ' 은 기다리지 않는다');
    for (const name of Object.keys(sure)) assert.deepEqual(seen[name], ['on'], name + ' 은 확실히 저장한다');
    assert.deepEqual(Object.keys(seen).filter(name => !quick.includes(name) && seen[name].join() !== 'on'), [], '그 밖의 표에도 새지 않는다');
  } finally {
    await pool.query(probe);
    await pool.end();
  }
});
