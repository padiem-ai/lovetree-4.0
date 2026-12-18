import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiHandler } from '../server/http.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createModelAdminRoleStore } from '../server/testing/model-admin-role-store.js';
import { createAdminRoleService, ROLE_ADMIN, ROLE_AI_CUSTOMER, ROLE_TESTER, isAiTesterRole, aiTesterFor } from '../server/admin-roles.js';
import { parseRoleArgs, emailList, mask } from '../tools/admin-role.mjs';
import { createAdminStatsService } from '../server/admin-stats.js';
import { createAdminUsageService } from '../server/admin-usage.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { AI_MODERATION_ACTOR, aiModerationDayRange } from '../server/ai-auto-moderation.js';
import { createMemoryStatsRepo } from '../server/testing/memory-stats-repo.js';
import { createMemoryAccountRepo } from '../server/testing/memory-account-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { ApiError } from '../server/errors.js';
import { createUsageCounter, kstDay } from '../server/usage-daily.js';
import { createMemoryUsageDailyRepo } from '../server/testing/memory-usage-daily-repo.js';
import { createRateLimiter, REQUEST_RATE_LIMITS } from '../server/rate-limit.js';

const PRODUCT = 'lovetree-4-0';
const ADMIN_SUBJECT = `sub_${'a'.repeat(32)}`;
const MEMBER_SUBJECT = `sub_${'b'.repeat(32)}`;
const FUTURE = '2999-01-01T00:00:00.000Z';

// #1247: 옛 권위 경로 대신 시험용 가짜 인증. 세션 표의 상태를 그대로 반영해
// 미인증·만료·폐기·다른 제품 세션을 같은 401로 닫는다(검사 항목은 그대로).
function fakeAuthenticate(sessions) {
  return async (request) => {
    const cookie = String(request?.headers?.cookie ?? '');
    const match = /(?:^|;\s*)lt_test_auth=([^;]+)/.exec(cookie);
    const row = match ? sessions.get(match[1]) : null;
    if (!row || row.state === 'revoked' || row.productId !== PRODUCT || !(Date.parse(row.expiresAt) > Date.now())) {
      throw new ApiError(401, 'unauthenticated', '로그인 확인을 하지 못했어요.');
    }
    return Object.freeze({ productId: PRODUCT, subjectId: row.subjectId, ...(row.personaKeyId ? { personaKeyId: row.personaKeyId } : {}) });
  };
}

function build({
  sessions = new Map(), roleStore = createModelAdminRoleStore(), withAdmin = true,
  shareRepo = null, visibilityRepo = null, statsNow = null, usageService = null
} = {}) {
  const authenticate = fakeAuthenticate(sessions);
  const admin = withAdmin ? createAdminRoleService({ store: roleStore, productId: PRODUCT }) : null;
  const repo = createMemoryWorkspaceRepo();
  // #655 2차: 숫자 세기는 실제 저장 경로로 쌓은 메모리 저장소를 그대로 읽는다(숫자를 손으로 넣지 않는다).
  // 계정·새 계정은 로그인 표(memory-account-repo = lovetree_account_emails)의 createdAt(첫 로그인 시각)으로 센다.
  const accountRepo = createMemoryAccountRepo();
  const adminStats = shareRepo
    ? createAdminStatsService({
        repo: createMemoryStatsRepo({ workspaceRepo: repo, shareRepo, accountRepo, roleStore, visibilityRepo }),
        productId: PRODUCT,
        ...(statsNow ? { now: statsNow } : {})
      })
    : null;
  const service = createWorkspaceService({ repo, productId: PRODUCT });
  const handleFor = (statsService, usage = usageService) => createApiHandler({ authenticate, service, productId: PRODUCT, admin, adminStats: statsService, adminUsage: usage });
  const handle = handleFor(adminStats);
  const as = (sessionId) => ({ headers: { cookie: `lt_test_auth=${sessionId}` } });
  // 숫자 시험용: 저장 경로(문서 쓰기)와 다른 집계 서비스를 끼운 핸들러.
  let writes = 0;
  const writeDoc = (subjectId, doc) => repo.commit({ productId: PRODUCT, subjectId, doc, expectedRevision: 0, clientKey: `stats-${subjectId}-${++writes}`, requestHash: 'a'.repeat(64) });
  return { handle, admin, roleStore, accountRepo, as, writeDoc, handleWithStats: (service) => handleFor(service), handleWithUsage: (usage) => handleFor(adminStats, usage) };
}

const ok = (response) => ({ status: response.status, body: response.body });

test('관리자 역할은 서버가 확인한 이 제품의 주체에만 붙고, 그 주체의 요청만 허용으로 읽힌다', async () => {
  const sessions = new Map([['sess_admin', { productId: PRODUCT, subjectId: ADMIN_SUBJECT, state: 'active', expiresAt: FUTURE }]]);
  const made = build({ sessions });
  await made.roleStore.assign({ productId: PRODUCT, subjectId: ADMIN_SUBJECT, role: ROLE_ADMIN, grantedBy: null });

  const session = ok(await made.handle({ method: 'GET', path: '/api/admin/session', ...made.as('sess_admin') }));
  assert.equal(session.status, 200);
  assert.deepEqual(session.body.admin, true);
  assert.equal(session.body.role, ROLE_ADMIN);
  assert.equal(session.body.capabilities.admin_entry, true);

  const registry = ok(await made.handle({ method: 'GET', path: '/api/admin/roles', ...made.as('sess_admin') }));
  assert.equal(registry.status, 200);
  assert.deepEqual(registry.body.registry.map((row) => row.subjectId), [ADMIN_SUBJECT]);
});

test('일반 사용자는 진입 화면에서는 역할 없음으로 읽고, 관리자 자리에서는 서버에서 거부된다', async () => {
  const sessions = new Map([['sess_member', { productId: PRODUCT, subjectId: MEMBER_SUBJECT, state: 'active', expiresAt: FUTURE }]]);
  const made = build({ sessions });

  const session = ok(await made.handle({ method: 'GET', path: '/api/admin/session', ...made.as('sess_member') }));
  assert.equal(session.status, 200);
  assert.equal(session.body.admin, false);
  assert.equal(session.body.role, null);
  assert.equal(session.body.capabilities.product_roles_read, false);

  const refused = ok(await made.handle({ method: 'GET', path: '/api/admin/roles', ...made.as('sess_member') }));
  assert.equal(refused.status, 403);
  assert.equal(refused.body.error.code, 'admin_forbidden');
});

test('미인증·만료·폐기 세션은 관리자 자리를 직접 호출할 수 없다', async () => {
  const sessions = new Map([
    ['sess_expired', { productId: PRODUCT, subjectId: ADMIN_SUBJECT, state: 'active', expiresAt: '2000-01-01T00:00:00.000Z' }],
    ['sess_revoked', { productId: PRODUCT, subjectId: ADMIN_SUBJECT, state: 'revoked', expiresAt: FUTURE }]
  ]);
  const made = build({ sessions });
  await made.roleStore.assign({ productId: PRODUCT, subjectId: ADMIN_SUBJECT, role: ROLE_ADMIN, grantedBy: null });

  for (const [label, headers] of [['미인증', { headers: {} }], ['만료', made.as('sess_expired')], ['폐기', made.as('sess_revoked')]]) {
    for (const path of ['/api/admin/session', '/api/admin/roles']) {
      const answer = ok(await made.handle({ method: 'GET', path, ...headers }));
      assert.equal(answer.status, 401, `${label} ${path}`);
      assert.equal(answer.body.error.code, 'unauthenticated', `${label} ${path}`);
    }
  }
});

