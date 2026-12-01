import { ApiError } from './errors.js';
import { stageKeyForMoment, stageKeyMatchScore } from '../src/stage-key.js';

const MAX_REPRESENTATIVES = 5;
const MAX_TITLE_LENGTH = 100;
const MAX_PUBLIC_TREES = 80;
const minimumMatchScore = 0.5;

function keyFor(row, focus = false) {
 return stageKeyForMoment({
  url: row[focus ? 'focus_url' : 'moment_url'],
  startSeconds: row[focus ? 'focus_start_seconds' : 'start_seconds'],
  endSeconds: row[focus ? 'focus_end_seconds' : 'end_seconds']
 });
}

async function matching(repo,{productId,viewerSubjectId=null,shareId,momentId}){
 if(!repo?.candidates)throw new ApiError(503,'same_moment_unavailable','공개 순간을 조회할 수 없어요.');
 const rows=await repo.candidates({productId,viewerSubjectId,shareId,momentId});
 if(!rows.length)throw new ApiError(404,'moment_not_found','공개 순간을 찾을 수 없어요.');
 const focus=keyFor(rows[0],true),focusOwner=rows[0].focus_subject_id;
 if(!focus||!focusOwner)throw new ApiError(404,'moment_not_found','공개 순간을 찾을 수 없어요.');
 // A whole-video save or bookmark never identifies a particular shared moment.
 if(focus.kind!=='range')return {focus,rows:[]};
 return {focus,rows:rows.filter(row=>{
  if(!row.subject_id||row.subject_id===focusOwner||row.subject_id===viewerSubjectId)return false;
  const key=keyFor(row);
  return !!key&&key.kind==='range'&&stageKeyMatchScore(key,focus)>=minimumMatchScore;
 })};
}

// Keep counts and click-through results under the identical public/blocked scope.
// Internal subject keys are needed for de-duplication only and never serialized.
export async function sameMomentResult(repo,args){
 const {focus,rows}=await matching(repo,args);
 const people=new Map(),aiMembers=new Set();
 for(const row of rows){
  if(row.ai_tester===true){aiMembers.add(row.subject_id);continue;}
  if(!people.has(row.subject_id)){
   const key=keyFor(row);
   people.set(row.subject_id,{
    title:String(row.title||'').trim().slice(0,MAX_TITLE_LENGTH),
    startSeconds:key.startSeconds,endSeconds:key.endSeconds
   });
  }
 }
 return {peopleCount:people.size,aiMemberCount:aiMembers.size,matchingMomentCount:rows.length,
  overlap:{rule:'range_iou',threshold:minimumMatchScore},
  representatives:[...people.values()].slice(0,MAX_REPRESENTATIVES)};
}

// Invoked only when the viewer opens the list. No owner handle, account identifier,
// personal label, moment text, or unpublished tree is returned.
export async function sameMomentTrees(repo,args){
 const {rows}=await matching(repo,args);
 const trees=new Map();
 for(const row of rows){
  if(!row.share_id||!row.tree_id)continue;
  const key=row.subject_id+'\0'+row.tree_id;
  if(trees.has(key))continue;
  trees.set(key,{shareId:row.share_id,title:String(row.tree_title||'공개 트리').trim().slice(0,100)||'공개 트리'});
 }
 return {items:[...trees.values()].slice(0,MAX_PUBLIC_TREES),
  hasMore:trees.size>MAX_PUBLIC_TREES};
}
