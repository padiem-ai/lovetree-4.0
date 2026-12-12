import { ApiError } from './errors.js';

/**
 * 운영센터 '한눈에' 전체 숫자 (#655 2차).
 *
 * 1차는 이미 화면이 부르던 응답에서 숫자를 모았고, 2차는 서버 저장소가 직접 센다.
 * 세는 자리는 `repo.aggregate({ productId, since })` 하나다 — PostgreSQL 은 집계 SQL 한 번,
 * 시험용 메모리 저장소는 같은 계약을 자바스크립트로 흉내 낸다. 이 파일은 그 결과를
 * 화면이 읽기 좋은 모양으로 다듬고 '실제 사용자'·'AI 명예회원'·'시험 계정'(#671)으로 나눈다.
 * 시험 계정은 운영센터 숫자에서만 갈라 보이고, 남에게 보이는 공개 화면에는 표시하지 않는다.
 *
 * 개인정보는 다루지 않는다: 저장소에서 돌아오는 것은 숫자뿐이고, 응답에도 숫자만 실린다
 * (이메일·이름·아이디·subject 를 담을 자리를 만들지 않는다). #743에서 예외는 트리 계열 카드의
 * '제목 목록' 하나다 — 트리 제목(최대 20)만 싣고, 이메일·subject·고객 이름은 여전히 싣지 않는다.
 *
 * accounts는 인증된 요청을 보냈거나 이전 메일 기록에 있는 계정이다. accounts.new는 두 기록에서
 * 가장 이른 시각이 집계 기간 안인 계정이다.
 */

export const STATS_WINDOW_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** 집계 값이 없거나 이상해도 화면에는 안전한 음이 아닌 정수만 오른다. */
function count(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : 0;
}

/** 한 묶음(전체·실제 사용자·AI 명예회원·시험 계정). 셋은 겹치지 않고 전체 = 셋의 합(#671). */
function split(rawReal, rawAi, rawTester) {
  const real = count(rawReal);
  const aiTester = count(rawAi);
  const tester = count(rawTester);
  return { total: real + aiTester + tester, real, aiTester, tester };
}

/** #743: 트리 계열 카드의 제목 목록. 글자만 남기고 최대 20개로 끊는다 — 숫자를 지어내지 않는다. */
function titles(value) {
  return Array.isArray(value)
    ? value.map((item) => String(item ?? '').trim()).filter(Boolean).slice(0, 20)
    : [];
}

/** #2407: YouTube 사용량은 호출부(server/youtube-data.js)의 usage()·quota()만 읽는다 — 새 계약을 만들지 않는다. */
export function youtubeUsageOf(client) {
  if (!client || typeof client.usage !== 'function' || typeof client.quota !== 'function') return null;
  let usage;
  let quota;
  try { usage = client.usage(); quota = client.quota(); } catch { return null; }
  const kindOf = (value) => ({
    requests: count(value?.requests),
    calls: count(value?.calls),
    units: count(value?.units),
    cacheHits: count(value?.cacheHits)
  });
  return {
    date: typeof usage?.date === 'string' && usage.date ? usage.date : '',
    totalUnits: count(usage?.totalUnits),
    cap: count(quota?.cap),
    remaining: count(quota?.remaining),
    blocked: quota?.blocked === true || usage?.blocked === true,
    resetsAt: typeof usage?.resetsAt === 'string' ? usage.resetsAt : (typeof quota?.resetsAt === 'string' ? quota.resetsAt : ''),
    kinds: {
      videos: kindOf(usage?.kinds?.videos),
      playlistItems: kindOf(usage?.kinds?.playlistItems),
      commentThreads: kindOf(usage?.kinds?.commentThreads),
      search: kindOf(usage?.kinds?.search)
    }
  };
}

export function createAdminStatsService({ repo, productId, now = () => new Date(), windowDays = STATS_WINDOW_DAYS, youtubeClient = null } = {}) {
  if (!productId || typeof productId !== 'string') throw new Error('제품 ID가 필요합니다.');
  if (!repo || typeof repo.aggregate !== 'function') throw new Error('숫자 저장소가 필요합니다.');
  const days = Number.isSafeInteger(windowDays) && windowDays > 0 ? windowDays : STATS_WINDOW_DAYS;

  return {
    windowDays: days,

    /**
     * 지금 숫자. 실패는 화면이 그 줄만 '불러오지 못했어요'로 두도록 503 으로 닫는다
     * (숫자를 지어내지 않는다).
     */
    async stats() {
      const current = now();
      const at = current instanceof Date ? current : new Date(current);
      if (!Number.isFinite(at.getTime())) throw new ApiError(503, 'admin_stats_unavailable', '숫자를 세지 못했어요.');
      const since = new Date(at.getTime() - days * DAY_MS).toISOString();
      let raw;
      try { raw = await repo.aggregate({ productId, since, now: at.toISOString() }); }
      catch { throw new ApiError(503, 'admin_stats_unavailable', '숫자를 세지 못했어요.'); }
      const row = raw && typeof raw === 'object' ? raw : {};
      return {
        checkedAt: at.toISOString(),
        window: { days, since },
        // new = 문서 안 첫 기록 시각(트리·순간 createdAt 의 최솟값)이 창 안인 계정.
        accounts: {
          ...split(row.accountsReal, row.accountsAi, row.accountsTester),
          new: split(row.accountsNewReal, row.accountsNewAi, row.accountsNewTester)
        },
        trees: {
          ...split(row.treesReal, row.treesAi, row.treesTester),
          titles: titles(row.treesTitles),
          public: { ...split(row.publicReal, row.publicAi, row.publicTester), titles: titles(row.publicTitles) },
          featured: { ...split(row.featuredReal, row.featuredAi, row.featuredTester), titles: titles(row.featuredTitles) }
        },
        moments: {
          ...split(row.momentsReal, row.momentsAi, row.momentsTester),
          new: split(row.momentsNewReal, row.momentsNewAi, row.momentsNewTester)
        },
        // #2407 사용량(전체 건수만 — 계정 구분 없음). 없는 저장소·호출부에서는 null로 두어 지어내지 않는다.
        usage: {
          activeToday: count(row.activeToday),
          activeWindow: count(row.activeWindow),
          withdrawals: {
            requested: count(row.withdrawalsRequested),
            completed: count(row.withdrawalsCompleted)
          },
          youtube: youtubeUsageOf(youtubeClient)
        }
      };
    }
  };
}
