// #3376 여러 회원 가운데 보는 사람에게 보이는 회원만 한 번에 고른다: 양쪽 차단, 정지, 탈퇴 대기를 뺀다(댓글 목록과 같은 조건).
import { blockedWithViewerSql, pendingDeletionOwnerSql, suspendedOwnerSql } from './social-visibility-sql.js';

export function createV5MemberGateRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    async visible({ productId, viewerSubjectId = null, subjectIds }) {
      if (!subjectIds.length) return new Set();
      const { rows } = await pool.query(
        `SELECT u.id FROM unnest($2::text[]) AS u(id)
          WHERE NOT ${blockedWithViewerSql('$1', 'u.id', '$3::text')} AND NOT ${suspendedOwnerSql('$1', 'u.id')} AND NOT ${pendingDeletionOwnerSql('$1', 'u.id')}`,
        [productId, subjectIds, viewerSubjectId]
      );
      return new Set(rows.map(row => row.id));
    }
  };
}
