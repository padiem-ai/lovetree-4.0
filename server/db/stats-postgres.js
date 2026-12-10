/**
 * 운영센터 전체 숫자 집계 (#655 2차).
 *
 * 한 번의 집계 질의로 끝낸다 — 전체 행을 Node 로 읽어 세지 않는다. 세는 자리마다 product_id
 * 로 먼저 좁히고(모든 대상 표가 product_id 로 시작하는 인덱스를 쓴다), 남은 계산은 SQL 안에서 한다.
 *
 * 세는 것과 근거:
 *   · 계정 = 인증된 요청을 보낸 계정과 기존 메일 기록에 있는 계정. 순간이 없어도 센다.
 *   · 새 계정 = 두 기록에서 가장 이른 시각이 집계 기간 안인 계정.
 *   · 트리·순간 = `lovetree_workspaces.doc` 의 trees/moments 배열 길이 합(문서당 한 번).
 *   · 새 순간 = 순간의 `createdAt`(ISO 글자)이 창 안인 것. ISO-8601 UTC 글자라 글자 비교로 충분하다.
 *   · 공개 트리 = 활성 공유 행이 있고 공개 상태 행(public)이 있는 트리(중복 제거).
 *   · 둘러보기 소개 = 공개 트리 중 둘러보기 조건과 같은 것 — 활성 공유 행의 moment_count>=DISCOVER_MIN_MOMENTS 이고
 *     (주인이 소개를 켠 행), 숨김 처리된 공유 행이 없는 트리(community-postgres 의
 *     `listDiscoverable` 과 같은 조건).
 *   · AI 명예회원 = `lovetree_product_roles.role='ai_customer'` 인 subject. 시험 계정 =
 *     `role='tester'` 인 subject(레인 시험 계정 01~05, #671). 둘 다 전체 숫자에 포함되며
 *     응답에서 실제 사용자 / AI 명예회원 / 시험 계정 세 갈래로 나뉜다(실제 = 전체 − AI − 시험).
 *
 * 응답에는 숫자만 담는다 — subject·이메일·이름은 돌려주지 않는다.
 */

import { ACCOUNT_IDENTITIES_SQL } from './account-seen-postgres.js';
import { activeShareSql, discoverMomentCountSql, discoverOptInSql, hiddenTreeSql, publicTreeSql } from './social-visibility-sql.js';

const NUMERIC_FIELDS = [
  'accountsReal', 'accountsAi', 'accountsTester', 'accountsNewReal', 'accountsNewAi', 'accountsNewTester',
  'treesReal', 'treesAi', 'treesTester',
  'momentsReal', 'momentsAi', 'momentsTester', 'momentsNewReal', 'momentsNewAi', 'momentsNewTester',
  'publicReal', 'publicAi', 'publicTester',
  'featuredReal', 'featuredAi', 'featuredTester',
  // #2407: 접속자는 계정 구분 없이 전체 건수만 센다(사용량 카드 계약).
  'activeToday', 'activeWindow',
  // #2407: 탈퇴는 신청(deletion pending)과 실삭제(deletions)를 나눠 센다. 두 표 모두 이미 있다.
  'withdrawalsRequested', 'withdrawalsCompleted'
];

