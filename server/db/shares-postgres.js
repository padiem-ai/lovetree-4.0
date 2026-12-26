import { createTreeDiscoverRepo, writeTreeDiscover } from './tree-discover-postgres.js';
import { createTreeVisibilityRepo, lockTreeShares, writeTreeVisibility } from './tree-visibility-postgres.js';
import { lockWorkspace, moderationTransaction } from './moderation-lock-postgres.js';
import { hiddenTreeSql, pendingDeletionOwnerSql, suspendedOwnerSql } from './social-visibility-sql.js';
import { SHARE_LIST_PAGE_SIZE, decodeShareListCursor, encodeShareListCursor } from '../share-list-pagination.js';
import { ApiError } from '../errors.js';

const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
const row = value => {
  if (!value) return null;
  const mapped = {
    shareId: value.share_id, subjectId: value.subject_id, treeId: value.tree_id,
    entryMomentId: value.entry_moment_id, view: value.initial_view, status: value.status,
    createdAt: iso(value.created_at), revokedAt: iso(value.revoked_at),
    discoverable: value.discoverable === true, discoverableAt: iso(value.discoverable_at),
    origin: value.origin || 'owner', momentCount: Number(value.moment_count ?? 0),
    // #2440: 주인 나라(서버 내부 전용 — 공유 요약·공개 응답에는 넣지 않는다).
    ownerCountryCode: value.owner_country_code || ''
  };
  if (value.mode === 'video') mapped.mode = 'video';
  return mapped;
};
const shareMode = input => input?.mode === 'video' ? 'video' : 'memo';
// 기다리는 사이에 삭제된 트리는 거부한다. 문서 쓰기·운영 판정과는 배타적이고 다른 트리의 같은 읽기는 허용한다.
async function lockOwnedTree(client, { productId, subjectId, treeId }) {
  const owner = await client.query(
    `SELECT 1 FROM lovetree_workspaces WHERE product_id=$1 AND subject_id=$2
     AND doc->'trees' @> jsonb_build_array(jsonb_build_object('id', $3::text)) FOR SHARE`,
    [productId, subjectId, treeId]);
  if (!owner.rowCount) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
}
// 같은 트리 잠금 안에서 처음 본 공개 행(xmin과 갱신 시각)을 대조한다. 행이 없으면 나만 보기다.
async function checkedVisibility(client, input, expected) {
  const current = await createTreeVisibilityRepo(client).getForModeration(input);
  if (expected && (current.visibility !== expected.visibility || current.version !== expected.version)) return null;
  return current.visibility;
}
// 트리 잠금을 잡은 뒤 호출한다. 개별 취소와도 엇갈리지 않도록 커밋까지 해당 행을 지킨다.
async function activeShare(client, { productId, subjectId, treeId }, shareId) {
  const { rows } = await client.query(`SELECT * FROM lovetree_shares
    WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND share_id=$4 AND status='active' FOR SHARE`,
    [productId, subjectId, treeId, shareId]);
  return rows[0];
}
async function activeVideoShare(client, input) {
  await client.query('SAVEPOINT share_video_lookup');
  try {
    const found = await client.query(
      `SELECT * FROM lovetree_shares
       WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND status='active' AND mode='video'
       LIMIT 1 FOR SHARE`,
      [input.productId, input.subjectId, input.treeId]
    );
    await client.query('RELEASE SAVEPOINT share_video_lookup');
    return found.rows[0] || null;
  } catch (error) {
    if (error?.code !== '42703' && error?.code !== '42P01') throw error;
    await client.query('ROLLBACK TO SAVEPOINT share_video_lookup');
    return null;
  }
}
async function insertVideoShare(client, input) {
  await client.query('SAVEPOINT share_video_insert');
  try {
    const inserted = await client.query(
      `INSERT INTO lovetree_shares (product_id, share_id, subject_id, tree_id, entry_moment_id, initial_view, moment_count, owner_country_code, mode)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (product_id, share_id) DO NOTHING RETURNING *`,
      [input.productId, input.shareId, input.subjectId, input.treeId, input.entryMomentId, input.view, input.momentCount ?? 0, input.ownerCountryCode || null, 'video']
    );
    await client.query('RELEASE SAVEPOINT share_video_insert');
    return inserted;
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT share_video_insert');
    if (error?.code === '42703' || error?.code === '42P01') {
      throw new ApiError(503, 'share_mode_unavailable', '영상만 링크는 아직 만들 수 없어요.');
    }
    if (error?.code === '23505') {
      const existing = await activeVideoShare(client, input);
      return { rows: existing ? [existing] : [], reused: true };
    }
    throw error;
  }
}
async function withTransaction(pool, work) {
  if (typeof pool.transaction === 'function') return pool.transaction(work);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
function insertMemoShare(client, input) {
  return client.query(
    `INSERT INTO lovetree_shares (product_id, share_id, subject_id, tree_id, entry_moment_id, initial_view, moment_count, owner_country_code)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (product_id, share_id) DO NOTHING RETURNING *`,
    [input.productId,input.shareId,input.subjectId,input.treeId,input.entryMomentId,input.view,input.momentCount ?? 0,input.ownerCountryCode || null]
  );
}
export function createShareRepo(pool) {
  const treeTransaction = (input, work) => withTransaction(pool, async client => {
    await lockTreeShares(client, input);
    return work(client);
  });
  return {
    // 최신 원본과 공유행·소개 동의 정리를 한 트랜잭션에서 맞춘다.
    async withCurrentWorkspace({ productId, subjectId }, sync) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const { rows } = await client.query(
          'SELECT doc FROM lovetree_workspaces WHERE product_id=$1 AND subject_id=$2 FOR UPDATE',
          [productId, subjectId]
        );
        const result = rows.length ? await sync(rows[0].doc, createShareRepo(client), createTreeDiscoverRepo(client)) : undefined;
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    // 공개·소개·운영 숨김·활성 주소를 한 문장으로 읽는다. 메모 열쇠는 유무만 읽는다.
    async readTreeAccess({ productId, subjectId, treeId }) {
      const { rows } = await pool.query(`WITH target AS (
          SELECT product_id, subject_id, $3::text AS tree_id FROM lovetree_workspaces
          WHERE product_id=$1 AND subject_id=$2 AND doc->'trees' @> jsonb_build_array(jsonb_build_object('id', $3::text))
        )
        SELECT s.*, v.visibility, d.discover, m.state->>'memoKey' <> '' AS with_memo,
          (${hiddenTreeSql('$1', '$2', '$3')} OR ${suspendedOwnerSql('$1', '$2')} OR ${pendingDeletionOwnerSql('$1', '$2')}) AS hidden,
          (SELECT count(*)::int FROM lovetree_community_hidden_moments
            WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3) AS hidden_count
        FROM target t
        LEFT JOIN lovetree_tree_visibility v USING (product_id,subject_id,tree_id)
        LEFT JOIN lovetree_tree_discover d USING (product_id,subject_id,tree_id)
        LEFT JOIN lovetree_shares s ON s.product_id=t.product_id AND s.subject_id=t.subject_id AND s.tree_id=t.tree_id AND s.status='active'
        LEFT JOIN lovetree_v5_share_state m ON m.product_id=s.product_id AND m.subject_id=s.subject_id AND m.share_id=s.share_id
        ORDER BY s.created_at DESC, s.share_id DESC`, [productId, subjectId, treeId]);
      const state = rows[0];
      if (!state) return null;
      return {
        visibility: state.visibility === 'public' ? 'public' : 'private', discover: state.discover === true,
        moderationHidden: !!state.share_id && state.hidden === true, hiddenMomentCount: state.hidden_count,
        shares: rows.filter(item => item.share_id).map(item => ({ ...row(item), withMemo: item.with_memo === true }))
      };
    },
    async changeTreeAccess(input) {
      return treeTransaction(input, async client => {
        await lockOwnedTree(client, input);
        if (input.closeLinks !== true) {
          const reservation = input.discover && !input.shareId && !!input.expectedVisibility;
          if (!reservation && !await activeShare(client, input, input.shareId)) return null;
          const previousVisibility = await checkedVisibility(client, input, input.expectedVisibility);
          if (!previousVisibility) return null;
          if (input.discover) {
            if (!reservation && previousVisibility !== 'public') return null;
            await writeTreeDiscover(client, input);
          } else await writeTreeVisibility(client, input);
          return { previousVisibility };
        }
        const keys = [input.productId, input.subjectId, input.treeId];
        await client.query(`DELETE FROM lovetree_share_previews
          WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND consumed_at IS NULL`, keys);
        const closed = await client.query(`UPDATE lovetree_shares SET status='revoked', revoked_at=COALESCE(revoked_at,now()), updated_at=now()
          WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND status='active'`, keys);
        await writeTreeVisibility(client, { ...input, visibility: 'private' });
        await writeTreeDiscover(client, { ...input, discover: false });
        return { closedLinks: closed.rowCount };
      });
    },
    async create(input) {
      return treeTransaction(input, async client => row((await insertMemoShare(client, input)).rows[0]));
    },
    async createPreview(input, ensure) {
      return treeTransaction(input, async client => {
        if (ensure && await checkedVisibility(client, input, ensure.expectedVisibility) !== 'public') return false;
        await client.query(
          `INSERT INTO lovetree_share_previews (token_hash, product_id, subject_id, tree_id, request_hash, expires_at)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [input.tokenHash,input.productId,input.subjectId,input.treeId,input.requestHash,input.expiresAt]
        );
        return true;
      });
    },
    async createShareWithPreview(input, { ensure, requiredShareId } = {}) {
      return treeTransaction(input, async client => {
        if (ensure || requiredShareId) await lockOwnedTree(client, input);
        if (requiredShareId && !await activeShare(client, input, requiredShareId)) return { status: 'changed' };
        if (ensure) {
          if (await checkedVisibility(client, input, ensure.expectedVisibility) !== 'public') return { status: 'changed' };
          if (ensure.requireDiscover && !(await createTreeDiscoverRepo(client).get(input)).discover) return { status: 'stale' };
        }
        const found = await client.query(
          'SELECT * FROM lovetree_share_previews WHERE token_hash=$1 AND product_id=$2 FOR UPDATE',
          [input.tokenHash,input.productId]
        );
        const preview = found.rows[0];
        if (!preview) return {status:'missing'};
        if (preview.subject_id !== input.subjectId) return {status:'forbidden'};
        // 소비된 토큰도 유효 시간과 같은 요청 내용이 확인될 때에만 재응답한다.
        if (new Date(preview.expires_at).getTime() <= (input.now ?? Date.now())) return {status:'expired'};
        if (preview.tree_id !== input.treeId || preview.request_hash !== input.requestHash) return {status:'stale'};
        if (preview.consumed_at) {
          if (!preview.result_share_id) return {status:'stale'};
          const existing = await activeShare(client, input, preview.result_share_id);
          return existing ? {status:'replayed',share:row(existing)} : {status:'stale'};
        }
        const mode = shareMode(input);
        if (mode === 'video' || ensure) {
          const existing = mode === 'video' ? await activeVideoShare(client, input) : (await client.query(
            `SELECT * FROM lovetree_shares WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND status='active'
             ORDER BY created_at DESC, share_id DESC LIMIT 1 FOR SHARE`,
            [input.productId, input.subjectId, input.treeId])).rows[0];
          if (existing) {
            await client.query('UPDATE lovetree_share_previews SET consumed_at=now(), result_share_id=$2 WHERE token_hash=$1', [input.tokenHash, existing.share_id]);
            return {status:'replayed', share: row(existing)};
          }
        }
        const inserted = mode === 'video'
          ? await insertVideoShare(client, input)
          : await insertMemoShare(client, input);
        if (!inserted.rows[0]) return {status:'collision'};
        const shareId = inserted.rows[0].share_id;
        await client.query('UPDATE lovetree_share_previews SET consumed_at=now(), result_share_id=$2 WHERE token_hash=$1', [input.tokenHash, shareId]);
        return {status: inserted.reused ? 'replayed' : 'created', share: row(inserted.rows[0])};
      });
    },
    async prunePreviews() {
      await pool.query("DELETE FROM lovetree_share_previews WHERE expires_at < now() - interval '1 day'");
    },
    async load({productId,shareId}) {
      const result = await pool.query('SELECT * FROM lovetree_shares WHERE product_id=$1 AND share_id=$2',[productId,shareId]);
      return row(result.rows[0]);
    },
    async loadMany({productId,shareIds}) {
      const result = await pool.query('SELECT * FROM lovetree_shares WHERE product_id=$1 AND share_id=ANY($2::text[])',[productId,shareIds]);
      return new Map(result.rows.map(value => [value.share_id,row(value)]));
    },
    // 기본은 최신 50개(공유 상태 목록용). activeOnly 는 살아 있는 공유 행을 상한 없이 전부 읽는다 —
    // 저장 뒤 순간 수 갱신이 최신 50개 밖의 공유를 놓치지 않게 한다(#1916 35번).
    async list({productId,subjectId,activeOnly=false}) {
      const result = activeOnly
        ? await pool.query("SELECT * FROM lovetree_shares WHERE product_id=$1 AND subject_id=$2 AND status='active' ORDER BY created_at DESC",[productId,subjectId])
        : await pool.query('SELECT * FROM lovetree_shares WHERE product_id=$1 AND subject_id=$2 ORDER BY created_at DESC LIMIT 50',[productId,subjectId]);
      return result.rows.map(row);
    },
    // 공유 관리 화면만 50개씩 이어 읽는다. 날짜가 같은 행도 ID로 순서를 고정한다.
    async listPage({productId,subjectId,cursor=null}) {
      const after = decodeShareListCursor(cursor);
      const result = await pool.query(
        `SELECT *, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS page_created_at
         FROM lovetree_shares
         WHERE product_id=$1 AND subject_id=$2
           AND ($3::timestamptz IS NULL OR (created_at, share_id) < ($3::timestamptz, $4::text))
         ORDER BY created_at DESC, share_id DESC
         LIMIT $5`,
        [productId,subjectId,after?.createdAt??null,after?.shareId??null,SHARE_LIST_PAGE_SIZE+1]
      );
      const page = result.rows.slice(0,SHARE_LIST_PAGE_SIZE);
      const tail = page.at(-1);
      return {rows:page.map(row),nextCursor:result.rows.length>SHARE_LIST_PAGE_SIZE
        ? encodeShareListCursor({createdAt:tail.page_created_at,shareId:tail.share_id}) : null};
    },
    async setDiscoverable({productId,subjectId,shareId,discoverable}) {
      const result = await pool.query(
        `UPDATE lovetree_shares SET discoverable=$4, discoverable_at=CASE WHEN $4 THEN COALESCE(discoverable_at,now()) ELSE NULL END, updated_at=now()
         WHERE product_id=$1 AND subject_id=$2 AND share_id=$3 AND status='active' RETURNING *`,
        [productId,subjectId,shareId,discoverable]
      );
      return row(result.rows[0]);
    },
    async revoke({productId,subjectId,shareId}) {
      return moderationTransaction(pool, async client => {
        await lockWorkspace(client, productId, subjectId);
        const result = await client.query(
          `UPDATE lovetree_shares SET status='revoked', revoked_at=COALESCE(revoked_at,now()), updated_at=now()
           WHERE product_id=$1 AND subject_id=$2 AND share_id=$3 RETURNING *`,
          [productId,subjectId,shareId]
        );
        return row(result.rows[0]);
      });
    },
    // #538: 저장 성공 뒤 같은 훅에서 순간 수를 갱신한다(주인이 만든 행도 함께).
    async updateMomentCount({productId,subjectId,treeId,momentCount}) {
      const result = await pool.query(
        `UPDATE lovetree_shares SET moment_count=$4, updated_at=now()
         WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3 AND status='active'`,
        [productId,subjectId,treeId,momentCount]
      );
      return result.rowCount;
    },
    // #2440: 나라 설정을 저장하면 그 회원의 활성 공유 행을 함께 맞춘다(같은 값이면 건드리지 않는다).
    async updateOwnerCountry({productId,subjectId,countryCode}) {
      const result = await pool.query(
        `UPDATE lovetree_shares SET owner_country_code=$3, updated_at=now()
         WHERE product_id=$1 AND subject_id=$2 AND status='active' AND owner_country_code IS DISTINCT FROM $3`,
        [productId,subjectId,countryCode || null]
      );
      return result.rowCount;
    },
    // #538: 문서에서 사라진 트리의 공유 행은 즉시 내린다(주인이 지우면 바로 내려감).
    // 주인이 만든 행(과 예전 자동 행)을 함께 내린다 — 트리가 없는 공유 행(유령)을 남기지 않는다.
    async revokeSharesNotIn({productId,subjectId,treeIds}) {
      const result = await pool.query(
        `UPDATE lovetree_shares SET status='revoked', revoked_at=COALESCE(revoked_at,now()), updated_at=now()
         WHERE product_id=$1 AND subject_id=$2 AND status='active' AND NOT (tree_id = ANY($3))`,
        [productId,subjectId,treeIds]
      );
      return result.rowCount;
    }
  };
}
