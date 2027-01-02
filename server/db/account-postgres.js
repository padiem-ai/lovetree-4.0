import { createDiscoverProjectionRepo, DISCOVER_PROJECTION_TABLE } from './discover-projection-postgres.js';
import { lockWorkspace } from './moderation-lock-postgres.js';
import { foldShareFlowForSubject } from './share-flow-postgres.js';

/**
 * 계정 탈퇴 저장소. CASCADE 선언에 기대지 않고 사용자 키가 있는 표를 자식→부모 순서로 명시 삭제한다.
 * 한 트랜잭션 안에서 전부 지우고, 마지막에 탈퇴 기록(해시·시각) 1행을 넣는다.
 * 어느 문장이든 실패하면 ROLLBACK으로 전부 되돌린다.
 */
export const ACCOUNT_USER_TABLES = Object.freeze([
  { table: 'lovetree_community_favorites', where: 'subject_id = $2' },
  { table: 'lovetree_stage_saves', where: 'subject_id = $2' },
  // 투표 기록(#824) — 대상 주인이 아니라 표를 던진 사람의 키다(#824 1인 1표). 탈퇴하면 표도 함께 사라진다.
  { table: 'lovetree_community_votes', where: 'subject_id = $2' },
  { table: 'lovetree_community_reactions', where: 'subject_id = $2' },
  { table: 'lovetree_community_comments', where: 'subject_id = $2' },
  { table: 'lovetree_community_reports', where: 'reporter_subject_id = $2' },
  { table: 'lovetree_community_blocks', where: 'blocker_subject_id = $2 OR blocked_subject_id = $2' },
  // #1918 40번: 회원의 그만 보기 목록(서버 저장) — 계정 키가 있으므로 탈퇴 때 함께 지운다.
  { table: 'lovetree_viewer_hides', where: 'subject_id = $2' },
  // #2246: AI 반응 받기 설정 — 계정 키가 있으므로 탈퇴 때 함께 지운다.
  { table: 'lovetree_ai_reaction_prefs', where: 'subject_id = $2' },
  // #2824 C단계: 사람 프로필(대표 트리·한마디) — 본인 줄을 지운다. 남을 숨긴 운영자 표시(text_hidden_by)는 그 사람의 숨김을 지키려고 남긴다.
  { table: 'lovetree_people_profiles', where: 'subject_id = $2' },
  // #2884 ①단계: 러브트리 5 혼자 놀이 기록 — 계정 키가 있으므로 탈퇴 때 함께 지운다.
  { table: 'lovetree_v5_plays', where: 'subject_id = $2' },
  // #3000 묶음 D: 러브트리 5 사람 모으기·빠졌다 — 계정 키(subject_id)가 있으므로 탈퇴 때 함께 지운다.
  { table: 'lovetree_v5_collects', where: 'subject_id = $2' },
  { table: 'lovetree_v5_falls', where: 'subject_id = $2' },
  // #3000 묶음 C: 러브트리 5 트리 전용 값 — 워크스페이스보다 먼저 지운다(외래키 CASCADE 도 함께 걸려 있다).
  { table: 'lovetree_v5_tree_extras', where: 'subject_id = $2' },
  // #3000 묶음 E·F: 놀이 수·2인 방·축하 공유 상태 — 계정 키가 있으므로 탈퇴 때 함께 지운다.
  { table: 'lovetree_v5_play_counts', where: 'subject_id = $2' },
  { table: 'lovetree_v5_rooms', where: 'host_subject_id = $2 OR guest_subject_id = $2' },
  { table: 'lovetree_v5_share_state', where: 'subject_id = $2' },
  // #3021: 발견 게시물과 그 반응 — 계정 키(subject_id)가 있으므로 탈퇴 때 함께 지운다(반응을 먼저 지운다).
  { table: 'lovetree_v5_discovery_reactions', where: 'subject_id = $2' },
  { table: 'lovetree_v5_discoveries', where: 'subject_id = $2' },
  // #3021 5번(세계 첫눈): 반응한 사람 나라 공개 동의 — 계정 키가 있으므로 탈퇴 때 함께 지운다.
  { table: 'lovetree_v5_country_consents', where: 'subject_id = $2' },
  // #3021 6번(취향 월드컵 작품): 참여 기록을 먼저 지우고, 만든 월드컵을 지운다(자식→부모).
  { table: 'lovetree_v5_cup_plays', where: 'subject_id = $2' },
  { table: 'lovetree_v5_cups', where: 'subject_id = $2' },
  // #3063: 이야기책 사본 — 계정 키가 있으므로 탈퇴 때 함께 삭제한다. 워크스페이스보다 먼저.
  { table: 'lovetree_v5_story_books', where: 'subject_id = $2' },
  // #3213: 체험 기록 — 계정 키가 있으므로 탈퇴 때 함께 삭제한다. 워크스페이스보다 먼저.
  { table: 'lovetree_v5_keeps', where: 'subject_id = $2' },
  { table: 'lovetree_v5_covers', where: 'subject_id = $2' },
  // #3376: 공연 속마음 — 공감을 먼저, 글을 다음에 삭제한다. 워크스페이스보다 먼저(외래키 CASCADE 도 함께 걸려 있다).
  { table: 'lovetree_v5_show_say_hearts', where: 'subject_id = $2' },
  { table: 'lovetree_v5_show_says', where: 'subject_id = $2' },
  { table: 'lovetree_v5_picks', where: 'subject_id = $2' },
  { table: 'lovetree_v5_show_asks', where: 'subject_id = $2' },
  { table: 'lovetree_v5_fan_seats', where: 'subject_id = $2' },
  { table: 'lovetree_v5_edit_hearts', where: 'subject_id = $2' },
  { table: 'lovetree_v5_edits', where: 'subject_id = $2' },
  { table: 'lovetree_v5_dances', where: 'subject_id = $2' },
  // #3213: 내 채널 따라가기와 알림. 채널 줄과 영상은 여러 회원이 함께 쓰므로 여기서 삭제하지 않는다.
  { table: 'lovetree_channel_follows', where: 'subject_id = $2' },
  { table: 'lovetree_channel_alerts', where: 'subject_id = $2' },
  // #3021 7번(닮은 러비 매칭): 매칭 참여 동의와 고른 트리 목록 — 계정 키가 있으므로 탈퇴 때 함께 지운다.
  { table: 'lovetree_v5_match_prefs', where: 'subject_id = $2' },
  // #3182: 약관 동의 기록 — 계정 키가 있으므로 탈퇴 때 함께 삭제한다.
  { table: 'lovetree_agreements', where: 'subject_id = $2' },
  // #1426: remove both followers and followees before their public handles and shares.
  { table: 'lovetree_community_follows', where: 'follower_subject_id = $2 OR followee_subject_id = $2' },
  {
    table: 'lovetree_community_hidden_shares',
    where: 'hidden_by = $2 OR share_id IN (SELECT share_id FROM lovetree_shares WHERE product_id = $1 AND subject_id = $2)'
  },
  // #2351 1단계: 순간 숨김 판정 행도 계정 기록이다 — 주인 본인 몫(subject_id)과 숨긴 사람 몫(hidden_by)을 함께 지운다.
  { table: 'lovetree_community_hidden_moments', where: 'subject_id = $2 OR hidden_by = $2' },
  { table: 'lovetree_community_moderation_audit', where: 'actor_subject_id = $2' },
  // #1098 3단계: 내 소식 읽음 시각 — 계정 키가 있으므로 탈퇴 때 함께 지운다.
  { table: 'lovetree_community_my_news_reads', where: 'subject_id = $2' },
  { table: 'lovetree_notice_receipts', where: 'subject_id = $2' },
  { table: 'lovetree_feedback_replies', where: 'author_subject_id = $2 OR post_id IN (SELECT id FROM lovetree_feedback WHERE product_id = $1 AND subject_id = $2)' },
  // #1190: 보내기 줄에도 의견 id가 남으므로 탈퇴할 때 함께 정리한다.
  { table: 'lovetree_feedback_outbox', where: 'feedback_id IN (SELECT id FROM lovetree_feedback WHERE product_id = $1 AND subject_id = $2)' },
  { table: 'lovetree_stage_moments', where: 'subject_id = $2' },
  // 공유를 만들기 전 단계의 미리보기 토큰도 계정 기록이므로 탈퇴 때 함께 지운다.
  { table: 'lovetree_share_previews', where: 'subject_id = $2' },
  { table: DISCOVER_PROJECTION_TABLE, where: 'subject_id = $2' },
  { table: 'lovetree_shares', where: 'subject_id = $2' },
  // #1323: 트리별 담긴 수 — 주인 계정 키가 있으므로 탈퇴 때 그 주인의 줄을 함께 지운다(담은 사람은 저장하지 않는다).
  { table: 'lovetree_tree_save_counts', where: 'subject_id = $2' },
  { table: 'lovetree_tree_visibility', where: 'subject_id = $2' },
  { table: 'lovetree_tree_discover', where: 'subject_id = $2' },
  // #1163(#1068 2단계): 보임 동기화 실패 표식 — 계정 표식이므로 탈퇴 때 함께 사라진다.
  { table: 'lovetree_share_show_pending', where: 'subject_id = $2' },
  { table: 'lovetree_request_claims', where: 'subject_id = $2' },
  { table: 'lovetree_account_emails', where: 'subject_id = $2' },
  { table: 'lovetree_account_seen', where: 'subject_id = $2' },
  // 2026-11-30 공개 아이디(핸들)도 계정 기록이므로 탈퇴 때 함께 지운다.
  { table: 'lovetree_account_handles', where: 'subject_id = $2' },
  { table: 'lovetree_workspaces', where: 'subject_id = $2' },
  { table: 'lovetree_feedback', where: 'subject_id = $2' },
  { table: 'lovetree_ai_personas', where: 'subject_id = $2' },
  // #2010: AI 고객 페르소나 키의 세션·로그인 기록·키도 계정 기록이므로 탈퇴 때 함께 지운다(세션 먼저).
  { table: 'lovetree_persona_sessions', where: 'subject_id = $2' },
  { table: 'lovetree_persona_key_logins', where: 'subject_id = $2' },
  { table: 'lovetree_persona_keys', where: 'subject_id = $2' },
  { table: 'lovetree_product_roles', where: 'subject_id = $2' },
  { table: 'lovetree_product_role_audit', where: 'subject_id = $2 OR actor_subject_id = $2' },
  { table: 'lovetree_product_tiers', where: 'subject_id = $2' },
  { table: 'lovetree_product_tier_audit', where: 'subject_id = $2 OR actor_subject_id = $2' },
  // #2441: 이 사람이 쓴 글의 번역·언어 판별(글쓴이 키)과, 이 사람이 새 번역을 요청한 하루 횟수(계정 번호의 SHA-256 요약값)를 함께 지운다.
  { table: 'lovetree_text_translations', where: 'author_subject_id = $2' },
  { table: 'lovetree_text_language_detections', where: 'author_subject_id = $2' },
  { table: 'lovetree_translation_daily_usage', where: "subject_hash = encode(sha256(convert_to($2, 'UTF8')), 'hex')" },
  // #1063: 운영센터 고객 열람 기록도 탈퇴하는 고객의 행을 함께 없앤다(90일 보관 대상과 별개).
  { table: 'lovetree_admin_customer_views', where: 'customer_subject_id = $2' }
]);

