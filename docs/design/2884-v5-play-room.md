# #2884 러브트리 5(/v5/) 놀이·방 서버 저장 설계안

- 상태: **설계안(구현 전)**. 이 PR은 이 문서 하나만 담는다 — 제품 코드(`public/`, `server/`), `server/db/migrations`, `/v41/`, 운영 서버는 바꾸지 않는다. 아래 SQL은 전부 **초안**이며 코드 블록으로만 둔다.
- 기준: `padiem-ai/lovetree-4.0` `origin/main` `5d802cd8dbac1e2b6570477d21e1fadf58077e12` (2026-12-18 읽음).
- 읽은 것: #2884 본문·댓글(대표 12-18 16:26 결정), `public/v5/**` 1판 놀이·방 코드(`limone/arcade.js`, `limone/games/*/index.js`, `store.js`, `sample-api.js`, `server-api.js`, `connect.js`, `news.js`, `tree.js`, `app.js`, `compose/glue.js`), `server/index.js`·`route-handler.mjs`·`my-news-service.js`·`server/db/my-news-postgres.js`·`community-service.js`·`workspace-service.js`·`rate-limit.js`, `functions/_lib/proxy.js`, `server/db/schema.sql`·최근 migration(`people-profiles-261218.sql`)과 되돌리기(`server/db/rollbacks/people-profiles-261218-rollback.sql`), `deploy/host-com2/lovetree-api/AUTODEPLOY.md`, 동생 대문 1판 설명서(`E:\PADIEM\design-lab\handoff\20261218_대문1판\00_대문_설명서.txt` — 4·5 장면은 2판에서 바뀜, 놀이 상자 6→7 친구 '또리').
- 범위: 1판 `/v5/` 놀이를 기준으로 설계한다. 2판에서 놀이 목록·상자가 바뀌면 바뀐 부분만 고친다(표 이름·칸은 놀이 번호를 고정한 CHECK를 두지 않으므로 마이그레이션은 다시 하지 않는다 — 3.1 참고).

## 한눈에 보기

- 지금 /v5/ 놀이 결과는 **이 기기에만** 남는다(`lt72.result`, `lt5.extra.<subject>…play`). 4.x 서버에는 놀이·방 저장 자리가 없고, `account.dared`·`account.room` 은 501이다.
- **① 혼자 놀이 기록**은 5 전용 표 하나(`lovetree_v5_plays`)와 API 두 개(GET·POST)로 낼 수 있다. 4.1 공용 검증기(`public/v41/domain.mjs` `validateState`)는 건드리지 않는다 — 서버가 트리를 검증하며 허용 칸만 남기므로 "트리에 `play` 칸"은 불가능하다(0.2).
- **② 도전**은 표 두 개(`lovetree_v5_dares`, `lovetree_v5_dare_attempts`) + 공개 읽기 1개 + 내 소식 `dare` 원천 하나. 도전 링크의 재료는 **그 놀이 트리의 공개 링크(공유 행)** 를 그대로 쓴다 — 공개 범위·차단·숨김·정지·신고 길을 새로 만들지 않는다. 대신 "도전 보내기"가 그 트리를 공개 링크로 만든다(대표 결정 필요).
- **③ 둘이서 방**은 표 하나(`lovetree_v5_rooms`, 차례를 jsonb 한 칸에) + API 네 개. 실시간 수단은 **긴 폴링**(20초 대기)을 권한다 — 지금 서버 기한 30초·프록시 기한 35초 안에 그대로 들어오고, 짧은 폴링(0.9초)보다 요청이 약 22분의 1(1.5초 폴링보다 약 13분의 1)로 줄며, SSE·WebSocket 은 프록시·응답 모델을 바꿔야 한다(5절).
- 5 전용 값(멈춤 지점·모양·메모·보기 모양)의 서버 저장은 이 설계에 **묶지 않는다**(결정 8).

---

## 0. 조사 결과 (지금 코드가 하는 일)

### 0.1 기기에만 남는 놀이·방 기록 (1판 /v5/)

| 키 | 어디에 | 무엇 | 쓰는 곳 |
| --- | --- | --- | --- |
| `lt72.result` | localStorage | 방금 끝낸 판(심기 전 초안 트리 + `play` + `dare` + `versus`) | `store.js` `setResult`, `arcade.js` `finish()` |
| `lt72.rooms` | localStorage | 내가 연 방 코드 최대 60개 | `arcade.js` `two()` |
| `lt72.visitor` | localStorage | 기기 손님 번호(UUID 한 개) | `arcade.js` `visitor()` |
| `lt72.host.<k>` / `lt72.guest` | sessionStorage | 같은 브라우저에서 호스트·게스트 자리 구분 | `arcade.js` `two()` |
| `lt5.extra.<subject>` → `trees.<treeId>.play` | localStorage(서버 모드) | 심은 놀이 트리에 붙는 판 요약 `{id,name,version,mode,turns,score,result,big,custom,versus}` | `server-api.js` `extrasOf()` |
| `lt5.extra.<subject>` → `trees.<treeId>.moments.<momentKey>` | localStorage(서버 모드) | 5 전용 순간 값(`start,hit,end,whole,out,shape,vertical,memo`) — 4.1 워크스페이스에는 초 단위 구간만 남는다 | `server-api.js` `extrasOf()`, `toV41()` |
| `lt5.sample.db` / `lt5.sample.session` | localStorage(서버 없는 미리 보기) | 샘플 층의 트리·댓글·마음·방·소식 전부 | `sample-api.js` |
| `lt5.lemon`, `lt5.next`(session) | localStorage / sessionStorage | 레몬 친구 고르기 / 로그인 뒤 돌아올 자리 | `server-api.js` |

그 밖의 `lt72.theme`·`news`·`auto`·`strip`·`draft`·`got` 는 놀이 기록이 아니라 화면 설정·초안이므로 이 설계에서 건드리지 않는다.

### 0.2 서버에 자리가 없는 곳 (5 전용 표가 필요한 이유)

| 구간 | 지금 동작 | 위치 |
| --- | --- | --- |
| 서버 분기 | `/api/v5/...` 경로가 없다 → 전부 `storage` 핸들러로 떨어진다 | `server/route-handler.mjs` |
| 프록시 | Pages Functions 가 경로·메서드를 하나씩 **허용 표**로 넘긴다. 표에 없는 `/api/*` 는 업스트림(컴2)까지 가지 않고 404 JSON | `functions/_lib/proxy.js` `ALLOWED` / `ALLOWED_PATHS` (검사: `tests/server-route-handler-1047.test.mjs`) |
| 5 연결층 | `dared`·`room` 은 `MINE` 에도, `call()` 분기에도 없어 501 | `public/v5/server-api.js` |
| 표 | `schema.sql` 64개 표, `migrations` 52개 파일 — 놀이·방 표 없음 | `server/db/schema.sql` |
| 트리 칸 | 워크스페이스 트리는 `server/workspace-service.js` 가 `public/v41/domain.mjs` `validateState()` 로 검증하고 **허용 칸만 남긴다**. `play`·`versus` 를 트리에 넣으면 서버에서 사라진다 | `server/workspace-service.js` 3·105·148·229행, `public/v41/domain.mjs` `validateState` 1271행~ |
| 탈퇴 | 계정 삭제는 `ACCOUNT_USER_TABLES` 목록의 표를 `subject_id` 로 지운다 — 새 표는 여기 한 줄씩 추가해야 한다 | `server/db/account-postgres.js` 9행~ |
| 마이그레이션 배포 | `server/db/migrations/`·`schema.sql` 이 바뀐 PR 이 main 에 들어오면 운영 자동 배포는 `needs_manual_migration` 으로 **멈춘다**(정상). 표 적용은 대표 승인 뒤 CTO가 한다 | `deploy/host-com2/lovetree-api/AUTODEPLOY.md` |
| 요청 기한 | 서버 요청 30초(미디어 60·도우미 50/66초), Pages 프록시 35초(미디어 65·도우미 50/70초) | `server/request-timeouts.js`, `functions/_lib/proxy.js` 341행~ |
| 제재·차단 계정 | `guardedAuthenticate` 를 쓰는 핸들러는 탈퇴 계정·이용 정지 계정의 쓰기를 자동으로 막는다 | `server/index.js` 293행~, `server/member-sanctions.js` `suspendedWriteBlocked` |

### 0.3 도전 링크가 지금 서버에서 성립하지 않는 이유

