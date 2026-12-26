// 둘러보기 소개 상태와 내 소식의 소개 한 줄(#1495).
// 2026-11-27 대표 결정: 순간이 최소 수에 닿을 때 뜨던 소개 물음 창은 없앴다. 같은 조건(쓰기 가능한 계정·순간 최소 수 이상·
// 아직 소개 안 함)이면 내 소식에 트리마다 한 줄을 남기고, [소개하기]는 창의 '소개하기'와 같은 저장(PUT /api/trees/<id>/discover)이다.
// 옛 물음 기록(lt41.discoverAsked)은 그대로 두고 읽지 않는다. 떠 있던 첫 공개 안내(#538)도 공유 판 설명으로 옮겨 없앴다.
import {localDateOnly} from '../local-date.mjs';
import {DISCOVER_MIN_MOMENTS} from '../first-tree-guide.mjs';

// 소개 줄 기록: [{treeId, day, offered, seen}] — offered는 줄을 보일지(확인 당시 소개 안 함), seen은 내 소식을 열어 봤는지.
// 소개 켜짐/꺼짐 값 자체는 저장하지 않는다(서버 discover 값이 기준이다).
export const DISCOVER_NEWS_KEY = 'lt41.discoverNews';

export function createDiscoverRuntime(ctx,{storage:given=null}={}){
  let countTreeMoments, discoverState, listedState, pendingState;
  // 트리 id → 공유되어 공개인지(공유 주소가 살아 있고 공개 상태). 내 소식의 소개 줄은 true인 트리에만 남긴다(#1813).
  const sharedState = new Map();
  const storage = () => { try { return given || globalThis.localStorage || null; } catch { return null; } };
  function readNews(){
   try{const raw=JSON.parse(storage()?.getItem(DISCOVER_NEWS_KEY)||'[]');return Array.isArray(raw)?raw.filter(row=>row&&typeof row.treeId==='string'):[];}catch{return[];}
  }
  function writeNews(rows){try{storage()?.setItem(DISCOVER_NEWS_KEY,JSON.stringify(rows));}catch{/* 저장소가 막히면 이번 접속만 */}}

  // 트리 id → 마지막으로 확인한 소개 값(내 소식 줄·공유 판이 본다), 지금 둘러보기 목록에 실제로 나오는지(listed), 순간이 모이면 나올 상태(pending) — 서재 표시가 뒤 두 값을 본다.
  // 서버가 listed 를 알려 준 경우에만 그것을 쓰고, 없으면(옛 응답·시험 대역) 소개 값 그대로 따른다. pending 은 알려 줄 때만 참이다.
  const listedOf=(answer,discover)=>answer&&typeof answer.listed==='boolean'?answer.listed:discover===true;
  const pendingOf=answer=>answer?.pending===true;
  const discoverReads = new Map();
  async function refreshTreeDiscover(treeId,quiet){
   const read=Symbol();discoverReads.set(treeId,read);
   try{const answer=await ctx.shareApi.getTreeDiscover(treeId);if(!answer.ok||discoverReads.get(treeId)!==read)return null;
    discoverState.set(treeId,answer.discover===true);listedState.set(treeId,listedOf(answer,answer.discover===true));pendingState.set(treeId,pendingOf(answer));if(!quiet)publishDiscover();return answer.discover===true;}catch{return null}
  }
  function discoverOf(treeId){return discoverState.has(treeId)?discoverState.get(treeId):null;}
  function rememberDiscover(treeId,discover,listed,pending){
   // 먼저 시작한 서재 조회가 공유 창의 새 값이나 무효화를 덮지 않는다.
   discoverReads.delete(treeId);
   if(discover===null){
    // 응답 유실은 '꺼짐'이 아니다. 서재를 다시 열면 조회할 수 있도록 비운다.
    discoverState.delete(treeId);listedState.delete(treeId);pendingState.delete(treeId);
   }else{
    discoverState.set(treeId,discover===true);listedState.set(treeId,typeof listed==='boolean'?listed:discover===true);pendingState.set(treeId,pending===true);
   }
   publishDiscover();
  }
  // 서재 화면이 카드 표시를 그릴 때 읽는 값 — 지금 둘러보기에 나오는 트리(LT41_DISCOVER)와, 소개는 켰지만 아직 안 보이는 트리(LT41_DISCOVER_PENDING, 값은 순간 최소 수).
  // batch는 '서재가 뜬 뒤의 확인을 모두 끝냈다'는 표시다(#2140) — 받는 쪽은 이 값으로 그리기 끝남을 안다.
  function publishDiscover(batch){
   const out={},pending={};for(const [id,on] of listedState)if(on)out[id]=true;
   for(const [id,on] of pendingState)if(on&&!out[id])pending[id]=DISCOVER_MIN_MOMENTS;
   try{globalThis.LT41_DISCOVER=out;globalThis.LT41_DISCOVER_PENDING=pending;}catch{}
   try{const type=globalThis.LT41_MSG?.discoverState;if(type)for(const frame of (ctx.frames?.()||[]))frame.contentWindow?.postMessage(batch?{type,trees:out,batch:true}:{type,trees:out},globalThis.location?.origin);}catch{}
  }

  // #1446 조건 그대로: 서버 저장이 확인된 뒤(status=synced) 쓰기 가능한 계정에서 순간 최소 수 이상 트리 중 아직 줄을 남기지 않은 것.
  // 이미 소개 중이면 줄 없이 기록만, 확인에 실패하면 기록하지 않아 다음 저장 때 다시 본다.
  // 공유 주소로 이동한 뒤 늦게 온 응답은 이전 계정의 줄을 남기지 않는다.
  // 2026-11-30(#1813): 소개 줄은 공유된 공개 트리에만 띄운다 — 살아 있는 공유 주소가 있고 공개 상태여야 한다.
  // 나만 보기이거나 공유 전인 트리에는 줄을 남기지 않는다(다음 저장 때 다시 본다).
  async function sharedShares(){
   const shares=[];
   let cursor=null;
   for(let page=0;page<5;page+=1){
    const answer=await ctx.shareApi.list(cursor);
    if(!answer?.ok)return null;
    shares.push(...(answer.shares||[]));
    if(!answer.nextCursor)break;
    cursor=answer.nextCursor;
   }
   return shares;
  }
  async function refreshTreeShared(treeId,shares){
   try{
    const answer=await ctx.shareApi.getTreeVisibility(treeId);
    if(!answer?.ok||!shares)return null;
    const shown=shares.some(share=>share.treeId===treeId&&share.status==='active')&&answer.visibility==='public';
    sharedState.set(treeId,shown);
    return shown;
   }catch{return null}
  }
  async function offerDiscover(treeIds){
   let added=false;
   let shares;
   for(const treeId of treeIds||[]){
    if(readNews().some(row=>row.treeId===treeId))continue;
    const discover=await refreshTreeDiscover(treeId);
    if(ctx.source!=='server'||/^#share\//.test(globalThis.location?.hash||''))return;
    if(discover===null)continue;
    if(shares===undefined)shares=await sharedShares().catch(()=>null);
    const shown=await refreshTreeShared(treeId,shares);
    if(shown!==true)continue;
    const rows=readNews();if(rows.some(row=>row.treeId===treeId))continue;
    rows.push({treeId,day:localDateOnly(new Date())||'',offered:discover===false,seen:false});
    writeNews(rows);
    if(discover===false)added=true;
   }
   if(added)void ctx.shellSettings?.refreshMyNewsCount?.();
  }
  function discoverNewsLines(){
   const trees=Array.isArray(ctx.model?.trees)?ctx.model.trees:[];
   return readNews().filter(row=>row.offered&&trees.some(tree=>tree.id===row.treeId)&&sharedState.get(row.treeId)!==false)
    .map(row=>({treeId:row.treeId,day:row.day,done:discoverState.get(row.treeId)===true}));
  }
  function unseenDiscoverCount(){return discoverNewsLines().filter(line=>!line.done&&!readNews().find(row=>row.treeId===line.treeId)?.seen).length;}
  function markDiscoverNewsSeen(){const rows=readNews();if(!rows.some(row=>!row.seen))return;writeNews(rows.map(row=>({...row,seen:true})));}
  // [소개하기]: 창의 '소개하기'와 같은 저장. 실패하면 줄을 그대로 두고 안내 문구를 돌려준다.
  async function introduceTree(treeId){
   try{
    const answer=await ctx.shareApi.setTreeDiscover(treeId,true);
    if(!answer?.ok)return {ok:false,message:answer?.message||'소개 설정을 저장하지 못했어요.'};
    rememberDiscover(treeId,true,listedOf(answer,true),pendingOf(answer));
    return {ok:true};
   }catch{return {ok:false,message:'소개 설정을 저장하지 못했어요.'};}
  }
  // 서재가 뜰 때 내 트리들의 소개 값을 한 번씩 확인한다(이미 아는 트리는 다시 묻지 않는다).
  // #2140: 트리마다 알리지 않고 다 확인한 뒤 한 번만 알린다 — 같은 상태를 여러 번 그리지 않게.
  async function loadDiscoverForTrees(){
   if(ctx.source!=='server')return;
   for(const tree of (ctx.model?.trees||[])){if(!discoverState.has(tree.id))await refreshTreeDiscover(tree.id,true);}
   publishDiscover(true);
  }
  Object.defineProperties(ctx,{
    countTreeMoments:{get:()=>countTreeMoments,set:value=>{countTreeMoments=value;}},
    discoverState:{get:()=>discoverState,set:value=>{discoverState=value;}},
    listedState:{get:()=>listedState,set:value=>{listedState=value;}},
    pendingState:{get:()=>pendingState,set:value=>{pendingState=value;}},
    offerDiscover:{value:offerDiscover},
    discoverNewsLines:{value:discoverNewsLines},
    unseenDiscoverCount:{value:unseenDiscoverCount},
    markDiscoverNewsSeen:{value:markDiscoverNewsSeen},
    introduceTree:{value:introduceTree},
    discoverOf:{value:discoverOf},
    rememberDiscover:{value:rememberDiscover},
    loadDiscoverForTrees:{value:loadDiscoverForTrees}
  });
  return {mount(){
    countTreeMoments=()=>{const out={};for(const tree of (ctx.model?.trees||[]))out[tree.id]=(tree.moments||[]).length;return out;};
    discoverState=new Map();
    listedState=new Map();
    pendingState=new Map();
  }};
}
