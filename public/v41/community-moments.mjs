// #1025 1단계: 공개 '세로' 순간을 숏츠처럼 넘겨 보기.
// iframe은 지금 것과 다음 것만 둔다 — 넘긴 것은 DOM에서 제거한다(동시에 살아 있는 iframe ≤ 2).
// 세로 판정은 서버가 화면과 같은 함수(isVerticalMoment)로 해서 내려준다 — 여기서는 새로 만들지 않는다.
import {parseTag,tagKey} from './tags.mjs';
import {commentHead} from './community-comment-head.mjs';
// #1846 2단계: 답글(한 단계) 묶음·접기·쓰기 칸은 트리 댓글·판의 순간 목록과 같은 한 벌을 쓴다.
import {commentThreads,threadNodes} from './community-comment-thread.mjs';
// #1060: 썸네일 주소 글자는 정본(youtube-id.mjs) 한 벌에서만 만든다.
import {youtubeStageThumbUrl} from './youtube-id.mjs';
import {fallbackCardMarkup,setThumbnailCandidates} from './thumb-fallback.mjs';
import {shareUrlFor,SHARE_COPY_FAILURE} from './share-link.mjs';
import {playableMomentVideoId,momentFeedKey,stillMomentPresentation,createStillMomentMixer,createStillMomentTimer,readIncludeStill,rememberIncludeStill} from './community-moments-media.mjs';
const el=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!=null)node.textContent=text;return node;};
const SVG_NS='http://www.w3.org/2000/svg';
// 나무 모양 선 아이콘 — 다른 단추와 같은 currentColor·같은 선 굵기(#1025 2단계).
function treeIcon(){
 const svg=document.createElementNS(SVG_NS,'svg');
 for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'24',height:'24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 const crown=document.createElementNS(SVG_NS,'path');crown.setAttribute('d','M12 3 5 13h4l-4 5h14l-4-5h4L12 3z');
 const trunk=document.createElementNS(SVG_NS,'path');trunk.setAttribute('d','M12 18v3');
 svg.append(crown,trunk);
 return svg;
}
const EMBED='https://www.youtube-nocookie.com/embed/';
// #1352·#1360: 연속 재생은 기본 켜짐(선택만 이 기기에 기억), 재생 불가 오류는 잠시 뒤 다음으로 넘긴다.
const AUTO_NEXT_KEY='lt41.momentAutoNext';
const AUTO_NEXT_ERROR_MS=1500;
const AUTO_NEXT_ERROR_CODES=new Set(['100','101','150']);
const autoNextEnabled=()=>{try{return localStorage.getItem(AUTO_NEXT_KEY)!=='0';}catch{return true;}};
const setAutoNext=(on)=>{try{localStorage.setItem(AUTO_NEXT_KEY,on?'1':'0');}catch{}};
// #1845: 마지막으로 고른 보는 범위를 이 브라우저에 기억한다. 주소(#)에 범위가 있으면 주소가 이긴다.
const SCOPE_MEMORY_KEY='lt41.momentScope';
const readRememberedScope=()=>{try{const saved=JSON.parse(localStorage.getItem(SCOPE_MEMORY_KEY)||'null');if(saved?.scope==='all'||saved?.scope==='mine')return {scope:saved.scope,shareId:''};if(saved?.scope==='tree'&&/^[^\s/?#]{1,120}$/.test(String(saved.shareId||'')))return {scope:'tree',shareId:String(saved.shareId)};}catch{}return null;};
const rememberScope=(scope,shareId='')=>{try{localStorage.setItem(SCOPE_MEMORY_KEY,JSON.stringify({scope,shareId:scope==='tree'?String(shareId||''):''}));}catch{}};
// #1845 2번(아티스트별 보기): 고른 가수를 이 기기에 기억한다(보는 범위 기억과 같은 방식). 값이 없으면 전체다.
const ARTIST_MEMORY_KEY='lt41.momentArtist';
const ARTIST_TAG_PREFIX='가수:';
const readRememberedArtist=()=>{try{const saved=JSON.parse(localStorage.getItem(ARTIST_MEMORY_KEY)||'null');const value=typeof saved?.artist==='string'?saved.artist.trim():'';return value.length>=1&&value.length<=24?value:'';}catch{return '';}};
const rememberArtist=(artist)=>{try{if(artist)localStorage.setItem(ARTIST_MEMORY_KEY,JSON.stringify({artist}));else localStorage.removeItem(ARTIST_MEMORY_KEY);}catch{}};
const artistOfTag=(tag)=>String(tag||'').startsWith(ARTIST_TAG_PREFIX)?String(tag).slice(ARTIST_TAG_PREFIX.length):'';
const tagOfArtist=(artist)=>artist?ARTIST_TAG_PREFIX+artist:'';
// 꼬리표 판정은 tags.mjs의 parseTag·tagKey 한 벌이다 — 서버의 tag 필터(community-service moments)와 같은 기준.
const hasArtistTag=(keywords,tag)=>{const want=parseTag(tag);if(!want)return false;const key=tagKey(want.value);return (Array.isArray(keywords)?keywords:[]).some(raw=>{const p=parseTag(raw);return !!p&&p.kindId===want.kindId&&tagKey(p.value)===key;});};
// #1098 2단계: 댓글 단추 아이콘 — 나무 선 아이콘과 같은 선 굵기·currentColor 한 벌.
function soundIcon(muted){
 const svg=document.createElementNS(SVG_NS,'svg');for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'24',height:'24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 const body=document.createElementNS(SVG_NS,'path');body.setAttribute('d','M4 9h4l5-4v14l-5-4H4z');svg.append(body);
 const wave=document.createElementNS(SVG_NS,'path');wave.setAttribute('d','M16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12');svg.append(wave);
 return svg;
}
function bubbleIcon(){
 const svg=document.createElementNS(SVG_NS,'svg');
 for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'24',height:'24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
 const bubble=document.createElementNS(SVG_NS,'path');bubble.setAttribute('d','M4 5h16v11H10l-6 4V5z');
 svg.append(bubble);
 return svg;
}
// 구간 재생: 시작·끝 초가 있으면 기존 구간 재생 규칙(start·end)대로 주소에 넣는다.
const embedSrc=(id,item={},{autoplay=true,resumeAt=null,noFullscreen=false}={})=>{
 const params=[autoplay?'autoplay=1':'autoplay=0','mute=1','playsinline=1','controls=1','rel=0','enablejsapi=1'];
 // #1935 대표 결정: 짧은 화면의 세로 영상은 우리 '크게 보기'만 쓴다 — 유튜브 재생기 자체의 전체 화면 단추는 처음 부를 때 끈다(fs=0).
 if(noFullscreen)params.push('fs=0');
 const start=Number(item.startSeconds),end=Number(item.endSeconds);
 const playbackStart=resumeAt===null?start:Math.max(start||0,Math.floor(resumeAt));
 if(Number.isSafeInteger(playbackStart)&&playbackStart>0)params.push('start='+playbackStart);
 if(Number.isSafeInteger(end)&&end>start)params.push('end='+end);
 params.push('origin='+encodeURIComponent(location.origin));
 return `${EMBED}${encodeURIComponent(id)}?${params.join('&')}`;
};

import {orderTreeMoments} from './community-moments-order.mjs';
import {createMomentTrees} from './community-moment-trees.mjs';
import {createViewerHide} from './community-viewer-hide.mjs';
import {collectPages} from './community-paging.mjs';
import {mountSameMomentAppeal,myPublicShares} from './same-moment-appeal.mjs';
import {ownerExploreUrl,publicOwnerHandle} from './community-api.mjs';
import {personHash} from './person-route.mjs';
import {visitEntryRoute} from './selection-location.mjs';
import {NO_FOLLOWS} from './community-follows.mjs';

const WIDE_PREVIEW_COUNT=3;
// #1858: 1440 이상에서는 오른쪽에 다음 순간 네 장, 왼쪽에 이어진 공개 트리. 1360~1439 는 지금까지의 작은 상자 그대로다.
const SIDE_PREVIEW_COUNT=4;
const momentThumbnails=(item,videoId=playableMomentVideoId(item))=>{
 const {thumbnail}=videoId?item:stillMomentPresentation(item);
 return [...new Set([thumbnail,videoId&&youtubeStageThumbUrl(videoId,'hqdefault'),videoId&&youtubeStageThumbUrl(videoId,'mqdefault')].filter(Boolean))];
};

const OWNER_SCOPE_EVENT='lt41-moment-owner-scope';
export function setMomentOwnerScope(handle){
 const panel=document.getElementById('community-moments-panel');
 // The active panel handles the request even when the shell bundles its own copy of this module.
 return panel?!panel.dispatchEvent(new CustomEvent(OWNER_SCOPE_EVENT,{detail:handle,cancelable:true})):false;
}
export function clearMomentOwnerScope(){return setMomentOwnerScope('');}
// #1426: external menus can switch to the signed-in viewer's quiet follows.
const FOLLOW_SCOPE_EVENT='lt41-moment-follow-scope';
export function setMomentFollowScope(){
 const panel=document.getElementById('community-moments-panel');
 return panel?!panel.dispatchEvent(new CustomEvent(FOLLOW_SCOPE_EVENT,{detail:true,cancelable:true})):false;
}
export function clearMomentFollowScope(){
 const panel=document.getElementById('community-moments-panel');
 return panel?!panel.dispatchEvent(new CustomEvent(FOLLOW_SCOPE_EVENT,{detail:false,cancelable:true})):false;
}

export function mountMoments({panel,onOpenShare,onAddToTree,notify,memberLogin,api=null,when=null,historyLayers=null,isMember=()=>false,getShareContext=()=>'',onScopeChange=null,onPaint=null,requireLogin=null,canHide=isMember,viewerHide=createViewerHide(),onViewerHideChange=null,getFavoriteArtists=()=>[],openFavoriteArtists=null,communityFollows=null,onOpenOwnMoment=null,onStartRecord=null,hasOwnTree=null}){
 const stage=el('div','moments-stage');
 const handleOf=item=>publicOwnerHandle(item?.owner);
 const ownerTextOf=item=>{const handle=handleOf(item);return handle?`@${handle}`:'이름 없는 정원사';};
 const card=el('div','moments-card');
 const media=el('div','moments-media');
 const poster=el('img','moments-poster');poster.alt='';poster.loading='lazy';poster.referrerPolicy='no-referrer';
 const posterFallback=el('div','moments-fallback');posterFallback.hidden=true;
 function showPosterFallback(){
  const item=current();if(!item)return;
  // #1354: 재생 가능한 플레이어 앞에는 안내 카드를 올리지 않는다.
  if(stage.dataset.ltMomentUnavailable!=='1'&&media.querySelector('.moments-frame:not(.moments-next)'))return;
  const video=playableMomentVideoId(item);
  posterFallback.innerHTML=fallbackCardMarkup(video?item:stillMomentPresentation(item),{variant:'orbit',videoUnavailable:!!video});
  posterFallback.hidden=false;poster.hidden=true;setThumbnailCandidates(poster,[]);
  paintBands();
 }
 const context=el('section','moments-context');context.id='community-moment-info';context.setAttribute('aria-label','순간 정보');
 const overlay=el('div','moments-overlay');
 const treeLine=el('div','moments-tree');
 const owner=el('span','moments-owner');owner.setAttribute('aria-hidden','true');
 const ownerText=el('span','moments-owner-text');
 const titleLine=el('div','moments-title');
 const tagLine=el('div','moments-tags');
 const noteLine=el('button','moments-note');noteLine.type='button';noteLine.setAttribute('aria-label','설명 펼치기');
 noteLine.onclick=()=>{const expanded=noteLine.getAttribute('aria-expanded')==='true';noteLine.setAttribute('aria-expanded',String(!expanded));noteLine.setAttribute('aria-label',expanded?'설명 펼치기':'설명 접기');};
let soundButton=null;
 const toolbar=el('div','moments-toolbar');toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label','순간 영상 도구');
 const infoButton=el('button','moments-info-button','ⓘ 정보');infoButton.type='button';infoButton.setAttribute('aria-label','순간 정보 열기');infoButton.setAttribute('aria-expanded','false');
  // #1767: 오른쪽 위 ×는 없앴다 — 트리로 가는 길은 왼쪽 '트리' 단추와 브라우저 뒤로 가기가 이미 맡는다.
  // #1847: 끝나면 다음 순간으로 넘어갈지 같은 순간을 반복할지 고르는 단추. 고른 값은 이 기기에 기억한다(기본 다음).
  const endButton=el('button','moments-end-toggle');endButton.type='button';
  const paintEndButton=()=>{const next=autoNextEnabled();const label=next?'끝나면: 다음':'끝나면: 반복';endButton.textContent=label;endButton.setAttribute('aria-label',label);endButton.dataset.compactLabel=next?'끝:다음':'끝:반복';};
  endButton.onclick=()=>{setAutoNext(!autoNextEnabled());paintEndButton();if(current()&&!playableMomentVideoId(current()))stillTimer.start(autoNextEnabled());};
  paintEndButton();
  // #1935 대표 결정: 짧은 화면의 세로 영상에서만 보이는 크게·작게 단추(영상 밖 위쪽 도구 줄). 보이는 글자 대신 선 아이콘, 읽기 이름은 쉬운 말.
  const sizeButton=el('button','moments-size-toggle');sizeButton.type='button';sizeButton.hidden=true;
  toolbar.append(endButton,infoButton,sizeButton);
 overlay.append(treeLine,titleLine,tagLine,noteLine);
 const progress=el('div','moments-progress');const progressFill=el('span','moments-progress-fill');
 const playerProgress=el('progress','moments-progress-native');playerProgress.max=100;playerProgress.value=0;playerProgress.setAttribute('aria-label','재생 진행');
 progress.append(progressFill,playerProgress);
 media.append(poster,posterFallback);
 const stillCountdown=el('span','moments-still-countdown');stillCountdown.hidden=true;stillCountdown.setAttribute('aria-live','off');
 card.append(media,stillCountdown);
 context.append(overlay);
 // #1865: Only the information column contains the overlap count, never the video.
 const sameMomentAppeal=mountSameMomentAppeal({host:context,api:api||undefined});
 const rail=el('div','moments-rail');
 const nav=el('div','moments-nav');
 const up=el('button','moments-step','▲');up.type='button';up.setAttribute('aria-label','이전 순간');
 const down=el('button','moments-step','▼');down.type='button';down.setAttribute('aria-label','다음 순간');
 nav.append(up,down);
 rail.append(up,down);
 stage.append(context,card,rail);
 const widePreviews=globalThis.matchMedia?.('(min-width:1360px)');
 const sidePreviews=globalThis.matchMedia?.('(min-width:1440px)');
 const previewCount=()=>sidePreviews?.matches?SIDE_PREVIEW_COUNT:WIDE_PREVIEW_COUNT;
 function previewColumn(side,label){
  const column=el('section','moments-preview moments-preview-'+side);
  column.setAttribute('aria-label',label);
  const heading=el('div','moments-preview-heading');
  const title=el('h2','',label),note=el('small','moments-preview-note');
  heading.append(title,note);
  const list=el('div','moments-preview-list');
  column.append(heading,list);stage.append(column);
  return {column,heading,title,note,list};
 }
 const previousPreview=previewColumn('previous','이전 순간');
 const nextPreview=previewColumn('next','다음 순간');
 // 1440 이상은 머리말이 달라진다(왼쪽은 이어진 공개 트리). 너비가 바뀌어도 맞게 다시 쓴다.
 function paintPreviewHeadings(){
  const side=!!sidePreviews?.matches;
  const text=side?{previous:['이 장면을 모은 트리','함께 보는 공개 트리'],next:['다음 순간','']}:{previous:['이전 순간',''],next:['다음 순간','']};
  for(const [name,preview] of [['previous',previousPreview],['next',nextPreview]]){
   preview.title.textContent=text[name][0];preview.column.setAttribute('aria-label',text[name][0]);preview.note.textContent=text[name][1];
  }
 }
 const momentTrees=createMomentTrees({api,column:previousPreview.column,onOpenShare:item=>{resumePlayback={item:current(),seconds:playbackTime};onOpenShare?.({shareId:item.shareId});},isWide:sidePreviews,viewerHide});
 const previewInfo=el('button','moments-preview-info');previewInfo.type='button';previewInfo.setAttribute('aria-controls',context.id);
 nextPreview.heading.append(previewInfo);
 let liked=false,heartButton=null,heartCount=null,commentsCount=null,commentsButton=null,addButton=null;
 // #1356: 순간 보기 범위. '이 트리만'은 공유 트리 문맥이 있을 때만, '내 순간'은 로그인했을 때만 보인다.
 let scope='all',scopeShareId='',scopeSettled=false,restoringTree=false,artistSettled=false;
 let ownerScope='',followScope=false,ownerFinished=false;
 let noFollows=false;
 const canFollow=()=>communityFollows?.isMember()??isMember();
 const setLiked=(value)=>{
  liked=!!value;
  if(!heartButton)return;
  heartButton.querySelector('.moments-rail-icon').textContent=liked?'♥':'♡';
  heartButton.classList?.toggle?.('is-liked',liked);
  heartButton.setAttribute('aria-pressed',String(liked));
 };
 // #1098 2단계: 그 순간의 ♡·댓글 수 — 공개 숫자 규칙(#824 결정 7)을 그대로, 3 미만은 숫자를 남기지 않는다.
 const momentStats={hearts:0,comments:0};
 const paintCount=(span,value)=>{if(span)span.textContent=Number(value)>=3?String(value):'';};
 const paintCounts=()=>{paintCount(heartCount,momentStats.hearts);paintCount(commentsCount,momentStats.comments);};
 const applyStats=(answer)=>{
  if(!answer)return;
  if(Number.isFinite(answer.hearts))momentStats.hearts=Number(answer.hearts);
  if(Number.isFinite(answer.comments))momentStats.comments=Number(answer.comments);
  if('hearted' in answer)setLiked(!!answer.hearted);
  paintCounts();
 };
 async function loadStats(){
  const item=current();if(!item||!item.shareId||!item.id||!api||typeof api.momentStats!=='function')return;
  const answer=await api.momentStats(item.shareId,item.id);
  if(!answer.ok||current()!==item)return; // 모양이 다른 응답(모의 응답)·넘겨 뒤 늦게 온 응답은 조용히 버린다
  applyStats(answer);
 }
 // #1918 13번: '내 순간'의 공유 안 한 순간은 공개 공감·댓글을 받을 수 없다 — 눌린 척하지 않고 쉬운 말로 알린다.
 const unsharedNotice=what=>notify?.(`이 순간은 공유하지 않은 내 순간이라 ${what}을 받을 수 없어요. 트리를 공유하면 받을 수 있어요.`);
 async function toggleHeart(){
  const item=current();if(!item)return;
  if(!item.shareId){unsharedNotice('공감');return;}
  if(!item.id||!api||typeof api.momentReact!=='function')return setLiked(!liked);
  const enabled=!liked;
  setLiked(enabled); // 낙관적 표시 — 서버가 막으면 되돌린다
   const answer=await api.momentReact(item.shareId,item.id,enabled);
   // #1918 41번: 누르고 바로 넘기면 늦게 온 응답이 다음 순간의 ♡를 바꿨다. 응답은 그 순간을 보고 있을 때만 화면에 반영한다
   // (돌아오면 그 순간의 수를 다시 읽는다).
   if(current()!==item)return;
   if(answer.ok){applyStats(answer);return;}
   setLiked(!enabled); // 막히면 되돌리고 서버 응답 안내를 그대로 보여 준다
   if(answer.code==='login_required')return;
  notify?.((answer&&answer.message)||(answer.status===401?'로그인하면 공감을 남길 수 있어요.':'공감을 남기지 못했어요.'));
  if(answer.status===401)memberLogin?.();
 }
 const railButtons=[
  {icon:'♡',label:'마음',action:()=>toggleHeart()},
  {icon:bubbleIcon(),label:'댓글',action:()=>{const item=current();if(!item)return;if(!item.shareId){unsharedNotice('댓글');return;}openComments();}},
  {icon:'＋',label:'담기',action:()=>current()&&openAddDialog(current())},
  // #1918 13번: 공유 안 한 내 순간의 '트리'는 없는 공유 주소 대신 내 트리(그 순간)로 간다.
  // #1443 3단계(11-27 결정 6): 순간에서 들어가는 방문은 트리 보기 — 그 순간까지 길이 켜진다. 돌아오면 보던 순간·재생 위치로.
  {icon:treeIcon(),label:'트리',action:()=>{const item=current();if(!item)return;if(item.shareId){resumePlayback={item,seconds:playbackTime};onOpenShare?.({shareId:item.shareId,view:'tree',momentId:item.id});return;}if(!onOpenOwnMoment?.(item))notify?.('이 순간은 공유하지 않은 내 순간이에요. 내 트리에서 볼 수 있어요.');}},
  {icon:'↗',label:'공유',action:()=>current()&&copyShare(current())}
 ];
 for(const spec of railButtons){
  const button=el('button','moments-rail-button');
  button.type='button';button.setAttribute('aria-label',spec.label);
  const icon=typeof spec.icon==='string'?el('span','moments-rail-icon',spec.icon):spec.icon;
  if(typeof spec.icon!=='string')icon.setAttribute('class','moments-rail-svg');
  button.append(icon,el('span','moments-rail-label',spec.label));
  if(spec.action)button.onclick=spec.action;
  else{button.disabled=true;button.title='랭킹과 함께 정해요';button.setAttribute('aria-disabled','true');}
  if(spec.label==='마음'){button.classList?.add?.('is-heart');heartButton=button;setLiked(false);heartCount=el('span','moments-rail-count','');button.append(heartCount);}
  if(spec.label==='댓글'){commentsCount=el('span','moments-rail-count','');button.append(commentsCount);commentsButton=button;}
  if(spec.label==='담기')addButton=button;
  rail.append(button);
 }
  soundButton=el('button','moments-rail-button is-sound');soundButton.type='button';
  const soundStart=soundIcon(true);soundStart.setAttribute('class','moments-rail-svg');
  soundButton.append(soundStart,el('span','moments-rail-label','소리 켜기'));
  soundButton.setAttribute('aria-label','소리 켜기');soundButton.onclick=toggleSound;
  rail.prepend(soundButton);
 rail.append(up,down);
 const scopeChips=el('div','moments-scope-control');
 const scopeTrigger=el('button','moments-scope-trigger','보는 범위: 전체 순간 ▾');
 scopeTrigger.type='button';scopeTrigger.setAttribute('aria-haspopup','true');scopeTrigger.setAttribute('aria-expanded','false');
 const scopeMenu=el('div','moments-scope-menu');scopeMenu.hidden=true;
 const scopeSummary=el('span','moments-scope-summary');scopeSummary.hidden=true;
 const scopeReset=el('button','moments-scope-reset','×');scopeReset.type='button';scopeReset.hidden=true;scopeReset.setAttribute('aria-label','전체 순간 보기');
 scopeChips.append(scopeTrigger,scopeMenu,scopeSummary,scopeReset);
 const treePicker=el('div','moments-tree-picker');treePicker.hidden=true;treePicker.setAttribute('role','dialog');treePicker.setAttribute('aria-label','공개 트리 고르기');
 const treePickerSearch=el('input','moments-tree-picker-search');treePickerSearch.type='search';treePickerSearch.placeholder='공개 트리 검색';treePickerSearch.setAttribute('aria-label','공개 트리 검색');
 const treePickerOptions=el('div','moments-tree-picker-options');
 const treePickerClose=el('button','moments-tree-picker-close','×');treePickerClose.type='button';treePickerClose.setAttribute('aria-label','트리 고르기 닫기');treePickerClose.onclick=()=>treePicker.hidden=true;
   treePicker.append(treePickerClose,treePickerSearch,treePickerOptions);
  // #1770: 목록 판은 Esc로도 닫고 초점을 연 단추로 돌려준다(바깥 누르기는 아래 document 규칙이 맡는다).
  treePicker.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();treePicker.hidden=true;scopeTrigger.focus();}});
 const cardTree=el('button','moments-card-tree');cardTree.type='button';cardTree.setAttribute('aria-label','트리 주인과 트리 이름');
 card.append(cardTree);
 const ownerMenu=el('div','moments-owner-menu');ownerMenu.hidden=true;
 ownerMenu.id='moments-owner-menu';
 // #1443: 주인 메뉴 맨 위 — 그 사람의 개인 페이지. 영상 위에 새 단추를 올리지 않고 이미 있는 주인 메뉴에 한 줄만 더한다.
 const ownerPage=el('a','moments-owner-action moments-owner-page');
 // #1443 3단계: 트리 이름·주인 아이디로 연 메뉴 맨 위 — 옛 미리보기 창 대신 이 트리를 방문한다(트리 보기, 이 순간까지 길 켜짐).
 const ownerVisit=el('a','moments-owner-action moments-owner-visit','이 트리 방문하기');
 const ownerOnly=el('button','moments-owner-only','이 트리 순간만 보기');ownerOnly.type='button';
 const ownerMoments=el('button','moments-owner-action','이 사람 순간만 보기');ownerMoments.type='button';
 const ownerTrees=el('a','moments-owner-action','이 사람의 다른 트리');
 const followButton=el('button','moments-owner-action');followButton.type='button';followButton.hidden=true;
 const followNotice=el('span','moments-follow-notice');followNotice.setAttribute('role','status');
 const hideTree=el('button','moments-owner-hide','이 트리 그만 보기');hideTree.type='button';
 const hideMoment=el('button','moments-owner-hide','이 순간 그만 보기');hideMoment.type='button';
 // #1864: 같은 메뉴에 한 줄만 더한다 — 이 기록자의 모든 트리·순간을 이 기기에서 뺀다.
 const hideOwner=el('button','moments-owner-hide','이 사람 안 보기');hideOwner.type='button';
 ownerMenu.append(ownerVisit,ownerPage,ownerOnly,ownerMoments,ownerTrees,followButton,followNotice,hideTree,hideMoment,hideOwner);
 let ownerMenuOpener=null;
 function closeOwnerMenu(restoreFocus=false){
  ownerMenu.hidden=true;
  ownerMenuOpener?.setAttribute('aria-expanded','false');
  if(restoreFocus)ownerMenuOpener?.focus();
  ownerMenuOpener=null;
 }
 ownerMenu.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeOwnerMenu(true);}
 });
 const emptyRetry=el('button','moments-empty-retry','다시 시도');emptyRetry.type='button';emptyRetry.hidden=true;
 emptyRetry.onclick=()=>{empty.hidden=true;emptyRetry.hidden=true;void load();};

 const empty=el('p','moments-empty','아직 공개 세로 순간이 없어요. 쇼츠를 담은 공개 트리가 늘면 여기에 나타나요.');
 empty.hidden=true;
 const ownerEnd=el('div','moments-owner-end');ownerEnd.hidden=true;
 const ownerEndNote=el('p');ownerEndNote.setAttribute('role','status');
 const ownerReturn=el('button','moments-owner-return','전체로 돌아가기');ownerReturn.type='button';
 ownerReturn.onclick=()=>{if(followScope)changeFollowScope(false);else changeOwnerScope('');};
 ownerEnd.append(ownerEndNote,ownerReturn);

 panel.closest?.('dialog')?.querySelector('.community-top-row')?.append(toolbar);
 panel.closest?.('dialog')?.querySelector('.community-top-row')?.append(scopeChips);
 panel.append(treePicker,stage,empty,emptyRetry,ownerEnd);stage.append(ownerMenu);

 // 담기 창 — 기존 트리 고르기 창이 따로 없어 이 보기 안에 작은 창을 둔다(트리 목록은 셸 모델을 쓴다).
 const addDialog=el('div','moments-add-dialog');addDialog.setAttribute('role','dialog');addDialog.setAttribute('aria-modal','true');addDialog.setAttribute('aria-label','어느 트리에 담을까요');addDialog.hidden=true;
 const addTitle=el('h3','moments-add-title','어느 트리에 담을까요');
 const addList=el('div','moments-add-list');
 // #1918 22번: 댓글·담기 창은 모달로 알리므로(aria-modal) 연 단추에서 창 안으로 초점을 옮기고, Tab은 창 안에서 돌고,
 // Esc로 닫고, 닫으면 연 단추로 초점을 돌려준다.
 function modalFocus(box,dismiss){
  let opener=null;
  const focusables=()=>[...box.querySelectorAll('button,a[href],textarea,input,select')].filter(node=>!node.disabled&&!node.hidden&&node.getClientRects().length);
  box.addEventListener('keydown',event=>{
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();dismiss();return;}
   if(event.key!=='Tab')return;
   const list=focusables();if(!list.length)return;
   const first=list[0],last=list[list.length-1];
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
  });
  return {
   opened(target){const active=document.activeElement;opener=active&&active!==document.body&&!box.contains(active)?active:opener;(target||focusables()[0])?.focus({preventScroll:true});},
   // 숨기기 전에 부른다 — 창 안에 초점이 있었을 때만 연 단추(없으면 대신 단추)로 돌려준다.
   closing(fallback){const inside=box.contains(document.activeElement);const target=opener?.isConnected&&opener.getClientRects().length?opener:fallback;opener=null;return ()=>{if(inside||document.activeElement===document.body)target?.focus({preventScroll:true});};}
  };
 }
 const dismissAdd=()=>{if(historyLayers)historyLayers.dismiss('moment-add');else closeAdd();};
 const addClose=el('button','moments-add-close','×');addClose.type='button';addClose.setAttribute('aria-label','닫기');addClose.onclick=dismissAdd;
 addDialog.append(addTitle,addClose,addList);panel.append(addDialog);
 const addModal=modalFocus(addDialog,dismissAdd);
 function closeAdd(){if(addDialog.hidden)return;const restore=addModal.closing(addButton);addDialog.hidden=true;restore();}
 let pendingAdd=null;
 function openAddDialog(item){
  pendingAdd=item;
  const trees=(globalThis.LT41?.trees||[]).filter(t=>t?.id&&t?.moments?.length);
   if(!trees.length){
    if(!isMember()){if(requireLogin){requireLogin('new-tree');return;}notify?.('로그인한 뒤 내 트리에 담을 수 있어요.');memberLogin?.();return;}
    // #1918 14번: 로그인했지만 담을 트리가 없으면 아무 반응이 없었다. 쉬운 말로 알리고 첫 트리를 만드는 길로 잇는다.
    const none=!hasOwnTree?.();
    notify?.(none?'아직 순간을 담을 내 트리가 없어요. 첫 트리를 만들면 담을 수 있어요.':'담을 수 있는 내 트리가 아직 없어요. 내 트리에 첫 순간을 남기면 담을 수 있어요.',none&&onStartRecord?{action:{label:'첫 트리 만들기',run:()=>onStartRecord()}}:undefined);
    return;
   }
  addList.replaceChildren(...trees.map(tree=>{
   const button=el('button','moments-add-option',tree.title||tree.subject||'트리');button.type='button';
   button.onclick=()=>{
    if(historyLayers)historyLayers.dismiss('moment-add');else closeAdd();
    const result=onAddToTree?.(pendingAdd,tree.id);
    if(result?.ok)notify?.('담았어요 · 트리 보기',{action:{label:'트리 보기',run:()=>onOpenShare?.({shareId:pendingAdd?.shareId,view:'book'})}});
    else notify?.(result?.reason==='login'?'로그인한 뒤 내 트리에 담을 수 있어요.':'담지 못했어요.');
     if(result?.reason==='login'){if(requireLogin)requireLogin('new-tree');else memberLogin?.();}
   };
   return button;
  }));
  const wasHidden=addDialog.hidden;
  addDialog.hidden=false;historyLayers?.open('moment-add',closeAdd);
  if(wasHidden)addModal.opened(addList.querySelector('button'));
 }
 // #1098 2단계: 순간 댓글 창 — 읽기·쓰기는 순간 단위 API(서버 #1136). 막히면 서버 응답 안내를 그대로 보여 주고,
 // 로그아웃(401)에는 트리 댓글과 같이 로그인 안내를 곁들인다. AI 명예회원 댓글은 트리 작성자 표시와 같은 방식으로 구분한다.
 const commentsDialog=el('div','moments-comments-dialog');commentsDialog.setAttribute('role','dialog');commentsDialog.setAttribute('aria-modal','true');commentsDialog.setAttribute('aria-label','순간 댓글');commentsDialog.hidden=true;
 const commentsTitle=el('h3','moments-comments-title','댓글');
 // #1918 12번: 댓글을 쓰는 동안에는 순간을 넘기지 않는다(키·자동 다음 모두). 창이 열린 동안 끝난 순간은 기억했다가 닫으면 넘긴다.
 let pendingAdvance=false,commentsTarget=null;
 const dismissComments=()=>{if(historyLayers)historyLayers.dismiss('moment-comments');else closeComments();};
 const closeComments=()=>{
  const wasOpen=!commentsDialog.hidden;
  const restore=wasOpen?commentsModal.closing(commentsButton):null;
  commentsDialog.hidden=true;panel.classList.remove('lt-comments-open');
  if(!wasOpen)return;
  restore();
  resumeAfterComments();
 };
 const commentsClose=el('button','moments-add-close','×');commentsClose.type='button';commentsClose.setAttribute('aria-label','닫기');commentsClose.onclick=dismissComments;
 const commentsNotice=el('p','moments-comments-notice');commentsNotice.setAttribute('role','status');commentsNotice.hidden=true;
 const commentsList=el('div','moments-comments-list');
 const commentsForm=el('form','community-comment-form');const commentsInput=el('textarea','');const commentsSubmit=el('button','community-mini','댓글 남기기');
 commentsInput.maxLength=1000;commentsInput.required=true;commentsInput.placeholder='이 순간에 남길 말을 적어 주세요.';commentsSubmit.type='submit';
  commentsForm.append(commentsInput,commentsSubmit);commentsInput.addEventListener('focus',()=>requireLogin?.());
  commentsDialog.append(commentsTitle,commentsClose,commentsNotice,commentsList,commentsForm);
 panel.append(commentsDialog);
 const commentsModal=modalFocus(commentsDialog,dismissComments);
 const whenOf=(value)=>{try{return when?when(value):String(value||'').slice(0,10);}catch{return '';}};
 const paintCommentsRow=(comment,{isReply=false}={})=>{
  const item=el('article','community-comment'+(isReply?' is-reply':''));const edited=comment.edited?' · 수정됨':'';
  item.append(commentHead(comment,{lead:comment.aiTester?'AI 명예회원 · ':'',tail:` · ${whenOf(comment.createdAt)}${edited}`,ownerHandle:handleOf(current())}));
  item.append(el('p','',comment.body));
  if(comment.canDelete){
   const remove=el('button','community-link','삭제'),target=current();
   remove.type='button';
   remove.onclick=async()=>{
    remove.disabled=true;
    const answer=await api.removeComment(comment.id,{shareId:target.shareId,momentId:target.id});
    if(current()!==target)return;
    if(!answer.ok){remove.disabled=false;if(answer.code==='login_required')return;commentsNotice.textContent=answer.message||'댓글을 지우지 못했어요.';commentsNotice.hidden=false;return;}
    // 지운 부모라도 서버가 '지워진 댓글이에요' 자리 표시로 돌려준다 — 다시 읽어 그 아래 답글을 남긴다(#1846 2단계).
    await openComments();
   };
   item.append(remove);
  }
  return item;
 };
 const emptyComments=()=>el('p','community-muted','아직 댓글이 없어요. 첫 댓글을 남겨 보세요.');
 let commentsCache=[];
 // 답글 쓰기 칸 — 그 댓글 바로 아래에 열린다(권한·길이·횟수·로그인 안내는 보통 댓글과 같은 길).
 const paintCommentForm=(comment)=>{
  const form=el('form','community-comment-form'),input=el('textarea',''),submit=el('button','community-mini','답글 남기기');
  input.maxLength=1000;input.required=true;input.placeholder='이 댓글에 남길 답글을 적어 주세요.';submit.type='submit';
  form.append(input,submit);input.addEventListener('focus',()=>requireLogin?.());
  form.onsubmit=async event=>{
   event.preventDefault();submit.disabled=true;
   const target=commentsTarget&&current()===commentsTarget?commentsTarget:null;
   const answer=target?await api.momentComment(target.shareId,target.id,input.value,comment.id):{ok:false,status:0};
   submit.disabled=false;
   if(!answer.ok){if(answer.code==='login_required')return;commentsNotice.textContent=answer.message||'답글을 남기지 못했어요.';commentsNotice.hidden=false;return;}
   if(answer.comment&&answer.comment.body!=null){commentsCache=[...commentsCache,answer.comment];paintCommentRows(commentsCache);}
   else await openComments();
  };
  return form;
 };
 const paintCommentRows=(list)=>{
  const threads=commentThreads(list);
  commentsList.replaceChildren(...(threads.length?threadNodes({threads,rowFor:paintCommentsRow,formFor:paintCommentForm,requireLogin}):[emptyComments()]));
  commentsTitle.textContent=Number(list.length)>=3?`댓글 ${list.length}`:'댓글';
  momentStats.comments=list.length;paintCounts();
 };
 async function openComments(){
  const item=current();if(!item||!item.shareId||!item.id||!api||typeof api.momentComments!=='function')return;
  // 쓰다 만 글은 그 순간에만 남긴다 — 다른 순간의 창을 열면 비운다(남은 글이 다음 순간에 달리던 일).
  const key=momentFeedKey(item);
  if(commentsInput.dataset.ltDraftFor!==key){commentsInput.value='';commentsInput.dataset.ltDraftFor=key;}
  commentsTarget=item;
  const wasHidden=commentsDialog.hidden;
  commentsDialog.hidden=false;panel.classList.add('lt-comments-open');if(wasHidden)historyLayers?.open('moment-comments',closeComments);commentsNotice.hidden=true;
  if(wasHidden)commentsModal.opened(commentsClose);
  commentsTitle.textContent='댓글';
  commentsList.replaceChildren(el('p','community-muted','댓글을 불러오는 중…'));
  const answer=await api.momentComments(item.shareId,item.id);
  if(current()!==item){dismissComments();return;} // 넘겨 뒤 늦게 온 응답은 버린다
  if(!answer.ok){
   commentsNotice.textContent=(answer&&answer.message)||(answer.status===401?'로그인하면 댓글을 남길 수 있어요.':'댓글을 불러오지 못했어요.');
   commentsNotice.hidden=false;
   if(answer.status===401)memberLogin?.();
   commentsList.replaceChildren();
   return;
  }
  const list=Array.isArray(answer.comments)?answer.comments:[];
  commentsCache=list;paintCommentRows(list);
 }
 commentsForm.onsubmit=async event=>{
  event.preventDefault();commentsSubmit.disabled=true;
  // 창을 연 그 순간에만 단다(창이 열린 동안 넘어가지 않지만, 바뀌었으면 보내지 않는다).
  const item=commentsTarget&&current()===commentsTarget?commentsTarget:null;
  const answer=item?await api.momentComment(item.shareId,item.id,commentsInput.value):{ok:false,status:0,message:''};
  commentsSubmit.disabled=false;
   if(!answer.ok){
    if(answer.code==='login_required')return;
    commentsNotice.textContent=(answer&&answer.message)||(answer&&answer.status===401?'로그인하면 댓글을 남길 수 있어요.':'댓글을 남기지 못했어요.');
    commentsNotice.hidden=false;
    if(answer.status===401)memberLogin?.();
    return;
   }
  commentsInput.value='';commentsNotice.hidden=true;
  // 서버가 돌려 준 그 댓글을 그 자리에 더한다(POST 응답 {comment}) — 다시 읽어 오는 동안 목록이 깜빡이지 않게.
  if(answer.comment&&answer.comment.body!=null){commentsCache=[...commentsCache,answer.comment];paintCommentRows(commentsCache);}
  else await openComments();
 };
 // 공유: 공개 공유가 있는 순간은 /t/<shareId> 주소가 늘 있다 — 복사할 주소가 없으면 원본 영상 주소로 돌린다.
 async function copyShare(item){
  const url=item.shareId?shareUrlFor(item.shareId,item.view||'book'):(item.url||'');
  if(!url){notify?.('복사할 주소가 없어요.');return;}
  try{
   if(globalThis.navigator?.clipboard?.writeText)await navigator.clipboard.writeText(url);
   else{const box=el('textarea');box.value=url;document.body.append(box);box.select();document.execCommand?.('copy');box.remove();}
   notify?.('주소를 복사했어요');
  }catch{notify?.(SHARE_COPY_FAILURE);}
 }

 let items=[],index=0,loading=false,token=0,frames=[],seen=new Set(),unmuted=false,wantSound=false,touchY=null,activeTag='';
 let panelActive=false,playbackTime=null,resumePlayback=null,ownerReturnFeed=null;
 const viewed=new Set();
 let previewHasMore=false;
 let includeStill=readIncludeStill();
 let stillMixer=createStillMomentMixer();
 const stillTimer=createStillMomentTimer({
  paint:({mode,seconds})=>{stillCountdown.hidden=mode==='hidden';stillCountdown.dataset.mode=mode;stillCountdown.textContent=mode==='repeat'?'반복 · 머무는 중':mode==='paused'?`멈춤 · ${seconds}초`:`다음까지 ${seconds}초`;},
  canRun:()=>!panel.hidden&&panel.closest?.('dialog')?.open&&!document.hidden&&commentsDialog.hidden&&!!current()&&!playableMomentVideoId(current())&&autoNextEnabled(),
  advance:()=>advanceAfterEnd()
 });
 // 입력·밀기·정보 열기는 지금 사진의 자동 넘김을 멈춘다. 영상 제어에는 관여하지 않는다.
 for(const target of [stage,toolbar,scopeChips])for(const event of ['pointerdown','touchstart','click','wheel','keydown'])target.addEventListener(event,()=>stillTimer.pause(),{capture:true,passive:true});
 if(typeof document.addEventListener==='function')document.addEventListener('visibilitychange',()=>{if(document.hidden)stillTimer.pause();});
