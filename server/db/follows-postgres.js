import { blockedPairSql, discoverOptInSql, discoverShareCandidateSql, pendingDeletionOwnerSql, publicUnhiddenTreeSql, suspendedOwnerSql } from './social-visibility-sql.js';
import { ROLE_AI_CUSTOMER } from '../admin-roles.js';
import { characterField } from '../handles.js';

// #3001(#1426 변경): 팔로워 수·목록은 공개 아이디만 내보인다. 차단(양쪽)·제재·탈퇴 대기·공개 아이디 없는 회원은 거른다.
// #2824 결정 6: 한 사람이 팔로우할 수 있는 수는 모두 5000명, 최근 24시간 동안 새로 팔로우하는 수는 200명까지다.
export const FOLLOW_LIMIT=5000;
export const FOLLOW_DAILY_LIMIT=200;
// 목록 읽기는 한도와 따로 둔다 — 한도를 건너뛰는 무제한 회원의 목록이 잘리지 않게.
export const FOLLOW_LIST_MAX=100000;
const iso=value=>value instanceof Date?value.toISOString():String(value);

// Follow insertion and blocking must serialize on the same unordered pair.
// Advisory transaction locks also cover the interval between block insertion and follow cleanup.
export async function lockFollowPair(client,{productId,first,second}){
 const pair=[first,second].sort();
 await client.query(`SELECT pg_advisory_xact_lock(hashtext('lovetree-follow-pair'),hashtext($1))`,[JSON.stringify([productId,...pair])]);
}

