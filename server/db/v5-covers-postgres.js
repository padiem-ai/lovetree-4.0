import { settled } from './v5-post-sql.js';
export const V5_COVERS_TABLE='lovetree_v5_covers';
export function createV5CoversRepo(pool){
 const key=({productId,subjectId})=>[productId,subjectId];
 return {
  read:input=>settled(async()=>{const row=(await pool.query('SELECT video_id,position_y FROM lovetree_v5_covers WHERE product_id=$1 AND subject_id=$2',key(input))).rows[0];return {cover:row?{id:row.video_id,y:row.position_y}:null}}),
  save:input=>settled(async()=>{if(input.cover===null){await pool.query('DELETE FROM lovetree_v5_covers WHERE product_id=$1 AND subject_id=$2',key(input));return {cover:null}}const {id,y}=input.cover;await pool.query('INSERT INTO lovetree_v5_covers(product_id,subject_id,video_id,position_y) VALUES ($1,$2,$3,$4) ON CONFLICT(product_id,subject_id) DO UPDATE SET video_id=EXCLUDED.video_id,position_y=EXCLUDED.position_y,updated_at=now()',[...key(input),id,y]);return {cover:{id,y}}})
 };
}
