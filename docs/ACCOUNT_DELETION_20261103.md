# 러브트리 계정 탈퇴·작업공간 문서 삭제 설계·근거 (2026-11-03)

범위: 로그인한 이용자가 러브트리 데이터와 서비스 연결을 지우는 경로, Chat이 서명 RPC로
러브트리 데이터를 지우는 수신 경로, 작업공간 문서(트리) 하나를 지우는 서버 경로.
구현: `POST /api/account/delete`, `POST /internal/account/delete`, `GET /api/account`,
`DELETE /api/workspace/trees/<treeId>` (`server/account-service.js`, `server/http.js`,
`server/shared-account-deletion.js`, `server/db/account-postgres.js`), 화면: 내 기록 패널 > 계정 탈퇴.

## 0. 경로 계약

- 로그인 세션 필수. 탈퇴 POST는 `origin`이 `LOVETREE_PUBLIC_ORIGIN`(또는
  `LOVETREE_ADDITIONAL_PUBLIC_ORIGINS`)의 닫힌 목록에 있을 때만 실행한다(미디어 쓰기와 같은 경계).
- 본문 `{"confirm": "<확인 값>"}`이 서버가 정한 확인 값과 일치할 때만 실행된다.
  이것이 "복구 불가 파괴는 실행 전 한 번 확인"이다.
- 확인 값은 공통 로그인이 이 제품에 넘겨 준 **이메일**이 있으면 그 이메일, 없으면 고정 문구
  **`탈퇴합니다`**다(2026-11-03 CTO 판정). canonical subject는 사용자가 알 수 없는 내부 값이므로
  확인 값으로 쓰지 않는다. 이메일은 앞뒤 공백과 대소문자 차이만 인정하고, 고정 문구는 정확히
  일치해야 한다(‘탈퇴’, ‘탈퇴합니다.’ 등은 400).
- `GET /api/account`는 확인 방식(`confirmKind`: `email` 또는 `phrase`)만 알려 주고 사용자 식별자는
  내보내지 않는다(`subject` 응답 없음 — 시험으로 고정). 이메일 방식에서만 `email`을 함께 준다.
- 러브트리는 이메일을 저장하지 않고 공유 access 토큰도 `sub`·`account_id`·`sid`만 싣는다.
  그래서 기본 배포의 화면은 “확인을 위해 ‘탈퇴합니다’를 입력하세요”를 보여 주고 같은 문구를
  받아 대조한다. 이메일을 싣는 배포에서는 서버·화면이 자동으로 이메일 확인 방식으로 바뀐다.
- 실행 순서: 출처 검사 → 본문 읽기 → 활성 제품 연결 조회 → 확인 값 일치(자료를 이미 지운 재시도는 아래 '중간에 실패한 탈퇴의 재시도') →
  관리자 차단 → 한 트랜잭션의 명시 삭제 34표 + 탈퇴 기록 1행 → 커밋 → 미디어 정리 → Auth 세션 사전 폐기 →
  Control Plane에서 러브트리 연결 해제 → 마지막 연결이면 Auth 계정 최종 파기 → 세션 쿠키 삭제.
  Auth 사전 단계는 5분 잠금·세션 폐기만 하며, Control Plane은 마지막 연결 해제 때 Auth 준비
  식별자를 요구한다. 연결 해제가 성공한 뒤 계정 매핑과 해시·시각 탈퇴 기록을 확정한다. 연결 해제가 실패하면 Auth 잠금을 해제해 다시 로그인·재시도할 수 있다.
