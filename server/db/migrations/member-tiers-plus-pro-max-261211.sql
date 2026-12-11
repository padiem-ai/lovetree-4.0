-- 회원 등급 표의 tier 허용 값을 beta·plus·pro·max로 넓힌다 (멱등).
-- CHECK가 beta뿐인 옛 표만 제약식을 바꾸고, 이미 넓은 표는 건드리지 않는다. 기존 행은 그대로 둔다.
DO $$
BEGIN
  IF to_regclass('public.lovetree_product_tiers') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.lovetree_product_tiers'::regclass
          AND conname = 'lovetree_product_tiers_tier_check'
          AND pg_get_constraintdef(oid) LIKE '%plus%'
     ) THEN
    ALTER TABLE public.lovetree_product_tiers
      DROP CONSTRAINT IF EXISTS lovetree_product_tiers_tier_check;
    ALTER TABLE public.lovetree_product_tiers
      ADD CONSTRAINT lovetree_product_tiers_tier_check
      CHECK (tier IN ('beta', 'plus', 'pro', 'max'));
  END IF;
END $$;
