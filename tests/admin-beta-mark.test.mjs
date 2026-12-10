// 운영센터 '베타' 표시: 관리자만 붙이고 떼며, 붙이고 뗀 기록이 남고, 한도 판정이 그 표시를 따른다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminBetaHandler, createAdminBetaService, BETA_REASON_MAX } from '../server/admin-beta.js';
import { createAdminCustomersService } from '../server/admin-customers.js';
import { createAdminRoleService } from '../server/admin-roles.js';
import { createUnlimitedResolver } from '../server/member-tier.js';
import { handlerForPath } from '../server/route-handler.mjs';
import { createProxy } from '../functions/_lib/proxy.js';
import { ApiError } from '../server/errors.js';
import { betaCardModel, betaResultText, customerDetailModel, customerRows } from '../src/admin-view.js';
import { createAccountService } from '../server/account-service.js';
import { createMemoryAccountRepo } from '../server/testing/memory-account-repo.js';
import { createMemoryAdminCustomersRepo } from '../server/testing/memory-admin-customers-repo.js';
import { createMemoryMemberTierRepo } from '../server/testing/memory-member-tier-repo.js';
import { createModelAdminRoleStore } from '../server/testing/model-admin-role-store.js';

const PRODUCT = 'lovetree-4-0';
const ADMIN = 'sub_' + 'a'.repeat(32);
const MEMBER = 'sub_' + 'b'.repeat(32);
const PAID = 'sub_' + 'c'.repeat(32);
const ROBOT = 'sub_' + 'd'.repeat(32);
const GHOST = 'sub_' + 'e'.repeat(32);
const path = (subject) => '/api/admin/customers/' + subject + '/beta';

async function world({ now = () => Date.UTC(2026, 11, 11, 3, 0, 0) } = {}) {
  const roleStore = createModelAdminRoleStore();
  await roleStore.assign({ productId: PRODUCT, subjectId: ADMIN, role: 'admin', grantedBy: 'tool' });
  await roleStore.assign({ productId: PRODUCT, subjectId: ROBOT, role: 'ai_customer', grantedBy: 'tool' });
  const admin = createAdminRoleService({ store: roleStore, productId: PRODUCT });
  const tierRepo = createMemoryMemberTierRepo({ now });
  tierRepo.seed({ productId: PRODUCT, subjectId: PAID, tier: 'plus' });
  const customersRepo = createMemoryAdminCustomersRepo({ accounts: [MEMBER, PAID, ADMIN, ROBOT].map((subjectId) => ({ productId: PRODUCT, subjectId, email: subjectId.slice(4, 10) + '@example.test', joinedAt: '2026-12-01T00:00:00.000Z', markers: [] })) });
  const service = createAdminBetaService({ repo: tierRepo, customersRepo, productId: PRODUCT, admin, now });
  const authenticate = async (request) => {
    if (!request.who) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return { productId: PRODUCT, subjectId: request.who };
  };
  const handler = createAdminBetaHandler({ authenticate, service, productId: PRODUCT });
  const call = (who, method, subject, body) => handler({ who, method, path: path(subject), body: body === undefined ? undefined : JSON.stringify(body) });
  const resolver = createUnlimitedResolver({ admin, tierRepo, productId: PRODUCT, now });
  return { roleStore, admin, tierRepo, customersRepo, service, handler, call, resolver, now };
}

test('관리자만 베타 표시를 읽고 붙이고 뗄 수 있다', async () => {
  const w = await world();
  for (const method of ['GET', 'PUT', 'DELETE']) {
    assert.equal((await w.call(null, method, MEMBER)).status, 401, method + ' 로그인 없음');
    assert.equal((await w.call(MEMBER, method, MEMBER)).status, 403, method + ' 일반 회원');
    assert.equal((await w.call(ROBOT, method, MEMBER)).status, 403, method + ' AI 고객도 운영 권한이 아니다');
    assert.equal((await w.call(MEMBER, method, MEMBER)).body.error.code, 'admin_forbidden');
  }
  assert.equal(w.tierRepo.audit.length, 0, '막힌 요청은 기록도 바꾸지 않는다');
  assert.equal(await w.tierRepo.tierFor({ productId: PRODUCT, subjectId: MEMBER }), null);
});

