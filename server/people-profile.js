// #2824 C단계: 사람 프로필(한마디·대표 트리) 규칙 한 벌. 서비스(server/community-service.js)가 쓴다.
// 한마디는 60자, 줄바꿈 없음, 웹 주소·이메일·전화번호 모양이면 거절한다(실명·연락처를 받지 않는다).
import { ApiError } from './errors.js';

export const PROFILE_BIO_MAX = 60;
export const PROFILE_WRITE_LIMIT = 20; // 분당 저장 수 — 팔로우 쓰기와 같은 수준
export const PROFILE_TREE_ID = /^[A-Za-z0-9_-]{1,128}$/;

const URL_SHAPE = /(?:[a-z][a-z0-9+.-]{1,15}:\/\/|\bwww\.|\b[a-z0-9-]{1,63}(?:\.[a-z0-9-]{1,63})*\.(?:com|net|org|kr|io|co|me|ly|gg|app|xyz|info|biz|tv|link|site|shop|page|dev|to|be|in|jp|cn|us|uk|so|ai|im|fm|cc|ws|kakao|naver)\b)/i;
const EMAIL_SHAPE = /[^\s@]+@[^\s@]+\.[^\s@]{2,}/;
// 숫자·띄어쓰기·-·.·()·+ 로 이어진 덩어리에 숫자가 9개 이상이면 전화번호 모양으로 본다.
const NUMBER_RUN = /\+?[0-9０-９][0-9０-９\s().+\-]*[0-9０-９]/g;
const digitCount = text => (text.match(/[0-9０-９]/g) || []).length;

export function bioShapeProblem(text) {
  if (URL_SHAPE.test(text)) return 'url';
  if (EMAIL_SHAPE.test(text)) return 'email';
  for (const run of text.match(NUMBER_RUN) || []) if (digitCount(run) >= 9) return 'phone';
  return '';
}

// 본문 bio 칸을 읽는다: 없으면 undefined(그대로 둠), null·빈 글은 지움, 나머지는 검사한 글.
export function readBio(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') throw new ApiError(400, 'profile_bio_invalid', '한마디를 확인해 주세요.');
  if (/[\r\n\u2028\u2029]/.test(value)) throw new ApiError(400, 'profile_bio_newline', '한마디는 한 줄로 적어 주세요.');
  const text = value.trim();
  if (!text) return null;
  if ([...text].length > PROFILE_BIO_MAX) throw new ApiError(400, 'profile_bio_too_long', `한마디는 ${PROFILE_BIO_MAX}자까지 적을 수 있어요.`);
  if (/[\u0000-\u001f\u007f]/.test(text)) throw new ApiError(400, 'profile_bio_invalid', '한마디를 확인해 주세요.');
  if (bioShapeProblem(text)) throw new ApiError(400, 'profile_bio_contact', '한마디에는 웹 주소·이메일·전화번호를 넣을 수 없어요.');
  return text;
}

// 본문 representativeTreeId 칸을 읽는다: 없으면 undefined, null·빈 글은 지움(자동 대표).
export function readRepresentativeTreeId(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !PROFILE_TREE_ID.test(value)) throw new ApiError(400, 'profile_tree_invalid', '대표 트리를 확인해 주세요.');
  return value;
}

// 공개로 보여 줄 한마디: 본인이 썼고 운영센터가 숨기지 않았을 때만.
export const publicBio = profile => profile && profile.bio && !profile.textHiddenAt ? profile.bio : null;
