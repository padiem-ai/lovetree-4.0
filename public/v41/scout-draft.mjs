// #823: rule-only proposals. This module never calls a service or saves data.
import {suggestTagsFromTitle,normalizeTags,parseTag,tagValues,tagKey} from './tags.mjs';
import {rangeFields} from './domain.mjs';
import {isSameVideoMoment} from './quick-intake.mjs';
import {videoKey} from './same-stage.mjs';

const taggedKeys=(values,kind)=>new Set(tagValues(values,kind).map(tagKey).filter(Boolean));
const intersects=(a,b)=>[...a].some(value=>b.has(value));
const momentsOf=tree=>Array.isArray(tree?.moments)?tree.moments:[];
const savedTags=moment=>Array.isArray(moment?.keywords)?moment.keywords:[];
const allTags=trees=>[...new Set(trees.flatMap(tree=>momentsOf(tree).flatMap(savedTags)))];
const recentOf=tree=>String(tree?.updatedAt||tree?.createdAt||'');
const momentRecent=moment=>String(moment?.createdAt||moment?.date||'');
const rawRange=moment=>rangeFields({startSeconds:moment?.startSeconds,endSeconds:moment?.endSeconds},moment?.url||'');

export function scoutTagCandidates(title,trees=[]){
  const proposed=suggestTagsFromTitle(title,{knownTags:allTags(trees)});
  const seen=new Set();
  return proposed.proposals.filter(tag=>{
    if(!tag.raw||!['artist','song','stage'].includes(tag.kindId))return false;
    const key=tag.kindId+'|'+tagKey(tag.value);
    if(seen.has(key))return false;
    seen.add(key);return true;
  }).map(tag=>tag.raw).slice(0,12);
}

// Future suggestion provider seam. firstLine stays empty in this stage.
export function getScoutSuggestions(draft,{trees=[]}={}){
  const existing=Array.isArray(trees)?trees.filter(t=>t&&t.id):[];
  const keywords=normalizeTags(draft?.keywords).tags;
  const artists=taggedKeys(keywords,'artist'), songs=taggedKeys(keywords,'song');
  const treeCandidates=existing.map((tree,index)=>({
    treeId:tree.id,
    name:String(tree.title||tree.subject||'트리'),
    reason:artists.size&&momentsOf(tree).some(m=>intersects(artists,taggedKeys(savedTags(m),'artist')))
      ?'같은 가수':'최근 사용',
    updatedAt:recentOf(tree),index
  })).sort((a,b)=>Number(b.reason==='같은 가수')-Number(a.reason==='같은 가수')
    ||b.updatedAt.localeCompare(a.updatedAt)||a.index-b.index)
    .map(({index,updatedAt,...row})=>row);

  const candidates=[];
  for(const tree of existing){
    for(const moment of momentsOf(tree)){
      const tags=savedTags(moment);
      const sameSong=songs.size>0&&intersects(songs,taggedKeys(tags,'song'));
      const sameArtist=artists.size>0&&intersects(artists,taggedKeys(tags,'artist'));
      if(!sameSong&&!sameArtist)continue;
      candidates.push({
        treeId:tree.id, momentId:moment.id,
        treeName:String(tree.title||tree.subject||'트리'),
        title:String(moment.title||'이전 순간'), reason:sameSong?'같은 노래':'같은 가수',
        weight:sameSong?2:1, at:momentRecent(moment)
      });
    }
  }
  candidates.sort((a,b)=>b.weight-a.weight||b.at.localeCompare(a.at)
    ||String(a.treeId).localeCompare(String(b.treeId))
    ||String(a.momentId).localeCompare(String(b.momentId)));
  return {
    firstLine:'',
    treeCandidates,
    connectCandidates:candidates.slice(0,3).map(({weight,at,...row})=>row)
  };
}

function intersectsRanges(a,b){
  const fromA=a.startSeconds,toA=a.endSeconds,fromB=b.startSeconds,toB=b.endSeconds;
  const rangeA=Number.isSafeInteger(fromA)&&Number.isSafeInteger(toA)&&toA>fromA;
  const rangeB=Number.isSafeInteger(fromB)&&Number.isSafeInteger(toB)&&toB>fromB;
  if(rangeA&&rangeB)return Math.min(toA,toB)>Math.max(fromA,fromB);
  if(rangeA&&Number.isSafeInteger(fromB))return fromB>=fromA&&fromB<toA;
  if(rangeB&&Number.isSafeInteger(fromA))return fromA>=fromB&&fromA<toB;
  return false;
}

// Reuse the exact-match rule, then extend it only for overlapping video intervals.
export function findScoutDuplicate(trees,draft,treeId){
  const tree=(Array.isArray(trees)?trees:[]).find(item=>item?.id===treeId);
  if(!tree||!draft?.url)return null;
  const targetKey=videoKey(draft.url);
  const draftRange=rawRange(draft);
  return momentsOf(tree).find(moment=>{
    if(isSameVideoMoment(moment,draft.url))return true;
    if(!targetKey||videoKey(moment.url)!==targetKey)return false;
    return intersectsRanges(rawRange(moment),draftRange);
  })||null;
}

export function scoutKeywordsFromText(text){
  const items=String(text||'').split(/\r?\n/).map(value=>value.trim()).filter(Boolean);
  const answer=normalizeTags(items);
  return answer;
}