// 사용자 키가 없어 탈퇴 경로가 지우지 않는 표. schema.sql의 사용자 키 검사에서 제외하는 근거다.
// lovetree_login_states: state 해시와 만료 시각만 있고 계정과 연결되지 않는다(로그인 1회용).
// lovetree_community_member_sanctions: 제재·처리 기록은 강제 탈퇴 뒤에도 남긴다(#2351 3단계 결정).
// lovetree_community_sanction_appeals: 이의 신청도 제재 기록과 함께 남고 1년 뒤 정리 작업이 지운다(#2351 3단계 보완).
// lovetree_account_delete_email_hashes: 일반 탈퇴 이메일 해시만 남는다(subject 키 없음, #2382). 90일 뒤 정리 작업이 지운다.
export const ACCOUNT_PRESERVED_TABLES = Object.freeze(['lovetree_login_states', 'lovetree_account_deletions', 'lovetree_account_delete_rpc_requests', 'lovetree_notice_audit', 'lovetree_community_member_sanctions', 'lovetree_community_sanction_appeals', 'lovetree_account_delete_pending', 'lovetree_account_delete_email_hashes']);

// #1915(코드 리뷰 27): 남의 답글이 달린 댓글은 행을 지울 수 없다. 답글 행이 부모를 가리키는 참조 제약
// (lovetree_community_comments_parent_fkey)에 삭제 규칙이 없어 DELETE 가 PostgreSQL 오류 23503 으로 막히고,
// 탈퇴 전체가 되돌아가 그 사람은 영영 탈퇴하지 못했다. 그런 댓글만 글쓴이 연결·본문·요청 키를 지운 '지워진 댓글'
// 자리 한 줄로 남긴다(status='deleted'). 화면은 지워진 부모를 이미 '지워진 댓글이에요.' 자리 표시로 그리고
// 그 아래 답글을 그대로 보인다. 답글 행은 답글을 쓴 사람의 것이라 지우지 않는다.
export const DELETED_COMMENT_SUBJECT = 'deleted-account';
export const DELETED_COMMENT_BODY = '삭제된 댓글';
const COMMENTS_TABLE = 'lovetree_community_comments';
const MAYBE_MISSING_TABLES = new Set(['lovetree_v5_covers','lovetree_v5_story_books', 'lovetree_v5_keeps', 'lovetree_agreements', 'lovetree_channel_follows', 'lovetree_channel_alerts',
  'lovetree_v5_show_say_hearts', 'lovetree_v5_show_says', 'lovetree_v5_picks', 'lovetree_v5_show_asks', 'lovetree_v5_fan_seats',
  'lovetree_v5_edit_hearts', 'lovetree_v5_edits', 'lovetree_v5_dances']);

