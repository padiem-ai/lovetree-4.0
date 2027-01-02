/**
 * Pages Functions 프록시 — 프런트가 부르는 서버 경계만 고정 업스트림으로 넘긴다.
 *
 * - 넘기는 경로는 workspace·관리자 읽기·미디어 UUID 경로와 지정한 auth 경로뿐이다.
 *   나머지 `/api/*`·`/auth/*` 는 404 JSON 이고, 정적 자산으로 폴백하지 않는다.
 * - 업스트림은 `env.LOVETREE_API_ORIGIN` 하나에서만 온다. 요청 헤더·쿼리·본문으로
 *   목적지를 바꿀 수 없고, 경로도 위 목록 밖으로 확장되지 않는다.
 * - 업스트림이 HTML(정적 호스트 폴백)이나 계약 밖 형식을 주면 502 JSON 으로 끊는다.
 *   "HTML 200"을 성공으로 바꾸지 않는다.
 *
 * 출처 — 같은 경로의 프록시 구현은 이 하나만 남긴다.
 * 응답 본문 완료까지의 기한·실제 읽기 취소(504)·응답 크기 상한·형식 검사·허용 헤더 목록과
 * 시험 대부분은 PR #68(`e2884e6`)의 것이고, 경로별 메서드 제한(405)과 `public/_routes.json`
 * 라우팅과 로컬 앞원진 검증(`LOVETREE_DEV_FRONT_PORT`)은 PR #69에서 더했다.
 * #1247: 옛 로그인 사슬 검증 스크립트는 걷어냈다 — 이 프록시의 계약은 시험 파일이 그대로 지킨다.
 */
import {
  DEFAULT_RESPONSE_LIMIT_BYTES, PUBLIC_TREE_RESPONSE_LIMIT_BYTES,
  WORKSPACE_RESPONSE_LIMIT_BYTES, PUBLIC_TREE_SIZE_ERROR
} from '../../server/response-limits.js';