test('붙이면 베타가 켜지고 기록이 남으며, 같은 요청을 또 해도 기록이 늘지 않는다', async () => {
  const w = await world();
  assert.equal(await w.resolver.isUnlimited(MEMBER), false, '붙이기 전에는 일반 회원이다');
  const attached = await w.call(ADMIN, 'PUT', MEMBER, { reason: '베타 모집 1차' });
  assert.equal(attached.status, 200);
  assert.deepEqual([attached.body.ok, attached.body.beta, attached.body.changed], [true, true, true]);
  assert.equal(attached.body.byMasked, 'sub_…' + ADMIN.slice(-4), '누가 붙였는지는 가린 id로 보인다');
  assert.equal(JSON.stringify(attached.body).includes(ADMIN), false, '내부 식별자 원문은 응답에 없다');
  assert.deepEqual(w.tierRepo.audit.map((row) => [row.action, row.previousTier, row.tier, row.actorSubjectId, row.reason]), [['assign', null, 'beta', ADMIN, '베타 모집 1차']]);
  assert.equal(await w.resolver.isUnlimited(MEMBER), true, '붙이면 한도 판정이 무제한이 된다');
  assert.equal(await w.resolver.userTier(MEMBER), 'beta');
  const again = await w.call(ADMIN, 'PUT', MEMBER, { reason: '한 번 더' });
  assert.deepEqual([again.status, again.body.beta, again.body.changed], [200, true, false]);
  assert.equal(w.tierRepo.audit.length, 1, '이미 붙은 표시는 기록을 더하지 않는다');
});

test('떼면 베타가 꺼지고 기록이 남으며, 이미 없는 표시를 떼도 기록이 늘지 않는다', async () => {
  const w = await world();
  await w.call(ADMIN, 'PUT', MEMBER);
  const detached = await w.call(ADMIN, 'DELETE', MEMBER, { reason: '모집 끝' });
  assert.deepEqual([detached.status, detached.body.beta, detached.body.changed], [200, false, true]);
  assert.equal(await w.resolver.isUnlimited(MEMBER), false, '떼면 다시 일반 회원이다');
  assert.equal(await w.tierRepo.tierFor({ productId: PRODUCT, subjectId: MEMBER }), null);
  assert.deepEqual(w.tierRepo.audit.map((row) => [row.action, row.previousTier, row.tier]), [['assign', null, 'beta'], ['revoke', 'beta', null]]);
  const none = await w.call(ADMIN, 'DELETE', MEMBER);
  assert.deepEqual([none.status, none.body.changed], [200, false]);
  assert.equal(w.tierRepo.audit.length, 2);
});

test('붙이고 뗀 기록은 최신 순으로 누가·언제·무엇을·이유와 함께 읽힌다', async () => {
  let at = Date.UTC(2026, 11, 11, 3, 0, 0);
  const w = await world({ now: () => (at += 60_000) });
  await w.call(ADMIN, 'PUT', MEMBER, { reason: '첫 모집' });
  await w.call(ADMIN, 'DELETE', MEMBER, { reason: '모집 끝' });
  await w.call(ADMIN, 'PUT', MEMBER);
  const read = await w.call(ADMIN, 'GET', MEMBER);
  assert.equal(read.status, 200);
  assert.equal(read.body.beta, true);
  assert.deepEqual(read.body.history.map((row) => [row.action, row.reason, row.byMasked]), [
    ['assign', '', 'sub_…' + ADMIN.slice(-4)],
    ['revoke', '모집 끝', 'sub_…' + ADMIN.slice(-4)],
    ['assign', '첫 모집', 'sub_…' + ADMIN.slice(-4)]
  ]);
  assert.ok(read.body.history.every((row) => typeof row.at === 'string' && row.at.endsWith('Z')), '언제인지 시각이 남는다');
});

test('이미 다른 등급이 있는 회원의 등급은 건드리지 않는다', async () => {
  const w = await world();
  for (const method of ['PUT', 'DELETE']) {
    const refused = await w.call(ADMIN, method, PAID);
    assert.equal(refused.status, 409, method);
    assert.equal(refused.body.error.code, 'tier_conflict');
  }
  assert.equal((await w.tierRepo.tierFor({ productId: PRODUCT, subjectId: PAID })).tier, 'plus', '유료 등급은 그대로다');
  assert.equal(w.tierRepo.audit.length, 0);
});

test('입력 검사: 이유 길이·형식, 주소, 메서드, 없는 계정', async () => {
  const w = await world();
  assert.equal((await w.call(ADMIN, 'PUT', MEMBER, { reason: 'x'.repeat(BETA_REASON_MAX + 1) })).status, 400);
  assert.equal((await w.call(ADMIN, 'PUT', MEMBER, { reason: 12 })).status, 400);
  assert.equal((await w.call(ADMIN, 'PUT', MEMBER, { reason: 'x'.repeat(BETA_REASON_MAX) })).status, 200, '경계값은 받는다');
  const badJson = await w.handler({ who: ADMIN, method: 'PUT', path: path(MEMBER), body: '{not json' });
  assert.equal(badJson.status, 400);
  assert.equal((await w.handler({ who: ADMIN, method: 'POST', path: path(MEMBER), body: '{}' })).status, 405);
  assert.equal((await w.handler({ who: ADMIN, method: 'PUT', path: '/api/admin/customers/not-a-subject/beta', body: '{}' })).status, 404);
  assert.equal((await w.call(ADMIN, 'PUT', GHOST)).status, 404, '없는 계정에는 붙이지 않는다');
  assert.equal(w.tierRepo.audit.length, 1, '실패한 요청은 기록을 남기지 않는다');
});

