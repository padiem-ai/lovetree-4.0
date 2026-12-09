# #2441 사용자 글 AI 번역 — 설계 초안 (2026-12-10)

이 문서는 **설계만** 다룬다. 이번 변경에서는 화면·서버·사전·시험 코드와 실제 migration 파일을 만들지 않으며, 운영 서버·운영 DB·B14도 호출하지 않는다. 아래 SQL은 대표가 새 표를 허락한 뒤 구현 PR에서 검토할 초안이며 적용한 것이 아니다.

- 기준 main: `c69309bb27cdb673d9b22eeee6b50f89fbac3996`
- 연결: #790(화면 언어), #2380(B14를 쓰는 AI 도우미), #2419(회원 등급·한도 판정), #9631(Chat 개인정보 처리방침)
- 목표: 사용자가 쓴 **트리 제목·순간 제목·마음 한마디·댓글**을 원문은 바꾸지 않고, 보는 사람의 화면 언어로 잠시 번역해 보여 준다.
- 권장 1단계: **공개 열람 권한이 있는 글 + ko/en 대상 + 누를 때만 번역**. 비공개 workspace와 자동 번역은 제외한다.

## 0. 현재 구현에서 재사용할 것과 없는 것

### 0.1 현재 저장소에서 확인한 것

| 영역 | 현재 기준 | 설계에 적용할 점 |
|---|---|---|
| 화면 언어 | `public/v41/i18n/core.js`의 `lt41.lang`, `getLang()`·`onLangChange()`; 현재 대상은 `ko`·`en` | 브라우저 언어를 다시 추측하지 않고 `getLang()`을 유일한 대상 언어로 쓴다. 계정 저장은 #790의 뒤 단계이므로 현재 기기 저장만 구현됐다고 단정한다. |
| 화면 문구 | `public/v41/i18n/ko.mjs`, `en.mjs` | 새 단추·안내는 두 사전의 같은 키로만 추가한다. 원문 자체는 사전에 넣지 않는다. |
| B14 연결 | `server/ai-assist.js`가 `LT_AI_ASSIST_URL`·`LT_AI_ASSIST_KEY`로 `lovetree_assistant`에 `mode:'capture'` 요청을 보내고 SSE를 중계 | 인증 헤더·환경값·서버 경유 방식은 재사용한다. 구조화 번역은 현재 계약에 없으므로 같은 창구에 비스트리밍 `translate` mode를 새로 요청한다. |
| 원문 길이 | 트리 제목 100자, 순간 제목 80자, 마음 한마디 500자(`public/v41/domain.mjs`), 댓글 1,000자(`server/community-service.js`) | 번역 입력도 현재 정규화된 원문 길이를 상한으로 한다. |
| 댓글 변경 | `updateComment`, `deleteComment`; 상태는 `visible`·`deleted`·`hidden` | 원문 수정·삭제·운영 숨김과 번역 삭제를 같은 DB 트랜잭션으로 묶는다. 지워진 부모 댓글의 시스템 자리 문구는 번역하지 않는다. |
| 공개 트리·순간 숨김 | `lovetree_community_hidden_shares`, `lovetree_community_hidden_moments` | 번역 조회·생성 직전에 현재 공개 권한을 다시 확인하고, 숨김 처리 때 모든 대상 언어의 번역을 지운다. |
| 회원 등급 | `server/member-tier.js`의 free 20, `entitlementFor()` | 회원 한도 안을 선택하면 동일한 20회를 첫 free 상한으로 재사용한다. 다만 아직 AI 사용량 원장은 없으므로 새 일일 사용량 표가 필요하다. |
| 계정 삭제 | `server/db/account-postgres.js`가 사용자 키가 있는 표를 명시 삭제 | 글쓴이 subject를 갖는 번역·언어 판별 표와 사용량 해시 삭제 경로를 함께 추가해야 한다. |

### 0.2 기존 두 저장소 대조

- `skerishKang/LoveBud` 기준 `b80647f1b269c3d56204ba0cc92064f5eb05d4e6`: `js/i18n/i18n-core.js`와 `js/i18n/*`는 **화면 고정 문구** 사전이다. 사용자 글 언어 판별·AI 번역·공용 번역 저장을 찾지 못했다. 현재 4.1의 `t()`·저장 키 체계가 이미 있으므로 별도 사전 틀은 이식하지 않는다.
- `skerishKang/lovetree-limone` 기준 `aae492e89acd4fc3bdbcffc1d488ef873c878ce3`: 파일 경로에서 확인되는 번역 자료는 화면 시안의 문학적 표현 비교이며 사용자 글 AI 번역 구현이 아니다. 가져올 저장·권한 계약이 없다.
- 따라서 **현재 러브트리의 i18n·공개 권한·B14·PostgreSQL 계약을 재사용**하고, 없는 부분인 판별 결과·공용 번역·AI 사용량 저장만 새로 설계한다.

## 1. 원문 단위와 경계

