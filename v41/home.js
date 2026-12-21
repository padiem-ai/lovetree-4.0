import {createHomeHistory} from './home-history.mjs';
import {openDialog,closeDialog,isDialogBackdrop} from '../public/v41/dialog-host.mjs';
import { MSG, isShellMessage } from '../public/v41/frame-messages.mjs';
// #586: 첫 화면 문서는 src/styles.css 를 읽지 않는다(vite가 styles-*.css link를 주입해 궤도 그림자의
// 스타일 재계산이 프레임당 수십 ms가 걸렸다). 그림자가 쓰는 --ui 토큰은 v41/home.html 의 style에 둔다.
import {mountOrbit,ORBIT_EXAMPLE} from '../src/views/orbit.js';
import {homeCardsPlan,readHomeCardsMode} from './home-cards.js';
import {HOME_ORBIT_LIMIT, ltDateStyle, dateStyleOf, shouldReloadForDateStyle, shouldAutoLoadHomeYoutube} from './home-moments.js';
import {fetchPopularCards} from './home-popular.js';
import {createHomeActions} from './home-actions.js';
import {registerHomeViews,createHomeView,homeViewContext,homeViewActions} from './home-views.mjs';
import {homePresentation} from './home-presentation.js';
import {readHomeTitleHint} from '../public/v41/home-title-state.mjs';
// #2504: 같은 노래 다른 무대 카드의 '{아이디} 님'은 사람 페이지(#u/아이디)로 간다.
import {personHash} from '../public/v41/person-route.mjs';
// #2135: 숫자 이름은 다른 화면과 같은 낱말(모아둔 순간)을 쓴다.
import { INBOX_LABEL, inboxCountLabel } from '../public/v41/inbox-model.mjs';
import {applyHomeCenter} from './home-center.js';
import {mountHomeFirstGuide} from './home-first-guide.js';
import {mountFirstTreeGuide, ownFirstTreeGuideState} from './home-first-tree-guide.js';
import {DISCOVER_MIN_MOMENTS} from '../public/v41/first-tree-guide.mjs';
import {readTheme,writeTheme,appliedTheme,applyThemeAttribute,paintPolicyLinks} from '../public/v41/header-state.mjs';
import {readTitleDisplay, titleDisplayOf, shouldReloadForTitleDisplay, formatDisplayDate, titleView} from '../public/v41/book-usability.mjs';
import {localDateOnly} from '../public/v41/local-date.mjs';
import {normalizeMemoryNotes} from '../public/v41/domain.mjs';
import {momentListEntries, momentListTrees, momentHeadTitle} from './moment-list.js';
import {momentExternalView, momentConnections, treeChipView} from '../public/v41/moment-detail.mjs';
import {youtubeIdFrom,isVerticalMoment} from '../public/v41/youtube-id.mjs';
import {setThumbnailCandidates,thumbnailCandidates} from '../public/v41/thumb-fallback.mjs';
import {fetchVideoMetadata} from '../public/v41/video-title.mjs';
import {fetchVideoStatus,readVideoStatusCache} from '../public/v41/video-status.mjs';
import {t,getLang,onLangChange} from '../public/v41/i18n/index.mjs';
import {shareUrlFor,shareCopyFailure} from '../public/v41/share-link.mjs';
import {visitEntryRoute} from '../public/v41/selection-location.mjs';
// #2368 2단계: 순간 자세히 보기의 '새 무대 찾기' — 서버 찾기(말로 찾기와 같은 길)와 보일 조건·제외 목록 규칙.
import {findVideosBySpeech} from '../public/v41/ai-assist.mjs';
import {canFindNewStage,newStageExcludeVideoIds} from './new-stage-find.js';
// 261116 PR 2: 카드 모드(마지막·고정·그날·무작위·트리)·숫자 줄이기 — 순수 계산 한 벌.
import {readHomeMoment, normalizeHomeMoment, homeMomentPick, homeDayMoment, homeMomentMenu, formatCount, memoryDayDismissed, dismissMemoryDay} from './home-card-mode.js';
import {writeViewCache} from '../public/v41/shell/view-preference-cache.mjs';
const themeHost=document.getElementById('orbit');
function syncTheme(theme){applyThemeAttribute(themeHost,appliedTheme(theme,'home'));paintPolicyLinks(themeHost?.shadowRoot,theme);}
function applyTheme(theme){applyThemeAttribute(document.documentElement,appliedTheme(theme,'home'));syncTheme(theme);}
applyTheme(readTheme(localStorage));
const shellBody=parent.document.body;
const context=parent.LT41||{source:shellBody.dataset.recordSource,member:shellBody.dataset.member,treeCount:Number(shellBody.dataset.treeCount||0)};
// #2801: 첫 화면 문서 자신의 언어·제목도 화면 언어를 따른다(안쪽 글자는 그리는 곳에서 t()로 옮긴다).
const paintHomeDocLang=()=>{try{const lang=getLang();document.documentElement.lang=lang==='en'?'en':lang==='ja'?'ja':'ko';document.title=t('home.docTitle');}catch{}};
paintHomeDocLang();
const bridge=createHomeActions({getContext:()=>parent.LT41,send:message=>parent.postMessage(message,location.origin),gallery:true});
const presentation=homePresentation(context);
const loggedIn=presentation.centerState.member==='in';
const hasMoments=presentation.centerState.momentCount>0;
const homeTitlePending=parent.document.documentElement.dataset.ltAuthPhase==='pending';
const homeTitleHint=homeTitlePending&&(()=>{try{return readHomeTitleHint(parent.localStorage)}catch{return false}})();
// 2026-11-08 카드 출처: 예시/인기/내 것만/섞어서. 저장값이 없으면 로그인=섞어서, 로그아웃=예시.
const mode=readHomeCardsMode(localStorage,{loggedIn});
const popular=mode==='popular'?await fetchPopularCards({limit:HOME_ORBIT_LIMIT}):[];
// 2026-11-10 CTO 결정(#340): 내 기록(서버·소유자)의 YouTube 순간은 #330 판정 한 벌(autoLoadMedia)로
// 썸네일 카드를 처음부터 만든다. 판정 입력은 media-preview의 currentContext(셸 기록 상태)와 같은 값이다.
// #1530: the member's own record is authoritative even while the media
// context is still initializing on the first cache-free navigation.
const youtube={describe:url=>globalThis.LTMedia?.describe?.(url)??null,auto:shouldAutoLoadHomeYoutube({loggedIn,source:context.source,readOnly:context.readOnly})};
// #1435: 이 기기에 '없음'으로 기록된 영상은 첫 화면 카드(가운데·둘레)에서 빼고, 기록 화면에는 남긴다.
const available=item=>{const id=youtubeIdFrom(item?.url||item?.externalUrl||'');return !(id&&readVideoStatusCache(localStorage,id)==='gone')};
const confirmedTreeZero=loggedIn&&!homeTitlePending&&Number(presentation.centerState.treeCount)===0;
const cardsPlan=confirmedTreeZero
 ? {mode:'mine',kind:'mine-empty',cards:[],examples:0,note:null}
 : homeCardsPlan({mode,loggedIn,context,popular,youtube});
cardsPlan.cards=cardsPlan.cards.filter(available);
// 첫 화면이 셸의 기록을 다 받기 전에 그려지면 내 사진·영상 순간이 아직 없어 '예시만' 궤도로 시작한다(운영 11-24).
// #1109 뒤로는 셸이 프레임을 다시 띄우지 않으므로, 기록이 도착했을 때 궤도 카드 구성이 달라지면 첫 화면만 다시 그린다.
const cardsPlanKey=plan=>plan.kind+':'+plan.cards.map(c=>c?.id||c?.key||'').join(',');
const initialCardsPlanKey=cardsPlanKey(cardsPlan);
const cardTrees=cardsPlan.cards.length?[{id:'home-cards',title:t('home.cardTreeLabel'),moments:cardsPlan.cards}]:[];
// #394: 순간 목록은 모든 트리의 순간을 최근 순으로 보는 곳. 트리 드롭다운의 "내 순간 전체 보기"로
// 열릴 때는 셸이 남긴 요청(LT41_MOMENTS_OPEN)의 트리가 골라진 상태로 시작한다.
const momentsRequest=parent.LT41_MOMENTS_OPEN??null;try{console.log('[home] momentsRequest',JSON.stringify(momentsRequest||null));}catch{}
// 261116 PR 2: 카드 모드 값 — 계정 설정(LT41.prefs.homeMoment)을 먼저 보고 기기 미러, 없으면 기본(마지막).
let homeMomentValue=readHomeMoment({prefs:parent.LT41,storage:localStorage});
const homeMomentCandidate=trees=>loggedIn?homeDayMoment(trees):null;
const activeMemoryDay=trees=>memoryDayDismissed(localStorage)?null:homeMomentCandidate(trees);
const homeMomentDay=homeMomentCandidate(context.trees);
const momentList=loggedIn?{
 trees:momentListTrees(context.trees),
 entries:momentListEntries({trees:context.trees,youtube}),
 initialTreeId:momentsRequest?.treeId||'all',
 initialOpen:!!momentsRequest,
 initialPicking:momentsRequest?.picking===true,
 initialNotice:momentsRequest?.notice||null
}:null;
if(momentList)momentList.entries=momentList.entries.filter(available);
let homeRerollSeed='',homeRerollCount=0;
// #2311: ↻로 고른 순간(트리·순간 id). 목록이 갱신돼도 이 순간을 유지하기 위해 기록해 둔다.
let homeRerollMoment=null;
const homeMomentChoice=homeMomentPick(momentList?.entries,homeMomentValue,{day:homeMomentDay,memoryDay:activeMemoryDay(context.trees),trees:momentList?.trees||[],seed:homeRerollSeed||undefined});
let homeMemoryKind=homeMomentChoice.memoryDayKind||null;
let homeMemoryMoment=homeMomentChoice.memoryDayKind?homeMomentChoice.moment:null;
if(momentList){momentList.recent=homeMomentChoice.moment;}
const setHomePortrait=moment=>{const vertical=!!(moment&&isVerticalMoment(moment));document.getElementById('orbit')?.toggleAttribute('data-lt-home-portrait',vertical);};
setHomePortrait(homeMomentChoice.moment);
// 이 문서가 그려질 때 쓴 날짜 표기. 셸이 같은 값을 다시 보내면 새로고침하지 않는다(아래 메시지 처리).
const renderedDateStyle=dateStyleOf(ltDateStyle());
const viewerDate=moment=>formatDisplayDate(moment?.rawDate||moment?.date||(moment?.createdAt?localDateOnly(moment.createdAt):''),renderedDateStyle);
// #481: 이 문서가 그릴 때 쓴 제목 보기. 받은 값이 이것과 다를 때만 다시 띄운다.
const renderedTitleDisplay=titleDisplayOf(readTitleDisplay(parent.LT41));
 const homeHistory=createHomeHistory(document.getElementById('orbit'));