test('만료된 베타 표시는 무제한이 아니고, 만료를 비운 붙이기는 다시 켠다', async () => {
  const w = await world();
  w.tierRepo.seed({ productId: PRODUCT, subjectId: MEMBER, tier: 'beta', expiresAt: new Date(w.now() - 1) });
  assert.equal(await w.resolver.isUnlimited(MEMBER), false, '만료 전까지만 베타다');
  const view = await w.call(ADMIN, 'GET', MEMBER);
  assert.equal(view.body.beta, false);
  const renewed = await w.call(ADMIN, 'PUT', MEMBER);
  assert.deepEqual([renewed.body.beta, renewed.body.changed], [true, true]);
  assert.equal(await w.resolver.isUnlimited(MEMBER), true);
});

test('운영센터 고객 목록과 자세히 판이 베타 표시와 최근 기록을 보여 준다', async () => {
  const w = await world();
  await w.call(ADMIN, 'PUT', MEMBER, { reason: '베타 모집 1차' });
  const row = (id) => ({ productId: PRODUCT, subjectId: id, email: id.slice(4, 10) + '@example.test', joinedAt: '2026-12-01T00:00:00.000Z', markers: [] });
  const beta = await w.tierRepo.tierFor({ productId: PRODUCT, subjectId: MEMBER });
  const repo = createMemoryAdminCustomersRepo({ accounts: [
    { ...row(MEMBER), tier: beta.tier, tierExpiresAt: beta.expiresAt },
    { ...row(PAID), tier: 'plus', tierExpiresAt: null },
    row(ROBOT)
  ] });
  const service = createAdminCustomersService({ repo, feedbackRepo: { listBySubject: async () => [] }, productId: PRODUCT, admin: w.admin, tierRepo: w.tierRepo });
  const list = await service.list({ productId: PRODUCT, subjectId: ADMIN });
  assert.deepEqual(Object.fromEntries(list.map((entry) => [entry.subjectId, entry.beta])), { [MEMBER]: true, [PAID]: false, [ROBOT]: false }, '베타 표시는 beta 등급 행만 켠다');
  const detail = await service.detail({ productId: PRODUCT, subjectId: ADMIN }, MEMBER);
  assert.equal(detail.beta, true);
  assert.equal(detail.betaByMasked, 'sub_…' + ADMIN.slice(-4));
  assert.deepEqual(detail.betaHistory.map((entry) => [entry.action, entry.reason]), [['assign', '베타 모집 1차']]);
  assert.equal(JSON.stringify(detail.betaHistory).includes(ADMIN), false, '기록에도 내부 식별자 원문이 없다');
});

test('서버 분기와 프록시: 베타 경로만 GET·PUT·DELETE를 넘기고 읽기 전용 고객 경로는 그대로 읽기 전용이다', async () => {
  assert.equal(handlerForPath(path(MEMBER)), 'adminBeta');
  assert.equal(handlerForPath('/api/admin/customers'), 'adminCustomers');
  assert.equal(handlerForPath('/api/admin/customers/' + MEMBER), 'adminCustomers');
  assert.equal(handlerForPath(path(MEMBER) + '/x'), 'adminCustomers', '모르는 하위 경로는 읽기 전용 핸들러가 404로 닫는다');
  const calls = [];
  const proxy = createProxy({ fetcher: async (url, init) => { calls.push([init?.method, new URL(url).pathname]); return new Response('{}', { headers: { 'content-type': 'application/json' } }); } });
  const send = (method, pathname) => proxy({ request: new Request('https://lovetree.example' + pathname, { method, ...(method === 'GET' ? {} : { body: '{}' }) }), env: { LOVETREE_API_ORIGIN: 'https://api.lovetree.example' } });
  for (const method of ['GET', 'PUT', 'DELETE']) assert.equal((await send(method, path(MEMBER))).status, 200, method);
  assert.equal((await send('POST', path(MEMBER))).status, 405);
  assert.equal((await send('PATCH', path(MEMBER))).status, 405);
  assert.equal((await send('PUT', '/api/admin/customers/' + MEMBER)).status, 405, '고객 자세히 판은 계속 읽기 전용이다');
  assert.equal((await send('PUT', path(MEMBER) + '/x')).status, 404);
  assert.deepEqual(calls.map((entry) => entry[0]), ['GET', 'PUT', 'DELETE']);
});