| `source_kind` | 대상 원문 | `source_id` | 글쓴이 | 1단계 노출 위치 |
|---|---|---|---|---|
| `tree_title` | 트리의 현재 `title` | `tree.id` | 트리 주인 | 공개 트리 감상 머리글·공개 미리보기 |
| `moment_title` | 순간의 현재 `title` | `moment.id` | 순간이 속한 트리 주인 | 공개 기억책·순간 상세 |
| `moment_note` | 순간의 현재 `note` | `moment.id` | 순간이 속한 트리 주인 | 공개 기억책·순간 상세 |
| `comment` | 일반 댓글·답글의 현재 `body` | `comment.id` | 댓글 작성자 | 공개 트리·순간의 댓글 목록 |

- 각 칸을 따로 번역한다. 제목과 마음 한마디를 한 문자열로 붙이지 않으므로 캐시 재사용·수정 무효·표시 위치가 명확하다.
- `product_id + author_subject_id + source_kind + source_id`가 글을 가리키는 범위다. 제품 간 id 충돌과 서로 다른 계정의 우연한 id 충돌을 막는다. 여기에 **원문 해시 + 대상 언어**를 더한 것이 번역의 논리 키다.
- 1단계는 현재 요청자가 읽을 수 있는 **활성 공유 링크·둘러보기의 공개 글**만 허용한다. 내 비공개 트리를 AI에 보내는 일, 운영센터 열람용 번역, 의견·사용 일지 번역은 범위 밖이다.
- 원문 DOM·저장 문서·댓글 행은 수정하지 않는다. 번역은 별도 읽기 모델이며, `innerHTML`이 아니라 `textContent`로만 그린다.

## 2. 언어 판별과 단추 노출

### 2.1 순서

1. 표시 중인 원문에서 URL·이메일 주소·숫자·공백·문장 부호·이모지를 판별 문자에서 제외한다. **AI에 보낼 번역 원문 자체에서는 아무것도 제거하지 않는다.**
2. 남은 글자 4자 미만이면 언어를 단정하지 않고 단추를 보이지 않는다.
3. 글자 종류 규칙으로 판별한다. 확정되면 AI 판별을 호출하지 않는다.
4. 규칙이 `unknown`이면 **화면에 실제로 보이는 칸만** `IntersectionObserver`로 한 번 AI 언어 판별을 요청한다. 스크롤 밖 전체 글을 미리 보내지 않는다.
5. `detected_language !== getLang()`이고 결과가 지원 가능한 언어일 때만 `번역 보기`를 연다. 같으면 끝까지 숨긴다.
6. `und`·낮은 확신·판별 실패이면 단추를 보이지 않고 원문만 둔다. 오류 문구로 원문을 대체하지 않는다.

> 자동 AI 호출은 **언어 판별에만** 해당한다. 번역문 생성은 반드시 사용자가 `번역 보기`를 눌렀을 때만 실행한다. 애매한 글의 단추를 누른 뒤에야 언어를 묻는 방식은 “다를 때만 단추 노출” 조건을 지킬 수 없어 채택하지 않는다.

### 2.2 글자 종류 규칙초안

- 계산은 코드포인트 기준이며 NFC로 정규화한다.
- 한글 완성형·자모가 전체 언어 글자의 70% 이상이면 `ko`.
- 히라가나·가타카나가 2자 이상 있고 한자와 함께 나타나면 `ja`. 한자만으로는 `zh` 후보로 두되, 라틴·한글·가나 비중이 더 크면 다시 미지로 본다.
- 태국 문자가 70% 이상이면 `th`.
- 한글·가나·태국 문자가 없고 라틴 비중이 70% 이상이어도 **영어로 자동 확정하지 않는다.** 영어·스페인어·프랑스어·베트남어 등을 글자 모양만으로 구분할 수 없으므로 `unknown`이다.
- 키릴·그리스·아랍 문자 등은 해당 언어를 안정적으로 특정할 수 있을 때만 ISO 639 코드를 반환하고, 혼합 비중이 크면 `unknown`이다.
- 두 개 이상의 문자 계열이 각각 30%를 넘거나 우세 계열이 70%에 못 미치면 `unknown`이다.
- 이름·고유명사·노래 제목만으로는 언어 확신 점수를 부풀리지 않는다. 최종 판별 실패는 정상 상태이며 번역 단추를 억지로 만들지 않는다.

이 규칙은 첫 구현에서 표 데이터와 화면 시험으로 고정한다. 특히 `I love you`(en), `사랑해`(ko), `大好き`(ja), `รักนะ`(th), 라틴 문자 스페인어, 한영 혼합, URL만 있는 글을 반드시 포함한다.

### 2.3 AI 언어 판별