- 지금 도전 링크는 `Limone.playLink(key)` = `/v5/tree?t=<트리 번호>&play=1` 이다(`public/v5/connect.js`, `app.js` `treeLink`). 이 번호는 **내 워크스페이스 안의 트리 번호**라, 남이 열면 `server-api.js` `oneTree()` 가 내 트리에서 못 찾고 공개 공유 id 로 읽으려다 404가 된다.
- `account.dared(treeKey, visitor)`(도전을 끝낸 사람이 보내는 알림)도 501 이다. `sample-api.js` `dare()` 는 손님 번호(`lt72.visitor`)로 같은 도전의 알림을 한 번만 남기고, 서버에는 그 기록이 없다.
- 그래서 ②는 "도전 링크"를 새로 정의한다: **공개 링크(공유 행) + 놀이 요약**을 가진 도전 한 줄이 링크의 주소가 된다(3.2).

### 0.4 내 소식 구조

- `server/db/my-news-postgres.js` `NEWS_SOURCES` 가 네 원천(heart·comment·favorite·reply)을 UNION 하고, `NEWS_FILTER_BASE` 가 "내 공유 행(주인 = 나) 중 공개·안 숨김·정지 아님·탈퇴 대기 아님"과 "서로 차단 아님", "시험 계정 아님"을 거른다. AI 명예회원(`lovetree_product_roles.role = 'ai_customer'`) 몫은 `ai_count` 로 따로 센다.
- 도전 소식은 다섯 번째 원천으로 붙는다. v5 `news.js` 에는 이미 `dare` 문구가 있다(`what.dare` — "…님이 '…' 도전을 끝냈어요").
- 4.1 내 소식 화면(`public/v41/my-news.mjs` `renderMyNews`)은 이름표가 없는 종류의 줄을 **그리지 않는다**(`newsLineLabel` 이 빈 값 → 거름). 그래서 4.1 화면이 깨지지는 않지만, **안 읽은 수**(`unread-count`)는 그 줄을 셀 수 있다(결정 4).

---

## 1. 1판 놀이 목록과 놀이마다 저장할 것

### 1.1 판 결과의 공통 모양

`arcade.js` `finish()` 가 지금 기기에 남기는 판 요약은 아래 하나다(표 25판 공통).

```
play = { id, name, version, mode,           // 놀이 번호 · 이름 · 판 버전(1) · 진행 방식('중계'|'대화'|'둘이서')
         turns: [{at, choice, correct?, note?, label?}],   // 차례마다: 몇 번째 순간 · 고른 답 · 맞음? · 한마디 · 단추 글
         score, result, big?, custom }      // 점수(판마다 뜻이 다름) · 결과 문장 · 크게 열린 열매 순번 · 내 순간으로 한 판?
```

`dare`(도전으로 온 판이면 보낸 사람의 트리 번호)와 `versus`(보낸 사람의 결과 문장)가 여기에 붙는다. 서버 모드에서는 `versus` 가 `play` 안에 함께 저장되고 `dare` 는 버려진다(`server-api.js` `change()` 가 `dare:''` 로 돌린다).

### 1.2 25판 — 판 방식과 저장할 것

범례: **①혼자** = `POST /api/v5/plays` 에 남길 것 / **②도전** = 결과 비교에 쓰는 값 / **③방** = 둘이서 방에서만 하는 판.

| id | 제목 | 판 방식 | ①혼자: 결과(result)가 되는 식 | ①혼자: 숫자·차례 | ②도전: 비교값 | ③방 |
| --- | --- | --- | --- | --- | --- | --- |
| `laugh` | 웃으면 짐 | 혼자 · 내 순간 가능 | `(n)번째에 웃었다!` / `끝까지 참았다!` | `big`=멈춘 순번, `turns[].choice` | result + big | — |
| `woni` | 세 번 안에 입덕 | 혼자 | `(n)번째에 입덕` / `세 번 다 버텼어` | `score`=마음 %(0~100) | result + score | — |
| `men` | 세계 미남 버티기 | 혼자 | `{나라} · {누구}에서 멈췄어` / `한 바퀴 다 버텼어` | `turns[].choice`, 공개 차례 | result | — |
| `counter` | 받고 하나 더 | 내 순간 · 순간 추가(담기 창) | `N번째 · {고른 답}` | `turns` 최대 6, 추가한 순간은 트리 값 | result + 차례 수 | — |
| `meet` | 우리 어떻게 여기서 만났지 | 단계(그림) · 중계/대화 | `1:00 · 여기서 만났어` | `mode`, `turns` | result | — |
| `yeotalk` | 여상 · 1분 32초 | 단계 · 중계/대화 | `1:32 · 같이 멈춘 순간` | `mode`, `turns` | result | — |
| `then` | 그때의 나 | 단계 | 마지막 차례 `note`(한마디) | `turns[].note` | result | — |
| `relay` | 이어 달리기 | 단계 · 내 순간 추가 가능 | `(n+1)번째 주자` / `바통을 받았어요` | `turns` | result | — |
| `jk` | 이런 선택 · 정국 | 선택(그림 없음) | 마지막 순간의 한마디 | `turns[].choice` | result | — |
| `san` | 이런 선택 · 산 | 선택 | 마지막 순간의 한마디 | `turns[].choice` | result | — |
| `back` | 역주행 입덕 | 선택 | `{연도}년 · 여기서 빠졌다` / `끝까지 왔어` | `turns[].choice` | result | — |
| `gather` | 모이는 순간 | 선택 | `0:32 · 나도 여기` | `turns` | result | — |
| `one` | 순간 하나 | 내 순간 · 순간 고르기 | `{모양} · {시각}` | `turns[].choice`, `shape` | result | — |
| `yeo` | 여상에게 빠진 하루 | 선택 | `여섯 번째 열매` | `turns` | result | — |
| `suga` | 슈가가 지는 순간 | 점수 | `슈가 {score} : {n-score} 친구들` | `score` | result + score | — |
| `v` | 뷔잘알 능력시험 | 퀴즈 | `정답 {score} / {문항 수}` | `score`, `turns[].correct` | result + score | — |
| `jimin` | 지민이의 할 일 | 점수 | `ㅋ 잎 {score}개` | `score` | result + score | — |
| `six` | 말 없이 여섯 순간 | 선택 | `♥ {하트 수}` | `turns[].choice`, `big` | result | — |
| `stop` | 멈춰 봐 | 멈춰 봐(재생기) | `0.4초 차이` / `{시각}에서 멈췄어` | 내가 멈춘 시각 vs 원래 `hit`, `turns[].choice`=시각, 트리에 담으면 순간이 하나 더 | result (초 차이 비교) | — |
| `plant` | 심고 우리 사이트로 | 내 순간 | `(n)번째 · {한마디}` | `turns[].choice` | result | — |
| `deny` | 입덕 부정기 | 내 순간 | `(n)번째에서 인정 ♥` / `아직은 아니야` | `turns[].choice` | result | — |
| `binge` | 밤샘 드라마 | 내 순간 | `(n)편에서 멈췄어` / `결국 밤을 새웠어` | `turns[].choice` | result | — |
| `duo` | 둘이서 해보기 | **방 전용** | — (방이 끝나면 `나 × 친구 · N개의 순간`) | 방 차례 `turns` | — | ● 두 줄기로 한 그루 |
| `duel` | 둘이서 게임하기 | **방 전용** | — (같음) | 방 차례 `turns` | — | ● 받고 하나 더, 아니면 졌다 |
| `talk` | 영상으로 대화하기 | **방 전용** | — (같음) | 방 차례 `turns` | — | ● 한 장면씩 주고받는 답글 |

- ①혼자 대상은 **22판**(방 전용 3판 `duo`·`duel`·`talk` 제외).
- 놀이 번호(`id`)는 2판에서 늘어날 수 있으므로 표에는 번호 목록 CHECK를 두지 않는다. 목록은 서버 코드의 상수(1판 25개 + 2판에서 추가)와 시험이 지킨다.
- `mode`·`label`·`note` 등 자유 글은 샘플 층의 정리 규칙(`sample-api.js` `tidy` — 제어문자·보이지 않는 글자 제거, 앞뒤 공백)을 그대로 옮겨 다듬는다.
- "내 순간으로 한 판"(`custom=true`)은 트리 순간을 쓰므로 서버에 결과 요약만 남기고 순간 목록은 중복 저장하지 않는다 — 순간은 이미 워크스페이스 트리에 있다.

---

## 2. 단계 나누기

