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
// #823 후속: 가장 최근에 담은 순간 — 순간 날짜가 아니라 만든 시각(createdAt)만 본다.
// 만든 시각이 없거나 읽히지 않으면 그 순간은 ① 계산에 넣지 않는다(날짜로 대신하지 않는다).
const createdAtMs=m=>{
  const value=m?.createdAt;
  if(typeof value!=='string'||!value.trim())return null;
  const ms=Date.parse(value);
  return Number.isNaN(ms)?null:ms;
};
const lastMomentAt=tree=>{
  let best=null;
  for(const m of momentsOf(tree)){
    const ms=createdAtMs(m);
    if(ms===null)continue;
    if(best===null||ms>best)best=ms;
  }
  return best===null?'':new Date(best).toISOString();
};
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
// #2335: 미리 고를 트리 — ① 가장 최근에 순간을 담은 트리 ② 담은 적이 없으면 같은 가수 태그가 가장 많은 트리 ③ 둘 다 없으면 기본값(목록 첫째).
export function scoutDefaultTreeId(draft,{trees=[]}={}){
  const existing=Array.isArray(trees)?trees.filter(t=>t&&t.id):[];
  if(!existing.length)return '';
  const lastOf=tree=>lastMomentAt(tree);
  const ranked=existing.map((tree,index)=>({tree,index,last:lastOf(tree)}));
  const withMoments=ranked.filter(r=>r.last);
  if(withMoments.length){
    withMoments.sort((a,b)=>b.last.localeCompare(a.last)||a.index-b.index);
    return withMoments[0].tree.id;
  }
  const artists=taggedKeys(normalizeTags(draft?.keywords).tags,'artist');
  if(artists.size){
    const counted=ranked.map(r=>({...r,count:momentsOf(r.tree).filter(m=>intersects(artists,taggedKeys(savedTags(m),'artist'))).length})).filter(r=>r.count>0);
    if(counted.length){
      counted.sort((a,b)=>b.count-a.count||a.index-b.index);
      return counted[0].tree.id;
    }
  }
  return existing[0].id;
}

export function getScoutSuggestions(draft,{trees=[]}={}){
  const existing=Array.isArray(trees)?trees.filter(t=>t&&t.id):[];
  const keywords=normalizeTags(draft?.keywords).tags;
  const artists=taggedKeys(keywords,'artist'), songs=taggedKeys(keywords,'song');
  const defaultId=scoutDefaultTreeId(draft||{},{trees:existing});
  const treeCandidates=existing.map((tree,index)=>({
    treeId:tree.id,
    name:String(tree.title||tree.subject||'트리'),
    reason:tree.id===defaultId?(lastMomentAt(tree)?'최근에 담은 트리':(artists.size&&momentsOf(tree).some(m=>intersects(artists,taggedKeys(savedTags(m),'artist')))?'같은 가수':'최근 사용')):'최근 사용',
    updatedAt:recentOf(tree),index
  })).sort((a,b)=>Number(b.treeId===defaultId)-Number(a.treeId===defaultId)
    ||Number(b.reason==='같은 가수')-Number(a.reason==='같은 가수')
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

// #823: 이미 태그 후보 칸에 들어 있는 태그는 새 태그 제안에서 빼고 보여 준다(값 기준으로 겹침을 본다).
export function visibleScoutSuggestions(suggestions, tagsText){
  const existing=new Set();
  for(const line of String(tagsText||'').split(/\r?\n/)){
    const text=line.trim();
    if(!text)continue;
    existing.add(tagKey(text));
    const parsed=parseTag(text);
    if(parsed)existing.add(tagKey(parsed.value));
  }
  const seen=new Set();
  const out=[];
  for(const item of Array.isArray(suggestions)?suggestions:[]){
    const text=typeof item==='string'?item.trim():'';
    if(!text)continue;
    const parsed=parseTag(text);
    const valueKey=tagKey(parsed?parsed.value:text);
    if(existing.has(tagKey(text))||existing.has(valueKey)||seen.has(valueKey))continue;
    seen.add(valueKey);
    out.push(text);
  }
  return out;
}