// #1375 1단계: 여기부터 mountHomeOrbit 끝까지가 첫 화면의 기본 보기(궤도)다 — 궤도와 그 위에 얹는 창·안내·차림까지 지금 화면 그대로.
// 위쪽(자료 준비·공용 동작)은 보기와 무관한 공용 코드이고, 파일 끝에서 보기를 골라 mount한다(v41/home-views.mjs, docs/view-contract.md).
// 기본 보기는 같은 파일 안에 있어 위에서 준비한 값을 그대로 쓴다. 다른 보기는 ctx(homeViewContext)만 받는다.
// 문서 전체에 거는 리스너·관찰자는 scope에 맡겨 destroy 때 함께 푼다.
function mountHomeOrbit(homeCtx,scope){
 const homePin={
  pinned:c=>homeMomentValue.mode==='pin'&&homeMomentValue.momentId===c.id&&homeMomentValue.treeId===c.treeId,
  toggle:c=>{setHomeMoment(isPinnedMoment(c)?{mode:'last'}:{mode:'pin',momentId:c.id,treeId:c.treeId});return isPinnedMoment(c);}
 };
 const orbit=mountOrbit(document.getElementById('orbit'),{
 trees:cardTrees,examples:cardsPlan.examples?ORBIT_EXAMPLE.moments.slice(0,cardsPlan.examples):[],
 // 내 것만 0장은 예시로 대체하지 않고 빈 궤도와 첫 순간 안내를 남긴다.
 empty:cardsPlan.kind==='mine-empty',
 // #780: 큰 제목·부제목은 카드(mix-empty)가 비었는지보다 로그인 여부를 먼저 본다. 카드는 그대로 예시다.
 loggedIn,homeTitlePending,homeTitleHint,
 momentList,
 prefs:parent.LT41?.prefs||null,
 titleDisplay:readTitleDisplay(parent.LT41),
 dateStyle:renderedDateStyle,
 // 261116 PR 2: 순간 창의 '첫 화면에 걸기' — 계정 설정에 고정하고 모드를 '고정한 순간'으로 바꾼다.
 homePin,
 homeHistory,
 // 열기는 보기 밖 공용 동작(homeViewContext의 actions.open)을 부른다.
 onOpen:homeCtx.actions.open,
 storage:{getItem:()=>null,setItem:()=>{}},context:{...presentation.context,readOnly:cardsPlan.kind==='example'},
 authHtml:`<button class="menuBtn auth-entry" data-home-account>${presentation.accountLabel}</button>`,actions:homeCtx.actions
});
// #394: 순간 목록 열기 요청을 받았다고 셸에 알린다 — 셸은 요청 플래그를 치워 다음 화면 이동에 되풀이하지 않게 한다.
if(momentsRequest){try{parent.postMessage({type:MSG.momentsOpened,noticeDone:!momentsRequest?.notice?.text},location.origin)}catch{}}
const shadow=document.getElementById('orbit').shadowRoot;
// #2174+#2624: 첫 방문 안내는 회원 여부가 적힌 뒤 한 번만 정한다. 로그아웃은 닫기 전까지 보이고,
// 로그인 회원은 트리가 하나도 없을 때만 닫기 전까지 보인다(트리가 있으면 띄우지 않는다).
{
 let decided=false,observer=null;
 const decide=()=>{
  if(decided)return;
  let phase='',member='';
  try{phase=parent.document.documentElement.dataset.ltAuthPhase||'';member=parent.document.body.dataset.member||''}catch{return}
  if(phase!=='ready'||!member)return;
  decided=true;
  try{observer?.disconnect()}catch{}
  if(member==='in'){
   let treeCount=null;
   try{
    const trees=parent.LT41?.trees;
    if(Array.isArray(trees))treeCount=trees.length;
    else if(parent.document.body.dataset.treeCount)treeCount=Number(parent.document.body.dataset.treeCount);
   }catch{}
   const hasTrees=treeCount===null?(hasMoments||Number(presentation.centerState.treeCount)>0):treeCount>0;
   if(hasTrees)return;
  }
  mountHomeFirstGuide({shadowRoot:shadow});
 };
 decide();
 if(!decided){
  try{
   observer=new MutationObserver(decide);
   observer.observe(parent.document.documentElement,{attributes:true,attributeFilter:['data-lt-auth-phase']});
   observer.observe(parent.document.body,{attributes:true,attributeFilter:['data-member']});
  }catch{}
 }
}
const viewerStyle=document.createElement('style');
viewerStyle.textContent=`#mediaViewerHome .mediaVisual iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:var(--lt-stage)}#mediaViewerHome .mediaVisual .videoPlay{z-index:3}#mediaViewerHome .mediaVisual.lt-home-youtube-playing iframe{z-index:2;top:64px;height:calc(100% - 64px);min-height:200px}`;
shadow.append(viewerStyle);
const viewer=document.createElement('div');viewer.className='mediaViewer';viewer.id='mediaViewerHome';viewer.setAttribute('aria-hidden','true');viewer.inert=true;
viewer.innerHTML=`<div class="mediaShell" role="dialog" aria-modal="true" aria-labelledby="mediaTitleHome"><button class="mediaClose" id="mediaCloseHome" aria-label="${t('home.viewerClose')}">×</button><div class="mediaVisual" id="mediaVisualHome"><img id="mediaImageHome" alt="" src="" hidden><button class="videoPlay" id="mediaPlayHome" aria-label="${t('home.viewerPlay')}">▶</button><div class="mediaMemo" id="mediaMemoHome" hidden><span class="mediaMemoLetter" id="mediaMemoBodyHome"></span><span class="mediaMemoTree" id="mediaMemoDateHome"></span></div></div><div class="mediaInfo"><div class="mediaKicker" id="mediaKickerHome" hidden>${t('label.type.moment')}</div><div class="mediaTreeRow"><button type="button" class="media-tree-chip" id="mediaTreeChipHome"><span class="media-tree-cover" id="mediaTreeCoverHome" aria-hidden="true"></span><span class="media-tree-name" id="mediaTreeNameHome"></span></button><div class="mediaMeta" id="mediaMetaHome"></div></div><h3 id="mediaTitleHome"></h3><p class="mediaBody" id="mediaBodyHome" hidden></p><div class="mediaWhy" hidden><b>${t('home.whyNext')}</b><p id="mediaWhyHome"></p></div><section class="media-connected-section" hidden><h4>${t('home.connected')}</h4><div class="media-connected" id="mediaConnectedHome"></div></section></section></div><section class="media-picks-section" id="mediaSameSongSectionHome" hidden><h4></h4><div class="media-picks" id="mediaSameSongHome"></div></section><section class="media-picks-section media-new-stage" id="mediaNewStageSectionHome" hidden aria-label="${t('home.newStageAria')}"><button type="button" class="media-new-stage-find" id="mediaNewStageFindHome"></button><p class="media-new-stage-status" id="mediaNewStageStatusHome" role="status" hidden></p><div class="media-picks media-new-stage-list" id="mediaNewStageHome" hidden></div></section><section class="media-picks-section" id="mediaPicksSectionHome" hidden><h4>${t('home.picksTitle')}</h4><div class="media-picks" id="mediaPicksHome"></div></section><div class="mediaActions"><button class="primary" id="mediaBookHome">${t('tree.panel.book')}</button><button type="button" id="mediaBoardHome">${t('tree.panel.boardAria')}</button><button type="button" id="mediaNetworkHome">${t('tree.panel.mapAria')}</button><button type="button" id="mediaEditHome" hidden>✎ ${t('moment.detail.edit')}</button><a id="mediaExternalHome" href="#" target="_blank" rel="noopener noreferrer" hidden></a><div class="mediaMoreWrap"><button type="button" id="mediaMoreHome" aria-haspopup="menu" aria-expanded="false" aria-label="${t('moment.detail.more')}">⋯</button><div class="mediaMoreMenu" id="mediaMoreMenuHome" role="menu" hidden></div></div></div></div>`;
shadow.append(viewer);
const vEl=id=>shadow.querySelector('#'+id);
let viewerOpener=null;
let viewerMoment=null;
let viewerFocusObserver=null;
let viewerFocusTimer=0;
let viewerFocusFrame=0;
let viewerSequence=0;
let viewerSignal=new AbortController();
const mediaKind=(videoId,moment)=>videoId?t('home.mediaKindVideo'):moment.image?t('label.type.photo'):t('home.mediaKindRecord');
const fallbackVideoTitle=()=>t('home.fallbackVideoTitle');
// #2801: 예시 트리 이름은 데모 자료(example.mjs) 글이라 화면 언어에 맞춰 옮긴다. 회원 트리 이름은 그대로 둔다.
const viewerTrees=()=>{const list=Array.isArray(parent.LT41?.trees)?parent.LT41.trees:Array.isArray(context.trees)?context.trees:[];return list.map(tree=>tree?.id==='limone-example'?{...tree,title:t('home.exampleTreeTitle'),subject:t('home.exampleTreeTitle')}:tree);};
const viewerTree=()=>{const trees=viewerTrees();return trees.find(tree=>tree.id===viewerMoment?.treeId)||trees.find(tree=>tree.moments?.some(moment=>moment.id===viewerMoment?.id))||null;};
const viewerTreeIndex=tree=>Math.max(0,viewerTrees().findIndex(item=>item.id===tree?.id));
const viewerConnectionMoments=()=>{const entries=momentList?.entries||[],ordered=viewerTree()?.moments;return Array.isArray(ordered)?ordered.map(raw=>entries.find(entry=>entry.id===raw.id)||raw):entries;};
// #2554: 다시 꺼낸 순간 카드 — 궤도recent 카드를 갈아끼우지 않고 이 화면에서 감정·한마디·덧붙임 칸만 더한다.
const memoryDayStyle=document.createElement('style');
memoryDayStyle.textContent=`.memory-day{position:relative;z-index:3;display:grid;gap:8px;margin:0 14px 14px;padding:10px 12px;border:1px solid var(--lt-gold-line);border-radius:12px;color:var(--lt-pearl);background:transparent}.memory-day-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}.memory-day-lines{display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0}.memory-day-chip{display:inline-flex;align-items:center;min-height:28px;padding:2px 9px;border:1px solid var(--lt-gold-line);border-radius:999px;font-size:12px;line-height:1.5}.memory-day-note{font-size:13px;line-height:1.5;overflow-wrap:anywhere}.memory-day-close{flex:none;width:44px;height:44px;min-width:44px;padding:0;border:0;background:none;color:inherit;font-size:20px;line-height:1;cursor:pointer}.memory-day-revisit,.memory-day-save{min-height:44px;padding:0 14px;border:1px solid var(--lt-gold-line);border-radius:999px;background:transparent;color:inherit;font:inherit;font-size:13px;cursor:pointer}.memory-day-form{display:grid;gap:8px}.memory-day-form[hidden]{display:none}.memory-day-form label{display:grid;gap:6px;font-size:13px;line-height:1.5}.memory-day-form textarea{width:100%;box-sizing:border-box;min-height:64px;padding:10px;border:1px solid var(--lt-line);border-radius:10px;background:transparent;color:inherit;font:inherit;font-size:14px;line-height:1.5;resize:vertical}.memory-day-status{margin:0;font-size:12px;line-height:1.5;color:var(--lt-muted)}`;
shadow.append(memoryDayStyle);
const pendingMemoryNotes=new Map();
let memoryNoteSequence=0;
function memoryRawMoment(entry){
  if(!entry)return null;
  const trees=viewerTrees();
  const tree=trees.find(item=>item.id===entry.treeId)||trees.find(item=>item.moments?.some(moment=>moment.id===entry.id));
  return tree?.moments?.find(moment=>moment.id===entry.id)||null;
}
function saveMemoryNote(entry,text){
  const clean=String(text||'').trim();
  if(!entry?.treeId||!entry?.id||!clean||parent===window)return Promise.resolve(false);
  const raw=memoryRawMoment(entry);
  const notes=normalizeMemoryNotes([...normalizeMemoryNotes(raw?.memoryNotes||entry.memoryNotes),{date:localDateOnly(),text:clean}]);
  const requestId=`memory-note-${Date.now()}-${++memoryNoteSequence}`;
  return new Promise(resolve=>{
    const timer=setTimeout(()=>{if(pendingMemoryNotes.delete(requestId))resolve(false);},10000);
    pendingMemoryNotes.set(requestId,{resolve,timer,moment:entry,notes});
    try{parent.postMessage({type:MSG.boardSync,treeId:entry.treeId,moments:[{id:entry.id,memoryNotes:notes}],requestId},location.origin);}
    catch{clearTimeout(timer);pendingMemoryNotes.delete(requestId);resolve(false);}
  });
}
function paintMemoryCard(){
  const card=shadow.querySelector('.recent-card');
  if(!card)return;
  const existingMemory=card.querySelector('.memory-day');
  if(existingMemory&&homeMemoryKind&&existingMemory.dataset.memoryDay===homeMemoryKind&&card.dataset.momentId===homeMemoryMoment?.id)return;
  existingMemory?.remove();
  if(!homeMemoryKind||!homeMemoryMoment||card.dataset.momentId!==homeMemoryMoment.id)return;
  const entry=homeMemoryMoment,raw=memoryRawMoment(entry);
  const source={...(raw||{}),...entry,memoryNotes:normalizeMemoryNotes(entry.memoryNotes||raw?.memoryNotes)};
  const label=t(homeMemoryKind==='month'?'home.memoryDayMonth':'home.memoryDayYear');
  const head=card.querySelector('[data-recent-head]');
  if(head){
    const arrow=head.querySelector('.recent-head-arrow')?.cloneNode(true)||document.createElement('span');
    if(!arrow.classList.contains('recent-head-arrow')){arrow.className='recent-head-arrow';arrow.setAttribute('aria-hidden','true');arrow.textContent=' ▾';}
    head.replaceChildren(document.createTextNode(label+' '),arrow);
    head.setAttribute('aria-label',t('home.recentPickAria',{name:label}));
  }
  const section=document.createElement('section');section.className='memory-day';section.dataset.memoryDay=homeMemoryKind;section.setAttribute('aria-label',label);
  const top=document.createElement('div');top.className='memory-day-head';
  const lines=document.createElement('div');lines.className='memory-day-lines';
  if(source.emotion){const chip=document.createElement('span');chip.className='memory-day-chip';chip.textContent=t(source.emotion);lines.append(chip);}
  if(source.note){const note=document.createElement('span');note.className='memory-day-note';note.textContent=source.note;lines.append(note);}
  const close=document.createElement('button');close.type='button';close.className='memory-day-close';close.dataset.memoryDismiss='';close.setAttribute('aria-label',t('home.memoryDayClose'));close.textContent='×';
  close.onclick=()=>{dismissMemoryDay(localStorage);homeMemoryKind=null;homeMemoryMoment=null;setHomeMoment({mode:'last'});};
  top.append(lines,close);
  section.append(top);
  section.addEventListener('click',event=>{
    if(event.target.closest?.('button,textarea,input,label,form'))event.stopPropagation();
  });
  const revisit=document.createElement('button');revisit.type='button';revisit.className='memory-day-revisit';revisit.dataset.memoryRevisit='';revisit.setAttribute('aria-expanded','false');revisit.textContent=t('home.memoryDayRevisit');
  const form=document.createElement('form');form.className='memory-day-form';form.dataset.memoryForm='';form.hidden=true;
  const fieldLabel=document.createElement('label');const fieldTitle=document.createElement('span');fieldTitle.textContent=t('home.memoryDayRevisit');
  const textarea=document.createElement('textarea');textarea.maxLength=500;textarea.rows=3;textarea.placeholder=t('home.memoryDayPlaceholder');textarea.setAttribute('aria-label',t('home.memoryDayRevisit'));
  fieldLabel.append(fieldTitle,textarea);
  const save=document.createElement('button');save.type='submit';save.className='memory-day-save';save.dataset.memorySave='';save.textContent=t('home.memoryDaySave');
  const status=document.createElement('p');status.className='memory-day-status';status.dataset.memoryStatus='';status.setAttribute('role','status');status.hidden=true;
  form.append(fieldLabel,save,status);
  revisit.onclick=()=>{form.hidden=!form.hidden;revisit.setAttribute('aria-expanded',String(!form.hidden));if(!form.hidden)textarea.focus();};
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const text=textarea.value.trim();
    status.hidden=false;
    if(!text){status.textContent=t('home.memoryDayFailed');return;}
    save.disabled=true;status.textContent=t('home.memoryDaySaving');
    const ok=await saveMemoryNote(entry,text);
    save.disabled=false;
    if(!ok){status.textContent=t('home.memoryDayFailed');return;}
    form.hidden=true;revisit.setAttribute('aria-expanded','false');textarea.value='';
    paintMemoryCard();
    const nextStatus=shadow.querySelector('[data-memory-status]');
    if(nextStatus){nextStatus.textContent=t('home.memoryDaySaved');nextStatus.hidden=false;}
  });
  section.append(revisit,form);
  card.append(section);
}
paintMemoryCard();
function fillCover(node,model){
 node.replaceChildren();
 if(model.design)node.dataset.coverDesign=model.design;else delete node.dataset.coverDesign;
 if(model.image){const image=document.createElement('img');image.alt='';image.referrerPolicy='no-referrer';image.src=model.image;node.append(image);}
 else node.textContent=model.initial;
}
function closeMoreMenu(){const menu=vEl('mediaMoreMenuHome');menu.hidden=true;vEl('mediaMoreHome').setAttribute('aria-expanded','false');}
function connectedButton(direction,moment,branchCount,model){
 const button=document.createElement('button');button.type='button';button.className='media-connected-button';button.dataset.connectedDir=direction;button.setAttribute('aria-label',t(direction==='prev'?'momentAdd.linkPrevLabel':'moment.detail.next'));
 const thumb=document.createElement('span');thumb.className='media-connected-thumb';thumb.style.setProperty('--lt-connected-color',model.color);
 if(moment.image){
  const image=document.createElement('img');image.alt='';
  thumb.append(image);
  if(moment.youtubeThumb){
   image.referrerPolicy='no-referrer';
   const candidates=moment.thumbCandidates||thumbnailCandidates(moment);
   setThumbnailCandidates(image,[...new Set([moment.image,...candidates])],{video:true,vertical:isVerticalMoment(moment)});
  }else image.src=moment.image;
 }else thumb.textContent=model.initial;
 const copy=document.createElement('span');copy.className='media-connected-copy';
 const title=document.createElement('span');title.className='media-connected-title';title.textContent=momentHeadTitle(moment,readTitleDisplay(parent.LT41)).main;copy.append(title);
 if(direction==='next'&&branchCount>1){const branch=document.createElement('span');branch.className='media-connected-branch';branch.textContent=t('home.branchCount',{count:branchCount});copy.append(branch);}
 button.append(thumb,copy);return button;
}
// 이어진 순간: 앞·다음 두 칸을 항상 그린다. 없는 쪽은 흐린 빈 칸으로 자리를 지켜 단추 위치가 흔들리지 않게 한다.
function connectedEmpty(direction){
 const cell=document.createElement('div');cell.className='media-connected-empty';cell.dataset.connectedEmpty=direction;
 cell.textContent=t(direction==='prev'?'tree.panel.first':'tree.panel.last');return cell;
}
function renderConnected(){
 const connections=momentConnections(viewerMoment,viewerConnectionMoments()),section=vEl('mediaConnectedHome').closest('.media-connected-section'),list=vEl('mediaConnectedHome');
 section.hidden=false;list.replaceChildren();
 const model=treeChipView(viewerTree(),viewerTreeIndex(viewerTree()));
 list.append(connections.parent?connectedButton('prev',connections.parent,connections.children.length,model):connectedEmpty('prev'));
 list.append(connections.next?connectedButton('next',connections.next,connections.branchCount,model):connectedEmpty('next'));
}
function renderMoreMenu(){
 const menu=vEl('mediaMoreMenuHome'),more=vEl('mediaMoreHome'),moment=viewerMoment,tree=viewerTree();menu.replaceChildren();closeMoreMenu();
 const own=moment?.source==='mine'&&!!tree;
 const externalView=moment?momentExternalView(moment):null;
 const items=[
  ...(externalView?[{label:`${externalView.label} ↗`,action:()=>{closeHomeViewer();window.open(externalView.href,'_blank','noopener,noreferrer');}}]:[]),
  ...(own?[
  {label:t('moment.detail.edit'),action:()=>{closeHomeViewer();parent.postMessage({type:MSG.write,mode:'edit',treeId:tree.id,momentId:moment.id},location.origin);}},
  {label:homePin?.pinned(moment)?t('moment.detail.unpin'):t('moment.detail.pin'),action:()=>{homePin?.toggle?.(moment);renderMoreMenu();}},
  {label:t('shelf.share'),action:()=>{closeHomeViewer();homeCtx.actions.shareMoment(tree.id,moment.id);}}
 ]:[ 
  {label:t('explore.railSave'),action:()=>{closeHomeViewer();if(moment?.shareId)parent.location.hash=`#explore/moments?share=${encodeURIComponent(moment.shareId)}`;homeCtx.actions.community('moments');}},
  {label:t('shelf.share'),action:async()=>{const url=moment?.shareId?shareUrlFor(moment.shareId,moment.view||'book'):location.origin;try{if(navigator.share)await navigator.share({title:moment?.title||'',url});else if(navigator.clipboard)await navigator.clipboard.writeText(url);else throw Error('copy unavailable');closeHomeViewer();}catch{const menu=vEl('mediaMoreMenuHome'),note=document.createElement('p');note.textContent=shareCopyFailure();menu.append(note);menu.hidden=false;vEl('mediaMoreHome').setAttribute('aria-expanded','true');}}}
  ])];
 for(const item of items){const button=document.createElement('button');button.type='button';button.setAttribute('role','menuitem');button.textContent=item.label;button.onclick=item.action;menu.append(button);}
 more.setAttribute('aria-label',t('moment.detail.more'));
}
function closeHomeViewer(){
 if(!viewer.classList.contains('open'))return;
 cancelAnimationFrame(viewerFocusFrame);viewerFocusFrame=0;
 closeMoreMenu();viewerSequence++;viewerSignal.abort();viewer.querySelector('iframe')?.remove();vEl('mediaVisualHome').classList.remove('lt-home-youtube-playing');
 viewer.classList.remove('open');viewer.setAttribute('aria-hidden','true');viewer.inert=true;viewerMoment=null;
 homeHistory.dismiss('viewer');
 try{parent.postMessage({type:MSG.viewer,open:false},location.origin)}catch{}
 vEl('mediaImageHome').hidden=true;vEl('mediaMemoHome').hidden=true;
 const opener=viewerOpener;viewerOpener=null;
 viewerFocusObserver?.disconnect();clearTimeout(viewerFocusTimer);
 const restoreFocus=()=>{const active=shadow.activeElement;const movedElsewhere=active&&active!==shadow.host&&active!==document.body&&!viewer.contains(active)&&active!==opener&&!active.classList?.contains('recent-open');if(movedElsewhere){viewerFocusObserver?.disconnect();return;}const target=opener?.isConnected?opener:shadow.querySelector('.recent-open');target?.focus?.();};
 restoreFocus();
 viewerFocusObserver=new MutationObserver(restoreFocus);viewerFocusObserver.observe(shadow,{childList:true,subtree:true});
 // #2079: 다시 배치할 때 잠시 숨은 궤도 카드가 보이면 같은 카드로 초점을 돌린다.
 // 다른 곳으로 옮긴 초점은 기존 복귀 함수가 그대로 보호한다.
 const orbitCard=opener?.closest('.card');
 if(orbitCard)viewerFocusObserver.observe(orbitCard,{attributes:true,attributeFilter:['class']});
 viewerFocusTimer=setTimeout(()=>{viewerFocusObserver?.disconnect();viewerFocusObserver=null;},3000);
}
function paintHomeViewer(moment){
 cancelAnimationFrame(viewerFocusFrame);viewerFocusFrame=0;
 const videoId=youtubeIdFrom(moment.url||''),sequence=++viewerSequence;viewerSignal.abort();viewerSignal=new AbortController();viewerMoment=moment;closeMoreMenu();
 viewer.dataset.treeId=viewerTree()?.id||'';
 viewer.dataset.momentId=moment.id||'';
 const mainTitle=momentHeadTitle(moment,readTitleDisplay(parent.LT41)).main;
 vEl('mediaTitleHome').textContent=mainTitle||(videoId?fallbackVideoTitle():t('home.keptMoment'));
 if(videoId&&!mainTitle)fetchVideoMetadata(videoId).then(meta=>{if(sequence===viewerSequence&&viewer.classList.contains('open')&&meta?.title)vEl('mediaTitleHome').textContent=meta.title;}).catch(()=>{});
 vEl('mediaMetaHome').textContent=[viewerDate(moment),moment.emotion?t(moment.emotion):''].filter(Boolean).join(' · ');
 vEl('mediaKickerHome').textContent=t('home.kickerWithKind',{kind:mediaKind(videoId,moment)});
 const body=vEl('mediaBodyHome');body.textContent=moment.note||'';body.hidden=!body.textContent;
 const why=vEl('mediaWhyHome');why.textContent=moment.whyNext||'';why.closest('.mediaWhy').hidden=!why.textContent;
 const tree=viewerTree(),treeModel=treeChipView(tree,viewerTreeIndex(tree));vEl('mediaTreeChipHome').hidden=!tree;vEl('mediaTreeNameHome').textContent=treeModel.title;fillCover(vEl('mediaTreeCoverHome'),treeModel);
 const img=vEl('mediaImageHome'),memo=vEl('mediaMemoHome'),visual=vEl('mediaVisualHome');visual.querySelector('iframe')?.remove();visual.classList.remove('lt-home-youtube-playing','is-vertical');
 img.hidden=!moment.image;memo.hidden=!!videoId||!!moment.image;
 setThumbnailCandidates(img,[]);
 if(moment.image){
  img.alt=momentHeadTitle(moment,readTitleDisplay(parent.LT41)).main;
  if(videoId){
   img.referrerPolicy='no-referrer';
   const candidates=moment.thumbCandidates||thumbnailCandidates(moment);
   setThumbnailCandidates(img,[...new Set([moment.image,...candidates])],{video:true,vertical:isVerticalMoment(moment)});
  }else img.src=moment.image;
 }
 else{img.removeAttribute('src');if(!videoId){memo.style.setProperty('--lt-memo-color',treeModel.color);vEl('mediaMemoBodyHome').textContent=treeModel.initial;vEl('mediaMemoDateHome').textContent=treeModel.title;}}
 const externalView=momentExternalView(moment),external=vEl('mediaExternalHome');external.hidden=!externalView;if(externalView){external.href=externalView.href;external.textContent=`${externalView.label} ↗`;}
 const play=vEl('mediaPlayHome');play.hidden=true;play.onclick=null;
 vEl('mediaBookHome').onclick=()=>{closeHomeViewer();homeCtx.actions.openBook(moment.treeId,moment.id);};
 // #2230 보드·지도로 보기: 그 순간이 있는 트리를 각 화면으로 열고 그 순간에 초점을 맞춘다.
 // 기존 주소 길(#my/board·#my/network)을 그대로 쓴다 — 셸이 그 순간을 고르고
 // 프레임 주소의 ?open=으로 각 화면이 그 순간을 가운데 두고 상세까지 연다.
 const boardHome=vEl('mediaBoardHome'),networkHome=vEl('mediaNetworkHome');
 boardHome.hidden=!tree;networkHome.hidden=!tree;
 if(tree){
  boardHome.onclick=()=>{closeHomeViewer();parent.location.hash=`#my/board?tree=${encodeURIComponent(tree.id)}&moment=${encodeURIComponent(moment.id)}&detail=1`;};
  networkHome.onclick=()=>{closeHomeViewer();parent.location.hash=`#my/network?tree=${encodeURIComponent(tree.id)}&moment=${encodeURIComponent(moment.id)}`;};
 }
 // 감정·한마디 고치기: 내 순간만(방문·손님은 숨김). 고치기 화면은 기존 편집 길(MSG.write edit)을 그대로 쓴다.
 const editHome=vEl('mediaEditHome'),editTree=viewerTree();editHome.hidden=!(moment.source==='mine'&&!!editTree);
 editHome.onclick=()=>{closeHomeViewer();parent.postMessage({type:MSG.write,mode:'edit',treeId:editTree.id,momentId:moment.id},location.origin);};
 renderConnected();renderMoreMenu();
 // #2368 1단계: 같은 노래의 다른 공개 순간 — 자세히 창 아래 칸. 없으면 줄 자체를 숨긴다.
 let sameSongVideoIds=[];
 {
  const section=vEl('mediaSameSongSectionHome'),list=vEl('mediaSameSongHome');
  section.hidden=true;section.querySelector('h4').textContent=t('moment.sameSongTitle');list.replaceChildren();
  const seq=viewerSequence;
  const vid=youtubeIdFrom(moment.url||moment.externalUrl||'');
  const shareId=moment.shareId||'';
  const params=new URLSearchParams({limit:'6',excludeVideoId:vid});
  if(shareId&&moment.id){params.set('shareId',shareId);params.set('momentId',moment.id);}
  else if(vid)params.set('videoId',vid);
  else params.set('videoId','');
  fetch(`/api/public/same-song-moments?${params.toString()}`,{headers:{accept:'application/json'}})
   .then(r=>r.ok?r.json():null)
   .then(body=>{
    if(seq!==viewerSequence||!viewer.classList.contains('open'))return;
    const items=(body?.items||[]).filter(it=>it&&it.momentId&&it.videoId!==vid).slice(0,6);
    if(!items.length)return;
    sameSongVideoIds=items.map(it=>it.videoId).filter(Boolean);
    list.replaceChildren();
    for(const item of items){
     // #2504: 카드는 틀(div) 하나에 ‘그 순간 열기’ 단추와 ‘{아이디} 님의 무대’ 링크를 나란히 둔다.
     // 이름은 그 사람의 사람 페이지(#u/아이디)로, 카드 나머지는 지금처럼 그 순간으로 간다(단추 안에 링크를 넣지 않는다).
     const card=document.createElement('div');card.className='media-pick-card media-pick-split';
     if(item.videoId)card.dataset.videoId=item.videoId;
     if(item.shareId)card.dataset.shareId=item.shareId;
     if(item.momentId)card.dataset.momentId=item.momentId;
     const btn=document.createElement('button');btn.type='button';btn.className='media-pick-open';
     const thumb=document.createElement('span');thumb.className='media-pick-thumb';
     if(item.thumbnail){const im=document.createElement('img');im.alt='';im.referrerPolicy='no-referrer';im.src=item.thumbnail;thumb.append(im);}
     const ttl=document.createElement('span');ttl.className='media-pick-title';ttl.textContent=item.title||t('moment.sameSongStage');
     btn.append(thumb,ttl);
     btn.setAttribute('aria-label',item.title||t('moment.sameSongStage'));
     btn.onclick=()=>{
      const route=item.shareId?visitEntryRoute(item.shareId,{momentId:item.momentId||'',view:'book'}):'';
      closeHomeViewer();
      if(route)parent.location.hash=route;
     };
     card.append(btn);
     const personRoute=personHash(item.owner?.handle||'');
     if(personRoute){
      const owner=document.createElement('a');owner.className='media-pick-owner';
      owner.textContent=t('moment.sameSongBy',{handle:item.owner.handle});
      owner.href='/v41/'+personRoute;
      owner.onclick=event=>{
       if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
       event.preventDefault();
       closeHomeViewer();
       parent.location.hash=personRoute;
      };
      card.append(owner);
     }
     list.append(card);
    }
    section.hidden=false;
   }).catch(()=>{});
 }
 // #2368 2단계: 새 무대 찾기 — 우리 사이트 밖에서 같은 노래의 다른 무대를 서버 찾기(/api/ai-assist/find)로 찾는다.
 // 단추는 로그인한 사람이 자기 순간을 볼 때만 보인다(남의 비공개·공개 순간과 예시에는 보이지 않는다).
 {
  const section=vEl('mediaNewStageSectionHome'),find=vEl('mediaNewStageFindHome'),statusEl=vEl('mediaNewStageStatusHome'),list=vEl('mediaNewStageHome');
  section.hidden=true;statusEl.hidden=true;statusEl.textContent='';list.hidden=true;list.replaceChildren();find.disabled=false;find.textContent=t('moment.newStageButton');find.onclick=null;
  const tree=viewerTree();
  if(canFindNewStage({loggedIn,source:context.source,moment,ownTree:!!tree?.id})){
   section.hidden=false;
   const seq=viewerSequence;
   const setStatus=text=>{statusEl.textContent=text||'';statusEl.hidden=!text;};
   find.onclick=async()=>{
    if(find.disabled)return;
    find.disabled=true;list.replaceChildren();list.hidden=true;setStatus(t('moment.newStageSearching'));
    // 이 순간의 영상과 1단계에 이미 보이는 영상은 빼고 찾는다(서버 이름 그대로 exclude_video_ids).
    const shown=[...sameSongVideoIds,...[...vEl('mediaSameSongHome').querySelectorAll('[data-video-id]')].map(el=>el.dataset.videoId)];
    const excludeVideoIds=newStageExcludeVideoIds(moment,shown);
    let answer;
    try{answer=await findVideosBySpeech({moment_id:moment.id,exclude_video_ids:excludeVideoIds});}
    catch{answer={ok:false,reason:'unavailable',items:[]};}
    if(seq!==viewerSequence||!viewer.classList.contains('open'))return;
    find.disabled=false;
    if(!answer.ok){
     let key=answer.reason==='limit'?'moment.newStageLimited':answer.reason==='timeout'?'moment.newStageTimeout':answer.reason==='login'?'moment.newStageLogin':'moment.newStageFailed';
     if(answer.reason==='unavailable'){
      // 503이 꺼짐 때문인지 실패 때문인지 상태 읽기로 가른다(꺼짐이면 그 안내).
      const off=await fetch('/api/ai-assist/status',{headers:{accept:'application/json'}}).then(r=>r.ok?r.json():null).then(body=>!!body&&body.findEnabled!==true&&body.find!==true).catch(()=>false);
      if(seq!==viewerSequence||!viewer.classList.contains('open'))return;
      if(off)key='moment.newStageOff';
     }
     setStatus(t(key));return;
    }
    const items=(Array.isArray(answer.items)?answer.items:[]).filter(item=>item&&item.url&&item.videoId);
    if(!items.length){setStatus(t('moment.newStageEmpty'));return;}
    setStatus(answer.partial?t('moment.newStagePartial'):'');
    list.replaceChildren();
    for(const item of items){
     const card=document.createElement('div');card.className='media-pick-card media-stage-card';card.dataset.videoId=item.videoId;
     const thumb=document.createElement('span');thumb.className='media-pick-thumb';
     if(item.thumbnail){const im=document.createElement('img');im.alt='';im.referrerPolicy='no-referrer';im.src=item.thumbnail;thumb.append(im);}
     const copy=document.createElement('span');copy.className='media-pick-copy';
     const ttl=document.createElement('span');ttl.className='media-pick-title';ttl.textContent=item.title||item.url;copy.append(ttl);
     if(item.channel){const ch=document.createElement('span');ch.className='media-pick-why';ch.textContent=item.channel;copy.append(ch);}
     if(item.why){const why=document.createElement('span');why.className='media-pick-why media-stage-why';why.textContent=item.why;copy.append(why);}
     const add=document.createElement('button');add.type='button';add.className='media-stage-add';add.textContent=t('moment.newStageAdd');add.setAttribute('aria-label',t('moment.newStageAdd')+': '+(item.title||item.url));
     // 담기는 지금 담기 흐름(주소를 채운 쉬운 추가 확인)을 그대로 쓴다 — 자동으로 담지 않는다.
     add.onclick=()=>{const url=item.url;closeHomeViewer();parent.postMessage({type:MSG.write,mode:'new',url},location.origin);};
     card.append(thumb,copy,add);list.append(card);
    }
    list.hidden=false;
   };
  }
 }
 // #818 1단계: 같은 노래의 다른 무대 — 자세히 창 아래 칸. 추천이 없으면 숨긴다(자리는 비워 두지 않는다).
 {
  const section=vEl('mediaPicksSectionHome'),list=vEl('mediaPicksHome');
  section.hidden=true;list.replaceChildren();
  const seq=viewerSequence;
  const vid=youtubeIdFrom(moment.url||moment.externalUrl||'');
  const shareId=moment.shareId||'';
  const params=new URLSearchParams({limit:'5'});
  if(vid){params.set('videoId',vid);params.set('excludeVideoId',vid);}
  if(shareId&&moment.id){params.set('shareId',shareId);params.set('momentId',moment.id);}
  if(!shareId&&!vid)params.set('tag','');
  fetch(`/api/public/fan-picks?${params.toString()}`,{headers:{accept:'application/json'}})
   .then(r=>r.ok?r.json():null)
   .then(body=>{
    if(seq!==viewerSequence||!viewer.classList.contains('open'))return;
    const items=(body?.items||[]).filter(it=>it&&it.videoId&&it.videoId!==vid).slice(0,5);
    if(!items.length)return;
    list.replaceChildren();
    for(const item of items){
     const btn=document.createElement('button');btn.type='button';btn.className='media-pick-card';
     btn.dataset.videoId=item.videoId;
     if(item.shareId)btn.dataset.shareId=item.shareId;
     if(item.momentId)btn.dataset.momentId=item.momentId;
     const thumb=document.createElement('span');thumb.className='media-pick-thumb';
     if(item.thumbnail){const im=document.createElement('img');im.alt='';im.referrerPolicy='no-referrer';im.src=item.thumbnail;thumb.append(im);}
     const copy=document.createElement('span');copy.className='media-pick-copy';
     const ttl=document.createElement('span');ttl.className='media-pick-title';ttl.textContent=item.title||t('moment.sameSongStage');
     const why=document.createElement('span');why.className='media-pick-why';
     why.textContent=item.fanCount>0?t('home.fanCount',{count:item.fanCount}):(item.aiCount>0?t('home.aiPick'):'');
     copy.append(ttl,why);btn.append(thumb,copy);
     btn.setAttribute('aria-label',`${item.title||t('moment.sameSongStage')}. ${why.textContent}`);
     btn.onclick=()=>{
      const route=item.shareId?visitEntryRoute(item.shareId,{momentId:item.momentId||'',view:'book'}):'';
      closeHomeViewer();
      if(route)parent.location.hash=route;
     };
     list.append(btn);
    }
    section.hidden=false;
   }).catch(()=>{});
 }
 if(videoId){
  const showExternalOnly=()=>{if(sequence!==viewerSequence)return;visual.querySelector('iframe')?.remove();visual.classList.remove('lt-home-youtube-playing');img.hidden=!moment.image;play.hidden=true;external.hidden=false;external.textContent=`${externalView.label} ↗`;};
  const startEmbed=()=>{if(sequence!==viewerSequence||!viewer.classList.contains('open'))return;visual.querySelector('iframe')?.remove();visual.classList.add('lt-home-youtube-playing');
   const frame=document.createElement('iframe');frame.src=`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
   frame.allow='autoplay; encrypted-media; picture-in-picture';frame.allowFullscreen=true;frame.title=vEl('mediaTitleHome').textContent;img.hidden=true;play.hidden=true;visual.append(frame);};
  play.onclick=startEmbed;
  fetchVideoStatus(videoId).then(status=>{if(sequence!==viewerSequence||!viewer.classList.contains('open'))return;if(status==='noembed'||status==='private'||status==='gone'){showExternalOnly();return;}play.hidden=false;img.hidden=!moment.image;}).catch(()=>{if(sequence===viewerSequence)play.hidden=false;});
  addEventListener('message',event=>{if(sequence!==viewerSequence||!['https://www.youtube.com','https://www.youtube-nocookie.com'].includes(event.origin))return;let data=event.data;try{if(typeof data==='string')data=JSON.parse(data);}catch{return;}if(data?.event==='onError'&&[2,5,100,101,150,153].includes(Number(data.info)))showExternalOnly();},{signal:viewerSignal.signal});
 }
}
function openHomeViewer(moment,opener=null){
 if(!moment)return;
 const orbitDialog=shadow.querySelector('dialog');if(orbitDialog?.open)orbitDialog.close();
 const opening=!viewer.classList.contains('open');if(opening){viewerFocusObserver?.disconnect();clearTimeout(viewerFocusTimer);viewerOpener=opener||shadow.querySelector('.recent-open')||shadow.querySelector('.recent-card')||document.activeElement;}
 paintHomeViewer(moment);
 if(!opening)return;
 viewer.inert=false;viewer.classList.add('open');viewer.setAttribute('aria-hidden','false');homeHistory.open('viewer',closeHomeViewer);
 try{parent.postMessage({type:MSG.viewer,open:true},location.origin)}catch{}
 vEl('mediaCloseHome').focus();
}
function stepHomeDetail(direction){
 const connections=momentConnections(viewerMoment,viewerConnectionMoments()),next=direction<0?connections.parent:connections.next;if(!next)return;
 paintHomeViewer(next);viewerFocusFrame=requestAnimationFrame(()=>{viewerFocusFrame=0;const target=vEl('mediaTreeChipHome').closest('.mediaShell').querySelector(`[data-connected-dir="${direction<0?'prev':'next'}"]`);(target||vEl('mediaCloseHome')).focus();});
}
vEl('mediaCloseHome').onclick=closeHomeViewer;
vEl('mediaTreeChipHome').onclick=()=>{const moment=viewerMoment;if(!moment)return;closeHomeViewer();homeCtx.actions.openTree(moment.treeId,moment.id);};
vEl('mediaMoreHome').onclick=event=>{event.stopPropagation();const menu=vEl('mediaMoreMenuHome');menu.hidden=!menu.hidden;vEl('mediaMoreHome').setAttribute('aria-expanded',String(!menu.hidden));};
vEl('mediaConnectedHome').addEventListener('click',event=>{const button=event.target.closest('[data-connected-dir]');if(button)stepHomeDetail(button.dataset.connectedDir==='prev'?-1:1);});
viewer.addEventListener('click',event=>{if(event.target===viewer)closeHomeViewer();if(!event.target.closest?.('.mediaMoreWrap'))closeMoreMenu();});
scope.on(window,'keydown',event=>{
 if(!viewer.classList.contains('open'))return;
 if(event.key==='Escape'){event.preventDefault();if(!vEl('mediaMoreMenuHome').hidden)closeMoreMenu();else closeHomeViewer();return;}
 if(vEl('mediaMoreMenuHome').hidden&&event.key==='ArrowLeft'){event.preventDefault();stepHomeDetail(-1);}
 else if(vEl('mediaMoreMenuHome').hidden&&event.key==='ArrowRight'){event.preventDefault();stepHomeDetail(1);}
});
shadow.addEventListener('click',event=>{
 const card=event.target.closest?.('.recent-card');if(!card)return;
 if(event.target.closest?.('[data-recent-head],[data-recent-change],[data-recent-play],.memory-day'))return;
 event.stopPropagation();event.preventDefault();openHomeViewer(momentList?.recent||homeMomentChoice?.moment,card.querySelector('.recent-open'));
},true);
shadow.addEventListener('click',event=>{
 const floating=event.target.closest?.('.card');
 if(!floating||event.target.closest?.('[data-lt-title-edit],a[href]'))return;
 // #1951: 카드는 자기 순간(궤도가 카드에 심은 data-id)만 연다. 예전에는 카드 글자에 다른 순간의 제목이 들어 있으면
 // 그 순간을 먼저 집어('봄 소풍' 카드가 '봄'을 열었다) 제목이 같거나 겹치는 순간에서 다른 순간이 열렸다.
 const id=floating.dataset.id||'';
 const pool=[...(momentList?.entries||[]),...(ORBIT_EXAMPLE?.moments||[])];
 const moment=id?pool.find(entry=>entry.id===id):null;
 if(!moment)return;
 event.stopPropagation();event.preventDefault();openHomeViewer(moment,floating.querySelector('.surface')||floating);
},true);
// 261116 PR 2: 오른쪽 위 '순간 목록' 단추는 없앤다 — 목록 입구는 가운데 세트 첫 단추로 옮겼다.
shadow.querySelector('.top-actions > .menuBtn[data-do="index"]')?.remove();
// #380(2026-11-11): 가운데 세 버튼 — 자리·개수 그대로, 남은 폭을 똑같이 나눠 세 폭 동일(가장 긴 글자 기준 고정), 로그인 후 상태 한 줄.
const centerStyle=document.createElement('style');
// 버튼 폭(대표 2026-11-13): 세 개일 때의 폭(약 176px)을 넘지 않게 묶는다 — 두 개면 265px씩 늘어나 둔해 보였다.
// 휴대폰: 줄을 꽉 채우지 않는다. 두 개는 나란히(사이 10px), 세 개는 세로로 쌓되 폭 240px까지만 — 양옆과 버튼 사이에 여백을 둔다.
centerStyle.textContent='.center .actions{gap:10px}.center .actions .subtleBtn{flex:1 1 0%;max-width:176px;min-width:0;overflow-wrap:anywhere;text-align:center;line-height:1.15}@media (max-width:480px){.center .actions{gap:10px}.center .actions .subtleBtn{max-width:150px}.center .actions[data-count="3"]:not([data-inline]){flex-direction:column;align-items:center}.center .actions[data-count="3"]:not([data-inline]) .subtleBtn{flex:0 0 auto;width:100%;max-width:240px}}';
shadow.append(centerStyle);
// 2026-11-07 테마 A/B: 첫 화면 오른쪽 위 도구 줄의 버튼 하나로 밤/정원을 바꾼다. 저장 키는 셸과 같다(lt41.theme).
// 정원 색은 public/v41/identity.css의 정원 블록에만 있고, 그 파일을 그림자 루트에도 넣어 :host 규칙을 쓴다.
// 문서에서 이미 읽은 같은 출처의 스타일을 그림자 영역에도 첫 그림 전에 적용한다.
// 글꼴 가져오기는 문서에서 처리했으므로 다시 요청하지 않는다.
const identitySheet=document.querySelector('link[href="/v41/identity.css"]')?.sheet;
if(identitySheet){
 const themeStyle=document.createElement('style');
 themeStyle.textContent=Array.from(identitySheet.cssRules).filter(rule=>rule.type!==CSSRule.IMPORT_RULE).map(rule=>rule.cssText).join('\n');
 shadow.append(themeStyle);
}else{
 const themeStyle=document.createElement('link');themeStyle.rel='stylesheet';themeStyle.href='/v41/identity.css';shadow.append(themeStyle);
}
// 셸(계정 메뉴)이 이 문서의 html에 속성을 바꾸면 그림자 루트의 호스트와 버튼 글자를 맞춘다.
scope.observe(new MutationObserver(()=>syncTheme(readTheme(localStorage))),document.documentElement,{attributes:true,attributeFilter:['data-lt-theme']});
// 2026-11-05: 공통 헤더가 워드마크·둘러보기·로그인을 맡으므로 첫 화면 안의 것은 숨기고, 고유 버튼(움직임 멈춤·순간 목록)은 다른 화면의 도구 줄과 같은 자리(오른쪽 위)에 둔다.
const identity=document.createElement('style');
// #2225: 글꼴 스택의 원본은 identity.css의 --lt-ui 한 곳(보정 폴백 포함)이다. 그림자 안에서는 문서 루트의
// --lt-ui가 상속되므로 토큰을 그대로 읽고, identity가 늦으면 예전 값을 임시로 쓴다.
identity.textContent=`:host{--ui:var(--lt-ui,'Pretendard Variable',Pretendard,system-ui,sans-serif)}.app{font-family:var(--ui)}.actions .subtleBtn{font-size:14px}.center .center-note{font-size:13px}.menuBtn{font-size:14px}.topbar .brand{display:none}.topbar{justify-content:flex-end;padding:12px 28px}.top-actions>.home-community,.top-actions>[data-home-account]{display:none}`;
shadow.append(identity);
// 2026-11-08 #213 2번: 도구 줄 버튼은 둘(보기·순간 목록)이고, 시각 높이 36·누르는 영역 44로 맞춘다.
const cardUI=document.createElement('style');
cardUI.textContent=`.top-actions>.menuBtn{position:relative;min-height:44px;display:inline-flex;align-items:center;padding-block:0}.top-actions>.menuBtn:after{content:'';position:absolute;inset:0;border-radius:999px}[data-home-account],.home-community{display:none}`;
shadow.append(cardUI);
// #380(2026-11-11): 로그인 전 [＋ 첫 순간 추가·둘러보기·어떻게 쓰나요] / 로그인 후 [＋ 순간 추가·둘러보기](#426: 세 번째 자리는 숨김, 최근 순간 카드가 "이어 보기"를 대신).
// 로그인 전이면 지금 두 줄 그대로, 로그인 후면 상태에 따라 큰 제목 아래 둘째 줄도 함께 갱신한다(아래 상태 블록).
const centerButtons=[...shadow.querySelectorAll('.center .actions button')];
const centerPlan=applyHomeCenter(centerButtons,presentation.centerState);
if(confirmedTreeZero){
 centerButtons[0].dataset.do='new';centerButtons[0].textContent=t('home.firstMomentAdd');centerButtons[0].classList.add('primary-cta');
 centerButtons[1].dataset.do='example';centerButtons[1].textContent=t('home.exampleBrowse');centerButtons[1].classList.remove('primary-cta');
 centerButtons[2].hidden=true;
}
// #1246: the public-tree entrance has its own outline compass, not a filled action.
const exploreButton=centerButtons.find(button=>button.dataset.do==='community');
if(exploreButton){
 const ns='http://www.w3.org/2000/svg';
 const compass=document.createElementNS(ns,'svg');
 for(const [key,value] of Object.entries({viewBox:'0 0 24 24','aria-hidden':'true',focusable:'false',class:'home-compass',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round'}))compass.setAttribute(key,value);
 const circle=document.createElementNS(ns,'circle');circle.setAttribute('cx','12');circle.setAttribute('cy','12');circle.setAttribute('r','9');
 const needle=document.createElementNS(ns,'path');needle.setAttribute('d','M16 8l-2.5 5.5L8 16l2.5-5.5L16 8Z');
 compass.append(circle,needle);exploreButton.prepend(compass);
}
const byDo=name=>centerButtons.find(b=>b.dataset.do===name);
// 보이는 버튼 수를 표시한다(위 버튼 폭 규칙이 쓴다). 로그인 세트는 390에서도 한 줄(data-inline — 옛 세로 쌓기는 로그아웃만).
const actionsRow=shadow.querySelector('.center .actions');
actionsRow?.setAttribute('data-count',String(centerButtons.filter(b=>!b.hidden&&b.style.display!=='none').length));
if(hasMoments)actionsRow?.setAttribute('data-inline','');
// '순간 목록' → 궤도의 목록 창(전체). 둘러보기 → 기존 community. '어떻게 쓰나요'(#635)는 같은 첫 화면의 안내 패널(orbit-dialog·showModal 틀)을 연다.
const momentsButton=byDo('moments');if(momentsButton)momentsButton.onclick=()=>orbit?.index?.('all');
const communityButton=byDo('community');if(communityButton)communityButton.onclick=()=>homeCtx.actions.community();
const guideButton=byDo('guide');if(guideButton)guideButton.onclick=()=>openGuide();
// 2026-11-14 대표 결정: 로그인한 첫 화면 셋째 단추 '내 트리'는 내 트리 목록(책장)으로 간다.
const treesButton=byDo('trees');if(treesButton)treesButton.onclick=()=>homeCtx.actions.navigate('trees');
// #635: '어떻게 쓰나요' 안내 패널 — 기존 패널 틀(orbit-dialog·showModal·닫기 단추·포커스 되돌리기)을 그대로 쓴다.
// 새 화면·새 경로는 만들지 않는다. 궤도는 창이 열려 있는 동안 멈춘다(orbit.js의 dialog 규칙과 같다).
let motionPaused=false;
const guideDialog=document.createElement('dialog');
guideDialog.className='orbit-dialog';
guideDialog.setAttribute('data-lt-news-overlay','');
/* #635 PR B: guideStyle의 모든 규칙은 #guidePanel로 적힌다 — id가 없으면 패딩·테마 규칙이 통째로 무시됐다(내용이 테두리에 붙은 원인). */
guideDialog.id='guidePanel';
/* 단추는 오른쪽 아래로 모으고(justify-content:flex-end), 주 단추('첫 순간 추가')를 오른쪽 끝에 둔다 — 탭 순서도 보이는 순서와 같게 DOM 순서를 바꾼다. */
/* #1942 30번: 닫기는 다른 창과 같은 44px 동그라미 ×(공통 .close 규칙), 주 단추 이름은 순간이 있으면 '순간 추가'. */
function paintGuide(){
 guideDialog.setAttribute('aria-label',t('news.helpTitle'));
 guideDialog.innerHTML=`<button class="close" data-do="guide-close" aria-label="${t('news.helpCloseAria')}">×</button><div class="guide-body"><h2 tabindex="-1">${t('news.helpTitle')}</h2><ol class="guide-list"><li>${t('news.helpStep1')}</li><li>${t('news.helpStep2')}</li><li>${t('news.helpStep3')}</li><li>${t('news.helpStep4',{count:DISCOVER_MIN_MOMENTS})}</li></ol><div class="detail-buttons"><button data-do="guide-community">${t('header.homeBrowse')}</button><button class="primary-cta" data-do="guide-new">${hasMoments?t('news.helpAddMoment'):t('news.helpFirstMoment')}</button></div><div class="guide-policy"><a href="https://auth.padiem.net/privacy#lovetree" target="_blank" rel="noopener">${t('shell.privacy')}</a><a href="https://auth.padiem.net/terms" target="_blank" rel="noopener">${t('shell.terms')}</a></div></div></div>`;
 paintPolicyLinks(guideDialog,readTheme(localStorage));
}
paintGuide();
try{onLangChange(paintGuide);}catch{}try{onLangChange(paintHomeDocLang);}catch{}
shadow.append(guideDialog);
const guideStyle=document.createElement('style');
guideStyle.textContent=`#guidePanel{word-break:keep-all}#guidePanel .guide-body{padding:42px;max-width:620px;margin:0 auto}#guidePanel h2{margin:0 0 18px;font-size:26px;outline:none;width:fit-content;max-width:100%}/* #662: 제목 상자가 창 폭을 통째로 차지해 닫기 단추 영역과 포개졌다 — 글자 폭만큼만. */.guide-list{margin:0;padding:0;list-style:none;counter-reset:guide;display:grid;gap:12px}.guide-list li{counter-increment:guide;display:flex;gap:12px;align-items:baseline;font-size:15px;line-height:1.7;color:#d9d2e2}.guide-list li::before{content:counter(guide);flex:0 0 auto;min-width:26px;min-height:26px;display:inline-grid;place-items:center;border:1px solid #615364;border-radius:50%;color:#e8b8c9;font-size:12px}#guidePanel .detail-buttons{margin-top:24px;justify-content:flex-end}/* 처리방침·약관 링크(2026-11-16): 단추 줄 아래 작은 글씨, 새 창. 누름 영역 44px. */#guidePanel .guide-policy{margin-top:18px;display:flex;gap:16px;justify-content:center}#guidePanel .guide-policy a{min-height:44px;display:inline-flex;align-items:center;font-size:14px;letter-spacing:.04em;color:#a99fb5;text-decoration:underline;text-underline-offset:3px}:host([data-lt-theme=garden]) #guidePanel .guide-policy a{color:var(--lt-muted)}:host([data-lt-theme=garden]) #guidePanel{background:var(--lt-paper);color:var(--lt-ink);border-color:var(--lt-line)}:host([data-lt-theme=garden]) #guidePanel h2{color:var(--lt-ink)}:host([data-lt-theme=garden]) .guide-list li{color:var(--lt-muted)}:host([data-lt-theme=garden]) .guide-list li::before{border-color:var(--lt-gold-line);color:var(--lt-gold-ink)}:host([data-lt-theme=garden]) #guidePanel .detail-buttons button{background:var(--lt-paper);color:var(--lt-ink);border-color:var(--lt-line)}:host([data-lt-theme=garden]) #guidePanel .primary-cta{background:var(--lt-primary);color:var(--lt-primary-ink);border-color:var(--lt-primary)}:host([data-lt-theme=garden]) #guidePanel .close{background:var(--lt-paper);color:var(--lt-ink);border-color:var(--lt-line)}`;
shadow.append(guideStyle);
let guideOpener=null;
function openGuide(fromMenu=false){
 guideOpener=fromMenu?null:(shadow.activeElement||guideButton);
 if(!guideOpener){try{const d=parent.document;guideOpener=d.activeElement?.tagName==='IFRAME'?null:d.activeElement;if(!guideOpener||guideOpener===d.body||!guideOpener.getClientRects().length)guideOpener=d.getElementById('account-avatar')?.getClientRects().length?d.getElementById('account-avatar'):d.getElementById('mobile-more');}catch{}}
 openDialog(guideDialog);
 orbit?.motion?.set?.(true);
 /* #635 PR B: 처음 포커스는 닫기 단추가 아니라 패널 제목으로 둔다 — 닫기에 프로그램 포커스가 가면
    마우스·터치로 열어도 두꺼운 포커스 테두리가 바로 보였다. 제목(tabindex=-1)은 테두리가 없고,
    단추들의 포커스 테두리는 이미 :focus-visible 규칙이라 키보드로 탐색할 때만 보인다. */
 guideDialog.querySelector('h2')?.focus();
}
guideDialog.addEventListener('close',()=>{guideOpener?.focus?.();orbit?.motion?.set?.(motionPaused);});
guideDialog.addEventListener('click',e=>{
 if(e.target===guideDialog){if(isDialogBackdrop(guideDialog,e))closeDialog(guideDialog);return;}/* 바깥 누르면 닫는다(공통 틀) */
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.do==='guide-close')closeDialog(guideDialog);
 /* 로그아웃이면 첫 단추와 같은 로그인 안내, 로그인했으면 가운데 순간 추가와 같은 창을 연다(#1942 30번 — 로그인한 회원도 로그인 안내로 보냈다). */
 else if(b.dataset.do==='guide-new'){closeDialog(guideDialog);if(loggedIn)homeCtx.actions.requestMoment(confirmedTreeZero?'new':'add');else homeCtx.actions.start();}
 else if(b.dataset.do==='guide-community'){closeDialog(guideDialog);homeCtx.actions.community();}
});
// #481 L10: lt41-login-focus는 보내는 쪽이 없는 고아 수신기였다(셸에 postMessage 없음) —
// 그 수신기와, 그 수신기만 쓰던 loginFocusButton 추적을 함께 지운다.
// 로그아웃 첫 버튼은 로그인/가입으로.
{
  const first=centerButtons[0];
  if(!hasMoments)first.onclick=confirmedTreeZero?event=>{event.stopPropagation();homeCtx.actions.collect();}:loggedIn?()=>homeCtx.actions.add():homeCtx.actions.start;
}
// 예시 모드는 궤도의 기존 안내를 그대로 두고, 나머지는 계획의 문구를 쓴다(빈 문자열이면 숨김).
// #1204: the bottom guidance row was removed; keep home actions initialization independent of it.
// 261116 PR 2(대표 확정): 큰 제목 아래 둘째 줄 안내(옛 정리 알림·첫 순간 안내)는 치웠다 —
// 그 자리(글귀 바로 아래)에 '+ 순간 추가' 단추(밝은 채움)가 온다. 로그인 상태만 — 로그아웃은 지금처럼 둔다.
if(hasMoments){
 const quote=shadow.querySelector('.center > p:not(.center-note)');
 const addTop=document.createElement('button');
 addTop.type='button';addTop.className='subtleBtn primary-cta home-add-top';
 addTop.textContent=t('shell.writeAdd');
 addTop.onclick=()=>homeCtx.actions.add();
 quote?.after(addTop);
}
// ── 261116 PR 2: 카드 모드 저장·머리글 메뉴·가운데 카드 아래 정보 줄 ─────────────────────
const isPinnedMoment=c=>!!c&&homeMomentValue.mode==='pin'&&homeMomentValue.momentId===c.id&&homeMomentValue.treeId===c.treeId;
const setHomeMoment=(next,{notifyParent=true}={})=>{
 homeMomentValue=normalizeHomeMoment(next);
 if(homeMomentValue.mode!=='day')dismissMemoryDay(localStorage);
 // #1696: 셸을 통해 열었으면 계정/기기 쓰기는 셸의 공용 함수 한 곳에 맡긴다.
 // 셸 없이 열린 독립 화면에서는 예전처럼 기기 선택을 보관한다.
 let shellConnected=false;
 try{shellConnected=parent!==window&&!!parent.document.getElementById('view')}catch{}
 if(!shellConnected)writeViewCache(localStorage,'homeMoment',homeMomentValue);
 try{if(shellConnected&&notifyParent)parent.postMessage({type:MSG.homeMoment,value:homeMomentValue},location.origin)}catch{}
 const picked=homeMomentPick(momentList?.entries,homeMomentValue,{day:homeMomentCandidate(context.trees),memoryDay:activeMemoryDay(context.trees),trees:momentList?.trees||[],seed:homeRerollSeed||undefined});
 homeMemoryKind=picked.memoryDayKind||null;
 homeMemoryMoment=picked.memoryDayKind?picked.moment:null;
 // #2311: 지금 화면에 보이는 카드를 기록해 둔다 — ↻가 '화면의 순간과 다른 순간'을 고르는 기준이 된다.
 if(momentList)momentList.recent=picked.moment;
 orbit?.recent?.set(picked.moment);
 paintMemoryCard();
 setHomePortrait(picked.moment);
 closeRecentMenu();
};
 let recentMenu=null,recentMenuOpener=null;
 function closeRecentMenu(){
  const menu=recentMenu,opener=recentMenuOpener;
  recentMenu=null;recentMenuOpener=null;
  if(menu){try{if(menu.open)menu.close();}catch{} menu.remove();}
  if(opener)opener.setAttribute('aria-expanded','false');
 }
 function openRecentMenu(button){
  closeRecentMenu();
  recentMenuOpener=button;button.setAttribute('aria-expanded','true');
  recentMenu=document.createElement('dialog');recentMenu.className='recent-menu';recentMenu.setAttribute('aria-label',t('home.cardPickerTitle'));
  const list=document.createElement('div');list.className='recent-menu-list';list.setAttribute('role','menu');
  for(const item of homeMomentMenu(homeMomentValue,{trees:momentList?.trees||[]})){
   const head=document.createElement('button');head.type='button';head.setAttribute('role','menuitemradio');
   head.setAttribute('aria-checked',String(homeMomentValue.mode===item.mode));head.textContent=item.label;
   if(item.mode!=='tree')head.dataset.mode=item.mode;
   if(item.disabled)head.disabled=true;
   head.onclick=()=>{closeRecentMenu();if(item.disabled||item.mode==='tree')return;homeRerollMoment=null;setHomeMoment({mode:item.mode,momentId:item.mode==='pin'?homeMomentValue.momentId:'',treeId:item.mode==='pin'?homeMomentValue.treeId:''});};
   list.append(head);
   if(item.mode==='tree'){for(const tree of item.trees){
    const tb=document.createElement('button');tb.type='button';tb.className='recent-menu-sub';tb.setAttribute('role','menuitemradio');
    tb.setAttribute('aria-checked',String(homeMomentValue.mode==='tree'&&homeMomentValue.treeId===tree.id));tb.textContent=tree.label;
    tb.onclick=()=>{closeRecentMenu();homeRerollMoment=null;setHomeMoment({mode:'tree',treeId:tree.id});};
    list.append(tb);
   }}
  }
  recentMenu.append(list);
  recentMenu.addEventListener('click',event=>{if(event.target===recentMenu)closeRecentMenu();});
  recentMenu.addEventListener('cancel',event=>{event.preventDefault();const opener=recentMenuOpener;closeRecentMenu();opener?.focus();});
  shadow.append(recentMenu);
  recentMenu.showModal();
  const card=shadow.querySelector('.recent-card'),rect=card?.getBoundingClientRect(),menu=recentMenu.getBoundingClientRect();
  if(rect&&menu){
   const width=Math.ceil(menu.width),height=Math.ceil(menu.height);
   let left=Math.round(rect.left+rect.width/2-width/2),top=Math.round(rect.top-height-6);
   if(top<8)top=Math.round(rect.bottom+6);
   if(top+height>document.documentElement.clientHeight-8)top=Math.max(8,Math.round(document.documentElement.clientHeight-height-8));
   if(top<8)top=8;
   left=Math.max(8,Math.min(left,document.documentElement.clientWidth-width-8));
   recentMenu.style.left=`${left}px`;
   recentMenu.style.setProperty('--recent-menu-top',`${top}px`);
  }
  recentMenu.querySelector('button:not([disabled])')?.focus();
 }
  // ↻ 다른 순간: 창 없이 바로 바뀐다. 무작위 범위에서 지금 순간이 아닌 것을 고른다(씨를 바꿔 다시 고른다).
  function rerollHomeCard(){
   const entries=momentList?.entries||[];if(entries.length<2)return;
   const pickWith=seed=>homeMomentPick(entries,{mode:'random'},{day:homeMomentDay,trees:momentList?.trees||[],seed}).moment;
   // #2311: '지금 화면에 보이는 순간'과 다른 순간을 고른다 — 상태로 다시 계산하면 목록 갱신 뒤에 화면과 어긋난다.
   const current=momentList?.recent;
   let next=null;
   for(let i=0;i<20;i++){homeRerollCount+=1;homeRerollSeed=`reroll-${homeRerollCount}`;next=pickWith(homeRerollSeed);if(next&&next.id!==current?.id)break;}
   // #2311: 이번에 고른 순간을 기록해 둔다 — 목록이 갱신돼도 이 순간을 유지한다.
   if(next)homeRerollMoment={treeId:next.treeId,id:next.id};
   if(homeMomentValue.mode==='random')setHomeMoment(homeMomentValue,{notifyParent:false});else setHomeMoment({mode:'random'});
  }
  shadow.addEventListener('click',event=>{
   if(event.target.closest?.('[data-recent-change]')){if(recentMenu)closeRecentMenu();rerollHomeCard();return;}
   const head=event.target.closest?.('[data-recent-head]');
   if(head){if(recentMenu)closeRecentMenu();else openRecentMenu(head);return;}
  });
// #942·#1087: 숫자는 단추 바로 아래 두 줄로 둔다. 공개 집계는 기존 API를 재사용한다.
const countLines=new Map();
for(const button of centerButtons){
 if(button.hidden)continue;
 const group=document.createElement('div');group.className='home-action-group';
 button.before(group);group.append(button);
 const line=document.createElement('div');line.className='home-count';line.hidden=true;line.setAttribute('data-lt-keep-clear','');
 // #1246: reserve both public-stat rows before the request completes, including on failure.
 if(button.dataset.do==='community')line.setAttribute('data-reserve','');
 group.append(line);countLines.set(button.dataset.do,line);
}
function countItem(name,count,label,action){
 const node=document.createElement(action?'button':'span');node.className='home-count-item';
 const nameCell=document.createElement('span');nameCell.className='home-count-name';nameCell.textContent=name;
 const valueCell=document.createElement('span');valueCell.className='home-count-value';valueCell.textContent=count===null?'…':formatCount(count);
 if(count===null)valueCell.setAttribute('aria-label',t('home.countChecking'));
 if(count===0)valueCell.classList.add('home-count-value-zero');
 node.append(nameCell,' ',valueCell);
 if(action){node.type='button';node.setAttribute('aria-label',label);node.onclick=action;if(count===null)node.disabled=true;}
 else if(count===0&&label)valueCell.setAttribute('aria-label',label);
 return node;
}
// 모아둔 순간이 0개여도 줄은 그대로 보인다 — 누를 수 없고 숫자만 흐리게 둔다(countItem이 맡는다).
const inboxCountItem=count=>count?{name:t('home.countInbox'),count,label:t('home.countInboxTidy',{count}),action:()=>homeCtx.actions.cleanup()}:{name:t('home.countInbox'),count:0,label:t('home.countInboxEmpty'),action:null};
function showCount(key,items){
 const line=countLines.get(key);if(!line)return;
 line.replaceChildren();
 for(let i=0;i<2;i+=1){
  const row=document.createElement('span');row.className='home-count-line';
  const item=items[i];
  if(item)row.append(countItem(item.name,item.count,item.label,item.action));
  line.append(row);
 }
 line.hidden=false;return line;
}
// #1109: 셸이 같은 화면에서 상태만 바꿨을 때 프레임을 다시 띄우지 않고 숫자·최근 순간만 제자리에서 고친다.
function refreshCountsFromParent(){
 const fresh=parent.LT41?.trees;
 if(!Array.isArray(fresh))return false;
 context.trees=fresh;
 if(mode!=='example'&&mode!=='popular'){
  const media=globalThis.LTMedia?.currentContext?.();
  const nextYoutube={describe:youtube.describe,auto:globalThis.LTMedia?.autoLoadMedia?.(media?.source,media?.owned)===true||youtube.auto};
  const next=homeCardsPlan({mode,loggedIn,context,popular,youtube:nextYoutube});
  // #1951: 처음 그릴 때(위 cardsPlan)처럼 이 기기에서 '사라진 영상'으로 기록된 순간은 후보에서 뺀다. 빼지 않으면 그 영상이 후보에 있을 때
  // 저장 알림마다 구성이 달라 보여 첫 화면이 다시 뜬다.
  next.cards=next.cards.filter(available);
  const anyDialogOpen=[...document.querySelectorAll('dialog')].some(d=>d.open)||[...(document.querySelector('#orbit')?.shadowRoot?.querySelectorAll('dialog')||[])].some(d=>d.open);
  if(cardsPlanKey(next)!==initialCardsPlanKey&&!anyDialogOpen){location.reload();return true;}
 }
 const inbox=fresh.find(t=>t?.inbox===true),inboxCount=inbox?.moments?.length||0;
 const total=fresh.reduce((n,t)=>n+(t?.moments?.length||0),0);
 if(!total)return true;
 showCount('moments',[
  {name:t('home.countMoments'),count:total,label:t('home.countMomentsOpen',{count:total}),action:openMoments},
  inboxCountItem(inboxCount)
 ]);
 const publicRow=countLines.get('trees')?.lastElementChild;
 const treeCount=showCount('trees',[{name:t('home.countMyTrees'),count:fresh.length,label:t('home.countMyTreesOpen',{count:fresh.length}),action:openTrees},null]);
 if(publicRow&&treeCount)treeCount.lastElementChild.replaceWith(publicRow);
  // 처음 그릴 때와 같은 길로 다시 고른다 — 머리글까지 넘겨야 같은 마크업·글자 크기로 그려진다.
  const media=globalThis.LTMedia?.currentContext?.();
  youtube.auto=globalThis.LTMedia?.autoLoadMedia?.(media?.source,media?.owned)===true;
  const trees=momentListTrees(fresh),entries=momentListEntries({trees:fresh,youtube}).filter(available);
  // #2311: ↻로 고른 순간은 목록이 갱신돼도 유지한다 — 갱신이 씨 없이 다시 고르면 고른 값이 '오늘의 무작위'로 지워진다.
  // 고른 순간이 갱신된 목록에 없을 때만(사라졌을 때만) 다시 고른다. 하루 씨 규칙 자체는 그대로 둔다.
  const kept=homeRerollMoment?entries.find(entry=>entry.treeId===homeRerollMoment.treeId&&entry.id===homeRerollMoment.id):null;
  if(homeRerollMoment&&!kept)homeRerollMoment=null;
  const picked=kept?{moment:kept}:homeMomentPick(entries,homeMomentValue,{day:homeMomentCandidate(fresh),memoryDay:activeMemoryDay(fresh),trees});
  homeMemoryKind=picked.memoryDayKind||null;
  homeMemoryMoment=picked.memoryDayKind?picked.moment:null;
  if(momentList){momentList.trees=trees;momentList.entries=entries;momentList.recent=picked.moment;}
  if(picked.moment){orbit?.recent?.set(picked.moment);paintMemoryCard();setHomePortrait(picked.moment);}
  // #2248: 열린 창의 순간을 고쳤으면 창도 고친 내용으로 다시 그린다. 같은 순간이 사라졌으면 창을 닫는다.
  if(viewerMoment&&viewer.classList.contains('open')){
   const same=entries.find(entry=>entry.key===viewerMoment.key);
   if(!same)closeHomeViewer();
   else if(JSON.stringify(same)!==JSON.stringify(viewerMoment))paintHomeViewer(same);
  }
  return true;
}
const inboxTree=(Array.isArray(context.trees)?context.trees:[]).find(t=>t?.inbox===true);
const inboxCount=inboxTree?.moments?.length||0;
const totalCount=momentList?.entries?.length||0;
const openMoments=()=>orbit?.index?.('all');
const openTrees=()=>homeCtx.actions.navigate('trees');
const openPublicTrees=()=>homeCtx.actions.navigate('trees','public');
// #2372: 공개 트리 수는 처음 한 번만 읽으면 카드에서 공개를 고른 뒤에도 0에 머문다 — 공개 전환이 끝나면 다시 읽는다.
function refreshPublicTreeCount(){(async()=>{try{
 const answer=await fetch('/api/shares',{headers:{accept:'application/json'}});
 if(!answer.ok)return;
 const body=await answer.json();
 const ids=new Set((Array.isArray(body?.shares)?body.shares:[]).filter(s=>s?.status==='active').map(s=>s.treeId).filter(Boolean));
 const n=ids.size;
 showCount('trees',[
  {name:t('home.countMyTrees'),count:momentList?.trees?.length||0,label:t('home.countMyTreesOpen',{count:momentList?.trees?.length||0}),action:openTrees},
  {name:t('home.countMyPublicTrees'),count:n,label:t('home.countMyPublicTreesOpen',{count:n}),action:openPublicTrees}
 ]);
}catch{ /* 공개 트리 수를 못 받으면 둘째 줄은 빈 자리로 둔다. */ }})();}
if(hasMoments){
 showCount('moments',[
  {name:t('home.countMoments'),count:totalCount,label:t('home.countMomentsOpen',{count:totalCount}),action:openMoments},
  inboxCountItem(inboxCount)
 ]);
 showCount('trees',[
  {name:t('home.countMyTrees'),count:momentList?.trees?.length||0,label:t('home.countMyTreesOpen',{count:momentList?.trees?.length||0}),action:openTrees},
  // #2122: 응답 전에는 0이라고 단정하지 않고 숫자 자리를 예약한다.
  {name:t('home.countMyPublicTrees'),count:null,label:t('home.countMyPublicTreesChecking'),action:openPublicTrees}
 ]);
 refreshPublicTreeCount();
}
(async()=>{const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),8000);try{
 const answer=await fetch('/api/community/stats',{headers:{accept:'application/json'},signal:ctrl.signal});
 if(!answer.ok)return;
 const stats=await answer.json();
 const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
 if(!valid(stats?.trees)||(!hasMoments&&!valid(stats?.moments)))return;
 const allTreesName=t('home.countAllTrees'),allMomentsName=t('home.countAllMoments'); // #2624: 공개 트리 실제 수라 로그인 여부와 무관하게 같은 이름이다.
 showCount('community',[
  {name:allTreesName,count:stats.trees,label:t('home.countAllTreesGo',{name:allTreesName,count:stats.trees}),action:()=>homeCtx.actions.community('trees')},
  {name:allMomentsName,count:stats.moments,label:t('home.countAllMomentsGo',{name:allMomentsName,count:stats.moments}),action:()=>homeCtx.actions.community('moments')}
 ]);
 }catch{ /* 집계를 받지 못하면 해당 줄만 숨긴다. */ }finally{clearTimeout(timer);}})();