| 단계 | 내용 | 새 표 | DB 변경 | 대표가 먼저 정할 것 |
| --- | --- | --- | --- | --- |
| **① 혼자 놀이 기록** | 끝난 판 요약을 5 전용 표에 저장하고, 어느 기기에서든 내 트리에서 결과·"이 놀이 다시 하기"가 되게 한다 | `lovetree_v5_plays` | 있음(표 1) | 1, 2, 8 |
| **② 도전 링크** | 놀이 트리를 공개 링크로 만들고 도전 한 줄을 따로 둔다. 남이 링크로 같은 판을 하고 결과를 비교, 주인에게 내 소식 `dare` | `lovetree_v5_dares`, `lovetree_v5_dare_attempts` | 있음(표 2) | 3, 4, 5 |
| **③ 둘이서 방** | 방 코드·참가자·차례·상태를 서버에 두고 실시간으로 주고받는다(긴 폴링) | `lovetree_v5_rooms` | 있음(표 1) | 6, 7, 9 |

- ①은 "바로 구현 가능" 수준으로 이 문서에 path·요청·응답·검사·오류·시험까지 적는다(3.1·4.1).
- ②③은 결정할 것과 데이터 모양 중심으로 적는다(3.2·3.3·4.2·4.3). 결정이 나면 ①과 같은 수준으로 세부를 확정한다.
- 세 단계 모두 마이그레이션이 있으므로, 병합 뒤 운영 반영은 `needs_manual_migration` → 대표 승인 → CTO 적용 순서다(7절).

---

## 3. 단계별 DB 표 초안

공통 규칙(기존 표와 같음): `product_id`·`subject_id` 는 계정 키이고 실명·이메일·연락처는 넣지 않는다. 번호는 무작위 문자열(`randomBytes` → base64url), 시각은 `timestamptz NOT NULL DEFAULT now()`. 워크스페이스 표에는 외래 키를 걸지 않는다(기존 커뮤니티 표와 같은 방식 — 트리 삭제는 서버 훅이, 탈퇴는 `ACCOUNT_USER_TABLES` 가 맡는다). 재실행 안전을 위해 `IF NOT EXISTS` 만 쓴다.

### 3.1 ① `lovetree_v5_plays` — 혼자 놀이 기록 한 판

| 칸 | 타입 | 뜻 · 검사 |
| --- | --- | --- |
| `product_id` | text NN | 제품 키(기본 키 1/2) |
| `play_id` | text NN | 판 번호(무작위 16자, `[A-Za-z0-9_-]{16,32}`) |
| `subject_id` | text NN | 놀이한 사람(계정 키) — 내 소식·목록의 주인 |
| `client_key` | text NN | 화면이 만든 한 번용 열쇠(≤64) — 같은 판을 두 번 보내도 한 줄(UNIQUE) |
| `tree_id` | text NULL | 결과를 심은 워크스페이스 트리 번호(≤80). NULL = 아직 안 심음 |
| `game_id` | text NN | 놀이 번호(1판 25개, `^[a-z0-9-]{1,24}$`) |
| `game_version` | integer NN | 판 버전(1 이상 999 이하, 기본 1) |
| `mode` | text NN | 진행 방식('중계'·'대화' 등, ≤8자, 없으면 '') |
| `result` | text NN | 결과 문장(1~60자) |
| `score` | integer NULL | 점수(뜻은 놀이마다 다르다 — 1.2 표) |
| `big` | integer NULL | 크게 열린 열매 순번(0~99) |
| `custom` | boolean NN | 내 순간으로 한 판인가 |
| `turns` | jsonb NN | 차례 배열(최대 60개, 글자 8,000 이하). 각 차례 `{at, choice, correct?, note?, label?}` |
| `created_at` | timestamptz NN | 끝낸 시각(기본 now()) |

색인: 주인 목록 `(product_id, subject_id, created_at DESC)`, 트리별 `(product_id, subject_id, tree_id) WHERE tree_id IS NOT NULL`, 안 심은 줄 정리용 `(created_at) WHERE tree_id IS NULL`, 중복 방지 UNIQUE `(product_id, subject_id, client_key)`.

```sql
-- #2884 ①단계 초안 — 적용하지 않았다. 실제 파일 이름 예: server/db/migrations/v5-plays-261219.sql
-- 러브트리 5(#2884) 혼자 놀이 기록. 5 전용 표다. 4.1 은 이 표를 읽지 않는다.
-- 실명·연락처 없음. 주인(subject_id)만 읽는다. 탈퇴 때 subject_id 로 지운다(ACCOUNT_USER_TABLES).
CREATE TABLE IF NOT EXISTS lovetree_v5_plays (
  product_id text NOT NULL,
  play_id text NOT NULL,
  subject_id text NOT NULL,
  client_key text NOT NULL,
  tree_id text,
  game_id text NOT NULL,
  game_version integer NOT NULL DEFAULT 1,
  mode text NOT NULL DEFAULT '',
  result text NOT NULL,
  score integer,
  big integer,
  custom boolean NOT NULL DEFAULT false,
  turns jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, play_id),
  CONSTRAINT lovetree_v5_plays_key_len CHECK (char_length(client_key) BETWEEN 1 AND 64),
  CONSTRAINT lovetree_v5_plays_game CHECK (game_id ~ '^[a-z0-9-]{1,24}$' AND game_version BETWEEN 1 AND 999),
  CONSTRAINT lovetree_v5_plays_mode_len CHECK (char_length(mode) <= 8),
  CONSTRAINT lovetree_v5_plays_result_len CHECK (char_length(result) BETWEEN 1 AND 60),
  CONSTRAINT lovetree_v5_plays_big_range CHECK (big IS NULL OR big BETWEEN 0 AND 99),
  CONSTRAINT lovetree_v5_plays_tree_len CHECK (tree_id IS NULL OR char_length(tree_id) BETWEEN 1 AND 80),
  CONSTRAINT lovetree_v5_plays_turns_shape CHECK (
    jsonb_typeof(turns) = 'array' AND jsonb_array_length(turns) <= 60 AND length(turns::text) <= 8000)
);
CREATE UNIQUE INDEX IF NOT EXISTS lovetree_v5_plays_client_idx
  ON lovetree_v5_plays (product_id, subject_id, client_key);
CREATE INDEX IF NOT EXISTS lovetree_v5_plays_owner_idx
  ON lovetree_v5_plays (product_id, subject_id, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_v5_plays_tree_idx
  ON lovetree_v5_plays (product_id, subject_id, tree_id) WHERE tree_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS lovetree_v5_plays_unplanted_idx
  ON lovetree_v5_plays (created_at) WHERE tree_id IS NULL;
COMMENT ON TABLE lovetree_v5_plays IS
  'LoveTree 5 solo play results (#2884). Owner-only. Never store real names or contact details.';
```

되돌리기 초안(수동, 마이그레이션이 만든 표만 지운다):

```sql
-- 되돌리기 초안 — 실제 파일 예: server/db/rollbacks/v5-plays-261219-rollback.sql
-- 문단 0. 지우기 전 행 수(되돌리면 복구할 수 없다).
SELECT count(*) AS 놀이기록행 FROM lovetree_v5_plays;
-- 문단 1. 표를 지운다. 색인·제약은 표와 함께 사라진다.
DROP TABLE IF EXISTS lovetree_v5_plays;
-- 검증: 0행이어야 한다.
SELECT 1 FROM information_schema.tables
 WHERE table_schema = 'public' AND table_name = 'lovetree_v5_plays';
```

**보관 기간과 지우기**

| 언제 | 무엇을 | 어떻게 |
| --- | --- | --- |
| 결과를 트리로 심을 때 | `tree_id` 를 채운다 | 클라이언트가 트리 저장(`PATCH /api/workspace`) 뒤 `POST /api/v5/plays` 에 `treeId` 를 보낸다 |
| 그 트리를 지울 때 | 그 트리의 놀이 줄을 지운다 | 기존 `onCommit({subjectId, changedTreeIds})` 훅에서(번역 정리 `purgeDeletedWorkspaceSources` 와 같은 자리) 지운 `tree_id` 의 줄을 삭제 |
| 안 심은 판 | 30일 뒤 정리 | 15분 타이머(기존 `rateLimitStore.prune`·`visitCounts.prune` 와 같은 자리)가 `tree_id IS NULL AND created_at < now() - interval '30 days'` 삭제 |
| 계정 탈퇴 | 본인 줄 전부 | `ACCOUNT_USER_TABLES` 에 `{ table: 'lovetree_v5_plays', where: 'subject_id = $2' }` 추가 |
| 계정당 상한 | 안 심은 줄 100개까지 | 저장할 때 같은 (product, subject) 안 심은 줄이 100개를 넘으면 가장 오래된 것부터 삭제(상한은 결정 2) |

