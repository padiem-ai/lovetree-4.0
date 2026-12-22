// #3000 묶음 C: 러브트리 5(/v5/) 트리 전용 값 저장소(표 lovetree_v5_tree_extras).
import { ApiError } from '../errors.js';
import { planMomentValueMoves } from '../moment-extras-move.js';
// 표는 5 전용이다(4.1 은 읽지 않는다). 주인(subject_id)만 쓰고, 공개 읽기는 서비스가 4.x 공개 규칙으로 거른다.
// 표가 아직 없는 구간(마이그레이션 적용 전)에는 읽기는 null, 쓰기는 missing 표시로 알린다 — 다른 화면이 죽지 않게.
export const V5_TREE_EXTRAS_TABLE = 'lovetree_v5_tree_extras';
const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
const missingTable = error => error?.code === '42P01' && String(error.message || '').includes(V5_TREE_EXTRAS_TABLE);

const COLUMNS = `product_id, subject_id, tree_id, skin, genre, memo_open, memo_take,
  anniversary_date::text AS anniversary_date, stay_moment_key, extra, updated_at`;

function extrasOf(row) {
  const extra = row.extra && typeof row.extra === 'object' && !Array.isArray(row.extra) ? row.extra : {};
  return {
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
}

function paramsOf({ productId, subjectId, treeId, extras }) {
  return [
    productId, subjectId, treeId,
    extras.skin || '', extras.genre || '', extras.memoOpen === true, extras.memoOpen === true && extras.memoTake === true,
    extras.anniversaryDate ?? null, extras.stayMomentKey || '',
    JSON.stringify(extras.extra && typeof extras.extra === 'object' ? extras.extra : {})
  ];
}

export function createV5TreeExtrasRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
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
    async save({ productId, subjectId, treeId, extras }) {
      try {
        const { rows } = await pool.query(
          `INSERT INTO ${V5_TREE_EXTRAS_TABLE}
             (product_id, subject_id, tree_id, skin, genre, memo_open, memo_take, anniversary_date, stay_moment_key, extra, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date, $9, $10::jsonb, now())
           ON CONFLICT (product_id, subject_id, tree_id) DO UPDATE SET
             skin = EXCLUDED.skin, genre = EXCLUDED.genre, memo_open = EXCLUDED.memo_open, memo_take = EXCLUDED.memo_take,
             anniversary_date = EXCLUDED.anniversary_date, stay_moment_key = EXCLUDED.stay_moment_key,
             extra = EXCLUDED.extra, updated_at = now()
           RETURNING ${COLUMNS}`,
          paramsOf({ productId, subjectId, treeId, extras })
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
    // 워크스페이스에 더 이상 없는 트리의 줄을 지운다(트리 삭제 훅). treeIds 가 비면 이 계정 줄을 모두 지운다.
    async deleteForMissingTrees({ productId, subjectId, treeIds = [] }) {
      try {
        const ids = (Array.isArray(treeIds) ? treeIds : []).filter(id => typeof id === 'string' && id);
        const { rowCount } = await pool.query(
          `DELETE FROM ${V5_TREE_EXTRAS_TABLE}
            WHERE product_id = $1 AND subject_id = $2
              AND NOT (tree_id = ANY($3::text[]))`,
          [productId, subjectId, ids]
        );
        return rowCount || 0;
      } catch (error) {
        if (missingTable(error)) return 0;
        throw error;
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
