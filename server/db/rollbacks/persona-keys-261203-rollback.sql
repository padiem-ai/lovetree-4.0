-- #2010 rollback: destructive — 발급한 페르소나 키·그 키의 세션·키 로그인 기록이 모두 사라진다. 백업 뒤에만 쓴다.
-- 되돌린 뒤에는 키 로그인이 되지 않는다(서버 코드도 함께 되돌린다).
DROP TABLE IF EXISTS lovetree_persona_sessions;
DROP TABLE IF EXISTS lovetree_persona_key_logins;
DROP TABLE IF EXISTS lovetree_persona_keys;