// 경로마다 브라우저가 실제로 쓰는 메서드만 넘긴다. 그 밖은 COM2까지 내려보내지 않는다.
const MEDIA_ITEM = /^\/api\/media\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(?:png|jpg|gif|webp|mp4|webm)$/;
const MEDIA_TRASH_ITEM = /^\/api\/media\/trash\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const SHARE_ITEM = /^\/api\/shares\/[A-Za-z0-9_-]{1,128}$/;
const SHARE_DISCOVERY = /^\/api\/shares\/[A-Za-z0-9_-]{1,128}\/discovery$/;
const TREE_VISIBILITY = /^\/api\/trees\/[A-Za-z0-9_-]{1,80}\/visibility$/;
// #739 이후: 공유 판의 '둘러보기 소개' 스위치(GET·PUT) — 서버·사이트는 있었고 프록시만 막혀 404였다.
const TREE_DISCOVER = /^\/api\/trees\/[A-Za-z0-9_-]{1,80}\/discover$/;
const PUBLIC_SHARE_ITEM = /^\/api\/public\/shares\/[A-Za-z0-9_-]{1,128}$/;
const VISIT_MOMENT_SAVE = /^\/api\/visits\/[A-Za-z0-9_-]{20,64}\/moments\/[A-Za-z0-9_-]{1,80}\/save$/;
const VISIT_TREE_SAVE = /^\/api\/visits\/[A-Za-z0-9_-]{20,64}\/tree\/save$/;
const PUBLIC_VISIT_ITEM = /^\/api\/public\/visits\/[A-Za-z0-9_-]{1,128}$/;
// #1443 개인 페이지 — 공개 아이디로 읽는 공개 읽기(GET만, 로그인 없이).
const PUBLIC_PERSON_ITEM = /^\/api\/public\/people\/[A-Za-z0-9_-]{1,64}(?:\/(?:visit|moments))?$/;
// 썸네일 실측 공개 읽기(GET만, 로그인 없이) — 서버가 가로·세로를 대신 재므로 가로 영상 404가 화면 콘솔에 남지 않는다.
const YOUTUBE_THUMB_ITEM = /^\/api\/public\/youtube-thumb\/[A-Za-z0-9_-]{11}$/;
const COMMUNITY_SHARE_ACTION = /^\/api\/community\/shares\/[A-Za-z0-9_-]{1,128}\/(stats|comments|favorite|reaction|report|block)$/;
const COMMUNITY_COMMENT_ITEM = /^\/api\/community\/comments\/[A-Za-z0-9_-]{1,128}$/;
const SCOPED_COMMENT_ITEM = /^\/api\/community\/shares\/[A-Za-z0-9_-]{20,64}\/(?:moments\/[A-Za-z0-9_-]{1,80}\/)?comments\/[A-Za-z0-9_-]{1,80}$/;
const COMMUNITY_COMMENT_RESTORE = /^\/api\/community\/comments\/[A-Za-z0-9_-]{1,128}\/restore$/;
const SCOPED_COMMENT_RESTORE = /^\/api\/community\/shares\/[A-Za-z0-9_-]{20,64}\/(?:moments\/[A-Za-z0-9_-]{1,80}\/)?comments\/[A-Za-z0-9_-]{1,80}\/restore$/;
const COMMUNITY_REPORT_ITEM = /^\/api\/community\/admin\/reports\/[A-Za-z0-9_-]{1,128}$/;
// #2351 1단계: 신고 없이 바로 숨기기·보이기(관리자 PATCH 전용).
const ADMIN_HIDE_SHARE = /^\/api\/community\/admin\/shares\/[A-Za-z0-9_-]{20,64}\/visibility$/;
const ADMIN_HIDE_MOMENT = /^\/api\/community\/admin\/shares\/[A-Za-z0-9_-]{20,64}\/moments\/[A-Za-z0-9_-]{1,80}\/visibility$/;
const ADMIN_HIDE_COMMENT = /^\/api\/community\/admin\/comments\/[A-Za-z0-9_-]{1,80}\/visibility$/;
// #2351 3단계: 회원 제재 걸기·풀기·이력(관리자 전용).
const ADMIN_SANCTION = /^\/api\/community\/admin\/members\/[A-Za-z0-9_-]{1,128}\/sanctions$/;
const ADMIN_SANCTION_LIFT = /^\/api\/community\/admin\/members\/[A-Za-z0-9_-]{1,128}\/sanctions\/lift$/;
// #2351 3단계 보완: 이의 신청 처리(관리자 POST 전용).
const ADMIN_APPEAL_DECIDE = /^\/api\/community\/admin\/sanction-appeals\/[0-9]{1,18}\/decide$/;
// #1136·#1155: 순간 하나의 ♡·댓글(서버 moment-community-service). 프록시에 없으면 운영에서 '서버로 넘기지 않아요'로 막힌다(11-22).
const MOMENT_COMMUNITY = /^\/api\/community\/shares\/[A-Za-z0-9_-]{20,64}\/moments\/[A-Za-z0-9_-]{1,80}(\/reaction|\/comments|\/comments\/[A-Za-z0-9_-]{1,80}\/report|\/report)?$/;
const MOMENT_STATS_LIST = /^\/api\/community\/shares\/[A-Za-z0-9_-]{20,64}\/moments$/;
const MOMENT_STAGE = /^\/api\/community\/shares\/[A-Za-z0-9_-]{20,64}\/moments\/[A-Za-z0-9_-]{1,80}\/stage$/;
const MOMENT_SAME = /^\/api\/community\/shares\/[A-Za-z0-9_-]{20,64}\/moments\/[A-Za-z0-9_-]{1,80}\/same-moment(?:\/trees)?$/;
const STAGE_DETAIL = /^\/api\/community\/stages\/[A-Za-z0-9_-]{1,80}$/;
const STAGE_VOTE = /^\/api\/community\/stages\/[A-Za-z0-9_-]{1,80}\/vote$/;
const ADMIN_FEEDBACK_ITEM = /^\/api\/admin\/feedback\/[0-9]{1,20}$/;
const ADMIN_FEEDBACK_REPLY = /^\/api\/admin\/feedback\/[0-9]{1,20}\/reply$/;
const OPS_INGEST_PATH = '/api/ops-feedback/ingest';
const OPS_INGEST_MAX_BYTES = 8192;
const MY_POST_FOLLOWUP = /^\/api\/board\/mine\/[0-9]{1,20}\/followup$/;
// #678 후속: 고객이 자기 덧붙임을 고치거나 지우는 경로(커뮤니티 댓글 항목 경로와 같은 모양).
const MY_POST_FOLLOWUP_ITEM = /^\/api\/board\/mine\/[0-9]{1,20}\/followup\/[0-9]{1,20}$/;
const ADMIN_PERSONA_ITEM = /^\/api\/admin\/persona\/[A-Za-z0-9_-]{1,128}$/;
// 운영센터 고객 정보(261116 대표 결정) — 고객 계정 하나의 자세히 판과 그 고객이 올린 사진(읽기만).
const ADMIN_CUSTOMER_ITEM = /^\/api\/admin\/customers\/sub_[A-Za-z0-9_-]{1,128}$/;
// #2528: 운영센터 '등급 정하기' — 읽기(GET), 정하기(PUT). 관리자만 서버가 허용한다.
const ADMIN_CUSTOMER_TIER = /^\/api\/admin\/customers\/sub_[A-Za-z0-9_-]{1,128}\/tier$/;
const ADMIN_CUSTOMER_MEDIA = /^\/api\/admin\/customers\/sub_[A-Za-z0-9_-]{1,128}\/media\/[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.(?:png|jpg|gif|webp|mp4|webm)$/;
// #3021: 러브트리 5 발견 게시물 하나·반응, 취향 월드컵 하나·참여 기록(번호는 16~40자 영문·숫자·밑줄·빼기).
const V5_DISCOVERY_ITEM = /^\/api\/v5\/discoveries\/[A-Za-z0-9_-]{16,40}$/;
const V5_DISCOVERY_REACTIONS = /^\/api\/v5\/discoveries\/[A-Za-z0-9_-]{16,40}\/reactions$/;
const V5_CUP_ITEM = /^\/api\/v5\/cups\/[A-Za-z0-9_-]{16,40}$/;
const V5_CUP_PLAYS = /^\/api\/v5\/cups\/[A-Za-z0-9_-]{16,40}\/plays$/;
const V5_STORY_ITEM = /^\/api\/v5\/story-books\/sb\.[A-Za-z0-9_-]{43}$/;
const V5_STORY_REPORT = /^\/api\/v5\/story-books\/sb\.[A-Za-z0-9_-]{43}\/reports$/;
// #3376 공연 속마음 하나: 공감 · 신고.
const V5_SAY_HEART = /^\/api\/v5\/show-says\/sy\.[A-Za-z0-9_-]{24}\/heart$/;
const V5_SAY_REPORT = /^\/api\/v5\/show-says\/sy\.[A-Za-z0-9_-]{24}\/reports$/;
// #3376 공연 요청 하나 없애기, 직캠 추천 하나 없애기 · 신고.
const V5_ASK_ITEM = /^\/api\/v5\/show-asks\/ak\.[A-Za-z0-9_-]{24}$/;
const V5_SEAT_ITEM = /^\/api\/v5\/fan-seats\/fs\.[A-Za-z0-9_-]{24}$/;
const V5_SEAT_REPORT = /^\/api\/v5\/fan-seats\/fs\.[A-Za-z0-9_-]{24}\/reports$/;
// #3376 내 편집 하나 없애기, 방송국의 공감 · 신고. #3404 춤 하나: 열기 · 고치기 · 없애기, 신고.
const V5_EDIT_ITEM = /^\/api\/v5\/edits\/ed\.[A-Za-z0-9_-]{24}$/;
const V5_CAST_HEART = /^\/api\/v5\/casts\/ed\.[A-Za-z0-9_-]{24}\/heart$/;
const V5_CAST_REPORT = /^\/api\/v5\/casts\/ed\.[A-Za-z0-9_-]{24}\/reports$/;
const V5_DANCE_ITEM = /^\/api\/v5\/dances\/dn\.[A-Za-z0-9_-]{24}$/;
const V5_DANCE_REPORT = /^\/api\/v5\/dances\/dn\.[A-Za-z0-9_-]{24}\/reports$/;
const NOTICE_RECEIPT = /^\/api\/notices\/[A-Za-z0-9_-]{1,128}\/(seen|dismiss|click)$/;
const ADMIN_NOTICE_ITEM = /^\/api\/admin\/notices\/[A-Za-z0-9_-]{1,128}(\/(live|end|preview))?$/;
function noticeMethods(path) {
  if (NOTICE_RECEIPT.test(path)) return new Set(['POST']);
  const item = path.match(ADMIN_NOTICE_ITEM);
  if (!item) return null;
  if (item[2] === '/preview') return new Set(['GET']);
  if (item[2] === '/live' || item[2] === '/end') return new Set(['POST']);
  return new Set(['PATCH']);
}
function communityMethods(path) {
  if(/^\/api\/community\/shares\/[A-Za-z0-9_-]{20,64}\/comments\/[A-Za-z0-9_-]{1,80}\/report$/.test(path))return new Set(['POST']);
  if(/^\/api\/community\/follows\/[A-Za-z0-9_-]{3,20}$/.test(path))return new Set(['GET','PUT','DELETE']);
  // #1918 10번·40번: 숨긴 공개자 목록과 풀기, 회원의 그만 보기 목록(읽기·쓰기·지우기).
  if(path==='/api/community/me/blocks')return new Set(['GET']);
  // 공개 트리가 없어도 댓글 번호·공개 별명으로 차단한다. 사람 목록(GET /people)과는 다른 경로다.
  if(/^\/api\/community\/comments\/[A-Za-z0-9_-]{1,80}\/block$/.test(path))return new Set(['POST']);
  if(/^\/api\/community\/people\/[A-Za-z0-9_-]{3,20}\/block$/.test(path))return new Set(['POST']);
  if(/^\/api\/community\/me\/blocks\/[^/]{1,64}$/.test(path))return new Set(['DELETE']);
  if(path==='/api/community/me/viewer-hides')return new Set(['GET','DELETE']);
  // #2246: AI 회원 반응 받기 설정(본인 것만 읽고 쓴다).
  if(path==='/api/community/me/ai-reactions')return new Set(['GET','PUT','POST']);
  if(/^\/api\/community\/me\/viewer-hides\/(?:tree|moment|owner|comment)\/[^/]{1,300}$/.test(path))return new Set(['PUT','DELETE']);
  if(MOMENT_STATS_LIST.test(path)||MOMENT_STAGE.test(path)||MOMENT_SAME.test(path)||STAGE_DETAIL.test(path))return new Set(['GET']);
  const moment=path.match(MOMENT_COMMUNITY);
  if(moment){const tail=moment[1]||'';if(tail==='')return new Set(['GET']);if(tail==='/reaction')return new Set(['PUT','DELETE']);if(tail==='/comments')return new Set(['GET','POST']);return new Set(['POST']);}
  if(STAGE_VOTE.test(path))return new Set(['PUT','DELETE']);
  const action=path.match(COMMUNITY_SHARE_ACTION)?.[1];
  if(action==='stats')return new Set(['GET']);
  if(action==='comments')return new Set(['GET','POST']);
  if(action==='favorite'||action==='reaction')return new Set(['PUT','DELETE']);
  if(action==='report')return new Set(['POST']);
  // #1918 10번: 차단 풀기는 DELETE(같은 공유 주소), 차단은 POST.
  if(action==='block')return new Set(['POST','DELETE']);
  if(COMMUNITY_COMMENT_RESTORE.test(path)||SCOPED_COMMENT_RESTORE.test(path))return new Set(['POST']);
  if(COMMUNITY_COMMENT_ITEM.test(path)||SCOPED_COMMENT_ITEM.test(path))return new Set(['DELETE','PATCH']);
  if(COMMUNITY_REPORT_ITEM.test(path))return new Set(['PATCH']);
  if(ADMIN_HIDE_SHARE.test(path)||ADMIN_HIDE_MOMENT.test(path)||ADMIN_HIDE_COMMENT.test(path))return new Set(['PATCH']);
  if(ADMIN_SANCTION_LIFT.test(path))return new Set(['POST']);
  if(ADMIN_SANCTION.test(path))return new Set(['GET','POST']);
  if(ADMIN_APPEAL_DECIDE.test(path))return new Set(['POST']);
  // #2824 C: 운영센터 한마디 숨김·되살림(읽기 GET, 바꾸기 PUT).
  if(/^\/api\/community\/admin\/people\/[A-Za-z0-9_-]{1,128}\/profile-visibility$/.test(path))return new Set(['GET','PUT']);
  // #2351 4단계: 자동 판단 확인 완료. 목록 GET는 ALLOWED, 이 경로는 POST만 넘긴다.
  if(/^\/api\/community\/admin\/ai-reviews\/(share|moment|comment)\/(?:[a-z]{2}\.)?[A-Za-z0-9_-]{1,128}\/resolve$/.test(path))return new Set(['POST']);
  return null;
}
const ALLOWED = new Map([
  ['/api/account', new Set(['GET'])],
  // #2001: 저장본을 그리기 전에 지금 세션의 계정 식별자만 묻는 가벼운 읽기(GET만).
  ['/api/subject', new Set(['GET'])],
  ['/api/account/handle', new Set(['GET', 'PUT'])],
  ['/api/account/delete', new Set(['POST'])],
  ['/api/account/restore', new Set(['POST'])],
  ['/api/media', new Set(['GET', 'POST'])],
  ['/api/media/trash', new Set(['GET'])],
  // #1815: 보유 저장 1차 — 작업공간 변경분(PATCH)은 전체 저장(PUT)과 같은 자리를 쓴다.
  ['/api/workspace', new Set(['GET', 'PUT', 'PATCH'])],
  ['/api/shares', new Set(['GET', 'POST'])],
  ['/api/shares/preview', new Set(['POST'])],
  // 나의 공간의 트리별 공개 상태(본인 것만, GET만).
  ['/api/trees/visibility', new Set(['GET'])],
  ['/api/community/shares', new Set(['GET'])],
  // #3063: 공개 순위(순간 마음·트리 표·러비 팔로워) — GET만 넘긴다.
  ['/api/community/ranks', new Set(['GET'])],
  ['/api/community/person-fans', new Set(['GET'])],
  // #2824: 사람 단위 둘러보기 목록 — 로그인 없이 읽는 공개 목록(scope=follow만 서버가 로그인을 요구). GET만 넘긴다.
  ['/api/community/people', new Set(['GET'])],
  // 첫 화면 둘러보기 숫자(261116 PR 2) — 로그인 없이 읽는 공개 집계. GET만 넘긴다.
  ['/api/community/stats', new Set(['GET'])],
  // #2440 2단계: 나라별 트리 수 목록(코드·개수만) — 로그인 없이 읽는 공개 집계. GET만 넘긴다.
  ['/api/community/regions', new Set(['GET'])],
  // #3135: 순간의 마음 · 댓글 수를 트리 여럿으로 한 번에(GET만, 로그인 없이 읽는다).
  ['/api/community/moment-stats', new Set(['GET'])],
  ['/api/community/me/favorites', new Set(['GET'])],
  ['/api/community/me/follows', new Set(['GET'])],
  // #3213: 내가 누른 마음 · 쓴 댓글과 팔로우한 러비가 심은 트리 — 본인 것만 읽는다.
  ['/api/community/me/acts', new Set(['GET'])],
  ['/api/community/me/acts/liked', new Set(['GET'])],
  ['/api/community/me/acts/said', new Set(['GET'])],
  ['/api/community/me/planted', new Set(['GET'])],
  // #2824 C: 내 프로필(한마디·대표 트리) — 본인 것만 읽고 저장한다.
  ['/api/community/me/profile', new Set(['GET','PUT'])],
  // #2884 ①단계: 러브트리 5(/v5/) 혼자 놀이 기록 — 로그인한 본인 것만 읽고(GET) 쓴다(POST).
  // #3061: 도전 보내기 '공개로 바꾸기'가 놀이 공개 범위를 PATCH로 바꾼다(서버도 PATCH를 받는다).
  ['/api/v5/plays', new Set(['GET', 'POST', 'PATCH'])],
  // #3000 묶음 D: 러브트리 5 사람 모으기·빠졌다·러비 목록 — 공개 읽기(GET), 내 모으기(GET·PUT), 빠졌다(GET·POST).
  ['/api/v5/lovees', new Set(['GET'])],
  ['/api/v5/people', new Set(['GET'])],
  ['/api/v5/collects', new Set(['GET', 'PUT'])],
  ['/api/v5/falls', new Set(['GET', 'POST'])],
  // #3000 묶음 C: 러브트리 5 트리 전용 값 — 내 트리 읽기·쓰기(GET·PUT)와 공개 읽기(GET), 기기 값 첫 이전(POST).
  ['/api/v5/tree-extras', new Set(['GET', 'PUT'])],
  ['/api/v5/tree-extras/import', new Set(['POST'])],
  // #3000 묶음 E·F: 놀이 수(공개 읽기·기록), 2인 방(만들기·들어가기·차례·나가기), 축하 공유 상태(공개 읽기·주인 쓰기).
  ['/api/v5/play-counts', new Set(['GET', 'POST'])],
  // #3213 80-3: 세계 첫눈 반한 초 — 손님도 보내고, 서버가 센 세계 최다 초만 돌려준다(POST).
  ['/api/taps', new Set(['POST'])],
  // #3061: 로그인 전에도 방이 찼는지 상태만 읽는다(GET) · 만들기·입장·차례·나가기(POST).
  ['/api/v5/rooms', new Set(['GET', 'POST'])],
  ['/api/v5/share-state', new Set(['GET', 'PUT'])],
  // #3021: 러브트리 5 발견 게시물·반응 — 공개 읽기·내 목록(GET), 올리기(POST), 지도용 나라 집계(GET). 항목·반응 경로는 아래 정규식.
  ['/api/v5/discoveries', new Set(['GET', 'POST'])],
  ['/api/v5/discoveries/countries', new Set(['GET'])],
  // #3021 6번(취향 월드컵 작품): 목록(GET), 만들기(POST). 항목·참여 기록 경로는 아래 정규식.
  ['/api/v5/cups', new Set(['GET', 'POST'])],
  // #3063: 이야기책 — 내 목록(GET), 보내기(POST). 열기·없애기·신고는 아래 정규식.
  ['/api/v5/story-books', new Set(['GET', 'POST'])],
  // #3376: 공연 속마음 — 한 공연의 것 읽기(GET), 내 것 저장(PUT) · 삭제(DELETE). 공감 · 신고는 아래 정규식.
  ['/api/v5/show-says', new Set(['GET', 'PUT', 'DELETE'])],
  // #3376 작은 것들: 다음 공연 투표 · 단짝 · 추천 트리 즐겨찾기 · 공연 요청 · 직캠 추천 · 러비들이 멈춘 초.
  ['/api/v5/next-votes', new Set(['GET', 'PUT'])],
  ['/api/v5/pals', new Set(['GET', 'PUT'])],
  ['/api/v5/stars', new Set(['GET', 'PUT'])],
  ['/api/v5/show-asks', new Set(['GET', 'POST'])],
  ['/api/v5/fan-seats', new Set(['GET', 'POST'])],
  ['/api/v5/stops', new Set(['GET'])],
  // #3376 내 편집(본인 것만)과 방송국, #3404 내 춤.
  ['/api/v5/edits', new Set(['GET', 'PUT'])],
  ['/api/v5/casts', new Set(['GET'])],
  ['/api/v5/dances', new Set(['GET', 'POST'])],
  // 운영센터: 공연 요청과 직캠 추천을 보고(GET) 정한다(PUT). 관리자만 서버가 허용한다.
  ['/api/admin/show-asks', new Set(['GET', 'PUT'])],
  ['/api/admin/fan-seats', new Set(['GET', 'PUT'])],
  // #3182: 약관 동의 기록 — 본인 것만 읽고 더한다.
  ['/api/agreement', new Set(['GET', 'POST'])],
  // #3021 5·7번: 계정별 동의 — 나라 공개 동의와 닮은 러비 매칭 참여 동의(본인 것만).
  ['/api/v5/country-consent', new Set(['GET', 'PUT'])],
  ['/api/v5/match-prefs', new Set(['GET', 'PUT'])],
  ['/api/v5/character', new Set(['GET', 'PUT'])],
  // #3213: 체험 기록 — 로그인한 본인 것만 읽고(GET) 바꾼다(PUT).
  ['/api/v5/cover', new Set(['GET', 'PUT'])],
  ['/api/v5/keep', new Set(['GET', 'PUT'])],
  // #3213: 내 채널 — 로그인한 본인 것만 읽고(GET) 따라가거나 끈다(POST).
  ['/api/v5/channels', new Set(['GET', 'POST'])],
  ['/api/v5/kin', new Set(['GET'])],
  ['/api/community/me/moments', new Set(['GET'])],
  // #1865 3단계: 내 트리의 공개 주소(로그인 전용 읽기).
  ['/api/community/me/public-trees', new Set(['GET'])],
  // #2246: AI 회원 반응 받기 설정 — 로그인한 본인 것만 읽고 쓴다.
  ['/api/community/me/ai-reactions', new Set(['GET', 'PUT', 'POST'])],
  // #1098 3단계 '내 소식' — 로그인한 사람의 목록(열면 읽음 표시)·안 읽은 수(읽기만).
  ['/api/community/my-news', new Set(['GET'])],
  ['/api/community/my-news/unread-count', new Set(['GET'])],
  ['/api/community/my-news/tree-counts', new Set(['POST'])],
  ['/api/community/admin/reports', new Set(['GET'])],
  // #2351 3단계 보완: 운영센터 '제재' 탭 목록(GET만), 회원 본인의 제재 보기(GET)·이의 신청(POST).
  ['/api/community/admin/sanctions', new Set(['GET'])],
  ['/api/community/me/sanction', new Set(['GET'])],
  ['/api/community/me/sanction/appeal', new Set(['POST'])],
  // #2351 4단계: 자동 판단 확인 대기 목록. GET만 넘긴다.
  ['/api/community/admin/ai-reviews', new Set(['GET'])],
  // #627 3단계 '다른 팬 보기' — 같은 꼬리표의 공개 순간(GET만).
  ['/api/public/tag-moments', new Set(['GET'])],
  // #1025: 공개 세로 순간 무작위 조회(GET만, 로그인 없이 읽는다).
  ['/api/public/moments', new Set(['GET'])],
  // #3063: 공개 순간 글자 찾기(POST만, 찾는 말은 본문으로만 받는다).
  ['/api/public/moment-search', new Set(['POST'])],
  ['/api/feedback', new Set(['POST'])],
  [OPS_INGEST_PATH, new Set(['POST'])],
  ['/api/board', new Set(['POST'])],
  ['/api/board/mine', new Set(['GET'])],
  ['/api/board/journal/today', new Set(['GET'])],
  ['/api/admin/feedback', new Set(['GET'])],
  ['/api/admin/journals', new Set(['GET'])],
  ['/api/youtube/oembed', new Set(['GET'])],
  ['/api/youtube/scene-candidates', new Set(['GET'])],
  ['/api/youtube/playlist', new Set(['GET'])],
  // #2566: 쉬운 추가 앱 안 검색 — GET만 넘긴다(회원만, 서버가 하루 횟수를 센다).
  ['/api/youtube/search', new Set(['GET'])],
  // #2251 3단계 B: 내 트리를 유튜브 재생목록으로 보내기(기본 꺼짐 스위치). 상태는 GET, 나머지는 POST만 넘긴다.
  ['/api/youtube/playlist-export/status', new Set(['GET'])],
  ['/api/youtube/playlist-export/start', new Set(['POST'])],
  ['/api/youtube/playlist-export/exchange', new Set(['POST'])],
  ['/api/youtube/playlist-export/run', new Set(['POST'])],
  ['/api/youtube/playlist-export/cancel', new Set(['POST'])],
  ['/api/tiktok/oembed', new Set(['GET'])],
  // #791 2단계: 비메오 정보 읽기 — GET만 넘긴다(로그인 필요, 서버가 비메오 공개 정보를 대신 가져온다).
  ['/api/vimeo/oembed', new Set(['GET'])],
  // #2335: 스카우트 초안 — POST만 넘긴다(서버가 공용 창구를 대신 부른다).
  ['/api/scout/draft', new Set(['POST'])],
  // #2369: 영상별 자동 태그 읽기 — POST만 넘긴다(로그인 필요, 끝난 행만 돌려준다).
  ['/api/video-auto-tags', new Set(['POST'])],
  // #2380: AI 도우미 대화 — 본문은 SSE 스트림으로 그대로 넘긴다(상태 읽기는 GET만). #2880: 옛 /api/ai-assist 길은 걷어 냈다.
  ['/api/ai-assist/ask', new Set(['POST'])],
  ['/api/ai-assist/status', new Set(['GET'])],
  // #2501: AI 도우미 2단계(트리 정리·소개글) — 제안만 만드는 POST 두 개. 창구 예산 60초를 기다린다.
  ['/api/ai-assist/tree-tidy', new Set(['POST'])],
  ['/api/ai-assist/tree-review', new Set(['POST'])],
  ['/api/ai-assist/intro', new Set(['POST'])],
  ['/api/ai-assist/import-sort', new Set(['POST'])],
  // #2502: 말로 찾기 — POST만 넘긴다(창구 예산 25초를 JSON 기한으로 기다린다).
  ['/api/ai-assist/find', new Set(['POST'])],
  // #2521 2단계 B: 추가할 만한 영상 찾기 — POST만 넘긴다(공개 자료를 훑어 고르므로 긴 기한을 쓴다).
  ['/api/ai-assist/more-videos', new Set(['POST'])],
  // #2441: 사용자 글 AI 번역(공개 글 한정, 기본 꺼짐) — 번역 요청은 POST, 켜져 있는지는 GET만 넘긴다.
  ['/api/text-translations', new Set(['POST'])],
  ['/api/text-translations/status', new Set(['GET'])],
  ['/api/notices', new Set(['GET'])],
  ['/api/notices/active', new Set(['GET'])],
  ['/api/admin/notices', new Set(['GET', 'POST'])],
  ['/api/admin/session', new Set(['GET'])],
  ['/api/admin/roles', new Set(['GET'])],
  // 운영센터 '한눈에' 숫자(#671 후속) — 서버 경로는 있었지만 프록시 허용 목록에 없어 404였다. GET만 넘긴다.
  ['/api/admin/stats', new Set(['GET'])],
  // #2407 1단계: 운영센터 사용량 읽기 — GET만 넘긴다.
  ['/api/admin/usage', new Set(['GET'])],
  // #2407 2단계: 화면 열기 세기 — POST만 넘긴다(개인 단위 기록 없이 합계만).
  ['/api/usage/views', new Set(['POST'])],
  // #3135: 공유로 온 흐름 합계 — POST만 넘긴다. 사람별 값은 받지 않는다.
  ['/api/share-flow', new Set(['POST'])],
  // #3135: 운영센터 흐름 칸 — GET만 넘긴다.
  ['/api/admin/share-flow', new Set(['GET'])],
  // 운영센터 고객 정보(261116 대표 결정) — 목록·자세히 판·열람 기록·사진 내려받기(읽기만).
  ['/api/admin/customers', new Set(['GET'])],
  ['/api/admin/customers/views', new Set(['GET'])],
  // #2246: AI 반응 받기 설정별 회원 수(관리자만, 읽기만).
  ['/api/admin/customers/ai-reactions', new Set(['GET'])],
  // #2010: AI 고객 페르소나 키 로그인 — POST만 넘긴다. 운영자 발급·목록·끊기 경로는 운영센터 화면이 생길 때까지 넘기지 않는다.
  ['/api/auth/persona-key', new Set(['POST'])],
  // #2247: 키 로그인 도구가 키를 보내기 전에 지금 로그인 상태를 묻는 읽기(GET만).
  ['/api/auth/status', new Set(['GET'])],
  ['/auth/login', new Set(['GET'])],
  ['/auth/callback', new Set(['GET', 'POST'])],
  ['/auth/logout', new Set(['POST'])]
]);
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
// #1922 11: 올린 파일 이름(x-lovetree-file-name)도 서버까지 넘긴다 — 화면은 예전부터 보내고 있었다.
const REQUEST_HEADERS = ['cookie', 'content-type', 'accept', 'accept-language', 'authorization', 'origin', 'idempotency-key', 'x-lovetree-subject', 'x-lovetree-upload-id', 'x-lovetree-file-name', 'x-lt-assist', 'x-lt-memo-key', 'if-none-match'];
const RESPONSE_HEADERS = ['content-type', 'location', 'cache-control', 'x-content-type-options', 'www-authenticate', 'content-security-policy', 'etag', 'retry-after', 'x-accel-buffering'];

// 기존 도구와 시험이 쓰는 상수 이름은 같은 기준을 다시 내보낸다.
export { DEFAULT_RESPONSE_LIMIT_BYTES, WORKSPACE_RESPONSE_LIMIT_BYTES };

export function upstreamOrigin(env) {
  const raw = typeof env?.LOVETREE_API_ORIGIN === 'string' ? env.LOVETREE_API_ORIGIN.trim() : '';
  if (!raw) return null;
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.username || url.password) return null;
  if (url.pathname !== '/' || url.search || url.hash) return null;
  if (url.protocol === 'https:') return url.origin;
  // 격리 검증용 loopback만 http를 허용한다. 평문 공인 주소는 받지 않는다.
  if (url.protocol === 'http:' && LOOPBACK.has(url.hostname)) return url.origin;
  return null;
}