test('역할 확인 경로가 없으면 관리자 자리는 닫히고 저장은 그대로 돈다', async () => {
  const sessions = new Map([['sess_admin', { productId: PRODUCT, subjectId: ADMIN_SUBJECT, state: 'active', expiresAt: FUTURE }]]);
  const made = build({ sessions, withAdmin: false });
  const closed = ok(await made.handle({ method: 'GET', path: '/api/admin/session', ...made.as('sess_admin') }));
  assert.equal(closed.status, 503);
  assert.equal(closed.body.error.code, 'admin_roles_unavailable');
  const storage = ok(await made.handle({ method: 'GET', path: '/api/workspace', ...made.as('sess_admin') }));
  assert.equal(storage.status, 200, '관리자 미설정이 저장을 막지 않는다');
  const shape = await made.handle({ method: 'GET', path: '/api/workspace', ...made.as('sess_admin') });
  assert.deepEqual(shape, { status: 200, body: shape.body }, '저장 경로의 응답 모양은 그대로(헤더는 붙인 자리만)');
});

test('다른 제품의 세션과 없는 경로는 관리자 자리에서도 닫힌다', async () => {
  const sessions = new Map([
    ['sess_other', { productId: 'b62', subjectId: ADMIN_SUBJECT, state: 'active', expiresAt: FUTURE }],
    ['sess_admin', { productId: PRODUCT, subjectId: ADMIN_SUBJECT, state: 'active', expiresAt: FUTURE }]
  ]);
  const made = build({ sessions });
  const cross = ok(await made.handle({ method: 'GET', path: '/api/admin/session', ...made.as('sess_other') }));
  assert.equal(cross.status, 401, '권위가 다른 제품 세션을 내보내도 1단계를 통과하지 못한다');
  const crossRoles = ok(await made.handle({ method: 'GET', path: '/api/admin/roles', ...made.as('sess_other') }));
  assert.equal(crossRoles.status, 401);

  const missing = ok(await made.handle({ method: 'GET', path: '/api/admin/unknown', ...made.as('sess_admin') }));
  assert.equal(missing.status, 404, '알 수 없는 경로는 정적 화면으로 흐르지 않는다');
  const wrongMethod = ok(await made.handle({ method: 'POST', path: '/api/admin/roles', ...made.as('sess_admin') }));
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.body.error.code, 'method_not_allowed');
});

test('부여·회수는 이력으로 남고, 행이 고쳐지거나 저장이 망가지면 역할은 사라진다', async () => {
  const store = createModelAdminRoleStore();
  const admin = createAdminRoleService({ store, productId: PRODUCT });
  const actor = { productId: PRODUCT, subjectId: ADMIN_SUBJECT };
  const target = { productId: PRODUCT, subjectId: MEMBER_SUBJECT };
  await store.assign({ productId: PRODUCT, subjectId: ADMIN_SUBJECT, role: ROLE_ADMIN });

  const assigned = await admin.assign({ actorPrincipal: actor, targetSubjectId: MEMBER_SUBJECT });
  assert.equal(assigned.assignment.role, ROLE_ADMIN);
  assert.equal(assigned.assignment.previousRole, null);
  assert.equal(await admin.roleFor(target), ROLE_ADMIN);

  // #671: 시험 계정 표식 'tester' 도 같은 부여·회수 경로를 쓴다(이력 포함).
  const asTester = await admin.assign({ actorPrincipal: actor, targetSubjectId: MEMBER_SUBJECT, role: ROLE_TESTER, reason: '레인 시험 계정' });
  assert.equal(asTester.assignment.role, ROLE_TESTER);
  assert.equal(asTester.assignment.previousRole, ROLE_ADMIN);
  assert.equal(await admin.roleFor(target), ROLE_TESTER);
  assert.deepEqual((await admin.list()).filter((row) => row.subjectId === MEMBER_SUBJECT).map((row) => row.role), [ROLE_TESTER]);
  await admin.assign({ actorPrincipal: actor, targetSubjectId: MEMBER_SUBJECT, role: ROLE_ADMIN });

  const revoked = await admin.revoke({ actorPrincipal: actor, targetSubjectId: MEMBER_SUBJECT });
  assert.equal(revoked.revocation.previousRole, ROLE_ADMIN);
  assert.equal(await admin.roleFor(target), null);
  // #671 tester 왕복(부여·되돌림)이 더해져 이력은 5줄이다.
  assert.deepEqual((await admin.history({ limit: 5 })).map((row) => row.action), ['revoke', 'assign', 'assign', 'assign', 'assign']);

  await store.assign({ productId: PRODUCT, subjectId: MEMBER_SUBJECT, role: ROLE_ADMIN });
  store.rows.set(`${PRODUCT}\u0000${MEMBER_SUBJECT}`, { productId: PRODUCT, subjectId: ADMIN_SUBJECT, role: ROLE_ADMIN });
  assert.equal(await admin.roleFor(target), null, '행이 다른 주체를 가리키면 그 행은 역할을 주지 않는다');

  const broken = createAdminRoleService({ store: { async roleFor() { throw new Error('저장 장애'); } }, productId: PRODUCT });
  assert.equal(await broken.roleFor(target), null, '저장이 망가진 자리에서는 역할 없음으로 닫는다');
  assert.deepEqual(await broken.list(), []);
  assert.deepEqual(await broken.history(), []);

  await assert.rejects(() => admin.assign({ actorPrincipal: target, targetSubjectId: MEMBER_SUBJECT }), (error) => error.status === 403 && error.code === 'admin_forbidden');
  // B-09 (#1065): 역할이 있어도 관리자가 아니면 부여·회수 모두 403, 관리자는 그대로 성공.
  const AI_SUBJECT = 'sub_' + '9'.repeat(32);
  const TEST_SUBJECT = 'sub_' + '8'.repeat(32);
  await store.assign({ productId: PRODUCT, subjectId: AI_SUBJECT, role: ROLE_AI_CUSTOMER });
  await store.assign({ productId: PRODUCT, subjectId: TEST_SUBJECT, role: ROLE_TESTER });
  for (const why of ['ai_customer', 'tester']) {
    const actor2 = why === 'ai_customer' ? { productId: PRODUCT, subjectId: AI_SUBJECT } : { productId: PRODUCT, subjectId: TEST_SUBJECT };
    await assert.rejects(() => admin.assign({ actorPrincipal: actor2, targetSubjectId: MEMBER_SUBJECT }), (error) => error.status === 403 && error.code === 'admin_forbidden', why + ' 부여 거부');
    await assert.rejects(() => admin.revoke({ actorPrincipal: actor2, targetSubjectId: MEMBER_SUBJECT }), (error) => error.status === 403 && error.code === 'admin_forbidden', why + ' 회수 거부');
  }
  assert.equal(await admin.roleFor({ productId: PRODUCT, subjectId: MEMBER_SUBJECT }), null, '거부된 부여·회수는 저장소에 닿지 않는다');
  const stillAdmin = await admin.assign({ actorPrincipal: actor, targetSubjectId: MEMBER_SUBJECT });
  assert.equal(stillAdmin.assignment.role, ROLE_ADMIN, '관리자는 그대로 성공');
  await assert.rejects(() => admin.assign({ actorPrincipal: actor, targetSubjectId: 'usr_이메일주체' }), (error) => error.status === 400 && error.code === 'invalid_admin_subject');
  await assert.rejects(() => admin.assign({ actorPrincipal: actor, targetSubjectId: MEMBER_SUBJECT, role: 'OWNER' }), (error) => error.status === 400 && error.code === 'invalid_role');
});

