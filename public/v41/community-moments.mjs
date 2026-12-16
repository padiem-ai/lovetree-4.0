// #1025 1단계: 공개 '세로' 순간을 숏츠처럼 넘겨 보기.
// iframe은 지금 것과 다음 것만 둔다 — 넘긴 것은 DOM에서 제거한다(동시에 살아 있는 iframe ≤ 2).
// 세로 판정은 서버가 화면과 같은 함수(isVerticalMoment)로 해서 내려준다 — 여기서는 새로 만들지 않는다.
import {parseTag} from './tags.mjs';
import {fallbackCardMarkup,setThumbnailCandidates} from './thumb-fallback.mjs';
import {playableMomentVideoId,momentFeedKey,stillMomentPresentation,createStillMomentMixer,createStillMomentTimer,readIncludeStill,rememberIncludeStill,readMomentOrientation,rememberMomentOrientation,orientationNames} from './community-moments-media.mjs';
import {el,treeIcon,soundIcon,bubbleIcon} from './community-moment-dom.mjs';
import {AUTO_NEXT_ERROR_MS,AUTO_NEXT_ERROR_CODES,autoNextEnabled,setAutoNext,readRememberedScope,rememberScope,readRememberedArtist,rememberArtist,artistOfTag,tagOfArtist,hasArtistTag} from './community-moment-preferences.mjs';
import {embedSrc,YT_ORIGIN,command} from './community-moment-player.mjs';
import {WIDE_PREVIEW_COUNT,momentThumbnails,createMomentPreviews} from './community-moment-preview.mjs';
import {createMomentReactions} from './community-moment-reactions.mjs';
import {createMomentDialogs} from './community-moment-dialogs.mjs';
import {attachTextTranslation,translationPending} from './text-translation.mjs';
import {BAND_PX,createMomentLayout} from './community-moment-layout.mjs';
import {bindMomentNavigation,bindMomentInput} from './community-moment-input.mjs';
import {createMomentScopeControl,createMomentOwnerMenu,momentReportErrorText} from './community-moment-menus.mjs';

import {orderTreeMoments} from './community-moments-order.mjs';
import {createMomentTrees} from './community-moment-trees.mjs';
import {createViewerHide} from './community-viewer-hide.mjs';
import {collectPages} from './community-paging.mjs';
import {mountSameMomentAppeal,myPublicShares} from './same-moment-appeal.mjs';
import {t} from './i18n/index.mjs';
import {publicOwnerHandle} from './community-api.mjs';
import {personHash} from './person-route.mjs';
import {visitEntryRoute} from './selection-location.mjs';
import {NO_FOLLOWS} from './community-follows.mjs';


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

