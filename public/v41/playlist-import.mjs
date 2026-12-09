// #822 1단계: 유튜브 재생목록 가져오기의 순수 계산.
// 미리보기는 서버 공통 호출부(GET /api/youtube/playlist)가 돌려준 목록만 쓰고, 이 파일은 DOM을 만지지 않는다.
// 담을 때의 입력 모양은 북마크 가져오기(bookmark-import.mjs)와 같은 길이다 — 날짜만 북마크한 날 대신
// 영상이 올라온 날(uploadDate)을 쓴다. 구간(startSeconds·endSeconds)은 넣지 않는다.
import { youtubeIdFrom } from './youtube-id.mjs';
import { suggestMomentTitle } from './domain.mjs';
import { t } from './i18n/index.mjs';

// 한 번에 담는 수의 상한 — 북마크 가져오기와 같은 수로 둔다. 넘게는 고를 수 없고, 담은 뒤 남은 것을 이어서 고른다.
export const PLAYLIST_IMPORT_MAX = 200;

// 서버가 넘긴 이유 코드(error.details.reason)별 안내 키. 그 밖의 실패(한도·연결 등)는 공통 안내 하나다.
const FAILURE_KEYS = new Map([
  ['mix', 'playlist.mixUnsupported'],
  ['not_found', 'playlist.notPublic'],
]);

/** 실패 이유 코드에 맞는 안내 한 줄. 모르는 이유·이유 없음은 공통 안내. */
export function playlistFailureText(reason = '') {
  return t(FAILURE_KEYS.get(reason) || 'playlist.unavailable');
}

/**
 * 서버 미리보기 응답을 담을 수 있는 영상 목록으로 바꾼다.
 * 영상 id가 맞고 업로드 날짜가 있는 것만 남기고, 같은 영상은 하나로 모은다(첫 항목 유지).
 */
export function playlistVideosOf(preview) {
  const seen = new Set();
  const videos = [];
  let duplicates = 0;
  for (const item of Array.isArray(preview?.items) ? preview.items : []) {
    const videoId = String(item?.videoId ?? '').trim();
    const date = String(item?.uploadDate ?? '').trim();
    if (!videoId || !/^\d{4}-\d{2}-\d{2}$/.test(date) || youtubeIdFrom(`https://www.youtube.com/watch?v=${videoId}`) !== videoId) continue;
    if (seen.has(videoId)) { duplicates += 1; continue; }
    seen.add(videoId);
    videos.push({
      id: videoId,
      videoId,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      title: String(item?.title ?? '').trim(),
      channelTitle: String(item?.channelTitle ?? '').trim(),
      thumbnailUrl: String(item?.thumbnailUrl ?? '').trim(),
      date
    });
  }
  return {
    videos,
    duplicateCount: duplicates,
    skippedCount: Math.max(0, Math.floor(Number(preview?.skipped) || 0)) + Math.max(0, Math.floor(Number(preview?.missing) || 0)),
    truncated: preview?.truncated === true
  };
}

/** 미리보기 요약 한 줄. */
export function playlistSummaryText({ videos = [], skippedCount = 0, duplicateCount = 0 } = {}) {
  const parts = [`유튜브 영상 ${videos.length}개를 찾았어요.`];
  if (skippedCount) parts.push(`지워졌거나 볼 수 없는 영상 ${skippedCount}개는 건너뛰었어요.`);
  if (duplicateCount) parts.push(`같은 영상 ${duplicateCount}개는 하나로 모았어요.`);
  return parts.join(' ');
}

/**
 * 재생목록 주소로 서버 미리보기를 받는다. 실패는 안내 한 줄만 돌려준다 — 믹스·공개로 읽을 수 없는 목록은
 * 이유 코드별 안내, 공통 실패(youtube_unavailable)는 공통 안내, 그 밖(주소 모양·로그인)은 서버 안내.
 * 주소 글자는 이 요청 밖으로 나가지 않는다.
 */
export async function fetchPlaylistPreview(address, fetchImpl = (...args) => globalThis.fetch(...args)) {
  const value = String(address ?? '').trim();
  if (!value) return { ok: false, message: playlistFailureText() };
  try {
    const answer = await fetchImpl(`/api/youtube/playlist?url=${encodeURIComponent(value)}`, { headers: { accept: 'application/json' } });
    const data = await answer?.json?.().catch(() => null);
    if (!answer?.ok) {
      const reason = typeof data?.error?.details?.reason === 'string' ? data.error.details.reason : '';
      if (FAILURE_KEYS.has(reason)) return { ok: false, reason, message: playlistFailureText(reason) };
      const own = data?.error?.code !== 'youtube_unavailable' && typeof data?.error?.message === 'string' ? data.error.message.trim() : '';
      return { ok: false, message: own || playlistFailureText() };
    }
    if (!data || !Array.isArray(data.items)) return { ok: false, message: playlistFailureText() };
    return { ok: true, preview: data };
  } catch {
    return { ok: false, message: playlistFailureText() };
  }
}

/**
 * 순간 하나의 저장 입력. 제목·채널·썸네일은 서버 미리보기에서 받은 값을 미디어 정보로 남기고,
 * 날짜는 업로드 날짜다. 구간은 넣지 않는다.
 */
export function momentInputForPlaylist(video) {
  const input = { url: video.url, date: video.date, importedFrom: 'playlist' };
  const mediaMetadata = {};
  if (video.title) mediaMetadata.title = video.title;
  if (video.channelTitle) mediaMetadata.channel = video.channelTitle;
  if (video.thumbnailUrl) mediaMetadata.thumbnailUrl = video.thumbnailUrl;
  if (Object.keys(mediaMetadata).length) return { ...input, mediaMetadata };
  const own = video.title ? suggestMomentTitle({ mediaMetadata: { title: video.title } }) : '';
  return own ? { ...input, title: own } : input;
}
