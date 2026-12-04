// #1924 표 55: 미디어 링크 규칙 정본(public/v41/media-rules.js)을 모듈 이름으로 이어 준다.
// 화면 모듈·서버·시험은 이 파일을 쓴다. 규칙 본문은 정본 한 곳에만 있다.
import './media-rules.js';

const rules = globalThis.LTMediaRules;

export const MAX_START_SECONDS = rules.MAX_START_SECONDS;
export const MAX_URL_LENGTH = rules.MAX_URL_LENGTH;
export const parseTimeToSeconds = rules.parseTimeToSeconds;
export const formatStart = rules.formatStart;
export const startFrom = rules.startFrom;
export const youtubeVideoId = rules.youtubeVideoId;
export const parseMomentLink = rules.parseMomentLink;
export const UNRECOGNIZED_NOTE = rules.UNRECOGNIZED_NOTE;
export const mediaLinkView = rules.mediaLinkView;
export const describeLinkForField = rules.describeLinkForField;