test('운영센터 전체 숫자(#655 2차): 계정·트리·순간·공개·둘러보기를 서버가 세고 실제 사용자와 AI 테스터를 나눈다', async () => {
  const ADMIN2 = `sub_${'a'.repeat(32)}`;
  const REAL_ONE = `sub_${'1'.repeat(32)}`;
  const REAL_TWO = `sub_${'2'.repeat(32)}`;
  const AI_ONE = `sub_${'3'.repeat(32)}`;
  // #671: 레인 시험 계정 표식 tester — '실제 사용자' 숫자에서 갈라 센다.
  const TESTER_ONE = `sub_${'6'.repeat(32)}`;
  const sessions = new Map([
    ['sess_admin', { productId: PRODUCT, subjectId: ADMIN2, state: 'active', expiresAt: FUTURE }],
    ['sess_member', { productId: PRODUCT, subjectId: REAL_ONE, state: 'active', expiresAt: FUTURE }]
  ]);
  const roleStore = createModelAdminRoleStore();
  await roleStore.assign({ productId: PRODUCT, subjectId: ADMIN2, role: ROLE_ADMIN, grantedBy: null });
  await roleStore.assign({ productId: PRODUCT, subjectId: AI_ONE, role: ROLE_AI_CUSTOMER, grantedBy: null });
  await roleStore.assign({ productId: PRODUCT, subjectId: TESTER_ONE, role: ROLE_TESTER, grantedBy: null });
  // 공유 행은 창(7일) 밖인 10-01 에, 고객 글은 창 안인 11-18 에 쌓인다 — '새 계정' 판정을 가른다.
  const shareRepo = createMemoryShareRepo({ now: Date.UTC(2026, 9, 1) });
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  const made = build({ sessions, roleStore, shareRepo, visibilityRepo, statsNow: () => new Date('2026-11-20T00:00:00.000Z') });
  const repos = made;

  // createdAt 을 받아 문서 안 첫 기록 시각을 시험마다 다르게 둔다('새 계정' 판정 근거).
  const tree = (id, moments, createdAt = '2026-10-01T00:00:00.000Z') => ({
    id, subject: '윤슬', title: '나무 ' + id, coverMomentId: '', coverDesign: '', inbox: false,
    createdAt, updatedAt: createdAt,
    moments: moments.map((createdAt, index) => ({
      id: `${id}-m${index}`, parentId: null, links: [], title: '순간', note: '', emotion: '설렘',
      date: '2026-10-01', url: '', createdAt
    }))
  });
  const write = (subjectId, trees) => repos.writeDoc(subjectId, { version: 1, trees });

  // 로그인한 적 있는 계정 = 가입일(첫 로그인 시각)이 lovetree_account_emails.created_at 에 남는다.
  // 순간을 하나도 안 담은 NEW_EMPTY 도 로그인했으면 계정이고, 가입일이 창 안이라 '새 계정'이다.
  const NEW_EMPTY = `sub_${'5'.repeat(32)}`;
  const login = (subjectId, createdAt) => repos.accountRepo.upsertEmail({ productId: PRODUCT, subjectId, email: `${subjectId}@example.test`, at: createdAt });
  await login(ADMIN2, '2026-10-01T00:00:00.000Z');
  await login(REAL_ONE, '2026-10-01T00:00:00.000Z');
  await login(AI_ONE, '2026-10-04T00:00:00.000Z');
  await login(NEW_EMPTY, '2026-11-19T00:00:00.000Z');
  await login(`sub_${'4'.repeat(32)}`, '2026-10-05T00:00:00.000Z');

  // 실제 사용자 1: 트리 2(순간 3, 그중 1개가 창 안) + 자동 공개(순간 3) → 공개·둘러보기 1
  await write(REAL_ONE, [
    tree('ta', ['2026-11-18T10:00:00.000Z', '2026-10-01T00:00:00.000Z']),
    tree('tb', ['2026-10-02T00:00:00.000Z'])
  ]);
  await shareRepo.create({ productId: PRODUCT, subjectId: REAL_ONE, shareId: 'auto-' + 'a'.repeat(20), treeId: 'ta', entryMomentId: 'ta-m0', view: 'book', momentCount: 3 });
  await visibilityRepo.set({ productId: PRODUCT, subjectId: REAL_ONE, treeId: 'ta', visibility: 'public' });
  // 실제 사용자 2: 트리 1(순간 1), 공유 없음. 가입일이 창 안 → '새 계정'
  await login(REAL_TWO, '2026-11-18T00:00:00.000Z');
  await write(REAL_TWO, [tree('tc', ['2026-11-18T09:00:00.000Z'], '2026-11-18T09:00:00.000Z')]);
  // AI 테스터: 트리 1(순간 3) + 자동 공개 → 공개·둘러보기 1(AI 쪽 숫자도 따로 센다)
  await write(AI_ONE, [tree('td', ['2026-10-04T00:00:00.000Z', '2026-10-05T00:00:00.000Z', '2026-10-06T00:00:00.000Z'])]);
  await shareRepo.create({ productId: PRODUCT, subjectId: AI_ONE, shareId: 'auto-' + 'b'.repeat(20), treeId: 'td', entryMomentId: 'td-m0', view: 'book', momentCount: 3 });
  await visibilityRepo.set({ productId: PRODUCT, subjectId: AI_ONE, treeId: 'td', visibility: 'public' });
  // 시험 계정: 로그인(가입일 창 밖) + 트리 1(순간 2) → 계정·트리·순간에서 '시험 계정'으로 간다.
  await login(TESTER_ONE, '2026-10-03T00:00:00.000Z');
  await write(TESTER_ONE, [tree('tf', ['2026-10-09T00:00:00.000Z', '2026-10-10T00:00:00.000Z'])]);
  // 비공개 트리는 공개·둘러보기에서 빠진다(활성 공유 행이 있어도).
  await write(`sub_${'4'.repeat(32)}`, [tree('te', ['2026-10-06T00:00:00.000Z', '2026-10-07T00:00:00.000Z', '2026-10-08T00:00:00.000Z'])]);
  await shareRepo.create({ productId: PRODUCT, subjectId: `sub_${'4'.repeat(32)}`, shareId: 'auto-' + 'c'.repeat(20), treeId: 'te', entryMomentId: 'te-m0', view: 'book', momentCount: 3 });
  await visibilityRepo.set({ productId: PRODUCT, subjectId: `sub_${'4'.repeat(32)}`, treeId: 'te', visibility: 'public' });
  await visibilityRepo.set({ productId: PRODUCT, subjectId: `sub_${'4'.repeat(32)}`, treeId: 'te', visibility: 'private' });

  const response = await made.handle({ method: 'GET', path: '/api/admin/stats', ...made.as('sess_admin') });
  assert.equal(response.status, 200);
  assert.equal(response.body.ok, true);
  const stats = response.body.stats;
  // 계정 7(실제 5 · AI 1 · 시험 1) — 로그인한 적 있는 계정을 센다(문서를 하나도 안 쓴 NEW_EMPTY 포함).
  // 새 계정은 가입일(첫 로그인 시각)이 창(11-13 이후) 안인 실제 사용자 2(REAL_TWO·NEW_EMPTY).
  assert.deepEqual(stats.accounts, { total: 7, real: 5, aiTester: 1, tester: 1, new: { total: 2, real: 2, aiTester: 0, tester: 0 } });
  // 트리 6(실제 4 · AI 1 · 시험 1). 공개 2(실제 1 · AI 1) — 비공개 트리는 빠진다.
  // #743: 트리 계열 카드에 펼침 내역용 제목 목록(카드마다 최대 20)이 함께 온다 — 제목만 싣는다.
  const treeTitles = ['나무 ta', '나무 tb', '나무 tc', '나무 td', '나무 te', '나무 tf'];
  const publicTitles = ['나무 ta', '나무 td'];
  assert.deepEqual(stats.trees, {
    total: 6, real: 4, aiTester: 1, tester: 1, titles: treeTitles,
    public: { total: 2, real: 1, aiTester: 1, tester: 0, titles: publicTitles },
    featured: { total: 2, real: 1, aiTester: 1, tester: 0, titles: publicTitles }
  });
  // 순간 12(실제 7 · AI 3 · 시험 2), 그중 창 안은 실제 2개(사용자 1의 새 순간 + 사용자 2의 첫 순간).
  assert.deepEqual(stats.moments, { total: 12, real: 7, aiTester: 3, tester: 2, new: { total: 2, real: 2, aiTester: 0, tester: 0 } });
  assert.equal(stats.window.days, 7);
  assert.equal(stats.window.since, '2026-11-13T00:00:00.000Z');
  assert.equal(response.headers['cache-control'], 'private, no-store');

  // 개인정보는 싣지 않는다 — 개인정보 칸도, subject·이메일 글자도 응답에 없다.
  const text = JSON.stringify(response.body);
  // #743: 트리 제목 목록은 실리지만(운영자가 내역을 펼쳐 보는 자리) subject·이메일은 여전히 실리지 않는다.
  assert.ok(text.includes('나무 ta'), '트리 제목은 카드 펼침 내역에 쓰인다');
  for (const word of ['sub_', '@', 'email', 'name', 'subject', 'subjectId', 'tester_sub', 'role']) assert.ok(!text.includes(word), `응답에 ${word} 가 실렸다`);
  assert.ok(text.includes('"tester":1'), '시험 계정 숫자는 응답에 있다(운영센터 전용)');
  const keys = new Set(Object.keys(stats));
  assert.deepEqual([...keys].sort(), ['accounts', 'checkedAt', 'moments', 'trees', 'usage', 'window']);

  // 관리자가 아니면 403, 로그인 확인이 없으면 401, GET 이 아니면 405.
  const refused = await made.handle({ method: 'GET', path: '/api/admin/stats', ...made.as('sess_member') });
  assert.equal(refused.status, 403);
  assert.equal(refused.body.error.code, 'admin_forbidden');
  const anonymous = await made.handle({ method: 'GET', path: '/api/admin/stats' });
  assert.equal(anonymous.status, 401);
  const wrongMethod = await made.handle({ method: 'POST', path: '/api/admin/stats', ...made.as('sess_admin') });
  assert.equal(wrongMethod.status, 405);
});