const infoStyle=document.createElement('style');
infoStyle.textContent=`.home-add-top{margin-top:12px;font-size:15px;pointer-events:auto;width:122px}@media(max-width:650px){.home-add-top{font-size:14px}}
.center .actions{gap:18px;align-items:flex-start;flex-wrap:nowrap}
.center .actions .home-action-group{flex:1 1 0%;max-width:132px;min-width:0;display:flex;flex-direction:column;align-items:stretch;gap:4px}
.center .actions .home-action-group .subtleBtn{flex:none;width:100%;max-width:none;box-sizing:border-box;height:44px;white-space:nowrap;overflow-wrap:normal}
.home-count{display:block;font-size:12px;line-height:15px;min-height:32px;white-space:nowrap;color:var(--lt-muted)}
.home-count-line{display:block;min-height:15px;line-height:15px}
/* #1446: 두 줄이 붙어 보이지 않게 2px 띄운다. */
.home-count-line + .home-count-line{margin-top:var(--lt-home-count-row-gap,2px)}
.home-count[hidden]{display:none}
.home-count[data-reserve][hidden]{display:block;visibility:hidden;min-height:var(--lt-home-count-reserve,96px)}
.home-count-item{display:flex;align-items:baseline;justify-content:space-between;gap:4px;width:100%;min-width:0;white-space:nowrap}
.home-count-name{color:var(--lt-muted);text-align:left}
.home-count-value{color:var(--lt-pearl);font-weight:700;font-variant-numeric:tabular-nums;text-align:right}
.home-count-value.home-count-value-zero{color:var(--lt-muted);font-weight:400}
.home-count button{font:inherit;font-size:13px;line-height:inherit;padding:0;border:0;background:none;cursor:pointer;pointer-events:auto;text-decoration:none}
.home-count button:hover{text-decoration:underline;text-underline-offset:3px}
.home-count button:focus-visible{outline:2px solid #e8b8c9;outline-offset:2px;border-radius:4px}
@media(max-width:480px){.center .actions:not([data-inline]){flex-direction:column;align-items:center}.center .actions:not([data-inline]) .home-action-group{flex:none;width:100%;max-width:240px}.center .actions[data-inline] .home-action-group{max-width:150px}.center .actions[data-inline]{box-sizing:border-box;padding-inline:16px}/* #2625: 휴대폰 세로 쌓기에서는 묶음을 풀어 단추 셋을 먼저 나란히(같은 간격) 두고 숫자 줄은 그 아래에 둔다. 넓은 화면·한 줄 배치는 지금 그대로다. */.center .actions:not([data-inline]) .home-action-group{display:contents}.center .actions:not([data-inline]) .subtleBtn{order:1}.center .actions:not([data-inline]) .home-count{order:2;width:100%;max-width:240px}.center[data-lt-empty-owned] .actions:not([data-inline]){padding-bottom:62px}}
.recent-menu{position:fixed;z-index:4000;inset:auto;margin:0;min-width:220px;max-width:min(300px,86vw);max-height:calc(100dvh - 16px);overflow:hidden;padding:6px;border:1px solid var(--lt-line,rgba(255,255,255,.14));border-radius:14px;background:#07070c;box-shadow:0 18px 44px rgba(0,0,0,.5)}
.recent-menu[open]{
 display:flex;flex-direction:column;box-sizing:border-box;
 top:var(--recent-menu-top,8px);
 max-height:calc(100dvh - var(--recent-menu-top,8px) - 8px);
}
.recent-menu::backdrop{background:transparent}.recent-menu-list{display:grid;gap:1px;max-height:min(60dvh,420px);overflow-y:auto;overscroll-behavior:contain}.recent-menu button{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:44px;padding:0 12px;border:0;border-radius:8px;background:none;cursor:pointer;font:inherit;font-size:13px;color:#e6ddef;text-align:left}.recent-menu button[aria-checked="true"]{color:var(--lt-gold,#ffe6a6)}.recent-menu button[disabled]{color:var(--lt-muted,#9b98a6);cursor:default}.recent-menu button:focus-visible{outline:2px solid #e8b8c9;outline-offset:-2px}.recent-menu .recent-menu-sub{padding-left:22px;font-size:12px;color:#cfc6dd}:host([data-lt-theme=garden]) .recent-menu{background:var(--lt-paper,#f7f0e8);border-color:var(--lt-line-paper)}:host([data-lt-theme=garden]) .recent-menu button{color:var(--lt-ink)}:host([data-lt-theme=garden]) .recent-menu button[aria-checked="true"]{color:var(--lt-gold-ink)}:host([data-lt-theme=garden]) .recent-menu button[disabled],:host([data-lt-theme=garden]) .recent-menu .recent-menu-sub{color:var(--lt-muted)}
/* #2562: 영어는 긴 단추 글이 잘리지 않게 글 길이에 맞게 늘어난다(한국어 자리는 그대로 둔다). */
:host-context([lang="en"]) .home-add-top{width:auto}
:host-context([lang="en"]) .center .actions{flex-wrap:wrap}
:host-context([lang="en"]) .center .actions .home-action-group{flex:1 0 auto;max-width:none}
:host-context([lang="en"]) .center .actions .home-action-group .subtleBtn{width:auto}
/* #2562-fix: 첫 방문 단추와 숫자 줄을 칸 가운데에 맞춘다 — 좁은 화면은 칸 폭을 단추 폭으로, 넓은 화면은 세 칸을 같은 폭으로 둔다. */
:host-context([lang="en"]) .center .actions:not([data-inline]){width:100%}
:host-context([lang="en"]) .center .actions:not([data-inline]) .home-action-group{flex:1 1 0%}
:host-context([lang="en"]) .center .actions:not([data-inline]) .home-action-group .subtleBtn{width:100%}
@media(min-width:1000px){:host-context([lang="en"]) .center:has(.actions:not([data-inline])){width:720px;max-width:94vw}}
@media(max-width:480px){:host-context([lang="en"]) .center .actions:not([data-inline]) .home-action-group{flex:none;max-width:240px}}`;
shadow.append(infoStyle);
const mobileFit=document.createElement('style');mobileFit.textContent='@media(max-width:768px){.topbar{gap:12px;flex-wrap:wrap;align-items:center;padding:8px 12px}.top-actions{gap:6px;flex-shrink:0;flex-wrap:wrap;margin-left:auto}.topbar .menuBtn{white-space:nowrap;padding:10px 9px;font-size:14px}.actions .subtleBtn{font-size:14px}.center .center-note{font-size:14px}.hint{font-size:14px}}';shadow.append(mobileFit);
// #1571: 세 단추와 숫자를 같은 격자에 두고, 문자 모양은 유지한 채 누름 영역을 44px로 확보한다.
const homeDesign1571=document.createElement('style');
homeDesign1571.textContent=`
.center .actions[data-inline]{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));column-gap:clamp(16px,2vw,18px);row-gap:4px;align-items:start}
@media(min-width:651px){.center .actions[data-inline]{width:100%;max-width:432px;column-gap:18px;margin-inline:auto}}
.center .actions[data-inline] .home-action-group{display:flex;flex-direction:column;align-items:stretch;gap:4px;min-width:0;max-width:none}
.center .actions[data-inline] .home-action-group>.subtleBtn{width:100%;height:44px}
.home-count{min-height:0;font-size:12px;line-height:1.25}
.home-count-line{display:flex;align-items:center;min-height:var(--lt-home-count-target,44px);line-height:1.25}
.home-count-line:empty{display:none}
.home-count-item{min-height:var(--lt-home-count-target,44px);align-items:center}
.home-count button{box-sizing:border-box;min-height:var(--lt-home-count-target,44px);font-size:13px;display:flex;width:100%}
/* #2542 보충: 두 줄 글자는 가운데에서 붙이고 줄 사이 여백은 8px로 줄인다. 누름 영역(44px)은 그대로 두고 서로 겹치지 않는다. */
.home-count-line:first-of-type .home-count-item,.home-count-line:first-of-type .home-count-item>button{align-items:flex-end}
.home-count-line+.home-count-line .home-count-item,.home-count-line+.home-count-line .home-count-item>button{align-items:flex-start}
.home-count-line+.home-count-line{margin-top:8px}
/* #2136: 숫자 줄의 글자만 넓은 화면에서 읽기 쉽게 한다. 이름과 줄 자리는 그대로 둔다. */
@media(min-width:1440px){
 .home-count,.home-count button{font-size:14px}
 .home-count-name,.home-count-value{color:var(--lt-pearl)}
 .home-count-name{font-weight:600}
}
/* 넓은 화면에서 다시 꺼낸 순간이 길어지면 미디어만 비율을 유지하며 줄인다.
   내용이 더 길면 카드 안에서 스크롤하고, 입력 칸을 열면 원래 문서 스크롤을 쓴다.
   #2777: 메모형 카드도 같은 제한에 넣어 상단 안내 띠가 있어도 숫자 줄이 화면 안에 남는다. */
@media(min-width:1001px) and (min-height:600px){
 .center:has(.memory-day):not(:has(.memory-day-form:not([hidden]))){display:flex;flex-direction:column;align-items:center;max-height:calc(100dvh - 32px)}
 .center:has(.memory-day):not(:has(.memory-day-form:not([hidden])))>*{flex-shrink:0}
 .center:has(.memory-day):not(:has(.memory-day-form:not([hidden])))>.recent-card{display:flex;flex-direction:column;flex:0 1 auto;min-height:0;overflow-y:auto}
 /* 기본 미디어 높이: (카드 430px - 양쪽 테두리 6px) × 9/16. */
 .center:has(.memory-day):not(:has(.memory-day-form:not([hidden]))) .recent-card .recent-media:not(.recent-media--memo):not(.recent-media--slot){flex:0 1 238.5px;min-height:44px;max-width:100%;width:auto;align-self:center}
 /* #1027: 첫 트리 안내가 있는 첫 화면에서는 미디어가 카드 폭을 꽉 채우고 비율을 지킨다(넘치면 카드 안 스크롤). */
 .center:has(.memory-day):has(.lt-first-tree-guide:not([hidden])):not(:has(.memory-day-form:not([hidden]))) .recent-card .recent-media:not(.recent-media--memo):not(.recent-media--slot){flex:0 0 auto;width:100%;align-self:center}
 /* #1027: 세로 미디어는 높이를 줄이며 폭까지 좁아지면 안 된다 — 폭을 카드에 맞추고 카드 안 스크롤에 맡긴다. */
 .center:has(.memory-day):not(:has(.memory-day-form:not([hidden]))) .recent-card .recent-media.vertical:not(.recent-media--memo):not(.recent-media--slot){flex:0 0 auto;width:100%;align-self:center}
 .center:has(.memory-day):not(:has(.memory-day-form:not([hidden]))) :is(.recent-media--memo,.recent-media--slot){flex:0 0 auto}
 .center:has(.memory-day):not(:has(.memory-day-form:not([hidden]))) :is(.recent-meta,.memory-day){flex-shrink:0}
}
@media(pointer:fine){
 .center .actions[data-inline] .home-action-group{gap:2px}
 .actions[data-inline] :is(.home-count-line,.home-count-item,.home-count button){line-height:20px}
}
@media(max-width:780px), (max-width:1000px) and (max-height:520px) and (orientation:landscape){
 .center .actions .home-action-group,.center .actions[data-inline] .home-action-group{gap:0}
 .home-count-line + .home-count-line{margin-top:8px}
}
@media(max-width:520px) and (max-height:700px){
 :host(:not([data-lt-home-portrait])) .center:has(.recent-card){top:calc(48% + 14px)}
}
/* #2732: 가운데 내용이 첫 화면 안쪽 새 소식 여백을 뺀 높이보다 커서 가운데 정렬로 올릴 공간이 없으면(data-lt-home-tight)
   내용을 위에서 시작해 문서 흐름에 둔다. 안내 띠를 피하는 공간은 셸 패딩이 아니라 .center-frame 안쪽 여백과 문서 끝 여백으로 계산한다. */
:host([data-lt-home-measuring]) .center{transition:opacity .35s}
@media(max-width:650px) and (min-height:700px){
 :host([data-lt-home-news-short]:not([data-lt-home-portrait])) .center{top:48%}
}
:host([data-lt-home-tight]) .center{position:relative;left:auto;top:auto;width:min(500px,calc(100% - 32px));margin:0 auto;transform:none}
:host([data-lt-home-tight]) .center.dim{transform:scale(.96)}
:host([data-lt-home-tight]) .memory-day{display:none}
/* 짧은 세로 화면에서는 보조 문장과 위아래 여백을 접어 제목과 집계를 모두 남긴다.
   알림 표시 여부에 따라 사진 띠를 옮기지 않는다. */
@media(max-width:520px) and (min-height:501px) and (max-height:570px) and (orientation:portrait){
 :host(:not([data-lt-home-portrait])) .center:has(.recent-card){top:50%}
 .center:has(.recent-card)>p:not(.center-note){display:none}
 .center:has(.recent-card) .eyebrow{margin-bottom:6px}
 .center .recent-card{margin-top:12px}
}
/* 이름표는 정원에서도 충분히 진한 공통 보조 글자색을 사용한다. */
/* 카드 글자 상자 크기는 그대로 두고 가상 요소 누름 영역만 44px 이상으로 만든다. */
.recent-head-row>.recent-head,.recent-head-row>.recent-change{z-index:1}
.recent-head::after,.recent-change::after{top:-12px;bottom:-12px}
.topbar .menuBtn{box-sizing:border-box;min-height:44px}
`;
shadow.append(homeDesign1571);

