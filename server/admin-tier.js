import { ApiError } from './errors.js';
import { logServerError } from './error-log.js';
import { parsePrincipal } from './principal.js';
import { ROLE_ADMIN } from './admin-roles.js';
import { effectiveTierOf, normalizedTierOf } from './member-tier.js';

/**
 * 운영센터 '등급 정하기'(#2528, 대표 결정 12-11 04:54). 관리자만 회원의 등급을 Free·Plus·Pro·Max 중에서 정한다.
 * - 등급 정하기 = 회원 등급 표(lovetree_product_tiers) 행을 바꾸는 일이다. free는 행 없음, 나머지는 그 등급 행이다.
 * - 옛 beta 행은 max로 읽힌다. 행을 옮기거나 표 제약을 바꾸지 않는다.
 * - 정하고 바꾼 기록은 등급 이력 표(lovetree_product_tier_audit)에 누가·언제·무엇을·얼마나에서 얼마로·이유와 함께 남는다.
 * - 이미 그 등급이면 기록을 더하지 않는다.
 * - 판정은 서버 한 곳(isUnlimited)이 하고, 이 파일은 등급을 정하기만 한다.
 */
const SUBJECT = /^sub_[A-Za-z0-9_-]{1,128}$/;
export const TIER_REASON_MAX = 200;
export const TIER_HISTORY_LIMIT = 10;
export const ADMIN_TIERS = Object.freeze(['free', 'plus', 'pro', 'max']);
const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
const ROUTE = /^\/api\/admin\/customers\/(sub_[A-Za-z0-9_-]{1,128})\/tier$/;

const maskSubject = (value) => {
  const raw = String(value ?? '');
  return SUBJECT.test(raw) ? `sub_…${raw.slice(-4)}` : '';
};

export function tierView({ row, history = [], now = () => Date.now() } = {}) {
  const tier = effectiveTierOf({ tier: row?.tier, expiresAt: row?.expiresAt, now });
  const on = Boolean(row) && tier !== 'free';
  return {
    tier,
    since: on ? row.updatedAt ?? null : null,
    byMasked: on ? maskSubject(row.grantedBy) : '',
    history: (Array.isArray(history) ? history : []).slice(0, TIER_HISTORY_LIMIT).map((entry) => ({
      action: entry.action === 'revoke' ? 'revoke' : 'assign',
      fromTier: normalizedTierOf(entry.previousTier),
      toTier: normalizedTierOf(entry.tier),
      at: entry.changedAt ?? null,
      byMasked: maskSubject(entry.actorSubjectId),
      reason: typeof entry.reason === 'string' ? entry.reason : ''
    }))
  };
}

export function createAdminTierService({ repo, customersRepo = null, productId, admin, now = () => Date.now() } = {}) {
  if (!repo || typeof repo.setTier !== 'function' || typeof repo.tierFor !== 'function') throw new Error('회원 등급 저장소가 필요합니다.');
  if (!admin || typeof admin.roleFor !== 'function') throw new Error('admin roles가 필요합니다');
  if (typeof productId !== 'string' || !productId) throw new Error('productId가 필요합니다');

  async function asAdmin(principal) {
    const role = await admin.roleFor(principal);
    if (role !== ROLE_ADMIN) throw new ApiError(403, 'admin_forbidden', '관리자만 바꿀 수 있어요.');
    return principal;
  }
  function checkSubject(subjectId) {
    if (typeof subjectId !== 'string' || !SUBJECT.test(subjectId)) throw new ApiError(400, 'invalid_subject', '고객 계정 식별자가 올바르지 않아요.');
    return subjectId;
  }
  function cleanReason(value) {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string') throw new ApiError(400, 'tier_reason_invalid', '이유는 글자로 적어 주세요.');
    const text = value.trim();
    if (!text) return null;
    if (text.length > TIER_REASON_MAX) throw new ApiError(400, 'tier_reason_invalid', `이유는 ${TIER_REASON_MAX}자까지 적을 수 있어요.`);
    return text;
  }
  async function stateOf(subjectId) {
    const row = await repo.tierFor({ productId, subjectId });
    const history = await repo.historyOf({ productId, subjectId, limit: TIER_HISTORY_LIMIT });
    return tierView({ row, history, now });
  }

  return {
    async state(principal, subjectId) {
      await asAdmin(principal);
      return stateOf(checkSubject(subjectId));
    },

    /** 등급을 정한다. 이미 그 등급이면 기록 없이 changed:false 로 답한다. */
    async set(principal, subjectId, tier, reason) {
      await asAdmin(principal);
      checkSubject(subjectId);
      if (!ADMIN_TIERS.includes(tier)) throw new ApiError(400, 'invalid_tier', '등급은 Free·Plus·Pro·Max 중에서 골라 주세요.');
      const note = cleanReason(reason);
      if (tier !== 'free' && customersRepo && typeof customersRepo.detail === 'function') {
        const account = await customersRepo.detail({ productId, subjectId });
        if (!account) throw new ApiError(404, 'customer_not_found', '그 고객 계정을 찾을 수 없어요.');
      }
      const result = await repo.setTier({ productId, subjectId, tier, actorSubjectId: principal.subjectId, reason: note });
      if (!result?.ok) throw new ApiError(409, 'tier_conflict', '등급을 바꾸지 못했어요.');
      return { ...(await stateOf(subjectId)), changed: result.changed === true };
    }
  };
}

export function createAdminTierHandler({ authenticate, service, productId } = {}) {
  if (typeof authenticate !== 'function') throw new Error('authenticate가 필요합니다');
  if (!service) throw new Error('service가 필요합니다');
  if (typeof productId !== 'string' || !productId) throw new Error('productId가 필요합니다');

  function readJson(request) {
    const raw = request?.body;
    if (raw === undefined || raw === null || raw === '') return {};
    try {
      const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch { throw new ApiError(400, 'invalid_json', '요청 내용을 읽을 수 없어요.'); }
  }

  async function handle(request) {
    const { method = 'GET', path = '' } = request ?? {};
    const match = ROUTE.exec(String(path));
    if (!match) throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
    if (!['GET', 'PUT'].includes(method)) throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    let verified;
    try { verified = await authenticate(request ?? {}); }
    catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제를 만났어요.');
    }
    const principal = parsePrincipal(verified, productId);
    if (method === 'GET') return { status: 200, body: { ok: true, ...(await service.state(principal, match[1])) }, headers: NO_STORE };
    const body = readJson(request);
    return { status: 200, body: { ok: true, ...(await service.set(principal, match[1], body.tier, body.reason)) }, headers: NO_STORE };
  }

  return async (request) => {
    try { return await handle(request); }
    catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: NO_STORE };
      logServerError(error, 'lovetree-admin-tier');
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
