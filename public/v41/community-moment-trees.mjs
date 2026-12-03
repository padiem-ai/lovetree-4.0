import {parseTag,tagKey,isChannelLikeArtist} from './tags.mjs';
import {playableMomentVideoId} from './community-moments-media.mjs';
import {visitEntryRoute} from './selection-location.mjs';
import {safeYoutubeThumb,youtubeStageThumbUrl} from './youtube-id.mjs';
import {setThumbnailCandidates} from './thumb-fallback.mjs';

export const MOMENT_TREE_COUNT=4;
export function relatedPublicTrees({moment,popular=[],matching=[]}){
 const currentShareId=typeof moment?.shareId==='string'?moment.shareId:'';
 const artists=new Map((Array.isArray(moment?.keywords)?moment.keywords:[]).map(raw=>parseTag(raw)).filter(tag=>tag?.kindId==='artist'&&!isChannelLikeArtist(tag.value)).map(tag=>[tagKey(tag.value),tag.value]));
 const publicItems=trees=>(Array.isArray(trees)?trees:[]).filter(tree=>tree&&typeof tree.shareId==='string'&&tree.shareId&&tree.shareId!==currentShareId&&tree.isPublic!==false&&tree.public!==false&&tree.visibility!=='private'&&tree.discoverable!==false&&tree.status!=='revoked');
 const result=new Map();
 for(const tree of publicItems(matching))result.set(tree.shareId,{...tree,connection:'video'});
 const covers=new Map(publicItems(popular).map(tree=>[tree.shareId,tree]));
 for(const [shareId,tree] of result)result.set(shareId,{...covers.get(shareId),...tree,connection:'video'});
 for(const tree of publicItems(popular)){
  const tagged=Array.isArray(tree.artistTags)&&tree.artistTags.some(value=>artists.has(tagKey(value)))
   ||Array.isArray(tree.artistNames)&&tree.artistNames.some(([key,value])=>artists.has(tagKey(key))||artists.has(tagKey(value)))
   ||artists.has(tagKey(tree.subject));
  if(tagged&&!result.has(tree.shareId))result.set(tree.shareId,{...tree,connection:'artist'});
 }
 for(const tree of publicItems(popular))if(!result.has(tree.shareId))result.set(tree.shareId,{...tree,connection:'popular'});
 return [...result.values()].slice(0,MOMENT_TREE_COUNT);
}
export function createMomentTrees({api,column,onOpenShare,isWide,viewerHide}){
 let listedPromise=null;
 const sameRequests=new Map();
 let paintTurn=0;
 function discover(){
  listedPromise??=api.discover({limit:24}).then(answer=>answer?.ok&&Array.isArray(answer.items)?answer.items:[]).catch(()=>[]);
  return listedPromise;
 }
 function matchingFor(item){
  if(!item?.id)return Promise.resolve([]);
  const shareId=item.shareId,momentId=String(item.id);
  const requests=sameRequests.get(shareId)??new Map();sameRequests.set(shareId,requests);
  if(!requests.has(momentId))requests.set(momentId,api.sameMomentTrees(shareId,momentId).then(answer=>answer?.ok&&Array.isArray(answer.items)?answer.items:[]).catch(()=>[]));
  return requests.get(momentId);
 }
 const list=column.querySelector('.moments-preview-list');
 function treeCard(item){
  const button=document.createElement('a');button.className='moments-preview-card moments-preview-tree';button.href=visitEntryRoute(item.shareId);button.dataset.shareId=item.shareId;
  const label=`${item.title||item.subject||'공개 트리'}, 순간 ${Number(item.momentCount)||0}개, 트리 방문하기`;button.setAttribute('aria-label',label);
  const art=document.createElement('span');art.className='moments-preview-art';art.setAttribute('aria-hidden','true');
  const img=document.createElement('img');img.alt='';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
  const publicCover=safeYoutubeThumb(item.cover?.thumbnailUrl||'',{allowThumbnail:true});
  const videoId=publicCover?playableMomentVideoId(item.cover):'';
  const candidates=[...new Set([publicCover,videoId&&youtubeStageThumbUrl(videoId,'hqdefault'),videoId&&youtubeStageThumbUrl(videoId,'mqdefault')].filter(Boolean))];
  img.hidden=!candidates.length;setThumbnailCandidates(img,candidates,{onResult:({status})=>{if(status==='fallback')img.hidden=true;}});art.append(img);
  const copy=document.createElement('span');copy.className='moments-preview-copy';
  const title=document.createElement('span');title.className='moments-preview-title';title.textContent=item.title||item.subject||'공개 트리';
  const meta=document.createElement('small');meta.className='moments-preview-count';meta.textContent=`순간 ${Number(item.momentCount)||0}개`;
  copy.append(title,meta);button.append(art,copy);
  button.onclick=event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();onOpenShare?.({shareId:item.shareId});};
  return button;
 }
 function paint(item){
  const turn=++paintTurn;
  if(!isWide.matches||!item?.shareId||viewerHide?.hidesTree?.(item)){list.replaceChildren();column.hidden=true;return;}
  column.hidden=false;
  const matchingPromise=matchingFor(item);
  Promise.all([matchingPromise,discover()]).then(([matching,popular])=>{
   if(turn!==paintTurn||!isWide.matches)return;
   const trees=relatedPublicTrees({moment:item,popular:popular.filter(tree=>!viewerHide?.hidesTree?.(tree)),matching:matching.filter(tree=>!viewerHide?.hidesTree?.(tree))});
   list.replaceChildren(...trees.map(treeCard));
  });
 }
 return{paint,reset(){++paintTurn;list.replaceChildren();column.hidden=true;}};
}
