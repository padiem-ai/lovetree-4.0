import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountRepo } from '../server/db/account-postgres.js';
import { createAccountService } from '../server/account-service.js';
import { createAccountEmailStore } from '../server/account-email-store.js';
import { backfillHandles, createHandleService, randomHandle, validateHandle } from '../server/handles.js';
import { createApiHandler } from '../server/http.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createHandleRepo } from '../server/db/handles-postgres.js';

const PRODUCT = 'lovetree-4-0';
const PATH = '/internal/account/email';

function stubPool({ emailRows = [] } = {}) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes('FROM lovetree_account_emails')) {
        return { rowCount: emailRows.length, rows: emailRows.map((email) => ({ email })) };
      }
      return { rowCount: 0, rows: [] };
    },
    async connect() {
      return {
        async query() { return { rowCount: 0, rows: [] }; },
        release() {}
      };
    }
  };
}

test('postgres account repo exposes every function account-service and account-email-store require', () => {
  const repo = createAccountRepo(stubPool());
  for (const name of ['isDeleted', 'deleteAll', 'emailFor', 'upsertEmail']) {
    assert.equal(typeof repo[name], 'function', `createAccountRepo 반환값에 ${name} 이 없다`);
  }
  // 서버는 부팅 때 이 둘을 만든다. 함수가 빠지면 배포 뒤가 아니라 여기서 먼저 실패해야 한다.
  assert.doesNotThrow(() => createAccountService({ repo, productId: PRODUCT }));
  assert.doesNotThrow(() => createAccountEmailStore({ repo, productId: PRODUCT, verify: async () => ({ accountId: 'sub_a' }) }));
});

test('postgres repo reads and upserts email through the pool', async () => {
  const empty = createAccountRepo(stubPool());
  assert.equal(await empty.emailFor({ productId: PRODUCT, subjectId: 'sub_a' }), null);

  const pool = stubPool({ emailRows: ['Owner@Example.test'] });
  const repo = createAccountRepo(pool);
  assert.equal(await repo.emailFor({ productId: PRODUCT, subjectId: 'sub_a' }), 'Owner@Example.test');
  assert.deepEqual(pool.calls.at(-1).params, [PRODUCT, 'sub_a']);

  const before = pool.calls.length;
  await repo.upsertEmail({ productId: PRODUCT, subjectId: 'sub_a', email: ' New@Example.test ' });
  assert.equal(pool.calls.length, before + 1);
  assert.match(pool.calls.at(-1).sql, /ON CONFLICT \(product_id, subject_id\) DO UPDATE/);
  assert.deepEqual(pool.calls.at(-1).params, [PRODUCT, 'sub_a', 'New@Example.test']);

  const skipped = pool.calls.length;
  await repo.upsertEmail({ productId: PRODUCT, subjectId: 'sub_a', email: '' });
  await repo.upsertEmail({ productId: '', subjectId: 'sub_a', email: 'a@b.test' });
  assert.equal(pool.calls.length, skipped, '잘못된 입력은 저장소까지 내려가지 않는다');
});

// 2026-11-30 공개 아이디(핸들) 규칙·랜덤·변경 제한·백필.
function memoryHandleRepo(initial = {}) {
  const rows = new Map(Object.entries(initial).map(([subjectId, value]) => [subjectId, { createdAt: '2026-11-01T00:00:00.000Z', ...value }]));
  const takenBy = (handle, except) => [...rows].some(([subjectId, value]) => subjectId !== except && value.handle === handle);
  return {
    rows,
    async get({ subjectId }) { return rows.get(subjectId) || null; },
    async create({ subjectId, handle, source, changedAt = null }) {
      if (rows.has(subjectId) || takenBy(handle)) return null;
      const value = { handle, source, changedAt, createdAt: '2026-11-30T00:00:00.000Z' };
      rows.set(subjectId, value);
      return value;
    },
    async change({ subjectId, handle, changedAt }) {
      if (!rows.has(subjectId)) return null;
      if (takenBy(handle, subjectId)) return { conflict: true };
      const value = { ...rows.get(subjectId), handle, source: 'chosen', changedAt };
      rows.set(subjectId, value);
      return value;
    }
  };
}