- **중간에 실패한 탈퇴의 재시도(#1915 32번).** 자료 삭제가 커밋된 뒤 파일 정리나 연결 해제가 실패하면 응답은 503이고
  자료는 이미 지워진 상태다(안내 글: "러브트리 기록은 이미 지웠어요 … 같은 단추를 눌러 다시 시도해 주세요").
  같은 요청을 다시 보내면 탈퇴 기록(해시)이 있으므로 **이미 지운 자료는 건너뛰고** 파일 정리·연결 해제만 이어서 한다.
  이때 확인 값은 다시 대조하지 않는다(빈 값만 거부) — 첫 시도의 확인으로 자료가 지워지면서 이메일 행도 함께 지워져,
  처음과 같은 이메일 확인을 더는 만들 수 없기 때문이다(예전에는 다시 시도하면 고정 문구와 견주어 "아무것도 지워지지
  않았습니다"로 막혔다). 자료를 지우기 전의 첫 시도는 위 확인 값이 그대로 엄격하다. 연결 조회(prepare)에서 실패하면
  아직 아무것도 지우지 않았으므로 확인 값도 첫 시도처럼 대조한다. 확인 값이 틀리면 글자 수가 같아도 400이다(바이트 길이로 비교).
- **공통 계정 마지막 정리만 남은 탈퇴(#1977 두 번째 항목).** 마지막 연결 해제(Control Plane이 공통 계정을 파기)는 됐는데 Auth 최종 파기
  (`/internal/account-delete/complete`)가 오류·시간 초과로 실패하면, Auth 잠금을 풀고 503 `shared_account_final_pending`
  ("탈퇴가 거의 끝났어요 … 마지막 정리를 다시 해 주세요")으로 답한다. 이때 러브트리 자료·연결·Control Plane 공통 계정은 이미 없고
  Auth 로그인 매핑만 남는다. 같은 단추를 다시 누르면 탈퇴 기록이 있고 남은 제품 연결이 **하나도 없으므로** 자료 삭제·연결 해제는
  건너뛰고 Auth 최종 파기만 새 잠금으로 다시 한다(prepare → complete). Auth는 새 잠금으로 다시 부르는 최종 처리를 받고, 이미 파기된
  계정이면 아무것도 더 지우지 않고 같은 성공으로 답한다(padiem-auth `finalizeAccountDeletion`, #7648 — Chat도 같은 재시도를 쓴다, #7604).
  다른 제품 연결이 남아 있으면 공통 계정은 지우지 않는다(끝난 탈퇴로 본다). 설정 창을 다시 열면 `GET /api/account`가
  `pendingFinal: true`를 알려 주고 화면은 '마지막 정리 다시 하기'를 보인다. Control Plane이 해제 요청에 '이미 없음'
  (`removed:false, already_deleted:true, common_account_deleted:true`)으로 답해도 성공으로 보고 Auth 최종 파기로 넘어간다.
  러브트리는 Auth 최종 파기가 끝났는지 읽을 수 없으므로, 다 끝난 뒤에도 옛 access 토큰(최대 15분)으로 설정을 열면 같은 안내가 보이며
  눌러도 Auth가 같은 성공으로 답할 뿐 더 지워지는 것은 없다.
- **다시 로그인한 뒤 이어서 끝내기(#1977).** 연결 해제나 최종 파기에서 멈춘 뒤 세션이 끝나(Auth 준비가 세션을 끊는다) 다시 로그인하고
  페이지를 새로 열면 작업공간 읽기가 401 `account_deleted`라 회원 화면은 열리지 않는다. 화면은 이 코드를 받았을 때만
  `GET /api/account`를 한 번 묻고, 남은 단계가 있으면 알림('탈퇴가 끝나지 않았어요…'·'탈퇴가 거의 끝났어요…')과 단추를 띄운다.
  단추는 설정 창의 계정 탭(탈퇴)만 열고, 같은 확인으로 남은 단계만 끝낸다. 다 끝난 탈퇴(401)나 그냥 로그아웃한 손님에게는 띄우지 않는다.
- 관리자 차단: `lovetree_product_roles`에 `admin` 행이 있는 계정은 403
  `account_delete_admin_blocked`. 역할 판정은 요청마다 신원에 견주어 다시 확인한다(기존 `admin-roles.js`).
  공통 전체 탈퇴 요청은 Chat에서만 제공하며 Chat 중앙 관리자 이메일·`platform_admin_roles`도 차단한다.
- 남기는 기록은 최소: `lovetree_account_deletions`에 탈퇴 시각과 사용자 id의 SHA-256 해시 1행.
  이메일·subject 원문은 저장하지 않는다. 탈퇴 후 90일이 지나면 이 탈퇴 기록도 자동 삭제한다(ACCOUNT_DELETION_RETENTION_DAYS).
- **일반 탈퇴 30일 복구 기간(#2382).** 일반 탈퇴를 누르면 바로 지우지 않고 `lovetree_account_delete_pending`에 대기 행(product_id, subject_id, subject_hash, requested_at)을 남긴다. 자료는 그대로 두고 공개·공유·둘러보기·팔로우에서 숨긴다(#2377 거름 방식). 대기 중 다른 API는 403이고, 되살리기 길만 허용한다. 되살리면 대기 행을 지우고 모두 돌아온다. 30일이 지나면 매일 정리 작업이 기존 삭제 경로(34표 + 미디어 + Auth·Control Plane 연결 해제 + 최종 파기)를 그대로 부른다. 연결 해제가 실패하면 대기 행을 남겨 다음 날 다시 시도한다. 이메일 해시 90일 보관은 #2382에서 구현했다(아래 '재가입 남용 세기').
- **내부 탈퇴 요청과 탈퇴 대기(#2382).** 내부 탈퇴 요청(`POST /internal/account/delete`, Chat의 모든 서비스 탈퇴)은 지금처럼 바로 지운다. 러브트리만 탈퇴해서 탈퇴 대기 중인 계정에 이 요청이 오면 거부하거나 뒤로 미루지 않고, 보관 중인 자료까지 기존 삭제 경로로 바로 지우며 탈퇴 대기 행도 함께 지운다. 응답은 정확히 `{"ok": true, "deleted": true}`이다. 대기 중이 아닌 계정에 오는 요청의 응답과 동작은 그대로다.
- 보관 기간 표(개인정보 처리방침 러브트리 절에 같은 표를 둔다):

| 경우 | 보관하는 것 | 기간 | 이유 |
|---|---|---|---|
| 일반 탈퇴 | 트리·순간(숨김) | 30일 복구 기간 | 다시 로그인하면 되살림 |
| 일반 탈퇴 | 이메일 해시 | 90일 | 탈퇴·재가입 반복 확인 |
| 강제 탈퇴 | 트리·순간·댓글(숨김) | 90일 이의 신청·분쟁 근거 | #2351 |
| 강제 탈퇴 | 제재 기록·이메일 해시 | 1년 재가입 방지 | #2351 |
- 러브트리 탈퇴는 러브트리 연결만 끊는다. 다른 공통 로그인 서비스 연결이 남으면 공통 계정은 유지하고,
  마지막 연결이면 공통 계정과 인증 세션을 폐기한다. 모든 서비스 탈퇴는 Chat 설정 > 계정에서 요청한다.

## 0.1 공통 계정 저장과 서비스 연결

| 영역 | 저장·연결 | 삭제 처리 |
|---|---|---|
| 공통 계정 정본 | Control Plane Identity Durable Object의 canonical subject와 제품별 active product link | 서비스 탈퇴는 제품 링크 하나를 해제하고, 마지막 링크 제거가 canonical subject를 파기한다 |
| 공통 로그인 | padiem-auth의 Google 지문→canonical account 매핑, Durable Object별 refresh 세션 및 계정별 세션 색인 | 마지막 링크 제거 전에 색인된 refresh 세션을 폐기하고 연결 삭제 성공 뒤 Google 매핑·해시/시각 감사 기록을 확정한다 |
| Chat·Claw·북AI | Chat D1의 `users.provider_subject='shared:'+subject`, `auth_account_link_cache`; 북AI 서버 기록은 같은 subject의 `bookai_records` | Chat 탈퇴는 Chat·Claw 데이터와 계정 저장 북AI 기록을 삭제한다. 전체 탈퇴 요청도 이 경로를 거친다 |
| 러브트리 | LoveTree PostgreSQL 사용자 자료는 canonical subject로 연결되며 `lovetree_product_roles`는 제품별 관리자 권한이다 | Chat의 서명된 내부 호출은 러브트리 자료만 지운다. Control Plane 링크 제거는 Chat 오케스트레이터가 수행한다 |
| CGI 쇼핑몰 | 자체 회원 계정과 Google OAuth; 공통 계정의 제품 연결은 없음 | 공통 계정 탈퇴에서 제외되며 CGI 자체 탈퇴·거래 기록 절차를 따른다 |

Chat의 서비스별 탈퇴는 Chat 제품 링크만 제거하고 다른 활성 링크가 있으면 공통 계정을 유지한다.
전체 탈퇴는 Chat에서 러브트리 데이터 삭제 요청을 먼저 보내고 Chat·북AI 데이터를 지운 뒤,
러브트리 연결을 Chat 연결보다 먼저 해제한다. 마지막 연결에서 Auth 세션·매핑을 폐기한다.
서명 검증·요청 시각·UUID 재생 방지·관리자 차단은 서비스 내부 요청에서도 유지된다.

## 1. 왜 CASCADE에 기대지 않는가

`server/db/schema.sql`의 표들은 FK·ON DELETE CASCADE 선언에 의존하지 않는다. 운영 DB의 제약 상태가
배포마다 같다는 보장이 없고, 선언이 있어도 삭제 순서·범위를 코드에서 확인할 수 없기 때문이다.
탈퇴 경로는 사용자 키가 있는 표를 **자식→부모 순서로 명시 삭제**하고, 한 트랜잭션 안에서 전부
처리한다. 어느 문장이든 실패하면 ROLLBACK으로 전부 되돌아간다(부분 탈퇴 없음).

## 2. 사용자 데이터 테이블 전수 (schema.sql 2026-11-03)

2026-12-03 기준 사용자 키를 가진 표는 34개다(코드의 `ACCOUNT_USER_TABLES`). 34개 전부 탈퇴 경로가 지운다.
처음 문서(11-03)는 12표였고 그 뒤 늘어난 표는 아래 표에 모두 적었다. 목록에서 빠진 표가 생기면
`tests/account-deletion.test.mjs`의 스키마 누락 검사가 실패한다.

### 2.1 사용자 키로 지우는 표 (34)

| 테이블 | 키 | 지우는 방식 |
|---|---|---|
| lovetree_community_favorites | subject_id | 명시 삭제 |
| lovetree_stage_saves | subject_id | 명시 삭제(무대 담기) |
| lovetree_community_votes | subject_id | 명시 삭제(표를 던진 사람의 키 — 탈퇴하면 표도 사라진다) |
| lovetree_community_reactions | subject_id | 명시 삭제 |
| lovetree_community_comments | subject_id | 명시 삭제(상태 값과 무관하게 행 삭제). **단 남의 답글이 달린 댓글은 2.3의 '지워진 댓글' 자리 한 줄만 남긴다** |
| lovetree_community_reports | reporter_subject_id | 명시 삭제 |
| lovetree_community_blocks | blocker_subject_id / blocked_subject_id | 양쪽 키 모두 명시 삭제 |
| lovetree_viewer_hides | subject_id | 명시 삭제(회원의 그만 보기 목록) |
| lovetree_community_follows | follower_subject_id / followee_subject_id | 양쪽 키 모두 명시 삭제 |
| lovetree_community_hidden_shares | hidden_by / share_id→소유자 | 내가 숨긴 행 + 내 공유가 숨겨진 행 |
| lovetree_community_moderation_audit | actor_subject_id | 내가 처리한 감사 행 |
| lovetree_community_my_news_reads | subject_id | 명시 삭제(내 소식 읽음 시각) |
| lovetree_notice_receipts | subject_id | 명시 삭제(공지 확인 기록) |
| lovetree_feedback_replies | author_subject_id / post_id→내 의견 | 내가 쓴 답 + 내 의견에 달린 답 |
| lovetree_feedback_outbox | feedback_id→내 의견 | 내 의견의 보내기 줄 |
| lovetree_stage_moments | subject_id | 명시 삭제 |
| lovetree_share_previews | subject_id | 명시 삭제(공유를 만들기 전 미리보기 토큰) |
| lovetree_discover_projection | subject_id | 명시 삭제(둘러보기 카드 — 투영이 꺼진 배포에서는 건너뜀) |
| lovetree_shares | subject_id | 명시 삭제 |
| lovetree_tree_visibility | subject_id | 명시 삭제 |
| lovetree_tree_discover | subject_id | 명시 삭제 |
| lovetree_share_show_pending | subject_id | 명시 삭제(보임 동기화 실패 표식) |
| lovetree_request_claims | subject_id | 명시 삭제(재전송 방지 클레임) |
| lovetree_account_emails | subject_id | 명시 삭제(저장된 이메일·가입일) |
| lovetree_account_handles | subject_id | 명시 삭제(공개 아이디) |
| lovetree_workspaces | subject_id | 명시 삭제(문서 본문) |
| lovetree_feedback | subject_id | 명시 삭제 |
| lovetree_ai_personas | subject_id | 명시 삭제 |
| lovetree_persona_sessions | subject_id | 명시 삭제(AI 고객 페르소나 키로 받은 세션, #2010) |
| lovetree_persona_key_logins | subject_id | 명시 삭제(키 로그인 기록 — 계정이 적힌 행) |
| lovetree_persona_keys | subject_id | 명시 삭제(키 해시·앞 글자. 원문은 애초에 저장하지 않는다) |
| lovetree_product_roles | subject_id | 명시 삭제(관리자는 애초에 거부) |
| lovetree_product_role_audit | subject_id / actor_subject_id | 대상·행위자 양쪽 |
| lovetree_admin_customer_views | customer_subject_id | 명시 삭제(운영센터 고객 열람 기록) |

### 2.2 지우지 않는 표

| 테이블 | 이유 |
|---|---|
| lovetree_login_states | state 해시와 만료 시각만 있고 계정과 연결되지 않는다(로그인 1회용). |
| lovetree_account_deletions | 탈퇴 기록 자체. 이 행이 옛 세션을 거부하는 근거다. |
| lovetree_account_delete_rpc_requests | 서명된 내부 탈퇴 요청의 재생 방지 번호와 만료 시각뿐이다. 계정 식별자를 저장하지 않는다. |
| lovetree_notice_audit | 공지 운영 기록. 행위자는 해시로만 남고 이용자 계정과 연결되지 않는다. |
| lovetree_account_delete_email_hashes | 일반 탈퇴(이메일 해시만, 원문 없음) 1행씩. 탈퇴·재가입 반복을 세는 동안만 남기고 90일 뒤 매일 정리 작업이 지운다. 재가입을 막지 않으며 강제 탈퇴 차단 표와는 섞지 않는다(#2382). |

### 2.3 마지막에 남기는 행

| 대상 | 방식 |
|---|---|
| lovetree_account_deletions | 같은 트랜잭션에서 `INSERT … ON CONFLICT DO UPDATE` 1행(시각 + SHA-256 해시) |
| lovetree_community_comments (남의 답글이 달린 탈퇴자의 댓글) | 아래 '답글이 달린 댓글' 규칙의 '지워진 댓글' 자리 1행씩 |

### 2.4 답글이 달린 댓글 (#1915 27번)

답글 행은 부모 댓글 행을 가리키는 참조 제약(`lovetree_community_comments_parent_fkey`)을 가지고, 삭제 규칙이 없다.
그래서 **다른 사람이 답글을 단 댓글의 행은 지울 수 없다**(PostgreSQL 오류 23503 — 전에는 이 오류로 탈퇴 전체가 되돌아가
그 사람은 영영 탈퇴하지 못했다). 메모리 대역에는 참조 제약이 없어 시험이 통과해 왔다. 규칙은 다음과 같다.

- 탈퇴자의 댓글 가운데 **탈퇴자가 아닌 사람의 답글 행이 가리키는 것**(그 답글의 상태가 보임·삭제·숨김 어느 쪽이든)은,
  행을 지우는 대신 같은 문장 묶음 안에서 글쓴이 연결(`subject_id` → `deleted-account`), 본문(→ `삭제된 댓글`),
  요청 키(→ 댓글 id), 수정 시각을 지우고 상태를 `deleted`로 바꿔 '지워진 댓글' 자리 한 줄로 남긴다. 만든 시각·어느 트리/순간의
  댓글인지는 자리를 찾아 가기 위해 남는다. 이 한 줄에는 탈퇴자를 알아볼 수 있는 값이 없다.
- 그 밖의 탈퇴자 댓글은 전과 같이 상태와 무관하게 행을 지운다(자기 댓글에 자기가 단 답글, 남의 댓글에 단 탈퇴자의 답글 포함).
- **다른 사람의 답글은 그 사람의 것이라 지우지 않는다.** 화면은 `status='deleted'` 부모를 "지워진 댓글이에요." 자리 표시로
  그리고 그 아래 답글을 그대로 보인다(`public/v41/community-comment-thread.mjs`, 새 화면 코드 없음). 목록은 보이는 답글이 하나도
  없는 지워진 부모를 내보내지 않는다. 지워진 자리에는 새 답글을 달 수 없다(부모는 '보임'이어야 한다).
- 화면의 댓글 수는 '보임' 댓글만 센다. 지워진 자리는 세지 않는다.
- DB 구조(삭제 규칙)는 바꾸지 않았다 — migration 없음. 코드가 삭제 순서·방법으로 푼다.

## 3. 세션 무효화

공유 access 토큰은 서명·만료만으로 유효하다. 탈퇴 기록(해시)을
`createDeletedAccountGuard`가 **모든 API 경계에서 매 요청 대조**해 탈퇴 계정의 옛 자격 증명을
401 `account_deleted`로 거부한다. 응답은 세션 쿠키(`lovetree_session`)를 지운다.
마지막 공통 계정 연결을 해제하는 과정에서는 padiem-auth의 계정별 refresh 세션 색인을 확인해
모든 refresh 세션을 폐기하고, Control Plane이 공통 인증 세션을 정리한 뒤 계정 매핑을 최종 파기한다.
다른 활성 제품 연결이 있는 서비스별 탈퇴에서는 그 공통 계정과 세션을 유지한다.

## 4. 미디어 파일 정리

비공개 업로드는 `LOVETREE_MEDIA_DIR/<sha256(productId\0subjectId)>/*.asset`에 있다.
DB 삭제가 **커밋된 뒤** `store.removeAccount(principal)`가 그 폴더를 `rm -rf`로 지운다.
같은 호출을 다시 하면 남은 파일만 지우므로 멱등이다. 파일 정리가 실패해도 DB는 이미 비어 있고,
응답의 `mediaCleaned`가 false로 남는다. 운영자는 같은 계정 폴더를 다시 지우면 끝난다.

## 5. 작업공간 문서(트리) 개별 삭제

`DELETE /api/workspace/trees/<treeId>`는 principal.subjectId의 문서만 읽어 그 트리 하나를 지우고
revision을 1 올려 저장한다. 기존 저장과 같은 revision CAS·클레임 경로를 쓰므로 경합은
409 `revision_conflict`로 다뤄진다. 다른 사용자의 트리 id를 보내면 그 사용자의 문서에는 닿지
않으므로 404 `tree_not_found`이고 아무것도 바뀌지 않는다. 화면의 기존 "이 트리 삭제"는
미저장 변경·롤백을 함께 다루는 revision 저장 경로를 그대로 쓰고, 이 경로는 서버 API 계약이다.

## 6. 시험

`tests/account-deletion.test.mjs` — 24건(2026-12-04 시험 선언 수. 처음 17건에서 늘었다):

- (a) 정상 탈퇴: 삭제 목록(`ACCOUNT_USER_TABLES`, 지금 34표) 전부에서 그 사용자 행 0, 다른 사용자 행은 그대로, 탈퇴 기록 1행, 파일 정리 1회 호출
- (b) 확인 값 불일치 → 400, 아무것도 지워지지 않음
- (c) 로그인 없음 → 401, 다른 출처 Origin → 403(출처 검사), 둘 다 아무것도 지우지 않음
- (d) 중간 실패 → 503 + 전체 롤백(스냅샷 동일), 파일 정리 호출 없음
- (e) 탈퇴 뒤 옛 세션 → 인증 경계에서 401 `account_deleted`
- (f) 관리자 계정 → 403 `account_delete_admin_blocked`, 아무것도 지워지지 않음
- (g) 확인 방식: 이메일 없는 토큰은 `탈퇴합니다` 일치 시 실행·불일치 400, 이메일 있는 토큰은
  이메일 대조(대소문자·공백 관용), `GET /api/account` 응답에 `subject` 없음
- (h) 스키마 누락 검사: schema.sql의 사용자 키 표가 모두 삭제 목록에 있고, 목록의 표가 스키마에 존재
- (i) 작업공간 문서 개별 삭제: 내 문서만 지워지고 남의 문서·다른 사용자 문서는 그대로
- (j) 서명된 내부 삭제는 러브트리 자료만 지우고 중복·재생 요청을 거부
- (k) 다른 서비스 연결이 남으면 유지하고 마지막 연결은 Auth 사전 폐기→Control Plane 해제→Auth 최종 파기 순서로 처리
- (l) Control Plane 해제 실패 시 Auth 잠금을 해제하고 공통 계정을 보존해 재시도 가능
- (m) 마지막 연결 해제 뒤 Auth 최종 파기가 실패(오류·시간 초과)하면 다시 시도는 자료 삭제·연결 해제 없이 Auth 최종 파기만 새 잠금으로 다시 하고,
  설정 창을 다시 열면 `pendingFinal`을 알린다(#1977 두 번째 항목)

#1915에서 더한 시험:

- `tests/account-delete-1915.test.mjs`(메모리 대역·단위, 11건): 답글이 달린 댓글의 주인이 탈퇴하면 문서의 모든 표에서 그 사람의 자료가 0이고
  남의 답글은 남으며 부모를 잃은 행이 없다 · 화면이 지워진 자리 아래에 답글을 그린다 · 저장소가 댓글을 지우기 전에 자리로 바꾼다 ·
  연결 해제(prepare·remove_product_link)·파일 정리가 실패한 뒤 같은 확인 값으로 다시 시도하면 이미 지운 것은 건너뛰고 끝까지 간다 ·
  처음 시도의 확인은 그대로 엄격하다 · 틀린 확인 값은 글자 수가 같아도 400이다.
- `tests/account-delete-1915-postgres.test.mjs`(실제 PostgreSQL, CI '저장·로그인 상태 검증' 묶음): 실제 schema.sql로 같은 경우를 돌린다.
  고치기 전의 삭제문이 23503으로 막히는 것을 먼저 보이고(대조), 탈퇴가 끝나는지·표마다 자료가 0인지·남의 답글과 목록·보이는 댓글 수가
  맞는지·답글을 쓴 사람이 이어서 탈퇴해도 멈추지 않는지 본다.

실행: `npm test` (node --test tests/*.test.mjs). PostgreSQL 시험은 `LOVETREE_TEST_DATABASE_URL`(loopback·`lovetree_test_` DB)이 있을 때만 돈다.

## 7. 운영 반영 때 컴2에서 할 일

이 작업에서는 운영 DB 적용과 Worker·호스트 배포를 하지 않는다.

1. 승인된 PostgreSQL schema 작업에서 `lovetree_account_deletions`와
   `lovetree_account_delete_rpc_requests`를 적용한다.
2. COM2 LoveTree API에 `server/shared-account-deletion.js`,
   `server/db/account-delete-rpc-postgres.js`와 관련 계정·HTTP 변경을 배포한다.
   `LOVETREE_MEDIA_DIR`·`LOVETREE_PUBLIC_ORIGIN`·`LOVETREE_ADDITIONAL_PUBLIC_ORIGINS` 설정도 점검한다.
3. LoveTree 호스트에는 환경 변수 이름 `LOVETREE_ACCOUNT_DELETE_RPC_SECRET`,
   `LOVETREE_IDENTITY_RPC_URL`, `LOVETREE_IDENTITY_RPC_SECRET`를 구성한다.
   비밀 값은 운영 비밀 관리 절차로 주입한다.
4. Cloudflare `padiem-control-plane-identity` Identity Durable Object schema v4와
   `PADIEM_IDENTITY_RPC_INGRESS_SECRET`, `padiem-auth`와
   `PADIEM_ACCOUNT_DELETE_RPC_SECRET`를 반영한다.
5. Chat Worker에 `PADIEM_CHAT_ACCOUNT_DELETE_RPC_SECRET`과
   `PADIEM_CHAT_LOVETREE_ACCOUNT_DELETE_URL`을 설정하고 D1 migration 097을 적용한 뒤 배포한다.
   Chat·Auth·Identity RPC의 대응 비밀 값은 각 Worker의 배포 비밀 관리에 둔다.
6. 비운영 계정으로 서비스별 연결 유지, 마지막 연결의 세션 폐기·공통 계정 파기, 전체 서비스 탈퇴,
   관리자 차단, 각 RPC 실패 뒤 재시도를 확인한다. CGI 쇼핑몰은 자체 계정이므로 전체 탈퇴 대상에서
   제외된다. 외부 백업의 순환 삭제는 서비스별 운영 정책을 따르며 본 작업에서 실행하지 않는다.
