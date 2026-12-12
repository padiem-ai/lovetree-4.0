// 운영센터 '등급 정하기': 관리자만 Free·Plus·Pro·Max를 정하며, 정한 기록이 남고, 한도 판정이 그 등급을 따른다.
// 옛 beta 행은 Max로 읽힌다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminTierHandler, createAdminTierService, TIER_REASON_MAX } from '../server/admin-tier.js';
import { createAdminCustomersService } from '../server/admin-customers.js';
import { createAdminRoleService } from '../server/admin-roles.js';
import { createUnlimitedResolver, TRANSLATION_TIER_LIMITS } from '../server/member-tier.js';
import { handlerForPath } from '../server/route-handler.mjs';
import { createProxy } from '../functions/_lib/proxy.js';
import { ApiError } from '../server/errors.js';
import { tierCardModel, tierResultText, customerDetailModel, customerRows } from '../src/admin-view.js';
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
const path = (subject) => '/api/admin/customers/' + subject + '/tier';

async function world({ now = () => Date.UTC(2026, 11, 11, 3, 0, 0) } = {}) {
  const roleStore = createModelAdminRoleStore();
  await roleStore.assign({ productId: PRODUCT, subjectId: ADMIN, role: 'admin', grantedBy: 'tool' });
  await roleStore.assign({ productId: PRODUCT, subjectId: ROBOT, role: 'ai_customer', grantedBy: 'tool' });
  const admin = createAdminRoleService({ store: roleStore, productId: PRODUCT });
  const tierRepo = createMemoryMemberTierRepo({ now });
  tierRepo.seed({ productId: PRODUCT, subjectId: PAID, tier: 'plus' });
  const customersRepo = createMemoryAdminCustomersRepo({ accounts: [MEMBER, PAID, ADMIN, ROBOT].map((subjectId) => ({ productId: PRODUCT, subjectId, email: subjectId.slice(4, 10) + '@example.test', joinedAt: '2026-12-01T00:00:00.000Z', markers: [] })) });
  const service = createAdminTierService({ repo: tierRepo, customersRepo, productId: PRODUCT, admin, now });
  const authenticate = async (request) => {
    if (!request.who) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return { productId: PRODUCT, subjectId: request.who };
  };
  const handler = createAdminTierHandler({ authenticate, service, productId: PRODUCT });
  const call = (who, method, subject, body) => handler({ who, method, path: path(subject), body: body === undefined ? undefined : JSON.stringify(body) });
  const resolver = createUnlimitedResolver({ admin, tierRepo, productId: PRODUCT, now });
  return { roleStore, admin, tierRepo, customersRepo, service, handler, call, resolver, now };
}

test('관리자만 등급을 읽고 정할 수 있다', async () => {
  const w = await world();
  for (const method of ['GET', 'PUT']) {
    assert.equal((await w.call(null, method, MEMBER, { tier: 'max' })).status, 401, method + ' 로그인 없음');
    assert.equal((await w.call(MEMBER, method, MEMBER, { tier: 'max' })).status, 403, method + ' 일반 회원');
    assert.equal((await w.call(ROBOT, method, MEMBER, { tier: 'max' })).status, 403, method + ' AI 고객도 운영 권한이 아니다');
    assert.equal((await w.call(MEMBER, method, MEMBER, { tier: 'max' })).body.error.code, 'admin_forbidden');
  }
  assert.equal((await w.call(ADMIN, 'DELETE', MEMBER)).status, 405, '등급 정하기에는 DELETE가 없다');
  assert.equal(w.tierRepo.audit.length, 0, '막힌 요청은 기록도 바꾸지 않는다');
  assert.equal(await w.tierRepo.tierFor({ productId: PRODUCT, subjectId: MEMBER }), null);
});

