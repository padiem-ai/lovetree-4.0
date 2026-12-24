import { buildDiscoverSummary, buildDiscoverViews, encodeDiscoverSearch } from '../discover-card.js';
import { readStoredDocument } from '../workspace-service.js';
import { withoutMemoHeads } from '../memo-heads.js';
import { readClosedMemos } from './v5-tree-extras-postgres.js';
import { countedVoterSql } from './ranking-policy-sql.js';
import { activeShareSql, discoverTreeJoinsSql, joinedDiscoverOptInSql } from './social-visibility-sql.js';
import { rememberShareModeColumn, shareModeColumnKnown } from './share-mode-sql.js';

export const DISCOVER_PROJECTION_TABLE = 'lovetree_discover_projection';

export async function projectionAvailable(client) {
  const { rows } = await client.query(`SELECT to_regclass('lovetree_discover_projection') IS NOT NULL
    AND to_regclass('lovetree_discover_week_rank') IS NOT NULL
    AND to_regclass('lovetree_discover_ready') IS NOT NULL AS available`);
  return rows[0]?.available === true;
}

// 순위·활동 시각을 원본 쓰기와 같은 트랜잭션에 갱신한다. 제품별로 같은 순서에서 락을 잡아서
// 동시 투표, 역할 변경, 댓글 삭제가 서로의 집계 결과를 덮어쓰지 않게 한다.
async function lockProjection(client, productId) {
  const available = await projectionAvailable(client);
  if (available) await client.query(
    "SELECT pg_advisory_xact_lock(hashtext('lovetree-discover-projection'), hashtext($1))", [productId]
  );
  return available;
}

const activityFor = alias => `COALESCE((SELECT max(created_at) FROM lovetree_community_comments c
  WHERE c.product_id=${alias}.product_id AND c.share_id=${alias}.share_id
    AND c.target_kind='tree' AND c.status='visible'), ${alias}.created_at)`;

async function refreshActivity(client, productId, shareIds) {
  if (!shareIds.length) return;
  await client.query(
    `WITH changed AS (
       UPDATE lovetree_discover_projection p SET activity_at=${activityFor('p')}
       WHERE p.product_id=$1 AND p.share_id=ANY($2::text[])
       RETURNING product_id,share_id,activity_at
     )
     UPDATE lovetree_discover_week_rank r SET activity_at=c.activity_at FROM changed c
     WHERE (r.product_id,r.share_id)=(c.product_id,c.share_id)`,
    [productId, shareIds]
  );
}

async function refreshRanks(client, productId, shareIds) {
  if (!shareIds.length) return;
  await client.query(
    'DELETE FROM lovetree_discover_week_rank WHERE product_id=$1 AND share_id=ANY($2::text[])',
    [productId, shareIds]
  );
  await client.query(
    `INSERT INTO lovetree_discover_week_rank
       (product_id,share_id,week_start,votes,votes_without_ai,activity_at,created_at)
     SELECT p.product_id,p.share_id,date_trunc('week',v.voted_at + interval '9 hours','UTC') - interval '9 hours',
       count(*) FILTER (WHERE v.counted)::int,count(*) FILTER (WHERE v.counted AND ${countedVoterSql(true)})::int,p.activity_at,p.created_at
     FROM lovetree_discover_projection p
     JOIN lovetree_community_votes v ON v.product_id=p.product_id AND v.target_kind='tree' AND v.target_id=p.share_id
     WHERE p.product_id=$1 AND p.share_id=ANY($2::text[])
     GROUP BY p.product_id,p.share_id,3,p.activity_at,p.created_at`,
    [productId, shareIds]
  );
}

async function votesBySubject(client, productId, subjectId) {
  const { rows } = await client.query(
    "SELECT target_id FROM lovetree_community_votes WHERE product_id=$1 AND target_kind='tree' AND subject_id=$2",
    [productId, subjectId]
  );
  return rows.map(row => row.target_id);
}

async function commentsBySubject(client, productId, subjectId) {
  const { rows } = await client.query(
    "SELECT DISTINCT share_id FROM lovetree_community_comments WHERE product_id=$1 AND target_kind='tree' AND status='visible' AND subject_id=$2",
    [productId, subjectId]
  );
  return rows.map(row => row.share_id);
}