export function createFollowRepo(pool){
 if(!pool||typeof pool.query!=='function'||typeof pool.connect!=='function')throw new Error('PostgreSQL pool is required');
 return {
  async follow({productId,followerSubjectId,followeeSubjectId,unlimited=false,followBack=false,bot=false}){
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
    await lockFollowPair(client,{productId,first:followerSubjectId,second:followeeSubjectId});
    // Two simultaneous new follows from one account cannot both pass the 500 cap.
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('lovetree-follow-limit'),hashtext($1))`,[JSON.stringify([productId,followerSubjectId])]);
    const blocked=await client.query(`SELECT ${blockedPairSql('$1', '$2', '$3')} AS blocked`,[productId,followerSubjectId,followeeSubjectId]);
    if(blocked.rows[0]?.blocked){await client.query('COMMIT');return {blocked:true};}
    const existing=await client.query(`SELECT created_at FROM lovetree_community_follows
     WHERE product_id=$1 AND follower_subject_id=$2 AND followee_subject_id=$3`,[productId,followerSubjectId,followeeSubjectId]);
    if(existing.rows[0]){await client.query('COMMIT');return {createdAt:iso(existing.rows[0].created_at)};}
    const count=await client.query(`SELECT count(*)::int AS n,
      (count(*) FILTER (WHERE created_at > now() - interval '24 hours'))::int AS recent FROM lovetree_community_follows
     WHERE product_id=$1 AND follower_subject_id=$2`,[productId,followerSubjectId]);
    // #2528: 무제한 회원(관리자·AI 고객·베타 표시)은 팔로우 수 한도를 판정하지 않는다.
    if(!unlimited&&Number(count.rows[0]?.n||0)>=FOLLOW_LIMIT){await client.query('COMMIT');return {limitReached:true};}
    if(!unlimited&&Number(count.rows[0]?.recent||0)>=FOLLOW_DAILY_LIMIT){await client.query('COMMIT');return {dailyLimitReached:true};}
    // Recheck public status in the write transaction, not just in the service preflight.
    // #2904: 맞팔로우(상대가 _먼저_ 나를 따름)는 공개 트리가 없어도 이어진다 — 그때는 공개 트리 조건을 걸지 않는다.
    // #3001: 봇(ai_customer)은 공개 아이디가 있으면 공개 트리가 없어도 팔로우를 받는다.
    const eligibleSql=followBack?'':bot?`WHERE EXISTS (
       SELECT 1 FROM lovetree_product_roles br
       WHERE br.product_id=$1 AND br.subject_id=$3 AND br.role='${ROLE_AI_CUSTOMER}'
      ) AND NOT ${suspendedOwnerSql('$1','$3')} AND NOT ${pendingDeletionOwnerSql('$1','$3')}`:`WHERE EXISTS (
       SELECT 1 FROM lovetree_shares s
       WHERE s.product_id=$1 AND s.subject_id=$3 AND ${discoverShareCandidateSql}
         AND ${discoverOptInSql()} AND ${publicUnhiddenTreeSql}
      )`;
    const inserted=await client.query(`INSERT INTO lovetree_community_follows
      (product_id,follower_subject_id,followee_subject_id)
      SELECT $1,$2,$3 ${eligibleSql} ON CONFLICT DO NOTHING RETURNING created_at`,[productId,followerSubjectId,followeeSubjectId]);
    await client.query('COMMIT');
    return inserted.rows[0]?{createdAt:iso(inserted.rows[0].created_at)}:{unavailable:true};
   }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
   finally{client.release();}
  },
  // #3000 묶음 D: 공개 팔로워 총계(대표 결정 12-20 — 4.1 도 팔로워 수를 공개한다). 계정 번호가 아니라 사람별 수만 돌려준다.
  async countsByFollowee({productId}){
   const {rows}=await pool.query(`SELECT followee_subject_id, count(*)::int AS n FROM lovetree_community_follows
     WHERE product_id=$1 AND NOT ${blockedPairSql('product_id', 'follower_subject_id', 'followee_subject_id')}
     GROUP BY followee_subject_id`,[productId]);
   const out=new Map();for(const row of rows)out.set(row.followee_subject_id,Number(row.n)||0);return out;
  },
  async unfollow({productId,followerSubjectId,followeeSubjectId}){
   await pool.query(`DELETE FROM lovetree_community_follows
     WHERE product_id=$1 AND follower_subject_id=$2 AND followee_subject_id=$3`,[productId,followerSubjectId,followeeSubjectId]);
  },
  async list({productId,followerSubjectId}){
   // #3135: 탈퇴 대기인 회원은 내 팔로우 목록에서도 빠진다. 행은 그대로라 취소하면 다시 보인다.
   // 탈퇴 대기 표가 아직 없는 구간(42P01·42703)에서는 그 조건만 빼고 전처럼 읽는다.
   const read=pending=>pool.query(`SELECT h.handle,f.created_at,to_jsonb(h)->>'character_id' AS character_id FROM lovetree_community_follows f
     JOIN lovetree_account_handles h ON h.product_id=f.product_id AND h.subject_id=f.followee_subject_id
     WHERE f.product_id=$1 AND f.follower_subject_id=$2
       AND NOT ${blockedPairSql('f.product_id', 'f.follower_subject_id', 'f.followee_subject_id')}${pending?`
       AND NOT ${pendingDeletionOwnerSql('f.product_id', 'f.followee_subject_id')}`:''}
     ORDER BY f.created_at DESC,h.handle ASC LIMIT $3`,[productId,followerSubjectId,FOLLOW_LIST_MAX]);
   let rows;
   try{({rows}=await read(true));}
   catch(error){
    if(!(error&&(error.code==='42P01'||error.code==='42703')))throw error;
    ({rows}=await read(false));
   }
   return rows.map(row=>({handle:row.handle,createdAt:iso(row.created_at),...characterField(row.character_id)}));
  },
  async followers({productId,followeeSubjectId,viewerSubjectId=null,limit=FOLLOW_LIST_MAX}){
   const take=Math.max(1,Math.min(FOLLOW_LIST_MAX,Math.trunc(Number(limit))||FOLLOW_LIST_MAX));
   const {rows}=await pool.query(`SELECT f.follower_subject_id,h.handle,f.created_at,to_jsonb(h)->>'character_id' AS character_id FROM lovetree_community_follows f
     JOIN lovetree_account_handles h ON h.product_id=f.product_id AND h.subject_id=f.follower_subject_id
     WHERE f.product_id=$1 AND f.followee_subject_id=$2
       AND NOT ${blockedPairSql('f.product_id', 'f.follower_subject_id', 'f.followee_subject_id')}
       AND NOT ${suspendedOwnerSql('f.product_id', 'f.follower_subject_id')}
       AND NOT ${pendingDeletionOwnerSql('f.product_id', 'f.follower_subject_id')}
       AND NOT ${blockedPairSql('f.product_id', '$3', 'f.follower_subject_id')}
     ORDER BY f.created_at DESC,h.handle ASC LIMIT $4`,[productId,followeeSubjectId,viewerSubjectId||'',take]);
   return rows.map(row=>({subjectId:row.follower_subject_id,handle:row.handle,createdAt:iso(row.created_at),...characterField(row.character_id)}));
  },
  async isFollowing({productId,followerSubjectId,followeeSubjectId}){
   const {rows}=await pool.query(`SELECT EXISTS(
     SELECT 1 FROM lovetree_community_follows f WHERE f.product_id=$1
       AND f.follower_subject_id=$2 AND f.followee_subject_id=$3
       AND NOT ${blockedPairSql('f.product_id', '$2', '$3')}
   ) AS following`,[productId,followerSubjectId,followeeSubjectId]);
   return !!rows[0]?.following;
  }
 };
}