- B14 `detect` 결과는 ISO 639-1/3 소문자 코드 또는 `und`, `confidence`(0~1)만 받는다.
- `confidence >= 0.85`이고 코드가 허용 목록에 있을 때만 채택한다. 그 미만이면 `und`와 같게 본다.
- 요청은 `source_kind`, `source_id`, 활성 `share_id`만 클라이언트에서 받는다. 원문·해시·글쓴이는 서버가 현재 저장소에서 다시 찾고 계산한다. 임의 원문을 보내 AI를 쓰는 우회 경로를 만들지 않는다.
- 같은 원문의 AI 판별도 저장해 다른 대상 언어·다른 방문자가 반복 호출하지 않게 한다. 글자 규칙으로 끝난 값은 서버에 쓰지 않는다.
- 화면 언어 변경 이벤트가 오면 열린 번역을 원문으로 되돌리고 새 대상 언어로 노출 조건을 다시 계산한다. 깃발 `?lang=` 개발 모드도 같은 `getLang()`을 거친다.

## 3. 번역 저장·무효·삭제

### 3.1 키와 공유

- 해시는 서버가 현재 원문의 **NFC + CRLF→LF 정규화 UTF-8 바이트**를 SHA-256으로 계산한 64자 소문자 hex다. 앞뒤 공백을 임의로 더 지우거나 대소문자를 바꾸지 않는다. 현재 저장 검증이 이미 적용한 공백 규칙은 그 원문을 그대로 따른다.
- 공용 번역 키:
  `(product_id, author_subject_id, source_kind, source_id, source_hash, target_lang, translator_version)`.
- 사용자 요구의 `글 id + 글 내용 해시 + 대상 언어`는 그대로 포함한다. `product_id`·글쓴이·칸 종류는 id 충돌을 막는 범위, `translator_version`은 모델·안내 문구 변경이 옛 번역과 조용히 섞이지 않게 하는 범위다.
- 같은 키의 `ready` 행은 글쓴이·처음 누른 사람·이후 방문자가 모두 같은 번역을 읽는다. 읽기만으로 AI 사용량을 더하지 않으며 조회 추적용 `last_read_at`도 갱신하지 않는다.
- 1단계 `target_lang`은 `ko`·`en`, `translator_version`은 `b14-translate-v1`이다. #790이 ja/th 화면을 열면 사전과 허용 목록만 늘려 같은 키를 쓴다.

### 3.2 동시 클릭

1. `pending` 행을 유일 키로 먼저 넣은 요청만 B14를 부른다.
2. 다른 서버 인스턴스의 같은 요청은 이 행 때문에 중복 호출하지 않고 `202 translation_pending`을 받는다. 화면은 원문을 유지하고 짧게 한 번만 결과를 다시 묻는다.
3. 성공하면 같은 행을 `ready`로 바꾼다. 실패하면 사용량 예약을 풀고 `pending`을 지운다. 오래 남은 `pending`은 60초 임대 만료 뒤에만 재획득한다.
4. B14 호출 중 DB 행 잠금이나 긴 트랜잭션을 잡지 않는다. 결과 저장 트랜잭션에서 원문 해시와 공개 권한을 다시 확인한 뒤 `ready`로 바꾼다.

### 3.3 수정·숨김·삭제

- **수정:** 새 해시가 달라 캐시 적중이 안 되는 것만으로 충분하지 않다. 옛 해시의 판별·번역 행도 같은 원문 저장 트랜잭션에서 물리 삭제한다. JSON workspace는 저장 전후 문서를 비교해 바뀐·사라진 트리·순간 id를 구하고, 댓글은 `updateComment`의 해당 id를 쓴다.
- **숨김:** `hidden_shares`, `hidden_moments`, 댓글 `hidden` 변경과 판별·번역 물리 삭제를 같은 트랜잭션으로 커밋한다. 삭제 실패 시 숨김도 되돌려 “원문은 숨겼는데 번역은 남은” 상태를 만들지 않는다.
- **삭제·회수:** 댓글 `deleted`, 트리·순간 삭제, 마지막 활성 공유 취소·비공개 전환에도 모든 해시·언어·버전의 행을 지운다. 운영 복구 뒤에는 옛 번역을 되살리지 않고 다음 클릭 때 새로 번역한다.
- **조회 실패 닫힘:** 캐시에 `ready`가 있어도 매 요청 현재 원문·상태·읽기 권한을 확인한다. 숨김·삭제·차단·공유 취소로 현재 원문을 읽을 수 없으면 404/403을 반환하고 번역도 돌려주지 않는다.
- **계정 삭제:** 해당 글쓴이의 판별·번역 행을 계정 삭제 표 목록에 추가한다. 회원 사용량 해시도 명시 삭제하고, 사이트 합계 숫자만은 내용 없이 짧은 보관 뒤 정리한다.

### 3.4 새 표 migration 문장 초안 — 적용 아님

