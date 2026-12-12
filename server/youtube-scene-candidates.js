// #1316 1단계: 긴 영상에서 담을 장면 후보.
//
// 대표 결정(11-26)으로 유튜브 댓글 시간 집계는 하지 않는다(YouTube 개발자 정책 III.E.4.h·E.2.a — API 자료로
// 새 지표를 만들거나 다른 채널 자료를 모으는 일). 이 파일은 commentThreads를 부르지 않는다.
// - 주 재료: 러브트리 공개 순간의 시작 초를 묶은 '다른 팬들이 담은 장면'(server/scene-fan-picks.js, 키 불필요).
//   서버가 넘겨 준 fanScenes(커뮤니티 서비스의 공개 판정)를 그대로 쓰고, 응답에는 시작 초·사람 수만 담는다.
// - 보조: 영상 설명의 수동 챕터를 점수·순위 없이 원래 순서 그대로. 공용 youtubeDataClient.videos 한 번(1단위)으로
//   길이와 설명을 읽고, 공용 캐시·하루 상한과 이 기능의 상한을 그대로 따른다. 키 없음·한도·실패면 챕터만 비운다.
// - 짧은 영상(10분 미만이 확인된 영상)은 후보를 내지 않는다. 길이를 모르면(유튜브 실패) 팬 장면만 낸다.
import { parseTimecode } from '../src/moment-range.js';
import { ApiError } from './errors.js';
import { logServerError } from './error-log.js';
import { parsePrincipal } from './principal.js';
import { REQUEST_RATE_LIMITS, rateRequest, retryAfterHeaders } from './rate-limit.js';
import { youtubeVideoId } from './youtube-oembed.js';
import { YOUTUBE_UNAVAILABLE_MESSAGE } from './youtube-data.js';
import { SCENE_FAN_LIMIT } from './scene-fan-picks.js';

const MAX_TITLE = 120;
export const CHAPTER_MIN_COUNT = 3;
export const CHAPTER_MIN_SECONDS = 10;
export const CHAPTER_LIMIT = 30;

// 챕터 줄: 줄 맨 앞의 시간 + 구분자(없어도 됨) + 제목. 시간 모양은 순간 구간과 같은 해석(parseTimecode)으로 검증한다.
const CHAPTER_LINE = /^\s*(\d{1,3}:\d{2}(?::\d{2})?)(?:\s*[-·|—–]\s*|\s+)(\S.*)$/u;

function validDuration(value) {
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/**
 * 영상 설명의 수동 챕터 목록. 유튜브 챕터 규칙(첫 줄 0:00, 오름차순, 3개 이상, 각 10초 이상)을 모두 지킬 때만
 * 원래 순서 그대로 돌려준다. 시간 줄 하나라도 형식이 틀리면 설명 전체를 챕터로 보지 않는다(빈 배열).
 * 영상 길이를 알면 마지막 챕터도 10초 이상이어야 한다.
 */
export function parseDescriptionChapters(description, { durationSeconds = null } = {}) {
  if (typeof description !== 'string' || !description) return [];
  const duration = validDuration(durationSeconds);
  const chapters = [];
  for (const line of description.split(/\r?\n/)) {
    const match = CHAPTER_LINE.exec(line);
    if (!match) continue;
    const seconds = parseTimecode(match[1]);
    const title = match[2].trim().slice(0, MAX_TITLE);
    if (seconds === null || !title) return [];
    chapters.push({ startSeconds: seconds, title });
  }
  if (chapters.length < CHAPTER_MIN_COUNT || chapters[0].startSeconds !== 0) return [];
  for (let i = 1; i < chapters.length; i += 1) {
    if (chapters[i].startSeconds - chapters[i - 1].startSeconds < CHAPTER_MIN_SECONDS) return [];
  }
  if (duration !== null && duration - chapters[chapters.length - 1].startSeconds < CHAPTER_MIN_SECONDS) return [];
  return chapters;
}

/** 서비스가 돌려준 팬 장면에서 시작 초·사람 수만 남긴다(다른 칸이 실려 와도 응답으로 새지 않는다). */
export function cleanFanScenes(answer) {
  const list = Array.isArray(answer) ? answer : Array.isArray(answer?.items) ? answer.items : [];
  return list
    .filter((scene) => Number.isSafeInteger(scene?.startSeconds) && scene.startSeconds > 0 && Number.isSafeInteger(scene?.fanCount) && scene.fanCount > 0)
    .slice(0, SCENE_FAN_LIMIT)
    .map((scene) => ({ startSeconds: scene.startSeconds, fanCount: scene.fanCount }));
}

// ---- 서버 API ----
// 공용 호출부 클라이언트는 직접 만들지 않는다. 서버 시작 때 만든 하나를 받아 쓰고,
// 하루 단위 상한(태평양 시간)은 호출부와 같은 기준으로 센다. 챕터 캐시에는 길이·챕터(초·제목)만 남기고
// 설명 원문은 남기지 않는다. 팬 장면은 보는 사람(본인 제외·차단)마다 달라 캐시하지 않는다.
export const SCENE_MIN_DURATION_SECONDS = 600;
export const SCENE_MEMBER_DAILY_LIMIT = 20;
export const SCENE_FEATURE_DAILY_UNIT_CAP = 3000;
export const SCENE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_SCENE_CACHE_ENTRIES = 500;

function pacificDayKeyOf(t) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
}

