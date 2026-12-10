-- #2249(아이디어 2) 2단계 초안 — 대표 승인 전에는 운영 DB에 적용하지 않는다.
-- AI 회원 반응 받는 범위. 새 표가 아니라 #2246 표(lovetree_ai_reaction_prefs)에 칸 하나를 더한다.
-- 값: all(모두 받기, 기본) · no_comments(댓글은 빼기: 공감·담기만) · comments_only(댓글만: 공감·담기는 뺌).
-- receive_ai 가 false 이면 범위와 상관없이 전부 막는다. 기존 행은 all 로 채워지고, 행이 없는 회원은 앱층이 all 로 본다.
-- 되돌리기: rollbacks/ai-reaction-scope-261210-rollback.sql
ALTER TABLE lovetree_ai_reaction_prefs
  ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'all'
  CHECK (scope IN ('all', 'no_comments', 'comments_only'));
