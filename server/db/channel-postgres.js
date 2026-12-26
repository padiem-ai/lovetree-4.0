// #3213 내 채널 PostgreSQL 저장소. 유튜브를 읽는 동안에는 이 파일을 붙잡지 않는다.
// 표가 아직 없으면 42P01 을 그대로 올려, 부르는 쪽이 다른 화면을 멈추지 않게 한다.

function missing(error) {
  if (error?.code === '42P01' || error?.code === '42703') {
    const wrapped = new Error('channel tables missing');
    wrapped.code = '42P01';
    return wrapped;
  }
  return null;
}

async function q(runner, sql, params) {
  try { return await runner.query(sql, params); }
  catch (error) {
    const wrapped = missing(error);
    if (wrapped) throw wrapped;
    throw error;
  }
}

const sec = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.floor(n) : 0;
};

export function createChannelRepo(pool) {
  async function getChannel(productId, channelId) {
    const result = await q(pool, `SELECT title, status,
        EXTRACT(EPOCH FROM last_read_at) AS read, fail_count
      FROM lovetree_channels WHERE product_id = $1 AND channel_id = $2`, [productId, channelId]);
    const row = result.rows[0];
    if (!row) return null;
    return { title: row.title || '', read: sec(row.read), ok: row.status !== 'unavailable', fails: Number(row.fail_count) || 0 };
  }
  async function videosOf(productId, channelId) {
    const result = await q(pool, `SELECT video_id, title,
        EXTRACT(EPOCH FROM published_at) AS up,
        EXTRACT(EPOCH FROM first_seen_at) AS first,
        EXTRACT(EPOCH FROM last_seen_at) AS last,
        vertical, unavailable
      FROM lovetree_channel_videos
      WHERE product_id = $1 AND channel_id = $2`, [productId, channelId]);
    return result.rows.map((row) => ({
      id: row.video_id, title: row.title || '', up: sec(row.up), first: sec(row.first), last: sec(row.last),
      tall: row.vertical === true, gone: row.unavailable === true
    }));
  }
  return {
    getChannel,
    videosOf,
    async followsOf(productId, subjectId) {
      const result = await q(pool, `SELECT f.channel_id, c.title, c.status, c.fail_count,
          EXTRACT(EPOCH FROM f.followed_at) AS at,
          EXTRACT(EPOCH FROM f.seen_at) AS seen,
          EXTRACT(EPOCH FROM c.last_read_at) AS read
        FROM lovetree_channel_follows f
        JOIN lovetree_channels c ON c.product_id = f.product_id AND c.channel_id = f.channel_id
        WHERE f.product_id = $1 AND f.subject_id = $2
        ORDER BY f.followed_at, f.channel_id`, [productId, subjectId]);
      return result.rows.map((row) => ({
        id: row.channel_id, title: row.title || '', at: sec(row.at), seen: sec(row.seen),
        ok: row.status !== 'unavailable', read: sec(row.read), fails: Number(row.fail_count) || 0
      }));
    },
    async followCount(productId, subjectId) {
      const result = await q(pool, `SELECT count(*)::int AS n FROM lovetree_channel_follows
        WHERE product_id = $1 AND subject_id = $2`, [productId, subjectId]);
      return Number(result.rows[0]?.n) || 0;
    },
    async following(productId, subjectId, channelId) {
      const result = await q(pool, `SELECT 1 FROM lovetree_channel_follows
        WHERE product_id = $1 AND subject_id = $2 AND channel_id = $3`, [productId, subjectId, channelId]);
      return result.rowCount > 0;
    },
    async followerCount(productId, channelId) {
      const result = await q(pool, `SELECT count(*)::int AS n FROM lovetree_channel_follows
        WHERE product_id = $1 AND channel_id = $2`, [productId, channelId]);
      return Number(result.rows[0]?.n) || 0;
    },
    async addFollow(productId, subjectId, channelId, title, at) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await q(client, `INSERT INTO lovetree_channels (product_id, channel_id, title, status, fail_count)
          VALUES ($1, $2, $3, 'ok', 0)
          ON CONFLICT (product_id, channel_id) DO UPDATE
            SET title = CASE WHEN EXCLUDED.title <> '' THEN EXCLUDED.title ELSE lovetree_channels.title END`,
        [productId, channelId, title || '']);
        await q(client, `INSERT INTO lovetree_channel_follows (product_id, subject_id, channel_id, followed_at, seen_at)
          VALUES ($1, $2, $3, to_timestamp($4), to_timestamp($4))
          ON CONFLICT (product_id, subject_id, channel_id) DO NOTHING`,
        [productId, subjectId, channelId, at]);
        await client.query('COMMIT');
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch { /* 이미 끊김 */ }
        throw missing(error) || error;
      } finally { client.release(); }
    },
    async removeFollow(productId, subjectId, channelId) {
      await q(pool, `DELETE FROM lovetree_channel_follows
        WHERE product_id = $1 AND subject_id = $2 AND channel_id = $3`, [productId, subjectId, channelId]);
    },
    async deleteChannel(productId, channelId) {
      await q(pool, `DELETE FROM lovetree_channels WHERE product_id = $1 AND channel_id = $2`, [productId, channelId]);
    },
    async setAlert(productId, subjectId, on, at) {
      await q(pool, `INSERT INTO lovetree_channel_alerts (product_id, subject_id, enabled, last_alert_at)
        VALUES ($1, $2, $3, to_timestamp($4))
        ON CONFLICT (product_id, subject_id) DO UPDATE
          SET enabled = EXCLUDED.enabled, last_alert_at = EXCLUDED.last_alert_at`,
      [productId, subjectId, !!on, at]);
    },
    async getAlert(productId, subjectId) {
      const result = await q(pool, `SELECT enabled, EXTRACT(EPOCH FROM last_alert_at) AS last
        FROM lovetree_channel_alerts WHERE product_id = $1 AND subject_id = $2`, [productId, subjectId]);
      const row = result.rows[0];
      return row ? { on: row.enabled === true, last: sec(row.last) } : null;
    },
    async markSeen(productId, subjectId, at) {
      await q(pool, `UPDATE lovetree_channel_follows SET seen_at = to_timestamp($3)
        WHERE product_id = $1 AND subject_id = $2`, [productId, subjectId, at]);
    },
    async writeState(productId, channelId, state) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await q(client, `INSERT INTO lovetree_channels (product_id, channel_id, title, last_read_at, status, fail_count)
          VALUES ($1, $2, $3, to_timestamp($4), $5, $6)
          ON CONFLICT (product_id, channel_id) DO UPDATE SET
            title = CASE WHEN EXCLUDED.title <> '' THEN EXCLUDED.title ELSE lovetree_channels.title END,
            last_read_at = EXCLUDED.last_read_at,
            status = EXCLUDED.status,
            fail_count = EXCLUDED.fail_count`,
        [productId, channelId, state.title || '', state.read, state.ok === false ? 'unavailable' : 'ok', state.fails]);
        await q(client, `DELETE FROM lovetree_channel_videos WHERE product_id = $1 AND channel_id = $2`, [productId, channelId]);
        for (const row of state.videos) {
          await q(client, `INSERT INTO lovetree_channel_videos
            (product_id, channel_id, video_id, title, published_at, first_seen_at, last_seen_at, vertical, unavailable)
            VALUES ($1, $2, $3, $4, to_timestamp($5), to_timestamp($6), to_timestamp($7), $8, $9)`,
          [productId, channelId, row.id, row.title || '', row.up, row.first, row.last, !!row.tall, !!row.gone]);
        }
        await client.query('COMMIT');
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch { /* 이미 끊김 */ }
        throw missing(error) || error;
      } finally { client.release(); }
    },
    async touchFail(productId, channelId, state) {
      await q(pool, `UPDATE lovetree_channels SET last_read_at = to_timestamp($3), fail_count = $4
        WHERE product_id = $1 AND channel_id = $2`, [productId, channelId, state.read, state.fails]);
    },
    async alertDue(productId, before) {
      const result = await q(pool, `SELECT subject_id, EXTRACT(EPOCH FROM last_alert_at) AS last
        FROM lovetree_channel_alerts
        WHERE product_id = $1 AND enabled AND (last_alert_at IS NULL OR last_alert_at <= to_timestamp($2))`,
      [productId, before]);
      return result.rows.map((row) => ({ subjectId: row.subject_id, last: sec(row.last) }));
    },
    async channelIds(productId, subjectId) {
      const result = await q(pool, `SELECT channel_id FROM lovetree_channel_follows
        WHERE product_id = $1 AND subject_id = $2 ORDER BY followed_at`, [productId, subjectId]);
      return result.rows.map((row) => row.channel_id);
    },
    async freshBetween(productId, subjectId, start, end) {
      const result = await q(pool, `SELECT v.video_id
        FROM lovetree_channel_follows f
        JOIN lovetree_channel_videos v ON v.product_id = f.product_id AND v.channel_id = f.channel_id
        WHERE f.product_id = $1 AND f.subject_id = $2 AND v.unavailable = false
          AND EXTRACT(EPOCH FROM v.first_seen_at) > $3
          AND EXTRACT(EPOCH FROM v.first_seen_at) <= $4
          AND EXTRACT(EPOCH FROM v.first_seen_at) > EXTRACT(EPOCH FROM f.followed_at) + 2
          AND EXTRACT(EPOCH FROM v.published_at) > EXTRACT(EPOCH FROM f.followed_at) - 3600
        ORDER BY v.published_at DESC`, [productId, subjectId, start, end]);
      return { count: result.rowCount, videoId: result.rows[0]?.video_id || '' };
    },
    async dropOrphans(productId) {
      const result = await q(pool, `DELETE FROM lovetree_channels c
        WHERE c.product_id = $1
          AND NOT EXISTS (
            SELECT 1 FROM lovetree_channel_follows f
            WHERE f.product_id = c.product_id AND f.channel_id = c.channel_id)
        RETURNING channel_id`, [productId]);
      return result.rowCount;
    }
  };
}
