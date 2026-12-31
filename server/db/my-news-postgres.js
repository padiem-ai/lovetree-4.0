import { createHash } from 'node:crypto';
import {blockedPairSql, pendingDeletionOwnerSql, suspendedOwnerSql, visibleSocialShareSql} from './social-visibility-sql.js';
import { ROLE_AI_CUSTOMER, ROLE_TESTER } from '../admin-roles.js';
import { anyHidden, normalizeHideAi } from '../ai-reaction-settings.js';

const iso = (value) => (value instanceof Date ? value.toISOString() : value ? String(value) : null);

// #2840: 팔로우 소식 줄 id — 사람마다 한 줄이고(끊었다 다시 팔로우해도 한 줄), 공개 응답에 내부 계정 ID를
// 싣지 않게 해시만 쓴다. 메모리 저장소도 같은 id를 만든다.
export const followNewsLineId = (actor) => 'follow|' + createHash('sha256').update(String(actor)).digest('hex').slice(0, 24);

// #1098 3단계 — 내 소식 저장소(목록·안 읽은 수·읽음 표시).
// 기존 community 저장소(트리 단위 + 순간 단위 메서드)를 그대로 받아 위에 얹는다 — 기존 메서드는 한 줄도 바꾸지 않는다.
// 규칙은 서비스(server/my-news-service.js)가 정하고, 여기서는 표를 그대로 읽고 쓴다:
//  · 내(계정) 공유 행(lovetree_shares.subject_id = 나)에 남은 ♡·댓글·담기만 본다 — 내 트리와 그 순간이다.
//  · 내가 남긴 것(actor = 나)은 빼고, 시험 계정(tester)이 남긴 것도 뺀다.
//  · 숨김·삭제된 댓글(status <> 'visible')은 빼고, AI 명예회원(ai_customer) 몫은 ai_count 로 구분해 센다.
//  · 하루 묶음은 한국 날짜(Asia/Seoul) 기준이다 — 같은 날·같은 대상(트리/순간)·같은 종류(♡/댓글/담기)는 한 줄이다.
//  · ♡는 heart 하나만 본다(이슈 #1098 — 소식은 ♡·댓글·담기). 반응 표의 나머지 여섯 종은 소식이 아니다.
//  · #2840: 나를 팔로우한 사실(lovetree_community_follows.created_at)도 한 사람당 한 줄(follow)이다 — 새 표는 만들지 않는다.
//    팔로우 행은 (product,팔로워,팔로우)가 PK라 끊으면 지워지고 다시 팔로우하면 새 시각의 행 하나만 남는다.
const AI_ROLE_EXISTS = (column, subjectColumn = 'subject_id') => `EXISTS (
    SELECT 1 FROM lovetree_product_roles ar
     WHERE ar.product_id = ${column}.product_id AND ar.subject_id = ${column}.${subjectColumn}
       AND ar.role = '${ROLE_AI_CUSTOMER}')`;
