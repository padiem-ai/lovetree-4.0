// #2441 사용자 글 AI 번역 저장소 — 공용 번역 캐시(임대 포함)와 하루 새 번역 횟수, 회원 등급 읽기.
// 원문 자체는 저장하지 않는다(글 종류·번호·내용 해시만). 번역 호출 중에는 DB 잠금이나 긴 트랜잭션을 잡지 않는다.
export const TRANSLATION_LEASE_SECONDS = 60;
// 읽기만으로는 보관 기간이 늘지 않는다(last_read_at 없음). 오래된 번역은 정리하고 다음 요청 때 새로 만든다.
export const TRANSLATION_RETENTION_DAYS = 30;
const READY_KEYS = ['productId', 'authorSubjectId', 'sourceKind', 'sourceId', 'sourceHash', 'targetLang', 'translatorVersion'];

function keyValues(key) {
  for (const name of READY_KEYS) {
    if (typeof key?.[name] !== 'string' || !key[name]) throw new Error('translation key missing: ' + name);
  }
  return READY_KEYS.map((name) => key[name]);
}

const KEY_WHERE = `product_id = $1 AND author_subject_id = $2 AND source_kind = $3 AND source_id = $4
  AND source_hash = $5 AND target_lang = $6 AND translator_version = $7`;

