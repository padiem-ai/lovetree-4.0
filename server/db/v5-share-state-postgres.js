// #3000 묶음 F: 러브트리 5(/v5/) 축하 공유 상태 저장소(표 lovetree_v5_share_state).
// 4.x 공유 행(lovetree_shares) 하나에 붙는다. 공유 행을 지우면 ON DELETE CASCADE 로 함께 지운다.
// 쓰기는 서비스가 주인(공유 행의 subject_id)만 허용한다. 공개 읽기 규칙도 서비스가 4.x 규칙으로 건다.
// 표가 아직 없는 구간에는 읽기는 null, 쓰기는 missing 으로 알린다.
export const V5_SHARE_STATE_TABLE = 'lovetree_v5_share_state';
const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
const missingTable = error => error?.code === '42P01' && String(error.message || '').includes(V5_SHARE_STATE_TABLE);
const COLUMNS = `product_id, share_id, subject_id, form, n, days, template, skin, play, bare,
  play_json, state, created_at, updated_at`;

// #3192: 그 링크에만 메모를 담는 열쇠. state 칸 안에 두어 표를 바꾸지 않는다. 공유 번호는 둘러보기에도 실리므로 번호만으로는 메모를 주지 않는다.
const MEMO_KEY = /^[A-Za-z0-9_-]{32,64}$/;

function shareStateOf(row) {
  const extra = row.state && typeof row.state === 'object' && !Array.isArray(row.state) ? row.state : {};
  const playData = row.play_json && typeof row.play_json === 'object' && !Array.isArray(row.play_json) ? row.play_json : {};
  const out = {
    shareId: row.share_id,
    form: row.form || '',
    n: row.n === null || row.n === undefined ? null : Number(row.n),
    days: row.days === null || row.days === undefined ? null : Number(row.days),
    template: row.template || '',
    skin: row.skin || '',
    play: row.play === true,
    bare: row.bare === true,
    playData,
    at: typeof extra.at === 'string' ? extra.at : '',
    room: typeof extra.room === 'string' ? extra.room : '',
    looks: extra.looks && typeof extra.looks === 'object' && !Array.isArray(extra.looks) ? extra.looks : {},
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at)
  };
  // 열쇠는 펼치거나 JSON 으로 바꿔도 따라가지 않는다. 서비스가 주인에게만 골라 준다.
  return Object.defineProperty(out, 'memoKey', { value: MEMO_KEY.test(extra.memoKey || '') ? extra.memoKey : '' });
}

export function createV5ShareStateRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    async get({ productId, shareId }) {
      try {
        const { rows } = await pool.query(
          `SELECT ${COLUMNS} FROM ${V5_SHARE_STATE_TABLE} WHERE product_id = $1 AND share_id = $2`,
          [productId, shareId]
        );
        return rows[0] ? shareStateOf(rows[0]) : null;
      } catch (error) {
        if (missingTable(error)) return null;
        throw error;
      }
    },
    // 메모를 담은 내 링크 번호들(공유 목록 표시용).
    async memoShareIds({ productId, subjectId }) {
      try {
        const { rows } = await pool.query(
          `SELECT share_id FROM ${V5_SHARE_STATE_TABLE} WHERE product_id = $1 AND subject_id = $2 AND state->>'memoKey' <> ''`,
          [productId, subjectId]
        );
        return new Set(rows.map(row => row.share_id));
      } catch (error) {
        if (missingTable(error)) return new Set();
        throw error;
      }
    },
    // memoKey 를 주면 새로 담고, 주지 않으면 이미 담긴 열쇠를 지킨다. 두 화면이 함께 담아도 먼저 담긴 열쇠 하나만 남는다.
    async save({ productId, shareId, subjectId, state, memoKey = '' }) {
      try {
        const { rows } = await pool.query(
          `INSERT INTO ${V5_SHARE_STATE_TABLE}
             (product_id, share_id, subject_id, form, n, days, template, skin, play, bare, play_json, state, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::jsonb, now())
           ON CONFLICT (product_id, share_id) DO UPDATE SET
             subject_id = EXCLUDED.subject_id, form = EXCLUDED.form, n = EXCLUDED.n, days = EXCLUDED.days,
             template = EXCLUDED.template, skin = EXCLUDED.skin, play = EXCLUDED.play, bare = EXCLUDED.bare,
             play_json = EXCLUDED.play_json,
             state = EXCLUDED.state || CASE WHEN ${V5_SHARE_STATE_TABLE}.state->>'memoKey' <> ''
               THEN jsonb_build_object('memoKey', ${V5_SHARE_STATE_TABLE}.state->>'memoKey') ELSE '{}'::jsonb END, updated_at = now()
           RETURNING ${COLUMNS}`,
          [
            productId, shareId, subjectId, state.form || '', state.n ?? null, state.days ?? null,
            state.template || '', state.skin || '', state.play === true, state.bare === true,
            JSON.stringify(state.playData && typeof state.playData === 'object' ? state.playData : {}),
            JSON.stringify({ at: state.at || '', room: state.room || '', looks: state.looks && typeof state.looks === 'object' ? state.looks : {}, ...(MEMO_KEY.test(memoKey) ? { memoKey } : {}) })
          ]
        );
        return { missing: false, state: rows[0] ? shareStateOf(rows[0]) : null };
      } catch (error) {
        if (missingTable(error)) return { missing: true, state: null };
        throw error;
      }
    }
  };
}
