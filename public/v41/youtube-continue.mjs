import { youtubeIdFrom, VIDEO_ID_RE } from './youtube-id.mjs';

// #2251 1단계: 안보이는 재생목록 주소(watch_videos)를 순수 함수로 만든다.
// 입력 순간들의 주소에서 유튜브 영상 id만 뽑아 화면 순서대로 잇는다.
// 잘못된 id는 빼고, 같은 id는 처음 것만 남기며, 최대 50개(넘으면 잘림 표시)까지만 쓴다.
export const YOUTUBE_CONTINUE_MAX = 50;
export const YOUTUBE_CONTINUE_BASE = 'https://www.youtube.com/watch_videos?video_ids=';

// 방문 화면에서는 화면에 보이는 순간만 넘긴다. 비공개 표식이 있는 순간은 화면 표시와 상관없이 뺀다.
export function isPrivateMoment(moment) {
  return moment?.visibility === 'private' || moment?.public === false || moment?.private === true;
}

export function youtubeContinueFromMoments(moments) {
  const ids = [];
  const seen = new Set();
  let truncated = false;
  for (const moment of Array.isArray(moments) ? moments.filter((item) => item && !isPrivateMoment(item)) : []) {
    const candidate = String(moment?.videoId ?? '').trim()
      || youtubeIdFrom(moment?.url || moment?.externalUrl || '', { allowThumbnail: false });
    const id = String(candidate || '').trim();
    if (!VIDEO_ID_RE.test(id)) continue;
    if (seen.has(id)) continue;
    if (ids.length >= YOUTUBE_CONTINUE_MAX) { truncated = true; continue; }
    seen.add(id);
    ids.push(id);
  }
  if (!ids.length) return { url: null, truncated: false, count: 0 };
  return { url: YOUTUBE_CONTINUE_BASE + ids.join(','), truncated, count: ids.length };
}