// 새 소식이 세로·낮은 가로 화면에서 마지막 조작을 가릴 때만 문서 끝에 여백을 둔다.
// 궤도의 높이와 프레임의 가시 높이는 그대로 유지한다(안전 구역 배치와 무관).
const newsCard=parent.document.getElementById('updates-card');
const homeFrame=frameElement;
if(newsCard&&homeFrame){
 const newsOverlay=parent.matchMedia('(max-width:520px), (max-height:520px)');
 const endSpace=document.createElement('div');
 endSpace.setAttribute('aria-hidden','true');
 endSpace.style.cssText='height:0;pointer-events:none';
 document.body.append(endSpace);
 const reserveNewsEnd=()=>{
   // #2232: 셸이 첫 화면을 떠나는 순간 띠가 사라져 여백이 바뀌면, 아직 보이는 첫 화면이 흔들린다.
   // 첫 화면이 다시 보일 때(mutation observer) 다시 계산하고, 나가는 동안에는 마지막 배치를 유지한다.
   if(!shellBody.classList.contains('home-screen'))return;
   // #2739·#2777: 새 소식 띠를 피하는 공간은 셸의 공통 iframe 패딩이 아니라 첫 화면 안쪽에서 계산한다.
   // 프레임의 실제 뷰포트 크기는 띠 유무와 무관하게 고정하고, 가운데 정렬 영역(.center-frame)과
   // 좁은 배치 판정, 문서 끝 여백만 띠 높이에 맞춘다.
   const noticeSpace=()=>{
    if(parent.innerWidth>520||newsCard.hidden||!newsCard.getClientRects().length)return 0;
    const top=newsCard.getBoundingClientRect().top;
    return top>parent.innerHeight/2?Math.max(0,(parent.innerHeight-top)*2):0;
   };
   const shellBottom=parseFloat(parent.getComputedStyle(homeFrame).paddingBottom)||0;
   const reserve=Math.max(0,noticeSpace()-shellBottom);
   if((themeHost.style.getPropertyValue('--lt-home-news-reserve')||'0px')!==reserve+'px')themeHost.style.setProperty('--lt-home-news-reserve',reserve+'px');
   // #2777: 예약 공간을 뺀 첫 화면 높이도 기존 높이 매체 조건처럼 본다.
   const short=reserve>0&&innerHeight-reserve<700;
   if(themeHost.hasAttribute('data-lt-home-news-short')!==short)themeHost.toggleAttribute('data-lt-home-news-short',short);
   // #2732: 가운데 내용이 (보이는 높이 - 새 소식 여백)보다 크면 위쪽 흐름 배치로 바꾼다.
   const centerNode=shadow.querySelector('.center');
   if(centerNode){
    // 측정과 정렬 변경 때만 위치 전환을 막고, 평소 dim 크기 전환은 그대로 둔다.
    themeHost.setAttribute('data-lt-home-measuring','');
    try{
     if(themeHost.hasAttribute('data-lt-home-tight'))themeHost.removeAttribute('data-lt-home-tight');
     const natural=centerNode.getBoundingClientRect().height;
     const tight=!themeHost.hasAttribute('data-lt-home-portrait')&&newsOverlay.matches&&!newsCard.hidden&&natural>0&&natural>innerHeight-reserve;
     if(tight)themeHost.setAttribute('data-lt-home-tight','');
     // #2372: 띠가 없어 좁은 배치로 가지 않아도 내용이 넘치면 .center-frame이 문서 스크롤을 막는다.
     // 이때는 틀을 문서 흐름으로 되돌려 마지막 조작 단추까지 닿을 수 있게 한다.
     const overflow=natural>0&&natural>innerHeight-reserve;
     if(themeHost.hasAttribute('data-lt-home-overflow')!==overflow)themeHost.toggleAttribute('data-lt-home-overflow',overflow);
     // 전환을 복구하기 전에 최종 위치를 계산해 중간 프레임을 없앤다.
     void getComputedStyle(centerNode).transform;
    }finally{themeHost.removeAttribute('data-lt-home-measuring');}
   }
  let height=0;
  if(newsOverlay.matches&&shellBody.classList.contains('home-screen')&&!newsCard.hidden&&!homeFrame.hidden){
   const notice=newsCard.getBoundingClientRect(),frame=homeFrame.getBoundingClientRect();
   const actions=shadow.querySelector('.center .actions')?.getBoundingClientRect();
   if(actions&&notice.width>0&&notice.height>0&&frame.height>0&&
      actions.right+frame.left>notice.left&&actions.left+frame.left<notice.right){
    const scroll=document.scrollingElement.scrollTop;
    const naturalEnd=endSpace.getBoundingClientRect().top+scroll;
    const naturalScroll=Math.max(0,naturalEnd-innerHeight);
    const last=actions.bottom+scroll-naturalScroll+frame.top;
    // 이미 보이는 화면에는 불필요한 스크롤을 만들지 않는다.
    if(last>notice.top&&notice.bottom>actions.top+frame.top)height=Math.ceil(Math.max(notice.height,last-notice.top+8));
   }
  }
  const value=height+'px';
  if(endSpace.style.height!==value)endSpace.style.height=value;
 };
 const newsResize=new ResizeObserver(reserveNewsEnd);
 for(const element of [newsCard,homeFrame,themeHost,shadow.querySelector('.center')])if(element)newsResize.observe(element);
 const newsWatch=new MutationObserver(reserveNewsEnd);
 newsWatch.observe(newsCard,{attributes:true,attributeFilter:['hidden','class','style']});
 newsWatch.observe(shellBody,{attributes:true,attributeFilter:['class']});
 newsWatch.observe(homeFrame,{attributes:true,attributeFilter:['hidden']});
 newsOverlay.addEventListener('change',reserveNewsEnd);
 addEventListener('resize',reserveNewsEnd);
 scope.track(()=>{
  newsResize.disconnect();newsWatch.disconnect();
  newsOverlay.removeEventListener('change',reserveNewsEnd);
  removeEventListener('resize',reserveNewsEnd);
 });
 reserveNewsEnd();
}
// #380 5번: 첫 화면 오른쪽 위 "보기 ▾" 메뉴(테마·움직임·카드 출처)는 없앴다.
// 로그인 상태의 같은 항목은 설정 창(셸)의 '화면' 묶음에 있고, 셸이 아래 두 메시지로 알려 준다.
// 로그아웃에는 설정 입구가 없으므로 테마만 오른쪽 위 작은 ◐ 단추로 남긴다(저장 키 lt41.theme 그대로).
addEventListener('message',event=>{
 if(event.origin!==location.origin)return;
 const type=event.data?.type;
  if(type===MSG.boardSaved){
   const pending=pendingMemoryNotes.get(event.data.requestId);
   if(pending){pendingMemoryNotes.delete(event.data.requestId);clearTimeout(pending.timer);if(event.data.ok)pending.moment.memoryNotes=pending.notes;pending.resolve(!!event.data.ok);}
  }
  else if(type===MSG.homeCards){location.reload();}
  else if(type===MSG.homeMomentSet){homeRerollMoment=null;setHomeMoment(event.data.value);}

 // #481: 제목 보기도 궤도가 그릴 때 값을 박아 두므로(orbit의 titleMode) 바뀌면 다시 떠야 한다.
 // 날짜 표기와 같은 판정 — 지금 그린 값과 다르고, 기기 미러가 이미 그 값일 때만(다시 뜨면 새 값으로 그려진다).
 else if(type===MSG.titleDisplay){
  let titleMirror=null;try{titleMirror=localStorage.getItem('lt41.titleDisplay');}catch{}
  if(shouldReloadForTitleDisplay({value:event.data.value,rendered:renderedTitleDisplay,mirror:titleMirror}))location.reload();
 }
 // #441 후속: 날짜 표기도 책·보드·지도처럼 열린 채 바로 반영한다(궤도는 셸 iframe이라 다시 그려야 한다).
 // 셸은 프레임이 뜰 때마다 같은 값을 보내므로, 값이 실제로 바뀌었을 때만 다시 띄운다(shouldReloadForDateStyle).
 else if(type===MSG.dateStyle){
  let mirror=null;try{mirror=localStorage.getItem('lt41.dateStyle');}catch{}
  if(shouldReloadForDateStyle({value:event.data.value,rendered:renderedDateStyle,mirror}))location.reload();
 }
 // 2026-11-16 계정 메뉴 정리: 셸 계정 메뉴의 '어떻게 쓰나요'가 이 메시지로 같은 안내 패널을 연다.
 // 이미 열려 있을 때 showModal을 다시 부르면 InvalidStateError가 나므로 열려 있으면 무시한다.
 else if(type===MSG.openGuide){if(!guideDialog.open)openGuide(true);}
},{signal:scope.signal});
// #2286: 담기·저장·꼬리표·이름 신호는 공용 저장소(LT41MomentStore) 한 구독으로 받는다 — 공통 확인(isShellMessage)은
// 저장소 모듈이 분기 안에서 이미 거치므로, 여기서는 그 한 신호로 숫자·최근 순간만 고친다(#1109와 같은 길).
// ↻로 고른 순간 유지(#2311)는 refreshCountsFromParent 안의 기존 판정을 그대로 쓴다.
globalThis.LT41MomentStore?.subscribe?.(change=>{
 if(!globalThis.LT41MomentStore?.snapshot?.())return;
 if(change.reason!=='moments'&&change.reason!=='trees'&&change.reason!=='tags')return;
 refreshCountsFromParent();
});
// #2372: 처음 온 팬 안내 카드 — 로그인한 회원 가운데 트리가 없거나 순간 합이 0~2개인 사람에게만
// 중심 무리 아래에 한 장을 둔다. 첫 여정(#231)·첫 방문 안내(#2174)·첫 트리 말풍선(#213)과 겹치지 않게
// 이 카드는 셸이 보낸 현재 판정을 그리고, 셸이 없으면 첫 화면이 같은 규칙으로 스스로 정한다.
// 로그아웃 첫 화면(예시 화면)은 건드리지 않는다 — 회원 판정이 아니면 카드는 숨은 채로 남는다.
const firstTreeGuide=mountFirstTreeGuide({
 shadowRoot:shadow,
 onOpen:act=>{try{parent.postMessage({type:MSG.firstTreeGuideOpen,act},location.origin)}catch{}},
});
if(firstTreeGuide){
 const syncAssistGuide=()=>themeHost.toggleAttribute('data-lt-assist-open',shellBody.classList.contains('lt-assist-open'));
 const assistGuideWatch=new MutationObserver(syncAssistGuide);
 assistGuideWatch.observe(shellBody,{attributes:true,attributeFilter:['class']});
 syncAssistGuide();
 scope.track(()=>assistGuideWatch.disconnect());
 try{
  const standalone=parent===window||!parent.document?.getElementById?.('view');
  if(standalone)firstTreeGuide.paint(ownFirstTreeGuideState({trees:context.trees,ownedSource:context.source}));
 }catch{}
 parent.postMessage({type:MSG.firstTreeGuideReady},location.origin);
}
addEventListener('message',event=>{
 if(event.origin!==location.origin||event.source!==parent)return;
 if(event.data?.type===MSG.firstTreeGuide&&firstTreeGuide)firstTreeGuide.paint(event.data);
},{signal:scope.signal});
scope.on(window,'visibilitychange',()=>{
 if(document.hidden||!firstTreeGuide)return;
 try{parent.postMessage({type:MSG.firstTreeGuideReady},location.origin)}catch{}
});
// #776 규칙: 테마는 머리줄 #theme-toggle 하나로 통일 — 첫 화면 ◐ 빠른 단추는 두지 않는다.
// 로그아웃은 내 순간이 없으므로 '순간 목록' 입구도 두지 않는다(예시 카드는 '감상 예시' 안내 그대로).
if(!loggedIn)shadow.querySelector('[data-do="index"]')?.remove();
// 2026-11-08 #213 2번: 도구 줄 버튼은 "보기"·"순간 목록" 둘만 남긴다. 공통 헤더가 이미 둘러보기·로그인을 맡으므로
// 첫 화면 안의 중복 버튼은 만들지 않고, 궤도가 넣어 둔 계정 자리도 지운다(화면 낭독기 순서에서도 사라진다).
shadow.querySelector('[data-home-account]')?.remove();
shadow.querySelectorAll('.firstMark').forEach(e=>e.textContent=t('tree.firstMoment'));
const dialog=shadow.querySelector('dialog');
const labels=new MutationObserver(()=>{const b=dialog.querySelector('[data-do=book]');const label=t('moment.detail.readBook');if(b&&b.textContent!==label)b.textContent=label;});
labels.observe(dialog,{childList:true,subtree:true});
scope.track(()=>orbit());
scope.track(()=>labels.disconnect());
// 공용 코드가 보기에 부탁하는 일: 움직임 멈추기(셸 설정 → 아래 공용 메시지 처리).
return {requests:{motion(paused){motionPaused=!!paused;orbit?.motion?.set?.(motionPaused);}}};
}

