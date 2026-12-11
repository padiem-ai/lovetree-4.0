import { parsePrincipal } from './principal.js';

export const ACCOUNT_SEEN_DAY_MS = 24 * 60 * 60 * 1000;
const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000;
const CACHE_LIMIT = 4096;
const RETRY_MS = 60_000;

// 탈퇴 검사까지 통과한 인증 결과만 기록한다. 이 서버가 쓰기를 마친 시각과 다른 인스턴스가
// 기록한 시각을 둘 다 써서 다음 검사까지 아낀다. 저장소도 24시간 조건을 검사한다.
export function createAccountSeenAuth({ authenticate, repo, productId, now = Date.now, onError = () => {}, onUsage = null }) {
  const recent = new Map();
  return async (request) => {
    const verified = await authenticate(request);
    if (!verified || !request?.path?.startsWith('/api/')) return verified;

    const principal = parsePrincipal(verified, productId);
    const { subjectId } = principal;
    const time = now();
    const prior = recent.get(subjectId);
    if (prior?.pending) {
      await prior.pending;
    } else if (!prior || prior.nextAt <= time) {
      const entry = { nextAt: time + RETRY_MS, pending: null };
      recent.delete(subjectId);
      recent.set(subjectId, entry);
      if (recent.size > CACHE_LIMIT) recent.delete(recent.keys().next().value);

      entry.pending = Promise.resolve()
        .then(() => repo.recordSeen({ ...principal, seenAt: new Date(time) }))
        .then(lastSeenAt => {
          const recorded = Date.parse(lastSeenAt);
          if (Number.isFinite(recorded)) entry.nextAt = recorded + ACCOUNT_SEEN_DAY_MS;
          // #2407 3단계: 이번에 실제로 쓴 기록만 방문자 일별 개수에 넘긴다(개수만, id는 넘기지 않는다).
          if (recorded === time) { try { onUsage?.('visitors'); } catch { /* 세기 실패가 인증을 막지 않는다 */ } }
        })
        .catch(() => {
          try { onError(); } catch {}
        })
        .finally(() => { entry.pending = null; });
      await entry.pending;
    }
    return verified;
  };
}

// 한국 시각으로 끝난 하루를 본다. 진행 중인 날의 로그인과 메일 등록 순서에 영향받지 않는다.
export function createAccountEmailMonitor({ repo, productId, notifier, now = Date.now }) {
  let checkedEnd = null;
  let checking = false;
  return async function check() {
    const end = Math.floor((now() + SEOUL_OFFSET_MS) / ACCOUNT_SEEN_DAY_MS) * ACCOUNT_SEEN_DAY_MS - SEOUL_OFFSET_MS;
    if (!notifier.enabled || checkedEnd === end || checking) return null;

    checking = true;
    try {
      const start = end - ACCOUNT_SEEN_DAY_MS;
      const counts = await repo.activityBetween({ productId, start: new Date(start), end: new Date(end) });
      if (counts.newAccounts > 0 && counts.emailWrites === 0) {
        const day = new Date(start + SEOUL_OFFSET_MS).toISOString().slice(0, 10);
        await notifier.notify({ kind: 'account_email_gap', audience: 'real', sourceId: 'account-email-gap-' + day });
      }
      checkedEnd = end;
      return counts;
    } finally {
      checking = false;
    }
  };
}