test('Max로 정하면 등급이 바뀌고 기록이 남으며, 같은 등급을 또 정해도 기록이 늘지 않는다', async () => {
  const w = await world();
  assert.equal(await w.resolver.isUnlimited(MEMBER), false, '정하기 전에는 일반 회원이다');
  const set = await w.call(ADMIN, 'PUT', MEMBER, { tier: 'max', reason: '등급 조정' });
  assert.equal(set.status, 200);
  assert.deepEqual([set.body.ok, set.body.tier, set.body.changed], [true, 'max', true]);
  assert.equal(set.body.byMasked, 'sub_…' + ADMIN.slice(-4), '누가 정했는지는 가린 id로 보인다');
  assert.equal(JSON.stringify(set.body).includes(ADMIN), false, '내부 식별자 원문은 응답에 없다');
  assert.deepEqual(w.tierRepo.audit.map((row) => [row.action, row.previousTier, row.tier, row.actorSubjectId, row.reason]), [['assign', null, 'max', ADMIN, '등급 조정']]);
  assert.equal(await w.resolver.isUnlimited(MEMBER), true, 'Max는 한도 판정이 무제한이 된다');
  assert.equal(await w.resolver.userTier(MEMBER), 'max');
  const again = await w.call(ADMIN, 'PUT', MEMBER, { tier: 'max', reason: '한 번 더' });
  assert.deepEqual([again.status, again.body.tier, again.body.changed], [200, 'max', false]);
  assert.equal(w.tierRepo.audit.length, 1, '이미 그 등급이면 기록을 더하지 않는다');
});

test('등급을 바꾸면 이전 등급이 기록과 함께 바뀌고, Free로 정하면 행이 없어진다', async () => {
  const w = await world();
  assert.equal((await w.call(ADMIN, 'PUT', MEMBER, { tier: 'plus' })).body.tier, 'plus');
  assert.equal(await w.resolver.isUnlimited(MEMBER), false, 'Plus 등급 자체는 isUnlimited가 아니다');
  assert.deepEqual(await w.resolver.entitlement(MEMBER, { limits: TRANSLATION_TIER_LIMITS }), { tier: 'plus', limit: null, unlimited: true });
  assert.equal((await w.call(ADMIN, 'PUT', MEMBER, { tier: 'pro', reason: '올림' })).body.changed, true);
  assert.equal((await w.call(ADMIN, 'PUT', MEMBER, { tier: 'free', reason: '내림' })).body.tier, 'free');
  assert.equal(await w.tierRepo.tierFor({ productId: PRODUCT, subjectId: MEMBER }), null, 'Free 정하기는 등급 행을 지운다');
  assert.equal(await w.resolver.userTier(MEMBER), 'free');
  assert.deepEqual(w.tierRepo.audit.map((row) => [row.action, row.previousTier, row.tier]), [['assign', null, 'plus'], ['assign', 'plus', 'pro'], ['revoke', 'pro', null]]);
  const again = await w.call(ADMIN, 'PUT', MEMBER, { tier: 'free' });
  assert.deepEqual([again.status, again.body.changed], [200, false]);
  assert.equal(w.tierRepo.audit.length, 3);
});

test('옛 beta 행은 Max로 읽히고, Max로 다시 정해도 기록이 늘지 않으며, 다른 등급으로 바꾸면 이전 값이 beta로 남는다', async () => {
  const w = await world();
  w.tierRepo.seed({ productId: PRODUCT, subjectId: MEMBER, tier: 'beta' });
  const view = await w.call(ADMIN, 'GET', MEMBER);
  assert.equal(view.body.tier, 'max', '옛 beta 행은 Max로 보인다');
  assert.equal(await w.resolver.isUnlimited(MEMBER), true);
  const same = await w.call(ADMIN, 'PUT', MEMBER, { tier: 'max' });
  assert.deepEqual([same.body.tier, same.body.changed], ['max', false], '이미 Max라서 바꾼 것이 없다');
  assert.equal(w.tierRepo.audit.length, 0);
  const moved = await w.call(ADMIN, 'PUT', MEMBER, { tier: 'pro', reason: '등급 조정' });
  assert.equal(moved.body.tier, 'pro');
  assert.deepEqual(moved.body.history.map((row) => [row.fromTier, row.toTier]), [['max', 'pro']], '기록에서도 옛 beta 행은 Max에서 출발한 것으로 읽힌다');
  assert.equal(w.tierRepo.audit[0].previousTier, 'beta', '행에 남은 옛 값은 그대로 기록된다');
});

