import { ApiError } from './errors.js';
import { youtubeUsageOf } from './admin-stats.js';
import { AI_MODERATION_ACTOR, aiModerationDayRange } from './ai-auto-moderation.js';
import { USAGE_METRICS, kstDay, shiftDay } from './usage-daily.js';

/**
 * 운영센터 사용량 보기 1단계 (#2407) — 새 표·마이그레이션 없이 지금 있는 값만 돌려준다.
 *
 * - YouTube: 공용 클라이언트(server/youtube-data.js)의 usage()·quota()만 읽는다(통계 서비스와 같은 모양).
 * - 회원: 로컬에 회원 등록부가 없어 공통 로그인 가입 시각은 얻을 수 없다. 지금 세는 계정(로그인·메일
 *   기록이 있는 주체, 첫 기록 시각 기준)의 전체 수와 한국 날짜 오늘 새 계정 수를 돌려준다.
 * - 접속자: 이미 세는 activeToday(마지막 접속이 오늘인 계정)를 그대로 쓴다.
 * - AI 자동 검토: 예약 행을 세는 저장소 카운터(communityRepo.countAiModerationAttempts)로 오늘 횟수를 읽는다.
 *   도우미(ai-assist)와 검색 횟수는 2단계에서 날짜별 합계(lovetree_usage_daily)로 세므로 그 값을 쓴다.
 * - 응답에는 숫자만 싣는다 — 이메일·이름·아이디(subject)를 담을 자리를 만들지 않는다.
 */

const ALL_TIME_SINCE = '1970-01-01T00:00:00.000Z';

/** 집계 값이 없거나 이상해도 화면에는 안전한 음이 아닌 정수만 오른다(admin-stats와 같은 규칙). */
function count(value) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : 0;
}

export function createAdminUsageService({ repo, productId, now = () => new Date(), youtubeClient = null, communityRepo = null, aiModerationLimit = null, usageRepo = null } = {}) {
  if (!productId || typeof productId !== 'string') throw new Error('제품 ID가 필요합니다.');
  if (!repo || typeof repo.aggregate !== 'function') throw new Error('숫자 저장소가 필요합니다.');
  const limit = Number.isSafeInteger(aiModerationLimit) && aiModerationLimit > 0 ? aiModerationLimit : null;

  async function autoModerationToday(range) {
    if (!communityRepo || typeof communityRepo.countAiModerationAttempts !== 'function') {
      return { today: null, limit, reason: 'unavailable' };
    }
    try {
      const today = await communityRepo.countAiModerationAttempts({
        productId, actorSubjectId: AI_MODERATION_ACTOR, dayStart: range.dayStart, dayEnd: range.dayEnd
      });
      return { today: count(today), limit };
    } catch {
      return { today: null, limit, reason: 'unavailable' };
    }
  }

  return {
    /**
     * 지금 사용량. 회원·접속자 집계가 망가지면 503으로 닫는다(숫자를 지어내지 않는다).
     * 회원 전체와 오늘을 각각 집계하는데, 집계 계약(since 창)이 하나뿐이라 저장소를 두 번 읽는다.
     */
    async usage({ days = null } = {}) {
      const current = now();
      const at = current instanceof Date ? current : new Date(current);
      if (!Number.isFinite(at.getTime())) throw new ApiError(503, 'admin_usage_unavailable', '숫자를 세지 못했어요.');
      const atIso = at.toISOString();
      const range = aiModerationDayRange(at); // 한국 날짜 하루 구간(자동 검토 카운터와 같은 기준)
      // #2407 2단계: 날짜별 합계. days(7|30)를 주면 그 기간 전체를 metric별 배열로 돌려준다.
      const windowDays = days === 7 || days === 30 ? days : 1;
      const toDay = kstDay(at);
      const fromDay = shiftDay(toDay, -(windowDays - 1));
      let dailyRows = null;
      if (usageRepo && typeof usageRepo.dailySeries === 'function') {
        try { dailyRows = await usageRepo.dailySeries({ productId, fromDay, toDay }); } catch { dailyRows = null; }
      }
      const byMetric = {};
      for (const metric of USAGE_METRICS) {
        byMetric[metric] = [];
        for (let offset = -(windowDays - 1); offset <= 0; offset++) byMetric[metric].push({ day: shiftDay(toDay, offset), count: 0 });
      }
      for (const row of dailyRows || []) {
        const series = byMetric[row.metric];
        if (!series) continue;
        const cell = series.find(entry => entry.day === row.day);
        if (cell) cell.count = count(row.count);
      }
      const hasUsageRepo = !!(usageRepo && typeof usageRepo.dailySeries === 'function');
      const trackedToday = metric => (dailyRows ? (byMetric[metric].at(-1)?.count ?? 0) : null);
      // 저장소가 없으면 1단계와 같은 not_tracked, 있으면 오늘 값을 채우고 읽기 실패만 unavailable로 둔다.
      const trackedCell = metric => !hasUsageRepo
        ? { today: null, reason: 'not_tracked' }
        : (dailyRows ? { today: trackedToday(metric) } : { today: null, reason: 'unavailable' });
      const daily = days === 7 || days === 30
        ? (dailyRows ? { days: windowDays, fromDay, toDay, byMetric } : null)
        : undefined;
      let totalRow;
      let todayRow;
      try {
        totalRow = await repo.aggregate({ productId, since: ALL_TIME_SINCE, now: atIso });
        todayRow = await repo.aggregate({ productId, since: range.dayStart, now: atIso });
      } catch { throw new ApiError(503, 'admin_usage_unavailable', '숫자를 세지 못했어요.'); }
      const total = totalRow && typeof totalRow === 'object' ? totalRow : {};
      const today = todayRow && typeof todayRow === 'object' ? todayRow : {};
      return {
        checkedAt: atIso,
        youtube: youtubeUsageOf(youtubeClient),
        members: {
          total: count(total.accountsReal) + count(total.accountsAi) + count(total.accountsTester),
          today: count(today.accountsNewReal) + count(today.accountsNewAi) + count(today.accountsNewTester)
        },
        visitors: { today: count(total.activeToday) },
        searches: trackedCell('explore_search'),
        ai: {
          assist: trackedCell('ai_assist'),
          autoModeration: await autoModerationToday(range)
        },
        ...(daily !== undefined ? { daily } : {})
      };
    }
  };
}