test('운영센터 전체 숫자: 집계 저장소가 망가지면 503으로 닫고 숫자를 지어내지 않는다', async () => {
  const sessions = new Map([['sess_admin', { productId: PRODUCT, subjectId: ADMIN_SUBJECT, state: 'active', expiresAt: FUTURE }]]);
  const roleStore = createModelAdminRoleStore();
  await roleStore.assign({ productId: PRODUCT, subjectId: ADMIN_SUBJECT, role: ROLE_ADMIN, grantedBy: null });
  const made = build({ sessions, roleStore, shareRepo: createMemoryShareRepo() });
  const broken = createAdminStatsService({ repo: { async aggregate() { throw new Error('집계 실패'); } }, productId: PRODUCT });
  await assert.rejects(() => broken.stats(), (error) => error.status === 503 && error.code === 'admin_stats_unavailable');

  // 핸들러에도 같은 서비스가 물려 있을 때 503 본문이 나간다.
  const handle = made.handleWithStats(broken);
  const response = await handle({ method: 'GET', path: '/api/admin/stats', ...made.as('sess_admin') });
  assert.equal(response.status, 503);
  assert.equal(response.body.error.code, 'admin_stats_unavailable');
});

test('#2407 사용량 필드: 접속자·탈퇴 나눔과 유튜브 usage()/quota() 읽기를 그대로 싣는다', async () => {
  const repo = {
    async aggregate() {
      return {
        accountsReal: 1, treesReal: 1, momentsReal: 1,
        activeToday: 4, activeWindow: 9, withdrawalsRequested: 2, withdrawalsCompleted: 1
      };
    }
  };
  const youtubeClient = {
    usage: () => ({ date: '2026-12-09', totalUnits: 4500, blocked: false, resetsAt: '2026-12-10T08:00:00.000Z', kinds: { videos: { requests: 10, calls: 2, units: 2, cacheHits: 8 }, playlistItems: { requests: 3, calls: 3, units: 3, cacheHits: 0 }, commentThreads: { requests: 0, calls: 0, units: 0, cacheHits: 0 } } }),
    quota: () => ({ date: '2026-12-09', used: 4500, cap: 9000, remaining: 4500, blocked: false, resetsAt: '2026-12-10T08:00:00.000Z' })
  };
  const service = createAdminStatsService({ repo, productId: PRODUCT, youtubeClient });
  const stats = await service.stats();
  assert.equal(stats.usage.activeToday, 4);
  assert.equal(stats.usage.activeWindow, 9);
  assert.deepEqual(stats.usage.withdrawals, { requested: 2, completed: 1 });
  assert.equal(stats.usage.youtube.totalUnits, 4500);
  assert.equal(stats.usage.youtube.cap, 9000, '상한은 호출부가 돌려준 값');
  assert.equal(stats.usage.youtube.kinds.videos.units, 2);
  // 호출부가 없으면 지어내지 않고 null로 둔다.
  const without = await createAdminStatsService({ repo, productId: PRODUCT }).stats();
  assert.equal(without.usage.youtube, null);
});