export function mountMoments({panel,onOpenShare,onAddToTree,notify,memberLogin,api=null,when=null,historyLayers=null,isMember=()=>false,getShareContext=()=>'',getRegion=()=>'',onScopeChange=null,onPaint=null,requireLogin=null,canHide=isMember,viewerHide=createViewerHide(),onViewerHideChange=null,getFavoriteArtists=()=>[],openFavoriteArtists=null,communityFollows=null,onOpenOwnMoment=null,onStartRecord=null,hasOwnTree=null}){
 const stage=el('div','moments-stage');
 const handleOf=item=>publicOwnerHandle(item?.owner);
 const ownerTextOf=item=>{const handle=handleOf(item);return handle?`@${handle}`:t('explore.unnamedGardener');};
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
 const context=el('section','moments-context');context.id='community-moment-info';context.setAttribute('aria-label',t('explore.momentInfoAria'));
 const overlay=el('div','moments-overlay');
 const treeLine=el('div','moments-tree');
 const cardPosition=el('span','moments-card-position');cardPosition.setAttribute('aria-label',t('explore.momentPositionAria'));cardPosition.hidden=true;
 const owner=el('span','moments-owner');owner.setAttribute('aria-hidden','true');
 const ownerText=el('span','moments-owner-text');
 const titleLine=el('div','moments-title');
 const tagLine=el('div','moments-tags');
 const noteLine=el('button','moments-note');noteLine.type='button';noteLine.setAttribute('aria-label',t('explore.expandNoteAria'));
 noteLine.onclick=()=>{const expanded=noteLine.getAttribute('aria-expanded')==='true';noteLine.setAttribute('aria-expanded',String(!expanded));noteLine.setAttribute('aria-label',expanded?t('explore.expandNoteAria'):t('explore.collapseNoteAria'));};
let soundButton=null;
 const toolbar=el('div','moments-toolbar');toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label',t('explore.momentToolsAria'));
 const infoButton=el('button','moments-info-button',t('explore.infoButtonLabel'));infoButton.type='button';infoButton.setAttribute('aria-label',t('explore.infoOpenAria'));infoButton.setAttribute('aria-expanded','false');
  // #1767: 오른쪽 위 ×는 없앴다 — 트리로 가는 길은 왼쪽 '트리' 단추와 브라우저 뒤로 가기가 이미 맡는다.
  // #1847: 끝나면 다음 순간으로 넘어갈지 같은 순간을 반복할지 고르는 단추. 고른 값은 이 기기에 기억한다(기본 다음).
  const endButton=el('button','moments-end-toggle');endButton.type='button';
  const paintEndButton=()=>{const next=autoNextEnabled();const label=next?t('explore.endNextLabel'):t('explore.endRepeatLabel');endButton.textContent=label;endButton.setAttribute('aria-label',label);endButton.dataset.compactLabel=next?t('explore.endNextCompact'):t('explore.endRepeatCompact');};
  endButton.onclick=()=>{setAutoNext(!autoNextEnabled());paintEndButton();if(current()&&!playableMomentVideoId(current()))stillTimer.start(autoNextEnabled());};
  paintEndButton();
  // #1935 대표 결정: 짧은 화면의 세로 영상에서만 보이는 크게·작게 단추(영상 밖 위쪽 도구 줄). 보이는 글자 대신 선 아이콘, 읽기 이름은 쉬운 말.
  const sizeButton=el('button','moments-size-toggle');sizeButton.type='button';sizeButton.hidden=true;
  toolbar.append(endButton,infoButton,sizeButton);
 overlay.append(treeLine,titleLine,tagLine,noteLine);
 // #2441: 순간 제목 옆 '번역 보기' — 제목 줄은 순간을 넘겨도 재사용되므로 한 번 붙이고 항목마다 bind 로 갱신한다.
 const titleTranslation=attachTextTranslation({api,requireLogin,textNode:titleLine,source:null});
 const progress=el('div','moments-progress');const progressFill=el('span','moments-progress-fill');
 const playerProgress=el('progress','moments-progress-native');playerProgress.max=100;playerProgress.value=0;playerProgress.setAttribute('aria-label',t('explore.progressAria'));
 progress.append(progressFill,playerProgress);
 media.append(poster,posterFallback);
 const stillCountdown=el('span','moments-still-countdown');stillCountdown.hidden=true;stillCountdown.setAttribute('aria-live','off');
 card.append(media,stillCountdown,cardPosition);
 context.append(overlay);
 // #1865: Only the information column contains the overlap count, never the video.
 const sameMomentAppeal=mountSameMomentAppeal({host:context,api:api||undefined});
 const rail=el('div','moments-rail');
 const nav=el('div','moments-nav');
 const up=el('button','moments-step','▲');up.type='button';up.setAttribute('aria-label',t('explore.prevMomentAria'));
 const down=el('button','moments-step','▼');down.type='button';down.setAttribute('aria-label',t('explore.nextMomentAria'));
 nav.append(up,down);
 rail.append(up,down);
 stage.append(context,card,rail);
 const {widePreviews,sidePreviews,previewCount,previousPreview,nextPreview,paintPreviewHeadings,paintPreviewList}=createMomentPreviews(stage,previewCard);
 const momentTrees=createMomentTrees({api,column:previousPreview.column,onOpenShare:item=>{resumePlayback={item:current(),seconds:playbackTime};onOpenShare?.({shareId:item.shareId});},isWide:sidePreviews,viewerHide});
 const treeInfo=el('section','moments-current-tree');treeInfo.hidden=true;context.append(treeInfo);
 let treeInfoTurn=0,treeInfoItem=null;
 function paintCurrentTree(item){
  const turn=++treeInfoTurn;
  if(treeInfoItem!==item||!sidePreviews?.matches||!item?.shareId){
   treeInfo.hidden=true;
   treeInfo.replaceChildren();
   treeInfoItem=item;
  }
  if(!sidePreviews?.matches||!item?.shareId)return;
  void Promise.all([momentTrees.currentTree(item),momentTrees.ownerTrees(item)]).then(([tree,others])=>{
   if(turn!==treeInfoTurn||current()!==item||!sidePreviews?.matches)return;
   if(!tree){treeInfo.hidden=true;treeInfo.replaceChildren();return;}
   const next=el('section','moments-current-tree');
   const heading=el('h3','',t('explore.currentTreeHeading'));
   const link=el('a','moments-current-tree-link',tree.title||tree.subject||t('explore.publicTreeFallback'));
   link.href=visitEntryRoute(tree.shareId);link.onclick=event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();resumePlayback={item,seconds:playbackTime};onOpenShare?.({shareId:tree.shareId});};
   const summary=el('p','',tree.summary||'');summary.hidden=!tree.summary;
   const counts=el('p','',t('explore.currentTreeCounts',{moments:Number(tree.momentCount)||0,hearts:Number(tree.stats?.hearts)||0,comments:Number(tree.stats?.comments)||0,saves:Number(tree.saveCount)||0}));
   const visit=el('a','moments-current-tree-visit',t('explore.currentTreeVisit'));visit.href=link.href;visit.onclick=link.onclick;
   next.append(heading,link,summary,counts,visit);
   if(others.length){
    const group=el('section','moments-owner-trees');group.append(el('h3','',t('explore.otherOwnerTrees')));
    for(const other of others){const a=el('a','',other.title||other.subject||t('explore.publicTreeFallback'));a.href=visitEntryRoute(other.shareId);group.append(a);}
    next.append(group);
   }
   if(treeInfo.isEqualNode(next))return;
   const active=treeInfo.contains(document.activeElement)?document.activeElement:null;
   const href=active?.getAttribute('href'),className=active?.className;
   treeInfo.replaceChildren(...next.childNodes);
   treeInfo.hidden=false;
   if(href){
    const same=[...treeInfo.querySelectorAll('a')].find(a=>a.getAttribute('href')===href&&a.className===className);
    same?.focus({preventScroll:true});
   }
  }).catch(()=>{});
 }
 const PREVIEW_SCROLL_KEY='lt41.momentQueueScroll';
 nextPreview.list.addEventListener('scroll',()=>{try{localStorage.setItem(PREVIEW_SCROLL_KEY,String(nextPreview.list.scrollTop));}catch{}},{passive:true});
 const previewInfo=el('button','moments-preview-info');previewInfo.type='button';previewInfo.setAttribute('aria-controls',context.id);
 nextPreview.heading.append(previewInfo);
 const {setLiked,paintCounts,loadStats,toggleHeart,unsharedNotice,momentStats,attachRailButtons}=createMomentReactions({api,current:()=>current(),notify,memberLogin});
 // #1356: 순간 보기 범위. '이 트리만'은 공유 트리 문맥이 있을 때만, '내 순간'은 로그인했을 때만 보인다.
 let scope='all',scopeShareId='',scopeSettled=false,restoringTree=false,artistSettled=false;
 // #2271: 비율 고르기(전체·세로·가로) — 한 묶음 단추, 자리·폭 고정. 기본 '전체', 고른 값은 이 기기에 기억한다.
 let orientation=readMomentOrientation();
 const orientationControl=el('div','moments-orientation');
 orientationControl.setAttribute('role','group');orientationControl.setAttribute('aria-label',t('explore.orientationAria'));
 const orientationButtons=Object.entries(orientationNames).map(([value,label])=>{
  const button=el('button','moments-orientation-option',label);button.type='button';button.dataset.orientation=value;
  button.setAttribute('aria-pressed','false');
  button.onclick=()=>{if(orientation===value)return;orientation=value;rememberMomentOrientation(value);paintOrientation();resetList();renderScopeChips();void load();};
  return button;
 });
 function paintOrientation(){for(const button of orientationButtons)button.setAttribute('aria-pressed',String(orientation===button.dataset.orientation));}
 paintOrientation();
 orientationControl.append(...orientationButtons);
 let ownerScope='',followScope=false,ownerFinished=false;
 let noFollows=false;
 const canFollow=()=>communityFollows?.isMember()??isMember();
 const railButtons=[
  {kind:'heart',icon:'♡',label:t('explore.railHeart'),action:()=>toggleHeart()},
  {kind:'comments',icon:bubbleIcon(),label:t('explore.comments'),action:()=>{const item=current();if(!item)return;if(!item.shareId){unsharedNotice(t('explore.comments'));return;}openComments();}},
  {kind:'add',openEntry:'add',icon:'＋',label:t('explore.railSave'),action:()=>current()&&openAddDialog(current())},
  // #1918 13번: 공유 안 한 내 순간의 '트리'는 없는 공유 주소 대신 내 트리(그 순간)로 간다.
  // #1443 3단계(11-27 결정 6): 순간에서 들어가는 방문은 트리 보기 — 그 순간까지 길이 켜진다. 돌아오면 보던 순간·재생 위치로.
  {openEntry:'tree',icon:treeIcon(),label:t('explore.tabTrees'),action:()=>{const item=current();if(!item)return;if(item.shareId){resumePlayback={item,seconds:playbackTime};onOpenShare?.({shareId:item.shareId,view:'tree',momentId:item.id});return;}if(!onOpenOwnMoment?.(item))notify?.(t('explore.unsharedMineMoment'));}},
  {icon:'↗',label:t('shell.share'),action:()=>current()&&copyShare(current())}
 ];
 const {commentsButton,addButton}=attachRailButtons(railButtons,rail);
  soundButton=el('button','moments-rail-button is-sound');soundButton.type='button';
  const soundStart=soundIcon(true);soundStart.setAttribute('class','moments-rail-svg');
  soundButton.append(soundStart,el('span','moments-rail-label',t('explore.soundOnLabel')));
  soundButton.setAttribute('aria-label',t('explore.soundOnLabel'));soundButton.onclick=toggleSound;
  rail.prepend(soundButton);
 rail.append(up,down);
 const {scopeChips,scopeTrigger,scopeMenu,scopeSummary,scopeReset,treePicker,treePickerSearch,treePickerOptions}=createMomentScopeControl();
 scopeChips.prepend(orientationControl);
 // #2271: 좁은 화면(≤780)에서는 범위 메뉴(☰) 안으로 옮긴다 — 사진·글 보기 토글과 같은 자리다.
 const orientationHeading=el('p','moments-scope-heading',t('explore.orientationHeading'));
 const placeOrientation=()=>{try{
  // phoneLayout은 아래(282행 근처)에서 선언된다 — 여기서는 같은 조건을 직접 본다(TDZ 피하기).
  if(globalThis.matchMedia?.('(max-width:780px)')?.matches){
   if(orientationControl.parentElement!==scopeMenu)scopeMenu.append(orientationHeading,orientationControl);
  }else if(orientationControl.parentElement!==scopeChips){
   scopeChips.prepend(orientationControl);
   orientationHeading.remove();
  }
 }catch{}};
 placeOrientation();
 // phoneLayout은 아래에서 선언된다(TDZ) — 같은 조건의 미디어쿼리를 여기서 직접 만들어 듣는다.
 globalThis.matchMedia?.('(max-width:780px)')?.addEventListener?.('change',placeOrientation);
 const cardTree=el('button','moments-card-tree');cardTree.type='button';cardTree.setAttribute('aria-label',t('explore.treeOwnerAria'));
 card.append(cardTree);
 const {ownerMenu,ownerPage,ownerVisit,ownerOnly,ownerMoments,followButton,followNotice,hideTree,hideMoment,hideOwner,reportMoment,reportForm,reportInput,reportSelect}=createMomentOwnerMenu();
 let ownerMenuOpener=null;
 function closeOwnerMenu(restoreFocus=false){
  ownerMenu.hidden=true;
  reportForm.hidden=true;reportInput.value='';reportInput.required=false;if(reportSelect)reportSelect.value='';
  ownerMenuOpener?.setAttribute('aria-expanded','false');
  if(restoreFocus)ownerMenuOpener?.focus();
  ownerMenuOpener=null;
 }
 // #2351 2단계: 남의 순간 신고 — 로그인 안내·접수 알림은 트리 신고와 같은 길을 탄다.
 reportMoment.onclick=()=>{
  const item=current();
  if(!item||!item.shareId||!item.id)return;
  if(!isMember()){requireLogin?.({force:true,host:ownerMenu});return;}
  reportForm.hidden=false;reportSelect?.focus();
 };
 // #2351 묶음 C: '기타'만 설명 필수 — 고르기 바꾸면 설명 칸 필수 표시를 맞춘다.
 reportSelect?.addEventListener('change',()=>{reportInput.required=reportSelect.value==='other';});
 reportForm.onsubmit=async event=>{
  event.preventDefault();
  const item=current();
  if(!item||!item.shareId||!item.id||!api||typeof api.reportMoment!=='function')return;
  if(!isMember()){requireLogin?.({force:true,host:ownerMenu});return;}
  const code=reportSelect?.value||'';
  const detail=reportInput.value.trim();
  if(!code){reportSelect?.focus();return;}
  if(code==='other'&&!detail){reportInput.required=true;reportInput.focus();notify?.(t('report.otherRequired'));return;}
  const answer=await api.reportMoment(item.shareId,item.id,{code,detail});
  if(answer.code==='login_required')return;
  notify?.(answer.ok?t('explore.reportReceived'):momentReportErrorText(answer.code,detail));
  if(answer.ok){reportInput.value='';closeOwnerMenu();}
 };
 ownerMenu.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeOwnerMenu(true);}
 });
 const emptyRetry=el('button','moments-empty-retry',t('state.retry'));emptyRetry.type='button';emptyRetry.hidden=true;
 emptyRetry.onclick=()=>{empty.hidden=true;emptyRetry.hidden=true;void load();};

 const empty=el('p','moments-empty',t('explore.emptyMomentsPortrait'));
 empty.hidden=true;
 // #2440 2단계: 고른 지역 순간이 적을 때 전 세계로 잇는다는 안내(한 번만, 목록을 다시 받으면 감춘다).
 const regionNotice=el('div','moments-region-notice');regionNotice.hidden=true;regionNotice.setAttribute('role','status');
 let regionFewNoticed=false,regionNoticeText='';
 function paintRegionNotice(){regionNotice.hidden=!regionFewNoticed;if(regionFewNoticed)regionNotice.textContent=regionNoticeText||t('discover.fewMoments');}
 // 이야기 끝 화면: 첫·마지막 순간 작은 그림, 이름, 본 순간 수, 다시 보기·돌아가기·담기. 안내 문장 p는 하나만 둔다(시험이 읽는다).
 const ownerEnd=el('div','moments-owner-end');ownerEnd.hidden=true;
 const endPics=el('div','moments-end-pics');
 const endEyebrow=el('div','moments-end-eyebrow',t('explore.endTitle'));
 const endTitle=el('div','moments-end-title');
 const ownerEndNote=el('p');ownerEndNote.setAttribute('role','status');
 const endCount=el('div','moments-end-count');
 const endActions=el('div','moments-end-actions');
 const endRestart=el('button','moments-end-restart',t('explore.endRestartLabel'));endRestart.type='button';
 const ownerReturn=el('button','moments-owner-return',t('explore.ownerReturnAll'));ownerReturn.type='button';
 const endTree=el('a','moments-end-tree',t('explore.endSaveTree'));endTree.hidden=true;
 ownerReturn.onclick=()=>{if(followScope)changeFollowScope(false);else if(!ownerScope&&scope==='tree'){treeTitle='';treeOwner='';scopeShareId='';chooseScope('all');}else changeOwnerScope('');};
 endActions.append(endRestart,ownerReturn);
 ownerEnd.append(endPics,endEyebrow,endTitle,ownerEndNote,endCount,endActions,endTree);

 panel.closest?.('dialog')?.querySelector('.community-top-row')?.append(toolbar);
 panel.closest?.('dialog')?.querySelector('.community-top-row')?.append(scopeChips);
 panel.append(treePicker,stage,regionNotice,empty,emptyRetry,ownerEnd);stage.append(ownerMenu);

 let pendingAdvance=false;
 const {addDialog,commentsDialog,openAddDialog,openComments,closeComments,copyShare}=createMomentDialogs({panel,historyLayers,isMember,requireLogin,notify,memberLogin,hasOwnTree,onStartRecord,onAddToTree,onOpenShare,addButton,commentsButton,current:()=>current(),api,when,handleOf,momentStats,paintCounts,resumeAfterComments});

 let items=[],index=0,loading=false,token=0,frames=[],seen=new Set(),unmuted=false,wantSound=false,activeTag='';
 let panelActive=false,playbackTime=null,resumePlayback=null,ownerReturnFeed=null,treeRefreshTimer=null;
 function refreshPublicTrees(){if(!panelActive||!sidePreviews?.matches||!current())return;momentTrees.invalidate();paintPreviews();paintCurrentTree(current());}
 globalThis.addEventListener?.('focus',refreshPublicTrees);
 const viewed=new Set();
 let previewHasMore=false,previewCurrentKey='';
 let includeStill=readIncludeStill();
 let stillMixer=createStillMomentMixer();
 const stillTimer=createStillMomentTimer({
  paint:({mode,seconds})=>{stillCountdown.hidden=mode==='hidden';stillCountdown.dataset.mode=mode;stillCountdown.textContent=mode==='repeat'?t('explore.stillRepeat'):mode==='paused'?t('explore.stillPaused',{seconds}):t('explore.stillNext',{seconds});},
  // #2614: 번역이 진행 중이면 사진 순간의 자동 넘김 타이머도 멈춘다(남은 시간은 그대로 둔다).
  canRun:()=>!panel.hidden&&panel.closest?.('dialog')?.open&&!document.hidden&&commentsDialog.hidden&&!translationPending()&&!!current()&&!playableMomentVideoId(current())&&autoNextEnabled(),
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
 // 다음 재생을 위해 준비한 영상은 빼고 현재 칸과 화면에 나타난 옆 카드만 읽는다.
 panel.assistView=visible=>{
  const item=current(),cards=[];
  if(item&&visible(stage)){
   const tags=visible(tagLine)?(item.keywords||[]).slice(0,4).map(raw=>parseTag(raw)?.value||raw):[];
   cards.push({type:'moment',shareId:item.shareId,momentId:item.id,title:item.title,tags,selected:true});
   for(const el of panel.querySelectorAll('.moments-preview-card')){
    if(visible(el.querySelector('.moments-preview-title'))&&el.assistMoment)cards.push(el.assistMoment);
   }
  }
  return {screen:'explore',view:'moments',cards,needsShares:scope==='mine'&&!ownerScope&&!followScope,
   loading:!panelActive||(!item&&(loading||empty.hidden)),
   failed:!item&&!emptyRetry.hidden,selection:[item?.shareId,item?.id],filters:[orientation],
   filterKey:[scope,scopeShareId,ownerScope,followScope,activeTag,getRegion(),includeStill]};
 };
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
  const title=item.title||t('explore.untitledMoment'),treeTitle=item.treeTitle||t('explore.tabTrees');
  const button=el('button','moments-preview-card');button.type='button';button.dataset.momentKey=momentFeedKey(item);
  button.assistMoment={type:'moment',shareId:item.shareId,momentId:item.id,title:item.title};
  const side=!!sidePreviews?.matches;
  if(side)button.setAttribute('aria-label',t('explore.viewThisMomentAria',{title,tree:treeTitle}));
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
 function paintPreviews(){
  if(!widePreviews?.matches||!current())return;
  paintPreviewHeadings();
  if(sidePreviews?.matches)momentTrees.paint(current());
  else{
   const previous=items.slice(0,index).filter(item=>viewed.has(item)).slice(-WIDE_PREVIEW_COUNT).reverse();
   paintPreviewList(previousPreview.list,previous,t('explore.noPrevMoment'),up);
  }
  const rows=sidePreviews?.matches?[...items.slice(index),...items.slice(0,index)]:items.slice(index+1,index+1+previewCount());
  paintPreviewList(nextPreview.list,rows,previewHasMore?'':t('explore.noNextMoment'),down);
  if(sidePreviews?.matches){
   const key=momentFeedKey(current());
   if(key!==previewCurrentKey){
    if(!previewCurrentKey){try{nextPreview.list.scrollTop=Number(localStorage.getItem(PREVIEW_SCROLL_KEY))||0;}catch{nextPreview.list.scrollTop=0;}}
    else nextPreview.list.scrollTop=0;
    previewCurrentKey=key;
   }
   nextPreview.note.textContent=(index+1)+' / '+(scope==='tree'&&treeMomentTotal?treeMomentTotal:items.length);
   [...nextPreview.list.querySelectorAll('.moments-preview-card')].forEach((button,i)=>{
    const isNext=i===1&&index+1<items.length;
    button.classList.toggle('is-current',i===0);button.classList.toggle('is-next',isNext);
    let badge=button.querySelector('.moments-preview-badge');
    if(i===0||isNext){if(!badge){badge=el('span','moments-preview-badge');button.append(badge);}badge.textContent=i===0?t('explore.queueNow'):t('explore.queueNext');}
    else badge?.remove();
   });
  }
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
 sidePreviews?.addEventListener?.('change',()=>{momentTrees.reset();previousPreview.list.replaceChildren();nextPreview.list.replaceChildren();paintPreviews();paintCurrentTree(current());fillPreviews();});
 const INFO_KEY='lt41.momentInfoOpen';
 let infoOpen=false;try{infoOpen=localStorage.getItem(INFO_KEY)==='1';}catch{}
 function paintInfo(){
   stage.classList.toggle('moments-info-open',infoOpen);
   if(typeof paintBands==='function')paintBands();
   for(const button of [infoButton,previewInfo]){
    button.setAttribute('aria-expanded',String(infoOpen));
    button.setAttribute('aria-label',infoOpen?t('explore.infoCloseAria'):t('explore.infoOpenAria'));
    button.textContent=infoOpen?t('explore.infoCloseLabel'):t('explore.infoButtonLabel');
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
 const phoneLayout=globalThis.matchMedia?.('(max-width:780px)');
 // #1935 대표 결정(짧은 화면): 세로 영상 아래·위 띠에 단추 한 줄(52px)도 들어가지 않으면 평소에는 작게 — 영상을 모자란 만큼만 줄여
 // 단추 줄(알약을 맨 앞에 합친 한 줄)을 영상 밖 아래에 둔다. 크게 — 영상을 원래 최대 크기로 두고 단추 줄·알약은 숨긴다.
 // 어느 쪽도 영상 위에 아무것도 올리지 않는다(예전 배치로 가는 길은 없앴다). 바꿀 때 재생기 틀의 크기만 바뀌고 재생기는 다시 부르지 않는다.
 // 크게는 넘기기·자동 다음 사이에 유지하고, 순간 보기를 나가면(deactivate) 작게로 돌아간다.
 let bigView=false;
 // 재생기를 처음 부를 때 그 순간이 짧은 화면의 세로 영상인지 본다 — 그때만 유튜브 전체 화면 단추를 끈다.
 function shortPortrait(item){
  if(!phoneLayout?.matches||infoOpen||!item||!playableMomentVideoId(item)||item.vertical===false||item.isVertical===false)return false;
  const width=stage.clientWidth-16,height=stage.clientHeight;
  return width>0&&height>0&&height-Math.min(height,width*16/9)<BAND_PX-0.5;
 }
 const {portraitVideo,frameAspect,paintBands}=createMomentLayout({current,media,stage,posterFallback,poster,sizeButton,cardTree,rail,card,stillCountdown,bandMode});
 sizeButton.onclick=()=>{bigView=!bigView;closeOwnerMenu();paintBands();};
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
 if(typeof ResizeObserver==='function')new ResizeObserver(()=>paintBands()).observe(stage);
 poster.addEventListener('load',()=>paintBands());
 phoneLayout?.addEventListener?.('change',()=>paintBands());
 paintInfo();
 function paintSound(){
   if(!soundButton)return;
   soundButton.hidden=stage.dataset.ltMomentUnavailable==='1'||!!current()&&!playableMomentVideoId(current());
   soundButton.replaceChildren();
   const icon=soundIcon(!unmuted);icon.setAttribute('class','moments-rail-svg');
   soundButton.append(icon,el('span','moments-rail-label',unmuted?t('explore.soundOffLabel'):t('explore.soundOnLabel')));
   soundButton.setAttribute('aria-label',unmuted?t('explore.soundOffLabel'):t('explore.soundOnLabel'));
   soundButton.classList.toggle('is-muted',!unmuted);
   stage.dataset.ltMomentsMuted=String(!unmuted);
 }
 // #1441: 순간 범위는 칩 줄이 아닌 상단의 단일 선택 메뉴에 둔다.
 let publicTreeChoices=[],treeMomentOrder=[],treeMomentTotal=0,treeTitle='',treeOwner='';
 const scopeNames={all:t('explore.scopeAllMoments'),mine:t('explore.scopeMine'),tree:t('explore.scopeTreeOnly')};
 function closeScope(){scopeMenu.hidden=true;scopeTrigger.setAttribute('aria-expanded','false');}
 function renderScopeChips(){
  // #2271: 트리 범위에서는 범위 단추에 트리 이름만(긴 이름은 말줄임) — '보는 범위:'와 요약 줄의 같은 말 두 번을 치운다.
  scopeTrigger.classList.toggle('is-tree',scope==='tree'&&!followScope);
  const scopeLabel=scope==='tree'&&!followScope
   ?(treeTitle||t('explore.oneTree'))+(artistOfTag(activeTag)?' · '+artistOfTag(activeTag):'')
   :t('explore.scopeLabel',{name:(followScope?t('person.follow'):scopeNames[scope])+(artistOfTag(activeTag)?' · '+artistOfTag(activeTag):'')});
  scopeTrigger.textContent=scopeLabel+' ▾';
  scopeTrigger.dataset.compactLabel=t('explore.scopeShort');
  scopeTrigger.setAttribute('aria-label',scopeLabel);
  scopeTrigger.title=scopeLabel;
  scopeMenu.replaceChildren(...[['all',scopeNames.all],['mine',scopeNames.mine],['tree',scopeNames.tree],['follow',t('person.follow')]].map(([value,label])=>{
   const button=el('button','moments-scope-chip',label);button.type='button';button.dataset.scope=value;
   const active=(followScope?'follow':scope)===value;
   button.setAttribute('aria-pressed',String(active));
   button.classList.toggle('is-active',active);
   if(value==='mine'&&!isMember())button.hidden=true;
   if(value==='follow'&&!canFollow())button.hidden=true;
   button.onclick=()=>{closeScope();if(value==='follow'){setMomentFollowScope();return;}if(value==='tree'){void openTreePicker();return;}chooseScope(value);};
   return button;
  }),...artistMenuParts());
  const stillToggle=el('button','moments-still-toggle',includeStill?t('explore.stillToggleOn'):t('explore.stillToggleOff'));stillToggle.type='button';
  stillToggle.setAttribute('aria-pressed',String(includeStill));stillToggle.classList.toggle('is-active',includeStill);
  stillToggle.onclick=()=>{includeStill=!includeStill;rememberIncludeStill(includeStill);closeScope();resetList();renderScopeChips();void load();};scopeMenu.append(stillToggle);
  if(viewerHide.count()){
   const clear=el('button','moments-scope-chip moments-hide-clear',t('explore.hiddenRestore',{count:viewerHide.count()}));clear.type='button';
   clear.onclick=()=>{closeScope();viewerHide.clear();onViewerHideChange?.();reloadHiddenFeed();};scopeMenu.append(clear);
  }
  // #2271: 요약 줄('… 트리 · @… · 0/3')은 범위 단추와 같은 말이라 치운다. ×(scopeReset)은 그대로다.
  scopeSummary.hidden=true;scopeSummary.textContent='';
  scopeReset.hidden=scope!=='tree'||followScope;
 }
  // 목록을 처음부터 다시 받는다(범위·가수가 바뀔 때). 지나던 요청은 토큰이 달라 버려진다.
  function resetList(){
   token+=1;loading=false;nextAfterLoad=null;items=[];seen=new Set();index=0;treeMomentOrder=[];treeMomentTotal=0;stillMixer.reset();stillTimer.stop();
   ownerFinished=false;noFollows=false;ownerEnd.hidden=true;closeOwnerMenu();
   regionFewNoticed=false;regionNoticeText='';paintRegionNotice();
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
   list.append(artistChip('',t('shelf.filterAll')),...names.map(name=>artistChip(name,name)));
   if(openFavoriteArtists){
    const add=el('button','moments-artist-chip',t('explore.artistMore'));add.type='button';
    add.onclick=()=>{closeScope();openFavoriteArtists();};
    list.append(add);
   }
   return [el('p','moments-scope-heading',t('explore.artistAllHeading')),list];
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
  treePicker.hidden=false;treePickerOptions.replaceChildren(el('p','community-muted',t('explore.treesLoading')));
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
    const meta=[publicName,item.momentCount!=null&&Number.isFinite(count)?t('explore.momentCountBadge',{count}):''].filter(Boolean).join(' · ');
   const button=el('button','moments-tree-picker-option');
   button.type='button';button.dataset.shareId=item.shareId;
   const thumbnail=String(item.cover?.thumbnailUrl||'').trim();
   if(thumbnail){const img=el('img','moments-tree-thumb');img.alt='';img.loading='lazy';img.src=thumbnail;img.onerror=()=>img.remove();button.append(img);}
   const copy=el('span','moments-tree-pick-copy');
   copy.append(el('span','moments-tree-pick-name',item.title||item.subject||t('explore.previewEyebrow')));
   if(meta)copy.append(el('span','moments-tree-pick-meta',meta));
   button.append(copy);
   button.onclick=()=>{treeTitle=item.title||item.subject||t('explore.tabTrees');treeOwner=publicName;treePicker.hidden=true;setScopeContext(item.shareId);chooseScope('tree');};return button;
  }).concat(choices.length?[]:[el('p','community-muted',t('explore.pickTreeEmpty')) ])));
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
  frame.title=item.title||t('explore.frameDefaultTitle');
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
  notify?.(kind==='owner'?t('explore.personHidden'):t('explore.hiddenToast'),{hold:true,action:{label:t('explore.undoAction'),run:()=>{if(undo()){onViewerHideChange?.();reloadHiddenFeed();}}}});
  if(kind==='owner'){if(ownerScope){changeOwnerScope('');return;}reloadHiddenFeed();return;}
  if(kind==='tree'&&!ownerScope&&!followScope&&scope==='tree'){chooseScope('all');return;}
  const viewingScope=followScope?'follow':ownerScope?'owner':scope;
  const prior=items.slice(0,index);
  index=prior.filter(row=>!viewerHide.hidesMoment(row,viewingScope)).length;
  items=items.filter(row=>!viewerHide.hidesMoment(row,viewingScope));
  render();
  if(!current()&&!loading)void load();
 }
 // 끝 화면의 작은 그림 한 칸. 그림이 끝내 안 뜨면 칸만 남긴다(깨진 그림 아이콘을 보이지 않는다).
 function endPic(item,caption){
  const figure=el('figure','moments-end-pic'),art=el('div','moments-end-art');
  const img=el('img','moments-end-img');img.alt=item.title||caption;img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';
  const videoId=playableMomentVideoId(item);
  setThumbnailCandidates(img,momentThumbnails(item,videoId),{video:!!videoId,vertical:item.vertical!==false,onResult:({status})=>{figure.classList.toggle('is-empty',status==='fallback');}});
  art.append(img);figure.append(art,el('figcaption','moments-end-caption',caption));
  return figure;
 }
 let endTurn=0;
 // 세 번째 단추: 남의 트리는 '이 트리 담기'(방문 화면의 '트리째 담기'로 간다), 내 공개 트리는 '내 트리에서 열기'.
 function paintEndTree(item){
  const turn=++endTurn;
  endTree.hidden=!item||!item.shareId;
  if(endTree.hidden)return;
  endTree.textContent=t('explore.endSaveTree');
  endTree.href=visitEntryRoute(item.shareId);
  endTree.onclick=null;
  if(!isMember())return;
  void myPublicShares(globalThis.window,api||undefined).then(trees=>{
   if(turn!==endTurn||ownerEnd.hidden||![...trees.values()].includes(String(item.shareId)))return;
   endTree.textContent=t('explore.endOpenMine');
   endTree.onclick=event=>{
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    if(onOpenOwnMoment?.(item))event.preventDefault();
   };
  },()=>{});
 }
 function paintEnd(){
  const count=items.length,tree=!ownerScope&&!followScope&&scope==='tree';
  endPics.replaceChildren(...(count>1?[endPic(items[0],t('board.firstMoment')),endPic(items[count-1],t('explore.lastMoment'))]:count?[endPic(items[0],t('explore.onlyMoment'))]:[]));
  endPics.hidden=!count;
  endTitle.textContent=followScope?t('explore.followPeople'):ownerScope?'@'+ownerScope:(treeTitle||items[0]?.treeTitle||'');
  endTitle.hidden=!endTitle.textContent;
  endCount.textContent=count?t('explore.endWatchedCount',{count}):'';endCount.hidden=!count;
  endRestart.hidden=!count;
  paintEndTree(tree&&count?items[0]:null);
 }
 endRestart.onclick=()=>{
  if(!items.length)return;
  ownerFinished=false;ownerEnd.hidden=true;nextAfterLoad=null;index=0;
  render();
 };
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
    ? (items.length?t('explore.followAllSeen'):noFollows?t('explore.noFollows'):t('explore.emptyFollowMoments'))
    : (!ownerScope&&scope==='tree'
      ? (items.length?t('explore.treeAllSeen'):t('explore.treeEmptyMoments'))
      : (items.length?t('explore.ownerAllSeen'):t('explore.ownerEmptyMoments')));
   paintEnd();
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
  const treeOwnerButton=el('button','moments-tree-owner');treeOwnerButton.type='button';treeOwnerButton.classList.toggle('has-handle',!!handle);treeOwnerButton.setAttribute('aria-label',t('explore.ownerIdAria'));
  const ownerIcon=treeIcon();ownerIcon.setAttribute('class','moments-owner-tree-icon');
  treeOwnerButton.append(ownerIcon,document.createTextNode(displayOwner));
  treeLine.append(owner,treeOwnerButton);
  if(item.aiTester)treeLine.append(el('span','moments-ai',t('explore.aiMemberBadge')));
  const treeName=el('button','moments-tree-name',item.treeTitle||t('explore.tabTrees'));treeName.type='button';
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
    // #2351 2단계: 신고는 남의 공개 순간에만 보인다(내 순간·공유 없는 순간에는 없음).
    const mineViewing=(followScope?'follow':ownerScope?'owner':scope)==='mine';
    reportMoment.hidden=!item.shareId||!item.id||mineViewing;
    reportForm.hidden=true;
    if(!signedIn&&(item.shareId||item.id||handle))requireLogin?.({force:true,host:ownerMenu});
    communityFollows?.bind(followButton,handle,{label:t('explore.followPerson'),followingLabel:t('explore.unfollowPerson'),notice:followNotice});
   };
  }
  cardTree.textContent=displayOwner+' · '+(item.treeTitle||t('explore.tabTrees'));
  ownerOnly.onclick=()=>{if(!item.shareId)return;closeOwnerMenu();treeTitle=item.treeTitle||t('explore.tabTrees');treeOwner=displayOwner;setScopeContext(item.shareId);chooseScope('tree');};
  ownerVisit.hidden=!item.shareId;
  if(item.shareId)ownerVisit.href=visitEntryRoute(item.shareId,{view:'tree',momentId:item.id});else ownerVisit.removeAttribute('href');
  ownerVisit.onclick=event=>{
   if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   resumePlayback={item,seconds:playbackTime};
   closeOwnerMenu();
  };
  ownerMoments.hidden=ownerPage.hidden=!handle;
  if(handle){ownerPage.href=personHash(handle);ownerPage.textContent=t('explore.ownerPage',{handle});}else{ownerPage.removeAttribute('href');ownerPage.textContent='';}
  // 사람 페이지에 갔다가 뒤로 오면 보던 순간·재생 위치로 돌아온다.
  // #2504: 예전의 '이 사람의 다른 트리'(둘러보기 주인 걸러보기)는 사람 페이지가 그 사람의 공개 트리 전부를 보여 주므로 이 줄 하나로 합쳤다 — 같은 곳으로 가는 줄이 둘이었다.
  ownerPage.onclick=event=>{
   if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   resumePlayback={item,seconds:playbackTime};
   closeOwnerMenu();
  };
  ownerMoments.disabled=handle===ownerScope;
  ownerMoments.onclick=()=>{
   if(!ownerScope){
    ownerReturnFeed={scope,following:followScope,shareId:scopeShareId,tag:activeTag,includeStill,items,seen:new Set(seen),mixer:stillMixer,treeMomentOrder,treeMomentTotal,viewed:new Set(viewed),previewHasMore,playback:{item,seconds:playbackTime}};
    stillMixer=createStillMomentMixer();
   }
   closeOwnerMenu();
   setMomentOwnerScope(handle);
  };
  // #2277: 범위 요약 줄이 숨자 사라진 현재/전체 숫자는 영상 위쪽에 짧게 보인다. 다른 범위에서는 숨긴다.
  const treeTotal=scope==='tree'&&!followScope?(treeMomentTotal||items.length):0;
  cardPosition.hidden=!treeTotal;
  cardPosition.textContent=treeTotal?(items.length?index+1:0)+'/'+treeTotal:'';
  treeLine.append(treeName);
  titleLine.textContent=item.title||'';
  titleTranslation?.bind({kind:'moment_title',id:item.id,shareId:item.shareId,text:item.title||''});
  // 꼬리표는 '가수:아이유' 같은 머리말을 뺀 값만 — 기존 parseTag 한 벌을 그대로 쓴다.
  tagLine.textContent=(item.keywords||[]).slice(0,4).map(raw=>parseTag(raw)?.value||raw).filter(Boolean).join(' · ');
  noteLine.textContent=item.note||'';
  noteLine.setAttribute('aria-expanded','false');noteLine.setAttribute('aria-label',t('explore.expandNoteAria'));
  noteLine.hidden=!item.note;
  showSameMoment(item);paintCurrentTree(item);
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
     // #2440 ③: 랜덤 순간도 고른 지역의 트리 안에서만 뽑는다(내 순간·이 트리·주인 보기는 지역을 적용하지 않는다).
     const regionParam=(viewingScope==='all'||viewingScope==='follow')&&!regionFewNoticed?String(getRegion()||''):'';
     const answer=viewingScope==='mine'
      ? await api.myMoments({exclude,limit:12,orientation})
      : await api.publicMoments({shareId:viewingScope==='tree'?scopeShareId:'',owner:viewingScope==='owner'?ownerScope:'',scope:viewingScope==='follow'?'follow':'',exclude,tag:activeTag,limit:12,orientation,region:regionParam});
     // #2440 ④: 지역 순간이 적거나 내 나라가 없으면 안내를 남기고 전 세계로 이어 받는다.
     if(regionParam&&(answer?.regionFew===true||answer?.needsCountry===true)){
      regionFewNoticed=true;
      regionNoticeText=answer.needsCountry===true&&answer.regionFew!==true?t('discover.pickCountry'):t('discover.fewMoments');
      paintRegionNotice();
     }
     if(id!==token)return;
     if(!answer?.ok){if(restoringTree&&viewingScope==='tree'&&answer?.status===404){fallBackFromRememberedTree();return;}throw new Error('moments_load_failed');}
     const page=Array.isArray(answer.items)?answer.items:[];
     const unseen=[];
     // #2627: 트리 범위에서는 같은 영상이어도 순간마다 한 장면이라 순간 아이디로 본다(서버와 같은 키). 나머지 범위는 영상 기준 그대로.
     for(const item of page){const key=viewingScope==='tree'?String(item?.id||'').trim():momentFeedKey(item);if(!key||seen.has(key))continue;seen.add(key);unseen.push(item);}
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
       treeTitle=shared.tree.title||shared.tree.subject||treeTitle||t('explore.tabTrees');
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
     // #2440 ④: 방금 지역을 벗겼고 아직 보여 줄 순간이 없으면 전 세계 묶음을 한 번 더 받아 잇는다.
     if(!available.length&&regionParam&&regionFewNoticed&&!items.length)continue;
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
     if(activeTag&&!items.length&&!matched){empty.hidden=false;empty.textContent=t('explore.emptyArtistMoments',{artist:artistOfTag(activeTag)});stage.hidden=true;renderScopeChips();return;}
     empty.textContent=viewerHide.count()?t('explore.emptyMomentsHidden'):orientation==='landscape'?t('explore.emptyMomentsLandscape'):orientation==='portrait'?t('explore.emptyMomentsPortrait'):t('explore.emptyMomentsAll');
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
      if((viewingScope==='owner'||viewingScope==='follow'||viewingScope==='tree')&&at===index){ownerFinished=true;render();}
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
    if(id===token&&!current()){empty.hidden=false;empty.textContent=viewingScope==='mine'?t('explore.momentsLoadFailedMine'):viewingScope==='tree'?t('explore.momentsLoadFailedTree'):t('explore.momentsLoadFailedDefault');emptyRetry.hidden=false;stage.hidden=true;}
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
  // #2614: 번역 요청이 진행 중이면 넘기지 않고 기억했다가 번역이 끝나면(실패 포함) 이어서 넘긴다.
  function advanceAfterEnd(){
   if(!commentsDialog.hidden){pendingAdvance=true;return;}
   if(translationPending()){pendingAdvance=true;scheduleTranslationResume();return;}
   step(1);
  }
  let translationResumeTimer=null;
  function scheduleTranslationResume(){
   if(translationResumeTimer)return;
   const tick=()=>{
    translationResumeTimer=null;
    if(!pendingAdvance)return;
    if(translationPending()){scheduleTranslationResume();return;}
    if(!commentsDialog.hidden)return; // 댓글 창을 닫을 때 resumeAfterComments가 잇는다
    pendingAdvance=false;
    if(autoNextEnabled())step(1);
   };
   translationResumeTimer=setTimeout(tick,400);
  }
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
 bindMomentNavigation({up,down,stage,step});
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
 bindMomentInput({panel,commentsDialog,addDialog,stage,toolbar,step});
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
  treeRefreshTimer=setInterval(refreshPublicTrees,30000);
  // Node 하네스에서는 창 닫기 없이 전역 객체를 되돌리는 시험이 있어, 갱신 타이머가 시험 종료를 붙잡지 않게 한다.
  // 브라우저 timer id는 숫자라 unref가 없고, 닫기·탭 이동의 deactivate에서는 어느 환경이나 clearInterval로 끈다.
  treeRefreshTimer?.unref?.();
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
  panelActive=false;clearInterval(treeRefreshTimer);treeRefreshTimer=null;bigView=false;paintBands();
  stillTimer.stop();nextAfterLoad=null;closeOwnerMenu();
  clearTimeout(translationResumeTimer);translationResumeTimer=null;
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
 return {activate,deactivate,load,reloadHidden:reloadHiddenFeed,reloadRegion:()=>{regionFewNoticed=false;regionNoticeText='';paintRegionNotice();resetList();if(panelActive)void load();},step,isArtistSelected,selectFavoriteArtist,favoriteArtistsChanged,focusScope:()=>scopeTrigger.focus(),setScopeContext,applyScope,applyRemembered,applyArtist,applyRememberedArtist,state:()=>({count:frames.length,id:stage.dataset.ltMomentsId||'',index,loaded:items.length,scope:followScope?'follow':ownerScope?'owner':scope,scopeShareId,owner:ownerScope,following:followScope})};
}
