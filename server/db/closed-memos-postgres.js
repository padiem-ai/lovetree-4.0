// 둘러보기 요약(4.1 과 함께 쓰는 길)도 이 읽기를 쓰므로 5 전용 저장소와 파일을 나눈다.
import { closedMemos } from '../memo-heads.js';

// #3135: 메모가 바뀌었는지 알아보는 표식. 기록의 판 번호가 그대로여도 메모가 바뀌면 가려야 할 글이 달라진다.
export async function readMemoMarks(client, { productId, subjectIds }) {
  const { rows } = await client.query(
    `SELECT subject_id, string_agg(tree_id || '.' || xmin::text, ',' ORDER BY tree_id) AS mark
       FROM lovetree_v5_tree_extras WHERE product_id = $1 AND subject_id = ANY($2::text[]) GROUP BY subject_id`,
    [productId, [...new Set(subjectIds)]]
  );
  return new Map(rows.map(row => [row.subject_id, row.mark]));
}

// #3192: 사람 → 트리 → 순간 → 나만 보는 글(닫힌 메모와 떼어 둔 메모). 글이 있는 줄만 읽는다.
export async function readClosedMemos(client, { productId, subjectIds }) {
  const out = new Map(), ids = [...new Set((subjectIds || []).filter(id => typeof id === 'string' && id))];
  if (!ids.length) return out;
  const { rows } = await client.query(
    `SELECT subject_id, tree_id, memo_open, extra->'moments' AS moments, extra->'loose' AS loose
       FROM lovetree_v5_tree_extras
      WHERE product_id = $1 AND subject_id = ANY($2::text[])
        AND ((NOT memo_open AND jsonb_path_exists(extra, '$.moments.*.memo ? (@ != "")'))
          OR jsonb_path_exists(extra, '$.loose[*].text ? (@ != "")'))`,
    [productId, ids]
  );
  for (const row of rows) {
    const memos = closedMemos({ memoOpen: row.memo_open === true, moments: row.moments, loose: row.loose });
    if (memos.size) out.set(row.subject_id, (out.get(row.subject_id) || new Map()).set(row.tree_id, memos));
  }
  return out;
}