**`server/db/schema.sql` 에 같이 넣을 것**: 위 `CREATE TABLE`·색인·`COMMENT` 그대로, 그리고 마이그레이션과 같은 머리 주석.

### 3.2 ② `lovetree_v5_dares` · `lovetree_v5_dare_attempts` — 도전 한 줄과 도전을 끝낸 사람

도전은 **그 놀이 트리의 공개 링크(공유 행 `share_id`)** 를 재료로 쓴다. 순간 목록은 새로 저장하지 않고 기존 `GET /api/public/shares/:shareId` 로 읽는다. 그래서 공개 범위(공개+활성+안 숨김+정지 아님+탈퇴 대기 아님)와 차단은 기존 읽기 규칙이 그대로 걸러 준다.

```sql
-- #2884 ②단계 초안 — 적용하지 않았다.
CREATE TABLE IF NOT EXISTS lovetree_v5_dares (
  product_id text NOT NULL,
  dare_id text NOT NULL,              -- 무작위 16자, [A-Za-z0-9_-]{16,32}
  subject_id text NOT NULL,           -- 도전을 보낸 사람(놀이 트리 주인)
  share_id text NOT NULL,             -- 그 놀이 트리의 공개 링크(lovetree_shares.share_id)
  game_id text NOT NULL,
  game_version integer NOT NULL DEFAULT 1,
  result text NOT NULL,               -- 보낸 사람의 결과 문장(비교 기준)
  score integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (product_id, dare_id),
  CONSTRAINT lovetree_v5_dares_share_len CHECK (char_length(share_id) BETWEEN 20 AND 64),
  CONSTRAINT lovetree_v5_dares_game CHECK (game_id ~ '^[a-z0-9-]{1,24}$' AND game_version BETWEEN 1 AND 999),
  CONSTRAINT lovetree_v5_dares_result_len CHECK (char_length(result) BETWEEN 1 AND 60)
);
CREATE INDEX IF NOT EXISTS lovetree_v5_dares_owner_idx
  ON lovetree_v5_dares (product_id, subject_id, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_v5_dares_share_idx
  ON lovetree_v5_dares (product_id, share_id);
COMMENT ON TABLE lovetree_v5_dares IS
  'LoveTree 5 dare links (#2884). Points at an active public share of a play tree.';

CREATE TABLE IF NOT EXISTS lovetree_v5_dare_attempts (
  product_id text NOT NULL,
  dare_id text NOT NULL,
  challenger_subject_id text NOT NULL,  -- 도전을 끝낸 사람(계정 키). 공개 응답에는 공개 아이디만
  result text NOT NULL,                 -- 도전한 사람의 결과 문장
  score integer,
  play_id text,                         -- 도전한 사람의 놀이 기록(①), 있으면
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, dare_id, challenger_subject_id),
  CONSTRAINT lovetree_v5_dare_attempts_result_len CHECK (char_length(result) BETWEEN 1 AND 60)
);
CREATE INDEX IF NOT EXISTS lovetree_v5_dare_attempts_challenger_idx
  ON lovetree_v5_dare_attempts (product_id, challenger_subject_id, created_at DESC);
COMMENT ON TABLE lovetree_v5_dare_attempts IS
  'LoveTree 5 dare completions (#2884). One row per dare and challenger (my-news dare source).';
```

되돌리기 초안:

```sql
-- 되돌리기 초안 — 시도 표를 먼저, 도전 표를 나중에 지운다(이름에 외래 키는 없지만 순서를 지킨다).
SELECT count(*) AS 도전행 FROM lovetree_v5_dares;
SELECT count(*) AS 도전시도행 FROM lovetree_v5_dare_attempts;
DROP TABLE IF EXISTS lovetree_v5_dare_attempts;
DROP TABLE IF EXISTS lovetree_v5_dares;
SELECT 1 FROM information_schema.tables
 WHERE table_schema = 'public' AND table_name IN ('lovetree_v5_dares', 'lovetree_v5_dare_attempts');  -- 0행이어야 한다
```

- 시도는 (도전, 사람)마다 한 줄이고 다시 하면 `result`·`score`·`updated_at` 만 바꾼다 — 샘플 층의 "같은 사람의 같은 도전은 알림 하나" 규칙과 같다. 내 소식 `dare` 줄의 하루 묶음 키가 `(날짜, dare→share, 사람)` 이므로 같은 도전을 여러 번 해도 줄은 하나다.
- **보관**: 도전은 그 공유가 살아 있는 동안 유효(최대 180일). 공유를 거두거나 트리를 비공개·숨김으로 바꾸면 읽기가 404가 된다(표는 남고 읽기에서 거른다). `revoked_at` 이 90일 지난 도전과 그 시도는 15분 타이머가 지운다. 시도는 180일 지나면 지운다.
- **계정 탈퇴**: `{ table: 'lovetree_v5_dares', where: 'subject_id = $2' }`, `{ table: 'lovetree_v5_dare_attempts', where: 'challenger_subject_id = $2 OR dare_id IN (SELECT dare_id FROM lovetree_v5_dares WHERE product_id = $1 AND subject_id = $2)' }` 두 줄을 더한다.
- **내 소식 `dare` 원천** (`server/db/my-news-postgres.js` `NEWS_SOURCES` 에 한 갈래 추가, `NEWS_FILTER_BASE` 는 그대로):

```sql
  UNION ALL
  SELECT d.share_id, a.challenger_subject_id AS actor, 'dare'::text AS kind, 'tree'::text AS target_kind,
         ''::text AS moment_id, NULL::text AS body, a.created_at,
         EXISTS (SELECT 1 FROM lovetree_product_roles ar
                  WHERE ar.product_id = a.product_id AND ar.subject_id = a.challenger_subject_id
                    AND ar.role = 'ai_customer') AS is_ai,
         NULL::text AS reply_to
    FROM lovetree_v5_dare_attempts a
    JOIN lovetree_v5_dares d ON d.product_id = a.product_id AND d.dare_id = a.dare_id
   WHERE a.product_id = $1 AND d.revoked_at IS NULL
```

### 3.3 ③ `lovetree_v5_rooms` — 둘이서 방 하나(차례 포함)

차례는 최대 6개라 방 한 줄 안 `turns jsonb` 로 둔다(표를 나누지 않는다 — 한 번에 읽고, 조건부 `UPDATE` 한 문장으로 차례를 넘긴다).

```sql
-- #2884 ③단계 초안 — 적용하지 않았다.
CREATE TABLE IF NOT EXISTS lovetree_v5_rooms (
  product_id text NOT NULL,
  room_id text NOT NULL,              -- 무작위 16자, [A-Za-z0-9_-]{16,32}
  game_id text NOT NULL,              -- 1판 방 놀이: duo · duel · talk (2판에서 늘 수 있다)
  game_version integer NOT NULL DEFAULT 1,
  host_subject_id text NOT NULL,      -- 방을 연 사람(계정 키)
  guest_subject_id text,              -- 들어온 사람(계정 키). NULL = 아직 혼자
  rev integer NOT NULL DEFAULT 0,     -- 넘어간 차례 수(0..6). 낙관적 잠금 값
  done boolean NOT NULL DEFAULT false,
  turns jsonb NOT NULL DEFAULT '[]'::jsonb,  -- [{item?: 순간, label, end?}] 최대 6
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,    -- 만든 때 + 24시간
  PRIMARY KEY (product_id, room_id),
  CONSTRAINT lovetree_v5_rooms_seat CHECK (guest_subject_id IS NULL OR guest_subject_id <> host_subject_id),
  CONSTRAINT lovetree_v5_rooms_rev CHECK (rev BETWEEN 0 AND 6),
  CONSTRAINT lovetree_v5_rooms_game CHECK (game_id ~ '^[a-z0-9-]{1,24}$' AND game_version BETWEEN 1 AND 999),
  CONSTRAINT lovetree_v5_rooms_turns_shape CHECK (
    jsonb_typeof(turns) = 'array' AND jsonb_array_length(turns) <= 6 AND length(turns::text) <= 8000),
  CONSTRAINT lovetree_v5_rooms_done_shape CHECK (done = false OR jsonb_array_length(turns) BETWEEN 1 AND 6)
);
CREATE INDEX IF NOT EXISTS lovetree_v5_rooms_host_idx ON lovetree_v5_rooms (product_id, host_subject_id, created_at DESC);
CREATE INDEX IF NOT EXISTS lovetree_v5_rooms_guest_idx ON lovetree_v5_rooms (product_id, guest_subject_id) WHERE guest_subject_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS lovetree_v5_rooms_expiry_idx ON lovetree_v5_rooms (expires_at);
COMMENT ON TABLE lovetree_v5_rooms IS
  'LoveTree 5 two-player rooms (#2884). Invite-link only; expires 24h after creation.';
```