// #2407 1단계: GET /api/admin/usage 서비스 — 지금 있는 값만 싣고 없는 항목은 null+reason으로 둔다(새 표·마이그레이션 없음).
test('#2407 사용량 서비스: 유튜브·회원(한국 오늘)·접속자·AI 자동검토를 싣고 검색·도우미는 not_tracked다', async () => {
  const nowDate = new Date('2026-12-10T02:00:00.000Z'); // 한국 12월 10일 11:00
  const range = aiModerationDayRange(nowDate);
  const aggregateCalls = [];
  const repo = {
    async aggregate({ since }) {
      aggregateCalls.push(since);
      if (since === '1970-01-01T00:00:00.000Z') {
        return { accountsReal: 10, accountsAi: 2, accountsTester: 1, accountsNewReal: 13, accountsNewAi: 2, accountsNewTester: 1, activeToday: 5 };
      }
      return { accountsReal: 10, accountsAi: 2, accountsTester: 1, accountsNewReal: 3, accountsNewAi: 1, accountsNewTester: 0, activeToday: 5 };
    }
  };
  const youtubeClient = {
    usage: () => ({ date: '2026-12-09', totalUnits: 4500, blocked: false, resetsAt: '2026-12-10T08:00:00.000Z', kinds: { videos: { requests: 10, calls: 2, units: 2, cacheHits: 8 }, playlistItems: { requests: 3, calls: 3, units: 3, cacheHits: 0 }, commentThreads: { requests: 0, calls: 0, units: 0, cacheHits: 0 } } }),
    quota: () => ({ date: '2026-12-09', used: 4500, cap: 9000, remaining: 4500, blocked: false, resetsAt: '2026-12-10T08:00:00.000Z' })
  };
  const countArgs = [];
  const communityRepo = {
    async countAiModerationAttempts(args) { countArgs.push(args); return 7; }
  };
  const service = createAdminUsageService({ repo, productId: PRODUCT, now: () => nowDate, youtubeClient, communityRepo, aiModerationLimit: 100 });
  const usage = await service.usage();
  assert.equal(usage.members.total, 13, '전체 회원은 계정 합(실제+AI+시험)');
  assert.equal(usage.members.today, 4, '오늘 가입은 한국 날짜 자정 이후 새 계정 합');
  assert.deepEqual(aggregateCalls, ['1970-01-01T00:00:00.000Z', range.dayStart], '오늘 집계의 since는 한국 자정');
  assert.equal(usage.visitors.today, 5, '접속자는 이미 세는 activeToday를 그대로 쓴다');
  assert.deepEqual(usage.searches, { today: null, reason: 'not_tracked', emptyToday: null });
  assert.deepEqual(usage.ai.assist, { today: null, reason: 'not_tracked' });
  assert.deepEqual(usage.ai.autoModeration, { today: 7, limit: 100 });
  assert.deepEqual(countArgs, [{ productId: PRODUCT, actorSubjectId: AI_MODERATION_ACTOR, dayStart: range.dayStart, dayEnd: range.dayEnd }]);
  assert.equal(usage.youtube.totalUnits, 4500);
  assert.equal(usage.youtube.cap, 9000);
  assert.equal(usage.youtube.resetsAt, '2026-12-10T08:00:00.000Z');
  const text = JSON.stringify(usage);
  for (const word of ['@', 'sub_', 'email', 'subjectId']) assert.ok(!text.includes(word), `응답에 ${word} 가 실렸다`);
});

test('#2407 사용량 서비스: 자동검토 카운터가 없거나 실패하면 오늘 횟수만 null+reason이고 나머지는 선다', async () => {
  const repo = { async aggregate() { return { accountsReal: 1, accountsAi: 0, accountsTester: 0, accountsNewReal: 1, accountsNewAi: 0, accountsNewTester: 0, activeToday: 1 }; } };
  const missing = await createAdminUsageService({ repo, productId: PRODUCT, aiModerationLimit: 100 }).usage();
  assert.deepEqual(missing.ai.autoModeration, { today: null, limit: 100, reason: 'unavailable' });
  assert.equal(missing.members.total, 1);
  const broken = await createAdminUsageService({
    repo, productId: PRODUCT, aiModerationLimit: 100,
    communityRepo: { async countAiModerationAttempts() { throw new Error('집계 실패'); } }
  }).usage();
  assert.deepEqual(broken.ai.autoModeration, { today: null, limit: 100, reason: 'unavailable' });
  await assert.rejects(
    () => createAdminUsageService({ repo: { async aggregate() { throw new Error('집계 실패'); } }, productId: PRODUCT }).usage(),
    (error) => error.status === 503 && error.code === 'admin_usage_unavailable'
  );
});

test('#2407 자동검토 오늘 횟수: 메모리 저장소 카운터가 그날 예약 행만 센다', async () => {
  const repo = createMemoryCommunityRepo({ now: () => '2026-12-10T02:00:00.000Z' });
  const { dayStart, dayEnd } = aiModerationDayRange(new Date('2026-12-10T02:00:00.000Z'));
  const judging = JSON.stringify({ source: 'ai_auto', state: 'judging', verdict: 'unavailable' });
  await repo.reserveAiModerationAttempt({ productId: PRODUCT, targetType: 'share', targetId: 's1', actorSubjectId: AI_MODERATION_ACTOR, reason: judging, dayStart, dayEnd, dailyLimit: 100 });
  await repo.reserveAiModerationAttempt({ productId: PRODUCT, targetType: 'moment', targetId: 'm1', actorSubjectId: AI_MODERATION_ACTOR, reason: judging, dayStart, dayEnd, dailyLimit: 100 });
  await repo.recordAiModerationAudit({ productId: PRODUCT, targetType: 'share', targetId: 's2', action: 'dismissed', actorSubjectId: AI_MODERATION_ACTOR, reason: JSON.stringify({ source: 'ai_auto', state: 'done' }) });
  await repo.recordAiModerationAudit({ productId: PRODUCT, targetType: 'share', targetId: 's3', action: 'dismissed', actorSubjectId: '사람', reason: judging });
  assert.equal(await repo.countAiModerationAttempts({ productId: PRODUCT, actorSubjectId: AI_MODERATION_ACTOR, dayStart, dayEnd }), 2);
});

test('#2407 GET /api/admin/usage: 관리자·키 세션은 200, 일반 사용자는 403, 미인증은 401, POST는 405', async () => {
  const sessions = new Map([
    ['sess_admin', { productId: PRODUCT, subjectId: ADMIN_SUBJECT, state: 'active', expiresAt: FUTURE }],
    ['sess_key', { productId: PRODUCT, subjectId: ADMIN_SUBJECT, state: 'active', expiresAt: FUTURE, personaKeyId: 'pk_readonly' }],
    ['sess_member', { productId: PRODUCT, subjectId: MEMBER_SUBJECT, state: 'active', expiresAt: FUTURE }]
  ]);
  const repo = { async aggregate() { return { accountsReal: 2, accountsAi: 0, accountsTester: 0, accountsNewReal: 1, accountsNewAi: 0, accountsNewTester: 0, activeToday: 2 }; } };
  const usageService = createAdminUsageService({ repo, productId: PRODUCT, aiModerationLimit: 100 });
  const made = build({ sessions, usageService });
  await made.roleStore.assign({ productId: PRODUCT, subjectId: ADMIN_SUBJECT, role: ROLE_ADMIN, grantedBy: null });

  for (const label of ['sess_admin', 'sess_key']) {
    const response = await made.handle({ method: 'GET', path: '/api/admin/usage', ...made.as(label) });
    assert.equal(response.status, 200, label);
    assert.equal(response.body.ok, true);
    assert.equal(response.body.usage.members.total, 2);
    assert.deepEqual(response.body.usage.searches, { today: null, reason: 'not_tracked', emptyToday: null });
    const text = JSON.stringify(response.body);
    assert.ok(!text.includes('@') && !text.includes(ADMIN_SUBJECT), '개인정보가 응답에 실렸다');
  }
  const refused = await made.handle({ method: 'GET', path: '/api/admin/usage', ...made.as('sess_member') });
  assert.equal(refused.status, 403);
  assert.equal(refused.body.error.code, 'admin_forbidden');
  const anonymous = await made.handle({ method: 'GET', path: '/api/admin/usage' });
  assert.equal(anonymous.status, 401);
  const wrongMethod = await made.handle({ method: 'POST', path: '/api/admin/usage', ...made.as('sess_admin') });
  assert.equal(wrongMethod.status, 405);
});

