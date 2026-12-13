import {parseTag,tagKey,isChannelLikeArtist} from './tags.mjs';
import {playableMomentVideoId} from './community-moments-media.mjs';
import {visitEntryRoute} from './selection-location.mjs';
import {safeYoutubeThumb,youtubeIdFrom,youtubeStageThumbUrl} from './youtube-id.mjs';
import {setThumbnailCandidates} from './thumb-fallback.mjs';
import {t} from './i18n/index.mjs';

export const MOMENT_TREE_COUNT=4;
const connectionLabel=kind=>kind==='video'?t('explore.connSameVideo'):kind==='artist'?t('explore.connSameArtist'):kind==='popular'?t('explore.connPopularTree'):'';

// 둘러보기 목록 표지(community-panel renderCover)와 같은 순서다 — 가로는 띠 없는 mqdefault 먼저, 세로는 oardefault 먼저.
export function videoThumbnailCandidates(videoId,{vertical=false,raw=''}={}){
 const list=[];
 const add=url=>{if(url&&!list.includes(url))list.push(url);};
 if(videoId&&!vertical){add(youtubeStageThumbUrl(videoId,'mqdefault'));add(youtubeStageThumbUrl(videoId,'maxresdefault'));}
 if(videoId&&vertical)add(youtubeStageThumbUrl(videoId,'oardefault'));
 // 가로 영상에 저장된 oardefault는 없는 주소라 404가 남는다 — hqdefault로 바꾼다(공용 후보와 같은 규칙).
 const rawId=videoId||youtubeIdFrom(raw);
 const savedRaw=raw&&rawId&&!vertical&&/\/oardefault\.(?:jpg|webp)(?:[?#]|$)/i.test(raw)?youtubeStageThumbUrl(rawId,'hqdefault'):raw;
 add(savedRaw);
 if(videoId)for(const stage of ['mqdefault','maxresdefault','hqdefault'])add(youtubeStageThumbUrl(videoId,stage));
 return list;
}
// 같은 영상 트리의 응답에는 표지가 없다. 이어진 까닭이 그 영상이므로 지금 보는 영상의 썸네일을 쓴다.
// 가수·인기 트리는 서버가 공개 카드에 담은 표지만 쓴다. 그림 주소가 없으면 빈 칸을 만들지 않고 고르지 않는다.
export function treeThumbnails(tree,moment){
 if(tree?.connection==='video'){
  const videoId=playableMomentVideoId(moment);
  if(!videoId)return {candidates:[],vertical:true};
  const vertical=moment?.vertical!==false;
  return {candidates:videoThumbnailCandidates(videoId,{vertical}),vertical};
 }
 const cover=tree?.cover||{};
 const raw=safeYoutubeThumb(cover.thumbnailUrl||'',{allowThumbnail:true})||'';
 const videoId=youtubeIdFrom(cover.url||'')||youtubeIdFrom(raw);
 const vertical=cover.vertical===true;
 return {candidates:videoThumbnailCandidates(videoId,{vertical,raw}),vertical};
}
export function momentArtist(moment){
 for(const raw of Array.isArray(moment?.keywords)?moment.keywords:[]){
  const tag=parseTag(raw);
  if(tag?.kindId==='artist'&&!isChannelLikeArtist(tag.value))return {key:tagKey(tag.value),value:tag.value};
 }
 return null;
}
// 같은 영상 → 같은 가수 → 인기 공개 트리 순서. 현재 트리·비공개·발견에서 내린 트리·중복은 뺀다.
const publicTree=tree=>tree&&typeof tree.shareId==='string'&&tree.shareId&&tree.isPublic!==false&&tree.public!==false&&tree.visibility!=='private'&&tree.discoverable!==false&&!['revoked','hidden','suspended'].includes(tree.status)&&tree.owner?.suspended!==true;
export function relatedPublicTrees({moment,popular=[],matching=[],sameArtist=[]}){
 const currentShareId=typeof moment?.shareId==='string'?moment.shareId:'';
 const publicItems=trees=>(Array.isArray(trees)?trees:[]).filter(tree=>publicTree(tree)&&tree.shareId!==currentShareId);
 const known=new Map();
 for(const tree of [...publicItems(sameArtist),...publicItems(popular)])if(!known.has(tree.shareId))known.set(tree.shareId,tree);
 const result=new Map();
 const add=(tree,connection)=>{
  if(result.has(tree.shareId))return;
  const merged={...known.get(tree.shareId),...tree,connection};
  const {candidates,vertical}=treeThumbnails(merged,moment);
  if(candidates.length)result.set(tree.shareId,{...merged,thumbnails:candidates,vertical});
 };
 for(const tree of publicItems(matching))add(tree,'video');
 for(const tree of publicItems(sameArtist))add(tree,'artist');
 for(const tree of publicItems(popular))add(tree,'popular');
 return [...result.values()].slice(0,MOMENT_TREE_COUNT);
}
export function createMomentTrees({api,column,onOpenShare,isWide,viewerHide}){
 const requests=new Map(),ownerPages=new Map();
 const CACHE_MS=30000;
 let paintTurn=0,paintSignature='';
 // 공개 목록·가수·같은 영상·주인별 페이지는 30초만 재사용한다. 실패·포커스 복귀 시 버린다.
 function cached(map,key,load){
  const old=map.get(key);
  if(old&&Date.now()-old.at<CACHE_MS)return old.promise;
  const entry={at:Date.now()};
  entry.promise=Promise.resolve().then(load).then(answer=>{
   if(!answer?.ok||!Array.isArray(answer.items)){
    if(map.get(key)===entry)map.delete(key);
    return null;
   }
   return answer;
  }).catch(()=>{
   if(map.get(key)===entry)map.delete(key);
   return null;
  });
  map.set(key,entry);
  return entry.promise;
 }
 const once=(key,load)=>cached(requests,key,load).then(answer=>answer?.items||[]);
 const popularTrees=()=>once('popular',()=>api.discover({limit:24,sort:'popular'}));
 async function findOwnerTrees(handle,select,needed){
  const found=new Map(),seen=new Set();let cursor='';
  do{
   const key=handle+':'+cursor;
   const page=await cached(ownerPages,key,()=>api.discover({owner:handle,limit:24,sort:'popular',cursor}));
   if(!page?.ok||!Array.isArray(page.items))break;
   for(const tree of page.items)if(select(tree))found.set(tree.shareId,tree);
   if(found.size>=needed)break;
   cursor=typeof page.nextCursor==='string'?page.nextCursor:'';
   if(seen.has(cursor))break;
   seen.add(cursor);
  }while(cursor);
  return [...found.values()];
 }
 const artistTrees=artist=>artist?once('artist:'+artist.key,()=>api.discover({artist:artist.value,limit:8,sort:'popular'})):Promise.resolve([]);
 const sameVideoTrees=item=>item?.id?once('same:'+item.shareId+':'+item.id,()=>api.sameMomentTrees(item.shareId,String(item.id))):Promise.resolve([]);
 const list=column.querySelector('.moments-preview-list');
 function treeCard(item){
  const link=document.createElement('a');link.className='moments-preview-card moments-preview-link';link.href=visitEntryRoute(item.shareId);link.dataset.shareId=item.shareId;
  const title=item.title||item.subject||t('explore.publicTreeFallback');
  const count=Number(item.momentCount)>0?Number(item.momentCount):0;
  const meta=[connectionLabel(item.connection),count?t('explore.sideMomentCount',{count}):''].filter(Boolean).join(' · ');
  link.setAttribute('aria-label',title+', '+(meta?meta+', ':'')+t('explore.visitTreeSuffix'));
  const art=document.createElement('span');art.className='moments-preview-art';art.setAttribute('aria-hidden','true');
  const img=document.createElement('img');img.className='is-loading';img.alt='';img.loading='eager';img.decoding='async';img.referrerPolicy='no-referrer';
  setThumbnailCandidates(img,item.thumbnails,{video:true,vertical:item.vertical,onResult:({status})=>{if(status==='ok')img.classList.add('is-ready');else img.hidden=true;}});
  art.append(img);
  const copy=document.createElement('span');copy.className='moments-preview-copy';
  const name=document.createElement('span');name.className='moments-preview-title';name.textContent=title;
  const note=document.createElement('small');note.className='moments-preview-count';note.textContent=meta;
  copy.append(name,note);link.append(art,copy);
  link.onclick=event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();onOpenShare?.({shareId:item.shareId});};
  return link;
 }
 function paint(item){
  const turn=++paintTurn;
  if(!isWide.matches||!item?.shareId||viewerHide?.hidesTree?.(item)){paintSignature='';list.replaceChildren();return;}
  Promise.all([sameVideoTrees(item),artistTrees(momentArtist(item)),popularTrees()]).then(([matching,sameArtist,popular])=>{
   if(turn!==paintTurn||!isWide.matches)return;
   const visible=trees=>trees.filter(tree=>!viewerHide?.hidesTree?.(tree));
   const trees=relatedPublicTrees({moment:item,popular:visible(popular),sameArtist:visible(sameArtist),matching:visible(matching)});
   const signature=JSON.stringify(trees.map(tree=>[tree.shareId,tree.title,tree.subject,tree.momentCount,tree.connection,tree.thumbnails,tree.vertical]));
   if(signature===paintSignature)return;
   paintSignature=signature;
   const active=list.contains(document.activeElement)?document.activeElement?.dataset?.shareId:'';
   if(trees.length)list.replaceChildren(...trees.map(treeCard));
   else{
    const empty=document.createElement('p');empty.className='moments-preview-empty';empty.textContent=t('explore.noLinkedTrees');
    list.replaceChildren(empty);
   }
   if(active)[...list.querySelectorAll('.moments-preview-link')].find(link=>link.dataset.shareId===active)?.focus({preventScroll:true});
  });
 }
 async function currentTree(item){
  if(!item?.shareId||viewerHide?.hidesTree?.(item))return null;
  const cached=await popularTrees();
  const found=cached.find(tree=>publicTree(tree)&&tree.shareId===item.shareId&&!viewerHide?.hidesTree?.(tree));
  if(found)return found;
  const handle=item.owner?.handle;
  if(!handle)return null;
  const rows=await findOwnerTrees(handle,tree=>publicTree(tree)&&tree.shareId===item.shareId&&!viewerHide?.hidesTree?.(tree),1);
  return rows[0]||null;
 }
 async function ownerTrees(item){
  const handle=item?.owner?.handle;
  if(item?.aiTester!==true||!handle)return [];
  const select=rows=>rows.filter(tree=>publicTree(tree)&&tree.shareId!==item.shareId&&tree.owner?.handle===handle&&!viewerHide?.hidesTree?.(tree));
  const cached=select(await popularTrees());
  if(cached.length>=3)return cached.slice(0,3);
  const rows=await findOwnerTrees(handle,tree=>select([tree]).length>0,3);
  const distinct=new Map([...cached,...rows].map(tree=>[tree.shareId,tree]));
  return [...distinct.values()].slice(0,3);
 }
 return{paint,currentTree,ownerTrees,invalidate(){requests.clear();ownerPages.clear();++paintTurn;},reset(){++paintTurn;paintSignature='';list.replaceChildren();}};
}
