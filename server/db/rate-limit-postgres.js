import { ApiError } from '../errors.js';
import { LONGEST_RATE_WINDOW_MS } from '../rate-limit.js';
import { QUICK_COMMIT } from './quick-commit-sql.js';

export function createRateLimitRepo(pool, { productId, now = null } = {}) {
  if (!productId || typeof productId !== 'string') throw new Error('제품 ID가 필요합니다.');
  return {
    async rate({ key, limit, windowMs, message, cost = 1 }) {
      // 남겨 두는 시간보다 긴 창은 도중에 줄이 삭제돼 한도가 지켜지지 않으므로 받지 않는다.
      if (!Number.isSafeInteger(cost) || cost < 1 || !Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(windowMs) || windowMs < 1 || windowMs > LONGEST_RATE_WINDOW_MS) {
        throw new ApiError(503, 'rate_limit_unavailable', '요청 수 확인을 잠시 할 수 없어요.');
      }
      const nowSeconds = now ? now() / 1000 : null;
      // 같은 자리의 물음은 같은 줄을 차례로 고친다. 줄 잠금은 저장이 끝나야 풀리므로, 디스크를 기다리면 그만큼씩 뒤로 밀린다.
      const { rows } = await pool.query(
        `INSERT INTO lovetree_rate_limits (product_id, scope, window_start, count)
         VALUES ($1, $2, to_timestamp(floor(COALESCE($4::numeric, extract(epoch from clock_timestamp())) / ($3::numeric / 1000)) * ($3::numeric / 1000)), $5)
         ON CONFLICT (product_id, scope, window_start)
         DO UPDATE SET count = lovetree_rate_limits.count + $5
         RETURNING count,
           GREATEST(1, ceil(($3::numeric / 1000) - (COALESCE($4::numeric, extract(epoch from clock_timestamp())) - extract(epoch from window_start))))::int AS retry_after,
           ${QUICK_COMMIT}`,
        [productId, key, windowMs, nowSeconds, cost]
      );
      const row = rows[0];
      if (Number(row.count) > limit) {
        throw new ApiError(429, 'rate_limited', message, {retryAfterSeconds: Number(row.retry_after)});
      }
    },
    async prune() {
      // 줄에는 창의 길이가 없으므로 가장 긴 창이 끝났을 시각보다 먼저 시작한 줄만 삭제한다.
      await pool.query(
        `DELETE FROM lovetree_rate_limits
          WHERE window_start < COALESCE(to_timestamp($1::numeric), now()) - $2::numeric * interval '1 millisecond'`,
        [now ? now() / 1000 : null, LONGEST_RATE_WINDOW_MS]
      );
    }
  };
}
