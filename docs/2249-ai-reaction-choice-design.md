# #2249 아이디어 2 — AI 반응 받는 방식 고르기 설계 (1단계)

기준: `main` `1f584a83`. 관련 이슈: #2249(AI 센터 상시 이슈) 아이디어 2, #2246(받기/안 받기, 닫힘·병합), #2380(AI 도우미 창), #2441(번역). 이 문서는 설계와 저장 위치 판단까지다. 구현은 §9의 대표 결정 뒤에 한다.

## 1. 대표 결정 요약

- 12-06 #2246: 실제 서비스를 시작한 뒤에는 AI 회원(✦ AI 표시)의 공감·댓글·담기를 받을지 회원이 직접 고른다.
- 12-08 #2246: 기본값은 **받음**. 설정에서 한 번 눌러 바로 안 받음으로 바꾼다. 안 받음이면 서버가 AI 고객 계정의 반응을 거절한다. 이미 받은 것은 숨기고 지우지 않는다(CTO 기본안).
- 12-10 #2246 → #2249 아이디어 2: '받을지'에 더해 '어떻게 받을지'도 고른다. 두 단계다.
  1. 받기/안 받기(가입 직후 한 번 + 설정). 안 받기면 끝.
  2. 받기를 고르면 '자세히 정하기' → AI 도우미 창(#2380)이 대화로 묻는다(무엇을·말투·길이·빈도·받지 않을 것).
- 원칙: 대화 결과는 정해진 설정 칸으로 정리해 보여 주고 회원이 확인한 뒤 저장한다(대화 원문은 저장하지 않음). 대화 없이 같은 설정을 고르는 간단한 화면도 둔다. 서버가 지킨다. 언제든 바꾼다. 저장 칸이 필요하면 migration은 대표 허락 뒤. 운영센터에서 설정별 회원 수를 본다.
- 시작 조건: 도우미 창(#2380) 운영 켜짐. 시험 기간인 지금은 모두와 주고받는다.
- 아직 안 정해진 것(대표): 막는 범위(전부/댓글만), 트리별 선택 여부 → §9.

## 2. 지금 구현(#2246, PR #2389)과 AI 반응이 붙는 길

AI 반응을 만드는 모델은 러브트리 서버 안에 없다. AI 고객은 일반 회원과 같은 세션(페르소나 키 로그인, `server/persona-key.js`, `docs/PERSONA_KEY_LOGIN.md`)으로 공개 API를 부른다. 서버는 역할 `ai_customer`(`server/admin-roles.js:19,30`)로만 구분하고, 화면에는 'AI 명예회원'·✦ AI 표시(`aiTester`·`aiHearts`)가 붙는다.

| 하는 일 | 위치 |
| --- | --- |
| 저장: `receive_ai boolean`, 행이 없으면 받음 | `server/db/schema.sql:1019-1028`, `migrations/ai-reactions-261208.sql`, `server/db/community-postgres.js:322-333`, 메모리 `server/testing/memory-community-repo.js:354-356` |
| 새 반응 거절(주인이 안 받음 + 보내는 쪽이 AI 고객이면 403 `ai_reactions_off`) | 트리: `server/community-service.js:230-239`, 호출 `:823`(담기=favorite)·`:847`(공감)·`:880`(댓글·답글). 순간: `server/moment-community-service.js:59-65`, 호출 `:99`(순간 공감)·`:114`(순간 댓글) |
| 이미 받은 것 숨김(boolean `hideAi`가 SQL 필터로 내려감) | `hideAiFor` `community-service.js:241-251`(프로세스 안 `Map` 캐시, 값을 바꿀 때만 비움), SQL `community-postgres.js:204-216`·`:293-310`, `moment-community-postgres.js:19`·`:78-79`, 내 소식 `my-news-service.js:92,107` + `my-news-postgres.js:57-60` |
| 읽기·쓰기 API | `GET/PUT /api/community/me/ai-reactions` `community-service.js:1318-1319`(PUT은 `{receiveAi:boolean}`만), 프록시 허용 `functions/_lib/proxy.js:83,126`, 클라이언트 `public/v41/community-api.mjs:98-99` |
| 설정 화면: 스위치 한 개('받음'/'안 받음') | `public/v41/index.html:182-183`, `public/v41/shell/settings.mjs:521-542` |
| 운영센터: 받음·안 받음 회원 수 | `server/admin-customers.js:135-143,236-237`, `src/admin.js:300,306` |
| 계정 삭제 때 지우는 표 목록 | `server/db/account-postgres.js:20` |
| 시험 | `tests/ai-reactions-2246.test.mjs` |

확인한 틈(구현 때 함께 정한다):

1. **'담기'는 지금 `favorite`만 막는다.** 방문자가 남의 트리를 자기 트리로 담는 길(`share-service.js:387` → `visit-tree-save.js:148`)은 AI 고객 여부를 보지 않고 주인 트리의 `save_count`를 올린다(`server/db/postgres.js:122-130`). 안 받음이어도 이 숫자는 오른다. 순간 담기(`share-service.js:396`)는 숫자를 올리지 않는다.
2. `hideAiCache`는 한 프로세스 안 `Map`이고 만료가 없다. 설정을 바꾼 프로세스만 비운다(`community-service.js:842`, `server/index.js:278-280`). 서버가 한 프로세스라는 전제에서만 맞다.

## 3. 두 단계 흐름

```
AI 회원의 공감·댓글·담기 받기
  AI 회원의 반응                      [ 받음 ]      ← 1단계(지금 있음)
  ─ 받음일 때만 보임 ─
  어떤 반응을 받을까요?                              ← 2단계(이 문서)
   (●) 모두 받기      공감·댓글·담기
   ( ) 댓글은 빼기    공감·담기만
   ( ) 댓글만 받기    공감·담기는 빼기
  [ 자세히 정하기 — AI 도우미와 이야기 ]             ← 3단계(#2380 운영 켜짐일 때만)
```

- 1단계 스위치가 꺼지면 2단계 줄은 접힌다(값은 보관, 다시 켜면 마지막 선택으로 돌아온다).
- 2단계는 고르는 즉시 저장한다(한 번 누름). 저장 결과 줄은 `aria-live`로 읽는다. 선택 칩 규격(보이는 높이 36·누름 44)과 기존 `--lt-*` 토큰만 쓴다. 새 `!important`·인라인 style은 없다.
- 선택지를 '숫자'가 아니라 종류로 둔 이유: 서버가 지킬 수 있는 것은 어떤 종류의 반응이 들어오느냐다. 말투·길이·빈도는 서버가 셀 수 없는 안내라 도우미 대화(3단계)에서 정한다. '숫자는 사람 것만, 말은 AI도'(댓글만)와 '조용히 공감만'(댓글은 빼기)이 서로 다른 실제 취향이다.
- 문구는 ko 사전 키 + en 한 벌로 넣는다(#790). 서버 오류는 코드(`ai_reactions_off`, 새 `ai_reactions_scope`)로 화면이 문구를 고른다.

## 4. 서버가 지키는 방식

`assertAiReactionsAllowed(owner, actor, kind)`에 반응 종류 `heart|favorite|comment`(틈 1을 포함하면 `save`)를 더한다.

| 주인 설정 | 새 반응 | 이미 받은 AI 반응 |
| --- | --- | --- |
| 안 받음 | 전부 403 `ai_reactions_off`(지금 그대로) | 전부 숨김(지금 그대로) |
| 모두 받기 | 막지 않음 | 보임 |
| 댓글은 빼기 | 댓글·답글 403 `ai_reactions_scope` | AI 댓글 숨김, 공감·담기는 보임 |
| 댓글만 받기 | 공감·담기 403 `ai_reactions_scope` | AI 공감·담기를 숫자에서 뺌, 댓글은 보임 |

- 숨기되 지우지 않는다. 설정을 되돌리면 그대로 돌아온다(1단계와 같은 규칙).
- 사람 반응은 어떤 설정이어도 그대로다. 보내는 쪽 검사는 지금처럼 `ai_customer` 역할만 본다.
- `getAiReactionPref`는 boolean 대신 `{receiveAi, scope}`를 돌려준다. `hideAi`는 종류별 세 칸(`hearts`·`favorites`·`comments`)으로 나눈다. `stats` SQL은 이미 세 부분 질문이라 칸별로 조건만 나누면 된다.
- API: `GET`은 `{receiveAi, scope}`. `PUT`은 `{receiveAi?, scope?}`이고 둘 중 하나는 있어야 한다. 모르는 값은 400 `ai_reaction_pref_invalid`. 옛 화면이 `{receiveAi}`만 보내도 그대로 동작한다.
- 운영센터 집계: 받음/안 받음에 더해 범위별 회원 수(모두·댓글은 빼기·댓글만). 행이 없는 회원은 '모두 받기'로 센다.
- 캐시: 만료(약 60초)를 더해 프로세스가 둘 이상이어도 틀린 값이 오래 남지 않게 한다(틈 2).

## 5. 저장 위치 판단: prefs 키로 되는가, 새 표가 필요한가

새 **표**는 필요 없다. 문제는 값 하나를 더 담을 **칸**이 있느냐다.

### A. 작업 문서 `prefs` 키(예: `prefs.aiReactionScope`) — 가능하지만 권하지 않는다

- 됨: 서버가 주인 문서의 prefs를 읽는 선례가 있다(`#2440` 나라, `community-service.js:415`). 새 표·칸이 필요 없다.
- 안 맞는 이유(코드 근거):
  1. 안 받음(`receive_ai`)은 서버 표에, 범위는 문서에 있게 되어 한 설정이 둘로 갈라진다. 운영센터 집계는 표 `GROUP BY` 한 번인데 문서 쪽은 회원 문서를 전부 읽어야 센다.
  2. 숨김 판단은 목록·내 소식마다 주인 설정을 묻는다(`community-service.js:832,850,857,872`, `my-news-service.js:92,107`). 문서 쪽은 트리가 다 든 jsonb를 읽어야 하고, `hideAiCache`는 문서 저장 때 비워지지 않아 바꾼 값이 늦게 먹는다.
  3. 서버가 지키는 '받지 않음' 계열 값이 화면이 통째로 쓰는 문서(`prefs ?? baseState.prefs`, `workspace-service.js:200,387`)에 실린다. 오래된 화면·다른 기기·4.0 화면의 저장과 값이 섞일 수 있다.
  4. 나라(#2440)도 목록에서 쓰려고 표 칸(`owner_country_code`)을 따로 두었고 migration이 필요했다. 이번 값은 처음부터 목록·내 소식 필터에 쓰인다.
- 대표가 migration을 허락하지 않을 때의 대안으로 남긴다. 그때는 새 반응 거절만 문서의 값을 읽어 켜고, 이미 받은 것 숨김은 범위 설정에는 적용하지 않는다.

### B. 기존 표 `lovetree_ai_reaction_prefs`에 칸 하나 추가 — 권장

`scope text NOT NULL DEFAULT 'all' CHECK (scope IN ('all','no_comments','comments_only'))`. 새 표가 아니고 기존 읽기·쓰기·삭제 길(`community-postgres.js:322-333`, `account-postgres.js:20`)을 그대로 쓴다.

- 기존 행은 `all`로 채워지고 행이 없는 회원은 앱층이 `all`로 본다 → 기본값 받음과 같다.
- `DEFAULT` 상수 칸 추가라 짧게 끝나고 되돌릴 수 있다(`DROP COLUMN`). 표가 작다.
- 코드가 새 칸을 읽기 전에 migration이 먼저 들어가야 한다. 구현 PR은 칸이 없으면(`42703`) `all`로 물러나는 방어를 둔다(`server/db/postgres.js:113`의 `42P01` 방어와 같은 방식).
- 초안: `server/db/migrations/ai-reaction-scope-261210.sql`, 되돌리기 `server/db/rollbacks/ai-reaction-scope-261210-rollback.sql`, `schema.sql` 동기화. 이 PR은 새 칸을 쓰는 코드를 넣지 않는다(칸만 있어도 지금 코드는 영향이 없다).

## 6. 도우미 대화(#2380)와 잇는 방법

- 입구: 2단계 아래 '자세히 정하기'. `GET /api/ai-assist/status`(`server/ai-assist.js:16`)가 켜짐일 때만 보인다. 꺼져 있으면 단추를 숨기고 2단계 간단 화면만 쓴다.
- 지금 도우미 계약은 `mode=capture`만 받는다(`server/ai-assist.js:141`). 새 대화 모드(가칭 `reaction_prefs`)는 Chat 쪽 계약(ai-revenue-lab #9622 후속)에 먼저 더해야 한다 — **시작 조건**이다.
- 대화 결과는 `proposals`처럼 본문과 따로 오는 한 덩이 설정 카드다: `{scope, kinds[], tone, length, pace, avoid[]}`. 러브트리 서버가 허용 값 목록으로 검증하고 모르는 칸은 버린다. 화면이 카드를 보여 주고 회원이 '저장'을 눌러야 위 `PUT`이 간다. 도우미는 제안만 한다. 대화 원문은 저장하지 않는다(#2380 계약과 같다).
- 서버가 **지키는** 것은 `scope`(그리고 숫자로 세는 하루 상한을 더한다면 그것)뿐이다. 톤·길이·빈도·피할 것은 AI 고객이 반응 전에 읽는 **안내**다. AI 고객이 주인 설정을 읽는 길(읽기 전용 한 줄 요약)은 3단계 설계 과제로 남긴다.
- 3단계 값(`tone`·`length`·`pace`·`avoid`)을 담는 칸(`detail jsonb`)은 이번 migration에 넣지 않는다. 쓰는 코드가 없는 칸을 미리 만들지 않는다. 3단계 때 작은 migration을 한 번 더 올린다.

## 7. 기본값

- 새 회원·기존 회원 모두 `받음` + `all`(모두 받기). 12-08 결정 그대로다.
- 설정 한 번 눌러 안 받음. 가입 직후 한 번 묻는 자리는 #2246 후속(실제 서비스 시작 때)이며 이번에 만들지 않는다.

## 8. 시험과 확인 계획(구현 PR)

- 서버: `tests/ai-reactions-2246.test.mjs`에 범위별 거절·숨김·되돌림·옛 PUT 호환을 더한다(새 시험 파일을 만들지 않는다). `tests/migrations-postgres.test.mjs`의 '마이그레이션 재실행' 시험이 새 migration을 자동으로 같이 돈다.
- 화면: `tests/v41-account-settings.test.mjs`에 스위치 끔→2단계 접힘, 고르기→저장 호출, 문구에 `undefined`·`null` 없음, 누름 영역 44 이상을 수치로 더한다.
- 캡처(눈으로 확인): 1440 밤·390 밤·390 정원, 설정 화면의 AI 반응 칸을 `lovetree-sc`의 `sc-<번호>`에 올린다. 병합 전에 보고한다.

## 9. 대표 결정이 필요한 것

1. **저장 위치**: B(`scope` 칸 하나, migration 허락) 권장. 허락하지 않으면 A로 가되 §5의 한계를 받아들인다.
2. **2단계 선택지**: '모두 / 댓글은 빼기 / 댓글만' 세 개로 할지, 두 개('모두 / 댓글은 빼기')로 줄일지.
3. **트리별 선택**: 지금은 계정 하나에 한 값이다(권장). 트리마다 따로 고르면 키가 `(회원, 트리)`가 되어 migration이 한 번 더 든다.
4. **'담기'에 트리 담기(`save_count`)를 넣을지**(§2 틈 1). 넣으면 안 받음일 때 AI 고객의 담기도 막힌다.
5. **'받지 않음' 범위의 숨김 규칙**: 범위로 줄일 때도 이미 받은 AI 반응을 숨길지(§4 표의 안, 권장).
6. 3단계의 `detail` 칸은 도우미 모드가 정해진 뒤 별도 migration으로 올린다.
