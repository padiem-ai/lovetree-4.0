import {DELETED_COMMENT_SUBJECT} from './account-postgres.js';

// 인자는 코드가 정한 SQL 별칭·매개변수뿐이다. 실제 값은 모두 바인딩한다.
export function deletedCommentVisibleSql(alias,viewer,cutoff){
 return `(${alias}.status='deleted' AND ${alias}.updated_at>=${cutoff}::timestamptz
  AND ${alias}.subject_id <> '${DELETED_COMMENT_SUBJECT}' AND
  ((${alias}.deleted_by_role='author' AND ${alias}.subject_id=${viewer}::text) OR
   ((${alias}.deleted_by_role='tree_owner' OR ${alias}.deleted_by_role IS NULL) AND EXISTS
    (SELECT 1 FROM lovetree_shares s WHERE s.product_id=${alias}.product_id AND s.share_id=${alias}.share_id AND s.subject_id=${viewer}::text))))`;
}
