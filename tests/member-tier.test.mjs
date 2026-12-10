// 회원 등급 판정: 한도는 등급 표에서만 읽고, 역할이 있으면 한도가 없다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { entitlementFor, TIERS, TIER_LIMITS, TRANSLATION_TIER_LIMITS } from '../server/member-tier.js';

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
  const limits = { free: 20, beta: 5, plus: null, pro: null, max: null };
  assert.deepEqual(entitlementFor({ tier: 'beta', now: at, limits }), { tier: 'beta', limit: 5, unlimited: false });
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
      entitlementFor({ tier: 'beta', now: at, limits: { free: 20, beta: bad } }),
      { tier: 'beta', limit: 20, unlimited: false },
      String(bad)
    );
  }
  assert.deepEqual(
    entitlementFor({ tier: 'beta', now: at, limits: { free: 'x', beta: undefined } }),
    { tier: 'beta', limit: 20, unlimited: false },
    'free 값마저 이상하면 기본 free 한도로 닫는다'
  );
});

test('등급 행이 있는데 표에 그 등급이 없으면 free 한도로 떨어진다', () => {
  assert.deepEqual(
    entitlementFor({ tier: 'beta', now: at, limits: { free: 7 } }),
    { tier: 'beta', limit: 7, unlimited: false }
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
