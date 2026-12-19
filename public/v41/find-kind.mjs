// #2957·#2985: 말로 찾기·낱말 검색 결과 카드의 짧은 종류 표시 — 제목·채널·길이·쇼츠 주소로 가른다.
// 화면(public)과 서버(server/ai-assist-json.js)가 같은 규칙 한 벌을 쓴다.
//  shorts: 쇼츠 표시(#shorts·Shorts·쇼츠) 또는 60초 이하 · fancam: 직캠·팬캠·포커스캠 표시
//  stage: 무대·음악방송·라이브·콘서트 표시 · clip: 위에 해당하지 않는 3분 이하 영상 · '': 보통 영상(표시 없음)
export const FIND_SHORT_CLIP_SECONDS = 60;
export const FIND_CLIP_MAX_SECONDS = 180;
const FIND_SHORTS_TEXT = /(?:#\s*shorts?\b|\bshorts?\b|쇼츠|숏츠)/i;
// #2985: 'FOCUSED CAMERA'·'FOCUS CAMERA'·'focus cam'·'fan cam'·'face cam'처럼 띄어 쓴 표기도 직캠으로 본다.
const FIND_FANCAM_TEXT = /(?:직캠|팬캠|face\s*cam|fan\s*cam|fancam|focus(?:ed)?\s*cam(?:era)?)/i;
const FIND_STAGE_TEXT = /(?:무대|\bstage\b|음악방송|뮤직뱅크|인기가요|엠카운트다운|음악중심|컴백|라이브|\blive\b|페스티벌|festival|performance)/i;
const FIND_CONCERT_TEXT = /(?:concert|콘서트|공연)/i;

export function findItemKind(item = {}) {
  const title = String(item?.title ?? '');
  const channel = String(item?.channel ?? item?.channelTitle ?? '');
  const text = title + ' ' + channel;
  const duration = Number.isFinite(item?.durationSeconds) && item.durationSeconds > 0 ? Math.round(item.durationSeconds) : 0;
  if (item?.isShorts === true || (duration > 0 && duration <= FIND_SHORT_CLIP_SECONDS) || FIND_SHORTS_TEXT.test(text)) return 'shorts';
  if (FIND_FANCAM_TEXT.test(text)) return 'fancam';
  if (FIND_STAGE_TEXT.test(text)) return 'stage';
  // 길이를 알면 3분 이하는 '짧은 클립' — 제목에 콘서트 같은 말만 있어도 무대라 하지 않는다.
  if (duration > 0 && duration <= FIND_CLIP_MAX_SECONDS) return 'clip';
  if (FIND_CONCERT_TEXT.test(text)) return 'stage';
  return '';
}