test('정한 기록은 최신 순으로 누가·언제·얼마나에서 얼마로·이유와 함께 읽힌다', async () => {
  let at = Date.UTC(2026, 11, 11, 3, 0, 0);
  const w = await world({ now: () => (at += 60_000) });
  await w.call(ADMIN, 'PUT', MEMBER, { tier: 'max', reason: '첫 조정' });
  await w.call(ADMIN, 'PUT', MEMBER, { tier: 'free', reason: '내림' });
  await w.call(ADMIN, 'PUT', MEMBER, { tier: 'plus' });
  const read = await w.call(ADMIN, 'GET', MEMBER);
  assert.equal(read.status, 200);
  assert.equal(read.body.tier, 'plus');
  assert.deepEqual(read.body.history.map((row) => [row.action, row.fromTier, row.toTier, row.reason, row.byMasked]), [
    ['assign', 'free', 'plus', '', 'sub_…' + ADMIN.slice(-4)],
    ['revoke', 'max', 'free', '내림', 'sub_…' + ADMIN.slice(-4)],
    ['assign', 'free', 'max', '첫 조정', 'sub_…' + ADMIN.slice(-4)]
  ]);
  assert.ok(read.body.history.every((row) => typeof row.at === 'string' && row.at.endsWith('Z')), '언제인지 시각이 남는다');
});

test('입력 검사: 등급 값·이유 길이·형식, 주소, 메서드, 없는 계정', async () => {
  const w = await world();
  const badTier = await w.call(ADMIN, 'PUT', MEMBER, { tier: 'gold' });
  assert.equal(badTier.status, 400);
  assert.equal(badTier.body.error.code, 'invalid_tier');
  assert.equal((await w.call(ADMIN, 'PUT', MEMBER, {})).status, 400, '등급이 없으면 막는다');
  assert.equal((await w.call(ADMIN, 'PUT', MEMBER, { tier: 'plus', reason: 'x'.repeat(TIER_REASON_MAX + 1) })).status, 400);
  assert.equal((await w.call(ADMIN, 'PUT', MEMBER, { tier: 'plus', reason: 12 })).status, 400);
  assert.equal((await w.call(ADMIN, 'PUT', MEMBER, { tier: 'plus', reason: 'x'.repeat(TIER_REASON_MAX) })).status, 200, '경계값은 받는다');
  const badJson = await w.handler({ who: ADMIN, method: 'PUT', path: path(MEMBER), body: '{not json' });
  assert.equal(badJson.status, 400);
  assert.equal((await w.handler({ who: ADMIN, method: 'POST', path: path(MEMBER), body: '{}' })).status, 405);
  assert.equal((await w.handler({ who: ADMIN, method: 'PUT', path: '/api/admin/customers/not-a-subject/tier', body: '{}' })).status, 404);
  assert.equal((await w.call(ADMIN, 'PUT', GHOST, { tier: 'max' })).status, 404, '없는 계정에는 등급을 정하지 않는다');
  assert.equal(w.tierRepo.audit.length, 1, '실패한 요청은 기록을 남기지 않는다');
});

test('만료된 옛 beta 행은 Free로 읽히고, Max로 정하면 다시 무제한이 된다', async () => {
  const w = await world();
  w.tierRepo.seed({ productId: PRODUCT, subjectId: MEMBER, tier: 'beta', expiresAt: new Date(w.now() - 1) });
  assert.equal(await w.resolver.isUnlimited(MEMBER), false, '만료 전까지만 Max다');
  const view = await w.call(ADMIN, 'GET', MEMBER);
  assert.equal(view.body.tier, 'free');
  const renewed = await w.call(ADMIN, 'PUT', MEMBER, { tier: 'max' });
  assert.deepEqual([renewed.body.tier, renewed.body.changed], ['max', true]);
  assert.equal(await w.resolver.isUnlimited(MEMBER), true);
});

