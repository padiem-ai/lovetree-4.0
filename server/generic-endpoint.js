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

// #2880: 옛 B14 길로 되돌림이 없어졌다 — 일반 창구 실패 한 줄 기록만 남는다(종전 [lovetree-ai-fallback] 기록 자리를 합쳤다).
function fallbackField(value, fallback) {
  const clean = String(value ?? '').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 40);
  return clean || fallback;
}

/** 일반 창구 실패 한 줄 기록 — 기능 이름과 이유만. 값·키·주소·본문은 싣지 않는다. */
export function logGenericFailure(record, log = (line, payload) => console.warn(line, payload)) {
  const feature = fallbackField(record?.feature, 'unknown');
  const reason = fallbackField(record?.reason, 'unavailable');
  try { log('[lovetree-ai-generic-failure]', JSON.stringify({ feature, reason })); } catch { /* 기록 실패가 응답을 막지 않는다 */ }
}