- 차례 넘기기(한 문장, 동시에 눌러도 하나만 성공):

```sql
UPDATE lovetree_v5_rooms
   SET turns = turns || $4::jsonb, rev = rev + 1,
       done = ($5::boolean OR rev + 1 >= 6), updated_at = now()
 WHERE product_id = $1 AND room_id = $2 AND rev = $3 AND done = false
 RETURNING rev, turns, done, host_subject_id, guest_subject_id, expires_at;
```

  0행이면 409(`room_rev_conflict`) — 화면은 지금 상태를 다시 읽어 맞춘다.
- **만료·정리**: `expires_at = 만든 때 + 24시간`(차례를 넘겨도 늘리지 않는다 — 단순함 우선, 필요하면 결정 7). 15분 타이머가 `expires_at < now()` 인 줄을 지운다. 읽을 때도 `expires_at <= now()` 면 404(`room_expired`)다.
- **계정 탈퇴**: `{ table: 'lovetree_v5_rooms', where: 'host_subject_id = $2 OR guest_subject_id = $2' }`.
- 되돌리기: `SELECT count(*)` → `DROP TABLE IF EXISTS lovetree_v5_rooms;` → `information_schema.tables` 0행 확인(3.1 과 같은 문단 모양).
- 지금 표본 방 모델(`sample-api.js` `room()`)과의 차이: 손님 번호(`visitor` UUID) 대신 **로그인 계정 키**를 쓴다(결정 7). `role`(0=호스트, 1=게스트)은 저장하지 않고 `host/guest` 비교로 계산한다. `paired` 는 `guest_subject_id IS NOT NULL`.

---

## 4. API 초안

공통: 응답은 JSON(`cache-control: no-store`), 오류는 기존 모양 `{error:{code,message}}`. 인증은 기존 `guardedAuthenticate`(탈퇴 계정·이용 정지 계정 쓰기 차단)를 그대로 쓴다. 요청 횟수 제한은 `server/rate-limit.js` `REQUEST_RATE_LIMITS` 에 새 항목으로 넣는다. 새 경로는 `server/route-handler.mjs` 와 `functions/_lib/proxy.js` `ALLOWED`(메서드까지) 두 곳에 함께 넣는다.

### 4.1 ① 혼자 놀이 기록 (바로 구현 가능)

| 메서드 · 경로 | 권한 | 요청 | 응답 | 오류 | 횟수 제한 |
| --- | --- | --- | --- | --- | --- |
| `POST /api/v5/plays` | 로그인 | 본문 아래 | 201 `{play:{…}}` (같은 `clientKey` 다시 보내면 200 같은 줄) | 400 `invalid_play` · 401 · 403 `member_write_restricted` · 429 | `v5PlaySave` 계정 10회/10초, 30회/분 |
| `GET /api/v5/plays` | 로그인 | query `treeId`(선택) · `limit`(기본 20, 최대 50) | 200 `{plays:[…]}` 최신순 · `treeId` 주면 그 트리 것(0~1줄) | 401 · 429 | `v5PlayRead` 계정 120회/분 |

`POST /api/v5/plays` 본문:

```json
{
  "clientKey": "c1f0a9e2-7d1c-4b0e-9a44-2f6f0f3d5a10",
  "treeId": "AbCdEf1234",
  "game": "stop",
  "version": 1,
  "mode": "중계",
  "result": "0.4초 차이",
  "score": null,
  "big": null,
  "custom": false,
  "turns": [{"at": 0, "choice": "0:14.2"}]
}
```

- `clientKey` 필수(1~64자) — 화면이 한 번용으로 만든다. 같은 사람이 같은 열쇠로 다시 보내면 새 줄을 만들지 않고 처음 줄을 그대로 돌려준다(재전송 안전).
- `treeId` 선택(≤80자). 결과를 트리로 심은 뒤(`PATCH /api/workspace` 가 성공해 트리 번호가 나온 뒤) 그 번호를 보낸다. 서버는 트리 존재를 따로 확인하지 않는다 — 이 줄은 주인만 읽으므로 남에게 새지 않고, 없는 트리 번호를 보내도 자기 기록에만 남는다. 트리를 지우면 `onCommit` 훅이 그 `tree_id` 의 줄을 지운다.
- `game` 필수 — 1판 22판(1.2 표에서 방 전용 3판을 뺀 것) 목록에 있어야 한다. 2판에서 늘면 서버 상수와 시험만 고친다.
- `result` 필수 — 제어문자·보이지 않는 글자를 걷어내고(샘플 층 `tidy` 와 같은 규칙) 60자로 자른다. 비면 400.
- `score`·`big` — 정수 또는 null(`big` 0~99).
- `turns` — 최대 60개. 차례마다 `at`(0~99 정수), `choice`(≤60자), `correct`(참/거짓/null), `note`(≤44자), `label`(≤20자)만 남기고 나머지 칸은 버린다. 전체가 8,000자를 넘거나 배열이 아니면 400.
- 응답 모양(한 줄): `{playId, treeId, game, version, mode, result, score, big, custom, turns, createdAt}`.

**바꾸는 파일(① 구현 PR)**

| 자리 | 일 |
| --- | --- |
| `server/db/migrations/v5-plays-<yymmdd>.sql` · `server/db/rollbacks/v5-plays-<yymmdd>-rollback.sql` · `server/db/schema.sql` | 3.1 의 표·색인·주석(재실행 안전) |
| `server/db/account-postgres.js` | `ACCOUNT_USER_TABLES` 에 `lovetree_v5_plays` 한 줄 |
| `server/db/v5-plays-postgres.js` | `save`(중복 `client_key` 면 기존 줄 반환)·`list`·`pruneUnplanted`·`deleteForTrees` |
| `server/v5-play-service.js` · `server/v5-play-handler.js` | 검사·다듬기·상한(안 심은 줄 100)·주인 격리. 핸들러는 `my-news-service.js` 의 `createMyNewsHandler` 와 같은 모양(모르는 경로는 null) |
| `server/testing/memory-v5-play-repo.js` | 메모리 저장소(로컬 시험용, PostgreSQL 시험은 CI 몫) |
| `server/route-handler.mjs` | `if (p === '/api/v5/plays') return 'v5Play';` |
| `functions/_lib/proxy.js` | `ALLOWED` 에 `/api/v5/plays` GET·POST (`ALLOWED_PATHS` 검사 시험도 함께) |
| `server/index.js` | 저장소·서비스·핸들러 배선, 15분 타이머에 `playService.prune()`, `onCommit({subjectId, changedTreeIds})` 에서 지운 트리의 놀이 줄 삭제(번역 정리와 같은 자리) |
| `server/rate-limit.js` | `v5PlaySave`·`v5PlayRead` 두 항목 |
| `public/v5/server-api.js` · `public/v5/sample-api.js` | `plays({treeId,limit})`·`savePlay(play)` 두 메서드. 서버가 없으면 샘플 층이 `lt5.sample.db` 의 `plays` 칸에 같은 규칙으로 쓴다 |
| `public/v5/arcade.js` · `store.js` · `connect.js` | `finish()` 는 지금처럼 `Store.setResult` → 심을 때 `plantResult()` 가 트리 저장 **뒤에** `account.savePlay({...play, treeId})`. 저장이 실패해도 심기는 성공 유지 — 못 보낸 판은 `lt72.pendingPlay` 한 칸에 두고 다음에 다시 보낸다(같은 `clientKey`) |
| `public/v5/tree.js` | 트리를 열 때 `tree.play` 가 없으면 `account.plays({treeId})` 로 읽어 붙인다 — 다른 기기에서도 결과 문장과 "이 놀이 다시 하기"가 보인다 |

### 4.2 ② 도전 링크 (결정할 것 위주)

