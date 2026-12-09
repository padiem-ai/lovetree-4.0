// #1316 1단계: 긴 영상에서 좋은 장면 후보를 글만으로 골라낸다(외부 호출 없음).
//
// - 댓글 글에서 시간 표시(2:13·1:02:13 등)를 초로 바꾸고, 가까운 시간대를 묶어
//   많이 언급된 순서로 후보를 만든다. 영상 설명의 챕터 목록도 후보로 뽑는다.
// - 입력은 글뿐이라 키·네트워크가 필요 없고, 반환값은 초·횟수·챕터 제목만이다.
//   댓글 작성자와 원문은 꺼내지 않으므로 저장해도 시간대 집계만 남는다.
// - 시간 검증은 순간 시작·구간과 같은 규칙(parseTimecode)을 재사용한다:
//   12시간을 넘는 값과 1:60 같은 잘못된 값은 걸러낸다.
import { parseTimecode } from '../src/moment-range.js';

export const DEFAULT_WINDOW_SECONDS = 30;
export const DEFAULT_LIMIT = 10;
const MAX_TITLE = 120;

// 댓글 속 시간 표시는 마지막 두 자리가 초(항상 두 자리)라서 종횡비(16:9)나
// 날짜(2026:12:09) 같은 엉뚱한 글은 걸러진다. 숫자·콜론에 붙은 부분은 시간으로 치지 않는다.
const COMMENT_TIME = /(?<![\d:])(\d{1,3}:\d{2}(?::\d{2})?)(?![\d:])/g;
// 챕터는 줄 맨 앞에서 시작하고, 뒤에 공백·구분자·제목이 온다.
const CHAPTER_LINE = /^\s*(\d{1,3}:\d{2}(?::\d{2})?)(?:\s*[-·|—–]\s*|\s+)?(.*)$/u;

function validWindowSeconds(value) {
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : DEFAULT_WINDOW_SECONDS;
}

function validLimit(value) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : DEFAULT_LIMIT;
}

function validDuration(value) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
}

/** 댓글 글 하나에서 시간 표시를 순서대로 초로 뽑는다. 잘못된 표시·글 아닌 입력은 건너뛴다. */
export function extractCommentTimes(text) {
  if (typeof text !== 'string' || !text) return [];
  const found = [];
  for (const match of text.matchAll(COMMENT_TIME)) {
    const seconds = parseTimecode(match[1]);
    if (seconds !== null) found.push(seconds);
  }
  return found;
}

/** 초 배열을 가까운 시간대끼리 묶어 많이 언급된 순서로 후보를 만든다. */
export function clusterTimes(times, { windowSeconds = DEFAULT_WINDOW_SECONDS, minMentions = 1, limit = DEFAULT_LIMIT, durationSeconds = null } = {}) {
  const duration = validDuration(durationSeconds);
  const window = validWindowSeconds(windowSeconds);
  const clean = (Array.isArray(times) ? times : [])
    .filter((value) => Number.isSafeInteger(value) && value >= 0 && (duration === null || value < duration))
    .sort((a, b) => a - b);
  const clusters = [];
  for (const seconds of clean) {
    const current = clusters[clusters.length - 1];
    if (current && seconds - current.startSeconds <= window) {
      current.mentions += 1;
      current.lastSeconds = seconds;
    } else {
      clusters.push({ startSeconds: seconds, lastSeconds: seconds, mentions: 1 });
    }
  }
  const threshold = Number.isFinite(minMentions) && minMentions > 0 ? Math.floor(minMentions) : 1;
  return clusters
    .filter((cluster) => cluster.mentions >= threshold)
    .sort((a, b) => b.mentions - a.mentions || a.startSeconds - b.startSeconds)
    .slice(0, validLimit(limit));
}

/** 영상 설명에서 챕터 목록을 뽑는다. 시간이 오름차순이 아닌 줄과 같은 초의 줄은 건너뛴다. */
export function parseDescriptionChapters(description, { durationSeconds = null } = {}) {
  if (typeof description !== 'string' || !description) return [];
  const duration = validDuration(durationSeconds);
  const chapters = [];
  for (const line of description.split(/\r?\n/)) {
    const match = CHAPTER_LINE.exec(line);
    if (!match) continue;
    // 제목 구분자 없이 시간만 있는 줄은 챕터로 치지 않는다.
    if (!match[2].trim() && !/[-·|—–]\s*$/.test(line.trim())) continue;
    const seconds = parseTimecode(match[1]);
    if (seconds === null || (duration !== null && seconds >= duration)) continue;
    const previous = chapters[chapters.length - 1];
    if (previous && seconds <= previous.startSeconds) continue;
    chapters.push({ startSeconds: seconds, title: match[2].trim().slice(0, MAX_TITLE) });
  }
  return chapters;
}

/**
 * 댓글 글들과 설명을 합쳐 장면 후보를 만든다.
 * 챕터가 댓글 묶음 가까이에 있으면 하나로 합치고 시작 초는 챕터를 쓴다.
 * 반환 후보는 startSeconds·mentions·lastSeconds·sources·title뿐이다.
 */
export function buildSceneCandidates({ commentTexts = [], description = '', durationSeconds = null, windowSeconds = DEFAULT_WINDOW_SECONDS, minMentions = 1, limit = DEFAULT_LIMIT } = {}) {
  const duration = validDuration(durationSeconds);
  const window = validWindowSeconds(windowSeconds);
  const texts = Array.isArray(commentTexts) ? commentTexts : [];
  const times = texts.flatMap((text) => extractCommentTimes(text));
  const clustered = clusterTimes(times, {
    windowSeconds: window,
    minMentions,
    limit: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) * 4 : DEFAULT_LIMIT * 4,
    durationSeconds: duration
  });
  const chapters = parseDescriptionChapters(description, { durationSeconds: duration });

  const candidates = clustered.map((cluster) => ({
    startSeconds: cluster.startSeconds,
    mentions: cluster.mentions,
    lastSeconds: cluster.lastSeconds,
    sources: ['comments'],
    title: ''
  }));
  for (const chapter of chapters) {
    const near = candidates.find((candidate) => candidate.sources.includes('comments')
      && Math.abs(chapter.startSeconds - candidate.startSeconds) <= window);
    if (near) {
      near.startSeconds = chapter.startSeconds;
      near.sources = ['comments', 'chapters'];
      near.title = chapter.title;
    } else {
      candidates.push({
        startSeconds: chapter.startSeconds,
        mentions: 0,
        lastSeconds: chapter.startSeconds,
        sources: ['chapters'],
        title: chapter.title
      });
    }
  }
  return candidates
    .sort((a, b) => b.mentions - a.mentions || a.startSeconds - b.startSeconds)
    .slice(0, validLimit(limit));
}
