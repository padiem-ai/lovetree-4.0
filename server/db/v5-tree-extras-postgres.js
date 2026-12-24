// #3000 묶음 C: 러브트리 5(/v5/) 트리 전용 값 저장소(표 lovetree_v5_tree_extras).
import { ApiError } from '../errors.js';
import { closedMemos } from '../memo-heads.js';
import { planMomentValueMoves } from '../moment-extras-move.js';
import { EXTRA_ROOM, orderedLooks, storedBytes } from '../kept-values.js';
// 표는 5 전용이다(4.1 은 읽지 않는다). 주인(subject_id)만 쓰고, 공개 읽기는 서비스가 4.x 공개 규칙으로 거른다.
// 표가 아직 없는 구간(마이그레이션 적용 전)에는 읽기는 null, 쓰기는 missing 표시로 알린다 — 다른 화면이 죽지 않게.
export const V5_TREE_EXTRAS_TABLE = 'lovetree_v5_tree_extras';
const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
const missingTable = error => error?.code === '42P01' && String(error.message || '').includes(V5_TREE_EXTRAS_TABLE);

const COLUMNS = `product_id, subject_id, tree_id, skin, genre, memo_open, memo_take,
  anniversary_date::text AS anniversary_date, stay_moment_key, extra, updated_at, (updated_at AT TIME ZONE 'UTC')::text AS version`;
// 읽은 문서의 판이 그대로일 때만 없앤다: 읽은 뒤에 끝난 저장이 새로 만든 값을 건드리지 않게.
const SAME_REVISION = n => `($${n}::bigint IS NULL OR EXISTS (
                SELECT 1 FROM lovetree_workspaces w WHERE w.product_id = $1 AND w.subject_id = $2 AND w.revision = $${n}::bigint))`;

function extrasOf(row) {
  const extra = row.extra && typeof row.extra === 'object' && !Array.isArray(row.extra) ? row.extra : {};
  const out = {
    treeId: row.tree_id,
    skin: row.skin || '',
    genre: row.genre || '',
    memoOpen: row.memo_open === true,
    memoTake: row.memo_open === true && row.memo_take === true,
    anniversaryDate: row.anniversary_date || null,
    stayMomentKey: row.stay_moment_key || '',
    kind: typeof extra.kind === 'string' ? extra.kind : '',
    play: extra.play && typeof extra.play === 'object' && !Array.isArray(extra.play) ? extra.play : null,
    looks: extra.looks && typeof extra.looks === 'object' && !Array.isArray(extra.looks) ? extra.looks : {},
    loose: Array.isArray(extra.loose) ? extra.loose : [],
    moments: extra.moments && typeof extra.moments === 'object' && !Array.isArray(extra.moments) ? extra.moments : {},
    updatedAt: iso(row.updated_at)
  };
  // 이 줄을 읽은 판. 저장할 때 견주는 데만 쓰고 응답에는 싣지 않는다.
  return Object.defineProperty(out, 'version', { value: row.version ?? undefined });
}

function paramsOf({ productId, subjectId, treeId, extras }) {
  return [
    productId, subjectId, treeId,
    extras.skin || '', extras.genre || '', extras.memoOpen === true, extras.memoOpen === true && extras.memoTake === true,
    extras.anniversaryDate ?? null, extras.stayMomentKey || '',
    JSON.stringify(extras.extra && typeof extras.extra === 'object' ? extras.extra : {})
  ];
}

