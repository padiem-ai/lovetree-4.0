import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { lockWorkspace } from './moderation-lock-postgres.js';

const SCHEMA_PATH = fileURLToPath(new URL('./schema.sql', import.meta.url));

export async function applySchema(executor) {
  await executor.query(await readFile(SCHEMA_PATH, 'utf8'));
}

const MARK_SQL = "xmin::text || '.' || revision";
const iso = value => (value instanceof Date ? value.toISOString() : String(value));

export function createWorkspaceRepo(pool) {
  async function commit(client, { productId, subjectId, doc, expectedRevision, clientKey, requestHash }) {
    const claim = await client.query(
      `INSERT INTO lovetree_request_claims (product_id, subject_id, client_key, request_hash, result_revision, result_saved_at)
       VALUES ($1, $2, $3, $4, NULL, NULL)
       ON CONFLICT (product_id, subject_id, client_key) DO NOTHING
       RETURNING client_key`,
      [productId, subjectId, clientKey, requestHash]
    );
    if (claim.rowCount === 0) {
      const existing = await client.query(
        `SELECT request_hash, result_revision, result_saved_at FROM lovetree_request_claims
         WHERE product_id = $1 AND subject_id = $2 AND client_key = $3`,
        [productId, subjectId, clientKey]
      );
      const row = existing.rows[0];
      if (!row || row.request_hash !== requestHash) return { status: 'keyConflict' };
      // 클레임과 저장 결과는 같은 트랜잭션에서 커밋된다. 커밋된 행에 결과가 비어 있는 상태는 성립하지 않는다.
      if (row.result_revision === null) throw new Error('claim without result');
      return { status: 'replayed', revision: Number(row.result_revision), savedAt: iso(row.result_saved_at) };
    }

    const write = expectedRevision === 0
      ? await client.query(
        `INSERT INTO lovetree_workspaces (product_id, subject_id, doc, revision, saved_at)
         VALUES ($1, $2, $3::jsonb, 1, now())
         ON CONFLICT (product_id, subject_id) DO NOTHING
         RETURNING revision, saved_at`,
        [productId, subjectId, JSON.stringify(doc)]
      )
      : await client.query(
        `UPDATE lovetree_workspaces SET doc = $3::jsonb, revision = revision + 1, saved_at = now()
         WHERE product_id = $1 AND subject_id = $2 AND revision = $4
         RETURNING revision, saved_at`,
        [productId, subjectId, JSON.stringify(doc), expectedRevision]
      );

    if (write.rowCount === 0) {
      const current = await client.query(
        `SELECT revision FROM lovetree_workspaces WHERE product_id = $1 AND subject_id = $2`,
        [productId, subjectId]
      );
      return { status: 'revisionConflict', currentRevision: current.rowCount ? Number(current.rows[0].revision) : 0 };
    }

    const { revision, saved_at: savedAt } = write.rows[0];
    await client.query(
      `UPDATE lovetree_request_claims SET result_revision = $4, result_saved_at = $5
       WHERE product_id = $1 AND subject_id = $2 AND client_key = $3`,
      [productId, subjectId, clientKey, revision, savedAt]
    );
    return { status: 'saved', revision: Number(revision), savedAt: iso(savedAt) };
  }

  return {
    async listAll({ productId }) {
      const { rows } = await pool.query(
        'SELECT subject_id, revision FROM lovetree_workspaces WHERE product_id = $1 ORDER BY subject_id',
        [productId]
      );
      return rows.map(row => ({ subjectId: row.subject_id, revision: Number(row.revision) }));
    },
    async load({ productId, subjectId }) {
      const { rows } = await pool.query(
        `SELECT doc, revision, saved_at FROM lovetree_workspaces WHERE product_id = $1 AND subject_id = $2`,
        [productId, subjectId]
      );
      const row = rows[0];
      if (!row) return null;
      return { revision: Number(row.revision), savedAt: iso(row.saved_at), doc: row.doc };
    },

    async pruneTrash({ productId, subjectId, revision, previous, keptIndices }) {
      // 활성 기록이 바뀌지 않으므로 판 번호와 공개 투영은 유지한다.
      return pool.query(`UPDATE lovetree_workspaces SET doc = jsonb_set(doc, '{trash}',
          COALESCE((SELECT jsonb_agg(item.value ORDER BY item.ordinality)
            FROM jsonb_array_elements(doc->'trash') WITH ORDINALITY AS item(value, ordinality)
            WHERE (item.ordinality - 1) = ANY($5::int[])), '[]'::jsonb))
        WHERE product_id = $1 AND subject_id = $2 AND revision = $3 AND doc->'trash' = $4::jsonb`,
      [productId, subjectId, revision, JSON.stringify(previous), keptIndices]);
    },

    async findClaim({ productId, subjectId, clientKey }) {
      const { rows } = await pool.query(
        'SELECT request_hash, result_revision, result_saved_at FROM lovetree_request_claims WHERE product_id = $1 AND subject_id = $2 AND client_key = $3',
        [productId, subjectId, clientKey]
      );
      const row = rows[0];
      return row ? { requestHash: row.request_hash, revision: Number(row.result_revision), savedAt: iso(row.result_saved_at) } : null;
    },

    // 공개 목록에서 같은 제품의 문서를 계정별 한 번에 읽는다.
    async loadMany({ productId, subjectIds }) {
      const ids = [...new Set(subjectIds)];
      if (!ids.length) return new Map();
      const { rows } = await pool.query(
        'SELECT subject_id, doc, revision, saved_at FROM lovetree_workspaces WHERE product_id = $1 AND subject_id = ANY($2::text[])',
        [productId, ids]
      );
      return new Map(rows.map(row => [row.subject_id, { revision: Number(row.revision), savedAt: iso(row.saved_at), doc: row.doc }]));
    },

    // #3135: 사람마다 기록이 바뀌었는지 알아보는 표식. 문서는 읽지 않는다.
    // xmin 은 그 줄을 마지막으로 쓴 거래 번호라 판 번호를 올리지 않는 쓰기도 놓치지 않는다.
    async publicMarks({ productId, subjectIds }) {
      const { rows } = await pool.query(
        `SELECT subject_id, ${MARK_SQL} AS mark FROM lovetree_workspaces WHERE product_id = $1 AND subject_id = ANY($2::text[])`,
        [productId, [...new Set(subjectIds)]]
      );
      return new Map(rows.map(row => [row.subject_id, row.mark]));
    },
    // 문서와 그 문서의 표식을 한 번에 읽는다. 둘은 같은 순간의 것이다.
    async loadMarked({ productId, subjectIds }) {
      const { rows } = await pool.query(
        `SELECT subject_id, doc, ${MARK_SQL} AS mark FROM lovetree_workspaces WHERE product_id = $1 AND subject_id = ANY($2::text[])`,
        [productId, [...new Set(subjectIds)]]
      );
      return new Map(rows.map(row => [row.subject_id, { doc: row.doc, mark: row.mark }]));
    },

    async getTreeSaveCount({ productId, subjectId, treeId }) {
      try {
        const { rows } = await pool.query(
          'SELECT save_count FROM lovetree_tree_save_counts WHERE product_id=$1 AND subject_id=$2 AND tree_id=$3',
          [productId, subjectId, treeId]
        );
        return Number(rows[0]?.save_count ?? 0);
      } catch (error) {
        // Migration deployment may lag the application rollout; this read is additive.
        if (error?.code === '42P01') return 0;
        throw error;
      }
    },
    async commit(input) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await lockWorkspace(client,input.productId,input.subjectId);
        const outcome = await commit(client, input);
        if (outcome.status === 'saved' && input.treeSaveCount) {
          const { subjectId: ownerSubjectId, treeId } = input.treeSaveCount;
          await client.query(
            `INSERT INTO lovetree_tree_save_counts (product_id,subject_id,tree_id,save_count,updated_at)
             VALUES ($1,$2,$3,1,now())
             ON CONFLICT (product_id,subject_id,tree_id) DO UPDATE
             SET save_count=lovetree_tree_save_counts.save_count+1, updated_at=now()`,
            [input.productId, ownerSubjectId, treeId]
          );
        }
        // 작업 기록과 같은 트랜잭션에서만 순간 값을 옮긴다. 되묻기와 판 충돌은 옮기지 않는다.
        if (outcome.status === 'saved' && typeof input.alongside === 'function') await input.alongside(client);
        if (outcome.status === 'saved' || outcome.status === 'replayed') await client.query('COMMIT');
        else await client.query('ROLLBACK');
        return outcome;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },

    async end() { await pool.end(); }
  };
}

export async function createPool(databaseUrl, options = {}) {
  const pg = await import('pg');
  const { Pool } = pg.default ?? pg;
  return new Pool({ connectionString: databaseUrl, ...options });
}