// #1375 1단계: 첫 화면의 보기를 등록하고(화면별 등록) 공용 한 곳에서 골라(기본은 지금 보기 = 궤도) 붙인다.
registerHomeViews({orbit:mountHomeOrbit});
const homeView=createHomeView();
// 보기가 받는 것 한 벌. 처음 붙일 때와 데이터가 바뀌어 layout을 부를 때 같은 틀로 만든다.
const homeViewInput=(plan,list,recent)=>homeViewContext({
 host:document.getElementById('orbit'),
 trees:plan.cards.length?[{id:'home-cards',title:t('home.cardTreeLabel'),moments:plan.cards}]:[],
 moments:plan.cards,
 examples:plan.examples?ORBIT_EXAMPLE.moments.slice(0,plan.examples):[],
 momentList:list,
 recent,
 cardsKind:plan.kind,
 signedIn:loggedIn,
 readOnly:plan.kind==='example',
 display:{theme:readTheme(localStorage),titleDisplay:renderedTitleDisplay,dateStyle:renderedDateStyle},
 // 열기·담기·뒤로 가기·순간 추가는 공용 코드(home-actions·home-history)의 기존 길 그대로다.
 actions:homeViewActions({actions:bridge.actions,history:homeHistory,
  openShared:card=>{parent.location.hash=`#share/${card.shareId}/${card.view||'book'}`;},
  back:()=>history.back()})
});
homeView.mount(homeViewInput(cardsPlan,momentList,homeMomentChoice.moment));
// 데이터가 바뀌면(담기·저장·꼬리표·이름 — 첫 화면이 셸의 기록보다 먼저 떴을 때 포함) 공용 코드가 새 데이터로 layout을 부른다.
// 기본 보기(궤도)는 mountHomeOrbit 안에서 스스로 고치므로 layout이 비어 있고, 다른 보기는 여기서 받은 ctx.data로 다시 그린다.
const unsubscribeHomeView=globalThis.LT41MomentStore?.subscribe?.(change=>{
 if(!globalThis.LT41MomentStore?.snapshot?.())return;
 if(change.reason!=='moments'&&change.reason!=='trees'&&change.reason!=='tags')return;
 const trees=parent.LT41?.trees;
 if(!Array.isArray(trees))return;
 context.trees=trees;
 let plan=cardsPlan;
 if(mode!=='example'&&mode!=='popular'){plan=homeCardsPlan({mode,loggedIn,context,popular,youtube});plan.cards=plan.cards.filter(available);}
 const list=loggedIn?{...momentList,trees:momentListTrees(trees),entries:momentListEntries({trees,youtube}).filter(available)}:null;
 // 가운데 순간도 처음 고를 때와 같은 규칙으로 다시 고른다.
 if(list)list.recent=homeMomentPick(list.entries,homeMomentValue,{day:homeMomentCandidate(trees),memoryDay:activeMemoryDay(trees),trees:list.trees,seed:homeRerollSeed||undefined}).moment;
 homeView.layout(homeViewInput(plan,list,list?list.recent:homeMomentChoice.moment));
});
addEventListener('message',event=>{
 if(event.origin!==location.origin)return;
 if(event.data?.type===MSG.motion)homeView.request('motion',!!event.data.paused);
});
addEventListener('pagehide',()=>{unsubscribeHomeView?.();homeView.destroy();},{once:true});

// #1535: only a successfully mounted home clears the one-shot recovery marker.
window.LT41DeployRecovery?.ready();
