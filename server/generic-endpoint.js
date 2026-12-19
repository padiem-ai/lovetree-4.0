// 일반 창구(B14 generic) 주소 규칙 — 번역·스카우트 초안·자동 검토·도우미 JSON 이 한 곳을 같이 쓴다.
// - https 는 그대로 허용한다.
// - http 는 같은 컴2 안의 B14(루프백: 127.0.0.1·localhost·::1)일 때만 허용한다.
// - 그 밖의 http, 사용자명·비밀번호가 든 주소, 쿼리·해시가 붙은 주소, 다른 프로토콜은 거절한다.
export const GENERIC_LOOPBACK_HOSTS = Object.freeze(['127.0.0.1', 'localhost', '[::1]']);

export function allowedGenericEndpoint(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return false;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return false;
  if (parsed.protocol === 'https:') return true;
  return parsed.protocol === 'http:' && GENERIC_LOOPBACK_HOSTS.includes(parsed.hostname);
}

// 규칙을 지난 주소에 창구 작업 경로(taskPath)를 붙여 돌려준다. 규칙에 맞지 않으면 빈 문자열.
export function genericTaskEndpoint(value, taskPath) {
  if (!allowedGenericEndpoint(value)) return '';
  const base = String(value ?? '').trim().replace(/\/+$/, '');
  return base.endsWith(taskPath) ? base : base + taskPath;
}

// 일반 창구 장애 되돌림 공용 판정 — 다섯 기능(번역·스카우트 초안·커뮤니티 검토·도우미 JSON·도우미 대화)이 함께 쓴다.
// 5xx·연결 실패·시간 초과만 옛 길로 한 번 되돌린다. 4xx(잘못된 요청·형식·한도)는 되돌리지 않는다.
export function httpGenericFallback(status) {
  const code = Number(status);
  if (Number.isInteger(code) && code >= 500 && code <= 599) return { fallback: true, reason: `http_${code}` };
  if (Number.isInteger(code) && code >= 400 && code <= 499) return { fallback: false, reason: `http_${code}` };
  return { fallback: false, reason: 'unexpected_status' };
}

export function shouldFallbackGeneric(reason) {
  const text = String(reason ?? '').trim();
  if (text === 'timeout' || text === 'unreachable') return true;
  const match = /^http_(\d{3})$/.exec(text);
  return !!match && Number(match[1]) >= 500 && Number(match[1]) <= 599;
}

function fallbackField(value, fallback) {
  const clean = String(value ?? '').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 40);
  return clean || fallback;
}

/** 되돌림 한 줄 기록 — 기능 이름과 이유만. 값·키·주소·본문은 싣지 않는다. */
export function logGenericFallback(record, log = (line, payload) => console.warn(line, payload)) {
  const feature = fallbackField(record?.feature, 'unknown');
  const reason = fallbackField(record?.reason, 'unavailable');
  try { log('[lovetree-ai-fallback]', JSON.stringify({ feature, reason })); } catch { /* 기록 실패가 응답을 막지 않는다 */ }
}

/** 옛 길이 없어 되돌리지 못한 시간 초과·5xx·연결 실패 한 줄 기록 — 기능 이름과 이유만. */
export function logGenericFailure(record, log = (line, payload) => console.warn(line, payload)) {
  const feature = fallbackField(record?.feature, 'unknown');
  const reason = fallbackField(record?.reason, 'unavailable');
  try { log('[lovetree-ai-generic-failure]', JSON.stringify({ feature, reason })); } catch { /* 기록 실패가 응답을 막지 않는다 */ }
}

/**
 * 일반 창구 호출 하나를 옛 길로 되돌릴지 판단하고, 되돌릴 때는 옛 길을 한 번 부른다.
 * generic/fallback 이 던진 오류도 그대로 돌려준다 — 부르는 쪽의 기존 실패 처리를 유지한다.
 * classify({ value, error }) → null(성공) 또는 { fallback, reason }.
 */
export async function runWithGenericFallback({ feature, generic, fallback, fallbackAvailable = false, classify = null, log = null } = {}) {
  let value;
  let error = null;
  try { value = await generic(); }
  catch (caught) { error = caught; }
  let decision = null;
  try { decision = typeof classify === 'function' ? classify({ value, error }) : null; } catch { decision = null; }
  const reason = fallbackField(decision?.reason, 'unavailable');
  const retry = decision?.fallback === true && shouldFallbackGeneric(reason);
  if (!retry) {
    if (error) throw error;
    return value;
  }
  if (!fallbackAvailable) {
    logGenericFailure({ feature, reason }, log || undefined);
    if (error) throw error;
    return value;
  }
  logGenericFallback({ feature, reason }, log || undefined);
  return await fallback();
}