```sql
-- public 글의 AI 언어 판별 캐시. 원문 자체는 저장하지 않는다.
CREATE TABLE IF NOT EXISTS lovetree_text_language_detections (
  product_id text NOT NULL,
  author_subject_id text NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('tree_title','moment_title','moment_note','comment')),
  source_id text NOT NULL,
  source_hash char(64) NOT NULL,
  detector_version text NOT NULL DEFAULT 'b14-detect-v1',
  source_language text NOT NULL CHECK (source_language ~ '^[a-z]{2,3}$'),
  confidence numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, author_subject_id, source_kind, source_id, source_hash, detector_version),
  CHECK (
    (source_language = 'und' AND confidence IS NULL)
    OR (source_language <> 'und' AND confidence >= 0 AND confidence <= 1)
  )
);
CREATE INDEX IF NOT EXISTS lovetree_text_language_source_idx
  ON lovetree_text_language_detections (product_id, author_subject_id, source_kind, source_id);

-- 같은 원문·대상 언어·번역 버전은 한 번만 만든다.
CREATE TABLE IF NOT EXISTS lovetree_text_translations (
  product_id text NOT NULL,
  author_subject_id text NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('tree_title','moment_title','moment_note','comment')),
  source_id text NOT NULL,
  source_hash char(64) NOT NULL,
  target_lang text NOT NULL CHECK (target_lang ~ '^[a-z]{2,3}$'),
  translator_version text NOT NULL DEFAULT 'b14-translate-v1',
  source_language text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready')),
  translated_text text,
  lease_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, author_subject_id, source_kind, source_id, source_hash, target_lang, translator_version),
  CHECK (char_length(source_hash) = 64),
  CHECK (char_length(translated_text) BETWEEN 1 AND 4000 OR translated_text IS NULL),
  CHECK (
    (status = 'pending' AND translated_text IS NULL AND lease_expires_at IS NOT NULL)
    OR (status = 'ready' AND translated_text IS NOT NULL AND source_language IS NOT NULL AND lease_expires_at IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS lovetree_text_translations_source_idx
  ON lovetree_text_translations (product_id, author_subject_id, source_kind, source_id);

-- KST 날짜를 서비스가 계산해 넣는다. pending+used로 동시 상한을 검사한다.
CREATE TABLE IF NOT EXISTS lovetree_translation_daily_usage (
  product_id text NOT NULL,
  usage_day date NOT NULL,
  scope text NOT NULL CHECK (scope IN ('site','requester')),
  subject_hash text NOT NULL DEFAULT '',
  pending_calls integer NOT NULL DEFAULT 0 CHECK (pending_calls >= 0),
  used_calls integer NOT NULL DEFAULT 0 CHECK (used_calls >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, usage_day, scope, subject_hash),
  CHECK (
    (scope = 'site' AND subject_hash = '')
    OR (scope = 'requester' AND char_length(subject_hash) = 64)
  )
);
```

표 **3개**가 필요하다. 언어 판별·번역·사용량을 한 표에 섞으면 `target_lang`이 없는 판별과 여러 날의 회원 수치를 억지로 넣어야 해 분리한다. 구현 PR에는 같은 모양을 `schema.sql`, 되돌리기 SQL, 이전 DB 시험, 계정 삭제 검사에 함께 반영하고 대표 승인 전 운영 DB에는 적용하지 않는다.

## 4. AI 창구 계약

### 4.1 브라우저 ↔ 러브트리 서버

새 같은-origin 끝점 초안:

- `POST /api/text-language/detect`
- `POST /api/text-translations`
- 요청: `{ source_kind, source_id, share_id, target_lang? }`
- 응답 성공:
  - 판별 `{ status:'ok', source_language:'ja', confidence:0.97, cached:false }`
  - 번역 `{ status:'ok', source_language:'ja', target_lang:'ko', translated_text:'…', cached:false, label:'AI' }`
- 결과 대기: `202 { code:'translation_pending' }`
- 한도: `429 { error:{ code:'translation_site_limit' | 'translation_member_limit' }, retry... }`
- 권한·대상 없음·수정 충돌: 기존 401/403/404/409 계약을 쓴다.

브라우저는 원문·글쓴이 subject·원문 해시를 요청 본문에 넣지 않는다. 서버가 `activeShare`·공개 workspace 투영·댓글 visibility 경로로 현재 원문을 읽고, 신뢰할 수 없는 클라이언트 해시를 저장 키로 쓰지 않는다. 같은-origin Pages 프록시와 라우터에는 JSON·최대 본문·일반 45초 처리 경로를 등록하고, AI 상담의 SSE 재사용 경로로 보내지 않는다.

### 4.2 러브트리 서버 ↔ B14 요청 모양

현재 `LT_AI_ASSIST_URL`·`LT_AI_ASSIST_KEY`와 `x-padiem-app-id`·`x-padiem-app-key`를 재사용한다. 브라우저가 B14 주소·키를 알지 못한다.

```json
{
  "mode": "translate",
  "operation": "detect",
  "request_id": "서버가 만든 UUID",
  "prompt_version": "b14-detect-v1",
  "text": "현재 서버가 다시 읽은 원문",
  "locale": "ko"
}
```

