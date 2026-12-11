-- member-tiers-plus-pro-max-261211 되돌리기: 허용 값을 beta 전용으로 되돌린다.
-- plus·pro·max 행이 있으면 지우지 않고 오류로 멈춘다(등급 행을 먼저 정리할 것). 멱등하다.
DO $$
DECLARE
  blocking_count bigint;
BEGIN
  IF to_regclass('public.lovetree_product_tiers') IS NOT NULL THEN
    SELECT count(*) INTO blocking_count
      FROM public.lovetree_product_tiers
     WHERE tier IN ('plus', 'pro', 'max');
    IF blocking_count > 0 THEN
      RAISE EXCEPTION 'plus/pro/max 행이 %건 있어 beta 전용 CHECK로 되돌릴 수 없습니다. 등급 행을 정리한 뒤 다시 실행하세요.', blocking_count;
    END IF;
    IF EXISTS (
      SELECT 1 FROM pg_constraint
       WHERE conrelid = 'public.lovetree_product_tiers'::regclass
         AND conname = 'lovetree_product_tiers_tier_check'
         AND pg_get_constraintdef(oid) LIKE '%plus%'
    ) THEN
      ALTER TABLE public.lovetree_product_tiers
        DROP CONSTRAINT IF EXISTS lovetree_product_tiers_tier_check;
      ALTER TABLE public.lovetree_product_tiers
        ADD CONSTRAINT lovetree_product_tiers_tier_check
        CHECK (tier IN ('beta'));
    END IF;
  END IF;
END $$;