function backfillRepo(subjects, seed = {}) {
  const repo = memoryHandleRepo(seed);
  const order = [...subjects].sort();
  repo.missingSubjectIds = async ({ after = null, limit = 200 }) =>
    order.filter(subjectId => !repo.rows.has(subjectId) && (!after || subjectId > after)).slice(0, limit);
  return repo;
}

test('핸들 규칙: 소문자·3~20자·예약어를 서버 한 곳에서 판정한다', () => {
  assert.equal(validateHandle('  Gardener_1  '), 'gardener_1', '앞뒤 공백을 지우고 소문자로 맞춘다');
  for (const bad of ['', 'ab', 'a'.repeat(21), '_start', 'a-b', '가나다', 'a b']) {
    assert.throws(() => validateHandle(bad), error => error.code === 'handle_invalid' || error.code === 'handle_required', bad);
  }
  assert.throws(() => validateHandle('admin'), error => error.code === 'handle_reserved');
  const handle = randomHandle(() => 0.5);
  assert.match(handle, /^gardener-\d{4}$/, '랜덤은 gardener-4821 꼴');
  assert.match(handle, /^[a-z0-9][a-z0-9_-]{2,19}$/, 'DB 모양 검사에는 하이픈이 들어간다');
  assert.throws(() => validateHandle('foo-bar'), error => error.code === 'handle_invalid', '사람이 직접 고르는 아이디는 밑줄만 쓴다');
});

// #3185: 리모네 친구 — 일곱 캐릭터의 이름과 lemon: 별명은 공개 아이디 · 프로필 이름으로 못 쓴다.
test('#3185 핸들 규칙: 일곱 캐릭터의 이름과 lemon: 별명이 예약어다', () => {
  for (const name of ['remi', 'rosie', 'luna', 'pangi', 'lime', 'moni', 'tori']) {
    assert.throws(() => validateHandle(name), error => error.code === 'handle_reserved', name);
    assert.throws(() => validateHandle('  ' + name.toUpperCase() + '  '), error => error.code === 'handle_reserved', name + ' 대소문자·공백');
  }
  assert.throws(() => validateHandle('lemon:heart'), error => error.code === 'handle_reserved', 'lemon: 별명');
  assert.throws(() => validateHandle('LeMon:Wave'), error => error.code === 'handle_reserved', 'lemon: 는 대소문자를 가리지 않는다');
});

// #3185: 기존 회원은 그대로 — 새로 만들거나 바꿀 때만 막는다.
test('#3185 핸들 서비스: 기존 회원의 핸들은 그대로고, 새로 고르거나 바꿀 때만 금지 이름에 막힌다', async () => {
  const repo = memoryHandleRepo();
  const service = createHandleService({ repo, productId: PRODUCT, now: () => Date.parse('2026-12-24T00:00:00Z'), random: () => 0.5 });
  const first = await service.ensureHandle('sub_a');
  assert.equal(first.handle, 'gardener-5500', '기존 회원은 핸들이 그대로다');
  assert.equal((await service.chooseHandle('sub_a', 'gardener-5500')).handle, 'gardener-5500', '같은 값을 다시 보내는 것은 변경이 아니다');
  await assert.rejects(service.chooseHandle('sub_a', 'remi'), error => error.code === 'handle_reserved', '바꿀 때만 막는다');
  assert.equal((await service.get('sub_a')).handle, 'gardener-5500', '막혀도 기존 핸들은 그대로 남는다');
  await assert.rejects(service.chooseHandle('sub_b', 'tori'), error => error.code === 'handle_reserved', '새로 만들 때도 막는다');
});