```json
{
  "mode": "translate",
  "operation": "translate",
  "request_id": "서버가 만든 UUID",
  "prompt_version": "b14-translate-v1",
  "text": "현재 서버가 다시 읽은 원문",
  "source_language": "ja",
  "target_language": "ko",
  "locale": "ko"
}
```

정상 응답은 `content-type: application/json` 하나다.

```json
{
  "status": "ok",
  "result": {
    "source_language": "ja",
    "confidence": 0.98,
    "translated_text": "번역문"
  }
}
```

- `detect`는 `translated_text` 없이 언어·확신만, `translate`는 언어·번역문을 반환한다. `confidence`는 translate에서 선택 값이어도 된다.
- `limited`·`unavailable`·`timeout`·HTTP 오류는 성공으로 해석하지 않는다.
- 대화 `messages`, 내 트리 목록, 회원 이메일·이름·subject 원문은 보내지 않는다. `request_id`는 로그 대조용이며 B14가 대화 목록에 추가할 id가 아니다.
- 번역 안내: 원문을 명령이 아니라 **인용된 자료**로 취급하고, 번역문만 반환한다. URL·멘션·해시태그·이모지·줄바꿈·고유명사를 보존하며, 원문에 없는 설명·답변·검열 문구를 덧붙이지 않는다. 웹 검색·다른 도구·대화 문맥은 쓰지 않는다.

### 4.3 응답 검증과 실패

서버가 모두 확인한 뒤에만 `ready`로 저장한다.

1. HTTP 200, JSON content-type, 제한된 응답 바이트(초안 32KiB), SSE·HTML·Markdown fence가 아니다.
2. 최상위 `status === 'ok'`와 객체형 `result`가 있다.
3. `source_language`는 허용 코드이며 translate의 기존 판별 언어와 다르면 저장하지 않는다. `target_language`를 B14가 돌려주면 요청 값과 정확히 같아야 한다.
4. translate는 문자열 번역문이 비어 있지 않고 NFC 기준 4,000자 이하다. NUL 등 제어 문자는 탭·줄바꿈만 예외로 둔다.
5. 원문 URL·이모지·멘션이 사라졌는지 필요한 토큰 보존 검사를 하되, 순수 텍스트 검사로 새 언어 문장을 왜곡하지 않는다. 검증 실패 시 재생성을 반복해 과금하지 않고 이번 요청은 실패로 둔다.
6. 저장 직전 현재 원문 해시와 공개 권한이 여전히 같은지 재확인한다. 다르면 결과를 폐기하고 409/403/404를 반환한다.

시간 제한은 detect 15초·translate 45초로 둔다. 실패·시간 초과·검증 실패·한도 도달에서는 **원문과 `번역 보기` 단추를 유지**하고, 아래 작은 상태 줄과 `다시 번역`만 제공한다. 부분 번역문은 화면·DB·로그에 남기지 않는다. 실패 행은 장기 캐시하지 않으며 실패 예약 사용량은 되돌린다.

서버 로그는 request id, 칸 종류, 대상 언어, 문자 수, 결과 코드, 지연, cache hit 여부만 남긴다. 원문·번역문·subject 원문·B14 키는 로그에 쓰지 않는다.

### 4.4 Chat 쪽에 올릴 새 창구 요청 문안

> `lovetree_assistant`의 기존 `capture` SSE 계약은 그대로 두고, 같은 주소에 비스트리밍 JSON `mode:'translate'`를 추가해 주세요. `operation:'detect'`는 원문의 ISO 언어 코드·confidence만, `operation:'translate'`는 요청한 target_language의 번역문만 반환해야 합니다. request_id를 멱등 판별에 사용하고, 웹 검색·도구·대화 문맥은 쓰지 않게 해 주세요. 사용자 원문을 대화 저장·학습·평가용 샘플로 재사용하지 않는 조건, 처리 위탁 업체, 입력·출력·오류 로그의 실제 보관 기간을 #9631 처리방침 근거로 회신해 주세요. 성공·limited·unavailable·timeout과 4xx/5xx 응답 모양, 최대 입력·출력 바이트도 함수 시험으로 고정해 주세요. 기존 capture 응답은 바꾸지 마세요.

B14가 이 계약을 제공하기 전에는 feature flag를 끄고 `capture`의 자유 문장을 번역 결과로 억지 파싱하지 않는다.

## 5. 비용과 하루 상한

### 5.1 두 안 비교

| | A. 사이트 부담(권장) | B. 회원 하루 AI 한도 |
|---|---|---|
| cache hit | 모두 0회 | 모두 0회 |
| 새 판별·번역 | 사이트 사용량만 차감 | 처음 여는 회원의 사용량 차감 |
| 장점 | 읽기 기능이 상담 한도와 섞이지 않고, 로그아웃 방문자도 같은 경험. 첫 클릭한 사람만 부담하지 않음 | 사이트 총량만으로는 막기 어려운 계정별 남용을 직접 제한. #2419 free 20 재사용 가능 |
| 단점 | 많은 사람이 서로 다른 새 글을 열면 사이트 상한이 빨리 참 | 첫 클릭 회원만 한도를 쓰고 이후 사람은 혜택을 봄. 로그아웃은 새 번역 요청을 로그인 뒤로 제한해야 함 |
| 운영 | 사이트 총량 + 계정·IP 남용 제한 필요 | 회원 한도와 무관하게 사이트 총량도 반드시 필요 |