| 메서드 · 경로 | 권한 | 요청 | 응답 | 오류 | 횟수 제한 |
| --- | --- | --- | --- | --- | --- |
| `POST /api/v5/dares` | 로그인 | `{shareId, game, version?, result, score?}` | 201 `{dare:{dareId, shareId, game, version, result, score, createdAt}}` (같은 공유에 살아 있는 도전이 있으면 그 줄) | 400 · 401 · 403 · 404 `share_not_found` · 429 | `v5DareCreate` 계정 5회/10초, 20회/분 |
| `GET /api/v5/dares/:dareId` | 공개 읽기(로그인 선택) | — | 200 `{dare:{…, owner:{handle, ai}, shareId}, mine?:{done, result, score}, ownerView?:{challengers:[{handle, ai, result, score, at}]}}` | 404 `dare_not_found` | `v5DareRead` 계정 30회/10초·120회/분, IP 같은 값 |
| `POST /api/v5/dares/:dareId/done` | 로그인 | `{result, score?, clientKey}` | 201 `{attempt:{result, score, at}, ownerResult:{result, score, handle}}` (다시 하면 덮어씀) | 400 `dare_self` · 403 · 404 · 429 | `v5DareDone` 계정 10회/분 |
| `DELETE /api/v5/dares/:dareId` | 주인 | — | 204 (`revoked_at=now()`) | 404 | 위와 같음 |

- 도전 만들기의 확인: `shareId` 가 **내** 공유 행이고 활성이며, 그 트리가 공개(`lovetree_tree_visibility` `public`)여야 한다(없으면 404). 보내는 방법은 화면이 기존 길로 먼저 공유를 만든다(`/api/trees/:id/visibility` → `/api/shares/preview` → `POST /api/shares`, 즉 지금 `server-api.js open()` 이 쓰는 길에서 발견 켜기를 뺀 것). 구현 PR에서 한 번에 부르는 새 경로(`POST /api/v5/dares {treeId, …}`)로 묶을지 정한다 — 첫 판은 기존 공유 길을 그대로 쓰는 쪽이 바뀌는 코드가 적다.
- 도전 페이지는 `GET /api/v5/dares/:dareId` 로 놀이 요약·주인 결과를 받고, 순간 목록은 기존 `GET /api/public/shares/:shareId` 로 받는다(새 공개 읽기를 만들지 않는다). 두 길 모두 같은 공개·차단 규칙(`social-visibility-sql.js`)이 걸려, 공유를 거두거나 숨기거나 차단하면 404가 된다.
- `GET /api/v5/dares/:dareId` 응답에는 핸들과 `ai` 참/거짓만 있다. 도전을 끝낸 사람 목록(`challengers`)은 **주인에게만** 내려준다. 응답 키 허용 목록 시험으로 `subject_id`·이메일·별명이 새지 않게 고정한다.
- 도전 완료는 (도전, 사람) 한 줄을 덮어쓴다(시도 표 기본 키). 알림은 3.2 의 내 소식 원천이 하루 단위로 묶는다.
- 도전한 사람의 놀이 기록(①)에 `dare_id` 를 남기려면 ② 마이그레이션에 `ALTER TABLE lovetree_v5_plays ADD COLUMN IF NOT EXISTS dare_id text;` 를 더한다(되돌리기는 `DROP COLUMN IF EXISTS dare_id`). `GET /api/v5/plays` 응답의 `play` 에 `dareId` 와 그 도전의 `result`(=`versus` · 주인 핸들)를 붙여 다른 기기에서도 "친구 X / 나 Y"가 보이게 한다.
- 내 소식 알림 종은 v5 연결층의 알림 읽기(`server-api.js` 의 `news` 가 지금 빈 목록)를 `/api/community/my-news` 에 잇는 일(별도 작업)이 함께 가야 화면에 보인다. 그 전에도 도전 페이지(`ownerView`)에서 누가 끝냈는지 볼 수 있다.
- 신고·차단은 기존 공유 경로(`POST /api/community/shares/:shareId/report`, `…/block`)를 쓴다 — 새 신고 표를 만들지 않는다.

### 4.3 ③ 둘이서 방 (결정할 것 위주)

| 메서드 · 경로 | 권한 | 요청 | 응답 | 오류 | 횟수 제한 |
| --- | --- | --- | --- | --- | --- |
| `POST /api/v5/rooms` | 로그인 | `{game}` (방 놀이 3종) | 201 `{room:{…}}` 아래 모양, `role:0` | 400 `invalid_game` · 403 · 429 | `v5RoomWrite` 계정 10회/분(계정당 살아 있는 방 20) |
| `POST /api/v5/rooms/:roomId/join` | 로그인 | — | 200 `{room:{…}}`(빈 게스트 자리를 내가 앉는다 · 이미 내 자리면 그대로) | 404 `room_not_found`(다른 사람이 이미 찼거나 차단·만료) | 위와 같음 |
| `GET /api/v5/rooms/:roomId` | 좌석 두 사람 | query `rev`(선택) · `wait`(1~20초, 선택) | 200 `{room:{…}}` · `rev` 가 같으면 `wait` 만료까지 기다렸다가 204 | 404 `room_not_found` · 404 `room_expired` | `v5RoomRead` 계정 120회/분 |
| `POST /api/v5/rooms/:roomId/turn` | 좌석 두 사람 | `{rev, turn:{item?, label?, end?}}` | 200 `{room:{…}}` | 409 `room_rev_conflict` · 409 `room_done` · 403 `room_not_your_turn` · 400 `invalid_turn` | `v5RoomTurn` 계정 30회/10초, 120회/분 |
| `DELETE /api/v5/rooms/:roomId` | 좌석 두 사람 | — | 204(`done=true`, 상대는 다음 조회에서 안다) | 404 | 위와 같음 |

방 상태 모양(응답 `room`):

```json
{"roomId":"r3Fk9…","game":"duel","version":1,"rev":2,"role":1,"paired":true,"done":false,
 "turns":[{"item":{"id":"dQw4w9WgXcQ","start":3,"hit":4.5,"end":9,"whole":false,"note":"한마디","memo":"","shape":"하트","vertical":false,"videoTitle":"영상 제목"},"label":"받고 하나 더"}],
 "expiresAt":"2026-12-19T12:00:00.000Z"}
```

- 차례 규칙은 샘플 층(`sample-api.js room()`)과 같다: `rev` 가 지금 값과 같아야 하고, `rev % 2 === role` 인 사람만 보내며, 차례마다 `item`(순간 하나, 정리 규칙은 샘플 `cleanMoment` — 영상 11자, `0 ≤ start ≤ hit`, `end ≤ 360000`, 글 다듬기) 또는 `end:true`(rev 1 이상일 때만) 하나를 보낸다. 6번째 차례나 `end` 뒤에 `done=true`.
- `role`: 호스트 0, 게스트 1(저장하지 않고 계정 키 비교로 계산). `paired`: guest 자리가 찼는지.
- 좌석이 아닌 사람은 있는지조차 알려주지 않고 404다. 서로 차단 관계면 입장(join)·조회(폴링)가 404다.
- 긴 폴링(`wait`): 핸들러가 최대 20초 기다리는 promise 를 반환한다 — 지금 서버 요청 기한 30초와 프록시 기한 35초 안에서 **평범한 JSON 응답**으로 끝난다(프록시·서버 기한 코드는 바꾸지 않는다. 필요하면 `request-timeouts.js` 에 `SERVER_ROOM_WAIT_TIMEOUT_MS = 20_000` 상수만 더해 시험이 지키게 한다).
  - 흐름: `rev` 를 주면 지금 상태를 먼저 읽어 다르면 즉시 응답. 같으면 프로세스 메모리 `Map<roomId, Set<기다리는 응답>>` 에 담고, 턴 쓰기·참여·닫기가 커밋된 뒤 같은 방의 기다리는 응답을 깨운다. 20초가 지나면 204. 연결이 끊기면 요청의 `aborted`/`close` 에서 자기를 뺀다.
  - 이 서버는 지금 컴2에서 프로세스 하나로 돈다(`lovetree-api.service` — `Type=simple` 에 `server/index.js` 하나). 나중에 여러 대가 되면 메모리 깨우기가 닿지 않지만, 기다림은 20초 뒤 끝나고 다음 요청이 DB 에서 다시 읽으므로 **정확성은 유지**되고 반응만 최대 20초 늦다(그때는 대기 시간을 5초로 줄이거나 짧은 폴링으로 돌린다).