test('계정 응답의 unlimited 는 서버 판정 하나를 그대로 따른다 — 화면은 이 값만 읽는다', async () => {
  const w = await world();
  const account = createAccountService({ repo: createMemoryAccountRepo(), productId: PRODUCT, admin: w.admin, unlimited: w.resolver });
  const read = async (subjectId) => (await account.describe({ productId: PRODUCT, subjectId })).unlimited;
  assert.deepEqual([await read(MEMBER), await read(PAID), await read(ADMIN), await read(ROBOT)], [false, false, true, true]);
  await w.call(ADMIN, 'PUT', MEMBER);
  assert.equal(await read(MEMBER), true, '베타를 붙이면 바로 참이 된다');
  await w.call(ADMIN, 'DELETE', MEMBER);
  assert.equal(await read(MEMBER), false, '떼면 다시 거짓이다');
  const roleOnly = createAccountService({ repo: createMemoryAccountRepo(), productId: PRODUCT, admin: w.admin });
  assert.equal((await roleOnly.describe({ productId: PRODUCT, subjectId: ADMIN })).unlimited, true, '판정 도구가 없어도 역할은 같은 함수로 본다');
  assert.equal((await roleOnly.describe({ productId: PRODUCT, subjectId: MEMBER })).unlimited, false);
});

test('운영센터 화면 모델: 목록 줄의 베타 표시와 자세히 판의 단추·기록은 서버가 준 값만 따른다', () => {
  const rows = customerRows({ ok: true, payload: { customers: [
    { subjectId: MEMBER, beta: true, email: 'a@example.test' },
    { subjectId: PAID, beta: false, email: 'b@example.test' },
    { subjectId: ROBOT, beta: 'yes', email: 'c@example.test' }
  ] } }).rows;
  assert.deepEqual(rows.map((row) => row.beta), [true, false, false], 'true 만 베타로 본다');
  const detail = (extra) => customerDetailModel({ ok: true, payload: { ok: true, customer: { subjectMasked: 'sub_…bbbb', email: 'a@example.test', ...extra } } });
  const on = betaCardModel(detail({ role: null, beta: true, betaSince: '2026-12-11T03:00:00.000Z', betaByMasked: 'sub_…aaaa', betaHistory: [{ action: 'assign', at: '2026-12-11T03:00:00.000Z', byMasked: 'sub_…aaaa', reason: '모집' }, { action: 'revoke', at: '2026-12-10T03:00:00.000Z', byMasked: 'sub_…aaaa' }] }));
  assert.deepEqual([on.on, on.canToggle, on.action, on.buttonLabel, on.byMasked], [true, true, 'off', '베타 떼기', 'sub_…aaaa']);
  assert.deepEqual(on.history.map((row) => [row.actionLabel, row.reason]), [['붙임', '모집'], ['뗌', '']]);
  const off = betaCardModel(detail({ role: null, beta: false }));
  assert.deepEqual([off.on, off.canToggle, off.action, off.buttonLabel, off.since, off.history], [false, true, 'on', '베타 붙이기', null, []]);
  for (const role of ['admin', 'ai_customer', 'tester']) {
    const byRole = betaCardModel(detail({ role, beta: false }));
    assert.deepEqual([byRole.byRole, byRole.canToggle], [true, false], role + ' 는 역할만으로 이미 한도가 없다');
  }
  assert.equal(betaCardModel(detail({ beta: true, betaSince: 'x', betaHistory: 'broken' })).history.length, 0, '이상한 기록 값은 빈 목록으로 닫는다');
});

test('운영센터 화면 모델: 단추 결과 문구는 서버 문구를 그대로 쓰고, 이미 그 상태면 그렇게 알린다', () => {
  assert.equal(betaResultText({ ok: true, payload: { ok: true, changed: true } }, 'on'), '베타 표시를 붙였어요');
  assert.equal(betaResultText({ ok: true, payload: { ok: true, changed: true } }, 'off'), '베타 표시를 뗐어요');
  assert.equal(betaResultText({ ok: true, payload: { ok: true, changed: false } }, 'on'), '이미 베타 표시가 있어요');
  assert.equal(betaResultText({ ok: true, payload: { ok: true, changed: false } }, 'off'), '이미 베타 표시가 없어요');
  assert.equal(betaResultText({ ok: false, status: 409, payload: { error: { code: 'tier_conflict', message: '이 회원은 이미 다른 등급이 있어서 베타 표시를 바꾸지 않았어요.' } } }, 'on'), '이 회원은 이미 다른 등급이 있어서 베타 표시를 바꾸지 않았어요.');
  assert.equal(betaResultText({ ok: false, status: 0, payload: null }, 'on'), '베타 표시를 바꾸지 못했어요');
});