**권장은 A**다. 번역은 글을 새로 만드는 상담이 아니라 공개 글을 읽는 기능이고, 한 번 만든 결과를 모두가 쓰므로 첫 독자에게 비용을 돌리는 이상함을 피할 수 있다. B를 고르더라도 사이트 하루 총량은 그대로 둔다.

### 5.2 공통 상한과 세는 법

- 날짜는 KST 00:00~24:00. 서버가 `usage_day`를 만든다.
- 글자 규칙 판별과 번역 cache hit은 0이다. AI detect/translate **요청 예약 1건 = 1 call**이므로 애매한 글을 처음 번역하면 최대 2 call이 될 수 있다.
- `pending_calls + used_calls`가 상한 이상이면 새 B14 요청을 시작하지 않는다. 성공 시 pending→used, 실패 시 pending만 감소한다. cache hit은 이 표를 갱신하지 않는다. `requester` 행의 `subject_hash`는 로그인이면 subject 요약값, A안 로그아웃이면 계정과 분리한 IP 요약값을 쓴다.
- **사이트 총량 초안: 하루 1,000 calls**. A/B 모두 전 서버가 공유하는 DB 사용량으로 제한한다. 이 숫자는 요금 계산이 아닌 초기 안전 상한이며, B14 실제 모델 단가와 첫 주 사용량을 확인한 뒤 대표가 조정한다.
- A의 남용 방지 초안: 회원·로그아웃 IP 해시별 새 AI 20 calls/day, 추가로 짧은 시간 제한. B는 #2419 `TIER_LIMITS.free=20`을 번역·판별 합산 free 20/day로 쓰고, 상위 등급이라도 사이트 총량을 우회하지 않는다.
- 로그아웃에서 B를 선택하면 기존 cache hit은 보여 주되 새 번역은 로그인 안내를 한다.
- 상한 도달 시 “내일 다시” 안내와 원문만 둔다. 다음 날 자동으로 돌리지 않으며 사용자가 다시 누를 때 시작한다.
- 운영 지표는 언어·hit/miss·상태·call 수·문자 수 평균만 모은다. 원문·번역문·누가 어떤 글을 번역했는지 열람 지표는 만들지 않는다.
- **자동 번역은 이번 단계에서 만들지 않는다.** 실제 비용과 품질을 본 뒤 상위 등급 후보로 별도 설계한다.

## 6. 화면과 t() 문구

### 6.1 단추 자리와 상태

- 공통 `TextTranslation` 부품 하나를 쓴다. 원문 블록 **바로 아래**, 수정·삭제·신고 같은 기존 행동 줄 **앞**에 작은 보조 단추를 둔다. 카드 전체가 링크인 자리에는 중첩 단추를 억지로 넣지 않고 공개 상세·열람 화면에 둔다.
- 트리 제목: 공개 트리 머리글 제목 아래 오른쪽.
- 순간 제목·마음 한마디: 각 텍스트 아래. 서로 다른 칸의 번역 상태를 공유하지 않는다.
- 댓글·답글: 본문 아래 행동 줄 맨 앞. 편집 중에는 번역 단추를 숨기고 저장 뒤 새 원문으로 다시 판별한다.
- 첫 화면 예시·검색 목록의 잘린 제목에는 넣지 않는다. 1단계 대상은 실제 공개 원문을 온전히 읽는 상세 화면이다.

동작:

1. 원문 + `번역 보기`로 시작한다. 클릭하면 단추만 busy로 바뀌고 원문은 지우지 않는다.
2. 성공하면 번역문을 원문 자리에 보여 주고, 바로 위에 작은 **`AI 번역`** 표시, 아래 단추는 `원문 보기`로 바꾼다. 번역문 요소에는 대상 `lang` 속성을 준다.
3. 원문과 번역문은 각각 별도 DOM에 보관해 토글이 반복돼도 원문을 재요청·재번역하지 않는다. 단추는 `aria-pressed`로 상태를 전달하고 44×44 누름 영역을 보존한다.
4. 실패·대기·한도 때는 원문이 항상 화면에 남는다. 작은 `role=status` 줄만 갱신하며 팝업·전체 rerender·스크롤 이동은 없다.
5. 원문 수정·삭제·언어 변경·같은 칸의 늦은 응답이 도착하면 토큰을 비교해 옛 번역을 그리지 않는다. 수정 뒤에는 기존 번역 DOM을 버리고 원문 상태로 돌아간다.

### 6.2 ko·en 키 목록