test('운영센터 고객 목록과 자세히 판이 등급과 최근 기록을 보여 준다', async () => {
  const w = await world();
  w.tierRepo.seed({ productId: PRODUCT, subjectId: MEMBER, tier: 'beta' });
  const row = (id) => ({ productId: PRODUCT, subjectId: id, email: id.slice(4, 10) + '@example.test', joinedAt: '2026-12-01T00:00:00.000Z', markers: [] });
  const old = await w.tierRepo.tierFor({ productId: PRODUCT, subjectId: MEMBER });
  const repo = createMemoryAdminCustomersRepo({ accounts: [
    { ...row(MEMBER), tier: old.tier, tierExpiresAt: old.expiresAt },
    { ...row(PAID), tier: 'plus', tierExpiresAt: null },
    row(ROBOT)
  ] });
  const service = createAdminCustomersService({ repo, feedbackRepo: { listBySubject: async () => [] }, productId: PRODUCT, admin: w.admin, tierRepo: w.tierRepo });
  const list = await service.list({ productId: PRODUCT, subjectId: ADMIN });
  assert.deepEqual(Object.fromEntries(list.map((entry) => [entry.subjectId, entry.tier])), { [MEMBER]: 'max', [PAID]: 'plus', [ROBOT]: 'free' }, '목록의 등급은 옛 beta 행을 Max로 읽는다');
  await w.call(ADMIN, 'PUT', MEMBER, { tier: 'pro', reason: '등급 조정' });
  const detail = await service.detail({ productId: PRODUCT, subjectId: ADMIN }, MEMBER);
  assert.equal(detail.tier, 'pro');
  assert.equal(detail.tierByMasked, 'sub_…' + ADMIN.slice(-4));
  assert.deepEqual(detail.tierHistory.map((entry) => [entry.action, entry.fromTier, entry.toTier, entry.reason]), [['assign', 'max', 'pro', '등급 조정']]);
  assert.equal(JSON.stringify(detail.tierHistory).includes(ADMIN), false, '기록에도 내부 식별자 원문이 없다');
});

test('서버 분기와 프록시: 등급 경로만 GET·PUT을 넘기고 읽기 전용 고객 경로는 그대로 읽기 전용이다', async () => {
  assert.equal(handlerForPath(path(MEMBER)), 'adminTier');
  assert.equal(handlerForPath('/api/admin/customers'), 'adminCustomers');
  assert.equal(handlerForPath('/api/admin/customers/' + MEMBER), 'adminCustomers');
  assert.equal(handlerForPath(path(MEMBER) + '/x'), 'adminCustomers', '모르는 하위 경로는 읽기 전용 핸들러가 404로 닫는다');
  const calls = [];
  const proxy = createProxy({ fetcher: async (url, init) => { calls.push([init?.method, new URL(url).pathname]); return new Response('{}', { headers: { 'content-type': 'application/json' } }); } });
  const send = (method, pathname) => proxy({ request: new Request('https://lovetree.example' + pathname, { method, ...(method === 'GET' ? {} : { body: '{}' }) }), env: { LOVETREE_API_ORIGIN: 'https://api.lovetree.example' } });
  for (const method of ['GET', 'PUT']) assert.equal((await send(method, path(MEMBER))).status, 200, method);
  assert.equal((await send('DELETE', path(MEMBER))).status, 405);
  assert.equal((await send('POST', path(MEMBER))).status, 405);
  assert.equal((await send('PATCH', path(MEMBER))).status, 405);
  assert.equal((await send('PUT', '/api/admin/customers/' + MEMBER)).status, 405, '고객 자세히 판은 계속 읽기 전용이다');
  assert.equal((await send('PUT', path(MEMBER) + '/x')).status, 404);
  assert.deepEqual(calls.map((entry) => entry[0]), ['GET', 'PUT']);
});

test('계정 응답의 unlimited 는 서버 판정 하나를 그대로 따른다 — 화면은 이 값만 읽는다', async () => {
  const w = await world();
  const account = createAccountService({ repo: createMemoryAccountRepo(), productId: PRODUCT, admin: w.admin, unlimited: w.resolver });
  const read = async (subjectId) => (await account.describe({ productId: PRODUCT, subjectId })).unlimited;
  assert.deepEqual([await read(MEMBER), await read(PAID), await read(ADMIN), await read(ROBOT)], [false, false, true, true]);
  await w.call(ADMIN, 'PUT', MEMBER, { tier: 'max' });
  assert.equal(await read(MEMBER), true, 'Max로 정하면 바로 참이 된다');
  await w.call(ADMIN, 'PUT', MEMBER, { tier: 'free' });
  assert.equal(await read(MEMBER), false, 'Free로 내리면 다시 거짓이다');
  const roleOnly = createAccountService({ repo: createMemoryAccountRepo(), productId: PRODUCT, admin: w.admin });
  assert.equal((await roleOnly.describe({ productId: PRODUCT, subjectId: ADMIN })).unlimited, true, '판정 도구가 없어도 역할은 같은 함수로 본다');
  assert.equal((await roleOnly.describe({ productId: PRODUCT, subjectId: MEMBER })).unlimited, false);
});

