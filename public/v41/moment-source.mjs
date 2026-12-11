// #791: 순간의 출처(플랫폼·영상 번호)와 재생기 고르기 — 이 한 곳이 정한다.
// 화면마다 'YouTube인가 TikTok인가'를 따로 가르지 않는다. 카드·판·책·지도·이어 보기는 모두 여기서 받은 결과를 쓴다.
// 저장 모양: 틱톡·비메오 순간만 문서 칸 platform과 videoId를 가진다. 유튜브 순간은 칸 없이 주소에서 읽는다
// (옛 기록·긴 주소만 담은 순간도 같은 길로 풀린다). 저장도 요청도 하지 않는 순수 계산이다.
import { t } from './i18n/index.mjs';

export const PLATFORM_YOUTUBE = 'youtube';
export const PLATFORM_TIKTOK = 'tiktok';
export const PLATFORM_VIMEO = 'vimeo';
export const SOURCE_PLATFORMS = Object.freeze([PLATFORM_YOUTUBE, PLATFORM_TIKTOK, PLATFORM_VIMEO]);
export const TIKTOK_VIDEO_ID = /^\d{19}$/;
export const VIMEO_VIDEO_ID = /^\d{1,15}$/;
// 플랫폼 이름은 상표라 사전을 거치지 않는다.
const NAMES = Object.freeze({ [PLATFORM_YOUTUBE]: 'YouTube', [PLATFORM_TIKTOK]: 'TikTok', [PLATFORM_VIMEO]: 'Vimeo' });

export const isTiktokVideoId = (value) => typeof value === 'string' && TIKTOK_VIDEO_ID.test(value);
export const isVimeoVideoId = (value) => typeof value === 'string' && VIMEO_VIDEO_ID.test(value);

export function platformName(platform) {
  return NAMES[platform] || '';
}

/** '○○에서 열기' — 원본 링크 문구. */
export function openOnText(platform) {
  return t('source.openOn', { name: platformName(platform) });
}

/** 영상 아래 작은 원본 링크 글자: 'YouTube ↗'·'TikTok ↗'. */
export function sourceArrowText(platform) {
  return platformName(platform) + ' ↗';
}

/** 저장된 출처 칸이 온전하면 그 값, 아니면 null. 틱톡·비메오만 저장 칸이 있다. */
export function storedSourceOf(moment) {
  if (moment?.platform === PLATFORM_TIKTOK && isTiktokVideoId(moment?.videoId)) {
    return { platform: PLATFORM_TIKTOK, videoId: moment.videoId };
  }
  if (moment?.platform === PLATFORM_VIMEO && isVimeoVideoId(moment?.videoId)) {
    return { platform: PLATFORM_VIMEO, videoId: moment.videoId };
  }
  return null;
}

/**
 * 순간 하나의 출처. describe는 주소 판정 한 벌(LTMedia.describe)이다.
 * 돌려주는 값: { platform, videoId, vertical, openUrl, name, needsResolve }. 영상 출처가 아니면 null.
 * needsResolve: 틱톡 짧은 주소(vm·vt)라 영상 번호를 서버 조회로 얻어야 한다.
 */
export function momentSourceOf(moment, describe) {
  let info = null;
  try { info = typeof describe === 'function' ? describe(moment?.url || '') : null; } catch { info = null; }
  const stored = storedSourceOf(moment);
  if (stored?.platform === PLATFORM_VIMEO) {
    return {
      platform: PLATFORM_VIMEO, videoId: stored.videoId, vertical: false, needsResolve: false, name: NAMES[PLATFORM_VIMEO],
      openUrl: info?.kind === PLATFORM_VIMEO && info.openUrl ? info.openUrl : `https://vimeo.com/${stored.videoId}`
    };
  }
  if (stored) {
    return {
      platform: PLATFORM_TIKTOK, videoId: stored.videoId, vertical: true, needsResolve: false, name: NAMES[PLATFORM_TIKTOK],
      openUrl: info?.kind === PLATFORM_TIKTOK && info.openUrl ? info.openUrl : `https://www.tiktok.com/@x/video/${stored.videoId}`
    };
  }
  if (info?.kind === PLATFORM_TIKTOK && info.openUrl) {
    const videoId = isTiktokVideoId(info.videoId) ? info.videoId : '';
    return { platform: PLATFORM_TIKTOK, videoId, vertical: true, needsResolve: !videoId, name: NAMES[PLATFORM_TIKTOK], openUrl: info.openUrl };
  }
  if (info?.kind === PLATFORM_VIMEO && info.openUrl) {
    const videoId = isVimeoVideoId(info.videoId) ? info.videoId : '';
    return { platform: PLATFORM_VIMEO, videoId, vertical: false, needsResolve: false, name: NAMES[PLATFORM_VIMEO], openUrl: info.openUrl };
  }
  if (info?.kind === PLATFORM_YOUTUBE && info.videoId) {
    return { platform: PLATFORM_YOUTUBE, videoId: info.videoId, vertical: info.vertical === true, needsResolve: false, name: NAMES[PLATFORM_YOUTUBE], openUrl: info.openUrl || '' };
  }
  return null;
}

/** 이 순간을 어느 재생기로 보일지. 영상이 아니면 ''. */
export function playerPlatformOf(moment, describe) {
  return momentSourceOf(moment, describe)?.platform || '';
}

/**
 * 담기 입력에 실을 출처 칸. 틱톡이고 영상 번호를 알 때만 값이 있다(그 밖은 빈 객체 — 키를 넣지 않는다).
 * source는 momentSourceOf 결과이거나 { platform, videoId } 모양이다.
 */
export function sourceFieldsOf(source) {
  if (source?.platform === PLATFORM_TIKTOK && isTiktokVideoId(source?.videoId)) {
    return { platform: PLATFORM_TIKTOK, videoId: source.videoId };
  }
  if (source?.platform === PLATFORM_VIMEO && isVimeoVideoId(source?.videoId)) {
    return { platform: PLATFORM_VIMEO, videoId: source.videoId };
  }
  return {};
}