// #1847: endSeen은 한 순간의 끝을 한 번만 처리하고, nextAfterLoad는 다 본 목록의 끝에서 더 불러온 뒤 넘길 자리를 기억한다.
let endSeen=false,nextAfterLoad=null,unavailableTimer=0,unavailableId='',frameSeq=0;
 let enoughVisible=false;
 const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
   enoughVisible=entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>0.5);
   if(!enoughVisible&&currentFrame)command(currentFrame,'pauseVideo');
   else if(enoughVisible&&currentFrame)kickPlay(currentFrame);
 },{root:panel.closest?.('dialog')||null,threshold:[0,0.5,0.51,1]}):null;
 observer?.observe(card);
 const current=()=>items[index]||null;
 // #1865 3단계: '내 순간'은 공개 트리에 있는 순간만 같은 줄을 묻는다. 공유 주소만 남은 나만 보기·비공개 트리의
 // 순간은 줄도 숫자 요청도 없다(공개 주소 목록은 탭에서 한 번만 읽는다).
 let appealTurn=0;
 function showSameMoment(item){
  const turn=++appealTurn;
  if((followScope?'follow':ownerScope?'owner':scope)!=='mine'){void sameMomentAppeal.show(item.shareId,item.id);return;}
  sameMomentAppeal.clear();
  if(!item.shareId)return;
  void myPublicShares(globalThis.window,api||undefined).then(trees=>{
   if(turn!==appealTurn||current()!==item||![...trees.values()].includes(String(item.shareId)))return;
   void sameMomentAppeal.show(item.shareId,item.id);
  },()=>{});
 }
 function previewCard(item){
  const title=item.title||'제목 없는 순간',treeTitle=item.treeTitle||'트리';
  const button=el('button','moments-preview-card');button.type='button';button.dataset.momentKey=momentFeedKey(item);
  const side=!!sidePreviews?.matches;
  if(side)button.setAttribute('aria-label',`${title}, ${treeTitle}, 이 순간 보기`);
  const art=el('span','moments-preview-art');art.setAttribute('aria-hidden','true');
  const img=el('img',side?'is-loading':'');img.alt='';img.loading=side?'eager':'lazy';img.referrerPolicy='no-referrer';
  if(side)img.decoding='async';
  const candidates=momentThumbnails(item);
  img.hidden=!candidates.length;
  // 1440 이상: 둘러보기 목록 표지와 같은 방식 — 영상이면 video·vertical 로 알리고 다 받은 뒤에만 나타낸다(is-ready). 1440 미만은 지금까지의 호출 그대로다.
  setThumbnailCandidates(img,candidates,side
   ?{video:!!playableMomentVideoId(item),vertical:item.vertical!==false,onResult:({status})=>{if(status==='ok')img.classList.add('is-ready');else img.hidden=true;}}
   :{onResult:({status})=>{if(status==='fallback')img.hidden=true;}});
  art.append(img);
  const text=el('span','moments-preview-copy');
  text.append(el('span','moments-preview-title',title),el('small','moments-preview-tree',treeTitle));
  button.append(art,text);
  button.onclick=()=>{const target=items.indexOf(item);if(target>=0&&target!==index)step(target-index);};
  return button;
 }
 function paintPreviewList(list,rows,emptyText,fallback){
  const active=list.contains(document.activeElement)?document.activeElement:null;
  const previous=new Map([...list.children].map(node=>[node.dataset.momentKey,node]));
  const buttons=rows.map(item=>previous.get(momentFeedKey(item))||previewCard(item));
  if(buttons.length&&buttons.length===list.children.length&&buttons.every((button,i)=>button===list.children[i]))return;
  list.replaceChildren(...(buttons.length?buttons:emptyText?[el('p','moments-preview-empty',emptyText)]:[]));
  if(active)(buttons.find(button=>button===active)||buttons[0]||fallback).focus({preventScroll:true});
 }
 function paintPreviews(){
  if(!widePreviews?.matches||!current())return;
  paintPreviewHeadings();
  if(sidePreviews?.matches)momentTrees.paint(current());
  else{
   const previous=items.slice(0,index).filter(item=>viewed.has(item)).slice(-WIDE_PREVIEW_COUNT).reverse();
   paintPreviewList(previousPreview.list,previous,'아직 이전 순간이 없어요.',up);
  }
  paintPreviewList(nextPreview.list,items.slice(index+1,index+1+previewCount()),previewHasMore?'':'다음 순간이 없어요.',down);
 }
 function resetPreviews(){
  viewed.clear();previewHasMore=false;momentTrees.reset();
  previousPreview.list.replaceChildren();nextPreview.list.replaceChildren();
 }
 function fillPreviews(){
  if(widePreviews?.matches&&previewHasMore&&current()&&!ownerFinished&&!stage.hidden&&!panel.hidden&&panel.closest?.('dialog')?.open&&items.length-index<=previewCount())void load({forPreview:true});
 }
 widePreviews?.addEventListener?.('change',()=>{paintPreviews();fillPreviews();});
 // 1440 을 넘나들면 왼쪽 칸의 내용이 바뀐다(이어진 공개 트리 ↔ 지금까지 본 순간). 이전 칸을 비우고 다시 그린다.
 sidePreviews?.addEventListener?.('change',()=>{momentTrees.reset();previousPreview.list.replaceChildren();nextPreview.list.replaceChildren();paintPreviews();fillPreviews();});
 const INFO_KEY='lt41.momentInfoOpen';
 let infoOpen=false;try{infoOpen=localStorage.getItem(INFO_KEY)==='1';}catch{}
 function paintInfo(){
   stage.classList.toggle('moments-info-open',infoOpen);
   if(typeof paintBands==='function')paintBands();
   for(const button of [infoButton,previewInfo]){
    button.setAttribute('aria-expanded',String(infoOpen));
    button.setAttribute('aria-label',infoOpen?'순간 정보 닫기':'순간 정보 열기');
    button.textContent=infoOpen?'ⓘ 닫기':'ⓘ 정보';
   }
 }
 infoButton.onclick=previewInfo.onclick=()=>{
   infoOpen=!infoOpen;
   try{localStorage.setItem(INFO_KEY,infoOpen?'1':'0');}catch{}
   paintInfo();
 };
 // #1935: 휴대폰 세로 쇼츠는 단추를 영상 위에 올리지 않는다. 카드 상자는 그대로 두고 예전에 영상이 그려지던 9:16 넓이를
 // 재생기 틀로 쓴 뒤(크기 그대로), 틀 위 빈 띠에 주인 알약을, 아래 빈 띠에 단추 한 줄을 둔다(split).
 // 위아래 띠를 합쳐도 두 줄이 안 들어가면 알약을 아래 줄 맨 앞에 합친다(joined). 한 줄도 안 들어가는 세로 영상은 아래 '짧은 화면' 규칙
 // (작게·크게)을 따르고, 그 밖(사진 등)만 예전 배치(tight)를 둔다. 띠 한 줄 = 44px 단추 + 위아래 4px. 자리 계산은 CSS가 같은 값으로 한다.
 const BAND_PX=52,phoneLayout=globalThis.matchMedia?.('(max-width:780px)');
 // #1935 대표 결정(짧은 화면): 세로 영상 아래·위 띠에 단추 한 줄(52px)도 들어가지 않으면 평소에는 작게 — 영상을 모자란 만큼만 줄여
 // 단추 줄(알약을 맨 앞에 합친 한 줄)을 영상 밖 아래에 둔다. 크게 — 영상을 원래 최대 크기로 두고 단추 줄·알약은 숨긴다.
 // 어느 쪽도 영상 위에 아무것도 올리지 않는다(예전 배치로 가는 길은 없앴다). 바꿀 때 재생기 틀의 크기만 바뀌고 재생기는 다시 부르지 않는다.
 // 크게는 넘기기·자동 다음 사이에 유지하고, 순간 보기를 나가면(deactivate) 작게로 돌아간다.
 let bigView=false;
 function portraitVideo(){const item=current();return !!item&&!!playableMomentVideoId(item)&&media.dataset.orientation!=='landscape';}
 // 재생기를 처음 부를 때 그 순간이 짧은 화면의 세로 영상인지 본다 — 그때만 유튜브 전체 화면 단추를 끈다.
 function shortPortrait(item){
  if(!phoneLayout?.matches||infoOpen||!item||!playableMomentVideoId(item)||item.vertical===false||item.isVertical===false)return false;
  const width=stage.clientWidth-16,height=stage.clientHeight;
  return width>0&&height>0&&height-Math.min(height,width*16/9)<BAND_PX-0.5;
 }
 const SIZE_ICON={large:['M13 11 20 4','M14 4h6v6','M11 13 4 20','M4 14v6h6'],small:['M20 4l-7 7','M13 5v6h6','M4 20l7-7','M11 19v-6H5']};
 function paintSizeButton(fit){
  sizeButton.hidden=!fit;
  const want=fit==='large'?'small':'large';
  if(sizeButton.dataset.ltSize===want)return;
  sizeButton.dataset.ltSize=want;
  const label=want==='small'?'작게 보기':'크게 보기';
  const svg=document.createElementNS(SVG_NS,'svg');
  for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'22',height:'22',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(key,value);
  for(const d of SIZE_ICON[want]){const path=document.createElementNS(SVG_NS,'path');path.setAttribute('d',d);svg.append(path);}
  sizeButton.replaceChildren(svg);
  sizeButton.setAttribute('aria-label',label);sizeButton.title=label;
 }
 sizeButton.onclick=()=>{bigView=!bigView;closeOwnerMenu();paintBands();};
 // 틀 비율(너비/높이): 세로 영상 9:16, 가로 영상 16:9, 사진은 사진 비율 그대로, 글 카드는 위아래 띠를 뺀 자리 전부.
 // 어느 경우든 틀은 예전에 그 그림이 카드 안에 그려지던 크기와 같다(카드에 맞춰 넣은 크기).
 function frameAspect(width,height){
  const item=current();
  // #1963: 아직 순간을 받기 전(첫 그림)에는 쇼츠의 기본인 세로 영상 9:16 틀로 자리를 잡는다(CSS 기본값과 같다).
  // 글 카드 비율로 먼저 그리면 순간이 오는 순간 영상 판이 한 번 더 내려가 CLS가 0.34까지 났다.
  if(!item)return 9/16;
  if(playableMomentVideoId(item))return media.dataset.orientation==='landscape'?16/9:9/16;
  if(posterFallback.hidden&&!poster.hidden&&poster.naturalWidth>0&&poster.naturalHeight>0)return poster.naturalWidth/poster.naturalHeight;
  return width/Math.max(1,height-BAND_PX*2);
 }
 // 알림(머리글 아래 62px, 두 줄 높이 약 60px)이 위 띠 안에 들지 않으면 영상 밖 아래 줄 자리에 띄운다.
 const TOAST_BAND_PX=76;
 function bandMode(){
  if(!phoneLayout?.matches||infoOpen||stage.hidden)return {mode:'',toast:'',fit:''};
  const width=stage.clientWidth-16,height=stage.clientHeight;
  if(width<=0||height<=0)return {mode:'',toast:'',fit:''};
  const aspect=frameAspect(width,height);
  stage.style.setProperty('--lt-mf-ar',String(aspect));
  const spare=height-Math.min(height,width/aspect);
  // 짧은 화면의 세로 영상: 작게는 합친 한 줄(영상 틀 높이 = 무대 높이 - 52px, 알림은 아래 줄 자리), 크게는 줄 없이 원래 크기(알림은 위쪽 도구 줄 자리).
  if(spare<BAND_PX-0.5&&portraitVideo())return bigView?{mode:'full',toast:'row',fit:'large'}:{mode:'joined',toast:'bottom',fit:'small'};
  const mode=spare>=BAND_PX*2-0.5?'split':spare>=BAND_PX-0.5?'joined':'tight';
  const top=mode==='split'?Math.min(Math.max(BAND_PX,spare/2),spare-BAND_PX):Math.max(0,Math.min(spare/2,spare-BAND_PX));
  return {mode,toast:mode==='split'||mode==='joined'?(top>=TOAST_BAND_PX?'top':'bottom'):'',fit:''};
 }
 function moveKeepingFocus(node,host,first){
  const inside=node.contains(document.activeElement);
  if(node.parentNode===host&&(first?host.firstChild===node:true))return;
  if(first)host.prepend(node);else host.append(node);
  if(inside)node.focus({preventScroll:true});
 }
 function paintBands(){
  const {mode,toast,fit}=bandMode();
  if((stage.dataset.ltMomentsBands||'')!==mode)stage.dataset.ltMomentsBands=mode;
  if((stage.dataset.ltMomentsToast||'')!==toast)stage.dataset.ltMomentsToast=toast;
  if((stage.dataset.ltMomentsFit||'')!==fit)stage.dataset.ltMomentsFit=fit;
  paintSizeButton(fit);
  // 알약은 합친 줄일 때만 단추 줄 맨 앞, 사진·글의 남은 시간은 단추 줄이 영상 밖에 있을 때 그 줄 끝으로 옮긴다.
  moveKeepingFocus(cardTree,mode==='joined'?rail:card,mode==='joined');
  moveKeepingFocus(stillCountdown,mode==='split'||mode==='joined'?rail:card,false);
 }
 if(typeof ResizeObserver==='function')new ResizeObserver(()=>paintBands()).observe(stage);
 poster.addEventListener('load',()=>paintBands());
 phoneLayout?.addEventListener?.('change',()=>paintBands());
 paintInfo();
 function paintSound(){
   if(!soundButton)return;
   soundButton.hidden=stage.dataset.ltMomentUnavailable==='1'||!!current()&&!playableMomentVideoId(current());
   soundButton.replaceChildren();
   const icon=soundIcon(!unmuted);icon.setAttribute('class','moments-rail-svg');
   soundButton.append(icon,el('span','moments-rail-label',unmuted?'소리 끄기':'소리 켜기'));
   soundButton.setAttribute('aria-label',unmuted?'소리 끄기':'소리 켜기');
   soundButton.classList.toggle('is-muted',!unmuted);
   stage.dataset.ltMomentsMuted=String(!unmuted);
 }
 // #1441: 순간 범위는 칩 줄이 아닌 상단의 단일 선택 메뉴에 둔다.
 let publicTreeChoices=[],treeMomentOrder=[],treeMomentTotal=0,treeTitle='',treeOwner='';
 const scopeNames={all:'전체 순간',mine:'내 순간',tree:'특정 트리만'};
 function closeScope(){scopeMenu.hidden=true;scopeTrigger.setAttribute('aria-expanded','false');}
 function renderScopeChips(){
  scopeTrigger.textContent='보는 범위: '+(followScope?'팔로우':scope==='tree'?[treeTitle||'트리 하나',treeOwner].filter(Boolean).join(' · '):scopeNames[scope])+(artistOfTag(activeTag)?' · '+artistOfTag(activeTag):'')+' ▾';
  scopeMenu.replaceChildren(...[['all',scopeNames.all],['mine',scopeNames.mine],['tree',scopeNames.tree],['follow','팔로우']].map(([value,label])=>{
   const button=el('button','moments-scope-chip',label);button.type='button';button.dataset.scope=value;
   const active=(followScope?'follow':scope)===value;
   button.setAttribute('aria-pressed',String(active));
   button.classList.toggle('is-active',active);
   if(value==='mine'&&!isMember())button.hidden=true;
   if(value==='follow'&&!canFollow())button.hidden=true;
   button.onclick=()=>{closeScope();if(value==='follow'){setMomentFollowScope();return;}if(value==='tree'){void openTreePicker();return;}chooseScope(value);};
   return button;
  }),...artistMenuParts());
  const stillToggle=el('button','moments-still-toggle',`사진·글 순간도 보기: ${includeStill?'켜짐':'꺼짐'}`);stillToggle.type='button';
  stillToggle.setAttribute('aria-pressed',String(includeStill));stillToggle.classList.toggle('is-active',includeStill);
  stillToggle.onclick=()=>{includeStill=!includeStill;rememberIncludeStill(includeStill);closeScope();resetList();renderScopeChips();void load();};scopeMenu.append(stillToggle);
  if(viewerHide.count()){
   const clear=el('button','moments-scope-chip moments-hide-clear',`숨긴 트리·순간·기록자 ${viewerHide.count()}개 · 모두 다시 보기`);clear.type='button';
   clear.onclick=()=>{closeScope();viewerHide.clear();onViewerHideChange?.();reloadHiddenFeed();};scopeMenu.append(clear);
  }
  scopeSummary.hidden=scope!=='tree'||followScope;scopeReset.hidden=scope!=='tree'||followScope;
  scopeSummary.textContent=scope==='tree'?([[treeTitle||'선택한','트리'].join(' '),treeOwner].filter(Boolean).join(' · ')+' · '+(items.length?index+1:0)+'/'+(treeMomentTotal||items.length)):'';
 }
  // 목록을 처음부터 다시 받는다(범위·가수가 바뀔 때). 지나던 요청은 토큰이 달라 버려진다.
  function resetList(){
   token+=1;loading=false;nextAfterLoad=null;items=[];seen=new Set();index=0;treeMomentOrder=[];treeMomentTotal=0;stillMixer.reset();stillTimer.stop();
   ownerFinished=false;noFollows=false;ownerEnd.hidden=true;closeOwnerMenu();
   sameMomentAppeal.clear();
   resetPreviews();
   clearTimeout(unavailableTimer);unavailableTimer=0;
   clearFrames();media.querySelectorAll('.moments-frame').forEach(node=>node.remove());
   currentFrame=null;stage.hidden=true;
   empty.hidden=true;emptyRetry.hidden=true;
   panel.scrollTop=0;stage.scrollTop=0;
  }
 function changeFollowScope(enabled){
  const next=!!enabled;
  if(next&&!canFollow())return false;
  if(next===followScope)return false;
  followScope=next;
  if(next){
   ownerScope='';
   ownerReturnFeed=null;
  }
  resetList();
  renderScopeChips();
  if(!panel.hidden&&panel.closest?.('dialog')?.open)void load();
  return true;
 }
 function changeOwnerScope(handle){
  const next=publicOwnerHandle({handle});
  if(String(handle||'').trim()&&!next)return false;
  if(next===ownerScope)return false;
  ownerScope=next;
  if(next)followScope=false;
  if(!ownerScope&&scope==='mine'&&!isMember())scope='all';
  resetList();
  if(!ownerScope&&ownerReturnFeed){
   const saved=ownerReturnFeed;
   ownerReturnFeed=null;
   if(saved.scope===scope&&saved.shareId===scopeShareId&&saved.tag===activeTag&&saved.includeStill===includeStill&&(!saved.following||canFollow())){
    followScope=saved.following;
    items=saved.items.filter(item=>!viewerHide.hidesMoment(item,followScope?'follow':scope));
    index=Math.max(0,items.indexOf(saved.playback.item));
    seen=saved.seen;
    stillMixer=saved.mixer;
    ({treeMomentOrder,treeMomentTotal,previewHasMore}=saved);
    for(const item of saved.viewed)viewed.add(item);
    resumePlayback=saved.playback;
    if(current()){render();return true;}
   }
  }
  if(!panel.hidden&&panel.closest?.('dialog')?.open)void load();
  return true;
 }
  // 보는 범위에서는 둘러보기와 같은 기기 즐겨찾기를 쓴다.
  const isArtistSelected=name=>tagOfArtist(name)===activeTag;
  const selectFavoriteArtist=name=>setArtist(isArtistSelected(name)?'':name);
  function favoriteArtistsChanged(name,removed){
   if(removed&&isArtistSelected(name)){
    if(!panel.hidden){setArtist('');return;}
    rememberArtist('');activeTag='';resetList();
   }
   if(!panel.hidden)renderScopeChips();
  }
  function artistChip(value,label){
   const button=el('button','moments-artist-chip',label);button.type='button';button.dataset.artist=value;
   button.setAttribute('aria-pressed',String(isArtistSelected(value)));button.classList.toggle('is-active',isArtistSelected(value));
   button.onclick=()=>{closeScope();selectFavoriteArtist(value);};
   return button;
  }
  function artistMenuParts(){
   const active=artistOfTag(activeTag),names=[...getFavoriteArtists()];
   if(active&&!names.some(isArtistSelected))names.push(active);
   const list=el('div','moments-artist-list');
   list.append(artistChip('','전체'),...names.map(name=>artistChip(name,name)));
   if(openFavoriteArtists){
    const add=el('button','moments-artist-chip','+ 가수 더하기');add.type='button';
    add.onclick=()=>{closeScope();openFavoriteArtists();};
    list.append(add);
   }
   return [el('p','moments-scope-heading','가수'),list];
  }
  // 가수를 고른다. '전체'는 가수 조건을 뺀다. 보는 범위(전체·내 순간·트리) 안에서 그 가수 순간만 처음부터 다시 받는다.
  function setArtist(value,{syncHash=true,remember=true}={}){
   const next=String(value||'').trim();
   artistSettled=true;
   if(remember)rememberArtist(next);
   if(tagOfArtist(next)===activeTag)return;
   activeTag=tagOfArtist(next);
   resetList();renderScopeChips();void load();
   // 가수만 바꾼 것은 같은 자리의 옵션이라 기록을 늘리지 않는다(범위를 바꿀 때만 기록을 남긴다).
   if(syncHash)onScopeChange?.(scope,scopeShareId,next,{replace:true});
  }
  // 주소(#)의 가수는 기억보다 먼저 쓴다. 주소의 가수는 기억하지 않는다(범위 주소와 같다).
  function applyArtist(value){
   artistSettled=true;
   const next=String(value||'').trim();
   if(tagOfArtist(next)===activeTag)return;
   activeTag=tagOfArtist(next);
   resetList();renderScopeChips();void load();
  }
  // 주소에 가수가 없을 때 기억한 가수로 연다. 한 번만 적용한다(그 뒤에 고른 것은 그대로 둔다).
  function applyRememberedArtist(){
   if(artistSettled)return;
   artistSettled=true;
   activeTag=tagOfArtist(readRememberedArtist());
  }
 scopeTrigger.onclick=()=>{const opening=scopeMenu.hidden;scopeMenu.hidden=!opening;scopeTrigger.setAttribute('aria-expanded',String(opening));if(opening){renderScopeChips();scopeMenu.style.setProperty('--lt-moments-menu-max-height',Math.max(44,window.innerHeight-scopeTrigger.getBoundingClientRect().bottom-12)+'px');}};
 scopeReset.onclick=()=>{treeTitle='';treeOwner='';scopeShareId='';chooseScope('all');};
 if(typeof document.addEventListener==='function')document.addEventListener('pointerdown',event=>{if(!scopeChips.contains(event.target))closeScope();if(!treePicker.hidden&&!treePicker.contains(event.target))treePicker.hidden=true;if(!ownerMenu.contains(event.target)&&!treeLine.contains(event.target)&&!cardTree.contains(event.target))closeOwnerMenu();});
 scopeChips.addEventListener('keydown',event=>{if(event.key==='Escape'){closeScope();scopeTrigger.focus();}});
 const safeTree=(item)=>item&&item.shareId&&(item.isPublic!==false&&item.visibility!=='private'&&item.public!==false);
 async function openTreePicker(){
  treePicker.hidden=false;treePickerOptions.replaceChildren(el('p','community-muted','공개 트리를 불러오는 중이에요.'));
  treePickerSearch.value='';
  // #1918 15번: 트리 고르기는 서버가 한 번에 24개만 주므로 다음 쪽을 이어 받는다(예전에는 최신 24개 안에서만 찾았다).
  const answer=await collectPages(cursor=>api.discover({limit:24,sort:'newest',cursor}));
  if(treePicker.hidden)return;
  publicTreeChoices=(answer.ok&&Array.isArray(answer.items)?answer.items:[]).filter(safeTree);
  paintTreeChoices();
  treePickerSearch.focus();
 }
 function paintTreeChoices(){
  const q=treePickerSearch.value.toLocaleLowerCase('ko');
  const choices=publicTreeChoices.filter(item=>String(item.title||item.subject||'').toLocaleLowerCase('ko').includes(q));
  treePickerOptions.replaceChildren(...(choices.map(item=>{
   // #1770: 한 줄에 트리 이름 + 주인 공개 이름(있을 때) + 순간 수, 그림이 있으면 작은 썸네일까지.
    const publicName=ownerTextOf(item);
    const count=Number(item.momentCount);
    const meta=[publicName,item.momentCount!=null&&Number.isFinite(count)?`순간 ${count}`:''].filter(Boolean).join(' · ');
   const button=el('button','moments-tree-picker-option');
   button.type='button';button.dataset.shareId=item.shareId;
   const thumbnail=String(item.cover?.thumbnailUrl||'').trim();
   if(thumbnail){const img=el('img','moments-tree-thumb');img.alt='';img.loading='lazy';img.src=thumbnail;img.onerror=()=>img.remove();button.append(img);}
   const copy=el('span','moments-tree-pick-copy');
   copy.append(el('span','moments-tree-pick-name',item.title||item.subject||'공개 트리'));
   if(meta)copy.append(el('span','moments-tree-pick-meta',meta));
   button.append(copy);
   button.onclick=()=>{treeTitle=item.title||item.subject||'트리';treeOwner=publicName;treePicker.hidden=true;setScopeContext(item.shareId);chooseScope('tree');};return button;
  }).concat(choices.length?[]:[el('p','community-muted','고를 공개 트리가 없어요.') ])));
 }
 treePickerSearch.oninput=paintTreeChoices;
 function setScopeContext(shareId){
  const next=String(shareId||'');
  const changed=next!==scopeShareId;scopeShareId=next;
  if(changed){treeMomentOrder=[];treeMomentTotal=0;}
  if(changed&&scope==='tree'&&!scopeShareId)scope='all';
  renderScopeChips();
 }
 function chooseScope(value,{syncHash=true,remember=true,restore=false}={}){
  scopeSettled=true;restoringTree=restore;
  if(value==='tree'&&!scopeShareId)return;
  if(value==='mine'&&!isMember())return;
  if(remember)rememberScope(value,scopeShareId);
  if((ownerScope||followScope)&&!syncHash){scope=value;return;}
  if(!ownerScope&&!followScope&&value===scope&&value!=='tree')return;
  ownerScope='';followScope=false;
  ownerReturnFeed=null;
  scope=value;resetList();
  renderScopeChips();
  void load();
  if(syncHash)onScopeChange?.(scope,scopeShareId,artistOfTag(activeTag));
 }
 // #2014: 주소에 순간(moment)이 있으면 그 트리의 순간 보기를 그 순간 자리에서 연다(첫 화면의 '반한 순간' 카드가 쓴다).
 // 첫 묶음에 그 순간이 없으면 지금처럼 트리의 첫 순간에서 연다.
 let startMomentId='';
 function jumpToStartMoment(){
  if(!startMomentId||scope!=='tree')return false;
  const at=items.findIndex(item=>String(item?.id)===startMomentId);
  if(at<0)return false;
  startMomentId='';
  if(at===index)return false;
  index=at;return true;
 }
 function applyScope(value,shareId='',momentId=''){
  const wanted=['all','tree','mine'].includes(value)?value:'all';
  const changed=scopeShareId!==shareId;
  setScopeContext(wanted==='tree'?shareId:'');
  scopeSettled=true;
  startMomentId=wanted==='tree'?String(momentId||''):'';
  if(wanted!==scope||wanted==='tree'&&(changed||restoringTree)){chooseScope(wanted,{syncHash:false,remember:false});}
  else if(jumpToStartMoment())render();
 }
 // #1845: 주소에 범위가 없을 때 기억한 범위로 연다. 기억이 없으면 전체 순간. 로그인 전의 '내 순간'은 전체로 열고 기억은 지우지 않는다.
 function applyRemembered(){
  const saved=readRememberedScope();
  if(!saved){scopeSettled=true;if(scope!=='all')chooseScope('all',{syncHash:false,remember:false});return;}
  if(saved.scope==='mine'&&!isMember())return;
  scopeSettled=true;
  if(saved.scope==='tree'){
   if(scope==='tree'&&scopeShareId===saved.shareId)return;
   if(scopeShareId!==saved.shareId){treeTitle='';treeOwner='';}
   setScopeContext(saved.shareId);
   chooseScope('tree',{syncHash:false,remember:false,restore:true});
   return;
  }
  if(saved.scope!==scope)chooseScope(saved.scope,{syncHash:false,remember:false});
 }
 // #1845: 기억한 트리가 비공개·삭제(404)면 오류 문구 없이 전체 순간으로 바꾸고, 기억도 '전체'로 고친다.
 function fallBackFromRememberedTree(){
  restoringTree=false;treeTitle='';treeOwner='';scopeShareId='';
  chooseScope('all',{syncHash:false});
 }


 // #1305: 유튜브 API 명령은 postMessage 목표가 주소의 origin과 같아야 닿는다.
 const YT_ORIGIN='https://www.youtube-nocookie.com';
 const command=(frame,func,args=[])=>{
  if(!frame?.contentWindow)return false;
  try{frame.contentWindow.postMessage(JSON.stringify({event:'command',func,args}),YT_ORIGIN);return true;}catch{return false;}
 };
 // 휴대폰에서는 iframe 문서가 뜬 뒤에도 플레이어 준비가 늦어, 한 번 보낸 재생 명령이 버려진다.
 // 재생이 실제로 시작됐다는 신호(상태 1)가 올 때까지 짧은 간격으로 듣기·음소거·재생을 다시 보낸다(최대 8초).
 function kickPlay(frame){
  if(frame!==currentFrame||!enoughVisible)return; // 다음 영상이나 절반 이하로 보이는 플레이어는 시작하지 않는다.
  clearInterval(frame._ltKick);
  let tries=0;
  const send=()=>{
   if(!frame.isConnected||frame!==currentFrame||!enoughVisible||stage.dataset.ltPlaying==='1'||tries++>=32){clearInterval(frame._ltKick);return;}
   // #1847: 'listening'만 보내면 진행 정보(infoDelivery)만 오고 끝 신호(onStateChange 0)는 오지 않는다. 끝 신호는 따로 청해야 온다(실제 유튜브 시험 2026-12-01).
   try{
    frame.contentWindow?.postMessage(JSON.stringify({event:'listening',id:frame.id,channel:'widget'}),YT_ORIGIN);
    frame.contentWindow?.postMessage(JSON.stringify({event:'command',func:'addEventListener',args:['onStateChange']}),YT_ORIGIN);
   }catch{}
   // 소리를 켠 채로는 휴대폰이 자동 재생을 막는다 — 2초 안에 시작하지 않으면 음소거로 시작한다.
   // 소리를 켜 둔 사람은 새 영상에서도 소리로 시작한다(주소의 mute=1을 풀어 준다).
   // 휴대폰이 소리 자동 재생을 막아 2초 안에 시작하지 않으면 음소거로 시작한다.
   if(wantSound){command(frame,'playVideo');command(frame,'unMute');command(frame,'setVolume',[100]);}
   else{command(frame,'mute');command(frame,'playVideo');}
   stage.dataset.ltAutoplay='1';
  };
  send();
  frame._ltKick=setInterval(send,250);
 }
 function clearFrames(){
  for(const frame of frames)clearInterval(frame._ltKick);
  // 앞 영상을 먼저 멈추고 지운다 — DOM에서만 빼면 소리가 남는 경우가 있다.
  if(currentFrame)command(currentFrame,'pauseVideo');
  for(const frame of frames){frame.onload=null;frame.src='about:blank';frame.remove();}
  frames=[];
 }
 function makeFrame(item,{preload=false,resumeAt=null}={}){
  const videoId=playableMomentVideoId(item);if(!videoId)return null;
  const frame=document.createElement('iframe');
  frame.className='moments-frame';frame.id='lt-moment-'+(++frameSeq);
  frame.title=item.title||'공개 세로 순간';
  frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
  frame.referrerpolicy='strict-origin-when-cross-origin';
  // #1935: 짧은 화면의 세로 영상은 유튜브 전체 화면 단추(fs=0)와 재생기의 전체 화면 허락(두 번 누르기 등)을 처음 부를 때 끈다.
  const noFullscreen=shortPortrait(item);
  if(!noFullscreen)frame.setAttribute('allowfullscreen','');
  // 다음 영상은 자동 재생 없이 미리 준비한다.
  frame.src=embedSrc(videoId,item,{autoplay:!preload,resumeAt,noFullscreen});
  frame._ltResumeTime=resumeAt;
  if(preload)frame.dataset.ltPreloaded='1';
  // #1305: 재생이 막히던 원인 — 'listening'만 보내고 재생 명령을 보내지 않았다.
  //에이피아이가 켜진 iframe은 주소의 autoplay=1만으로 시작하지 않으므로 준비 뒤 playVideo를 보낸다.
  frame.onload=()=>{
   frame.classList.add('is-ready');
   kickPlay(frame);
  };
  frames.push(frame);
  return frame;
 }
 // #1842: Keep viewer filtering separate from the explicit tree selection.
 function reloadHiddenFeed(){
  ownerFinished=false;noFollows=false;ownerEnd.hidden=true;
  resetPreviews();
  token+=1;loading=false;nextAfterLoad=null;items=[];seen=new Set();index=0;stillMixer.reset();stillTimer.stop();
  clearFrames();currentFrame=null;delete stage.dataset.ltMomentsId;stage.hidden=true;empty.hidden=true;
  renderScopeChips();
  if(!panel.hidden&&panel.closest?.('dialog')?.open)void load();
 }
 function hideCurrent(kind){
  const item=current();if(!item)return;
  if(!canHide()){requireLogin?.({force:true,host:ownerMenu});return;}
  const handle=handleOf(item);
  const target=kind==='tree'?item.shareId:kind==='owner'?handle:item.id;
  const title=kind==='owner'?handle:kind==='tree'?(item.treeTitle||''):(item.title||'');
  const undo=viewerHide.hide(kind,target,{title});if(!undo)return;
  nextAfterLoad=null;closeOwnerMenu();onViewerHideChange?.();
  notify?.(kind==='owner'?'이 사람을 안 보기로 했어요 ·':'숨겼어요 ·',{hold:true,action:{label:'되돌리기',run:()=>{if(undo()){onViewerHideChange?.();reloadHiddenFeed();}}}});
  if(kind==='owner'){if(ownerScope){changeOwnerScope('');return;}reloadHiddenFeed();return;}
  if(kind==='tree'&&!ownerScope&&!followScope&&scope==='tree'){chooseScope('all');return;}
  const viewingScope=followScope?'follow':ownerScope?'owner':scope;
  const prior=items.slice(0,index);
  index=prior.filter(row=>!viewerHide.hidesMoment(row,viewingScope)).length;
  items=items.filter(row=>!viewerHide.hidesMoment(row,viewingScope));
  render();
  if(!current()&&!loading)void load();
 }
 function render(){
  if(!panelActive)return;
  stillTimer.stop();
  closeOwnerMenu();
  endSeen=false;unavailableId='';clearTimeout(unavailableTimer);unavailableTimer=0;
  delete stage.dataset.ltMomentUnavailable;
  if(ownerFinished){
   sameMomentAppeal.clear();
   const focusWasInStage=stage.contains(document.activeElement);
   clearFrames();currentFrame=null;delete stage.dataset.ltMomentsId;
   stage.hidden=true;empty.hidden=true;closeComments();
   ownerEndNote.textContent=followScope
    ? (items.length?'팔로우한 사람들의 순간을 모두 봤어요.':noFollows?NO_FOLLOWS:'팔로우한 사람들의 볼 수 있는 순간이 없어요.')
    : (items.length?'이 사람의 순간을 모두 봤어요.':'이 사람의 볼 수 있는 순간이 없어요.');
   ownerEnd.hidden=false;
   if(focusWasInStage)ownerReturn.focus();
   return;
  }
  const item=current();
  if(!item){sameMomentAppeal.clear();clearFrames();currentFrame=null;delete stage.dataset.ltMomentsId;empty.hidden=false;stage.hidden=true;renderScopeChips();return;}
  empty.hidden=true;stage.hidden=false;paintBands();
  // 썸네일이 늘 보이게 깔고 iframe은 그 아래에 둔다 — 유튜브가 안 떠도 판이 비지 않는다(#1025 재검수).
  media.classList.remove('is-playing');
  posterFallback.hidden=true;posterFallback.replaceChildren();poster.hidden=false;
  const videoId=playableMomentVideoId(item);
  stage.dataset.ltMomentKind=videoId?'video':'still';media.dataset.ltMomentKind=stage.dataset.ltMomentKind;
  const presentation=videoId?item:stillMomentPresentation(item);
  const candidates=momentThumbnails(item,videoId);
  setThumbnailCandidates(poster,candidates,{
   video:!!videoId,vertical:item.vertical!==false,
   onResult:({status})=>{if(status==='fallback'&&!videoId&&current()===item)showPosterFallback();}
  });
  poster.alt=item.title||'';
  treeLine.replaceChildren();
  const handle=handleOf(item),displayOwner=ownerTextOf(item);
  const initial=handle?handle.slice(0,1):displayOwner.slice(0,1);
  owner.textContent=initial;
  ownerText.textContent=displayOwner;
  const treeOwnerButton=el('button','moments-tree-owner');treeOwnerButton.type='button';treeOwnerButton.setAttribute('aria-label','이 사람과 공개 아이디');
  const ownerIcon=treeIcon();ownerIcon.setAttribute('class','moments-owner-tree-icon');
  treeOwnerButton.append(ownerIcon,document.createTextNode(displayOwner));
  treeLine.append(owner,treeOwnerButton);
  if(item.aiTester)treeLine.append(el('span','moments-ai','✦ AI 명예회원'));
  const treeName=el('button','moments-tree-name',item.treeTitle||'트리');treeName.type='button';
  treeName.title=item.treeTitle||'';
  hideOwner.hidden=!handle;
  hideTree.onclick=()=>hideCurrent('tree');hideMoment.onclick=()=>hideCurrent('moment');hideOwner.onclick=()=>hideCurrent('owner');
  for(const trigger of [treeOwnerButton,treeName,cardTree]){
   trigger.setAttribute('aria-controls',ownerMenu.id);
   trigger.setAttribute('aria-expanded','false');
   trigger.onclick=()=>{
    if(!ownerMenu.hidden){closeOwnerMenu();return;}
    ownerMenuOpener=trigger;ownerMenu.hidden=false;trigger.setAttribute('aria-expanded','true');
    followNotice.textContent='';
    ownerMenu.querySelector('.lt-login-prompt')?.remove();
    const signedIn=canHide();
    hideTree.hidden=!signedIn||!item.shareId;
    hideMoment.hidden=!signedIn||!item.id;
    hideOwner.hidden=!signedIn||!handle;
    if(!signedIn&&(item.shareId||item.id||handle))requireLogin?.({force:true,host:ownerMenu});
    communityFollows?.bind(followButton,handle,{label:'이 사람 팔로우',followingLabel:'팔로우 끊기',notice:followNotice});
   };
  }
  cardTree.textContent=displayOwner+' · '+(item.treeTitle||'트리');
  ownerOnly.onclick=()=>{if(!item.shareId)return;closeOwnerMenu();treeTitle=item.treeTitle||'트리';treeOwner=displayOwner;setScopeContext(item.shareId);chooseScope('tree');};
  ownerVisit.hidden=!item.shareId;
  if(item.shareId)ownerVisit.href=visitEntryRoute(item.shareId,{view:'tree',momentId:item.id});else ownerVisit.removeAttribute('href');
  ownerVisit.onclick=event=>{
   if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   resumePlayback={item,seconds:playbackTime};
   closeOwnerMenu();
  };
  ownerMoments.hidden=ownerTrees.hidden=ownerPage.hidden=!handle;
  if(handle){ownerPage.href=personHash(handle);ownerPage.textContent='@'+handle+' 페이지';}else{ownerPage.removeAttribute('href');ownerPage.textContent='';}
  // 개인 페이지에 갔다가 뒤로 오면 보던 순간·재생 위치로 돌아온다(#1843 '이 사람의 다른 트리'와 같은 기억).
  ownerPage.onclick=event=>{
   if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   resumePlayback={item,seconds:playbackTime};
   closeOwnerMenu();
  };
  ownerMoments.disabled=handle===ownerScope;
  if(handle)ownerTrees.href=ownerExploreUrl(handle);else ownerTrees.removeAttribute('href');
  ownerTrees.onclick=event=>{
   if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   resumePlayback={item,seconds:playbackTime};
   closeOwnerMenu();
  };
  ownerMoments.onclick=()=>{
   if(!ownerScope){
    ownerReturnFeed={scope,following:followScope,shareId:scopeShareId,tag:activeTag,includeStill,items,seen:new Set(seen),mixer:stillMixer,treeMomentOrder,treeMomentTotal,viewed:new Set(viewed),previewHasMore,playback:{item,seconds:playbackTime}};
    stillMixer=createStillMomentMixer();
   }
   closeOwnerMenu();
   setMomentOwnerScope(handle);
  };
  treeLine.append(treeName);
  titleLine.textContent=item.title||'';
  // 꼬리표는 '가수:아이유' 같은 머리말을 뺀 값만 — 기존 parseTag 한 벌을 그대로 쓴다.
  tagLine.textContent=(item.keywords||[]).slice(0,4).map(raw=>parseTag(raw)?.value||raw).filter(Boolean).join(' · ');
  noteLine.textContent=item.note||'';
  noteLine.setAttribute('aria-expanded','false');noteLine.setAttribute('aria-label','설명 펼치기');
  noteLine.hidden=!item.note;
  showSameMoment(item);
  renderScopeChips();
  // 지금 것 + 다음 것만 iframe — 다음 것은 autoplay=0, mute=1로 준비한다.
  clearFrames();
  const resumeAt=resumePlayback?.item===item?resumePlayback.seconds:null;
  resumePlayback=null;
  playbackTime=resumeAt;
  const now=makeFrame(item,{resumeAt}),next=makeFrame(items[index+1],{preload:true});
  media.querySelectorAll('.moments-frame').forEach(node=>node.remove());
  if(now)media.append(now);
  if(next){next.classList.add('moments-next');media.append(next);}
  if(!videoId&&!candidates.length)showPosterFallback();
  progressFill.classList.remove('is-running');
  playerProgress.value=0;
  progress.dataset.ltProgress='0';
  if(!matchMedia('(max-width:780px)').matches){void progressFill.offsetWidth;progressFill.classList.add('is-running');}
  // #1305: 소리 선택은 이번 방문 동안 유지 — 순간을 넘겨도 되돌리지 않는다.
  paintSound();
  stage.dataset.ltAutoplay='';stage.dataset.ltPlaying='0';
  media.dataset.orientation=item.vertical===false||item.isVertical===false?'landscape':'portrait';
  paintInfo();
  currentFrame=now;
  stage.dataset.ltMomentsCount=String(frames.length);
  stage.dataset.ltMomentsId=item.videoId||item.id;
  viewed.add(item);paintPreviews();fillPreviews();
  if(!videoId)stillTimer.start(autoNextEnabled());
  pendingAdvance=false;closeComments(); // 순간을 넘기면 댓글 창을 닫는다 — 다음 순간 것을 다시 열게
  momentStats.hearts=0;momentStats.comments=0;setLiked(false);paintCounts();
  void loadStats(); // 그 순간의 ♡·댓글 수 — 모양이 다른 응답은 조용히 기본 표시를 유지한다
 }
 let currentFrame=null;
 async function load({forPreview=false}={}){
   if(loading||ownerFinished)return;
   const viewingScope=followScope?'follow':ownerScope?'owner':scope;
   if(viewingScope==='tree'&&!scopeShareId)return;
   if(viewingScope==='mine'&&!isMember())return;
   loading=true;
   const id=++token;
   let listed=[],fresh=[],available=[],matched=0,pages=0,loaded=false;
   empty.hidden=true;emptyRetry.hidden=true;
   try{
    // 숨긴 순간만 온 묶음은 본 것으로 치고 다음 묶음을 더 부른다(#1855). 내 순간은 가수가 맞는 것이 나올 때까지 여러 묶음을 받는다(#1845, 8묶음까지).
    for(;;){
     const exclude=[...seen].join(',');
     const answer=viewingScope==='mine'
      ? await api.myMoments({exclude,limit:12})
      : await api.publicMoments({shareId:viewingScope==='tree'?scopeShareId:'',owner:viewingScope==='owner'?ownerScope:'',scope:viewingScope==='follow'?'follow':'',exclude,tag:activeTag,limit:12});
     if(id!==token)return;
     if(!answer?.ok){if(restoringTree&&viewingScope==='tree'&&answer?.status===404){fallBackFromRememberedTree();return;}throw new Error('moments_load_failed');}
     const page=Array.isArray(answer.items)?answer.items:[];
     const unseen=[];
     for(const item of page){const key=momentFeedKey(item);if(!key||seen.has(key))continue;seen.add(key);unseen.push(item);}
     listed=unseen.filter(item=>viewingScope!=='mine'||!activeTag||hasArtistTag(item?.keywords,activeTag));
     pages+=1;
     matched+=listed.length;
     fresh=listed.filter(item=>includeStill||playableMomentVideoId(item));
     if(viewingScope==='tree'){
      // 공개 공유 응답만 사용한다. 비공개 트리와 순간은 서버에서 반환하지 않는다.
      const shared=await api.publicShare(scopeShareId);
      if(id!==token)return;
      if(!shared?.ok||!shared.tree){if(restoringTree&&shared?.status===404){fallBackFromRememberedTree();return;}fresh=[];treeMomentOrder=[];treeMomentTotal=0;}
      else {
       const path=orderTreeMoments(Array.isArray(shared.tree.moments)?shared.tree.moments:[]);
       treeMomentOrder=path.map(moment=>String(moment.id));
       treeMomentTotal=path.filter(moment=>includeStill||playableMomentVideoId(moment)).length;
       restoringTree=false;
       treeTitle=shared.tree.title||shared.tree.subject||treeTitle||'트리';
       if(!treeOwner&&handleOf(shared.tree))treeOwner=ownerTextOf(shared.tree);
       const byId=new Map(treeMomentOrder.map((key,pos)=>[key,pos]));
       fresh=fresh.filter(item=>item.shareId===scopeShareId&&(!treeMomentOrder.length||byId.has(String(item.id))));
       fresh.sort((a,b)=>(byId.get(String(a.id))??Number.MAX_SAFE_INTEGER)-(byId.get(String(b.id))??Number.MAX_SAFE_INTEGER));
      }
     }
     // 빈 묶음 또는 제외를 무시한 중복 응답이면 끝. 사진·글만 오거나 숨김만 오면 다음 묶음을 조회한다.
     const exhausted=!unseen.length||(viewingScope==='mine'&&activeTag&&!listed.length&&pages>=8);
     const visible=item=>(!ownerScope||handleOf(item)===ownerScope)&&!viewerHide.hidesMoment(item,viewingScope);
     available=stillMixer.append(fresh.filter(visible),{include:includeStill,exhausted,visible});
     // A final empty page lets the mixer place any remaining still moment in feed order.
     const moreRows=Number.isSafeInteger(answer.total)?answer.total>page.length:page.length>=12;
     previewHasMore=!exhausted&&(moreRows||stillMixer.hasPending());
     if(!available.length&&!exhausted)continue;
     break;
    }
    loaded=true;
    if(!available.length&&!current()){
     if(followScope){
      const followed=await api.myFollows();
      if(id!==token)return;
      noFollows=followed.ok&&Array.isArray(followed.items)&&!followed.items.length;
     }
     if(ownerScope||followScope){ownerFinished=true;render();return;}
     // 고른 가수의 순간이 하나도 없으면 가수 안내, 있는데 전부 숨김이면 '보이는 순간이 없어요'.
     if(activeTag&&!items.length&&!matched){empty.hidden=false;empty.textContent=`${artistOfTag(activeTag)} 쇼츠가 아직 없어요.`;stage.hidden=true;renderScopeChips();return;}
     empty.textContent=viewerHide.count()?'보이는 순간이 없어요. 보는 범위에서 숨긴 트리·순간을 다시 볼 수 있어요.':'아직 공개 세로 순간이 없어요. 쇼츠를 담은 공개 트리가 늘면 여기에 나타나요.';
     render();return;
    }
    const anchor=current();
    // #1918 36번: 이미 받은 순간은 다시 줄 세우지 않는다. 예전에는 새 묶음이 올 때마다 목록 전체를 트리 순서로 다시 정렬해
    // 지금 보는 자리(index)가 다른 순간을 가리켰다(넘기면 건너뛰고 공감이 다른 순간으로 감). 트리 범위는 서버가 트리 순서대로
    // 묶음을 주고(같은 orderTreeMoments), 화면은 묶음 안에서만 같은 순서로 맞춘 뒤 뒤에 잇는다.
    items=[...items,...available];
    const from=nextAfterLoad;nextAfterLoad=null;
    if(from){
     // #1847: 끝난 순간 다음 것을 더 불러왔으면 그 다음 것으로 넘긴다. 더 없으면 끝난 순간에 그대로 머문다(같은 순간을 다시 틀지 않는다).
     const at=items.indexOf(from);
     if(at<0||at+1>=items.length){
      if((ownerScope||followScope)&&at===index){ownerFinished=true;render();}
      else paintPreviews();
      return;
     }
     index=at+1;
    }else if(forPreview&&anchor){
     // Queue metadata can arrive while the current player is running or the viewer has moved.
     index=items.indexOf(anchor);
     paintPreviews();
     return;
    }
    if(!current())index=0;
    jumpToStartMoment();
    render();
   }catch{
    if(id===token&&!current()){empty.hidden=false;empty.textContent=viewingScope==='mine'?'내 순간을 불러오지 못했어요.':viewingScope==='tree'?'이 트리의 순간을 불러오지 못했어요.':'공개 세로 순간을 불러오지 못했어요.';emptyRetry.hidden=false;stage.hidden=true;}
   }finally{if(id===token){loading=false;nextAfterLoad=null;onPaint?.(() => id === token && (!stage.hidden || !empty.hidden || !ownerEnd.hidden));if(loaded)fillPreviews();}}
 }
  // 끝난 순간: 연속 재생(기본)이면 다음 순간으로, 반복이면 같은 순간을 다시 튼다(구간이 있으면 구간 시작으로). 끝 신호가 여러 번 와도 한 번만 처리한다.
  function momentEnded(){
   if(endSeen)return;
   endSeen=true;
   const item=current();if(!item||!currentFrame)return;
   if(autoNextEnabled()){advanceAfterEnd();return;}
   const start=Number(item.startSeconds),end=Number(item.endSeconds);
   command(currentFrame,'seekTo',[Number.isSafeInteger(start)&&start>=0&&Number.isSafeInteger(end)&&end>start?start:0,true]);
   command(currentFrame,'playVideo');
  }
  // 재생이 끝나면 다음 순간으로 넘긴다. 지금 보는 범위(items) 안에서만 넘어간다.
  // #1918 12번: 댓글 창이 열려 있으면 넘기지 않고 기억했다가 창을 닫을 때 넘긴다.
  function advanceAfterEnd(){if(!commentsDialog.hidden){pendingAdvance=true;return;}step(1);}
  // 댓글 창을 닫으면 멈춰 둔 흐름을 다시 잇는다: 그사이 끝난 영상은 다음으로, 사진·글은 남은 시간을 다시 센다.
  function resumeAfterComments(){
   const item=current();if(!item)return;
   if(pendingAdvance){pendingAdvance=false;if(autoNextEnabled())advanceAfterEnd();return;}
   if(!playableMomentVideoId(item))stillTimer.start(autoNextEnabled());
  }
  function step(delta){
   if(ownerFinished||!commentsDialog.hidden)return;
   const nextIndex=index+delta;
   if(nextIndex>=items.length){
    // #1847: 다 본 목록의 끝이면 더 불러온 뒤 그 다음 것으로 간다. 같은 순간을 다시 그리면 처음부터 반복돼 보인다.
    if(delta>0&&current()){nextAfterLoad=current();void load();}
    return;
   }
   if(nextIndex<0)return;
   nextAfterLoad=null;
   index=nextIndex;
   render();
  }
 up.onclick=()=>step(-1);
 down.onclick=()=>step(1);
 stage.addEventListener('wheel',event=>{if(event.target?.closest?.('.moments-media,.moments-card')||Math.abs(event.deltaY)<4)return;event.preventDefault();step(event.deltaY>0?1:-1);},{passive:false});
 // 유튜브가 실제로 재생을 시작한 뒤에만 썸네일을 걷는다 — 그 전에는 썸네일이 판을 채운다(빈 판 방지).
 if(typeof window!=='undefined'&&typeof window.addEventListener==='function')window.addEventListener('message',event=>{
  if(!currentFrame||event.source!==currentFrame.contentWindow)return;
  let data;try{data=typeof event.data==='string'?JSON.parse(event.data):event.data;}catch{return;}
  if(data?.event==='infoDelivery'&&data.info&&typeof data.info==='object'){
    const info=data.info;const duration=Number(info.duration),time=Number(info.currentTime);
    if(Number.isFinite(time)&&time>=0){
     const resumeAt=currentFrame._ltResumeTime;
     if(resumeAt!==null&&info.playerState===1){
      currentFrame._ltResumeTime=null;
      if(Math.abs(time-resumeAt)>.25)command(currentFrame,'seekTo',[resumeAt,true]);
      playbackTime=resumeAt;
     }else if(resumeAt===null)playbackTime=time;
    }
    if(Number.isFinite(duration)&&duration>0&&Number.isFinite(time)){const value=Math.max(0,Math.min(100,time/duration*100));playerProgress.value=value;progress.dataset.ltProgress=String(Math.round(value));}
    if(info.playerState===1){media.classList.add('is-playing');posterFallback.hidden=true;stage.dataset.ltPlaying='1';}
     // #1847: 끝 상태(0)는 infoDelivery로도 온다 — 끝 신호 구독이 빠져도 끝을 놓치지 않게 여기서도 본다.
     if('playerState' in info){if(Number(info.playerState)===0){media.classList.remove('is-playing');stage.dataset.ltPlaying='0';momentEnded();}else endSeen=false;}
    // 화면 표시는 유튜브가 알려 준 실제 상태를 따른다. 새 영상은 주소의 mute=1로 음소거 상태를 알려 오므로,
    // 소리를 켜 둔 사람의 선택(wantSound)이 있으면 몇 번 더 소리를 다시 켠다(브라우저가 막으면 알약이 다시 보인다).
    if(typeof info.muted==='boolean'){
     unmuted=!info.muted;
     if(info.muted&&wantSound&&(currentFrame._ltSoundTries=(currentFrame._ltSoundTries||0)+1)<=8){
      command(currentFrame,'unMute');command(currentFrame,'setVolume',[100]);
     }
     paintSound();
    }
  }
  if(data?.event==='onError'){
   const code=String(data.data??data.info??'');
   if(!AUTO_NEXT_ERROR_CODES.has(code))return;
   const item=current();
   if(!item||unavailableId===item.id)return;
   unavailableId=item.id;
   stage.dataset.ltMomentUnavailable='1';
   // #1354: 오류 플레이어와 미리 불러 둔 플레이어를 걷고 안내만 표시한다.
   clearFrames();
   media.querySelectorAll('.moments-frame').forEach(frame=>frame.remove());
   currentFrame=null;
   stage.dataset.ltMomentsCount='0';
   media.classList.remove('is-playing');
   stage.dataset.ltPlaying='0';
   showPosterFallback();
   if(soundButton)soundButton.hidden=true;
   clearTimeout(unavailableTimer);
   unavailableTimer=setTimeout(()=>{
    if(unavailableId===current()?.id&&autoNextEnabled())advanceAfterEnd();
   },AUTO_NEXT_ERROR_MS);
   return;
  }
  if(data?.event==='onStateChange'){
    const state=Number(data.info);
    // #1352·#1847: 끝(0)은 연속 재생 설정에 따라 다음 순간으로 넘기거나 같은 순간을 다시 튼다.
    if(state===0){media.classList.remove('is-playing');stage.dataset.ltPlaying='0';momentEnded();return;}
    endSeen=false;
    media.classList.toggle('is-playing',state===1);
    stage.dataset.ltPlaying=state===1?'1':'0';
  }
 });
 if(typeof window!=='undefined'&&typeof window.addEventListener==='function')window.addEventListener('keydown',event=>{
  if(!panel.closest?.('dialog')?.open||panel.hidden)return;
  // #1918 12번: 글을 쓰는 칸(댓글·답글·검색)의 ↑↓는 글 안에서 움직인다. 댓글·담기 창이 열린 동안에는 순간을 넘기지 않는다.
  if(!commentsDialog.hidden||!addDialog.hidden||event.target?.closest?.('textarea,input,select,[contenteditable="true"]'))return;
  if(event.key==='ArrowDown'){event.preventDefault();step(1);}
  if(event.key==='ArrowUp'){event.preventDefault();step(-1);}
 });
   const swipeTargets=[stage,toolbar];
  for(const target of swipeTargets)target.addEventListener('touchstart',event=>{
     // #1847: 영상 프레임 안이라도 그 위에 얹힌 띠·단추의 터치는 밀기로 받는다(유튜브 안의 터치는 원래 여기로 오지 않는다).
     if(event.target?.closest?.('.moments-media')){touchY=null;return;}
    const t=event.touches[0];touchY=t?{x:t.clientX,y:t.clientY}:null;
  },{passive:true});
 for(const target of swipeTargets)target.addEventListener('touchend',event=>{
  if(touchY===null)return;
  const t=event.changedTouches[0],dy=(t?.clientY??touchY.y)-touchY.y,dx=(t?.clientX??touchY.x)-touchY.x;
  if(Math.abs(dy)>55&&Math.abs(dy)>Math.abs(dx)*1.4&&!event.target?.closest?.('.moments-media,textarea,select,input'))step(dy<0?1:-1);
  touchY=null;
 },{passive:true});
  function toggleSound(event){
    event.stopPropagation();
    if(!currentFrame)return;
    wantSound=!wantSound;unmuted=wantSound;
    command(currentFrame,wantSound?'unMute':'mute');
    if(wantSound){command(currentFrame,'setVolume',[100]);command(currentFrame,'playVideo');}
    paintSound();
  };
 // 플레이어 위에는 어떤 클릭·제스처 층도 두지 않는다.
 // 재생·일시 정지는 유튜브 기본 컨트롤이 전담한다.
 // #1845: 로그인 확인이 이 판보다 늦게 끝나면(느린 연결) 아래 activate가 기억한 '내 순간'을 건너뛴 채 전체 순간으로 남았다.
 // 셸이 로그인 확인을 알리면, 범위가 아직 정해지지 않았을 때에만 기억한 범위를 한 번 더 맞춘다.
 // 주소에 범위가 있거나 공유 화면이거나 사용자가 이미 범위를 골랐으면 건드리지 않는다.
 const restoreScopeAfterLogin=()=>{
  if(!panelActive||scopeSettled||!isMember()||String(getShareContext?.()||''))return;
  let addressScope=false;
  try{const query=new URLSearchParams((location.hash||'').split('?').slice(1).join('?'));addressScope=query.has('scope')||query.has('share');}catch{}
  if(!addressScope)applyRemembered();
 };
 try{globalThis.addEventListener?.('lt41:member-synced',()=>setTimeout(restoreScopeAfterLogin,0));}catch{}
 function activate(){
  if(panelActive)return;
  panelActive=true;
  const sharedContext=String(getShareContext?.()||'');
  applyRememberedArtist();
  if(!scopeSettled&&!sharedContext){
   let addressScope=false;
   try{const query=new URLSearchParams((location.hash||'').split('?').slice(1).join('?'));addressScope=query.has('scope')||query.has('share');}catch{}
   if(!addressScope)applyRemembered();
  }
  if(scope!=='tree')scopeShareId=sharedContext||scopeShareId;
  renderScopeChips();
  // #1963: 순간을 받기 전에도 띠 배치를 먼저 정해 첫 그림부터 영상 판을 마지막 자리에 둔다.
  paintBands();
  if(!items.length&&!loading&&!ownerFinished)void load();
  else {render();if(items.length||ownerFinished){const paintedToken=token;onPaint?.(() => paintedToken === token && (!stage.hidden||!ownerEnd.hidden));}}
 }
 function deactivate(){
  panelActive=false;bigView=false;paintBands();
  stillTimer.stop();nextAfterLoad=null;closeOwnerMenu();
  clearTimeout(unavailableTimer);unavailableTimer=0;
  clearFrames();currentFrame=null;
  media.querySelectorAll('.moments-frame').forEach(node=>node.remove());
 }
 panel.addEventListener(OWNER_SCOPE_EVENT,event=>{if(changeOwnerScope(event.detail))event.preventDefault();});
 panel.addEventListener(FOLLOW_SCOPE_EVENT,event=>{if(changeFollowScope(event.detail))event.preventDefault();});
 communityFollows?.onChange(kind=>{
  if(kind==='viewer'){
   if(followScope&&!canFollow())changeFollowScope(false);
   else if(panelActive)renderScopeChips();
  }else if(followScope)reloadHiddenFeed();
 });
 return {activate,deactivate,load,reloadHidden:reloadHiddenFeed,step,isArtistSelected,selectFavoriteArtist,favoriteArtistsChanged,focusScope:()=>scopeTrigger.focus(),setScopeContext,applyScope,applyRemembered,applyArtist,applyRememberedArtist,state:()=>({count:frames.length,id:stage.dataset.ltMomentsId||'',index,loaded:items.length,scope:followScope?'follow':ownerScope?'owner':scope,scopeShareId,owner:ownerScope,following:followScope})};
}
