// #2351 3단계: 서버가 쓰기를 거절하면(403 member_write_restricted) 맨 위 창에 알린다 — 셸의 제재 안내(sanction-notice.mjs)가
// 이 신호를 받아 무엇을·왜·언제까지 막혔는지 연다. 안쪽 화면(iframe)에서 난 거절도 같은 출처의 맨 위 창으로 올린다.
export const WRITE_RESTRICTED_CODE = 'member_write_restricted';
export const WRITE_RESTRICTED_EVENT = 'lt41:write-restricted';

export function announceWriteRestricted(detail = {}) {
  let target = globalThis;
  try { if (globalThis.top && globalThis.top !== globalThis && globalThis.top.document) target = globalThis.top; } catch { target = globalThis; }
  try {
    const EventCtor = target.CustomEvent || globalThis.CustomEvent;
    if (EventCtor) target.dispatchEvent?.(new EventCtor(WRITE_RESTRICTED_EVENT, { detail }));
  } catch {}
}

/** API 응답 오류 코드가 쓰기 제한이면 알리고 true. */
export function noticeIfWriteRestricted(code, detail = {}) {
  if (code !== WRITE_RESTRICTED_CODE) return false;
  announceWriteRestricted(detail);
  return true;
}
