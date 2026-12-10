// 회원 등급 판정: 한도는 등급 표에서만 읽고, 역할이 있으면 한도가 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { entitlementFor, isUnlimited, b14UserTier, createUnlimitedResolver, B14_USER_TIERS, TIERS, TIER_LIMITS, TRANSLATION_TIER_LIMITS } from '../server/member-tier.js';

const NOW = Date.parse('2026-12-09T00:00:00Z');
const at = () => NOW;

test('등급 표는 free만 숫자를 갖고 나머지는 없음으로 둔다', () => {
  assert.deepEqual([...TIERS], ['free', 'beta', 'plus', 'pro', 'max']);
  assert.equal(TIER_LIMITS.free, 20);
  for (const tier of ['beta', 'plus', 'pro', 'max']) assert.equal(TIER_LIMITS[tier], null, tier);
});

test('등급 행이 없으면 free 한도를 받는다', () => {
  assert.deepEqual(entitlementFor({ now: at }), { tier: 'free', limit: 20, unlimited: false });
  assert.deepEqual(entitlementFor({ tier: 'gold', now: at }), { tier: 'free', limit: 20, unlimited: false });
});

test('지정 등급은 표의 값을 그대로 받는다', () => {
  assert.deepEqual(entitlementFor({ tier: 'beta', now: at }), { tier: 'beta', limit: null, unlimited: true });
  assert.deepEqual(entitlementFor({ tier: 'max', expiresAt: new Date(NOW + 1000), now: at }), { tier: 'max', limit: null, unlimited: true });
});

test('등급 이름으로 정하지 않는다: 표에 숫자를 넣으면 그 등급도 한도를 받는다', () => {
  const limits = { free: 20, beta: null, plus: 5, pro: null, max: null };
  assert.deepEqual(entitlementFor({ tier: 'plus', now: at, limits }), { tier: 'plus', limit: 5, unlimited: false });
});

test('만료일이 지났으면 free로 돌아간다', () => {
  assert.deepEqual(
    entitlementFor({ tier: 'beta', expiresAt: new Date(NOW - 1), now: at }),
    { tier: 'free', limit: 20, unlimited: false }
  );
  assert.deepEqual(
    entitlementFor({ tier: 'beta', expiresAt: new Date(NOW), now: at }),
    { tier: 'free', limit: 20, unlimited: false },
    '만료 시각과 지금이 같으면 지난 것으로 본다'
  );
  assert.equal(entitlementFor({ tier: 'beta', expiresAt: '2027-01-01T00:00:00Z', now: at }).tier, 'beta');
});

test('역할이 있으면 등급과 상관없이 한도가 없다', () => {
  for (const role of ['admin', 'ai_customer', 'tester']) {
    assert.deepEqual(entitlementFor({ role, now: at }), { tier: 'free', limit: null, unlimited: true }, role);
  }
  assert.equal(entitlementFor({ role: 'admin', tier: 'beta', now: at }).unlimited, true);
});

test('표에 이상한 값이 들어가면 free 한도로 돌아간다', () => {
  for (const bad of [undefined, NaN, 'x']) {
    assert.deepEqual(
      entitlementFor({ tier: 'plus', now: at, limits: { free: 20, plus: bad } }),
      { tier: 'plus', limit: 20, unlimited: false },
      String(bad)
    );
  }
  assert.deepEqual(
    entitlementFor({ tier: 'plus', now: at, limits: { free: 'x', plus: undefined } }),
    { tier: 'plus', limit: 20, unlimited: false },
    'free 값마저 이상하면 기본 free 한도로 닫는다'
  );
});

test('등급 행이 있는데 표에 그 등급이 없으면 free 한도로 떨어진다', () => {
  assert.deepEqual(
    entitlementFor({ tier: 'plus', now: at, limits: { free: 7 } }),
    { tier: 'plus', limit: 7, unlimited: false }
  );
});

// #2441 사용자 글 번역 한도: 같은 판정 함수에 번역 전용 표를 넘겨 쓴다(대표 결정 12-10).
test('#2441 번역 한도 표: free 10, plus·pro·max 500, beta 무제한, 역할은 무제한', () => {
  const limits = TRANSLATION_TIER_LIMITS;
  assert.deepEqual(entitlementFor({ now: at, limits }), { tier: 'free', limit: 10, unlimited: false });
  for (const tier of ['plus', 'pro', 'max']) assert.deepEqual(entitlementFor({ tier, now: at, limits }), { tier, limit: 500, unlimited: false }, tier);
  assert.deepEqual(entitlementFor({ tier: 'beta', now: at, limits }), { tier: 'beta', limit: null, unlimited: true });
  for (const role of ['admin', 'ai_customer']) assert.equal(entitlementFor({ role, now: at, limits }).unlimited, true, role);
  assert.deepEqual(entitlementFor({ tier: 'plus', expiresAt: new Date(NOW - 1), now: at, limits }), { tier: 'free', limit: 10, unlimited: false }, '만료되면 free');
  assert.equal(TIER_LIMITS.free, 20, '회원 AI 상담 한도와는 따로다');
  assert.throws(() => { TRANSLATION_TIER_LIMITS.free = 99; }, TypeError, '표는 고정이다');
});

