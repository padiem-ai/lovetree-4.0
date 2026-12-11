// #792 3단계: 책의 순간들을 이어 보는 재생 대기열. 화면·플레이어와 분리한 순수 계산만 둔다.
// YouTube·TikTok 순간만 담고(#791: 어느 재생기로 볼지는 moment-source.mjs가 정한다), 구간이 없으면 시작부터 30초를 쓴다 —
// 긴 영상 하나가 하이라이트 릴 전체를 붙잡지 않게.
import { momentSourceOf } from './moment-source.mjs';

export const FALLBACK_SECONDS = 30;

function safeSeconds(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

/** 한 순간 → 재생 항목. 영상(YouTube·TikTok)이 아니면 null(건너뛴다). */
export function playbackItemOf(moment, describe, titleOf = (m) => m?.title || '순간', dateOf = (m) => m?.date || '') {
  if (!moment) return null;
  const source = momentSourceOf(moment, describe);
  if (!source) return null;
  const start = safeSeconds(moment.startSeconds) ?? 0;
  const rawEnd = safeSeconds(moment.endSeconds);
  const end = rawEnd !== null && rawEnd > start ? rawEnd : start + FALLBACK_SECONDS;
  return {
    id: String(moment.id ?? ''),
    platform: source.platform,
    videoId: source.videoId,
    // 틱톡 짧은 주소(번호 없음)는 재생 직전에 서버 조회로 번호를 얻는다.
    ...(source.needsResolve ? { needsResolve: true, url: String(moment.url ?? '') } : {}),
    title: titleOf(moment),
    date: dateOf(moment),
    start,
    end,
    duration: end - start,
    fallback: rawEnd === null || rawEnd <= start,
    unavailable: false
  };
}

/** 책 순서 그대로. 영상(YouTube·TikTok)이 아닌 순간은 넣지 않는다. */
export function buildPlaybackQueue(moments, describe, titleOf, dateOf) {
  if (!Array.isArray(moments)) return [];
  return moments.map((moment) => playbackItemOf(moment, describe, titleOf, dateOf)).filter(Boolean);
}

/** 지금 자리에서 delta 방향으로 갈 수 있는 다음 재생 가능 항목. 없으면 -1. */
export function stepPlayable(items, from, delta) {
  if (!Array.isArray(items) || !items.length) return -1;
  let index = Number(from) + (delta < 0 ? -1 : 1);
  while (index >= 0 && index < items.length) {
    if (!items[index].unavailable) return index;
    index += delta < 0 ? -1 : 1;
  }
  return -1;
}

/** 처음 재생할 수 있는 자리. 전부 볼 수 없으면 -1. */
export function firstPlayable(items) {
  return Array.isArray(items) ? items.findIndex((item) => !item.unavailable) : -1;
}

/** 칩에 쓸 글자: 제목 + 길이. 볼 수 없으면 '볼 수 없음'. */
export function playbackChipText(item) {
  if (!item) return '';
  return `${item.title} ${item.duration}초${item.unavailable ? ' · 볼 수 없음' : ''}`;
}

/** 구간 끝에 닿았는지(±1초 확인용). */
export function segmentReached(currentSeconds, endSeconds, slack = 0.35) {
  const now = Number(currentSeconds);
  const end = Number(endSeconds);
  return Number.isFinite(now) && Number.isFinite(end) && now >= end - slack;
}

/* 상태 문구는 글자뿐인 순수 계산 — 화면 없이도 시험한다. */
export const STATUS_PLAYING = '지금 구간 재생 중이에요.';
export const STATUS_PAUSED = '멈춤';
export const STATUS_BUFFERING = '영상을 불러오는 중이에요.';
export const STATUS_SKIPPED = '볼 수 없는 순간을 건너뛰었어요. 다음 순간으로 넘어갈게요.';

/** 플레이어 상태 숫자(1 재생·2 멈춤·3 불러오는 중) → 상태 문구. 모르면 null. */
export function playbackStatusOf(state) {
  if (state === 1) return STATUS_PLAYING;
  if (state === 2) return STATUS_PAUSED;
  if (state === 3) return STATUS_BUFFERING;
  return null;
}