async function keepRepliedCommentsAsPlaceholders(client, { productId, subjectId }) {
  const result = await client.query(
    `UPDATE ${COMMENTS_TABLE} c
        SET subject_id = $3, body = $4, client_key = c.comment_id, status = 'deleted',
            updated_at = now(), edited_at = NULL
      WHERE c.product_id = $1 AND c.subject_id = $2
        AND EXISTS (
          SELECT 1 FROM ${COMMENTS_TABLE} r
           WHERE r.product_id = c.product_id AND r.parent_id = c.comment_id AND r.subject_id <> $2
        )`,
    [productId, subjectId, DELETED_COMMENT_SUBJECT, DELETED_COMMENT_BODY]
  );
  return result.rowCount;
}

// 탈퇴가 처리되는 동안 해당 계정의 무대 담기와 계정 관측 기록의 정리 순서를 맞춘다.
export async function lockStageVoterAccount(client, { productId, subjectId }, { exclusive = false } = {}) {
  const lock = exclusive ? 'pg_advisory_xact_lock' : 'pg_advisory_xact_lock_shared';
  await client.query(
    `SELECT ${lock}(hashtext('lovetree-stage-voter-account'), hashtext($1))`,
    [JSON.stringify([productId, subjectId])]
  );
}

export function createAccountRepo(pool, { discoverProjection = null } = {}) {
  if (!pool || typeof pool.query !== 'function' || typeof pool.connect !== 'function') throw new Error('PostgreSQL pool이 필요합니다.');

  const projection = discoverProjection || createDiscoverProjectionRepo(pool);

  async function emailFor({ productId, subjectId }) {
    if (typeof productId !== 'string' || !productId || typeof subjectId !== 'string' || !subjectId) return null;
    const result = await pool.query(
      'SELECT email FROM lovetree_account_emails WHERE product_id = $1 AND subject_id = $2',
      [productId, subjectId]
    );
    return result.rowCount > 0 ? result.rows[0].email : null;
  }

  // 가입일(첫 로그인 시각, #655 2차). 투표 자격 판정(가입 7일, #824 대표 결정)에 쓴다.
  // 행이 없으면 null — 부르는 쪽이 어떻게 다룰지 정한다(서비스층은 보수적으로 '신규와 같이 막는다').
  async function createdAtFor({ productId, subjectId }) {
    if (typeof productId !== 'string' || !productId || typeof subjectId !== 'string' || !subjectId) return null;
    const result = await pool.query(
      'SELECT created_at FROM lovetree_account_emails WHERE product_id = $1 AND subject_id = $2',
      [productId, subjectId]
    );
    return result.rowCount > 0 ? result.rows[0].created_at : null;
  }

  // created_at 은 첫 로그인 시각(가입일, #655 2차)이다. INSERT 때만 찍히고 ON CONFLICT DO UPDATE 에서
  // 일부러 빠져 있다 — 로그인할 때마다 가입일이 밀리면 '새 계정'을 셀 수 없다.
  async function upsertEmail({ productId, subjectId, email }) {
    if (typeof productId !== 'string' || !productId || typeof subjectId !== 'string' || !subjectId
        || typeof email !== 'string' || !email.trim() || email.trim().length > 320) return;
    await pool.query(
      `INSERT INTO lovetree_account_emails (product_id, subject_id, email, updated_at, created_at)
       VALUES ($1, $2, $3, now(), now())
       ON CONFLICT (product_id, subject_id) DO UPDATE SET email = EXCLUDED.email, updated_at = now()`,
      [productId, subjectId, email.trim()]
    );
  }

  async function isDeleted({ productId, subjectHash }) {
    const result = await pool.query(
      'SELECT 1 FROM lovetree_account_deletions WHERE product_id = $1 AND subject_hash = $2',
      [productId, subjectHash]
    );
    return result.rowCount > 0;
  }

  // #2382: 일반 탈퇴 대기 행. 표가 없는(적용 전) 구간에서는 대기 없음으로 본다(42P01·42703).
  async function pendingDeletion({ productId, subjectHash }) {
    try {
      const result = await pool.query(
        'SELECT requested_at FROM lovetree_account_delete_pending WHERE product_id = $1 AND subject_hash = $2',
        [productId, subjectHash]
      );
      if (result.rowCount === 0) return null;
      const at = result.rows[0].requested_at;
      return { requestedAt: at instanceof Date ? at.toISOString() : String(at) };
    } catch (error) {
      if (error && (error.code === '42P01' || error.code === '42703')) return null;
      throw error;
    }
  }

  // #2382: created 는 이번 호출이 새 대기 행을 만들었는가 — 이미 대기 중인 탈퇴를 다시 눌러도 한 번으로만 세기 위함이다.
  async function requestPendingDeletion({ productId, subjectId, subjectHash, at = null }) {
    const inserted = await pool.query(
      `INSERT INTO lovetree_account_delete_pending (product_id, subject_id, subject_hash, requested_at)
       VALUES ($1, $2, $3, COALESCE($4::timestamptz, now()))
       ON CONFLICT (product_id, subject_hash) DO NOTHING
       RETURNING requested_at`,
      [productId, subjectId, subjectHash, at]
    );
    if (inserted.rowCount > 0) {
      const at = inserted.rows[0].requested_at;
      return { requestedAt: at instanceof Date ? at.toISOString() : String(at), created: true };
    }
    const existing = await pendingDeletion({ productId, subjectHash });
    return existing ? { ...existing, created: false } : null;
  }

  async function cancelPendingDeletion({ productId, subjectHash }) {
    const result = await pool.query(
      'DELETE FROM lovetree_account_delete_pending WHERE product_id = $1 AND subject_hash = $2',
      [productId, subjectHash]
    );
    return result.rowCount > 0;
  }

  // #2382: 30일이 지난 대기 회원만 고른다(정리 작업용). 표가 없으면 빈 목록이다.
  async function listExpiredPendingDeletions({ productId, now = new Date(), retentionDays = 30, limit = 100 } = {}) {
    if (!pool || typeof pool.query !== 'function') throw new TypeError('PostgreSQL query pool is required');
    const current = now instanceof Date ? new Date(now) : new Date(now);
    if (!Number.isFinite(current.getTime())) throw new RangeError('now must be a valid date');
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 500) throw new RangeError('limit must be an integer from 1 to 500');
    const cutoff = new Date(current.getTime() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
    try {
      const { rows } = await pool.query(
        `SELECT subject_id, subject_hash, requested_at FROM lovetree_account_delete_pending
          WHERE product_id = $1 AND requested_at <= $2
          ORDER BY requested_at, subject_hash
          LIMIT $3`,
        [productId, cutoff, limit]
      );
      return rows.map((row) => ({ subjectId: row.subject_id, subjectHash: row.subject_hash, requestedAt: row.requested_at instanceof Date ? row.requested_at.toISOString() : String(row.requested_at) }));
    } catch (error) {
      if (error && (error.code === '42P01' || error.code === '42703')) return [];
      throw error;
    }
  }

  return {
    isDeleted,
    pendingDeletion,
    requestPendingDeletion,
    cancelPendingDeletion,
    listExpiredPendingDeletions,
    emailFor,
    createdAtFor,
    upsertEmail,
    // #2351 3단계: 강제 탈퇴 이메일 차단 — 표가 없는 구간에서는 차단 없음으로 본다.
    async isSanctionedEmail({ productId, emailHash }) {
      try {
        const result = await pool.query(
          'SELECT 1 FROM lovetree_community_sanctioned_emails WHERE product_id = $1 AND email_hash = $2 AND lifted_at IS NULL',
          [productId, emailHash]
        );
        return result.rowCount > 0;
      } catch (error) {
        if (error && (error.code === '42P01' || error.code === '42703')) return false;
        throw error;
      }
    },
    async blockSanctionedEmail({ productId, emailHash, blockedBy, at = null }) {
      if (!productId || !emailHash || !blockedBy) return;
      await pool.query(
        `INSERT INTO lovetree_community_sanctioned_emails (product_id, email_hash, blocked_by, blocked_at)
         VALUES ($1, $2, $3, COALESCE($4::timestamptz, now()))
         ON CONFLICT (product_id, email_hash) DO UPDATE
           SET blocked_by = EXCLUDED.blocked_by, blocked_at = EXCLUDED.blocked_at, lifted_at = NULL, lifted_by = NULL`,
        [productId, emailHash, blockedBy, at]
      );
    },
    async liftSanctionedEmail({ productId, emailHash, liftedBy, at = null }) {
      if (!productId || !emailHash) return;
      await pool.query(
        `UPDATE lovetree_community_sanctioned_emails
          SET lifted_at = COALESCE($3::timestamptz, now()), lifted_by = $4
          WHERE product_id = $1 AND email_hash = $2 AND lifted_at IS NULL`,
        [productId, emailHash, at, liftedBy || null]
      );
    },
    // #2382: 일반 탈퇴 이메일 해시 1행 추가. 이메일 원문은 받지 않는다(해시만). 표가 없는 구간에서는 조용히 건너뛴다.
    async recordWithdrawalEmailHash({ productId, emailHash, at = null }) {
      if (!productId || !/^[a-f0-9]{64}$/.test(emailHash ?? '')) return;
      try {
        await pool.query(
          `INSERT INTO lovetree_account_delete_email_hashes (product_id, email_hash, requested_at)
           VALUES ($1, $2, COALESCE($3::timestamptz, now()))`,
          [productId, emailHash, at]
        );
      } catch (error) {
        if (error && (error.code === '42P01' || error.code === '42703')) return;
        throw error;
      }
    },
    // #2382: 해시별 최근 탈퇴 횟수(since 이후). 운영센터 표시용 — 반환은 해시쓰기 건수뿐이다.
    async withdrawalEmailHashCounts({ productId, emailHashes, since }) {
      const counts = new Map();
      const hashes = [...new Set((Array.isArray(emailHashes) ? emailHashes : []).filter((hash) => /^[a-f0-9]{64}$/.test(hash ?? '')))];
      if (!productId || hashes.length === 0 || !since) return counts;
      try {
        const result = await pool.query(
          `SELECT email_hash, count(*)::int AS n FROM lovetree_account_delete_email_hashes
            WHERE product_id = $1 AND email_hash = ANY($2::char(64)[]) AND requested_at > $3
            GROUP BY email_hash`,
          [productId, hashes, since]
        );
        for (const row of result.rows) counts.set(row.email_hash, Number(row.n) || 0);
      } catch (error) {
        if (error && (error.code === '42P01' || error.code === '42703')) return counts;
        throw error;
      }
      return counts;
    },
    async deleteAll({ productId, subjectId, subjectHash, at = null }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await lockStageVoterAccount(client, { productId, subjectId }, { exclusive: true });
        // 판단 적용과 같은 순서: 댓글 → 작업공간 → 순위. 순위 갱신의 외래 키 읽기는 막지 않는다.
        await client.query(`SELECT 1 FROM lovetree_community_comments
          WHERE product_id=$1 AND subject_id=$2 ORDER BY comment_id FOR UPDATE`, [productId, subjectId]);
        await lockWorkspace(client, productId, subjectId, { noKeyUpdate: true });
        const order = await projection.orderFor(client, productId);
        const voted = order ? await order.votesBySubject(subjectId) : [];
        const commented = order ? await order.commentsBySubject(subjectId) : [];
        const tables = {};
        for (const entry of ACCOUNT_USER_TABLES) {
          if (entry.table === DISCOVER_PROJECTION_TABLE && !order) {
            tables[entry.table] = 0;
            continue;
          }
          // #3063·#3182: 아직 적용되지 않았을 수 있는 표만 삭제 전에 있는지 본다. PostgreSQL 은 트랜잭션 안에서 42P01 이 한 번 나면,
          // 그 오류를 잡아도 뒤 질의가 모두 25P02 로 실패해 탈퇴 전체가 취소된다. 다른 표가 없는 것은 그대로 오류다.
          if (MAYBE_MISSING_TABLES.has(entry.table)) {
            const present = await client.query(`SELECT to_regclass($1) AS name`, [entry.table]);
            if (!present.rows[0]?.name) {
              tables[entry.table] = 0;
              continue;
            }
          }
          // #3135: 공유 행을 삭제하기 전에 그 공유 번호의 흐름 합계를 빈 번호로 합친다.
          // 표가 없으면 질의를 하지 않아 탈퇴는 그대로 끝난다.
          if (entry.table === 'lovetree_shares') {
            tables.lovetree_share_flow = await foldShareFlowForSubject(client, productId, subjectId);
          }
          // 남의 답글이 달린 댓글은 삭제하기 전에 자리로 바꿔 둔다(위 설명). 세는 수는 두 가지를 더한 처리 행 수다.
          const kept = entry.table === COMMENTS_TABLE ? await keepRepliedCommentsAsPlaceholders(client, { productId, subjectId }) : 0;
          const result = await client.query(
            `DELETE FROM ${entry.table} WHERE product_id = $1 AND (${entry.where})`,
            [productId, subjectId]
          );
          tables[entry.table] = result.rowCount + kept;
        }
        await order?.refreshActivity(commented);
        await order?.refreshRanks(voted);
        await client.query(
          `INSERT INTO lovetree_account_deletions (product_id, subject_hash, deleted_at)
           VALUES ($1, $2, COALESCE($3::timestamptz, now()))
           ON CONFLICT (product_id, subject_hash) DO UPDATE SET deleted_at = EXCLUDED.deleted_at`,
          [productId, subjectHash, at]
        );
        await client.query('COMMIT');
        if (order) projection.invalidateCounts();
        return { deleted: true, deletedAt: at, tables };
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    }
  };
}