test('시험 계정 부여 도구(#671): 이메일 목록을 다듬고, tester 만 받고, 이메일·subject 를 출력하지 않는다', () => {
  // 목록: 주석·빈 줄·중복(대소문자 무시)을 걷어낸다.
  assert.deepEqual(emailList(['# 레인 시험 계정', '', 'A@Example.test', 'a@example.test', '  b@example.test  '].join(String.fromCharCode(10))), ['A@Example.test', 'b@example.test']);
  // 기본 역할은 tester, --revoke 로 해제, 모르는 역할·인자·빈 목록은 거부.
  assert.equal(parseRoleArgs(['--emails', '/tmp/l.txt']).role, ROLE_TESTER);
  assert.equal(parseRoleArgs(['--email', 'a@b.test', '--revoke']).revoke, true);
  assert.equal(parseRoleArgs(['--email', 'a@b.test', '--role', ROLE_AI_CUSTOMER]).role, ROLE_AI_CUSTOMER);
  assert.throws(() => parseRoleArgs(['--email', 'a@b.test', '--role', 'OWNER']), /역할/);
  assert.throws(() => parseRoleArgs(['--emails']), /모르는 인자|이메일/);
  assert.throws(() => parseRoleArgs([]), /이메일/);
  assert.throws(() => parseRoleArgs(['--email', 'a@b.test', '--surprise']), /모르는 인자/);
  // 출력은 마스크뿐 — 이메일도 subject 도 그대로 나가지 않는다.
  const masked = mask('charlie@example.test');
  assert.match(masked, /^[0-9a-f]{8}$/);
  assert.ok(!masked.includes('charlie'));
  assert.notEqual(mask('a@b.test'), mask('b@b.test'));
});

test('#936: AI 명예회원 배지 비트는 역할 하나에서만 정한다', async () => {
  assert.equal(isAiTesterRole(ROLE_AI_CUSTOMER), true);
  assert.equal(isAiTesterRole(ROLE_TESTER), false);
  assert.equal(isAiTesterRole(ROLE_ADMIN), false);
  assert.equal(isAiTesterRole(null), false);
  const admin = { roleFor: async ({ subjectId }) => subjectId === 'ai' ? ROLE_AI_CUSTOMER : subjectId === 'bad' ? (() => { throw new Error('store'); })() : null };
  const lookup = ({ subjectId, admin: a = admin }) => aiTesterFor({ admin: a, productId: 'p', subjectId });
  assert.equal(await lookup({ subjectId: 'ai' }), true, 'AI 고객은 배지 1');
  assert.equal(await lookup({ subjectId: 'normal' }), false, '일반 계정은 배지 0');
  assert.equal(await lookup({ subjectId: 'bad' }), false, '역할 조회 실패도 같은 값(false)');
  assert.equal(await lookup({ subjectId: 'ai', admin: null }), false, '역할 저장소가 없어도 같은 값(false)');
});

// #2407 2단계: 세기 합산과 한국 자정 경계. 모르는 metric과 0 이하 개수는 버린다.
test('#2407 2단계 세기: 늘리기 합산과 한국 자정 경계', async () => {
  assert.equal(kstDay(new Date('2026-12-09T14:59:59.000Z')), '2026-12-09', '한국 23:59:59는 그날');
  assert.equal(kstDay(new Date('2026-12-09T15:00:00.000Z')), '2026-12-10', '한국 00:00:00부터 다음 날');
  const repo = createMemoryUsageDailyRepo();
  const counter = createUsageCounter({ repo, productId: PRODUCT });
  counter.record('view_tree', 2, new Date('2026-12-09T14:59:59.000Z'));
  counter.record('view_tree', 3, new Date('2026-12-09T15:00:00.000Z'));
  counter.record('view_tree', 1, new Date('2026-12-09T15:00:01.000Z'));
  counter.record('bogus_metric', 5, new Date('2026-12-09T15:00:01.000Z'));
  counter.record('view_tree', 0, new Date('2026-12-09T15:00:01.000Z'));
  counter.recordViews({ view_book: 2, ai_assist: 9, view_shelf: -1 }, new Date('2026-12-10T00:00:00.000Z'));
  await counter.flush();
  assert.deepEqual(await repo.dailySeries({ productId: PRODUCT, fromDay: '2026-12-09', toDay: '2026-12-10' }), [
    { day: '2026-12-09', metric: 'view_tree', count: 2 },
    { day: '2026-12-10', metric: 'view_book', count: 2 },
    { day: '2026-12-10', metric: 'view_tree', count: 4 }
  ]);
  // 개인정보 칸 없음: 행은 날짜·종류·합계만 둔다.
  for (const key of repo.rows.keys()) {
    const parts = key.split('\0');
    assert.equal(parts.length, 3, '행 키는 제품·날짜·종류뿐이다');
    assert.ok(!key.includes('@') && !key.includes('sub_'), '행에 개인 식별자가 실렸다');
  }
});

// #2407 2단계: 서비스가 날짜별 합계를 채운다 — 1단계의 not_tracked 자리에 오늘 값과 7일 배열이 오른다.
test('#2407 2단계 사용량 서비스: 오늘 값과 7일 배열을 채운다', async () => {
  const nowDate = new Date('2026-12-10T02:00:00.000Z'); // 한국 12월 10일 11:00
  const repo = { async aggregate() { return { accountsReal: 1, accountsAi: 0, accountsTester: 0, accountsNewReal: 1, accountsNewAi: 0, accountsNewTester: 0, activeToday: 1 }; } };
  const usageRepo = createMemoryUsageDailyRepo();
  const counter = createUsageCounter({ repo: usageRepo, productId: PRODUCT });
  counter.record('explore_search', 4, new Date('2026-12-10T00:00:00.000Z'));
  counter.record('ai_assist', 2, new Date('2026-12-10T00:00:00.000Z'));
  counter.record('view_tree', 3, new Date('2026-12-08T00:00:00.000Z'));
  await counter.flush();
  const service = createAdminUsageService({ repo, productId: PRODUCT, now: () => nowDate, usageRepo });
  const usage = await service.usage({ days: 7 });
  assert.deepEqual(usage.searches, { today: 4, emptyToday: 0 });
  assert.deepEqual(usage.ai.assist, { today: 2 });
  assert.equal(usage.daily.days, 7);
  assert.equal(usage.daily.fromDay, '2026-12-04');
  assert.equal(usage.daily.toDay, '2026-12-10');
  assert.equal(usage.daily.byMetric.view_tree.length, 7);
  assert.deepEqual(usage.daily.byMetric.view_tree.at(-3), { day: '2026-12-08', count: 3 });
  assert.deepEqual(usage.daily.byMetric.moment_add.at(-1), { day: '2026-12-10', count: 0 });
  const text = JSON.stringify(usage);
  for (const word of ['@', 'sub_', 'email', 'subjectId']) assert.ok(!text.includes(word), `응답에 ${word} 가 실렸다`);
  // 저장소가 없으면 1단계 그대로 not_tracked다.
  const without = await createAdminUsageService({ repo, productId: PRODUCT, now: () => nowDate }).usage({ days: 7 });
  assert.deepEqual(without.searches, { today: null, reason: 'not_tracked', emptyToday: null });
});