test('핸들 서비스: 없으면 랜덤을 만들고, 랜덤→직접 고른 첫 변경은 무료이며 그 뒤 30일 제한', async () => {
  let at = Date.parse('2026-11-30T00:00:00Z');
  const repo = memoryHandleRepo();
  const service = createHandleService({ repo, productId: PRODUCT, now: () => at, random: () => 0.5 });
  const first = await service.ensureHandle('sub_a');
  assert.equal(first.handle, 'gardener-5500');
  assert.equal(first.source, 'random');
  assert.equal((await service.ensureHandle('sub_a')).handle, 'gardener-5500', '두 번째 로그인은 같은 핸들');

  const chosen = await service.chooseHandle('sub_a', 'My_Garden');
  assert.equal(chosen.handle, 'my_garden');
  assert.equal(chosen.source, 'chosen');
  assert.equal(chosen.changedAt, new Date(at).toISOString());
  at += 29 * 86400000;
  await assert.rejects(service.chooseHandle('sub_a', 'another_garden'), error => error.code === 'handle_change_too_soon' && Boolean(error.details?.nextChangeAt));
  assert.equal((await service.chooseHandle('sub_a', 'my_garden')).handle, 'my_garden', '같은 값을 다시 보내는 것은 변경이 아니다');
  at += 2 * 86400000;
  const moved = await service.chooseHandle('sub_a', 'another_garden');
  assert.equal(moved.handle, 'another_garden');
  assert.equal(moved.changedAt, new Date(at).toISOString());
});

test('핸들 서비스: 정식으로 열기 전에는 기다리지 않고 바꾼다', async () => {
  const repo = memoryHandleRepo();
  const service = createHandleService({ repo, productId: PRODUCT, now: () => Date.parse('2027-01-01T00:00:00Z'), changeDays: 0 });
  await service.ensureHandle('sub_a');
  await service.chooseHandle('sub_a', 'first_name');
  assert.equal((await service.chooseHandle('sub_a', 'second_name')).handle, 'second_name', '바로 이어서 바꿀 수 있다');
  await assert.rejects(service.chooseHandle('sub_a', 'support'), error => error.code === 'handle_reserved', '예약어는 그대로 막는다');
});

test('핸들 서비스: 남이 쓰는 아이디는 409와 대체 후보, 예약어는 400', async () => {
  const repo = memoryHandleRepo({ sub_b: { handle: 'taken_name', source: 'chosen', changedAt: null } });
  const service = createHandleService({ repo, productId: PRODUCT, now: () => Date.parse('2026-11-30T00:00:00Z') });
  await assert.rejects(service.chooseHandle('sub_a', 'taken_name'), error =>
    error.status === 409 && error.code === 'handle_taken' && error.details.suggestions.length === 3
    && error.details.suggestions.every(handle => /^[a-z0-9][a-z0-9_]{2,19}$/.test(handle)));
  await assert.rejects(service.chooseHandle('sub_a', 'support'), error => error.status === 400 && error.code === 'handle_reserved');
  assert.equal((await service.get('sub_a')), null, '실패한 선택은 아무것도 남기지 않는다');
});

test('핸들 백필: 기본은 미리보기, --apply는 없는 계정만 만들고 다시 실행해도 늘지 않는다', async () => {
  const repo = backfillRepo(['sub_a', 'sub_b', 'sub_c', 'sub_d'], { sub_d: { handle: 'already_here', source: 'chosen', changedAt: null } });
  const preview = await backfillHandles({ repo, productId: PRODUCT });
  assert.deepEqual(preview, { checked: 3, created: 0, collisions: 0, applied: false });
  assert.equal(repo.rows.size, 1, '미리보기는 쓰지 않는다');
  let step = 0;
  const applied = await backfillHandles({ repo, productId: PRODUCT, apply: true, random: () => ((step++ % 9) + 1) / 10 });
  assert.deepEqual(applied, { checked: 3, created: 3, collisions: 0, applied: true });
  assert.match(repo.rows.get('sub_a').handle, /^gardener-\d{4}$/);
  assert.equal(repo.rows.get('sub_d').handle, 'already_here', '이미 있는 값은 그대로');
  const again = await backfillHandles({ repo, productId: PRODUCT, apply: true });
  assert.deepEqual(again, { checked: 0, created: 0, collisions: 0, applied: true });
  const limited = await backfillHandles({ repo: backfillRepo(['sub_x', 'sub_y', 'sub_z']), productId: PRODUCT, apply: true, limit: 1 });
  assert.equal(limited.created, 1, 'limit으로 나눠 재개할 수 있다');
});