// #3135: 모든 회원의 마음 · 댓글을 만든 뒤 거르지 않고, 원본 표에서 나($2)에게 오는 것만 읽는다. 아래 거름은 그대로 다시 본다.
const MY_SHARES = '(SELECT mine.share_id FROM lovetree_shares mine WHERE mine.product_id = $1 AND mine.subject_id = $2)';
const NEWS_SOURCES = `
  SELECT r.share_id, r.subject_id AS actor, 'heart'::text AS kind, r.target_kind, r.moment_id,
         NULL::text AS body, r.created_at, ${AI_ROLE_EXISTS('r')} AS is_ai, NULL::text AS reply_to,
         NULL::text AS followee_id, NULL::text AS comment_id,
         NULL::text AS discovery_id, NULL::text AS discovery_title, NULL::text AS discovery_video,
         NULL::text AS discovery_tree_id, NULL::text AS discovery_moment_id, NULL::text AS discovery_source
    FROM lovetree_community_reactions r
   WHERE r.product_id = $1 AND r.kind = 'heart' AND r.share_id IN ${MY_SHARES}
  UNION ALL
  SELECT c.share_id, c.subject_id AS actor, 'comment'::text AS kind, c.target_kind, c.moment_id,
         c.body, c.created_at, ${AI_ROLE_EXISTS('c')} AS is_ai, parent.subject_id AS reply_to,
         NULL::text AS followee_id, c.comment_id,
         NULL::text AS discovery_id, NULL::text AS discovery_title, NULL::text AS discovery_video,
         NULL::text AS discovery_tree_id, NULL::text AS discovery_moment_id, NULL::text AS discovery_source
    FROM lovetree_community_comments c
    LEFT JOIN lovetree_community_comments parent
      ON parent.product_id=c.product_id AND parent.comment_id=c.parent_id
   WHERE c.product_id = $1 AND c.status = 'visible' AND c.share_id IN ${MY_SHARES}
     AND (c.parent_id IS NULL OR parent.status IN ('visible','deleted'))
  UNION ALL
  SELECT f.share_id, f.subject_id AS actor, 'favorite'::text AS kind, 'tree'::text AS target_kind,
         ''::text AS moment_id, NULL::text AS body, f.created_at, ${AI_ROLE_EXISTS('f')} AS is_ai,
         NULL::text AS reply_to, NULL::text AS followee_id, NULL::text AS comment_id,
         NULL::text AS discovery_id, NULL::text AS discovery_title, NULL::text AS discovery_video,
         NULL::text AS discovery_tree_id, NULL::text AS discovery_moment_id, NULL::text AS discovery_source
    FROM lovetree_community_favorites f
   WHERE f.product_id = $1 AND f.share_id IN ${MY_SHARES}
  UNION ALL
  SELECT c.share_id, c.subject_id AS actor, 'reply'::text AS kind, c.target_kind, c.moment_id,
         c.body, c.created_at, ${AI_ROLE_EXISTS('c')} AS is_ai, parent.subject_id AS reply_to,
         NULL::text AS followee_id, c.comment_id,
         NULL::text AS discovery_id, NULL::text AS discovery_title, NULL::text AS discovery_video,
         NULL::text AS discovery_tree_id, NULL::text AS discovery_moment_id, NULL::text AS discovery_source
    FROM lovetree_community_comments c
    JOIN lovetree_community_comments parent
      ON parent.product_id=c.product_id AND parent.comment_id=c.parent_id
   WHERE c.product_id = $1 AND c.status = 'visible' AND parent.subject_id = $2
     AND parent.status IN ('visible','deleted') AND parent.parent_id IS NULL
  UNION ALL
  SELECT ''::text AS share_id, f.follower_subject_id AS actor, 'follow'::text AS kind, 'member'::text AS target_kind,
         ''::text AS moment_id, NULL::text AS body, f.created_at, ${AI_ROLE_EXISTS('f', 'follower_subject_id')} AS is_ai,
         NULL::text AS reply_to, f.followee_subject_id AS followee_id, NULL::text AS comment_id,
         NULL::text AS discovery_id, NULL::text AS discovery_title, NULL::text AS discovery_video,
         NULL::text AS discovery_tree_id, NULL::text AS discovery_moment_id, NULL::text AS discovery_source
    FROM lovetree_community_follows f
   WHERE f.product_id = $1 AND f.followee_subject_id = $2
  UNION ALL
  SELECT ''::text AS share_id, r.subject_id AS actor, 'discovery'::text AS kind, 'discovery'::text AS target_kind,
         ''::text AS moment_id, NULL::text AS body, r.created_at, ${AI_ROLE_EXISTS('r')} AS is_ai,
         NULL::text AS reply_to, d.subject_id AS followee_id, NULL::text AS comment_id,
         d.discovery_id AS discovery_id, d.title AS discovery_title, d.video_id AS discovery_video,
         d.tree_id AS discovery_tree_id, d.moment_id AS discovery_moment_id, d.source AS discovery_source
    FROM lovetree_v5_discovery_reactions r
    JOIN lovetree_v5_discoveries d ON d.product_id = r.product_id AND d.discovery_id = r.discovery_id
   WHERE r.product_id = $1 AND r.kind = 'fell' AND d.subject_id = $2`;
