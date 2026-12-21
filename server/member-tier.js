// 회원 등급 판정: 역할과 등급을 보고 이용 한도를 돌려준다.
//
// - #2528(대표 결정 12-11 04:54): 등급은 Free·Plus·Pro·Max이고 관리자 역할은 따로 둔다.
//   Max와 관리자는 모든 한도에서 무제한이다. 그 판정은 이 파일의 isUnlimited 한 곳이다.
//   한도를 세는 곳은 모두 이 함수(또는 이 함수를 쓰는 entitlementFor·createUnlimitedResolver)를
//   거친다. 화면은 서버가 준 값만 따른다.
// - 베타테스터·AI 고객·시험 계정은 Max로 본다. beta 등급은 없앴고, 표에 옛 beta 행이 남아 있으면
//   Max로 읽는다(등급 이름 바꾸기는 표 제약을 건드리지 않는다).
// - 일반 회원의 한도 숫자는 TIER_LIMITS 표에서만 읽는다. 지금은 free만 숫자가 있고
//   plus·pro·max는 나중에 이 표의 그 줄에 숫자만 넣으면 된다(호출 쪽 코드는 그대로 둔다).
// - 역할(admin·ai_customer·tester)이 있으면 등급으로 읽힌다(admin은 admin, 나머지는 max).
//   역할은 운영 권한이고 등급은 이용 범위라서, 이 판정만으로 두 축을 함께 본다.
// - #2592: 등급의 원본은 PADIEM이다. 판정 순서는 역할 → PADIEM 등급(padiemTier) → 러브트리 기록이다.
//   padiemTier가 없으면(키 없음·읽지 못함) 러브트리 기록으로 떨어진다. 운영 역할 판정은 그대로 러브트리가 한다.
// - 표에 등급 행이 없거나 만료일이 지났거나 모르는 등급이면 free로 본다.
import { ROLE_ADMIN, ROLE_AI_CUSTOMER, ROLE_TESTER } from './admin-roles.js';

export const TIERS = Object.freeze(['free', 'plus', 'pro', 'max']);
export const TIER_LIMITS = Object.freeze({
  free: 20,
  plus: null,
  pro: null,
  max: null
});

// #2441 사용자 글 번역의 하루 새 번역 횟수(대표 결정 12-10, 12-11 04:54 반영). 저장된 번역을 읽는 것은 세지 않는다.
// 대표 결정(12-12 18:30, 테스트 기간): 한도는 Free에만 둔다. Plus·Pro는 Max·관리자처럼 한도가 없다. 정식 서비스 전에 숫자를 다시 정한다.
// free 10회, plus·pro·max는 무제한이다. admin·ai_customer 등 역할은 entitlementFor가 한도 없음으로 본다.
export const TRANSLATION_TIER_LIMITS = Object.freeze({
  free: 10,
  plus: null,
  pro: null,
  max: null
});

// #2566 영상 검색의 하루 횟수. search.list 한 번이 100단위라 전체 하루 상한(9000단위·약 90번)을 나눠 쓴다.
// 유튜브 할당량 보호라 테스트 기간에도 유지(12-12 CTO).
export const SEARCH_TIER_LIMITS = Object.freeze({
  free: 5,
  plus: 20,
  pro: 50,
  max: null
});

/** B14 창구에 보내는 user_tier 값(B14 계약과 같은 글자). 판정은 러브트리 서버가 회원 정보로만 한다. */
export const B14_USER_TIERS = Object.freeze(['free', 'plus', 'pro', 'max', 'admin']);

/** 저장된 등급 이름 읽는 법: 옛 beta 행은 max, 그 밖의 모르는 값은 free다. 만료는 보지 않는다. */
export function normalizedTierOf(tier) {
  if (tier === 'beta') return 'max';
  return TIERS.includes(tier) ? tier : 'free';
}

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
export function effectiveTierOf({ tier = null, expiresAt = null, now = () => Date.now() } = {}) {
  const wanted = normalizedTierOf(tier);
  const expires = toTime(expiresAt);
  const at = toTime(now());
  return expires !== null && at !== null && expires <= at ? 'free' : wanted;
}

/** 역할이 등급으로 읽히는 이름. 관리자 역할은 admin, AI 고객·시험 계정은 max, 그 밖은 null이다. */
export function roleTierOf(role) {
  if (role === ROLE_ADMIN) return 'admin';
  if (role === ROLE_AI_CUSTOMER || role === ROLE_TESTER) return 'max';
  return null;
}

/** PADIEM 등급 이름. free·plus·pro·max만 등급으로 읽고 그 밖은 null이다(등급 없음으로 떨어진다). */
export function padiemTierOf(padiemTier) {
  return TIERS.includes(padiemTier) ? padiemTier : null;
}

/**
 * 등급이 어느 축에서 왔는지: 'role'(운영 역할) | 'padiem' | 'lovetree'(러브트리 자체 기록).
 * 운영센터 표시용이다 — 판정은 accountTierOf 한 곳이 하고 여기는 출처 이름만 붙인다.
 */
export function tierSourceOf({ role = null, padiemTier = null } = {}) {
  if (roleTierOf(role) !== null) return 'role';
  return padiemTierOf(padiemTier) !== null ? 'padiem' : 'lovetree';
}