export function createTranslationRepo(pool) {
  if (!pool || typeof pool.query !== 'function') throw new Error('PostgreSQL pool이 필요합니다.');

  async function findRow(key) {
    const { rows } = await pool.query(
      `SELECT status, source_language, translated_text, lease_expires_at > now() AS lease_live
         FROM lovetree_text_translations WHERE ${KEY_WHERE}`,
      keyValues(key)
    );
    return rows[0] || null;
  }

  return {
    /** 끝난 번역을 읽는다. 조회 추적 표시는 남기지 않는다. */
    async findReady(key) {
      const row = await findRow(key);
      return row && row.status === 'ready' ? { sourceLanguage: row.source_language, translatedText: row.translated_text } : null;
    },

    /**
     * 같은 키의 번역을 만들 권리를 얻는다. 유일 키에 pending 줄을 먼저 넣은 요청만 true.
     * 임대(60초)가 지난 pending 줄은 다시 얻을 수 있다.
     */
    async claim(key, { leaseSeconds = TRANSLATION_LEASE_SECONDS } = {}) {
      const values = keyValues(key);
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const taken = await pool.query(
          `INSERT INTO lovetree_text_translations
             (product_id, author_subject_id, source_kind, source_id, source_hash, target_lang, translator_version, status, lease_expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', now() + make_interval(secs => $8::double precision))
           ON CONFLICT (product_id, author_subject_id, source_kind, source_id, source_hash, target_lang, translator_version)
           DO UPDATE SET lease_expires_at = EXCLUDED.lease_expires_at, updated_at = now()
             WHERE lovetree_text_translations.status = 'pending' AND lovetree_text_translations.lease_expires_at <= now()
           RETURNING status`,
          [...values, leaseSeconds]
        );
        if (taken.rowCount > 0) return { claimed: true };
        const row = await findRow(key);
        if (!row) continue; // 그 사이 줄이 지워졌다 — 한 번 더 얻어 본다
        if (row.status === 'ready') return { claimed: false, state: 'ready', row: { sourceLanguage: row.source_language, translatedText: row.translated_text } };
        return { claimed: false, state: 'pending' };
      }
      return { claimed: false, state: 'pending' };
    },

    /** pending 줄을 ready 로 바꾼다. 줄이 이미 없으면 false(결과는 돌려주되 저장은 안 됐다). */
    async complete(key, { sourceLanguage, translatedText }) {
      const result = await pool.query(
        `UPDATE lovetree_text_translations
            SET status = 'ready', source_language = $8, translated_text = $9, lease_expires_at = NULL, updated_at = now()
          WHERE ${KEY_WHERE} AND status = 'pending'`,
        [...keyValues(key), sourceLanguage, translatedText]
      );
      return result.rowCount > 0;
    },

    /** 실패했을 때 자기 pending 줄만 지운다(끝난 번역은 건드리지 않는다). */
    async release(key) {
      await pool.query(`DELETE FROM lovetree_text_translations WHERE ${KEY_WHERE} AND status = 'pending'`, keyValues(key));
    },

    /** 원문이 바뀌었으면 같은 글의 옛 해시 번역·판별을 바로 지운다. */
    async purgeStale({ productId, authorSubjectId, sourceKind, sourceId, keepHash }) {
      const params = [productId, authorSubjectId, sourceKind, sourceId, keepHash];
      const tr = await pool.query(
        `DELETE FROM lovetree_text_translations
          WHERE product_id = $1 AND author_subject_id = $2 AND source_kind = $3 AND source_id = $4 AND source_hash <> $5`, params);
      const de = await pool.query(
        `DELETE FROM lovetree_text_language_detections
          WHERE product_id = $1 AND author_subject_id = $2 AND source_kind = $3 AND source_id = $4 AND source_hash <> $5`, params);
      return tr.rowCount + de.rowCount;
    },

    /** 이 글쓴이의 트리 제목·순간 번역이 걸린 글 목록(트리·순간 삭제 뒤 정리 대조용). 댓글은 담지 않는다. */
    async listWorkspaceSources({ productId, authorSubjectId }) {
      const { rows } = await pool.query(
        `SELECT DISTINCT source_kind, source_id FROM lovetree_text_translations
          WHERE product_id = $1 AND author_subject_id = $2 AND source_kind IN ('tree_title','moment_title','moment_note')`,
        [productId, authorSubjectId]
      );
      return rows.map((row) => ({ sourceKind: row.source_kind, sourceId: row.source_id }));
    },

    /** 지워진 글(종류·번호 쌍)의 번역·판별 행을 바로 지운다. */
    async purgeSources({ productId, authorSubjectId, sources }) {
      if (!sources?.length) return 0;
      const kinds = sources.map((source) => source.sourceKind);
      const ids = sources.map((source) => source.sourceId);
      let removed = 0;
      for (const table of ['lovetree_text_translations', 'lovetree_text_language_detections']) {
        const result = await pool.query(
          `DELETE FROM ${table} t USING unnest($3::text[], $4::text[]) AS gone(kind, id)
            WHERE t.product_id = $1 AND t.author_subject_id = $2 AND t.source_kind = gone.kind AND t.source_id = gone.id`,
          [productId, authorSubjectId, kinds, ids]
        );
        removed += result.rowCount;
      }
      return removed;
    },

    /** 하루 새 번역 횟수 예약. (대기+사용) 이 상한 미만일 때만 대기를 1 올리고 true. */
    async reserveUsage({ productId, usageDay, subjectHash, limit }) {
      if (!Number.isFinite(limit) || limit <= 0) return false;
      const result = await pool.query(
        `INSERT INTO lovetree_translation_daily_usage (product_id, usage_day, scope, subject_hash, pending_calls)
         VALUES ($1, $2::date, 'requester', $3, 1)
         ON CONFLICT (product_id, usage_day, scope, subject_hash)
         DO UPDATE SET pending_calls = lovetree_translation_daily_usage.pending_calls + 1, updated_at = now()
           WHERE lovetree_translation_daily_usage.pending_calls + lovetree_translation_daily_usage.used_calls < $4
         RETURNING pending_calls`,
        [productId, usageDay, subjectHash, Math.floor(limit)]
      );
      return result.rowCount > 0;
    },
    /** 번역이 성공했다 — 대기 1을 사용 1로 바꾼다. */
    async commitUsage({ productId, usageDay, subjectHash }) {
      await pool.query(
        `UPDATE lovetree_translation_daily_usage
            SET pending_calls = GREATEST(pending_calls - 1, 0), used_calls = used_calls + 1, updated_at = now()
          WHERE product_id = $1 AND usage_day = $2::date AND scope = 'requester' AND subject_hash = $3`,
        [productId, usageDay, subjectHash]
      );
    },
    /** 번역이 실패했다 — 대기만 1 내린다(사용 횟수는 늘지 않는다). */
    async releaseUsage({ productId, usageDay, subjectHash }) {
      await pool.query(
        `UPDATE lovetree_translation_daily_usage
            SET pending_calls = GREATEST(pending_calls - 1, 0), updated_at = now()
          WHERE product_id = $1 AND usage_day = $2::date AND scope = 'requester' AND subject_hash = $3`,
        [productId, usageDay, subjectHash]
      );
    },
    /** 오늘 쓴 새 번역 횟수(대기 포함). 표시·시험용 읽기. */
    async usageOf({ productId, usageDay, subjectHash }) {
      const { rows } = await pool.query(
        `SELECT pending_calls, used_calls FROM lovetree_translation_daily_usage
          WHERE product_id = $1 AND usage_day = $2::date AND scope = 'requester' AND subject_hash = $3`,
        [productId, usageDay, subjectHash]
      );
      return rows[0] ? { pending: rows[0].pending_calls, used: rows[0].used_calls } : { pending: 0, used: 0 };
    },

    /** 회원 등급 행(beta 이상만 있다). 없으면 null — 부르는 쪽이 free 로 본다. */
    async tierFor({ productId, subjectId }) {
      const { rows } = await pool.query(
        'SELECT tier, expires_at FROM lovetree_product_tiers WHERE product_id = $1 AND subject_id = $2',
        [productId, subjectId]
      );
      return rows[0] ? { tier: rows[0].tier, expiresAt: rows[0].expires_at } : null;
    },

    /** 오래된 번역과 지난 날의 횟수 줄을 정리한다. 개수만 돌려준다. */
    async prune({ usageKeepFromDay, retentionDays = TRANSLATION_RETENTION_DAYS } = {}) {
      const translations = await pool.query(
        `DELETE FROM lovetree_text_translations
          WHERE (status = 'ready' AND updated_at < now() - make_interval(days => $1::int))
             OR (status = 'pending' AND lease_expires_at < now() - interval '1 hour')`,
        [retentionDays]
      );
      const detections = await pool.query(
        'DELETE FROM lovetree_text_language_detections WHERE created_at < now() - make_interval(days => $1::int)',
        [retentionDays]
      );
      const usage = usageKeepFromDay
        ? await pool.query('DELETE FROM lovetree_translation_daily_usage WHERE usage_day < $1::date', [usageKeepFromDay])
        : { rowCount: 0 };
      return { translations: translations.rowCount, detections: detections.rowCount, usage: usage.rowCount };
    }
  };
}
