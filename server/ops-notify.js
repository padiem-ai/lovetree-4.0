import { ROLE_AI_CUSTOMER, ROLE_TESTER } from './admin-roles.js';

// 새 의견·신고가 저장된 뒤 운영 알림 받는 문(Chat)으로 한 건을 보낸다(#2039).
// 주소·키·신고 종류는 환경 설정에서 읽는다. 주소나 키가 없으면 아무것도 보내지 않는다.
// 호출하는 쪽은 저장이 끝난 뒤 부르고 기다리지 않는다. 보내기 실패는 손님 요청에 영향을 주지 않는다.

export const OPS_NOTIFY_URL_ENV = 'LOVETREE_OPS_NOTIFY_URL';
export const OPS_NOTIFY_KEY_ENV = 'LOVETREE_OPS_NOTIFY_KEY';
export const OPS_NOTIFY_REPORT_KIND_ENV = 'LOVETREE_OPS_NOTIFY_REPORT_KIND';
export const OPS_NOTIFY_KEY_HEADER = 'X-Padiem-Ops-Notify-Key';
// Chat 알림 공개 주소 앞의 Cloudflare 가 라이브러리 기본 User-Agent 를 막을 수 있어(1010) 이름 있는 값을 붙인다.
export const OPS_NOTIFY_USER_AGENT = 'padiem-lovetree-ops/1.0';
export const OPS_SITE = 'lovetree';
export const OPS_AUDIENCES = Object.freeze(['real', 'ai']);
export const OPS_BODY_MAX_BYTES = 4096;
export const OPS_TIMEOUT_MS = 3000;
// 처음 보내고 실패하면 30초·5분 뒤에 한 번씩 더 보낸다. 모두 세 번까지다(메모리에서만 다시 보낸다).
export const OPS_RETRY_DELAYS_MS = Object.freeze([30_000, 300_000]);

const SOURCE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const SEEN_LIMIT = 5000;

export function audienceForRole(role) {
  if (role === ROLE_TESTER) return null;
  return role === ROLE_AI_CUSTOMER ? 'ai' : 'real';
}

// 신고 저장 뒤 보내는 알림은 역할 조회나 전송이 실패해도 저장 응답을 막지 않는다.
export function createReportNotifier({ opsNotify, admin, productId }) {
  return (subjectId, reportId) => {
    if (!opsNotify || !reportId) return;
    void (async () => {
      const audience = audienceForRole(admin ? await admin.roleFor({ productId, subjectId }) : null);
      if (!audience) return;
      // 이야기책 신고 번호의 점은 알림 번호에 쓸 수 없다. 책 주소가 아닌 신고 번호만 쓴다.
      const sourceId = 'rp-' + String(reportId).replace(/^sb\./, 'sb-');
      await opsNotify.notify({ kind: 'report', audience, sourceId });
    })().catch(() => {});
  };
}

// 호출하는 쪽의 종류(feedback_new·feedback_append·report)를 받는 쪽의 종류·정해진 제목으로 바꾼다.
// 제목은 이 표의 문구뿐이다. 의견 내용·이름·이메일·아이디는 여기로 들어오지 않는다.
export function shapeOpsEvent(kind, reportKind = 'feedback_new') {
  if (kind === 'feedback_new') return { kind: 'feedback_new', title: '새 의견 1건' };
  if (kind === 'feedback_append') return { kind: 'feedback_append', title: '의견에 덧붙임 1건' };
  if (kind === 'account_email_gap') return { kind: 'feedback_new', title: '[계정] 새 계정 확인 · 메일 기록 0건' };
  // #2845: DB 백업·되살리기 시험 실패 알림 — 받는 쪽 종류는 기존 'feedback_new' 그대로, 제목만 구분한다.
  if (kind === 'backup_failed') return { kind: 'feedback_new', title: '[운영] DB 일일 백업 실패' };
  if (kind === 'restore_check_failed') return { kind: 'feedback_new', title: '[운영] DB 되살리기 시험 실패' };
  if (kind === 'ai_generic_smoke_failed') return { kind: 'feedback_new', title: '[운영] AI 일반 창구 시험 실패' };
  if (kind === 'report') {
    return reportKind === 'report_new'
      ? { kind: 'report_new', title: '새 신고 1건' }
      : { kind: 'feedback_new', title: '[신고] 새 신고 1건' };
  }
  return null;
}

function acceptableUrl(value) {
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:') return true;
    return parsed.protocol === 'http:' && LOOPBACK.has(parsed.hostname);
  } catch {
    return false;
  }
}