/** 계정이 실제로 받는 등급 이름. 역할이 등급보다 앞선다(#2592: 역할 → PADIEM 등급 → 러브트리 기록). */
export function accountTierOf({ role = null, tier = null, expiresAt = null, padiemTier = null, now = () => Date.now() } = {}) {
  return roleTierOf(role) ?? padiemTierOf(padiemTier) ?? effectiveTierOf({ tier, expiresAt, now });
}

/**
 * #2528 무제한 판정 — 이 한 곳이 정한다.
 * 관리자 역할 또는 max 등급(역할로 max가 된 계정과 옛 beta 행 포함)이면 참이다.
 * 읽지 못한 값·모르는 값은 참이 되지 않는다(닫는 방향).
 */
export function isUnlimited({ role = null, tier = null, expiresAt = null, padiemTier = null, now = () => Date.now() } = {}) {
  const grade = accountTierOf({ role, tier, expiresAt, padiemTier, now });
  return grade === 'max' || grade === 'admin';
}

/** B14 창구에 실을 user_tier. 서버가 회원 정보로만 정한다(#2592: 역할 → PADIEM 등급 → 러브트리 기록). */
export function b14UserTier({ role = null, tier = null, expiresAt = null, padiemTier = null, now = () => Date.now() } = {}) {
  return accountTierOf({ role, tier, expiresAt, padiemTier, now });
}

/**
 * 계정의 이용 한도를 돌려준다.
 * @returns {{tier: string, limit: number|null, unlimited: boolean}}
 *   limit이 null이면 한도가 없는 것이다.
 */
export function entitlementFor({ role = null, tier = null, expiresAt = null, padiemTier = null, now = () => Date.now(), limits = TIER_LIMITS } = {}) {
  const effectiveTier = accountTierOf({ role, tier, expiresAt, padiemTier, now });
  if (isUnlimited({ role, tier, expiresAt, padiemTier, now })) return { tier: effectiveTier, limit: null, unlimited: true };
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
 * padiemTierReader 는 tierFor(accountId) → {tier, reason, ...} | null 만 있으면 된다(#2592).
 * 판정 순서는 역할 → PADIEM 등급 → 러브트리 기록이다. 역할이 있으면 PADIEM을 묻지 않는다.
 */
// #3067: 등급·역할 읽기는 곁가지다. 한 저장소·바깥 창구가 응답하지 않아도 이 값을 기다리는 요청(/api/account 등)이
// 끝없이 멈추면 안 되므로, 각 읽기에 기한을 두고 지나면 '없음'으로 닫는다(무제한이 되지 않는 쪽).
export const MEMBER_LOOKUP_TIMEOUT_MS = 800;
export const PADIEM_TIER_LOOKUP_TIMEOUT_MS = 2500;

function bounded(run, ms, fallback) {
  const limit = Number.isFinite(ms) && ms > 0 ? ms : MEMBER_LOOKUP_TIMEOUT_MS;
  return new Promise((resolve) => {
    let done = false;
    const finish = (value) => { if (done) return; done = true; clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => finish(fallback), limit);
    Promise.resolve().then(run).then(finish, () => finish(fallback));
  });
}

export function createUnlimitedResolver({ admin = null, tierRepo = null, padiemTierReader = null, productId, now = () => Date.now(), lookupTimeoutMs = MEMBER_LOOKUP_TIMEOUT_MS, padiemTimeoutMs = PADIEM_TIER_LOOKUP_TIMEOUT_MS } = {}) {
  if (typeof productId !== 'string' || !productId) throw new Error('제품 ID가 필요합니다.');
  async function load(subjectId) {
    let role = null;
    let row = null;
    try { role = admin && typeof admin.roleFor === 'function' ? await bounded(() => admin.roleFor({ productId, subjectId }), lookupTimeoutMs, null) : null; } catch { role = null; }
    try { row = tierRepo && typeof tierRepo.tierFor === 'function' ? await bounded(() => tierRepo.tierFor({ productId, subjectId }), lookupTimeoutMs, null) : null; } catch { row = null; }
    let padiem = null;
    if (roleTierOf(role) === null && padiemTierReader && typeof padiemTierReader.tierFor === 'function') {
      try { padiem = await bounded(() => padiemTierReader.tierFor(subjectId), padiemTimeoutMs, null); } catch { padiem = null; }
    }
    const padiemTier = padiemTierOf(padiem?.tier);
    return {
      role,
      tier: row?.tier ?? null,
      expiresAt: row?.expiresAt ?? null,
      padiemTier,
      padiemReason: typeof padiem?.reason === 'string' ? padiem.reason : null,
      tierSource: tierSourceOf({ role, padiemTier })
    };
  }
  return {
    load,
    async isUnlimited(subjectId) { return isUnlimited({ ...(await load(subjectId)), now }); },
    async userTier(subjectId) { return b14UserTier({ ...(await load(subjectId)), now }); },
    async entitlement(subjectId, { limits = TIER_LIMITS } = {}) { return entitlementFor({ ...(await load(subjectId)), now, limits }); },
    /** 운영센터 표시용: 지금 실제로 받는 등급과 그 출처(role|padiem|lovetree). */
    async describeTier(subjectId) {
      const standing = await load(subjectId);
      return {
        tier: accountTierOf({ ...standing, now }),
        tierSource: tierSourceOf(standing),
        padiemReason: standing.padiemReason
      };
    }
  };
}