export function createSceneCandidatesHandler({
  authenticate,
  productId,
  client = null,
  fanScenes = null,
  includeAi = false,
  limiter = null,
  now = () => Date.now(),
  ttlMs = SCENE_CACHE_TTL_MS,
  memberDailyLimit = SCENE_MEMBER_DAILY_LIMIT,
  featureDailyUnitCap = SCENE_FEATURE_DAILY_UNIT_CAP,
  unlimited = null
} = {}) {
  const effectiveTtl = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : SCENE_CACHE_TTL_MS;
  const memberCap = Number.isFinite(memberDailyLimit) && memberDailyLimit > 0 ? Math.floor(memberDailyLimit) : SCENE_MEMBER_DAILY_LIMIT;
  const featureCap = Number.isFinite(featureDailyUnitCap) && featureDailyUnitCap > 0 ? Math.floor(featureDailyUnitCap) : SCENE_FEATURE_DAILY_UNIT_CAP;
  const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
  const cache = new Map();
  let quotaDay = '';
  let featureUsed = 0;
  const memberCounts = new Map();

  function rollDay(day) {
    if (day !== quotaDay) { quotaDay = day; featureUsed = 0; memberCounts.clear(); }
  }

  function readCache(videoId) {
    const hit = cache.get(videoId);
    if (!hit) return null;
    if (hit.expiresAt <= now()) { cache.delete(videoId); return null; }
    return hit.value;
  }

  function remember(videoId, value) {
    if (cache.size >= MAX_SCENE_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(videoId, { expiresAt: now() + effectiveTtl, value });
  }

  const unitsNow = () => {
    try {
      const total = client?.usage?.()?.totalUnits;
      return Number.isFinite(total) ? total : null;
    } catch { return null; }
  };

  // 길이·챕터 읽기. 상한·키 없음·실패는 모두 null — 부르는 쪽은 챕터 칸만 비우고 팬 장면·담기는 그대로 둔다.
  async function readVideo(videoId, subjectId) {
    const hit = readCache(videoId);
    if (hit) return hit;
    rollDay(pacificDayKeyOf(now()));
    if (!client || featureUsed >= featureCap) return null;
    try { if (client.quota?.()?.blocked) return null; } catch { return null; }
    // #2528: 관리자·AI 고객·베타 표시 회원은 하루 횟수를 세지도 막지도 않는다. 기능 전체 단위 상한(featureCap)과
    // 호출부 쿼터는 공급처 보호라 모두에게 그대로 걸린다.
    const open = unlimited ? await unlimited.isUnlimited(subjectId).catch(() => false) : false;
    if (!open) {
      const memberKey = `${quotaDay}\0${subjectId}`;
      const memberUsed = memberCounts.get(memberKey) || 0;
      if (memberUsed >= memberCap) return null;
      memberCounts.set(memberKey, memberUsed + 1);
    }
    const before = unitsNow();
    let video = null;
    try {
      [video] = await client.videos([videoId]);
    } catch (error) {
      if (!(error instanceof ApiError)) logServerError(error, 'lovetree-youtube-scenes');
      video = null;
    } finally {
      const after = unitsNow();
      if (before !== null && after !== null) featureUsed += Math.max(0, after - before);
    }
    if (!video) return null;
    const durationSeconds = Number.isSafeInteger(video.durationSeconds) && video.durationSeconds >= 0 ? video.durationSeconds : null;
    const parsedChapters = parseDescriptionChapters(typeof video.description === 'string' ? video.description : '', { durationSeconds });
    const value = {
      durationSeconds,
      chapters: parsedChapters.slice(0, CHAPTER_LIMIT),
      // #2620: 상한(30개)은 바꾸지 않고 설명에 더 있으면 잘렸다고만 표시한다.
      chaptersTruncated: parsedChapters.length > CHAPTER_LIMIT
    };
    remember(videoId, value);
    return value;
  }

  return async function request(request) {
    try {
      const principal = parsePrincipal(await authenticate(request ?? {}), productId);
      if (String(request?.path ?? '') !== '/api/youtube/scene-candidates') throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((request?.method ?? 'GET') !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const value = String(request?.query?.get?.('v') ?? '').trim() || String(request?.query?.get?.('url') ?? '').trim();
      const videoId = youtubeVideoId(value);
      if (!videoId) throw new ApiError(400, 'youtube_id', 'YouTube 영상 주소나 11자리 영상 id가 필요해요.');
      await rateRequest(limiter, {
        productId,
        scope: 'sceneCandidates',
        subjectId: principal.subjectId,
        account: REQUEST_RATE_LIMITS.sceneCandidates.account,
        ip: []
      });

      const video = await readVideo(videoId, principal.subjectId);
      const durationSeconds = video?.durationSeconds ?? null;
      if (durationSeconds !== null && durationSeconds < SCENE_MIN_DURATION_SECONDS) {
        return { status: 200, body: { videoId, durationSeconds, fanScenes: [], chapters: [], chaptersTruncated: false }, headers };
      }
      let scenes = [];
      if (typeof fanScenes === 'function') {
        try {
          scenes = cleanFanScenes(await fanScenes({ videoId, viewerSubjectId: principal.subjectId, includeAi: includeAi === true, durationSeconds }));
        } catch (error) {
          logServerError(error, 'lovetree-scene-fans');
          scenes = [];
        }
      }
      return { status: 200, body: { videoId, durationSeconds, fanScenes: scenes, chapters: video?.chapters ?? [], chaptersTruncated: video?.chaptersTruncated === true }, headers };
    } catch (error) {
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message } }, headers: retryAfterHeaders(headers, error) };
      }
      logServerError(error, 'lovetree-youtube-scenes');
      return { status: 502, body: { error: { code: 'youtube_unreachable', message: YOUTUBE_UNAVAILABLE_MESSAGE } }, headers };
    }
  };
}