const NEWS_FILTER_BASE = `
  LEFT JOIN lovetree_shares s ON s.product_id = $1 AND s.share_id = n.share_id
 WHERE n.actor <> $2
   AND NOT ${blockedPairSql('$1','$2','n.actor')}
   -- #2351 3단계(대표 결정 12-10): 정지·영구 정지·강제 탈퇴 중인 회원이 남긴 ♡·댓글·담기는 소식에도 세지 않는다(풀리면 다시 보인다).
   AND NOT ${suspendedOwnerSql('$1', 'n.actor')}
   -- #3135: 탈퇴 대기(30일 복구 기간)인 회원이 남긴 것도 같다. 행은 그대로라 취소하면 다시 보인다.
   -- 줄·안 읽은 수·트리별 수가 이 조건을 함께 쓴다. 탈퇴 대기 표는 아래 공개 판정(visibleSocialShareSql)이 이미 읽는다.
   AND NOT ${pendingDeletionOwnerSql('$1', 'n.actor')}
   AND (
     -- #2840: 팔로우 줄은 공유 행이 없다 — 내(팔로우 받은 사람)가 대상이고, 끊으면 행이 사라진다.
     (n.kind = 'follow' AND n.target_kind = 'member' AND n.share_id = '' AND n.moment_id = '' AND n.followee_id = $2)
     -- #3021: 발견 게시물에 남긴 '나도 빠졌어'(fell) 한 줄 — 올린 사람(discovery 의 subject_id)에게만.
     OR (n.kind = 'discovery' AND n.target_kind = 'discovery' AND n.share_id = '' AND n.moment_id = '' AND n.followee_id = $2)
     OR (n.kind <> 'follow' AND s.share_id IS NOT NULL AND ${visibleSocialShareSql('n.actor')}
       AND (
         (s.subject_id = $2 AND n.kind <> 'reply'
           AND (n.kind <> 'comment' OR n.reply_to IS DISTINCT FROM $2)
           AND ($4::jsonb ? s.tree_id)
           AND (n.target_kind='tree' OR ($4::jsonb -> s.tree_id) ? n.moment_id))
         OR (n.kind='reply' AND n.reply_to=$2 AND ${visibleSocialShareSql('$2')})
       ))
   )
   AND NOT EXISTS (SELECT 1 FROM lovetree_product_roles tr
                    WHERE tr.product_id = $1 AND tr.subject_id = n.actor AND tr.role = '${ROLE_TESTER}')
   -- #3001: 봇(ai_customer)에게는 팔로우 알림을 보내지 않는다.
   AND NOT (n.kind = 'follow' AND EXISTS (SELECT 1 FROM lovetree_product_roles fr
                    WHERE fr.product_id = $1 AND fr.subject_id = n.followee_id AND fr.role = '${ROLE_AI_CUSTOMER}'))`;