// #3192: 사람 → 트리 → 순간 → 나만 보는 글(닫힌 메모와 떼어 둔 메모). 글이 있는 줄만 읽는다.
export async function readClosedMemos(client, { productId, subjectIds }) {
  const out = new Map(), ids = [...new Set((subjectIds || []).filter(id => typeof id === 'string' && id))];
  if (!ids.length) return out;
  const { rows } = await client.query(
    `SELECT subject_id, tree_id, memo_open, extra->'moments' AS moments, extra->'loose' AS loose
       FROM ${V5_TREE_EXTRAS_TABLE}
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

export function createV5TreeExtrasRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    async closedMemos(input) {
      try { return await readClosedMemos(pool, input); }
      catch (error) { if (missingTable(error)) return new Map(); throw error; }
    },
    // 한 트리 전용 값(주인 기준). 없으면 null.
    async get({ productId, subjectId, treeId }) {
      try {
        const { rows } = await pool.query(
          `SELECT ${COLUMNS} FROM ${V5_TREE_EXTRAS_TABLE}
            WHERE product_id = $1 AND subject_id = $2 AND tree_id = $3`,
          [productId, subjectId, treeId]
        );
        return rows[0] ? extrasOf(rows[0]) : null;
      } catch (error) {
        if (missingTable(error)) return null;
        throw error;
      }
    },
    // 한 트리 전용 값 저장(있으면 바꾸고 없으면 만든다). updated_at 은 쓸 때마다 지금.
    // seen 을 주면(읽은 판, 줄이 없었으면 null) 그사이 바뀐 줄은 덮지 않고 conflict 로 알린다.
    async save({ productId, subjectId, treeId, extras, seen }) {
      const params = paramsOf({ productId, subjectId, treeId, extras });
      try {
        if (seen !== undefined) {
          const { rows } = seen === null
            ? await pool.query(
              `INSERT INTO ${V5_TREE_EXTRAS_TABLE}
                 (product_id, subject_id, tree_id, skin, genre, memo_open, memo_take, anniversary_date, stay_moment_key, extra, updated_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, $10::jsonb, now())
               ON CONFLICT (product_id, subject_id, tree_id) DO NOTHING
               RETURNING ${COLUMNS}`,
              params
            )
            : await pool.query(
              `UPDATE ${V5_TREE_EXTRAS_TABLE} SET
                 skin = $4, genre = $5, memo_open = $6, memo_take = $7, anniversary_date = $8::date, stay_moment_key = $9,
                 extra = $10::jsonb, updated_at = now()
               WHERE product_id = $1 AND subject_id = $2 AND tree_id = $3 AND (updated_at AT TIME ZONE 'UTC')::text = $11
               RETURNING ${COLUMNS}`,
              [...params, seen]
            );
          return rows[0] ? { missing: false, extras: extrasOf(rows[0]) } : { missing: false, conflict: true, extras: null };
        }
        const { rows } = await pool.query(
          `INSERT INTO ${V5_TREE_EXTRAS_TABLE}
             (product_id, subject_id, tree_id, skin, genre, memo_open, memo_take, anniversary_date, stay_moment_key, extra, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, $10::jsonb, now())
           ON CONFLICT (product_id, subject_id, tree_id) DO UPDATE SET
             skin = EXCLUDED.skin, genre = EXCLUDED.genre, memo_open = EXCLUDED.memo_open, memo_take = EXCLUDED.memo_take,
             anniversary_date = EXCLUDED.anniversary_date, stay_moment_key = EXCLUDED.stay_moment_key,
             extra = EXCLUDED.extra, updated_at = now()
           RETURNING ${COLUMNS}`,
          params
        );
        return { missing: false, extras: rows[0] ? extrasOf(rows[0]) : null };
      } catch (error) {
        if (missingTable(error)) return { missing: true, extras: null };
        throw error;
      }
    },
    // 기기에만 있던 값을 처음 올릴 때: 이미 서버 값이 있으면 바꾸지 않는다(서버 우선).
    async insertIfAbsent({ productId, subjectId, treeId, extras }) {
      try {
        const { rowCount } = await pool.query(
          `INSERT INTO ${V5_TREE_EXTRAS_TABLE}
             (product_id, subject_id, tree_id, skin, genre, memo_open, memo_take, anniversary_date, stay_moment_key, extra, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, $10::jsonb, now())
           ON CONFLICT (product_id, subject_id, tree_id) DO NOTHING`,
          paramsOf({ productId, subjectId, treeId, extras })
        );
        return { missing: false, created: rowCount === 1 };
      } catch (error) {
        if (missingTable(error)) return { missing: true, created: false };
        throw error;
      }
    },
    // 이 계정에 트리 전용 값이 하나라도 있는가 — 트리 삭제 훅이 워크스페이스를 읽을지 먼저 가리는 값싼 확인.
    async hasAny({ productId, subjectId }) {
      try {
        const { rows } = await pool.query(
          `SELECT EXISTS (SELECT 1 FROM ${V5_TREE_EXTRAS_TABLE}
                           WHERE product_id = $1 AND subject_id = $2) AS present`,
          [productId, subjectId]
        );
        return !!rows[0]?.present;
      } catch (error) {
        if (missingTable(error)) return false;
        throw error;
      }
    },
    // 워크스페이스에도 최근 삭제에도 없는 트리의 줄을 없앤다. treeIds 가 비면 이 계정 줄을 모두 없앤다.
    async deleteForMissingTrees({ productId, subjectId, treeIds = [], revision = null }) {
      try {
        const ids = (Array.isArray(treeIds) ? treeIds : []).filter(id => typeof id === 'string' && id);
        const { rowCount } = await pool.query(
          `DELETE FROM ${V5_TREE_EXTRAS_TABLE}
            WHERE product_id = $1 AND subject_id = $2
              AND NOT (tree_id = ANY($3::text[]))
              AND ${SAME_REVISION(4)}`,
          [productId, subjectId, ids, revision]
        );
        return rowCount || 0;
      } catch (error) {
        if (missingTable(error)) return 0;
        throw error;
      }
    },
    // 줄마다 값이 있는 순간 번호. plain 은 순간의 값 말고는 비어 있는 줄, ordered 는 서버만 보는 차례(looks.keptOrder)가 있는 줄이다.
    async valueKeys({ productId, subjectId }) {
      try {
        const { rows } = await pool.query(
          `SELECT tree_id, COALESCE(extra->'looks' ? 'keptOrder', false) AS ordered,
                  (skin = '' AND genre = '' AND NOT memo_open AND anniversary_date IS NULL AND (extra - 'moments'::text) = '{}'::jsonb) AS plain,
                  ARRAY(SELECT jsonb_object_keys(CASE WHEN jsonb_typeof(extra->'moments') = 'object' THEN extra->'moments' ELSE '{}'::jsonb END)) AS moment_ids
             FROM ${V5_TREE_EXTRAS_TABLE} WHERE product_id = $1 AND subject_id = $2`,
          [productId, subjectId]
        );
        return rows.map(row => ({ treeId: row.tree_id, momentIds: row.moment_ids || [], plain: row.plain === true, ordered: row.ordered === true }));
      } catch (error) {
        if (missingTable(error)) return [];
        throw error;
      }
    },
    // 완전히 삭제한 순간의 값만 뺀다. 다른 칸은 읽어 와 다시 쓰지 않으므로 그사이의 저장을 덮지 않는다.
    async dropValues({ productId, subjectId, treeId, momentIds = [], bare = false, clearOrder = false, revision = null }) {
      const moments = `(CASE WHEN jsonb_typeof(extra->'moments') = 'object' THEN extra->'moments' ELSE '{}'::jsonb END) - $4::text[]`;
      try {
        const { rowCount } = await pool.query(bare
          ? `UPDATE ${V5_TREE_EXTRAS_TABLE} SET
               skin = '', genre = '', memo_open = false, memo_take = false, anniversary_date = NULL, stay_moment_key = '',
               extra = jsonb_build_object('moments', ${moments}), updated_at = now()
             WHERE product_id = $1 AND subject_id = $2 AND tree_id = $3 AND ${SAME_REVISION(5)}`
          : `UPDATE ${V5_TREE_EXTRAS_TABLE} SET
               stay_moment_key = CASE WHEN stay_moment_key = ANY($4::text[]) THEN '' ELSE stay_moment_key END,
               extra = jsonb_set(CASE WHEN $6::boolean THEN extra #- '{looks,keptOrder}' ELSE extra END, '{moments}', ${moments}, true), updated_at = now()
             WHERE product_id = $1 AND subject_id = $2 AND tree_id = $3 AND ${SAME_REVISION(5)}`,
        bare ? [productId, subjectId, treeId, momentIds, revision] : [productId, subjectId, treeId, momentIds, revision, clearOrder]);
        return rowCount || 0;
      } catch (error) {
        if (missingTable(error)) return 0;
        throw error;
      }
    },
    // 작업 기록 저장과 같은 연결에서, 순간이 최근 삭제로 가거나 돌아온 트리의 보는 차례를 적는다.
    async keepOrders({ productId, subjectId, jobs }, client) {
      if (!client || typeof client.query !== 'function') throw new Error('order requires the workspace transaction');
      await client.query('SAVEPOINT extras_order');
      try {
        const { rows } = await client.query(
          `SELECT tree_id, extra FROM ${V5_TREE_EXTRAS_TABLE}
            WHERE product_id = $1 AND subject_id = $2 AND tree_id = ANY($3::text[])
            ORDER BY tree_id
            FOR UPDATE`,
          [productId, subjectId, jobs.map(job => job.treeId)]
        );
        for (const row of rows) {
          const looks = orderedLooks(row.extra?.looks, jobs.find(job => job.treeId === row.tree_id));
          if (!looks || storedBytes({ ...row.extra, looks }) > EXTRA_ROOM) continue;
          await client.query(
            `UPDATE ${V5_TREE_EXTRAS_TABLE} SET extra = jsonb_set(extra, '{looks}', $4::jsonb, true), updated_at = now()
              WHERE product_id = $1 AND subject_id = $2 AND tree_id = $3`,
            [productId, subjectId, row.tree_id, JSON.stringify(looks)]
          );
        }
        await client.query('RELEASE SAVEPOINT extras_order');
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT extras_order');
        await client.query('RELEASE SAVEPOINT extras_order');
        // 차례를 적지 못해도 삭제와 되돌리기는 이어 간다. 값은 그대로 남는다.
        if (!missingTable(error)) console.error('[lovetree-v5-tree-extras] 보는 차례를 적지 못함', error?.code || error?.name || 'error');
      }
    },
    // 작업 기록 저장과 같은 연결에서, 옮긴 순간의 값만 받는 트리로 옮긴다.
    // 보는 방식·머무는 순간은 그대로 둔다. 받는 트리에 그 번호가 있으면 덮지 않는다.
    // 표가 없으면(42P01) 이 조회만 되돌리고, 작업 기록 저장 트랜잭션은 계속 커밋할 수 있게 한다.
    async moveMomentValues({ productId, subjectId, moves, liveTreeIds = null }, client) {
      if (!client || typeof client.query !== 'function') throw new Error('move requires the workspace transaction');
      if (!Array.isArray(moves) || !moves.length) return { updates: 0, inserts: 0 };
      const treeIds = [...new Set(moves.flatMap(move => [move?.from, move?.to]).filter(id => typeof id === 'string' && id))].sort();
      await client.query('SAVEPOINT extras_move');
      try {
        const { rows } = await client.query(
          `SELECT tree_id, memo_open, extra FROM ${V5_TREE_EXTRAS_TABLE}
            WHERE product_id = $1 AND subject_id = $2 AND tree_id = ANY($3::text[])
            ORDER BY tree_id
            FOR UPDATE`,
          [productId, subjectId, treeIds]
        );
        const stored = new Map();
        for (const row of rows) {
          const extra = row.extra && typeof row.extra === 'object' && !Array.isArray(row.extra) ? row.extra : {};
          const moments = extra.moments && typeof extra.moments === 'object' && !Array.isArray(extra.moments) ? extra.moments : {};
          const loose = Array.isArray(extra.loose) ? extra.loose : [];
          stored.set(row.tree_id, { moments, memoOpen: row.memo_open === true, loose });
        }
        const plan = planMomentValueMoves(stored, moves, { liveTreeIds });
        if (plan.refused?.length) {
          throw new ApiError(409, 'memo_park_full', '받는 트리에 떼어 둔 메모가 가득 차 비공개 메모를 남길 곳이 없어요. 저장하지 않았어요.');
        }
        for (const update of plan.updates) {
          if (Object.hasOwn(update, 'loose')) {
            await client.query(
              `UPDATE ${V5_TREE_EXTRAS_TABLE}
                  SET extra = jsonb_set(jsonb_set(COALESCE(extra, '{}'::jsonb), '{moments}', $4::jsonb, true), '{loose}', $5::jsonb, true),
                      updated_at = now()
                WHERE product_id = $1 AND subject_id = $2 AND tree_id = $3`,
              [productId, subjectId, update.treeId, JSON.stringify(update.moments), JSON.stringify(update.loose)]
            );
          } else {
            await client.query(
              `UPDATE ${V5_TREE_EXTRAS_TABLE}
                  SET extra = jsonb_set(COALESCE(extra, '{}'::jsonb), '{moments}', $4::jsonb, true), updated_at = now()
                WHERE product_id = $1 AND subject_id = $2 AND tree_id = $3`,
              [productId, subjectId, update.treeId, JSON.stringify(update.moments)]
            );
          }
        }
        for (const insert of plan.inserts) {
          const extra = { moments: insert.moments };
          if (insert.loose) extra.loose = insert.loose;
          await client.query(
            `INSERT INTO ${V5_TREE_EXTRAS_TABLE}
               (product_id, subject_id, tree_id, skin, genre, memo_open, memo_take, stay_moment_key, extra, updated_at)
             VALUES ($1, $2, $3, '', '', false, false, '', $4::jsonb, now())`,
            [productId, subjectId, insert.treeId, JSON.stringify(extra)]
          );
        }
        await client.query('RELEASE SAVEPOINT extras_move');
        return { updates: plan.updates.length, inserts: plan.inserts.length };
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT extras_move');
        await client.query('RELEASE SAVEPOINT extras_move');
        if (missingTable(error)) return { updates: 0, inserts: 0, missing: true };
        throw error;
      }
    }
  };
}
