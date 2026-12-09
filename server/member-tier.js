// 회원 등급 판정: 역할과 등급을 보고 이용 한도를 돌려준다.
//
// - 등급 한도는 TIER_LIMITS 표에서만 읽는다. 등급 이름으로 한도 없음을 정하지 않는다.
//   지금은 free만 숫자가 있고 나머지는 없음(null)이다. 나중에 한도가 생기는 등급은
//   이 표의 그 줄에 숫자만 넣으면 된다(호출 쪽 코드는 그대로 둔다).
// - 역할(admin·ai_customer·tester)이 있으면 등급과 상관없이 한도가 없다. 역할은 운영 권한이고
//   등급은 이용 범위라서, 이 판정만으로 두 축을 함께 본다.
// - 표에 등급 행이 없거나 만료일이 지났거나 모르는 등급이면 free로 본다.
import { ROLES } from './admin-roles.js';

export const TIERS = Object.freeze(['free', 'beta', 'plus', 'pro', 'max']);
export const TIER_LIMITS = Object.freeze({
  free: 20,
  beta: null,
  plus: null,
  pro: null,
  max: null
});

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

/**
 * 계정의 이용 한도를 돌려준다.
 * @returns {{tier: string, limit: number|null, unlimited: boolean}}
 *   limit이 null이면 한도가 없는 것이다.
 */
export function entitlementFor({ role = null, tier = null, expiresAt = null, now = () => Date.now(), limits = TIER_LIMITS } = {}) {
  const wanted = TIERS.includes(tier) ? tier : 'free';
  const expires = toTime(expiresAt);
  const at = toTime(now());
  const effectiveTier = expires !== null && at !== null && expires <= at ? 'free' : wanted;
  if (ROLES.includes(role)) return { tier: effectiveTier, limit: null, unlimited: true };
  const table = limits && typeof limits === 'object' ? limits : TIER_LIMITS;
  // 표의 null만 무제한이다. undefined·NaN·글자 같은 이상한 값은 free 한도로 닫는다(fail closed).
  const limitOf = (value) => (value === null ? null : Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined);
  let limit = limitOf(effectiveTier in table ? table[effectiveTier] : undefined);
  if (limit === undefined) limit = limitOf(table.free);
  if (limit === undefined) limit = TIER_LIMITS.free;
  return { tier: effectiveTier, limit, unlimited: limit === null };
}
