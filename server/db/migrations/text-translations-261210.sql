-- #2441 사용자 글 AI 번역 1단계: 공개 글 언어 판별·공용 번역·하루 사용량 표 3개(설계: docs/USER_TEXT_TRANSLATION_PLAN_20261210.md §3.4).
-- 운영 DB에는 대표 승인 뒤 CTO가 백업 → 적용 → 확인 순서로 반영한다. 되돌리기: rollbacks/text-translations-261210-rollback.sql
-- 공개 글의 AI 언어 판별 캐시. 원문 자체는 저장하지 않는다(글 종류·번호·내용 해시만).
-- 1단계 코드는 아직 이 표를 쓰지 않는다 — 글자 규칙으로 판별되지 않는 글을 AI로 판별하는 단계(#2441 설계 §2.3)에서 쓴다.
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

-- 같은 원문·대상 언어·번역 버전은 한 번만 만들고 모두가 같이 쓴다(공용 번역 캐시).
-- pending 은 번역을 만드는 중인 줄(60초 임대)이고, ready 가 되면 번역문이 들어간다.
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

-- KST 날짜를 서비스가 계산해 넣는다. pending+used 로 동시 요청의 상한을 검사한다.
-- subject_hash 는 계정 번호의 SHA-256 요약값이다(계정 번호 원문은 넣지 않는다). 새 번역 호출만 센다 — 저장된 번역을 읽는 것은 세지 않는다.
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
