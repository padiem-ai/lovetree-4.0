-- 2026-11-30 공개 아이디(핸들) 되돌리기. 표를 지우므로 직접 고른 아이디도 함께 사라진다.
-- 운영에서 되돌리기 전에 필요한 값은 별도로 읽어 두고, 배포 전 구간에서만 되돌린다.
DROP TABLE IF EXISTS lovetree_account_handles;