test('운영센터 화면 모델: 목록 줄의 등급 배지와 자세히 판의 선택 칸·기록은 서버가 준 값만 따른다', () => {
  const rows = customerRows({ ok: true, payload: { customers: [
    { subjectId: MEMBER, tier: 'max', email: 'a@example.test' },
    { subjectId: PAID, tier: 'plus', email: 'b@example.test' },
    { subjectId: ROBOT, tier: 'beta', email: 'c@example.test' },
    { subjectId: GHOST, tier: 'yes', email: 'd@example.test' }
  ] } }).rows;
  assert.deepEqual(rows.map((row) => row.tier), ['max', 'plus', 'max', 'free'], '옛 beta 값은 max, 모르는 값은 free로 본다');
  const detail = (extra) => customerDetailModel({ ok: true, payload: { ok: true, customer: { subjectMasked: 'sub_…bbbb', email: 'a@example.test', ...extra } } });
  const on = tierCardModel(detail({ role: null, tier: 'max', tierSince: '2026-12-11T03:00:00.000Z', tierByMasked: 'sub_…aaaa', tierHistory: [{ action: 'assign', fromTier: 'free', toTier: 'max', at: '2026-12-11T03:00:00.000Z', byMasked: 'sub_…aaaa', reason: '모집' }, { action: 'revoke', fromTier: 'beta', toTier: 'free', at: '2026-12-10T03:00:00.000Z', byMasked: 'sub_…aaaa' }] }));
  assert.deepEqual([on.tier, on.canSet, on.stateText, on.byMasked], ['max', true, 'Max 등급 — 모든 한도가 없어요', 'sub_…aaaa']);
  assert.deepEqual(on.choices.map((choice) => [choice.value, choice.selected]), [['free', false], ['plus', false], ['pro', false], ['max', true]]);
  assert.deepEqual(on.history.map((row) => [row.label, row.reason]), [['Free → Max', '모집'], ['Max → Free', '']], '옛 beta 값도 Max로 읽힌다');
  const off = tierCardModel(detail({ role: null, tier: 'free' }));
  assert.deepEqual([off.tier, off.canSet, off.stateText, off.since, off.history], ['free', true, 'Free 등급 — 일반 회원 한도를 받아요', null, []]);
  for (const role of ['admin', 'ai_customer', 'tester']) {
    const byRole = tierCardModel(detail({ role, tier: 'free' }));
    assert.deepEqual([byRole.byRole, byRole.canSet], [true, false], role + ' 는 역할만으로 등급이 정해져 있다');
  }
  assert.equal(tierCardModel(detail({ role: 'admin', tier: 'free' })).stateText, '관리자 역할이라 모든 한도가 없어요');
  assert.equal(tierCardModel(detail({ role: 'ai_customer', tier: 'free' })).stateText, '역할로 Max예요 — 모든 한도가 없어요');
  assert.equal(tierCardModel(detail({ tier: 'max', tierHistory: 'broken' })).history.length, 0, '이상한 기록 값은 빈 목록으로 닫는다');
});

test('운영센터 화면 모델: 등급 정하기 결과 문구는 서버 문구를 그대로 쓰고, 이미 그 등급이면 그렇게 알린다', () => {
  assert.equal(tierResultText({ ok: true, payload: { ok: true, changed: true } }, 'max'), 'Max 등급으로 정했어요');
  assert.equal(tierResultText({ ok: true, payload: { ok: true, changed: true } }, 'free'), 'Free 등급으로 정했어요');
  assert.equal(tierResultText({ ok: true, payload: { ok: true, changed: false } }, 'plus'), '이미 Plus 등급이에요');
  assert.equal(tierResultText({ ok: true, payload: { ok: true, changed: false } }, 'free'), '이미 Free 등급이에요');
  assert.equal(tierResultText({ ok: false, status: 400, payload: { error: { code: 'invalid_tier', message: '등급은 Free·Plus·Pro·Max 중에서 골라 주세요.' } } }, 'gold'), '등급은 Free·Plus·Pro·Max 중에서 골라 주세요.');
  assert.equal(tierResultText({ ok: false, status: 0, payload: null }, 'max'), '등급을 정하지 못했어요');
});
