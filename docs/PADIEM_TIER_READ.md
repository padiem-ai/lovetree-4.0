# PADIEM 등급 읽기 운영 메모 (#2592)

등급(free·plus·pro·max)의 원본은 PADIEM이다. 러브트리는 등급만 PADIEM에서 읽고, 운영 역할(관리자·AI 고객·시험 계정)은 지금처럼 러브트리가 판정한다. 등급을 정하는 운영센터 자리는 그대로 두고, 화면에는 출처(PADIEM / 러브트리 기록)만 작게 붙인다. 테스트 기간 한도는 Free에만 있고 Plus·Pro·Max는 무제한이다(숫자 표는 그대로 둔다).

## 환경값

| 이름 | 뜻 |
|---|---|
| `PADIEM_TIER_READ_KEY` | Chat 등급 읽기 키. 서버 환경에만 두며 코드·문서·로그에 적지 않는다. |
| `PADIEM_TIER_READ_URL` | 등급 읽기 주소. 비우면 기본값 `https://chat.padiem.net/api/ops/member-tier`를 쓴다. |

## 판정 순서와 대체 순서

- 판정: 운영 역할(관리자 → admin, AI 고객·시험 → max) → PADIEM 등급 → 러브트리 자체 기록. 역할이 있으면 PADIEM을 묻지 않는다.
- 대체: PADIEM 값(응답의 `cache_seconds`, 기본 60초) → 마지막으로 받은 PADIEM 값 → 러브트리 기록. 오류·시간 초과(2초)·503이면 이 순서로 떨어진다. 401이면 키 문제로 운영 오류 기록을 남긴다(키·응답 본문은 남기지 않는다).

## 끄는 법

`PADIEM_TIER_READ_KEY`를 빼면 아예 부르지 않고 러브트리 기록만 쓴다. 미리보기 환경(`LOVETREE_PREVIEW=1` 또는 `NODE_ENV=preview`)에서도 부르지 않는다.

## 호출 규격

서버 간 호출만 쓴다. 머리에는 `X-Padiem-Tier-Read-Key`와 `Content-Type: application/json`만 싣고 Cookie·Authorization·Origin은 붙이지 않는다. 본문은 `{"account_id": "<PADIEM 계정 id>"}` 하나뿐이며 쿼리 문자열은 쓰지 않는다.