export function jsonError(status, code, message) {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
}

class UpstreamTooLarge extends Error {}

// 원문 바이트를 제한 안에서만 모은다. 문자열로 바꾸거나 JSON을 다시 만들지 않는다.
async function readIngestBytes(request) {
  if (Number(request.headers.get('content-length')) > OPS_INGEST_MAX_BYTES) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const bytes = new Uint8Array(OPS_INGEST_MAX_BYTES);
  let size = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) return bytes.slice(0,size);
      if (size + value.byteLength > bytes.byteLength) {
        await reader.cancel().catch(() => {});
        return null;
      }
      bytes.set(value,size);
      size += value.byteLength;
    }
  } finally { reader.releaseLock(); }
}

const encoder = new TextEncoder();
async function hmacKey(secret, usage) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC',hash:'SHA-256'}, false, [usage]);
}
function signedBytes(prefix, body) {
  const head = encoder.encode(prefix);
  const bytes = new Uint8Array(head.length + body.length);
  bytes.set(head); bytes.set(body,head.length);
  return bytes;
}
async function verifyOpsIngest(request, env, proxySecret) {
  const secret = env?.LOVETREE_OPS_INGEST_SECRET;
  if (typeof secret !== 'string' || !secret.trim() || proxySecret.length < 32) {
    return {error:jsonError(503,'ingest_unavailable','운영센터 연결이 설정되지 않았어요.')};
  }
  const body = await readIngestBytes(request).catch(() => null);
  if (body === null) return {error:jsonError(400,'invalid_body','요청 본문 크기나 형식을 확인해 주세요.')};
  const site = request.headers.get('x-pd-site');
  const timestamp = request.headers.get('x-pd-timestamp') || '';
  const signature = request.headers.get('x-pd-signature') || '';
  const time = Number(timestamp);
  if (site !== 'lovetree' || !/^\d{1,16}$/.test(timestamp) || !Number.isSafeInteger(time) || Math.abs(Date.now()-time)>300_000 || !/^sha256=[0-9a-fA-F]{64}$/.test(signature)) {
    return {error:jsonError(401,'invalid_signature','운영센터 요청을 확인할 수 없어요.')};
  }
  const received = Uint8Array.from(signature.slice(7).match(/../g), value => parseInt(value,16));
  const valid = await crypto.subtle.verify('HMAC',await hmacKey(secret,'verify'),received,signedBytes(`${timestamp}\nlovetree\n`,body));
  if (!valid) return {error:jsonError(401,'invalid_signature','운영센터 요청을 확인할 수 없어요.')};
  // 외부 서명은 전달하지 않는다. 기존 프록시 비밀로 원문에 묶인 별도 증명을 만든다.
  const marker = new Uint8Array(await crypto.subtle.sign('HMAC',await hmacKey(proxySecret,'sign'),signedBytes('lovetree:ops-feedback-ingest\n',body)));
  return {body, marker:Array.from(marker,b=>b.toString(16).padStart(2,'0')).join('')};
}