const SQL = `
WITH roles AS (
  SELECT subject_id, role FROM lovetree_product_roles
  WHERE product_id = $1 AND role IN ('ai_customer','tester')
),
docs AS (
  SELECT w.subject_id, w.doc,
         EXISTS (SELECT 1 FROM roles r WHERE r.subject_id = w.subject_id AND r.role = 'ai_customer') AS ai_tester,
         EXISTS (SELECT 1 FROM roles r WHERE r.subject_id = w.subject_id AND r.role = 'tester') AS tester
  FROM lovetree_workspaces w
  WHERE w.product_id = $1
),
accounts AS (
  SELECT a.subject_id, LEAST(s.first_seen_at, e.created_at) AS created_at,
         EXISTS (SELECT 1 FROM roles r WHERE r.subject_id = a.subject_id AND r.role = 'ai_customer') AS ai_tester,
         EXISTS (SELECT 1 FROM roles r WHERE r.subject_id = a.subject_id AND r.role = 'tester') AS tester
  FROM (${ACCOUNT_IDENTITIES_SQL}) a
  LEFT JOIN lovetree_account_seen s ON s.product_id = $1 AND s.subject_id = a.subject_id
  LEFT JOIN lovetree_account_emails e ON e.product_id = $1 AND e.subject_id = a.subject_id
),
per_doc AS (
  SELECT d.subject_id, d.ai_tester, d.tester,
         COALESCE(jsonb_array_length(d.doc->'trees'), 0) AS trees,
         COALESCE(m.moments, 0) AS moments,
         COALESCE(m.moments_since, 0) AS moments_since
  FROM docs d
  LEFT JOIN LATERAL (
    SELECT (count(*))::int AS moments,
           (count(*) FILTER (WHERE (moment->>'createdAt') >= $2))::int AS moments_since
    FROM jsonb_array_elements(COALESCE(d.doc->'trees', '[]'::jsonb)) AS tree
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(tree->'moments', '[]'::jsonb)) AS moment
  ) m ON true
),
active_share AS (
  SELECT s.subject_id, s.share_id, s.tree_id, s.moment_count, s.discoverable,
         EXISTS (SELECT 1 FROM roles r WHERE r.subject_id = s.subject_id AND r.role = 'ai_customer') AS ai_tester,
         EXISTS (SELECT 1 FROM roles r WHERE r.subject_id = s.subject_id AND r.role = 'tester') AS tester
  FROM lovetree_shares s
  WHERE s.product_id = $1 AND ${activeShareSql} AND ${publicTreeSql}
),
public_tree AS (
  SELECT DISTINCT subject_id, tree_id, ai_tester, tester FROM active_share
),
featured_tree AS (
  SELECT DISTINCT s.subject_id, s.tree_id, s.ai_tester, s.tester
  FROM active_share s
  WHERE ${discoverMomentCountSql}
    -- 2026-11-16 대표 결정: 둘러보기 소개가 켜진 트리만 목록·운영 숫자에 센다(기본 꺼짐).
    AND ${discoverOptInSql('$1')} AND NOT ${hiddenTreeSql('$1')}
),
account_row AS (
  SELECT (count(*) FILTER (WHERE NOT ai_tester AND NOT tester))::int AS "accountsReal",
         (count(*) FILTER (WHERE ai_tester))::int AS "accountsAi",
         (count(*) FILTER (WHERE tester))::int AS "accountsTester",
         (count(*) FILTER (WHERE NOT ai_tester AND NOT tester AND created_at >= $2::timestamptz))::int AS "accountsNewReal",
         (count(*) FILTER (WHERE ai_tester AND created_at >= $2::timestamptz))::int AS "accountsNewAi",
         (count(*) FILTER (WHERE tester AND created_at >= $2::timestamptz))::int AS "accountsNewTester"
  FROM accounts
),
tree_row AS (
  SELECT (COALESCE(sum(trees) FILTER (WHERE NOT ai_tester AND NOT tester), 0))::int AS "treesReal",
         (COALESCE(sum(trees) FILTER (WHERE ai_tester), 0))::int AS "treesAi",
         (COALESCE(sum(trees) FILTER (WHERE tester), 0))::int AS "treesTester",
         (COALESCE(sum(moments) FILTER (WHERE NOT ai_tester AND NOT tester), 0))::int AS "momentsReal",
         (COALESCE(sum(moments) FILTER (WHERE ai_tester), 0))::int AS "momentsAi",
         (COALESCE(sum(moments) FILTER (WHERE tester), 0))::int AS "momentsTester",
         (COALESCE(sum(moments_since) FILTER (WHERE NOT ai_tester AND NOT tester), 0))::int AS "momentsNewReal",
         (COALESCE(sum(moments_since) FILTER (WHERE ai_tester), 0))::int AS "momentsNewAi",
         (COALESCE(sum(moments_since) FILTER (WHERE tester), 0))::int AS "momentsNewTester"
  FROM per_doc
),
public_row AS (
  SELECT (count(*) FILTER (WHERE NOT ai_tester AND NOT tester))::int AS "publicReal",
         (count(*) FILTER (WHERE ai_tester))::int AS "publicAi",
         (count(*) FILTER (WHERE tester))::int AS "publicTester"
  FROM public_tree
),
featured_row AS (
  SELECT (count(*) FILTER (WHERE NOT ai_tester AND NOT tester))::int AS "featuredReal",
         (count(*) FILTER (WHERE ai_tester))::int AS "featuredAi",
         (count(*) FILTER (WHERE tester))::int AS "featuredTester"
  FROM featured_tree
),
-- #743: 트리 계열 카드('트리'·'공개 트리'·'둘러보기 소개')를 펼쳐 볼 제목 목록(카드마다 최대 20).
-- 제목만 싣는다 — 이메일·subject·이름은 여기서도 돌려주지 않는다. 제목·id 순으로 정해 둬어 같은 답이 돌아온다.
doc_tree AS (
  SELECT d.subject_id, t->>'id' AS tree_id,
         COALESCE(NULLIF(t->>'title', ''), t->>'subject', '') AS title
  FROM docs d CROSS JOIN LATERAL jsonb_array_elements(COALESCE(d.doc->'trees', '[]'::jsonb)) AS t
),
usage_row AS (
  -- #2407: 접속자 = seen 표에서 마지막으로 본 시각이 오늘(집계 시각 기준 자정~) / 창 안에 있는 계정.
  -- 탈퇴 신청 = pending 표 requested_at이 창 안, 실삭제 = deletions 표 deleted_at이 창 안.
  -- 표가 아직 없는 배포 구간에서는 이 한 질의가 통째로 실패하므로(42P01), 표가 없는 구간을 위해
  -- 개수는 0으로 두는 대신 질의 자체를 분리하지 않는다 — 스키마가 항상 함께 배포되는 전제다.
  SELECT
    (SELECT count(*) FROM lovetree_account_seen s
      WHERE s.product_id = $1 AND s.last_seen_at >= date_trunc('day', $3::timestamptz))::int AS "activeToday",
    (SELECT count(*) FROM lovetree_account_seen s
      WHERE s.product_id = $1 AND s.last_seen_at >= $2::timestamptz)::int AS "activeWindow",
    (SELECT count(*) FROM lovetree_account_delete_pending p
      WHERE p.product_id = $1 AND p.requested_at >= $2::timestamptz)::int AS "withdrawalsRequested",
    (SELECT count(*) FROM lovetree_account_deletions d
      WHERE d.product_id = $1 AND d.deleted_at >= $2::timestamptz)::int AS "withdrawalsCompleted"
),
title_row AS (
  SELECT
    (SELECT COALESCE(jsonb_agg(title), '[]'::jsonb) FROM (
      SELECT title FROM doc_tree WHERE title <> '' ORDER BY title, tree_id LIMIT 20
    ) names) AS "treesTitles",
    (SELECT COALESCE(jsonb_agg(names.title), '[]'::jsonb) FROM (
      SELECT c.title FROM doc_tree c
      JOIN public_tree p ON p.subject_id = c.subject_id AND p.tree_id = c.tree_id
      WHERE c.title <> '' ORDER BY c.title, c.tree_id LIMIT 20
    ) names) AS "publicTitles",
    (SELECT COALESCE(jsonb_agg(names.title), '[]'::jsonb) FROM (
      SELECT c.title FROM doc_tree c
      JOIN featured_tree f ON f.subject_id = c.subject_id AND f.tree_id = c.tree_id
      WHERE c.title <> '' ORDER BY c.title, c.tree_id LIMIT 20
    ) names) AS "featuredTitles"
)
SELECT * FROM account_row, tree_row, public_row, featured_row, title_row, usage_row
`;

export function createStatsRepo(pool) {
  return {
    async aggregate({ productId, since, now = null } = {}) {
      const result = await pool.query(SQL, [productId, since, now ?? since]);
      const row = result.rows[0] ?? {};
      const out = {};
      for (const field of NUMERIC_FIELDS) {
        const value = Number(row[field]);
        out[field] = Number.isSafeInteger(value) && value > 0 ? value : 0;
      }
      // #743: 트리 계열 카드의 제목 목록(각 최대 20). 글자만 깔끔히 — 숫자 계약은 그대로다.
      for (const [field, key] of [['treesTitles', 'treesTitles'], ['publicTitles', 'publicTitles'], ['featuredTitles', 'featuredTitles']]) {
        const value = row[field];
        out[key] = Array.isArray(value) ? value.map((item) => String(item ?? '').trim()).filter(Boolean).slice(0, 20) : [];
      }
      return out;
    }
  };
}