const defaultLog = (line) => console.error(line);
const defaultSetTimer = (fn, ms) => {
  const timer = setTimeout(fn, ms);
  timer?.unref?.();
  return timer;
};

export function createOpsNotifier({
  env = process.env,
  url = env[OPS_NOTIFY_URL_ENV],
  key = env[OPS_NOTIFY_KEY_ENV],
  reportKind = env[OPS_NOTIFY_REPORT_KIND_ENV],
  fetchImpl = globalThis.fetch,
  setTimer = defaultSetTimer,
  clearTimer = (timer) => clearTimeout(timer),
  timeoutMs = OPS_TIMEOUT_MS,
  retryDelaysMs = OPS_RETRY_DELAYS_MS,
  log = defaultLog
} = {}) {
  const enabled = typeof url === 'string' && url.trim() !== ''
    && typeof key === 'string' && key.trim() !== ''
    && acceptableUrl(url)
    && typeof fetchImpl === 'function';
  const seen = new Set();
  const retries = new Set();

  function remember(dedupeKey) {
    seen.add(dedupeKey);
    if (seen.size > SEEN_LIMIT) seen.delete(seen.values().next().value);
  }

  function scheduleRetry(delayMs, job) {
    const timer = setTimer(() => {
      retries.delete(timer);
      return job();
    }, delayMs);
    retries.add(timer);
  }

  // 한 번 보낸다. 시간 상한(timeoutMs)을 넘기면 중단 신호를 준다. 응답 본문은 읽지 않고 버린다.
  async function post(body) {
    const controller = new AbortController();
    const deadline = setTimer(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': OPS_NOTIFY_USER_AGENT, [OPS_NOTIFY_KEY_HEADER]: key },
        body,
        signal: controller.signal
      });
      if (response?.body && typeof response.body.cancel === 'function') response.body.cancel().catch(() => {});
      return { status: Number(response?.status) || 0, network: false };
    } catch {
      return { status: 0, network: true };
    } finally {
      clearTimer(deadline);
    }
  }

  // 2xx 는 끝. 시간 초과·연결 실패·5xx 는 다시 보낼 만하다. 400·401 과 나머지는 다시 보내지 않는다.
  function verdictOf({ status, network }) {
    if (status >= 200 && status < 300) return 'done';
    if (network || (status >= 500 && status <= 599)) return 'retry';
    return 'stop';
  }

  async function attempt(body, kind, step) {
    const result = await post(body);
    const verdict = verdictOf(result);
    if (verdict === 'done') return { sent: true, status: result.status };
    if (verdict === 'retry' && step < retryDelaysMs.length) {
      scheduleRetry(retryDelaysMs[step], () => attempt(body, kind, step + 1).catch(() => {}));
      return { sent: false, reason: 'retry_scheduled', status: result.status || null };
    }
    // 서버 기록에는 한 줄만. 키·본문·내부 번호는 적지 않는다.
    try {
      log(`[ops-notify] 보내지 못함 kind=${kind} 횟수=${step + 1} 결과=${result.status || '연결 실패'}`);
    } catch {
      // 기록 실패가 알림 흐름을 바꾸지 않는다.
    }
    return { sent: false, reason: verdict === 'retry' ? 'gave_up' : 'rejected', status: result.status || null };
  }

  return {
    enabled,
    // 다시 보내기로 기다리는 건수.
    get pending() { return retries.size; },
    async notify({ kind, audience, sourceId } = {}) {
      if (!enabled) return { sent: false, reason: 'disabled' };
      const shaped = shapeOpsEvent(kind, reportKind);
      if (!shaped) return { sent: false, reason: 'invalid_kind' };
      if (!OPS_AUDIENCES.includes(audience)) return { sent: false, reason: 'invalid_audience' };
      if (typeof sourceId !== 'string' || !SOURCE_ID.test(sourceId)) return { sent: false, reason: 'invalid_source_id' };
      const dedupeKey = [shaped.kind, audience, sourceId].join('\u0000');
      if (seen.has(dedupeKey)) return { sent: false, reason: 'duplicate' };
      remember(dedupeKey);
      const body = JSON.stringify({ site: OPS_SITE, kind: shaped.kind, audience, title: shaped.title, source_id: sourceId });
      if (Buffer.byteLength(body) > OPS_BODY_MAX_BYTES) return { sent: false, reason: 'too_large' };
      return attempt(body, shaped.kind, 0);
    },
    close() {
      for (const timer of retries) clearTimer(timer);
      retries.clear();
    }
  };
}
