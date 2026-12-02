// #1426: relationships stay private. Public handles are resolved only at API boundaries.
export const FOLLOW_LIMIT=100000;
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
  async follow({productId,followerSubjectId,followeeSubjectId}){
   const client=await pool.connect();
   try{
    await client.query('BEGIN');
    await lockFollowPair(client,{productId,first:followerSubjectId,second:followeeSubjectId});
    // Two simultaneous new follows from one account cannot both pass the 500 cap.
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('lovetree-follow-limit'),hashtext($1))`,[JSON.stringify([productId,followerSubjectId])]);
    const blocked=await client.query(`SELECT EXISTS(SELECT 1 FROM lovetree_community_blocks
     WHERE product_id=$1 AND ((blocker_subject_id=$2 AND blocked_subject_id=$3)
       OR (blocker_subject_id=$3 AND blocked_subject_id=$2))) AS blocked`,[productId,followerSubjectId,followeeSubjectId]);
    if(blocked.rows[0]?.blocked){await client.query('COMMIT');return {blocked:true};}
    const existing=await client.query(`SELECT created_at FROM lovetree_community_follows
     WHERE product_id=$1 AND follower_subject_id=$2 AND followee_subject_id=$3`,[productId,followerSubjectId,followeeSubjectId]);
    if(existing.rows[0]){await client.query('COMMIT');return {createdAt:iso(existing.rows[0].created_at)};}
    const count=await client.query(`SELECT count(*)::int AS n FROM lovetree_community_follows
     WHERE product_id=$1 AND follower_subject_id=$2`,[productId,followerSubjectId]);
    if(Number(count.rows[0]?.n||0)>=FOLLOW_LIMIT){await client.query('COMMIT');return {limitReached:true};}
    // Recheck public status in the write transaction, not just in the service preflight.
    const inserted=await client.query(`INSERT INTO lovetree_community_follows
      (product_id,follower_subject_id,followee_subject_id)
      SELECT $1,$2,$3 WHERE EXISTS (
       SELECT 1 FROM lovetree_shares s
       WHERE s.product_id=$1 AND s.subject_id=$3 AND s.status='active' AND s.moment_count>=3
         AND EXISTS(SELECT 1 FROM lovetree_tree_discover d WHERE d.product_id=s.product_id
           AND d.subject_id=s.subject_id AND d.tree_id=s.tree_id AND d.discover=true)
         AND EXISTS(SELECT 1 FROM lovetree_tree_visibility v WHERE v.product_id=s.product_id
           AND v.subject_id=s.subject_id AND v.tree_id=s.tree_id AND v.visibility='public')
         AND NOT EXISTS(SELECT 1 FROM lovetree_shares other
           JOIN lovetree_community_hidden_shares h ON h.product_id=other.product_id AND h.share_id=other.share_id
           WHERE other.product_id=s.product_id AND other.subject_id=s.subject_id AND other.tree_id=s.tree_id)
      ) ON CONFLICT DO NOTHING RETURNING created_at`,[productId,followerSubjectId,followeeSubjectId]);
    await client.query('COMMIT');
    return inserted.rows[0]?{createdAt:iso(inserted.rows[0].created_at)}:{unavailable:true};
   }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
   finally{client.release();}
  },
  async unfollow({productId,followerSubjectId,followeeSubjectId}){
   await pool.query(`DELETE FROM lovetree_community_follows
     WHERE product_id=$1 AND follower_subject_id=$2 AND followee_subject_id=$3`,[productId,followerSubjectId,followeeSubjectId]);
  },
  async list({productId,followerSubjectId}){
   const {rows}=await pool.query(`SELECT h.handle,f.created_at FROM lovetree_community_follows f
     JOIN lovetree_account_handles h ON h.product_id=f.product_id AND h.subject_id=f.followee_subject_id
     WHERE f.product_id=$1 AND f.follower_subject_id=$2
       AND NOT EXISTS(SELECT 1 FROM lovetree_community_blocks b WHERE b.product_id=f.product_id
         AND ((b.blocker_subject_id=f.follower_subject_id AND b.blocked_subject_id=f.followee_subject_id)
           OR (b.blocker_subject_id=f.followee_subject_id AND b.blocked_subject_id=f.follower_subject_id)))
     ORDER BY f.created_at DESC,h.handle ASC LIMIT $3`,[productId,followerSubjectId,FOLLOW_LIMIT]);
   return rows.map(row=>({handle:row.handle,createdAt:iso(row.created_at)}));
  },
  async isFollowing({productId,followerSubjectId,followeeSubjectId}){
   const {rows}=await pool.query(`SELECT EXISTS(
     SELECT 1 FROM lovetree_community_follows f WHERE f.product_id=$1
       AND f.follower_subject_id=$2 AND f.followee_subject_id=$3
       AND NOT EXISTS(SELECT 1 FROM lovetree_community_blocks b WHERE b.product_id=f.product_id
         AND ((b.blocker_subject_id=$2 AND b.blocked_subject_id=$3)
           OR (b.blocker_subject_id=$3 AND b.blocked_subject_id=$2)))
   ) AS following`,[productId,followerSubjectId,followeeSubjectId]);
   return !!rows[0]?.following;
  }
 };
}
