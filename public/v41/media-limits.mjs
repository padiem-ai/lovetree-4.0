// #1960: 사진·영상 파일 크기와 보관 한도의 정본 한 곳.
// 서버(server/private-media.js)와 화면(public/v41/private-upload.mjs, shell/settings.mjs)이 이 파일만 읽는다.
// 표기 규칙: 1MB = 1024 × 1024바이트로 세고 반올림해 '4MB'처럼 적는다.
// 그래서 손님에게 보이는 '4MB'는 서버가 거절하는 4,194,304바이트와 같은 값을 가리킨다.
export const IMAGE_LIMIT_BYTES = 4 * 1024 * 1024;
export const MEDIA_LIMIT_BYTES = 8 * 1024 * 1024;
export const MEDIA_QUOTA_BYTES = 100 * 1024 * 1024;
export const MEDIA_MAX_ITEMS = 200;

const MEGABYTE = 1024 * 1024;
export const toMegabytes = bytes => Math.round((Number(bytes) || 0) / MEGABYTE);
export const IMAGE_LIMIT_LABEL = toMegabytes(IMAGE_LIMIT_BYTES) + 'MB';
export const MEDIA_LIMIT_LABEL = toMegabytes(MEDIA_LIMIT_BYTES) + 'MB';
export const MEDIA_QUOTA_LABEL = toMegabytes(MEDIA_QUOTA_BYTES) + 'MB';

// 화면이 고른 파일을 보내기 전에 이 값으로 거절한다.
export const SIZE_PROBLEM = `PNG·JPEG·GIF·WebP(${IMAGE_LIMIT_LABEL}), MP4·WebM(${MEDIA_LIMIT_LABEL})만 올릴 수 있어요.`;
// 서버가 413 media_size 로 돌려주는 문구.
export const MEDIA_SIZE_MESSAGE = `사진은 ${IMAGE_LIMIT_LABEL}, 영상은 ${MEDIA_LIMIT_LABEL} 이하만 올릴 수 있어요.`;
// 순간·표지 고르기 패널의 안내.
export const MEDIA_NOTE_KEEP = `내 계정에만 보관합니다. 사진 ${IMAGE_LIMIT_LABEL}, 계정당 ${MEDIA_QUOTA_LABEL}·${MEDIA_MAX_ITEMS}개까지.`;
// #2528: 서버가 무제한이라고 알린 회원에게는 보관 개수·용량 한도를 말하지 않는다(파일 하나의 크기는 모두에게 그대로다).
export const MEDIA_NOTE_KEEP_UNLIMITED = `내 계정에만 보관합니다. 사진 ${IMAGE_LIMIT_LABEL}까지, 보관 개수·용량 한도는 없어요.`;
export const mediaNoteKeep = unlimited => (unlimited === true ? MEDIA_NOTE_KEEP_UNLIMITED : MEDIA_NOTE_KEEP);
export const MEDIA_NOTE_LIMIT = `사진 ${IMAGE_LIMIT_LABEL}, 영상 ${MEDIA_LIMIT_LABEL}까지 · 사진은 나만 볼 수 있어요`;

// 보관 파일 사용량 표기 두 가지(설정 창과 보관 파일 창).
// 서버가 한도를 비워 알리면(quotaBytes·maxItems 가 null — #2528 무제한 회원) '한도 없음'으로 적는다.
const unbounded = (quotaBytes, maxItems) => quotaBytes === null && maxItems === null;
export const mediaUsageText = (usedBytes, quotaBytes, items, maxItems) =>
 unbounded(quotaBytes, maxItems)
  ? `${toMegabytes(usedBytes)} MB 사용 · ${Number(items) || 0}개 · 한도 없음`
  : `${toMegabytes(usedBytes)} MB / ${toMegabytes(quotaBytes)} MB 사용 · ${Number(items) || 0} / ${Number(maxItems) || 0}개`;
export const mediaUsageRange = (usedBytes, quotaBytes, items, maxItems) =>
 unbounded(quotaBytes, maxItems)
  ? `${toMegabytes(usedBytes)} MB · ${Number(items) || 0}개 · 한도 없음`
  : `${toMegabytes(usedBytes)} / ${toMegabytes(quotaBytes)} MB · ${Number(items) || 0} / ${Number(maxItems) || 0}개`;
