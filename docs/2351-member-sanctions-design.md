# #2351 3단계 — 회원 제재 설계 (보완)

기준: `padiem-ai/lovetree-4.0` main `26cc3bd4` (2026-12-10)

## 0. 출발점

3단계의 첫 구현은 이미 main에 있다(PR #2377, 2026-12-08 병합 `ef65236`). 들어 있는 것은 제재 표, 쓰기 거절, 정지 중 공개 숨김, 강제 탈퇴 90일 보관, 이메일 해시로 재가입 막기, 내 소식 한 줄이다. 이 문서는 그 위에 빠진 것을 채운 설계다. 새로 채운 것은 아래와 같다.

- 겹친 제재의 우선순위
- 쓰기 막기를 한곳(로그인 확인 경계)에서 걸기
- 기간 끝 알림
- 이의 신청(표·API·관리자 처리)
- 관리자 '제재' 탭
- 회원 화면의 쓰기 제한 안내·정지 안내 화면
- 보기 전용 관리자 키 403

## 1. 지금 코드 (main 기준 파일:줄)

| 무엇 | 자리 |
|---|---|
| 처리 기록 표 | `server/db/schema.sql:542` `lovetree_community_moderation_audit`. 허용값은 `schema.sql:609`(member-sanctions-261208과 같음) — 동작 14종, 대상 `report·share·comment·moment·member` |
| 처리 기록 사유 칸 | `server/db/migrations/moderation-moment-hide-261208.sql:6` `reason text` (500자는 서비스가 검사) |
| 숨기기 표 | `schema.sql:533` `lovetree_community_hidden_shares`, `schema.sql:570` `lovetree_community_hidden_moments`. 댓글은 `status='hidden'` |
| 신고 표 | `schema.sql:488` `lovetree_community_reports` (`moment_id` 칸은 2단계) |
| 제재 표 | `schema.sql:583` `lovetree_community_member_sanctions`(덧붙이기만, 가장 최근 행이 판정), `schema.sql:596` `lovetree_community_sanctioned_emails`(이메일 해시) |
| 제재 판정 한 벌 | `server/member-sanctions.js:7` 쓰기 막는 종류, `:8` 공개 숨김 종류, `:9` 기본 기간, `:29` `effectiveSanction`(끝 시각이 지나면 풀림), `:52` `assertCanWrite` |
| 공개 숨김 SQL | `server/db/social-visibility-sql.js:40` `suspendedOwnerSql`, `:54` 공개 트리 거름. 댓글 `community-postgres.js:304`, 공유 직접 열기 `community-postgres.js:178` |
| 쓰기 거절(서비스마다) | `share-service.js:379·394·405·558`, `community-service.js:808·833·867`, `moment-community-service.js:83·99` |
| 관리자 제재 API | `community-service.js:1074` 걸기, `:1108` 풀기, `:1123` 이력, 경로 `:1329~1333` |
| 관리자 권한 검사 | `server/admin-roles.js:75` `roleFor`(서버가 확인한 신원만, 실패하면 역할 없음). 제재·숨김 서비스는 `roleFor(principal)!=='admin'`이면 403 `admin_forbidden` (예: `community-service.js:1051`) |
| 보기 전용 관리자 키 | main에는 없다. 열린 PR #2508의 `server/http.js:141~152`에서 `x-lovetree-usage-key`(`LT_ADMIN_USAGE_READ_KEY`)가 `GET /api/admin/usage` 하나만 연다 |
| 탈퇴 흐름 | 일반 탈퇴: `account-service.js:166` `deleteAccount`(30일 대기, `:152` 대기 확인, `:157` 되살리기). 지우는 표 목록: `account-postgres.js:8` `ACCOUNT_USER_TABLES`, 남기는 표: `:71`, 지우는 고리: `:298`. 강제 탈퇴 정리: `account-service.js:272` `forceDeleteSubject` ← `purge-operational-logs.js:34·37`(90일), 제재 1년 정리 `:52` |
| 재가입 막기 | `account-email-store.js:60~64` 첫 이메일 저장 때 해시가 막힌 이메일이면 403 `account_email_blocked` |
| 로그인 회원 확인 자리(한곳) | `server/index.js:225~226` `guardedAuthenticate = createAccountSeenAuth({authenticate: createDeletedAccountGuard(...)})`. 저장소·공유·순간·커뮤니티 핸들러가 모두 이 함수를 쓴다(`index.js:234·249·258·270·274·283`). 경계 본문: `server/account-guard.js:11`(탈퇴 401, 탈퇴 대기 403, 강제 탈퇴 403) |
| 회원 화면 | 내 소식 줄 `public/v41/my-news.mjs:92`(이의 신청 단추). 누르면 일반 의견 창을 연다(`shell/settings-boot.mjs:156`). 정지 안내 화면은 없다 |
| 관리자 화면 | `src/admin.js:545` '신고' 탭 안의 회원 제재 칸, 처리 `:777`. 현재 제재 목록·이의 신청 목록은 없다 |

## 2. 제재 상태 저장

- 표는 그대로 쓴다: `lovetree_community_member_sanctions(id, product_id, subject_id, kind, reason, ends_at, email_hash, created_by, created_at)`. 시작은 `created_at`, 끝은 `ends_at`이다(영구 정지·강제 탈퇴는 NULL). 행은 덧붙이기만 한다. 해제도 `kind='lift'` 행 하나다.
- **판정**: 회원별로 가장 최근 행 하나를 본다. 그 행이 해제가 아니고 기간 안이면 살아 있는 제재다.
- **자동 해제**: 끝내는 작업은 없다. 읽을 때마다 `ends_at > 지금`인지 본다. 끝 시각과 같거나 지나면 풀린 것이다. 서비스(`effectiveSanction`), 로그인 경계, 공개 거름 SQL(`ends_at>now()`)이 같은 경계를 쓴다.
- **겹친 제재 우선순위(이번에 더함)**: 경고 < 쓰기 제한 < 정지 < 영구 정지 < 강제 탈퇴.
  - 지금 살아 있는 제재보다 가벼운 단계는 409 `sanction_weaker_than_current`로 거절한다. 낮추려면 먼저 풀고 다시 건다.
  - 같은 단계는 새 행이 기간을 바꾼다(늘리기·줄이기). 더 무거운 단계는 바로 덮는다.
  - 까닭: 판정이 '가장 최근 행'이라, 가벼운 행이 덮으면 무거운 제재가 조용히 풀린다(예: 영구 정지 뒤 경고). main에서는 실제로 그렇게 풀렸다.
  - 공개 거름 SQL 다섯 곳은 바꾸지 않는다.

## 3. 단계별로 막히는 것

막는 자리는 **로그인 확인 경계 한 곳**(`account-guard.js`)이다. 막는 경로 표는 `member-sanctions.js`의 `SANCTION_WRITE_ROUTES` 한 벌이다. 서비스 안의 기존 검사(`assertCanWrite`)는 경계를 거치지 않는 내부 호출을 위한 이중 안전으로 남긴다.

| 단계 | 기간 | 막힘 | 안 막힘 | 공개 콘텐츠 | 화면 |
|---|---|---|---|---|---|
| 경고 | 없음 | 없음 | 전부 | 그대로 | 내 소식 줄 |
| 쓰기 제한 | 7일(기본) | 공유 만들기, 공유 소개·트리 공개·트리 소개 켜기, 담기(트리·순간), 댓글 쓰기·고치기, 공감(트리·순간), 즐겨찾기, 무대 표 | 읽기, 로그인, 끄기·지우기(DELETE·공개 끄기), 신고·차단·팔로우, 내 비공개 기록 저장, 이의 신청 | 그대로 | 닫을 수 있는 안내 창(무엇·왜·언제까지·할 수 있는 것). 처음 한 번 저절로 열리고, 막힌 동작을 하면 다시 열린다 |
| 정지 | 30일(기본) | **모든 쓰기**(내 비공개 기록 저장 `PUT·PATCH /api/workspace`, 미디어, 의견, 신고, 팔로우 포함 — GET·HEAD·OPTIONS 외 전부) | 읽기, 로그인, 내 제재 보기·이의 신청, 로그아웃(Pages 인증 함수라 이 경계를 지나지 않음) | 숨김(끝나면 다시 보임). 그 회원의 공감·즐겨찾기도 남의 숫자에서 뺌 | 닫을 수 없는 '정지됨' 안내 화면만(Esc 막음). 로그아웃·이의 신청 칸 |
| 영구 정지 | 끝 없음 | 정지와 같음 | 정지와 같음 | 숨김 유지 | 정지와 같은 안내 화면(끝 없음) |
| 강제 탈퇴 | — | 모든 API 403 `account_suspended`. 예외는 내 제재 보기·이의 신청 두 경로 | 그 두 경로 | 즉시 숨김. 자료는 90일 뒤 일반 탈퇴와 같은 길로 지움 | 안내 화면(자료가 지워지는 날 표시) + 이의 신청 칸 |

정지·영구 정지의 막힘 판정은 `member-sanctions.js`의 `suspendedWriteBlocked`다(대표 결정 12-10). 쓰기 제한은 지금처럼 공개 쓰기 표(`SANCTION_WRITE_ROUTES`)만 막고 내 비공개 기록 저장은 열어 둔다. 정지 응답의 `error.details.action`은 `suspended`다.

막힌 응답은 `403 member_write_restricted`다. 화면 안내에 필요한 `sanctionKind`·`endsAt`·`action`만 함께 싣고, 사유·처리자는 싣지 않는다.

## 4. 공개 콘텐츠

CTO 안대로 구현돼 있다(`PUBLIC_HIDDEN_KINDS`).

- 정지 중에는 공개 트리·순간·댓글을 숨기고, 풀리면 다시 보인다.
- 영구 정지·강제 탈퇴는 숨김을 유지한다.
- 숨김은 판정이다. 자료를 지우지 않는다.

**정지 회원의 공감·즐겨찾기 숫자(대표 결정 12-10)**: 정지·영구 정지·강제 탈퇴 중인 회원이 남긴 공감·즐겨찾기·순간 ♡는 남의 숫자와 내 소식 줄에서 뺀다. 풀리면 다시 센다. 행은 지우지 않는다. 공개 숨김과 같은 경계(`suspendedOwnerSql`)를 남긴 사람 칸에 걸었으므로 쓰기 제한은 빼지 않는다. 본인 표시(`favored·hearted·mine`)는 그대로다.

- 고친 자리: `community-postgres.js`의 `treeSummaryStatsSql`(둘러보기 카드)·`stats`·`reacts_count`, `moment-community-postgres.js`의 순간 ♡ 집계, `my-news-postgres.js`의 소식 줄·안 읽은 수, 메모리 모형 같은 자리.
- 안 건드린 것: 이번 주 인기 무대 표 수(`lovetree_community_votes`)는 무대 투표 표라 이번 결정 밖이다(원하면 따로).

## 5. 회원 알림(내 소식)

- 줄 종류는 넷이다.
  - **시작**: 무엇·언제까지·사유 한 줄 + [이의 신청] 단추
  - **기간 끝**: 저절로 풀린 때. 풀기로 먼저 끝났으면 이 줄은 없다
  - **풀림**
  - **이의 신청 결과**: 받아들임, 또는 거절과 그 사유
- 서버는 줄마다 `sanction:{phase, kind, endsAt, reason}` 재료를 준다. 문구는 화면 사전(`sanction.*`, ko·en)이 만든다. 옛 화면을 위해 한국어 `lastBody`도 남긴다.
- 기간 끝 줄은 끝난 시각에 생긴다. 그때부터 안 읽은 수에 든다.

## 6. 이의 신청

- 새 표 `lovetree_community_sanction_appeals` — 한 제재에 한 번(`UNIQUE(product_id, sanction_id)`), 1~1000자. 상태는 `open → accepted | rejected`이고 결정은 한 번뿐이다.
- 회원 길:
  - `GET /api/community/me/sanction`: 본인 것만. 처리자·이메일 해시는 주지 않는다
  - `POST /api/community/me/sanction/appeal` `{body, sanctionId?}`: 201로 받는다. 같은 제재에 두 번째면 409 `appeal_exists`. 제재가 바뀌었으면 409 `sanction_changed`
- 관리자 길:
  - `GET /api/community/admin/sanctions`: 지금 걸린 제재 + 이의 신청(기다리는 것 먼저). 운영센터 '한눈에'의 '처리할 일'에 `이의 신청 대기` 카드(기다리는 건수, 누르면 '제재' 탭)로도 쓴다.
  - `POST /api/community/admin/sanction-appeals/:id/decide` `{accept, reason}`
    - 받아들이면 기존 풀기 한 벌로 그 제재를 푼다. 처리 기록은 `lift_sanction` + `appeal_accepted`
    - 거절은 사유가 있어야 한다(400 `appeal_reason_required`). 처리 기록은 `appeal_rejected`
- 이의 신청은 탈퇴 정리로 지우지 않는다. 제재 기록과 함께 1년 뒤 정리 작업이 지운다.

## 7. 같은 이메일 재가입 막기 (CTO 기본안: 막음, 관리자가 풀 수 있음)

- **결정(대표 12-10): 서버 비밀값을 섞은 HMAC-SHA256 해시를 1년 보관한다.** 이메일 원문은 남기지 않는다.
  - 해시 = `HMAC-SHA256(키=LOVETREE_PROXY_SECRET, 'lovetree-sanction-email:' + 소문자·앞뒤 공백 정리한 이메일)`(`member-sanctions.js`의 `sanctionEmailHash`). DB만 새어서는 이메일 후보를 맞춰 볼 수 없다.
  - **비밀값은 새로 만들지 않고 기존 `LOVETREE_PROXY_SECRET`을 재사용한다**(AI 상담 `user_hash`가 쓰는 같은 값, `server/index.js`의 `userHashSecret`). 새 환경값 이름은 없다. 비밀값이 비어 있으면(로컬·시험) 옛 SHA-256으로 남는다.
  - 강제 탈퇴 때 제재 행(`email_hash`)과 차단 행(`sanctioned_emails`)에 **같은 HMAC 값**을 남긴다. 풀 때는 제재 행의 값으로 차단을 푼다.
  - 첫 이메일 저장 때 **새 해시(HMAC)와 옛 해시(SHA-256) 둘 다** 비교한다. 같은 이메일이 다시 오면 어느 쪽이든 막힌다.
  - **옮기는 방법**: 옛 SHA-256 차단 행이 운영에 있어도 따로 옮기지 않는다. 둘 다 비교하므로 계속 막히고, 1년 정리(`deleteExpiredSanctions`)로 저절로 사라진다. 새 강제 탈퇴부터는 HMAC만 남는다. (2026-12-10 운영 DB 확인: 차단 이메일 행 0, 이메일 해시가 있는 제재 행 0 — 옮길 행이 없다.)
  - 관리자가 제재를 **풀면** 막기도 풀린다(HMAC 행이든 옛 행이든 같다). 90일 안이면 계정도 되살아나고, 90일 정리 뒤라면 재가입만 열린다.
  - **비밀값을 바꾸면 이미 남은 HMAC 행은 맞지 않게 된다.** `LOVETREE_PROXY_SECRET` 값을 바꿀 때는 이 점을 함께 본다(행은 1년 뒤 사라진다).
  - #2382 일반 탈퇴 이메일 해시(재가입 반복 세기)는 막는 용도가 아니라 세기 용도라 SHA-256 그대로 둔다(이번 결정 밖).

## 8. AI 자동 숨김(4단계)과의 관계

- AI는 숨김만 한다(`server/ai-auto-moderation.js`, 지금은 판단만 기록).
- 제재는 늘 사람(관리자)이 건다. 제재 API는 관리자 세션만 받고, AI 운영 도우미·보기 전용 키·AI 테스터 계정은 403이다.
- 자동 숨김이 쌓여도 자동 제재로 이어지지 않는다. 신고·자동 숨김 목록을 본 관리자가 '제재' 탭에서 건다.

## 9. 보관 기간 (대표 결정 12-08)

| 무엇 | 기간 | 자리 |
|---|---|---|
| 일반 탈퇴 대기 | 30일 | `lovetree_account_delete_pending` → 정리 작업 |
| 강제 탈퇴 자료 | 90일 | `FORCE_WITHDRAW_RETENTION_DAYS` → `forceDeleteSubject`(일반 탈퇴와 같은 지우는 표 목록) |
| 제재 행·이메일 해시·이의 신청 | 1년 | `SANCTION_RETENTION_DAYS` → `deleteExpiredSanctions`(이의 표 포함) |
| 처리 기록·신고 기록 | 탈퇴로 지우지 않음 | 처리 기록 표는 기존 보관 규칙 |

## 10. 권한

- 걸기·풀기·이력·목록·이의 처리는 관리자 역할(`admin`)만 할 수 있다. 다른 계정은 403 `admin_forbidden`이다.
- 관리자·AI 테스터·시험 계정을 강제 탈퇴하려면 확인 값이 있어야 한다(기존).
- **보기 전용 관리자 키**(`x-lovetree-usage-key`, #2508)가 붙은 요청은 `/api/community/admin/*` 어디서든 403 `admin_read_only_key`다. 관리자 세션과 함께 와도 같다. 이 키는 사용량 읽기만 연다. 머리말 이름은 `member-sanctions.js`의 `ADMIN_READ_KEY_HEADER` 한 곳에 두었다. #2508이 들어오면 같은 상수를 쓰도록 맞춘다.

## 11. 마이그레이션·운영 반영

- `server/db/migrations/member-sanctions-appeals-261210.sql`: 이의 표·색인 둘, 처리 기록 허용값에 `appeal_accepted`·`appeal_rejected`를 더한다. 더하기만 하고, 다시 돌려도 안전하다.
- 되돌리기: `server/db/rollbacks/member-sanctions-appeals-261210-rollback.sql`(파괴적이므로 백업 뒤에만).
- `schema.sql` 동기화, 탈퇴 정리 남기는 표 목록에 이의 표를 넣었다.
- Pages 프록시(`functions/_lib/proxy.js`) 허용 목록에 새 경로 넷을 더했다: 관리자 목록 GET, 이의 처리 POST, 내 제재 GET, 이의 신청 POST.
- 이름은 `member-sanctions-261208` 뒤에 정렬되게 지었다. 이전 시험이 이름 순서로 적용하기 때문이다.
- 순서: 대표 승인 → (#2377의 `member-sanctions-261208`이 운영 DB에 없다면 그것 먼저) → 이 파일 → 같은 커밋 배포.
- 표가 없는 구간에서도 동작한다: 목록은 빈 값, 이의 신청은 503, 내 소식은 이의 줄만 빠진다.

## 12. 대표 결정(2026-12-10 18:45, #2351 댓글) — 모두 반영됨

1. 재가입 막기 이메일: 서버 비밀값 HMAC 해시 1년 보관 → 7절(기존 `LOVETREE_PROXY_SECRET` 재사용, 옛 해시도 함께 비교)
2. 정지 중 그 회원의 공감·즐겨찾기는 남의 숫자에서 뺀다(풀리면 다시 셈) → 4절
3. 정지 중 비공개 기록 저장도 서버 경계에서 막는다(이의 신청·내 제재 보기·로그아웃만 열어 둠) → 3절
4. 강제 탈퇴 회원의 이의 신청은 90일 보관 중 허용 → 3절·6절(그대로)
5. 가벼운 제재는 409 거절 + '먼저 풀고 다시 걸기' 안내 → 2절. 관리자 화면 문구: "지금 걸린 제재(영구 정지)보다 가벼운 제재는 걸 수 없어요. 먼저 [풀기]로 풀고 다시 걸어 주세요."
6. 이의 신청은 운영센터 '한눈에'의 '처리할 일' 숫자(이의 신청 대기)에 더한다. 외부 알림은 없다 → 6절

남은 점: 이번 주 인기 무대 표 수는 숫자에서 빼지 않았다(4절).

## 13. 시험

- `tests/member-sanction-2351.test.mjs`: 단계별로 막히는 것·안 막히는 것(경계 한 곳), 겹친 제재, 자동 해제 시각 경계(끝 1ms 전 막힘·끝 시각 풀림, 공개 거름 포함), 보기 전용 키 403, 이의 신청 흐름(한 번만·거절 사유 필수·받아들이면 풀림·내 소식 결과), 기간 끝 알림, 강제 탈퇴 뒤 공개 숨김·기록 보존·재가입 막기·관리자 풀기
- `tests/admin-view-sanctions.test.mjs`: '제재' 탭 주소·목록·카드 글자(ko·en). `tests/admin-view.test.mjs`는 탭 일곱으로 기대값만 맞췄다
- `tests/v41-my-news-ui.test.mjs`: 제재 줄 문구, 이의 단추 자리, 안내 창 모양·여는 규칙(한 번만·거절 신호에 다시·정지 화면 Esc 막음)
- `tests/migrations-postgres.test.mjs`: 이의 표 마이그레이션 재실행·한 번 제약·결정 한 번·되돌리기(CI PostgreSQL)
- `tests/log-retention.test.mjs`: 이의 신청 1년 정리