// #2528 무제한 판정은 isUnlimited 한 곳이다(대표 결정 12-11): 관리자·AI 고객 역할과 베타 표시.
test('#2528 isUnlimited: 관리자·AI 고객 역할과 베타 표시는 참, 일반 회원·유료 등급은 거짓', () => {
  for (const role of ['admin', 'ai_customer']) assert.equal(isUnlimited({ role, now: at }), true, role);
  assert.equal(isUnlimited({ tier: 'beta', now: at }), true, '베타 표시');
  assert.equal(isUnlimited({ now: at }), false, '일반 회원');
  for (const tier of ['plus', 'pro', 'max', 'free', 'gold']) assert.equal(isUnlimited({ tier, now: at }), false, tier);
  assert.equal(isUnlimited({ role: 'visitor', now: at }), false, '모르는 역할은 일반 회원이다');
});

test('#2528 베타 표시는 한도 표의 숫자와 상관없이 무제한이고, 만료되면 일반 회원으로 돌아간다', () => {
  assert.deepEqual(entitlementFor({ tier: 'beta', now: at, limits: { free: 20, beta: 5 } }), { tier: 'beta', limit: null, unlimited: true });
  assert.deepEqual(entitlementFor({ tier: 'beta', now: at, limits: TRANSLATION_TIER_LIMITS }), { tier: 'beta', limit: null, unlimited: true });
  assert.equal(isUnlimited({ tier: 'beta', expiresAt: new Date(NOW - 1), now: at }), false);
  assert.equal(isUnlimited({ tier: 'beta', expiresAt: new Date(NOW + 1000), now: at }), true);
});

test('#2528 entitlementFor 는 isUnlimited 와 같은 답을 낸다(판정이 두 곳이 아니다)', () => {
  const cases = [{}, { role: 'admin' }, { role: 'ai_customer' }, { role: 'tester' }, { tier: 'beta' }, { tier: 'plus' }, { tier: 'beta', expiresAt: new Date(NOW - 1) }, { role: 'x', tier: 'beta' }];
  for (const user of cases) assert.equal(entitlementFor({ ...user, now: at, limits: TRANSLATION_TIER_LIMITS }).unlimited, isUnlimited({ ...user, now: at }), JSON.stringify(user));
});

test('#2528 b14UserTier: 서버가 회원 정보로 member·beta·ai_customer·admin 중 하나를 정한다', () => {
  assert.deepEqual([...B14_USER_TIERS], ['member', 'beta', 'ai_customer', 'admin']);
  assert.equal(b14UserTier({ role: 'admin', now: at }), 'admin');
  assert.equal(b14UserTier({ role: 'ai_customer', now: at }), 'ai_customer');
  assert.equal(b14UserTier({ tier: 'beta', now: at }), 'beta');
  assert.equal(b14UserTier({ role: 'tester', now: at }), 'beta', '시험 계정도 무제한이라 member가 아니다');
  assert.equal(b14UserTier({ role: 'admin', tier: 'beta', now: at }), 'admin', '역할이 베타 표시보다 앞선다');
  for (const user of [{}, { tier: 'plus' }, { tier: 'beta', expiresAt: new Date(NOW - 1) }, { role: 'visitor' }]) assert.equal(b14UserTier({ ...user, now: at }), 'member', JSON.stringify(user));
  for (const user of [{}, { role: 'admin' }, { tier: 'beta' }, { role: 'ai_customer' }]) assert.equal(B14_USER_TIERS.includes(b14UserTier({ ...user, now: at })), true);
});

test('#2528 resolver: 역할과 등급을 읽어 판정하고, 읽기 실패는 일반 회원으로 닫는다', async () => {
  const roles = new Map([['sub_admin', 'admin'], ['sub_ai', 'ai_customer']]);
  const tiers = new Map([['sub_beta', { tier: 'beta', expiresAt: null }], ['sub_old', { tier: 'beta', expiresAt: new Date(NOW - 1) }], ['sub_plus', { tier: 'plus', expiresAt: null }]]);
  const admin = { roleFor: async ({ subjectId }) => roles.get(subjectId) ?? null };
  const tierRepo = { tierFor: async ({ subjectId }) => tiers.get(subjectId) ?? null };
  const resolver = createUnlimitedResolver({ admin, tierRepo, productId: 'lovetree', now: at });
  const seen = {};
  for (const id of ['sub_admin', 'sub_ai', 'sub_beta', 'sub_old', 'sub_plus', 'sub_none']) seen[id] = [await resolver.isUnlimited(id), await resolver.userTier(id)];
  assert.deepEqual(seen, {
    sub_admin: [true, 'admin'], sub_ai: [true, 'ai_customer'], sub_beta: [true, 'beta'],
    sub_old: [false, 'member'], sub_plus: [false, 'member'], sub_none: [false, 'member']
  });
  assert.deepEqual(await resolver.entitlement('sub_beta', { limits: TRANSLATION_TIER_LIMITS }), { tier: 'beta', limit: null, unlimited: true });
  assert.deepEqual(await resolver.entitlement('sub_none', { limits: TRANSLATION_TIER_LIMITS }), { tier: 'free', limit: 10, unlimited: false });
  const broken = createUnlimitedResolver({
    admin: { roleFor: async () => { throw new Error('역할 저장소 오류'); } },
    tierRepo: { tierFor: async () => { throw new Error('등급 저장소 오류'); } },
    productId: 'lovetree', now: at
  });
  assert.equal(await broken.isUnlimited('sub_admin'), false, '읽지 못하면 무제한이 되지 않는다');
  assert.equal(await broken.userTier('sub_admin'), 'member');
  assert.equal(await createUnlimitedResolver({ productId: 'lovetree', now: at }).isUnlimited('sub_x'), false, '저장소가 없으면 일반 회원이다');
  assert.throws(() => createUnlimitedResolver({}), /제품 ID/);
});
