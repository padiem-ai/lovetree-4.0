// #3213 취향 닮은 러비 찾기(5.1): 읽기만 한다. 새 표는 없다.
// 회원을 모두 훑지 않는다. 내가 멈춘 초에서 시작해, 영상별 공개 순간 색인(lovetree_stages · lovetree_stage_moments)으로
// 가까운 구간을 담은 사람 가운데 참여를 켠 러비가 고른 트리만 찾고, 그 순간만 기록에서 꺼낸다.
// 빠질 사람이 자리를 차지하지 않게 공개 조건을 여기서도 걸고, 볼 수 있는 트리인지는 서비스가 공개 목록 질의로 다시 확인한다.
import { V5_MATCH_PREFS_TABLE } from './v5-consents-postgres.js';
import { V5_TREE_EXTRAS_TABLE } from './v5-tree-extras-postgres.js';
import { blockedWithViewerSql, discoverOptInSql, discoverShareCandidateSql, publicUnhiddenTreeSql } from './social-visibility-sql.js';
import { ROLE_AI_CUSTOMER, ROLE_TESTER } from '../admin-roles.js';

const absent = error => error?.code === '42P01' || error?.code === '42703';

export function createV5KinRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    // spots: [{ videoId, second }]. 가까운 것이 많은 사람부터 owners 명까지, 트리마다 가까운 순간의 번호를 perTree 개까지 준다.
    // 색인의 구간은 비슷한 구간끼리 묶은 값이라 여기서는 앞뒤 10초로 넉넉히 고르고, 정확한 초는 stops 로 읽어 견준다.
    // rows: 한 물음이 모으는 색인 줄의 한도(모두가 담은 영상이 있어도 여기까지만 본다).
    async candidates({ productId, subjectId, spots, owners, trees, rows: scan, perTree }) {
      try {
        const { rows } = await pool.query(
          `WITH mine AS (
             SELECT video_id, second FROM unnest($3::text[], $4::float8[]) AS t(video_id, second)
           ), met AS MATERIALIZED (
             SELECT m.subject_id, m.tree_id, m.moment_id, mine.video_id, mine.second, abs(st.start_seconds - mine.second) <= 3 AS close
             FROM mine
             JOIN lovetree_stages st ON st.product_id = $1 AND st.key_version = 1 AND st.platform = 'youtube' AND st.video_id = mine.video_id
               AND st.kind <> 'whole' AND st.start_seconds <= mine.second + 10 AND COALESCE(st.end_seconds, st.start_seconds) >= mine.second - 10
             JOIN lovetree_stage_moments m ON m.product_id = $1 AND m.stage_id = st.stage_id AND m.subject_id <> $2
             JOIN ${V5_MATCH_PREFS_TABLE} p ON p.product_id = $1 AND p.subject_id = m.subject_id AND p.match_on AND p.tree_ids ? m.tree_id
             LIMIT $7
           ), scored AS (
             SELECT subject_id, tree_id, count(DISTINCT (video_id, second)) FILTER (WHERE close) AS close, count(DISTINCT (video_id, second)) AS near, (array_agg(DISTINCT moment_id))[1:$8] AS moment_ids
             FROM met GROUP BY subject_id, tree_id
           ), seen AS MATERIALIZED (
             SELECT DISTINCT ON (c.subject_id, c.tree_id) c.*, s.share_id
             FROM scored c JOIN lovetree_shares s ON s.product_id = $1 AND s.subject_id = c.subject_id AND s.tree_id = c.tree_id
             WHERE ${discoverShareCandidateSql} AND ${discoverOptInSql()} AND ${publicUnhiddenTreeSql} AND NOT ${blockedWithViewerSql('$1', 's.subject_id', '$2')}
               AND EXISTS (SELECT 1 FROM lovetree_account_handles h WHERE h.product_id = $1 AND h.subject_id = s.subject_id)
               AND NOT EXISTS (SELECT 1 FROM lovetree_product_roles r WHERE r.product_id = $1 AND r.subject_id = s.subject_id AND r.role IN ('${ROLE_TESTER}', '${ROLE_AI_CUSTOMER}'))
             ORDER BY c.subject_id, c.tree_id, s.share_id
           ), people AS (
             SELECT subject_id FROM seen GROUP BY subject_id ORDER BY sum(close) DESC, sum(near) DESC, subject_id COLLATE "C" LIMIT $5
           )
           SELECT seen.subject_id, seen.tree_id, seen.moment_ids, seen.share_id FROM seen JOIN people USING (subject_id)
           ORDER BY seen.close DESC, seen.near DESC, seen.subject_id COLLATE "C", seen.tree_id COLLATE "C" LIMIT $6`,
          [productId, subjectId, spots.map(s => s.videoId), spots.map(s => s.second), owners, trees, scan, perTree]
        );
        return rows.map(row => ({ subjectId: row.subject_id, treeId: row.tree_id, shareId: row.share_id, momentIds: row.moment_ids }));
      } catch (error) {
        if (absent(error)) return [];
        throw error;
      }
    },
    // 트리의 순간에서 영상 주소와 구간, 5 에서 정한 멈춘 초와 빼 둔 표시만 꺼낸다. 메모 · 한마디 · 느낌은 고르지 않는다.
    // momentIds 가 없으면 그 트리의 모든 순간이다(내 트리). 비공개 표식 순간과 운영이 숨긴 순간은 뺀다(stage-visibility-sql.js 와 같은 판정).
    async stops({ productId, trees }) {
      if (!trees.length) return [];
      // 기록 하나는 한 번만 푼다(큰 기록을 트리나 순간마다 다시 풀면 그만큼 느려진다).
      const read = marks => pool.query(
        `WITH asked AS MATERIALIZED (
           SELECT * FROM jsonb_to_recordset($2::jsonb) AS t(subject_id text, tree_id text, moment_ids jsonb)
         ), docs AS MATERIALIZED (
           SELECT w.subject_id, w.doc->'trees' AS trees FROM lovetree_workspaces w
           WHERE w.product_id = $1 AND w.subject_id IN (SELECT subject_id FROM asked)
         ), chosen AS MATERIALIZED (
           SELECT DISTINCT ON (a.subject_id, a.tree_id) a.subject_id, a.tree_id, a.moment_ids, x.tree->'moments' AS moments
           FROM docs d CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.trees) = 'array' THEN d.trees ELSE '[]'::jsonb END) WITH ORDINALITY AS x(tree, place)
           JOIN asked a ON a.subject_id = d.subject_id AND a.tree_id = x.tree->>'id'
           ORDER BY a.subject_id, a.tree_id, x.place
         ), kept AS MATERIALIZED (
           SELECT c.subject_id, c.tree_id, m.moment->>'id' AS moment_id, m.moment->>'url' AS url, m.moment->'startSeconds' AS start_seconds, m.moment->'endSeconds' AS end_seconds
           FROM chosen c CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c.moments) = 'array' THEN c.moments ELSE '[]'::jsonb END) AS m(moment)
           WHERE (c.moment_ids IS NULL OR jsonb_typeof(c.moment_ids) = 'null' OR c.moment_ids ? (m.moment->>'id'))
             AND COALESCE(m.moment->>'visibility', '') <> 'private' AND COALESCE(m.moment->>'public', '') <> 'false' AND COALESCE(m.moment->>'private', '') <> 'true'
         )${marks ? `, marks AS MATERIALIZED (
           SELECT x.subject_id, x.tree_id, e.key AS moment_id, jsonb_build_object('start', e.value->'start', 'hit', e.value->'hit', 'end', e.value->'end', 'whole', e.value->'whole', 'out', e.value->'out') AS mark
           FROM asked a JOIN ${V5_TREE_EXTRAS_TABLE} x ON x.product_id = $1 AND x.subject_id = a.subject_id AND x.tree_id = a.tree_id
           CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(x.extra->'moments') = 'object' THEN x.extra->'moments' ELSE '{}'::jsonb END) e
         )` : ''}
         SELECT k.*, ${marks ? 'marks.mark' : 'NULL::jsonb AS mark'} FROM kept k ${marks ? 'LEFT JOIN marks USING (subject_id, tree_id, moment_id)' : ''}
         WHERE NOT EXISTS (SELECT 1 FROM lovetree_community_hidden_moments h
           WHERE h.product_id = $1 AND h.subject_id = k.subject_id AND h.tree_id = k.tree_id AND h.moment_id = k.moment_id)`,
        [productId, JSON.stringify(trees.map(t => ({ subject_id: t.subjectId, tree_id: t.treeId, moment_ids: t.momentIds ?? null })))]
      );
      let rows;
      try { ({ rows } = await read(true)); }
      catch (error) { if (!absent(error)) throw error; ({ rows } = await read(false)); }
      return rows.map(row => ({ subjectId: row.subject_id, treeId: row.tree_id, momentId: row.moment_id, url: row.url, startSeconds: row.start_seconds, endSeconds: row.end_seconds, mark: row.mark || null }));
    }
  };
}