// hideAi(#2246·#2249)면 주인이 막은 종류의 ai_customer 소식 줄을 뺀다(서비스가 설정을 보고 정한다).
// 종류는 서버 상수라 SQL에 그대로 적는다: 공감=heart, 담기=favorite, 댓글=comment·reply.
// #2840: 팔로우는 반응·담기·댓글 어느 하나가 아니라 '안 받음'(셋 다 숨김)일 때만 숨긴다.
function newsFilterAi(hideAi) {
  const hide = normalizeHideAi(hideAi);
  if (!anyHidden(hide)) return '';
  const kinds = [
    ...(hide.reactions ? ['heart'] : []),
    ...(hide.favorites ? ['favorite'] : []),
    ...(hide.comments ? ['comment', 'reply'] : []),
    ...(hide.reactions && hide.favorites && hide.comments ? ['follow'] : [])
  ];
  return `
   AND NOT (n.is_ai AND n.kind IN (${kinds.map((kind) => `'${kind}'`).join(', ')}))`;
}
function lineSql(hideAi, v51 = false) {
  const day = v51
    ? `CASE WHEN n.kind = 'discovery' THEN '' ELSE (n.created_at AT TIME ZONE 'Asia/Seoul')::date::text END`
    : `(n.created_at AT TIME ZONE 'Asia/Seoul')::date::text`;
  const discoveryCols = v51 ? `,
       CASE WHEN n.kind = 'discovery' THEN n.discovery_id ELSE '' END AS discovery_id,
       max(n.discovery_title) AS discovery_title,
       max(n.discovery_video) AS discovery_video,
       max(CASE WHEN n.kind = 'discovery' THEN n.discovery_tree_id ELSE '' END) AS discovery_tree_id,
       max(CASE WHEN n.kind = 'discovery' THEN n.discovery_moment_id ELSE '' END) AS discovery_moment_id,
       max(CASE WHEN n.kind = 'discovery' THEN n.discovery_source ELSE 'link' END) AS discovery_source` : '';
  const discoveryGroup = v51 ? `, CASE WHEN n.kind = 'discovery' THEN n.discovery_id ELSE '' END` : '';
  return `
WITH news AS (${NEWS_SOURCES})
SELECT ${day} AS day,
       n.kind, n.target_kind, n.share_id, s.tree_id, n.moment_id${discoveryCols},
       count(*)::int AS event_count,
       count(*) FILTER (WHERE n.is_ai)::int AS ai_count,
       max(n.created_at) AS last_at,
       (array_agg(n.body ORDER BY n.created_at DESC))[1] AS last_body,
       (array_agg(n.comment_id ORDER BY n.created_at DESC, n.comment_id DESC))[1] AS last_comment_id,
       array_agg(n.actor ORDER BY n.created_at DESC, n.actor COLLATE "C") AS actors,
       -- #2840: 팔로우는 사람마다 따로 묶는다(하루·대상이 같아도 팔로워가 다르면 다른 줄).
       -- 위치 번호(7)는 count(*) 집계라 GROUP BY에 쓰면 42803 오류다 — 식을 그대로 적는다.
       CASE WHEN n.kind = 'follow' THEN n.actor ELSE '' END AS follow_actor
  FROM news n
  ${NEWS_FILTER_BASE}${newsFilterAi(hideAi)}
 GROUP BY 1, 2, 3, 4, 5, 6, CASE WHEN n.kind = 'follow' THEN n.actor ELSE '' END${discoveryGroup}
 ORDER BY last_at DESC, day DESC, n.kind, n.target_kind, n.share_id, n.moment_id, follow_actor
 LIMIT $3`;
}
// #2711: 서재 책 아래 새 반응 한 줄 — 트리별·종류별 사건 수(묶음 줄 수가 아니다). 기준 시각은 트리마다 다르다(전역 읽음과 기기별 책 열람 시각 중 늦은 쪽을 서비스가 골라 $3로 넘긴다).
// #2840: 팔로우 줄은 트리가 없으므로(s.subject_id = $2 에서 빠진다) 이 집계에 들어가지 않는다.
function treeCountsSql(hideAi) {
  return `
WITH news AS (${NEWS_SOURCES})
SELECT s.tree_id, CASE WHEN n.kind IN ('comment','reply') THEN 'comment' ELSE n.kind END AS bucket, count(*)::int AS event_count
  FROM news n
  ${NEWS_FILTER_BASE}${newsFilterAi(hideAi)}
   AND s.subject_id = $2
   AND ($3::jsonb IS NULL OR ($3::jsonb ->> s.tree_id) IS NULL OR n.created_at > (($3::jsonb ->> s.tree_id)::timestamptz))
  GROUP BY 1, 2`;
}
function unreadSql(hideAi, byKind = false, v51 = false) {
  const dayGroup = v51
    ? `CASE WHEN n.kind = 'discovery' THEN '' ELSE (n.created_at AT TIME ZONE 'Asia/Seoul')::date::text END`
    : `(n.created_at AT TIME ZONE 'Asia/Seoul')::date`;
  const discoveryGroup = v51 ? `,
                  CASE WHEN n.kind = 'discovery' THEN n.discovery_id ELSE '' END` : '';
  return `
WITH news AS (${NEWS_SOURCES})
SELECT ${byKind ? 'lines.kind, ' : ''}count(*)::int AS unread_count
  FROM (SELECT ${byKind ? 'n.kind' : '1'}
          FROM news n
          ${NEWS_FILTER_BASE}${newsFilterAi(hideAi)}
           AND ($3::timestamptz IS NULL OR n.created_at > $3::timestamptz)
         -- #2840: 팔로우는 사람마다 한 줄이므로 안 읽은 수에서도 팔로워별로 센다.
         GROUP BY ${dayGroup}, n.kind, n.target_kind, n.share_id, n.moment_id,
                  CASE WHEN n.kind = 'follow' THEN n.actor ELSE '' END${discoveryGroup}) lines${byKind ? ' GROUP BY lines.kind' : ''}`;
}

const REPORT_NEWS_FILTER = `WHERE product_id=$1 AND reporter_subject_id=$2
           AND status IN ('resolved','dismissed') AND resolved_at IS NOT NULL`;

