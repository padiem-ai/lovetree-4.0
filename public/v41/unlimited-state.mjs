// #2528: 서버가 알려 준 '무제한' 값(GET /api/account 의 unlimited)만 따른다.
// 판정(관리자·AI 고객·베타 표시)은 서버 한 곳이 하고, 화면은 이 값으로 자기 쪽 개수 안내·상한만 풀거나 푸지 않는다.
// 로그아웃·읽기 실패·옛 서버 응답(unlimited 없음)은 모두 거짓이다 — 열린 쪽으로 실패하지 않는다.
let unlimited = false;

export function setUnlimited(value) { unlimited = value === true; }
export function isUnlimitedMember() { return unlimited; }