- 방 상대 차단: `POST /api/community/me/blocks/:handle`(기존 `lovetree_community_blocks` 표에 한 줄, 공개 아이디로 상대를 찾는다)을 ③에 더한다(결정 9).

---

## 5. 둘이서 방 실시간 방식 비교 (지금 서버: Node 한 프로세스, 컴2)

가정: 방 하나에 두 사람, 화면이 보일 때만(`document.hidden` 이면 멈춤). 요청 수는 한 사람이 계속 화면을 보고 있을 때.

| 방식 | 방 1개 요청 수(두 사람) | 끊김·재연결 | 구현 크기 | 지금 배포 구조(서버 30초·프록시 35초·JSON 응답 모델)에 맞나 | 비용 |
| --- | --- | --- | --- | --- | --- |
| **짧은 폴링** (지금 코드 0.9초 → 1.5초 권장) | 1.5초: 80회/분(시간 4,800) · 0.9초: 133회/분(시간 8,000) | 요청 하나하나가 독립이라 끊겨도 다음 요청이 그대로 | 가장 작음 — 샘플 방 코드(`two()`)에서 저장만 서버로 옮긴다 | 예 | 요청 수에 비례. 방 여러 개가 길게 돌면 Pages Functions 호출 한도(무료 하루 약 10만 회 수준)에 먼저 닿는다. 요청마다 횟수 제한 표(`lovetree_rate_limits`) 쓰기 1회 + 방 조회 1회 |
| **긴 폴링** (`wait=20`) | 6회/분(시간 360) — 짧은 폴링의 약 1/22 | 20초마다 다시 건다. 기한(20초 < 서버 30초 < 프록시 35초) 안이라 504 없이 정상 204 | 중간 — 방마다 기다리는 요청을 담는 Map, 턴 쓰기 뒤 깨우기, 연결 끊김 정리 | 예 — 평범한 JSON 응답 그대로 | 적음. 대기 중에는 DB 를 쓰지 않는다(요청당 조회 1회) |
| SSE (`text/event-stream`) | 연결 1개 | 브라우저 `EventSource` 가 자동 재연결 | 큼 — 프록시가 응답을 끝까지 읽어 크기·기한을 검사하는 모델(`proxy.js` `readWithDeadline`)이라 스트림을 그대로 흘리려면 프록시·기한(35초)·상한을 새로 만들어야 하고, `createNodeHandler` 도 응답을 한 번에 쓰는 모델이라 스트리밍 경로를 따로 만들어야 한다 | 아니다(개조 필요) | 중간 |
| WebSocket | 연결 1개(양방향) | 직접 재연결 구현 | 가장 큼 — Pages Functions HTTP 프록시로 업그레이드를 넘기는 길이 없고, 인증·프록시 규칙·ws 라이브러리·터널 설정이 새로 필요 | 아니다 | 가장 큼 + 새 인프라 |

**추천: 긴 폴링(20초 대기).**

1. 지금 서버 요청 기한(30초)과 Pages 프록시 기한(35초) 안에 손대지 않고 들어간다 — 핸들러가 promise 를 반환하는 지금 모델 그대로다.
2. 짧은 폴링보다 요청·DB 왕복·Pages Functions 호출이 약 22분의 1(0.9초 폴링 기준 — 1.5초면 약 13분의 1)이고, 차례 변경은 0.9~1.5초 지연 없이 즉시 도착한다.
3. 늘어나는 코드는 짧은 폴링 대비 "방마다 기다리는 요청을 담아 두는 Map + 턴 쓰기 뒤 깨우기 + 연결이 끊기면 빼기" 세 가지뿐이다.
4. 나중에 서버를 여러 대로 늘려도 대기가 20초 뒤 끝나고 다시 걸면 되므로 정확성은 유지된다.

③ 단계 첫 판을 가장 작게 내고 싶으면 **짧은 폴링 1.5초**로 먼저 내고 긴 폴링으로 바꾸는 길도 있다 — API 모양(`GET /api/v5/rooms/:roomId?rev=N`)은 같고 `wait` 인자만 더하면 되므로 화면 코드는 그대로다(결정 6).

---

## 6. 개인정보 · 안전

| 걱정 | 설계 |
| --- | --- |
| 공개 아이디만 | 밖으로 나가는 사람 정보는 `owner.handle`·`challengers[].handle` 뿐(기존 `loadPublicHandles`·`handleRepo` 재사용). 실명·이메일·별명·내부 `subject_id` 는 응답에 넣지 않는다. 응답 키 허용 목록 시험으로 고정한다 |
| AI 명예회원 표시 | 소식 줄은 `aiCount`(기존 규칙 — `lovetree_product_roles` 의 `ai_customer`), 도전 페이지의 `owner.ai`·`challengers[].ai`, 방 좌석의 `ai` 도 같은 표로 판정한다. AI 고객도 놀이·도전을 할 수 있으므로 표시만 붙인다. 내 소식 AI 숨김 설정(`#2246` — ♡·담기·댓글)의 종류에는 `dare` 를 넣지 않는다(대안: 넣을지 결정) |
| 신고 | 도전 페이지는 기존 공개 링크 신고(`POST /api/community/shares/:shareId/report`)를 그대로 쓴다 — 도전이 공유 행을 재료로 쓰기 때문. 방은 2인 1회성이라 첫 판에서 신고 표를 새로 만들지 않는다(라벨·순간은 샘플 정리 규칙으로 다듬고, 상대 차단으로 거른다 — 방 신고는 나중) |
| 차단 | 도전: 기존 `POST /api/community/shares/:shareId/block` → 도전 페이지 404·소식 제외(`blockedPairSql`). 방: 좌석 상대와 차단 관계면 입장·조회 404. 방 상대는 공유가 없으므로 공개 아이디로 차단하는 길(`POST /api/community/me/blocks/:handle`, 기존 `lovetree_community_blocks` 표)을 ③에 더한다 |
| 제재 중 쓰기 | 새 핸들러는 모두 `guardedAuthenticate` 를 쓴다 — 탈퇴 계정·이용 정지 계정의 쓰기가 자동으로 403 `member_write_restricted` 가 된다. 반응·담기 같은 사회적 쓰기에 걸리는 `assertCanWrite` 는 도전 보내기·도전 완료·방 만들기·턴에 건다 |
| 방 만료·정리 | 만든 때 + 24시간(`expires_at`), 15분 타이머가 만료 줄을 지운다. 만료된 방은 읽기 404(`room_expired`). 방 번호는 추측 불가능한 무작위 16자(96비트) |
| 방 공개 범위 | 좌석 두 사람만 읽는다 — 세 번째 사람은 404(있는지조차 알려주지 않는다). 방 목록·검색은 없다 |
| 도전 공개 범위 | 도전은 링크를 가진 사람만 읽고, 재료인 공유가 비공개·숨김·정지·거둠이면 404. 도전을 만들면 그 트리에 **공개 링크**가 생긴다(링크 공개, 둘러보기 소개는 안 켬) — 대표 결정 필요(결정 3) |
| 글 길이 | result ≤60, note ≤44, label ≤20, turns ≤60, 방 차례 ≤6, turns jsonb ≤8,000자 — 저장 전에 제어문자를 걷어내고 다듬는다 |
| 남는 개인 자료 | 계정 키(내부)와 무작위 번호 외에 새 개인 자료가 없다. 놀이 기록은 주인만 읽고, 도전·방 응답에는 계정 키가 없다 |

---

## 7. 시험 계획 · 운영 반영 순서 · 대표 승인 항목

### 7.1 시험 (이슈마다 새 시험 파일을 만들지 않고 같은 자리에 더한다)