export function createMyNewsRepo(base, pool) {
  return {
    ...base,
    // #3135 신고자 알림에는 처리 시각 외에 신고나 상대방 정보를 읽지 않는다.
    async reportNewsTimes({productId, subjectId, limit = 50}) {
      const {rows} = await pool.query(
        `SELECT resolved_at FROM lovetree_community_reports
         ${REPORT_NEWS_FILTER}
         ORDER BY resolved_at DESC LIMIT $3`,
        [productId, subjectId, limit]
      );
      return rows.map(row => iso(row.resolved_at));
    },
    async unreadReportNewsCount({productId, subjectId, after = null}) {
      const {rows} = await pool.query(
        `SELECT count(*) AS unread_count FROM lovetree_community_reports
         ${REPORT_NEWS_FILTER}
           AND ($3::timestamptz IS NULL OR resolved_at > $3::timestamptz)`,
        [productId, subjectId, after]
      );
      return Number(rows[0]?.unread_count || 0);
    },
    // 내 소식 줄 목록 — 하루(KST)·종류·대상 묶음(팔로우는 사람마다 한 줄). 줄마다 count(사람+명예회원, 시험 계정 제외)와
    // aiCount(그중 명예회원 몫), 댓글 줄에는 가장 최근 본문(lastBody)을 함께 내려준다.
    async listMyNewsLines({productId, subjectId, limit = 50, targets, hideAi = false, v51 = false}) {
      const {rows} = await pool.query(lineSql(hideAi, v51), [productId, subjectId, limit, JSON.stringify(targets)]);
      return rows.map((row) => {
        const actors = [...new Set(row.actors || [])];
        const follow = row.kind === 'follow', discovery = v51 && row.kind === 'discovery';
        return {
        id: follow ? followNewsLineId(row.follow_actor || actors[0] || '')
          : discovery ? `discovery|${row.discovery_id || ''}`
          : `${row.day}|${row.kind}|${row.target_kind}|${row.share_id}|${row.moment_id || '-'}`,
        day: row.day,
        kind: row.kind,
        targetKind: row.target_kind,
        shareId: row.share_id,
        treeId: discovery ? (row.discovery_tree_id || '') : (row.tree_id || ''),
        momentId: discovery ? (row.discovery_moment_id || '') : (row.moment_id || ''),
        count: Number(row.event_count || 0),
        aiCount: Number(row.ai_count || 0),
        lastAt: iso(row.last_at),
        actorSubjectIds: actors,
        lastBody: (row.kind === 'comment' || row.kind === 'reply') ? (row.last_body ?? null) : null,
        commentId: (row.kind === 'comment' || row.kind === 'reply') ? (row.last_comment_id || '') : '',
        ...(discovery ? {discoveryId: row.discovery_id || '', title: row.discovery_title || '', video: row.discovery_video || '', source: row.discovery_source || 'link'} : {})
        };
      });
    },
    // 안 읽은 줄 수 — 마지막 읽은 시각 이후에 새로 생긴 일이 있는 줄의 수(after 가 없으면 전부).
    async unreadNewsCount({productId, subjectId, after = null, targets, hideAi = false, v51 = false}) {
      const {rows} = await pool.query(unreadSql(hideAi, false, v51), [productId, subjectId, after, JSON.stringify(targets)]);
      return Number(rows[0]?.unread_count || 0);
    },
    // #3213: 같은 줄을 종류별로 센다 — {heart:2, comment:1}. 더하면 unreadNewsCount 와 같다.
    async unreadNewsByKind({productId, subjectId, after = null, targets, hideAi = false, v51 = false}) {
      const {rows} = await pool.query(unreadSql(hideAi, true, v51), [productId, subjectId, after, JSON.stringify(targets)]);
      return Object.fromEntries(rows.map(row => [row.kind, Number(row.unread_count || 0)]));
    },
    // #2711: 트리별 새 반응 사건 수 — {treeId:{heart,comment,favorite}}. 남의 트리에서 내 댓글에 달린 답글(reply)은 내 책이 아니므로 빼고, 내 책의 답글은 댓글로 센다.
    async treeNewsCounts({productId, subjectId, afterByTree = null, targets, hideAi = false}) {
      const {rows} = await pool.query(treeCountsSql(hideAi), [productId, subjectId, afterByTree ? JSON.stringify(afterByTree) : null, JSON.stringify(targets)]);
      const trees = {};
      for (const row of rows) {
        if (!row.tree_id) continue;
        const entry = trees[row.tree_id] || (trees[row.tree_id] = {heart: 0, comment: 0, favorite: 0});
        if (row.bucket === 'heart' || row.bucket === 'comment' || row.bucket === 'favorite') entry[row.bucket] = Number(row.event_count || 0);
      }
      return trees;
    },
    // 읽음 표시 — 계정당 한 줄(표 PK). 시각은 뒤로 가지 않는다(두 창을 동시에 열어도 안전).
    async markNewsRead({productId, subjectId, at}) {
      const {rows} = await pool.query(
        `INSERT INTO lovetree_community_my_news_reads(product_id, subject_id, last_read_at, updated_at)
         VALUES ($1, $2, $3, now())
         ON CONFLICT (product_id, subject_id) DO UPDATE
           SET last_read_at = GREATEST(lovetree_community_my_news_reads.last_read_at, EXCLUDED.last_read_at),
               updated_at = now()
         RETURNING last_read_at`,
        [productId, subjectId, at]
      );
      return iso(rows[0]?.last_read_at);
    },
    async lastNewsReadAt({productId, subjectId}) {
      const {rows} = await pool.query(
        `SELECT last_read_at FROM lovetree_community_my_news_reads WHERE product_id = $1 AND subject_id = $2`,
        [productId, subjectId]
      );
      return rows[0] ? iso(rows[0].last_read_at) : null;
    }
  };
}