// #2407 3단계: 사람 일별(가입·탈퇴 신청·완료)은 기존 누적 집계를 날짜 경계로 차감하고,
// 파생이 실패하면 0으로 지어내지 않고 빈 배열로 둔다. 유튜브 상한과 검색 결과 없음 오늘도 함께 온다.
test('#2407 3단계 사용량 서비스: 사람 일별 차감·유튜브 상한·검색 결과 없음 오늘', async () => {
  const nowDate = new Date('2026-12-10T02:00:00.000Z'); // 한국 12월 10일 11:00
  const kstStart = (day) => new Date(Date.parse(`${day}T00:00:00+09:00`)).toISOString();
  // 경계별 누적 합(since 이후). 일별 값은 이웃 경계 차이다.
  const cumulative = {
    '2026-12-04': { signup: 10, requested: 5, completed: 3 },
    '2026-12-05': { signup: 9, requested: 5, completed: 3 },
    '2026-12-06': { signup: 9, requested: 4, completed: 3 },
    '2026-12-07': { signup: 6, requested: 4, completed: 2 },
    '2026-12-08': { signup: 6, requested: 2, completed: 2 },
    '2026-12-09': { signup: 4, requested: 2, completed: 1 },
    '2026-12-10': { signup: 2, requested: 1, completed: 1 },
    '2026-12-11': { signup: 0, requested: 0, completed: 0 }
  };
  const repo = {
    async aggregate({ since }) {
      if (since === '1970-01-01T00:00:00.000Z') {
        return { accountsReal: 20, accountsAi: 0, accountsTester: 0, accountsNewReal: 10, accountsNewAi: 0, accountsNewTester: 0, activeToday: 3 };
      }
      const day = Object.keys(cumulative).find((d) => kstStart(d) === since);
      const sums = cumulative[day];
      assert.ok(sums, `경계 ${since}는 시험이 아는 날짜여야 한다`);
      return {
        accountsReal: 1, accountsAi: 0, accountsTester: 0,
        accountsNewReal: sums.signup, accountsNewAi: 0, accountsNewTester: 0,
        withdrawalsRequested: sums.requested, withdrawalsCompleted: sums.completed, activeToday: 3
      };
    }
  };
  const youtubeClient = {
    usage: () => ({ date: '2026-12-10', totalUnits: 6000, blocked: false, resetsAt: '2026-12-11T08:00:00.000Z', kinds: {} }),
    quota: () => ({ date: '2026-12-10', used: 6000, cap: 9000, remaining: 3000, blocked: false, resetsAt: '2026-12-11T08:00:00.000Z' })
  };
  const usageRepo = createMemoryUsageDailyRepo();
  const counter = createUsageCounter({ repo: usageRepo, productId: PRODUCT });
  counter.record('explore_search', 4, nowDate);
  counter.record('explore_search_empty', 1, nowDate);
  counter.record('youtube_units', 6000, nowDate);
  await counter.flush();
  const service = createAdminUsageService({ repo, productId: PRODUCT, now: () => nowDate, usageRepo, youtubeClient });
  const usage = await service.usage({ days: 7 });
  const countsOf = (metric) => usage.daily.byMetric[metric].map((entry) => entry.count);
  assert.deepEqual(countsOf('member_signup'), [1, 0, 3, 0, 2, 2, 2], '가입 일별은 누적 차감이다');
  assert.deepEqual(countsOf('withdrawal_requested'), [0, 1, 0, 2, 0, 1, 1], '탈퇴 신청 일별');
  assert.deepEqual(countsOf('withdrawal_completed'), [0, 0, 1, 0, 1, 0, 1], '탈퇴 완료 일별');
  assert.equal(usage.daily.youtubeCap, 9000, '경고 기준 상한이 함께 온다');
  assert.deepEqual(usage.searches, { today: 4, emptyToday: 1 }, '검색 결과 없음 오늘 횟수가 함께 온다');
  // 파생 실패: 경계 집계가 던지면 사람 묶음만 비우고 나머지 표는 선다(0으로 지어내지 않는다).
  const brokenRepo = {
    async aggregate({ since }) {
      if (since === '1970-01-01T00:00:00.000Z' || since === kstStart('2026-12-10')) {
        return { accountsReal: 1, accountsAi: 0, accountsTester: 0, accountsNewReal: 1, accountsNewAi: 0, accountsNewTester: 0, activeToday: 1 };
      }
      throw new Error('경계 집계 실패');
    }
  };
  const broken = await createAdminUsageService({ repo: brokenRepo, productId: PRODUCT, now: () => nowDate, usageRepo }).usage({ days: 7 });
  assert.deepEqual(broken.daily.byMetric.member_signup, [], '파생 실패 시 빈 배열로 둔다');
  assert.equal(broken.daily.byMetric.view_tree.length, 7, '나머지 표는 그대로 선다');
});

// #2407 3단계: 세기 내보내기가 망가져도 세는 쪽(record)은 던지지 않는다 — 기능 흐름을 막지 않는다.
test('#2407 3단계 세기 실패 격리: 저장소가 실패해도 record는 던지지 않는다', async () => {
  const counter = createUsageCounter({
    repo: { async incrementDaily() { throw new Error('db down'); } },
    productId: PRODUCT
  });
  assert.equal(counter.record('visitors', 1, new Date('2026-12-10T00:00:00.000Z')), 1);
  assert.equal(counter.record('youtube_units', 1, new Date('2026-12-10T00:00:00.000Z')), 1);
  await assert.rejects(() => counter.flush(), /db down/, '내보내기 실패는 호출한 쪽에서만 보인다');
});

