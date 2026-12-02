// #1917 46번 — 운영센터 권한 경계(역할 × 할 수 있는 일)와 글 목록 이어서 읽기.
// 실제 서버 처리기(http·feedback·notice·admin-customers)를 메모리 저장소 위에 올려 쓴다. 운영 주소·운영 DB에는 닿지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApiHandler } from '../server/http.js';
import { createFeedbackService, createFeedbackHandler } from '../server/feedback-service.js';
import { createNoticeService, createNoticeHandler } from '../server/notice-service.js';
import { createAdminCustomersService, createAdminCustomersHandler } from '../server/admin-customers.js';
import { createAdminRoleService } from '../server/admin-roles.js';
import { createModelAdminRoleStore } from '../server/testing/model-admin-role-store.js';
import { createMemoryFeedbackRepo } from '../server/testing/memory-feedback-repo.js';
import { ApiError } from '../server/errors.js';

const PRODUCT = 'lovetree-4-0';
const SUBJECT = { admin: 'sub_' + 'a'.repeat(32), member: 'sub_' + 'b'.repeat(32), tester: 'sub_' + 'c'.repeat(32), ai: 'sub_' + 'd'.repeat(32) };
const KEY = { admin: 'k_admin', member: 'k_member', tester: 'k_tester', ai: 'k_ai' };
const ROLE_OF = { admin: 'admin', tester: 'tester', ai: 'ai_customer' };

async function build() {
  const sessions = new Map(Object.entries(KEY).map(([who, key]) => [key, { productId: PRODUCT, subjectId: SUBJECT[who], state: 'active', expiresAt: '2999-01-01T00:00:00.000Z' }]));
  const authenticate = async (request) => {
    const match = /(?:^|;\s*)lt_test_auth=([^;]+)/.exec(String(request?.headers?.cookie ?? ''));
    const row = match ? sessions.get(match[1]) : null;
    if (!row) throw new ApiError(401, 'unauthenticated', '로그인 확인을 하지 못했어요.');
    return Object.freeze({ productId: PRODUCT, subjectId: row.subjectId });
  };
  const store = createModelAdminRoleStore();
  for (const [who, role] of Object.entries(ROLE_OF)) await store.assign({ productId: PRODUCT, subjectId: SUBJECT[who], role, grantedBy: null });
  const admin = createAdminRoleService({ store, productId: PRODUCT });
  const repo = createMemoryFeedbackRepo();
  const feedback = createFeedbackService({ feedbackRepo: repo, productId: PRODUCT, admin });
  const nullRepo = new Proxy({}, { get: () => async () => [] });
  const notice = createNoticeService({ repo: nullRepo, productId: PRODUCT, admin });
  const customers = createAdminCustomersService({ repo: nullRepo, feedbackRepo: { listBySubject: async () => [] }, productId: PRODUCT, admin });
  return {
    repo, feedback,
    api: createApiHandler({ authenticate, service: { read: async () => ({}), commit: async () => ({}) }, productId: PRODUCT, admin, adminStats: null }),
    feedbackHandle: createFeedbackHandler({ authenticate, service: feedback, productId: PRODUCT }),
    noticeHandle: createNoticeHandler({ authenticate, service: notice, productId: PRODUCT, admin }),
    customerHandle: createAdminCustomersHandler({ authenticate, service: customers, productId: PRODUCT })
  };
}

const withKey = (who) => ({ headers: { 'content-type': 'application/json', ...(who ? { cookie: 'lt_test_auth=' + KEY[who] } : {}) } });
const json = (value) => JSON.stringify(value);

test('#1917 46 1번: 운영센터 입구 신호(admin)는 관리자에게만 참이다 — 시험 계정·AI 고객은 역할이 있어도 거짓', async () => {
  const { api } = await build();
  const session = async (who) => (await api({ method: 'GET', path: '/api/admin/session', ...withKey(who) })).body;
  const admin = await session('admin');
  assert.equal(admin.admin, true);
  assert.equal(admin.capabilities.admin_entry, true);
  for (const who of ['tester', 'ai', 'member']) {
    const body = await session(who);
    assert.equal(body.admin, false, who + ' 는 관리자 입구를 받지 않는다');
    assert.equal(body.capabilities.admin_entry, false, who);
    assert.equal(body.capabilities.product_roles_read, false, who);
  }
});

