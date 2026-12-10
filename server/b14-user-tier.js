// #2528: B14 창구(도우미·번역)에 user_tier 를 실을 때의 구버전 창구 호환.
// B14 가 이 필드를 아직 모르면 모르는 필드로 400(details: [{field:'user_tier', reason:'unknown_field'}])을 돌려준다.
// 그 거절이 오면 필드 없이 한 번 다시 보내고, 한동안은 처음부터 필드를 빼서 보낸다(창구가 배포되면 저절로 다시 싣는다).
export const B14_USER_TIER_FIELD = 'user_tier';
export const USER_TIER_RETRY_AFTER_MS = 5 * 60 * 1000;

export function createUserTierSupport({ now = () => Date.now(), retryAfterMs = USER_TIER_RETRY_AFTER_MS } = {}) {
  let unsupportedUntil = 0;
  return {
    shouldSend: () => now() >= unsupportedUntil,
    markUnsupported: () => { unsupportedUntil = now() + retryAfterMs; },
    markSupported: () => { unsupportedUntil = 0; }
  };
}

/** 창구의 400 본문이 'user_tier 는 모르는 필드'라고 말하는지. 다른 까닭의 400 은 거짓이다. */
export function rejectsUserTier(status, raw) {
  if (status !== 400) return false;
  try {
    const details = JSON.parse(raw)?.error?.details;
    return Array.isArray(details) && details.some((entry) => entry?.field === B14_USER_TIER_FIELD && entry?.reason === 'unknown_field');
  } catch { return false; }
}