// #2407 2단계 권한: 1단계와 같은 관리자 게이트를 쓴다(새 키·헤더 없음). 보기 전용 관리자 키(키 세션)는 days=7 200,
// 일반 회원은 403. days를 붙여도 유튜브 사용량 값이 응답에 남는다. 화면 열기 받기는 합계만 센다.
test('#2407 2단계 HTTP: 보기 전용 관리자 키 days=7 200·일반 회원 403·유튜브 값 유지·화면 열기 받기', async () => {
  const sessions = new Map([
    ['sess_admin', { productId: PRODUCT, subjectId: ADMIN_SUBJECT, state: 'active', expiresAt: FUTURE }],
    ['sess_key', { productId: PRODUCT, subjectId: ADMIN_SUBJECT, state: 'active', expiresAt: FUTURE, personaKeyId: 'pk_readonly' }],
    ['sess_member', { productId: PRODUCT, subjectId: MEMBER_SUBJECT, state: 'active', expiresAt: FUTURE }]
  ]);
  const roleStore = createModelAdminRoleStore();
  const admin = createAdminRoleService({ store: roleStore, productId: PRODUCT });
  await roleStore.assign({ productId: PRODUCT, subjectId: ADMIN_SUBJECT, role: ROLE_ADMIN, grantedBy: null });
  const statsRepoFake = { async aggregate() { return { accountsReal: 2, accountsAi: 0, accountsTester: 0, accountsNewReal: 1, accountsNewAi: 0, accountsNewTester: 0, activeToday: 2 }; } };
  const youtubeClient = {
    usage: () => ({ date: '2026-12-10', totalUnits: 4321, blocked: false, resetsAt: '2026-12-10T08:00:00.000Z', kinds: { videos: { requests: 5, calls: 4, units: 4, cacheHits: 1 } } }),
    quota: () => ({ cap: 9000, remaining: 4679, blocked: false })
  };
  const usageRepo = createMemoryUsageDailyRepo();
  const counter = createUsageCounter({ repo: usageRepo, productId: PRODUCT });
  const usageService = createAdminUsageService({ repo: statsRepoFake, productId: PRODUCT, usageRepo, youtubeClient });
  const handle = createApiHandler({
    authenticate: fakeAuthenticate(sessions),
    service: createWorkspaceService({ repo: createMemoryWorkspaceRepo(), productId: PRODUCT }),
    productId: PRODUCT, admin, adminUsage: usageService, usageCounter: counter
  });
  const as = (label) => ({ headers: { cookie: `lt_test_auth=${label}` } });

  const byKey = await handle({ method: 'GET', path: '/api/admin/usage', query: new URLSearchParams('days=7'), ...as('sess_key') });
  assert.equal(byKey.status, 200, '보기 전용 관리자 키는 관리자 게이트를 지나 7일 표를 읽는다');
  assert.equal(byKey.body.usage.daily.days, 7);
  assert.equal(byKey.body.usage.daily.byMetric.view_tree.length, 7);
  assert.equal(byKey.body.usage.youtube.totalUnits, 4321, 'days를 붙여도 유튜브 사용량이 남는다');
  assert.equal(byKey.body.usage.youtube.cap, 9000);
  assert.equal(byKey.body.usage.youtube.remaining, 4679);
  assert.equal(byKey.body.usage.youtube.kinds.videos.units, 4);

  const byAdmin30 = await handle({ method: 'GET', path: '/api/admin/usage', query: new URLSearchParams('days=30'), ...as('sess_admin') });
  assert.equal(byAdmin30.status, 200);
  assert.equal(byAdmin30.body.usage.daily.days, 30);
  assert.equal(byAdmin30.body.usage.youtube.totalUnits, 4321);
  const plain = await handle({ method: 'GET', path: '/api/admin/usage', ...as('sess_admin') });
  assert.equal(plain.body.usage.daily, undefined, 'days가 없으면 1단계 모양 그대로다');
  assert.equal(plain.body.usage.youtube.totalUnits, 4321);

  const member = await handle({ method: 'GET', path: '/api/admin/usage', query: new URLSearchParams('days=7'), ...as('sess_member') });
  assert.equal(member.status, 403, '일반 회원은 사용량을 못 본다');
  assert.equal(member.body.error.code, 'admin_forbidden');
  const anonymous = await handle({ method: 'GET', path: '/api/admin/usage', query: new URLSearchParams('days=7') });
  assert.equal(anonymous.status, 401, '세션이 없으면 읽지 못한다');
  const adminPost = await handle({ method: 'POST', path: '/api/admin/usage', ...as('sess_admin'), body: '{}' });
  assert.equal(adminPost.status, 405, '사용량은 GET만 연다');
  const anonymousViews = await handle({ method: 'POST', path: '/api/usage/views', body: JSON.stringify({ views: { view_tree: 5 } }) });
  assert.equal(anonymousViews.status, 401, '세션 없으면 화면 열기를 세지 않는다');
  const text = JSON.stringify(byKey.body);
  assert.ok(!text.includes('@') && !text.includes(ADMIN_SUBJECT), '개인정보가 응답에 실렸다');

  const views = await handle({ method: 'POST', path: '/api/usage/views', ...as('sess_member'), body: JSON.stringify({ views: { view_tree: 2, view_book: 1, ai_assist: 9 } }) });
  assert.equal(views.status, 200);
  assert.deepEqual(views.body.recorded, { view_tree: 2, view_book: 1 });
  await counter.flush();
  const today = kstDay(new Date());
  assert.deepEqual(
    (await usageRepo.dailySeries({ productId: PRODUCT, fromDay: today, toDay: today })).sort((a, b) => a.metric.localeCompare(b.metric)),
    [{ day: today, metric: 'view_book', count: 1 }, { day: today, metric: 'view_tree', count: 2 }]
  );
  const viewsGet = await handle({ method: 'GET', path: '/api/usage/views', ...as('sess_member') });
  assert.equal(viewsGet.status, 405);
});

// 보안 점검 2026-12-18: 화면 열기 기록(POST /api/usage/views)도 계정별 한도를 건다.
test('보안 점검 2026-12-18: 화면 열기 기록 쓰기에 계정별 한도를 걸고 다른 계정과 섞지 않는다', async () => {
  const limiter = createRateLimiter({now: () => 1000});
  const limit = REQUEST_RATE_LIMITS.selfWrite.account[0].limit;
  const otherSubject = `sub_${'c'.repeat(32)}`;
  const sessions = new Map([
    ['sess_member', {productId: PRODUCT, subjectId: MEMBER_SUBJECT, state: 'active', expiresAt: FUTURE}],
    ['sess_other', {productId: PRODUCT, subjectId: otherSubject, state: 'active', expiresAt: FUTURE}]
  ]);
  const counter = createUsageCounter({repo: createMemoryUsageDailyRepo(), productId: PRODUCT});
  const handle = createApiHandler({
    authenticate: fakeAuthenticate(sessions),
    service: createWorkspaceService({repo: createMemoryWorkspaceRepo(), productId: PRODUCT}),
    productId: PRODUCT, usageCounter: counter, rateLimiter: limiter
  });
  const views = (session) => handle({method: 'POST', path: '/api/usage/views', headers: {cookie: `lt_test_auth=${session}`}, body: JSON.stringify({views: {view_tree: 1}})});
  for (let i = 0; i < limit; i += 1) {
    assert.equal((await views('sess_member')).status, 200, `view ${i}`);
  }
  const blocked = await views('sess_member');
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'rate_limited');
  assert.ok(Number(blocked.headers['retry-after']) >= 1);
  assert.equal((await views('sess_other')).status, 200, '다른 계정은 섞이지 않는다');
});