test('#1917 46 1번: 관리자 할 일은 관리자만 서버에서 허용되고, 그 밖은 403·로그아웃은 401로 막힌다', async () => {
  const { feedbackHandle, noticeHandle, customerHandle, repo } = await build();
  const seed = await repo.create({ productId: PRODUCT, subjectId: SUBJECT.ai, kind: 'opinion', category: 'bug', title: '고장', body: '본문', context: {} });
  const ops = {
    '글 목록': (who) => feedbackHandle({ method: 'GET', path: '/api/admin/feedback', query: new URLSearchParams(), ...withKey(who) }),
    '글 상세': (who) => feedbackHandle({ method: 'GET', path: '/api/admin/feedback/' + seed.id, ...withKey(who) }),
    '답글 쓰기': (who) => feedbackHandle({ method: 'POST', path: '/api/admin/feedback/' + seed.id + '/reply', body: json({ authorType: 'internal', body: '답' }), ...withKey(who) }),
    '상태 바꾸기': (who) => feedbackHandle({ method: 'PATCH', path: '/api/admin/feedback/' + seed.id, body: json({ status: 'reviewing' }), ...withKey(who) }),
    '메모·이슈 쓰기': (who) => feedbackHandle({ method: 'PATCH', path: '/api/admin/feedback/' + seed.id, body: json({ memo: '메모', issueNumber: '12' }), ...withKey(who) }),
    '일지 목록': (who) => feedbackHandle({ method: 'GET', path: '/api/admin/journals', query: new URLSearchParams(), ...withKey(who) }),
    '페르소나 쓰기': (who) => feedbackHandle({ method: 'PUT', path: '/api/admin/persona/' + SUBJECT.ai, body: json({ name: '이름', intro: {} }), ...withKey(who) }),
    '고객 정보 목록': (who) => customerHandle({ method: 'GET', path: '/api/admin/customers', ...withKey(who) }),
    '공지 목록': (who) => noticeHandle({ method: 'GET', path: '/api/admin/notices', ...withKey(who) }),
    '공지 만들기': (who) => noticeHandle({ method: 'POST', path: '/api/admin/notices', body: json({ title: '공지', body: '내용' }), ...withKey(who) })
  };
  for (const [label, call] of Object.entries(ops)) {
    for (const who of ['tester', 'ai', 'member']) {
      const res = await call(who);
      assert.equal(res.status, 403, label + ' · ' + who);
      assert.equal(res.body.error.code, 'admin_forbidden', label + ' · ' + who);
    }
    assert.equal((await call(null)).status, 401, label + ' · 로그아웃');
    assert.notEqual((await call('admin')).status, 403, label + ' · 관리자는 허용');
  }
});

test('#1917 46 1번: 의견 보내기는 누구나(로그아웃 포함), 일지 쓰기는 AI 고객만 된다', async () => {
  const { feedbackHandle } = await build();
  const opinion = (who) => feedbackHandle({ method: 'POST', path: '/api/feedback', body: json({ category: 'bug', body: '고장 같아요' }), ...withKey(who) });
  const journal = (who) => feedbackHandle({ method: 'POST', path: '/api/board', body: json({ title: '오늘', body: '사용했어요', score: 4 }), ...withKey(who) });
  for (const who of ['admin', 'tester', 'ai', 'member', null]) assert.equal((await opinion(who)).status, 201, '의견 · ' + who);
  assert.equal((await journal('ai')).status, 201);
  for (const who of ['admin', 'tester', 'member']) assert.equal((await journal(who)).body.error.code, 'ai_customer_only', '일지 · ' + who);
  assert.equal((await journal(null)).status, 401);
});

test('#1917 46 2번: 글 목록은 최신 100건에서 끊기지 않고 다음 쪽 자리로 끝까지 이어서 읽는다', async () => {
  const { feedback, feedbackHandle, repo } = await build();
  for (let i = 0; i < 250; i += 1) await repo.create({ productId: PRODUCT, subjectId: SUBJECT.ai, kind: 'opinion', category: 'bug', title: '글 ' + i, body: '본문 ' + i, context: {} });
  const admin = { productId: PRODUCT, subjectId: SUBJECT.admin };
  const first = await feedback.listPage(admin, {});
  assert.equal(first.rows.length, 100, '첫 쪽은 100건');
  assert.ok(first.nextCursor, '다음 쪽 자리가 있다');
  // 서버 경로(GET /api/admin/feedback?before=…)로 끝까지 따라간다.
  const seen = [];
  let before = '';
  for (let page = 0; page < 10; page += 1) {
    const query = new URLSearchParams(before ? { before } : {});
    const res = await feedbackHandle({ method: 'GET', path: '/api/admin/feedback', query, ...withKey('admin') });
    assert.equal(res.status, 200);
    seen.push(...res.body.feedback.map(row => row.id));
    if (!res.body.nextCursor) break;
    before = res.body.nextCursor;
  }
  assert.equal(seen.length, 250, '250건 전부 보인다');
  assert.equal(new Set(seen).size, 250, '같은 글이 두 번 나오지 않는다');
  assert.deepEqual(seen, [...seen].sort((a, b) => b - a), '최신 순서가 이어진다');
  const bad = await feedbackHandle({ method: 'GET', path: '/api/admin/feedback', query: new URLSearchParams({ before: 'not-a-cursor' }), ...withKey('admin') });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'cursor_invalid');
});