// 기한은 헤더 수신이 아니라 **응답 본문 완료**까지 적용한다. 헤더만 오고 본문이 멈춘
// 업스트림을 그대로 흘리면 클라이언트가 영원히 기다리므로, 읽기를 우리 손으로 끝낸다.
async function readWithDeadline(upstream, { limit, timedOut, cancel }) {
  if (!upstream.body) return new Uint8Array(0);
  const reader = upstream.body.getReader();
  cancel.current = () => reader.cancel().catch(() => {});
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (timedOut()) return null;
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new UpstreamTooLarge('too large');
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    cancel.current = null;
  }
  const merged = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
  return merged;
}

// #1924: 서버가 먼저 끝나게 프록시의 대기 시간을 35초·미디어 65초로 둔다.
// 스카우트 일반 창구는 서버 60초 + 여유를 기다린다(경로별 예외).
export const DEFAULT_PROXY_TIMEOUT_MS = 35_000;
export const DEFAULT_PROXY_LONG_TIMEOUT_MS = 65_000;
export const SCOUT_PROXY_TIMEOUT_MS = 65_000;
// #2380: AI 상담 스트림도 서버 45초 + 여유를 더해 50초로 둔다(스트림을 모으지 않고 그대로 넘긴다).
export const ASSIST_PROXY_TIMEOUT_MS = 50_000;
// #2501: 트리 정리·소개글은 창구 예산 60초 + 서버 여유라 70초로 둔다(창구 62초 < 서버 66초 < 프록시 70초).
export const ASSIST_JSON_PROXY_TIMEOUT_MS = 70_000;
export function createProxy({ fetcher = (...args) => fetch(...args), timeoutMs = DEFAULT_PROXY_TIMEOUT_MS, longTimeoutMs = DEFAULT_PROXY_LONG_TIMEOUT_MS, maxResponseBytes, retryDelayMs = 1_500, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  return async function onRequest({ request, env }) {
    const incoming = new URL(request.url);
    const mediaTrashItem = MEDIA_TRASH_ITEM.test(incoming.pathname);
    const media = incoming.pathname === '/api/media' || incoming.pathname === '/api/media/trash' || mediaTrashItem || MEDIA_ITEM.test(incoming.pathname) || ADMIN_CUSTOMER_MEDIA.test(incoming.pathname);
    const publicTreeRead = PUBLIC_SHARE_ITEM.test(incoming.pathname) || PUBLIC_VISIT_ITEM.test(incoming.pathname);
    // #1443: 개인 페이지 읽기는 공개 읽기지만 응답이 작아 트리 응답 상한·안내는 쓰지 않는다.
    const publicRead = publicTreeRead || PUBLIC_PERSON_ITEM.test(incoming.pathname);
    const publicTreeResponse = publicTreeRead || (incoming.pathname === '/api/shares/preview' && request.method === 'POST');
    const methods = ALLOWED.get(incoming.pathname)
      || (MEDIA_ITEM.test(incoming.pathname) ? new Set(['GET','DELETE']) : null)
      || (mediaTrashItem ? new Set(['PATCH','DELETE']) : null)
      || (SHARE_ITEM.test(incoming.pathname) ? new Set(['DELETE']) : null)
      || (SHARE_DISCOVERY.test(incoming.pathname) ? new Set(['PUT','DELETE']) : null)
      || (TREE_VISIBILITY.test(incoming.pathname) ? new Set(['GET','PUT']) : null)
      || (TREE_DISCOVER.test(incoming.pathname) ? new Set(['GET','PUT']) : null)
      || (publicRead ? new Set(['GET']) : null)
      || (YOUTUBE_THUMB_ITEM.test(incoming.pathname) ? new Set(['GET']) : null)
      || (VISIT_MOMENT_SAVE.test(incoming.pathname) ? new Set(['POST']) : null)
      || (VISIT_TREE_SAVE.test(incoming.pathname) ? new Set(['POST']) : null)
      || (ADMIN_FEEDBACK_ITEM.test(incoming.pathname) ? new Set(['GET','PATCH']) : null)
      || (ADMIN_FEEDBACK_REPLY.test(incoming.pathname) ? new Set(['POST']) : null)
      || (MY_POST_FOLLOWUP.test(incoming.pathname) ? new Set(['POST']) : null)
      || (MY_POST_FOLLOWUP_ITEM.test(incoming.pathname) ? new Set(['PATCH','DELETE']) : null)
      || (ADMIN_PERSONA_ITEM.test(incoming.pathname) ? new Set(['GET','PUT']) : null)
      || (ADMIN_CUSTOMER_ITEM.test(incoming.pathname) ? new Set(['GET']) : null)
      || (ADMIN_CUSTOMER_MEDIA.test(incoming.pathname) ? new Set(['GET']) : null)
      || (ADMIN_CUSTOMER_TIER.test(incoming.pathname) ? new Set(['GET','PUT']) : null)
      || (V5_DISCOVERY_REACTIONS.test(incoming.pathname) ? new Set(['POST']) : null)
      || (V5_DISCOVERY_ITEM.test(incoming.pathname) ? new Set(['GET','PUT','PATCH','DELETE']) : null)
      || (V5_CUP_PLAYS.test(incoming.pathname) ? new Set(['POST']) : null)
      || (V5_CUP_ITEM.test(incoming.pathname) ? new Set(['GET','PUT','PATCH','DELETE']) : null)
      || (V5_STORY_REPORT.test(incoming.pathname) ? new Set(['POST']) : null)
      || (V5_STORY_ITEM.test(incoming.pathname) ? new Set(['GET','DELETE']) : null)
      || (V5_SAY_HEART.test(incoming.pathname) ? new Set(['PUT']) : null)
      || (V5_SAY_REPORT.test(incoming.pathname) ? new Set(['POST']) : null)
      || (V5_ASK_ITEM.test(incoming.pathname) ? new Set(['DELETE']) : null)
      || (V5_SEAT_ITEM.test(incoming.pathname) ? new Set(['DELETE']) : null)
      || (V5_SEAT_REPORT.test(incoming.pathname) ? new Set(['POST']) : null)
      || (V5_EDIT_ITEM.test(incoming.pathname) ? new Set(['DELETE']) : null)
      || (V5_CAST_HEART.test(incoming.pathname) ? new Set(['PUT']) : null)
      || (V5_DANCE_ITEM.test(incoming.pathname) ? new Set(['GET', 'PUT', 'DELETE']) : null)
      || (V5_CAST_REPORT.test(incoming.pathname) || V5_DANCE_REPORT.test(incoming.pathname) ? new Set(['POST']) : null)
      || noticeMethods(incoming.pathname)
      || communityMethods(incoming.pathname);
    if (!methods) return jsonError(404, 'not_proxied', '이 경로는 서버로 넘기지 않아요.');
    if (!methods.has(request.method)) return jsonError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');

    const origin = upstreamOrigin(env);
    if (!origin) return jsonError(503, 'storage_unavailable', '서버 저장 주소가 설정되지 않았어요.');

    const headers = new Headers();
    for (const name of REQUEST_HEADERS) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    // 로그아웃 의견의 '같은 곳' 제한용. Cloudflare가 붙인 접속 IP를 서버에 알린다 —
    // 브라우저가 보낸 값으로 덮어쓸 수 없게 여기서 마지막에 설정한다(#540).
    const forwardedIp = publicRead ? '' : (request.headers.get('x-forwarded-for') || '').split(',')[0];
    const clientIp = String(request.headers.get('cf-connecting-ip') || forwardedIp || '').trim();
    if (clientIp) headers.set('x-lovetree-client-ip', clientIp.slice(0, 64));
    // 서버 요청 출처 확인용 공유 머리말 — 브라우저가 보낸 값과 같은 이름을 쓰지 않는다.
    const proof = typeof env?.LOVETREE_PROXY_SECRET === 'string' ? env.LOVETREE_PROXY_SECRET.trim() : '';
    if (proof) headers.set('x-lovetree-proxy-proof', proof);
    let ingestBody;
    if (incoming.pathname === OPS_INGEST_PATH) {
      const verified = await verifyOpsIngest(request,env,proof);
      if (verified.error) return verified.error;
      ingestBody = verified.body;
      headers.set('x-lovetree-ops-ingest-proof',verified.marker);
    }

    // 타이머는 응답 본문까지 읽고 나서야 해제한다. 만료되면 업스트림 요청과 읽기를 함께 취소한다.
    const controller = new AbortController();
    const cancel = { current: null };
    let expired = false;
    const scoutDraft = incoming.pathname === '/api/scout/draft';
    const assistAsk = incoming.pathname === '/api/ai-assist/ask';
    const assistChat = assistAsk;
    // #2441: 번역은 창구 대기가 최대 45초라 상담과 같은 기한을 쓴다(본문은 SSE가 아닌 JSON).
    const textTranslation = incoming.pathname === '/api/text-translations';
    const assistJson = incoming.pathname === '/api/ai-assist/tree-tidy' || incoming.pathname === '/api/ai-assist/tree-review' || incoming.pathname === '/api/ai-assist/intro' || incoming.pathname === '/api/ai-assist/import-sort' || incoming.pathname === '/api/ai-assist/find' || incoming.pathname === '/api/ai-assist/more-videos';
    const assistBudget = assistAsk || assistJson ? ASSIST_JSON_PROXY_TIMEOUT_MS : ASSIST_PROXY_TIMEOUT_MS;
    const timer = setTimeout(() => {
      expired = true;
      controller.abort();
      cancel.current?.();
    }, Math.max(0, assistJson || assistChat || textTranslation ? Math.max(timeoutMs, assistBudget) : scoutDraft ? Math.max(timeoutMs, SCOUT_PROXY_TIMEOUT_MS) : (media ? Math.max(timeoutMs, longTimeoutMs) : timeoutMs)));
    const timedOut = () => expired;

    try {
      const sendsBody = request.method !== 'GET' && request.method !== 'HEAD';
      let upstream;
      // #1175: API 재시작 직후처럼 연결 자체가 안 될 때만 잠시 뒤 한 번 더 부른다.
      // 응답을 한 번이라도 받았으면(시간 초과·5xx 포함) 다시 보내지 않는다 — 1회용 표·상태의 이중 사용을 막는다.
      // 본문이 있는 요청도 재전송하지 않는다(스트림을 다시 읽을 수 없고 상태가 두 번 소비될 수 있다).
      for (let attempt = 0; ; attempt += 1) {
        try {
          upstream = await fetcher(`${origin}${incoming.pathname}${incoming.search}`, {
            method: request.method,
            headers,
            ...(sendsBody ? { body: ingestBody ?? request.body, duplex: 'half' } : {}),
            redirect: 'manual',
            signal: controller.signal
          });
          break;
        } catch (error) {
          if (expired) throw error;
          if (attempt > 0 || sendsBody) throw error;
          await sleep(retryDelayMs);
          if (expired) throw error;
        }
      }
      if (expired) { await upstream.body?.cancel().catch(() => {}); return jsonError(504, 'upstream_timeout', '서버 응답이 제때 오지 않았어요.'); }

      // 정적 호스트 폴백(HTML)이나 계약 밖 형식은 성공이 아니다.
      const type = String(upstream.headers.get('content-type') || '').toLowerCase();
      const stageVoteDeleted = upstream.status === 204 && request.method === 'DELETE' && STAGE_VOTE.test(incoming.pathname);
      // #3067: 조건부 읽기(GET·HEAD)의 304 Not Modified 는 본문이 없는 것이 정상이다(머리말에 content-type 이 없거나 빠질 수 있다). 계약 위반으로 막지 않고 그대로 넘긴다.
      const notModified = upstream.status === 304 && (request.method === 'GET' || request.method === 'HEAD');
      const mediaBinary = (MEDIA_ITEM.test(incoming.pathname) || ADMIN_CUSTOMER_MEDIA.test(incoming.pathname)) && request.method === 'GET' && upstream.ok && /^(?:image\/(?:png|jpeg|gif|webp)|video\/(?:mp4|webm))(?:;|$)/.test(type);
      const invalid = type.includes('text/html')
        || (incoming.pathname.startsWith('/api/') && !stageVoteDeleted && !notModified && !(type.includes('application/json') || (media && mediaBinary) || (assistChat && type.includes('text/event-stream'))));
      if (invalid) {
        await upstream.body?.cancel().catch(() => {});
        return jsonError(502, 'upstream_invalid_response', type.includes('text/html')
          ? '서버가 문서가 아닌 응답을 보냈어요.'
          : '서버 응답 형식이 예상과 달라요.');
      }

      // #2380: SSE는 모으지 않고 그대로 넘긴다. 헤더 뒤에도 경로별 안전 기한을 적용한다.
      if (assistChat && upstream.ok && type.includes('text/event-stream') && upstream.body) {
        const streamTimer = setTimeout(() => { try { controller.abort(); } catch { /* 무시 */ } }, Math.max(0, Math.max(timeoutMs, assistBudget)));
        streamTimer.unref?.();
        const streamOut = new Headers();
        if (assistAsk && upstream.headers.get('x-lt-assist-tools') === '1') streamOut.set('x-lt-assist-tools', '1');
        for (const name of RESPONSE_HEADERS) {
          const value = upstream.headers.get(name);
          if (value) streamOut.set(name, value);
        }
        for (const cookie of (typeof upstream.headers.getSetCookie === 'function' ? upstream.headers.getSetCookie() : [])) streamOut.append('set-cookie', cookie);
        return new Response(upstream.body, { status: upstream.status, headers: streamOut });
      }

      // Workspace writes can return the full authoritative state after a trash change.
      const workspaceResponse = incoming.pathname === '/api/workspace';
      const responseLimit = maxResponseBytes ?? (publicTreeResponse ? PUBLIC_TREE_RESPONSE_LIMIT_BYTES
        : workspaceResponse ? WORKSPACE_RESPONSE_LIMIT_BYTES : DEFAULT_RESPONSE_LIMIT_BYTES);
      const body = await readWithDeadline(upstream, { limit: responseLimit, timedOut, cancel });
      if (body === null) return jsonError(504, 'upstream_timeout', '서버 응답이 제때 오지 않았어요.');

      const out = new Headers();
      for (const name of RESPONSE_HEADERS) {
        const value = upstream.headers.get(name);
        if (value) out.set(name, value);
      }
      if (stageVoteDeleted) out.set('cache-control', 'no-store');
      const cookies = typeof upstream.headers.getSetCookie === 'function' ? upstream.headers.getSetCookie() : [];
      for (const cookie of cookies) out.append('set-cookie', cookie);

      const empty = upstream.status === 204 || upstream.status === 304 || body.byteLength === 0;
      return new Response(empty ? null : body, { status: upstream.status, headers: out });
    } catch (error) {
      if (expired) return jsonError(504, 'upstream_timeout', '서버 응답이 제때 오지 않았어요.');
      if (error instanceof UpstreamTooLarge) {
        if (publicTreeResponse) {
          const { status, code, message } = PUBLIC_TREE_SIZE_ERROR;
          return jsonError(status, code, message);
        }
        return jsonError(502, 'upstream_response_too_large', '서버 응답이 너무 커 중계를 멈췄어요.');
      }
      return jsonError(502, 'upstream_unreachable', '서버에 닿지 못했어요.');
    } finally {
      clearTimeout(timer);
    }
  };
}

// 프록시가 넘기는 전체 경로 — 서버 진입 분기 표 검사에서 쓴다(#1047). 값은 그대로 두고 읽기용으로만 내보낸다.
export const ALLOWED_PATHS = ALLOWED;

// #1250: Pages Functions가 서버를 직접 부를 때도 프록시와 같은 출처 확인 머리말을 붙인다.
// (사이트맵·공유 미리보기는 프록시를 거치지 않고 서버를 부르므로, 빠지면 서버가 '머리말 없음'으로 기록하고 막기 모드에서 거절한다.)
export function proxyProofHeaders(env) {
  const proof = typeof env?.LOVETREE_PROXY_SECRET === 'string' ? env.LOVETREE_PROXY_SECRET.trim() : '';
  return proof ? { 'x-lovetree-proxy-proof': proof } : {};
}
