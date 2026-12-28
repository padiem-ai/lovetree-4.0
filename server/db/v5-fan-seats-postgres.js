// #3376 직캠 추천(표 lovetree_v5_fan_seats): 공연 영상 옆에 앉힐 직캠. 운영이 확인한 것(ok)만 남에게 보인다.
import { inTurn, iso, settled, tableMissing } from './v5-post-sql.js';

export const V5_FAN_SEATS_TABLE = 'lovetree_v5_fan_seats';
/** 신고와 자동 검사가 읽는 글: 회원이 적은 자리 이름과 노래 이름. */
export const seatText = row => [row.title, row.song].filter(Boolean).join(' · ');
const rowOf = row => row && ({ id: row.seat_id, subjectId: row.subject_id, stage: row.stage_video, video: row.seat_video, title: row.title, song: row.song, gap: Number(row.gap), own: row.own === true,
  state: row.state, createdAt: iso(row.created_at), updatedAt: iso(row.created_at), hiddenAt: iso(row.hidden_at), text: seatText(row) });

export function createV5FanSeatsRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool is required');
  return {
    // 확인한 것과 내 것. stage 가 없으면 모든 공연이다.
    list: ({ productId, stage = null, viewerSubjectId = null, limit }) => settled(async () => {
      const [ok, own] = await Promise.all([
        pool.query(`SELECT * FROM ${V5_FAN_SEATS_TABLE} WHERE product_id=$1 AND state='ok' AND hidden_at IS NULL AND ($2::text IS NULL OR stage_video=$2) AND ($3::text IS NULL OR subject_id<>$3)
          ORDER BY created_at DESC, seat_id LIMIT $4`, [productId, stage, viewerSubjectId, limit]),
        viewerSubjectId ? pool.query(`SELECT * FROM ${V5_FAN_SEATS_TABLE} WHERE product_id=$1 AND subject_id=$2 AND ($3::text IS NULL OR stage_video=$3) ORDER BY created_at DESC, seat_id LIMIT $4`, [productId, viewerSubjectId, stage, limit]) : { rows: [] }
      ]);
      return { rows: ok.rows.map(rowOf), mine: own.rows.map(rowOf) };
    }),
    async find({ productId, id }) {
      try { return rowOf((await pool.query(`SELECT * FROM ${V5_FAN_SEATS_TABLE} WHERE product_id=$1 AND seat_id=$2`, [productId, id])).rows[0]) || null; }
      catch (error) { if (tableMissing(error)) return null; throw error; }
    },
    // 같은 공연에 같은 영상은 하나뿐이다. 누가 먼저 보냈으면 그 상태만 알려 준다.
    add: ({ productId, id, subjectId, stage, video, title, song, gap, own, waiting, most }) => settled(() => inTurn(pool, { name: V5_FAN_SEATS_TABLE, productId, subjectId }, async client => {
      const had = async () => (await client.query(`SELECT state FROM ${V5_FAN_SEATS_TABLE} WHERE product_id=$1 AND stage_video=$2 AND seat_video=$3`, [productId, stage, video])).rows[0]?.state;
      const before = await had();
      if (before) return { had: before };
      const { rows } = await client.query(`SELECT count(*)::int AS n, count(*) FILTER (WHERE state='wait')::int AS waiting FROM ${V5_FAN_SEATS_TABLE} WHERE product_id=$1 AND subject_id=$2`, [productId, subjectId]);
      if (rows[0].waiting >= waiting || rows[0].n >= most) return { full: true };
      const made = await client.query(`INSERT INTO ${V5_FAN_SEATS_TABLE}(product_id, seat_id, subject_id, stage_video, seat_video, title, song, gap, own)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT (product_id, stage_video, seat_video) DO NOTHING RETURNING *`, [productId, id, subjectId, stage, video, title, song, gap, own]);
      return made.rows[0] ? { row: rowOf(made.rows[0]) } : { had: await had() || 'wait' };
    })),
    remove: ({ productId, subjectId, id }) => settled(async () => ({ removed: (await pool.query(`DELETE FROM ${V5_FAN_SEATS_TABLE} WHERE product_id=$1 AND subject_id=$2 AND seat_id=$3`, [productId, subjectId, id])).rowCount > 0 })),
    all: ({ productId, state, limit }) => settled(async () => ({
      rows: (await pool.query(`SELECT * FROM ${V5_FAN_SEATS_TABLE} WHERE product_id=$1 AND state=$2 ORDER BY created_at DESC, seat_id LIMIT $3`, [productId, state, limit])).rows.map(rowOf)
    })),
    judge: ({ productId, id, state }) => settled(async () => ({ found: (await pool.query(`UPDATE ${V5_FAN_SEATS_TABLE} SET state=$3 WHERE product_id=$1 AND seat_id=$2`, [productId, id, state])).rowCount > 0 })),
    async setHidden({ productId, id, hidden, at, text = null }) {
      const got = await settled(async () => ({ changed: (await pool.query(`UPDATE ${V5_FAN_SEATS_TABLE} SET hidden_at=CASE WHEN $3::boolean THEN $4::timestamptz END
        WHERE product_id=$1 AND seat_id=$2 AND (hidden_at IS NOT NULL)<>$3::boolean AND ($5::text IS NULL OR concat_ws(' · ', NULLIF(title, ''), NULLIF(song, ''))=$5)`, [productId, id, hidden === true, at, text])).rowCount > 0 }));
      return got.missing ? { missing: true, changed: false } : got;
    }
  };
}
