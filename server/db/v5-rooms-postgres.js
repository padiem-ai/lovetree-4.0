// #3000 묶음 E: 러브트리 5(/v5/) 2인 방 저장소(표 lovetree_v5_rooms).
// 방 코드(room_key)는 서버가 만든 24자 이상 난수다. 호스트·게스트는 로그인 계정(subject_id)만 쓴다.
// 차례 갱신은 turn(rev)이 같을 때만 한다(두 사람이 동시에 보내도 한 번만 반영).
// 표가 아직 없는 구간에는 missing 으로 알린다.
export const V5_ROOMS_TABLE = 'lovetree_v5_rooms';
const iso = value => value instanceof Date ? value.toISOString() : value ? String(value) : null;
const missingTable = error => error?.code === '42P01' && String(error.message || '').includes(V5_ROOMS_TABLE);
const COLUMNS = `product_id, room_key, game_id, host_subject_id, guest_subject_id, turn, data,
  created_at, updated_at, expires_at, closed_at`;

function roomOf(row) {
  const data = row.data && typeof row.data === 'object' && !Array.isArray(row.data) ? row.data : {};
  return {
    productId: row.product_id,
    roomKey: row.room_key,
    game: row.game_id,
    hostSubjectId: row.host_subject_id,
    guestSubjectId: row.guest_subject_id || null,
    turn: Number(row.turn),
    data: {
      turns: Array.isArray(data.turns) ? data.turns : [],
      done: data.done === true,
      bye: Array.isArray(data.bye) ? data.bye.filter(x => x === 0 || x === 1) : []
    },
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    expiresAt: iso(row.expires_at),
    closedAt: iso(row.closed_at)
  };
}

export function createV5RoomsRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    async create({ productId, roomKey, gameId, hostSubjectId, data, at, expiresAt }) {
      try {
        const { rows } = await pool.query(
          `INSERT INTO ${V5_ROOMS_TABLE}
             (product_id, room_key, game_id, host_subject_id, guest_subject_id, turn, data, created_at, updated_at, expires_at)
           VALUES ($1, $2, $3, $4, NULL, 0, $5::jsonb, $6::timestamptz, $6::timestamptz, $7::timestamptz)
           ON CONFLICT (product_id, room_key) DO NOTHING
           RETURNING ${COLUMNS}`,
          [productId, roomKey, gameId, hostSubjectId, JSON.stringify(data), at, expiresAt]
        );
        return { missing: false, room: rows[0] ? roomOf(rows[0]) : null };
      } catch (error) {
        if (missingTable(error)) return { missing: true, room: null };
        throw error;
      }
    },
    async get({ productId, roomKey }) {
      try {
        const { rows } = await pool.query(
          `SELECT ${COLUMNS} FROM ${V5_ROOMS_TABLE} WHERE product_id = $1 AND room_key = $2`,
          [productId, roomKey]
        );
        return { missing: false, room: rows[0] ? roomOf(rows[0]) : null };
      } catch (error) {
        if (missingTable(error)) return { missing: true, room: null };
        throw error;
      }
    },
    // 빈 게스트 자리만 한 번 차지한다(동시에 두 사람이 들어와도 한 명만).
    async joinGuest({ productId, roomKey, guestSubjectId, at }) {
      try {
        const { rows } = await pool.query(
          `UPDATE ${V5_ROOMS_TABLE}
              SET guest_subject_id = $3, updated_at = $4::timestamptz
            WHERE product_id = $1 AND room_key = $2 AND guest_subject_id IS NULL AND closed_at IS NULL
              AND expires_at > $4::timestamptz
            RETURNING ${COLUMNS}`,
          [productId, roomKey, guestSubjectId, at]
        );
        return { missing: false, room: rows[0] ? roomOf(rows[0]) : null };
      } catch (error) {
        if (missingTable(error)) return { missing: true, room: null };
        throw error;
      }
    },
    // 차례 한 번: rev 가 표의 turn 과 같을 때만 바꾼다.
    async updateTurn({ productId, roomKey, rev, nextTurn, data, at }) {
      try {
        const { rows } = await pool.query(
          `UPDATE ${V5_ROOMS_TABLE}
              SET turn = $4, data = $5::jsonb, updated_at = $6::timestamptz
            WHERE product_id = $1 AND room_key = $2 AND turn = $3 AND closed_at IS NULL
              AND expires_at > $6::timestamptz
            RETURNING ${COLUMNS}`,
          [productId, roomKey, rev, nextTurn, JSON.stringify(data), at]
        );
        return { missing: false, room: rows[0] ? roomOf(rows[0]) : null };
      } catch (error) {
        if (missingTable(error)) return { missing: true, room: null };
        throw error;
      }
    },
    // 11판: 먼저 나간 사람 표시만 바꾼다(차례는 그대로).
    async updateData({ productId, roomKey, data, at }) {
      try {
        const { rows } = await pool.query(
          `UPDATE ${V5_ROOMS_TABLE}
              SET data = $3::jsonb, updated_at = $4::timestamptz
            WHERE product_id = $1 AND room_key = $2 AND closed_at IS NULL
              AND expires_at > $4::timestamptz
            RETURNING ${COLUMNS}`,
          [productId, roomKey, JSON.stringify(data), at]
        );
        return { missing: false, room: rows[0] ? roomOf(rows[0]) : null };
      } catch (error) {
        if (missingTable(error)) return { missing: true, room: null };
        throw error;
      }
    },
    async close({ productId, roomKey, at }) {
      try {
        const { rows } = await pool.query(
          `UPDATE ${V5_ROOMS_TABLE}
              SET closed_at = $3::timestamptz, updated_at = $3::timestamptz
            WHERE product_id = $1 AND room_key = $2 AND closed_at IS NULL
            RETURNING ${COLUMNS}`,
          [productId, roomKey, at]
        );
        return { missing: false, room: rows[0] ? roomOf(rows[0]) : null };
      } catch (error) {
        if (missingTable(error)) return { missing: true, room: null };
        throw error;
      }
    },
    // 한 사람이 만든 살아 있는 방 수(호스트당 상한 확인).
    async countActiveHosted({ productId, hostSubjectId, at }) {
      try {
        const { rows } = await pool.query(
          `SELECT count(*)::int AS active FROM ${V5_ROOMS_TABLE}
            WHERE product_id = $1 AND host_subject_id = $2 AND closed_at IS NULL AND expires_at > $3::timestamptz`,
          [productId, hostSubjectId, at]
        );
        return { missing: false, count: Number(rows[0]?.active || 0) };
      } catch (error) {
        if (missingTable(error)) return { missing: true, count: 0 };
        throw error;
      }
    },
    // 만료 뒤 한동안은 410 을 구분해 주려고 남기고, 아주 오래된 방만 지운다.
    async pruneExpired({ before }) {
      try {
        const { rowCount } = await pool.query(
          `DELETE FROM ${V5_ROOMS_TABLE} WHERE expires_at < $1::timestamptz`,
          [before]
        );
        return rowCount || 0;
      } catch (error) {
        if (missingTable(error)) return 0;
        throw error;
      }
    }
  };
}
