-- #1918 40번 rollback: destructive — 회원이 서버에 저장한 그만 보기 목록이 모두 사라진다. 백업 뒤에만 쓴다.
DROP TABLE IF EXISTS lovetree_viewer_hides;
