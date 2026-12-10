// 회원 등급 판정: 역할과 등급을 보고 이용 한도를 돌려준다.
//
// - #2528(대표 결정 12-11): 관리자·AI 고객·베타 표시 회원은 모든 한도에서 무제한이다. 그 판정은
//   이 파일의 isUnlimited 한 곳이다. 한도를 세는 곳은 모두 이 함수(또는 이 함수를 쓰는
//   entitlementFor·createUnlimitedResolver)를 거친다. 화면은 서버가 준 값만 따른다.
// - 일반 회원의 한도 숫자는 TIER_LIMITS 표에서만 읽는다. 지금은 free만 숫자가 있고
//   plus·pro·max는 나중에 이 표의 그 줄에 숫자만 넣으면 된다(호출 쪽 코드는 그대로 둔다).
// - 역할(admin·ai_customer·tester)이 있으면 등급과 상관없이 한도가 없다. 역할은 운영 권한이고
//   등급은 이용 범위라서, 이 판정만으로 두 축을 함께 본다.
// - 표에 등급 행이 없거나 만료일이 지났거나 모르는 등급이면 free로 본다.
import { ROLES, ROLE_ADMIN, ROLE_AI_CUSTOMER } from './admin-roles.js';

export const TIERS = Object.freeze(['free', 'beta', 'plus', 'pro', 'max']);
export const TIER_LIMITS = Object.freeze({
  free: 20,
  beta: null,
  plus: null,
  pro: null,
  max: null
});

// #2441 사용자 글 번역의 하루 새 번역 횟수(대표 결정 12-10). 저장된 번역을 읽는 것은 세지 않는다.
// free 10회, 유료(plus·pro·max)는 남용만 막는 높은 상한 500회, beta는 무제한이다. admin·ai_customer 등 역할은 entitlementFor가 한도 없음으로 본다.
export const TRANSLATION_TIER_LIMITS = Object.freeze({
  free: 10,
  beta: null,
  plus: 500,
  pro: 500,
  max: 500
});

/** B14 창구에 보내는 user_tier 값(B14 계약과 같은 글자). 판정은 러브트리 서버가 회원 정보로만 한다. */
export const B14_USER_TIERS = Object.freeze(['member', 'beta', 'ai_customer', 'admin']);

function toTime(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : null;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

/** 지금 유효한 등급 이름. 모르는 등급이거나 만료일이 지났으면 free다. */
function effectiveTierOf({ tier = null, expiresAt = null, now = () => Date.now() } = {}) {
  const wanted = TIERS.includes(tier) ? tier : 'free';
  const expires = toTime(expiresAt);
  const at = toTime(now());
  return expires !== null && at !== null && expires <= at ? 'free' : wanted;
}

/** 베타 표시가 지금 유효한지(등급 beta, 만료 전). 운영센터 표시와 무제한 판정이 같은 답을 쓴다. */
export function hasBetaMark({ tier = null, expiresAt = null, now = () => Date.now() } = {}) {
  return effectiveTierOf({ tier, expiresAt, now }) === 'beta';
}

/**
 * #2528 무제한 판정 — 이 한 곳이 정한다.
 * 관리자·AI 고객·시험 계정 역할이 있거나, 베타 표시(등급 beta, 만료 전)가 있으면 참이다.
 * 읽지 못한 값·모르는 값은 참이 되지 않는다(닫는 방향).
 */
export function isUnlimited({ role = null, tier = null, expiresAt = null, now = () => Date.now() } = {}) {
  if (ROLES.includes(role)) return true;
  return hasBetaMark({ tier, expiresAt, now });
}

/** B14 창구에 실을 user_tier. 무제한이면 member가 아니다. 서버가 회원 정보로만 정한다. */
export function b14UserTier({ role = null, tier = null, expiresAt = null, now = () => Date.now() } = {}) {
  if (role === ROLE_ADMIN) return 'admin';
  if (role === ROLE_AI_CUSTOMER) return 'ai_customer';
  return isUnlimited({ role, tier, expiresAt, now }) ? 'beta' : 'member';
}

/**
 * 계정의 이용 한도를 돌려준다.
 * @returns {{tier: string, limit: number|null, unlimited: boolean}}
 *   limit이 null이면 한도가 없는 것이다.
 */
export function entitlementFor({ role = null, tier = null, expiresAt = null, now = () => Date.now(), limits = TIER_LIMITS } = {}) {
  const effectiveTier = effectiveTierOf({ tier, expiresAt, now });
  if (isUnlimited({ role, tier, expiresAt, now })) return { tier: effectiveTier, limit: null, unlimited: true };
  const table = limits && typeof limits === 'object' ? limits : TIER_LIMITS;
  // 표의 null만 무제한이다. undefined·NaN·글자 같은 이상한 값은 free 한도로 닫는다(fail closed).
  const limitOf = (value) => (value === null ? null : Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined);
  let limit = limitOf(effectiveTier in table ? table[effectiveTier] : undefined);
  if (limit === undefined) limit = limitOf(table.free);
  if (limit === undefined) limit = TIER_LIMITS.free;
  return { tier: effectiveTier, limit, unlimited: limit === null };
}

/**
 * 계정 하나의 역할·등급을 읽어 무제한 여부를 알려 주는 읽기 도구. 한도를 세는 서버 코드가 쓴다.
 * 읽다가 실패하면 역할·등급이 없는 것으로 본다(무제한이 되지 않는다).
 * tierRepo 는 tierFor({productId, subjectId}) → {tier, expiresAt} | null 만 있으면 된다.
 */
export function createUnlimitedResolver({ admin = null, tierRepo = null, productId, now = () => Date.now() } = {}) {
  if (typeof productId !== 'string' || !productId) throw new Error('제품 ID가 필요합니다.');
  async function load(subjectId) {
    let role = null;
    let row = null;
    try { role = admin && typeof admin.roleFor === 'function' ? await admin.roleFor({ productId, subjectId }) : null; } catch { role = null; }
    try { row = tierRepo && typeof tierRepo.tierFor === 'function' ? await tierRepo.tierFor({ productId, subjectId }) : null; } catch { row = null; }
    return { role, tier: row?.tier ?? null, expiresAt: row?.expiresAt ?? null };
  }
  return {
    load,
    async isUnlimited(subjectId) { return isUnlimited({ ...(await load(subjectId)), now }); },
    async userTier(subjectId) { return b14UserTier({ ...(await load(subjectId)), now }); },
    async entitlement(subjectId, { limits = TIER_LIMITS } = {}) { return entitlementFor({ ...(await load(subjectId)), now, limits }); }
  };
}