| 시험 | 파일 | 무엇을 확인 |
| --- | --- | --- |
| 마이그레이션 | `tests/migrations-postgres.test.mjs` | `schema.sql` + migrations 순서대로 두 번 적용해도 같다(재실행 안전). 되돌리기 뒤 표가 없어지고 다시 적용하면 돌아온다. CHECK 위반(결과 60자 초과·차례 61개·게임 번호 모양)을 거절한다 |
| 계정 삭제 | `tests/account-delete-1915.test.mjs`(+`-postgres`) | 탈퇴 뒤 `lovetree_v5_plays`(①)·`lovetree_v5_dares`·`lovetree_v5_dare_attempts`(②)·`lovetree_v5_rooms`(③)가 0줄이고, 계정 삭제 표 목록(`ACCOUNT_USER_TABLES`)에 이름이 있다 |
| ① 서버 연결층 | `tests/v5-server-2840.test.mjs` | 로그인 없이 POST 401. 로그인 뒤 저장 → `GET ?treeId=` 로 같은 결과. 같은 `clientKey` 두 번 보내도 한 줄(다시 보내면 200). 다른 계정은 못 읽는다(빈 목록). result 60자 넘으면 잘림, turns 61개 400, 모르는 game 400, 없는 칸 형식 400. 트리 삭제 훅에서 그 트리의 놀이 줄이 지워진다(메모리 저장소) |
| ② | 같은 파일 | 도전 만들기 → 비로그인 GET 200(응답에 핸들·`ai` 만; `subject_id`·이메일 없음). 공유를 비공개·거둠·숨김·차단·정지로 만들면 404. 도전 완료 두 번 → 시도 한 줄·소식 한 줄. `my-news` 목록에 `kind:'dare'`·`aiCount`, 안 읽은 수 +1. 4.1 `renderMyNews` 가 이 줄을 그리지 않는다(이름표 없음 → 거름) |
| ③ | 같은 파일 | 두 세션(다른 vm 문맥)으로 방 만들기 → 참여 → 턴. `rev` 가 어긋나면 409, 차례 아닌 사람 403, 6턴에 `done`, 세 번째 사람 404, 긴 폴링(`wait`)이 턴 쓰기 직후 약 1초 안에 응답하고 변경이 없으면 204. 만료된 방 404·정리 |
| 프록시·분기 | `tests/server-route-handler-1047.test.mjs` | 새 `/api/v5/...` 경로가 `handlerForPath` 와 `ALLOWED_PATHS` 양쪽에 있고 메서드가 맞다 |
| 화면 | CI 화면 잡에서 1회(로컬은 바꾼 화면 시험만 1번) | ①: 끝난 판 저장 → 다른 기기(빈 localStorage)에서 트리를 열면 결과 문장과 "이 놀이 다시 하기"가 보인다. 겹침 0·글자 12px 이상·누름 영역 44px·`undefined` 없음 — 숫자 판정 |
| 부하 | ③ 구현 PR에서 같은 조건 전후 비교 | 긴 폴링 `wait` 20초 대기 중 DB 질의 0회(요청당 1회), 쉬는 방 1개 요청 6회/분. 짧은 폴링이면 80~133회/분 |

`npm test` 는 크롬 화면 시험을 돌리지 않는다(`tests/helpers/no-browser.mjs`). PostgreSQL 시험은 `LOVETREE_TEST_DATABASE_URL` 이 없으면 건너뛰고 CI 필수 검사가 돈다.

### 7.2 운영 반영 순서

1. 이 설계안 PR → 대표가 아래 "대표가 정할 것"을 정한다(표·보관·공개 범위·실시간 수단).
2. **① 구현 PR** (`Refs #2884`): migration + 되돌리기 + `schema.sql` + `ACCOUNT_USER_TABLES` + 서버(repo·service·handler·`route-handler.mjs`·`index.js`·`rate-limit.js`) + 프록시 `ALLOWED` + `/v5/` 화면 + 시험. CI 초록을 확인하고 보고한다(병합은 지시가 있을 때만).
3. 병합되면 운영 자동 배포는 `needs_manual_migration` 에서 **멈춘다(정상)**. 대표 승인 → CTO가 `AUTODEPLOY.md` 흐름대로: 상태 확인 → 표 없음 확인 → migration 파일을 컴2로 옮겨 `md5sum` 확인 → `psql -v ON_ERROR_STOP=1 -c "SET ROLE lovetree_owner;" -f` 적용 → 열·소유자 확인 → `AUTODEPLOY_ACCEPT_MIGRATIONS=<sha> run` 1회 → 상태 확인.
4. 운영 반영 뒤 시험 계정(01~05)으로 `https://lovetree-4-0.pages.dev/v5/` 에서 확인(개발 기간 주소 규칙). 4.1 화면에 영향이 없다(표를 읽지 않는다·응답 칸이 그대로)를 같은 절차로 확인한다.
5. ② 구현 PR → 같은 절차(새 표 2개). ③ 구현 PR → 같은 절차(새 표 1개).
6. 2판(놀이 목록·상자·친구 '또리')이 들어오면 바뀐 놀이 번호만 서버 상수·시험·화면 문구에 더한다 — 표·마이그레이션은 다시 만들지 않는다.

### 7.3 대표가 정할 것 (새 표마다 승인)

| # | 정할 것 | 제안 | 다른 선택 |
| --- | --- | --- | --- |
| 1 | ① 새 표 `lovetree_v5_plays` (놀이 기록 한 판) | 승인 | 표 없이 기기 저장만 유지 |
| 2 | ① 보관: 안 심은 판 30일 · 계정당 안 심은 줄 100개 | 승인 | 숫자 조정 / 안 심은 판은 저장하지 않음 |
| 3 | ② 도전 보내기 = 그 놀이 트리를 **공개 링크**(링크 공개, 둘러보기 소개는 안 켬)로 만든다 | 승인 — 기존 공개 링크 규칙(공개 범위·숨김·정지·신고)을 그대로 쓴다 | 도전 전용 스냅샷을 따로 저장(새 공개 표면 + 신고·숨김 규칙을 새로 만듦) |
| 4 | ② 내 소식 `dare` 종류를 4.1 내 소식에도 흘릴지 | 흘리되 4.1 문구 한 줄(`news.kindDare`)만 더한다 — 안 읽은 수와 목록이 어긋나지 않게 | 4.1 화면은 그대로(그리지 않지만 안 읽은 수에는 든다) / 5 전용 소식 경로를 따로 |
| 5 | ② 새 표 둘 `lovetree_v5_dares`·`lovetree_v5_dare_attempts` (+ ① 표에 `dare_id` 칸) | 승인. 보관: 도전 180일(거둔 뒤 90일 정리), 시도 180일 | 거둔 도전을 즉시 지움 등 |
| 6 | ③ 실시간 수단 | **긴 폴링(20초 대기)** | 짧은 폴링 1.5초(가장 작음, 요청 약 22배) / SSE(프록시 개조) |
| 7 | ③ 새 표 `lovetree_v5_rooms` · 방 만료 24시간 · 방은 로그인한 두 계정만 | 승인(익명 손님 없음) | 익명 손님 허용(손님 번호를 따로 발급·보관) / 만료 시간 조정 |
| 8 | 5 전용 값(멈춤 지점·모양·메모·보기 모양)의 서버 저장 | 이번엔 안 묶는다 — 기기 저장 유지. 나중에 따로(아래 메모) | ①과 함께 표를 하나 더(`lovetree_v5_extras`) |
| 9 | ③ 방 상대 차단용 `POST /api/community/me/blocks/:handle` | 승인(기존 `lovetree_community_blocks` 표, 새 표 아님) | 방에서는 차단 없음(첫 판) |
| 10 | 운영 DB 적용 시점 | 각 단계 병합 뒤 대표 승인 → CTO 적용 | ①·②·③ 표를 모아 한 번에 적용 |

**5 전용 값 메모(결정 8)**: 지금 `lt5.extra.<subject>` 에 있는 `trees.<id>.moments.<momentKey>`(`start,hit,end,whole,out,shape,vertical,memo`)와 `looks`·`loose` 는 4.1 워크스페이스 트리에 칸이 없어(`validateState` 가 버린다) 기기 저장이다. 서버로 옮기려면 4.1 검증기를 건드리지 않고 5 전용 표(예: `lovetree_v5_extras (product_id, subject_id, doc jsonb, revision, updated_at)`)를 하나 더 두는 길이 있고, 크기(`looks` ≤120000자)·동기화 충돌(revision)·탈퇴 정리를 함께 설계해야 한다. 놀이 기록과 성격이 달라(화면 모양 설정) 이 설계에 묶지 않는 것을 권한다.

**2판에서 바뀌는 것**: 동생 1판 설명서 기준으로 4·5 장면(놀이 고르기·모습 고르기)과 놀이 상자 7개(일곱째 친구 '또리')가 2판에서 바뀐다. 이 설계의 표·API 모양은 놀이 번호를 고정하지 않으므로, 2판에서 놀이가 늘거나 이름이 바뀌면 서버 상수 목록·시험·화면 문구만 고친다. 방 놀이 3종(`duo`·`duel`·`talk`)이 바뀌면 ③의 `game_id` 상수와 화면만 바뀐다.