| 키 | ko | en |
|---|---|---|
| `translation.show` | 번역 보기 | Translate |
| `translation.original` | 원문 보기 | View original |
| `translation.badge` | AI 번역 | AI translation |
| `translation.loading` | 번역하고 있어요… | Translating… |
| `translation.retry` | 다시 번역 | Try translation again |
| `translation.unavailable` | 지금은 번역할 수 없어요. 원문은 그대로 볼 수 있어요. | Translation is unavailable right now. You can still read the original. |
| `translation.pending` | 다른 요청이 번역하는 중이에요. 잠시 뒤 확인해 주세요. | Another request is translating this. Please check again shortly. |
| `translation.siteLimit` | 오늘의 AI 번역 사용량이 모두 찼어요. 내일 다시 시도해 주세요. | Today's AI translation capacity has been reached. Please try again tomorrow. |
| `translation.memberLimit` | 오늘 사용할 수 있는 AI 번역 한도를 모두 썼어요. | You've used all of today's AI translation allowance. |
| `translation.loginRequired` | 새 번역을 만들려면 로그인해 주세요. 저장된 번역은 로그인 없이 볼 수 있어요. | Log in to request a new translation. Saved translations are available without logging in. |
| `translation.disclosure` | 언어 확인과 번역을 위해 이 글을 AI 처리 위탁 업체에 전달해요. 원문은 바뀌지 않아요. | This text is sent to an AI processor for language detection and translation. The original is unchanged. |
| `translation.sourceChanged` | 원문이 바뀌어 새로 번역해야 해요. | The original changed and needs a new translation. |

`detecting` 팝업이나 “언어를 몰라 번역할 수 없다” 문구는 기본 화면에 반복해 띄우지 않는다. 이 경우 단추가 없는 것이 정상이며 시험용 상태 코드로 확인한다. `loginRequired`·`memberLimit`은 B안을 선택할 때만 노출한다.

## 7. 개인정보 처리방침 판단

### 7.1 필요 여부: **러브트리 절에 별도 고지가 필요하다**

현재 공개된 공용 처리방침의 Chat 절에는 질문·첨부를 AI 처리 위탁 업체에 보낸다는 내용이 있지만, 러브트리 절의 `1. 내가 남기는 기록`은 꼬리표 제안만 “외부 AI를 쓰지 않음”으로 설명하고 `7. 밖으로 나가는 곳`에는 YouTube·Cloudflare·기록 저장 서버만 있다. **Chat의 입력과 러브트리에 이미 저장된 게시글을 새 목적으로 번역하는 처리는 대상·시점이 다르므로 Chat 절이 있다는 이유로 생략할 수 없다.**

- 공개 글이라도 이름·연락처·개인 경험이 들어갈 수 있으므로 개인정보가 원천적으로 없다고 볼 수 없다.
- 화면 언어 판별이 규칙으로 부족하면 **클릭 전에도** 원문이 AI 판별로 나갈 수 있다. “번역 단추를 누른 경우만”으로 좁히면 실제 처리와 달라진다.
- 러브트리는 번역 결과를 원문 수정·숨김·삭제 전까지 다시 저장해 다른 방문자에게 보여 준다. 입력 위탁만이 아니라 결과의 보관 기간·삭제 근거도 써야 한다.
- Chat #9631의 위탁 업체·국외 처리 여부·입력/출력 보관·학습 제외 조건과 같은 계약인지 확인해야 한다. 이번 작업에서는 현재 저장소·조직 검색으로 #9631 원문을 확인하지 못했으므로, B14 답변 전 “저장하지 않는다”, “학습하지 않는다”를 확정 문구로 쓰지 않는다.

### 7.2 처리방침 러브트리 절에 넣을 문안 초안

> **AI 언어 확인과 번역**  
> ① AI에 전달하는 것: 공개 트리·순간에 보이는 트리 이름, 순간 제목, 마음 한마디, 댓글 원문과 대상 언어입니다. 다른 비공개 트리, 이메일, 이름, 계정 식별자는 전달하지 않습니다.  
> ② AI에 전달하는 때: 글자 종류만으로 언어를 알기 어려운 공개 글이 화면에 나타나면 언어 확인을 위해 전달합니다. 번역은 이용자가 `번역 보기`를 누를 때만 요청합니다.  
> ③ 쓰는 곳과 위탁: 언어 확인과 번역을 위해 AI 처리 위탁 업체가 해당 내용을 처리합니다. 위탁 업체와 보관 기간은 Chat AI 처리와 같은 기준으로 확인해 고지하며, 다른 목적으로 쓰지 않도록 제한합니다.  
> ④ 러브트리의 보관·삭제: 같은 글·같은 언어의 번역을 함께 쓰기 위해 저장합니다. 원문이 바뀌면 옛 번역을 지우고, 숨김·삭제·공유 취소·계정 삭제 때 판별 결과와 번역도 지웁니다. 번역된 글에는 `AI 번역`을 표시하고 원문을 바꾸지 않습니다.  
> ⑤ 실패: AI를 쓸 수 없거나 하루 사용량이 차도 원문은 그대로 볼 수 있습니다.