test('the internal email endpoint writes through the real postgres repo', async () => {
  const pool = stubPool();
  const handler = createAccountEmailStore({
    repo: createAccountRepo(pool),
    productId: PRODUCT,
    verify: async () => ({ accountId: 'sub_a' })
  });
  const response = await handler({
    method: 'POST',
    path: PATH,
    headers: { authorization: 'Bearer tok' },
    body: JSON.stringify({ email: 'Owner@Example.test', canonical_subject_id: 'sub_a' })
  });
  assert.equal(response.status, 200);
  const writes = pool.calls.filter((call) => call.sql.includes('INSERT INTO lovetree_account_emails'));
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].params, [PRODUCT, 'sub_a', 'Owner@Example.test']);
});

test('공개 아이디 API: 로그인한 자기 것만 읽고 바꾼다', async () => {
 const repo = memoryHandleRepo({ sub_a: { handle: 'garden_001', source: 'random', changedAt: null } });
 const service = createHandleService({ repo, productId: PRODUCT });
 const api = createApiHandler({
  authenticate: async () => ({ productId: PRODUCT, subjectId: 'sub_a' }),
  service: createWorkspaceService({ repo: createMemoryWorkspaceRepo(), productId: PRODUCT }),
  productId: PRODUCT, handleService: service
 });
 const read = await api({ method: 'GET', path: '/api/account/handle', headers: {} });
 assert.equal(read.status, 200);
 assert.equal(read.body.handle, 'garden_001');
 const changed = await api({ method: 'PUT', path: '/api/account/handle', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: '  My_Garden_1  ' }) });
 assert.equal(changed.status, 200);
 assert.equal(changed.body.handle, 'my_garden_1');
 assert.equal(changed.body.source, 'chosen');
 const again = await api({ method: 'PUT', path: '/api/account/handle', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: 'another_one' }) });
 assert.equal(again.status, 429);
 assert.equal(again.body.error.code, 'handle_change_too_soon');
 assert.ok(again.body.error.nextChangeAt);
 const other = memoryHandleRepo({ sub_b: { handle: 'taken_name', source: 'chosen', changedAt: null } });
 const blocked = createApiHandler({
  authenticate: async () => ({ productId: PRODUCT, subjectId: 'sub_a' }),
  service: createWorkspaceService({ repo: createMemoryWorkspaceRepo(), productId: PRODUCT }),
  productId: PRODUCT, handleService: createHandleService({ repo: other, productId: PRODUCT })
 });
 const conflict = await blocked({ method: 'PUT', path: '/api/account/handle', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: 'taken_name' }) });
 assert.equal(conflict.status, 409);
 assert.equal(conflict.body.error.code, 'handle_taken');
 assert.equal(conflict.body.error.suggestions.length, 3);
 const guest = createApiHandler({
  authenticate: async () => { throw new (await import('../server/errors.js')).ApiError(401, 'unauthenticated', 'login'); },
  service: createWorkspaceService({ repo: createMemoryWorkspaceRepo(), productId: PRODUCT }),
  productId: PRODUCT, handleService: service
 });
 assert.equal((await guest({ method: 'GET', path: '/api/account/handle', headers: {} })).status, 401);
});
