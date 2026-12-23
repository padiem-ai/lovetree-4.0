-- 되돌리기(수동 실행). #3182 동의 기록 표를 없앤다. 쌓인 동의 기록이 함께 사라지므로 먼저 따로 보관한다.
-- 먼저 서버의 LT_AGREEMENT_ENABLED 를 끈다.
DROP TABLE IF EXISTS lovetree_agreements;