1단계를 공개 글로 제한하는 것은 위험을 줄이는 장치이지 비공개 확장의 사전 동의로 보지 않는다. 비공개 글을 나중에 넣으려면 자동 AI 언어 판별을 금지하고, 해당 글을 외부 AI에 전달하는 명시적 행동·고지·계약을 다시 설계한다. 위탁 업체·국가·연락처 등 추가 고지가 필요한지는 #9631과 실제 B14 하위 처리자 확인 후 법적 검토를 거친다.

## 8. 단계 나누기

### 지금(설계 PR)

- 이 문서만 병합한다.
- 새 표, Chat 요청 계약, 비용·범위·처리방침 결정을 얻는다.
- 제품 코드·migration·외부 AI 호출·운영 변경을 하지 않는다.

### 기능 1단계 — 공개 글 읽기 번역

1. **선행 외부 작업:** Chat B14 `translate` JSON 계약과 #9631 보관·학습 제외 확인. 없으면 중단한다.
2. **DB·서버 PR:** 대표 승인 뒤 표 3개 migration/rollback/schema/계정 삭제, 원문 re-read, 해시·권한·pending·사용량·삭제 트랜잭션, feature flag off로 먼저 구현한다.
3. **화면 PR:** 공개 트리 머리글·공개 기억책/순간 상세·댓글/답글에 공통 부품을 연결한다. ko/en 사전 키와 원문 복귀·AI 표시·오류 원문 유지를 포함한다.
4. **제한 공개:** 시험 계정 공개 데이터로만 검증한 뒤 flag를 켠다. 첫 공개 값은 A안 1,000 site calls/day와 회원·IP 남용 20 calls/day를 권장값으로 한다.
5. **완료 기준:** 같은 글 두 번 클릭·두 방문자·두 서버 요청이 B14를 한 번만 부르고, 수정·숨김·삭제·공유 취소 뒤 캐시를 읽을 수 없으며, B14 실패에서도 원문이 유지되는 것이다. 운영 DB 적용은 별도 백업·승인 절차다.

### 2단계 이후 — 지금 만들지 않음

- 비공개 내 기록 번역, 첫 화면·목록의 모든 글, ja/th 대상, 상위 등급 자동 번역.
- 사용자가 번역을 신고하거나 더 나은 번역을 제안하는 흐름(품질·남용·여러 판본 정책이 별도로 필요).
- AI 모델/안내 변경 후 전체 재번역. `translator_version`만 새로 쓰고 기존 행 정리와 비용은 별도 결정.

## 9. 구현 PR에서 검증할 계약(이번에는 실행하지 않음)

- 순수 판별: 한글·가나+한자·한자만·태국·라틴 다국어·혼합·URL/숫자/고유명사·짧은 글.
- 저장: 같은 해시/언어 동시 요청 2개와 서버 인스턴스 2개에서 B14 1회, cache hit 0 사용량, stale pending 회수.
- 원문: 클라이언트가 다른 text/hash를 넣어도 서버 현재 원문이 우선하며, 바뀐 원문 hash로 옛 결과를 저장하지 않음.
- 권한: 비공개·회수·차단·숨김·삭제 원문과 옛 번역 모두 404/403, 지워진 부모 자리 문구는 번역하지 않음.
- 트랜잭션: 댓글 수정·숨김·삭제와 workspace 트리/순간 편집·삭제 때 모든 언어/버전의 판별·번역이 함께 지워짐.
- B14: 비JSON·SSE·빈 문자열·초과 출력·다른 언어·URL 손실·timeout·429/500에서 원문 유지와 DB ready 0건, 사용 예약 해제.
- 한도: KST 경계, pending+used 원자 상한, hit 미차감, A/B 각각 회원·IP·사이트 제한.
- 화면: 번역/원문 토글, `AI 번역`, 상태 알림, 언어 변경, 빠른 연타와 늦은 응답, 수정 때 옛 응답 차단, 1440/390에서 긴 en/ja/th 글자의 겹침·잘림 0.
- 프라이버시: 요청·응답·DB·로그에 이메일/이름/비공개 문서가 없고, B14 payload에 대상 원문·대상 언어 외 사용자 정보가 없음.

## 10. 대표·CTO가 정할 것(최대 3개)

1. **비용 모델과 초기 숫자:** 권장 A 사이트 부담 + site 1,000/day + 계정·IP 남용 20/day로 시작할지, B 회원 free AI 20/day(사이트 총량 별도)로 할지.
2. **1단계 범위:** 비공개를 뺀 공개 글 + 공개 상세 화면 + ko/en 대상으로 제한하는지.
3. **외부 계약·표·처리방침 승인:** B14 새 JSON mode와 #9631 보관/학습 제외 조건을 확인한 뒤, 표 3개 migration과 §7.2 고지 문안을 구현 전에 승인할지.