function orderChanges(client, productId) {
  return {
    refreshActivity: shareIds => refreshActivity(client, productId, shareIds),
    refreshRanks: shareIds => refreshRanks(client, productId, shareIds),
    votesBySubject: subjectId => votesBySubject(client, productId, subjectId),
    commentsBySubject: subjectId => commentsBySubject(client, productId, subjectId)
  };
}

const scopeOf = `FROM lovetree_shares s
  ${discoverTreeJoinsSql}
  WHERE s.product_id=$1 AND ${activeShareSql} AND ${joinedDiscoverOptInSql}`;

export function createDiscoverProjectionRepo(pool, { project = buildDiscoverSummary, onCommitted = () => {} } = {}) {
  async function orderFor(client, productId) {
    return await lockProjection(client, productId) ? orderChanges(client, productId) : null;
  }

  async function transaction(productId, work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const order = await orderFor(client, productId);
      const result = await work(client, order);
      await client.query('COMMIT');
      if (order) onCommitted();
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async function refreshSubject({ productId, subjectId, treeId = null }) {
    const outcome = await transaction(productId, async (client, order) => {
      if (!order) return { available: false, indexed: 0, skipped: 0 };
      const scope = [productId, subjectId, treeId];
      // 오류가 나도 이전 요약을 되살리지 않는다. 원본 문서와 공유행은 이 트랜잭션에서 쓰지 않는다.
      await client.query(
        `DELETE FROM lovetree_discover_projection
         WHERE product_id=$1 AND subject_id=$2 AND ($3::text IS NULL OR tree_id=$3)`, scope
      );
      await client.query('SAVEPOINT discover_projection');
      try {
        let modeSelect = '';
        if (shareModeColumnKnown() === 'present') modeSelect = ', s.mode';
        else if (shareModeColumnKnown() !== 'absent') {
          await client.query('SAVEPOINT share_mode_col');
          try {
            await client.query('SELECT mode FROM lovetree_shares WHERE false');
            modeSelect = ', s.mode';
            rememberShareModeColumn(true);
            await client.query('RELEASE SAVEPOINT share_mode_col');
          } catch (error) {
            if (!(error && (error.code === '42703' || error.code === '42P01'))) throw error;
            await client.query('ROLLBACK TO SAVEPOINT share_mode_col');
            rememberShareModeColumn(false);
          }
        }
        const { rows: shares } = await client.query(
          `SELECT s.share_id,s.tree_id,s.entry_moment_id,s.initial_view${modeSelect} ${scopeOf}
           AND s.subject_id=$2 AND ($3::text IS NULL OR s.tree_id=$3)`, scope
        );
        if (!shares.length) return { available: true, indexed: 0, skipped: 0 };
        const { rows: [workspace] } = await client.query(
          'SELECT doc, revision FROM lovetree_workspaces WHERE product_id=$1 AND subject_id=$2', scope.slice(0,2)
        );
        // #3192: 메모에서 옮겨 간 한마디·제목은 저장하는 요약과 찾기 글에도 넣지 않는다. 표가 없는 배포 구간에서는 메모도 없다.
        let memos = null;
        await client.query('SAVEPOINT closed_memos');
        try {
          memos = (await readClosedMemos(client, { productId, subjectIds: [subjectId] })).get(subjectId);
          await client.query('RELEASE SAVEPOINT closed_memos');
        } catch (error) {
          if (error?.code !== '42P01') throw error;
          await client.query('ROLLBACK TO SAVEPOINT closed_memos');
        }
        const scan = workspace ? readStoredDocument(withoutMemoHeads(workspace.doc, memos)) : null;
        // #2351: 색인 요약도 숨긴 순간을 뺀다(한 번의 조회로 묶는다). 표가 없는 배포 구간에서는 빈 집합.
        let hiddenByTree = null;
        try {
          const { rows: hiddenRows } = await client.query(
            `SELECT tree_id,moment_id FROM lovetree_community_hidden_moments WHERE product_id=$1 AND subject_id=$2`,
            [productId, subjectId]);
          hiddenByTree = new Map(shares.map(share => [share.tree_id, new Set()]));
          for (const row of hiddenRows) {
            const set = hiddenByTree.get(row.tree_id);
            if (set) set.add(row.moment_id);
          }
        } catch (error) {
          if (!(error && (error.code === '42P01' || error.code === '42703'))) throw error;
          hiddenByTree = null;
        }
        const summaries = [];
        for (const share of shares) {
          const source = { treeId: share.tree_id, entryMomentId: share.entry_moment_id, view: share.initial_view, subjectId };
          if (share.mode === 'video') source.mode = 'video';
          const hiddenIds = hiddenByTree?.get(share.tree_id) || null;
          const summary = scan && project(scan, source, { hiddenMomentIds: hiddenIds });
          if (!summary) continue;
          // 미리보기는 공개 카드와 같은 원본 판 번호로 저장한다.
          const viewData = buildDiscoverViews(scan, source, null, hiddenIds);
          summaries.push({
            share_id: share.share_id,
            card_json: JSON.stringify({ ...summary.card, viewData }),
            search_text: encodeDiscoverSearch(summary.searchText),
            emotions: summary.card.emotions,
            artist_keys: [...summary.artistNames.keys()],
            artist_names: Object.fromEntries(summary.artistNames)
          });
        }
        if (!summaries.length) return { available: true, indexed: 0, skipped: shares.length };
        const { rows } = await client.query(
          `INSERT INTO lovetree_discover_projection
              (product_id,share_id,subject_id,tree_id,workspace_revision,visibility_at,discover_at,
               created_at,activity_at,card_json,search_text,emotions,artist_keys,artist_names)
           SELECT s.product_id,s.share_id,s.subject_id,s.tree_id,$3,v.updated_at,d.updated_at,
             s.created_at,${activityFor('s')},p.card_json,p.search_text,p.emotions,p.artist_keys,p.artist_names
           ${scopeOf.replace('FROM lovetree_shares s',`FROM lovetree_shares s
             JOIN jsonb_to_recordset($4) p
               (share_id text, card_json text, search_text text, emotions text[], artist_keys text[], artist_names jsonb)
               USING (share_id)`)}
           AND s.subject_id=$2 RETURNING share_id`,
          [productId, subjectId, workspace.revision, JSON.stringify(summaries)]
        );
        await order.refreshRanks(rows.map(row => row.share_id));
        return { available: true, indexed: rows.length, skipped: shares.length - rows.length };
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT discover_projection');
        return { error };
      }
    });
    if (outcome.error) throw outcome.error;
    return outcome;
  }

  return {
    orderFor, transaction, refreshSubject, invalidateCounts: onCommitted,
    async backfill({ productId, apply = false }) {
      if (!await projectionAvailable(pool)) throw new Error('discover_projection_missing');
      if (!apply) {
        const { rows: [row] } = await pool.query(
          `SELECT count(DISTINCT s.subject_id)::int AS owners, count(*)::int AS shares ${scopeOf}`, [productId]
        );
        return row;
      }
      const totals = { owners: 0, indexed: 0, skipped: 0 };
      let after = '';
      for (;;) {
        const { rows } = await pool.query(
          `SELECT DISTINCT s.subject_id ${scopeOf}
           AND s.subject_id > $2 ORDER BY s.subject_id LIMIT 100`, [productId, after]
        );
        if (!rows.length) break;
        for (const { subject_id: subjectId } of rows) {
          const result = await refreshSubject({ productId, subjectId });
          if (!result.available) throw new Error('discover_projection_missing');
          totals.owners++;
          totals.indexed += result.indexed;
          totals.skipped += result.skipped;
          after = subjectId;
        }
      }
      await transaction(productId, async (client, order) => {
        if (!order) throw new Error('discover_projection_missing');
        await client.query(
          'INSERT INTO lovetree_discover_ready(product_id) VALUES($1) ON CONFLICT DO NOTHING', [productId]
        );
      });
      return totals;
    }
  };
}
