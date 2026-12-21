// PADIEM 등급 읽기(#2592): 등급의 원본은 PADIEM이다. 러브트리는 계정별로 등급을 묻고 짧게 들고 쓴다.
//
// 규격(Chat 쪽 API): POST {url}, 머리 X-Padiem-Tier-Read-Key 하나와 Content-Type만 싣는다.
// Cookie·Authorization·Origin이 붙으면 401이다(서버 간 호출 전용). 본문은 {"account_id": id} 하나만이고
// 쿼리 문자열은 쓰지 않는다. 200 {ok, tier, reason, cache_seconds}. 모르는 계정도 200 + free다.
// 오류 400·401·503은 본문 {"ok":false,"error":{"code":...}} — 본문은 로그에 남기지 않는다.
//
// 대체 순서: PADIEM 값(60초 캐시) → 마지막으로 받은 PADIEM 값 → 러브트리 자체 기록.
// 키가 없거나 미리보기 환경이면 아예 부르지 않고 null을 돌려 호출 쪽이 러브트리 기록을 쓴다.
// 이 모듈은 등급 이름만 돌려준다. 판정 순서(역할 먼저)는 member-tier.js가 정한다.
import { TIERS } from './member-tier.js';
import { logServerError } from './error-log.js';

export const PADIEM_TIER_READ_DEFAULT_URL = 'https://chat.padiem.net/api/ops/member-tier';
export const PADIEM_TIER_REASONS = Object.freeze(['approved', 'not_approved', 'no_member_record', 'invalid_member_record', 'no_chat_link']);
export const PADIEM_TIER_READ_TIMEOUT_MS = 2000;
export const PADIEM_TIER_READ_DEFAULT_CACHE_SECONDS = 60;

function cacheSecondsOf(value) {
  return Number.isFinite(value) && value > 0 ? Math.min(Math.floor(value), 3600) : PADIEM_TIER_READ_DEFAULT_CACHE_SECONDS;
}

/**
 * PADIEM 등급 읽기 도구.
 * tierFor(accountId) → {tier, reason, source:'padiem', cached, stale} | null
 * null이면 부르지 않았거나(키 없음·미리보기) 읽지 못한 것이다. 호출 쪽이 러브트리 기록으로 떨어진다.
 */
export function createPadiemTierReader({
  url = PADIEM_TIER_READ_DEFAULT_URL,
  key = '',
  fetchImpl = (...args) => fetch(...args),
  timeoutMs = PADIEM_TIER_READ_TIMEOUT_MS,
  now = () => Date.now(),
  preview = false,
  logError = logServerError
} = {}) {
  const readKey = typeof key === 'string' ? key.trim() : '';
  const enabled = Boolean(readKey) && preview !== true && typeof url === 'string' && url.trim() !== '';
  const cache = new Map(); // accountId → {tier, reason, expiresAt}
  const inflight = new Map(); // accountId → Promise

  const staleOf = (accountId) => {
    const hit = cache.get(accountId);
    return hit ? { tier: hit.tier, reason: hit.reason, source: 'padiem', cached: true, stale: true } : null;
  };

  async function fetchTier(accountId) {
    const controller = new AbortController();
    const budget = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : PADIEM_TIER_READ_TIMEOUT_MS;
    const timer = setTimeout(() => { try { controller.abort(); } catch { /* 무시 */ } }, budget);
    timer.unref?.();
    try {
      const response = await fetchImpl(String(url).trim(), {
        method: 'POST',
        headers: {
          'X-Padiem-Tier-Read-Key': readKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ account_id: accountId }),
        signal: controller.signal,
        redirect: 'error'
      });
      const status = Number(response?.status) || 0;
      if (status === 401) {
        // 키 문제다. 키·응답 본문·계정 식별자는 남기지 않고 코드만 운영 오류로 남긴다.
        const error = new Error('PADIEM 등급 읽기 키가 맞지 않아요.');
        error.code = 'padiem_tier_read_401';
        try { logError(error, 'lovetree-padiem-tier-read'); } catch { /* 기록 실패가 판정을 막지 않는다 */ }
        return staleOf(accountId);
      }
      if (!response?.ok || status !== 200) return staleOf(accountId);
      let data = null;
      try { data = await response.json(); } catch { return staleOf(accountId); }
      if (!data || data.ok !== true || !TIERS.includes(data.tier) || !PADIEM_TIER_REASONS.includes(data.reason)) {
        return staleOf(accountId);
      }
      const seconds = cacheSecondsOf(data.cache_seconds);
      cache.set(accountId, { tier: data.tier, reason: data.reason, expiresAt: now() + seconds * 1000 });
      return { tier: data.tier, reason: data.reason, source: 'padiem', cached: false, stale: false };
    } catch {
      return staleOf(accountId);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    enabled,
    async tierFor(accountId) {
      if (!enabled) return null;
      if (typeof accountId !== 'string' || !accountId) return null;
      const hit = cache.get(accountId);
      if (hit && hit.expiresAt > now()) {
        return { tier: hit.tier, reason: hit.reason, source: 'padiem', cached: true, stale: false };
      }
      let pending = inflight.get(accountId);
      if (!pending) {
        pending = fetchTier(accountId).finally(() => { inflight.delete(accountId); });
        inflight.set(accountId, pending);
      }
      // #3067: 바깥 창구가 응답도 거절도 없이 멈춘 채 남아도, 이 읽기는 기한 안에 반드시 끝난다.
      // (기한이 지나면 멈춘 약속을 붙잡고 있지 않도록 inflight 에서도 지운다 — 다음 요청은 새로 시도한다.)
      const guardMs = (Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : PADIEM_TIER_READ_TIMEOUT_MS) + 500;
      return new Promise((resolve) => {
        let done = false;
        const timer = setTimeout(() => {
          if (done) return; done = true;
          inflight.delete(accountId);
          resolve(staleOf(accountId));
        }, guardMs);
        pending.then((value) => {
          if (done) return; done = true; clearTimeout(timer); resolve(value);
        }, () => {
          if (done) return; done = true; clearTimeout(timer); resolve(staleOf(accountId));
        });
      });
    },
    clearCache() { cache.clear(); }
  };
}

/** 서버 환경값에서 읽기 도구를 만든다. 키가 없으면 부르지 않는 도구(enabled:false)를 돌려준다. */
export function padiemTierReaderFromEnv(env = process.env, options = {}) {
  const source = env && typeof env === 'object' ? env : {};
  const preview = options.preview === true
    || source.LOVETREE_PREVIEW === '1'
    || source.NODE_ENV === 'preview';
  return createPadiemTierReader({
    url: typeof source.PADIEM_TIER_READ_URL === 'string' && source.PADIEM_TIER_READ_URL.trim()
      ? source.PADIEM_TIER_READ_URL.trim()
      : PADIEM_TIER_READ_DEFAULT_URL,
    key: typeof source.PADIEM_TIER_READ_KEY === 'string' ? source.PADIEM_TIER_READ_KEY : '',
    preview,
    ...options,
    ...(options.preview === true ? { preview: true } : {})
  });
}
