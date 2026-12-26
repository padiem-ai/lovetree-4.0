import {settleHomeTitleHint} from '../home-title-state.mjs';
import { t, onLangChange, getLang } from '../i18n/index.mjs';
import { paintV5Links } from '../v5-link.mjs';
import { MSG } from '../frame-messages.mjs';
import { loginUrlWithTheme, themeTone } from '../header-state.mjs';
// 설정·계정 창 중 부팅 몫 — 적용된 설정(고급 기능)·머리줄·계정 메뉴·공개 주소를 맡는다(#1924 59번 3차).
// 설정 창(#account-settings) 안 몫은 shell/settings.mjs가 맡고 누를 때 불러오며 한가할 때 미리 받는다.
// 상태는 deps의 getter로 받는다(모듈이 shell을 다시 import하지 않는다).
// #1072 A-16: 의견 보내기의 '함께 보낼 정보'에 실릴 최근 오류 기록은 report.mjs 한 곳에서 가져온다.
import {reportEntries} from '../report.mjs';
import {applyUploadGate, uploadsEnabled} from '../private-upload.mjs';
// #1960: 보관 용량 표기도 서버·올리기 화면과 같은 정본 규칙을 쓴다.
import {readViewPreference,writeViewPreference} from './view-preference-cache.mjs';
import {withImportSource} from '../domain.mjs';
import {adoptBackupTrees, backupHasV5, chunkExtrasPayloads, importExtrasChunks, prepareExtrasImport, readBackupDocument, readV5Bundle, remapV5Bundle} from '../backup-file.mjs';
import {isVisitMode, readVisitTheme, readVisitPrefs, setVisitMode, setVisitPrefs, setVisitTheme} from '../visit-mode.mjs';
import {createCommunityApi, ownerExploreUrl, publicOwnerHandle} from '../community-api.mjs';
import {personHash} from '../person-route.mjs';
import {visitEntryRoute} from '../selection-location.mjs';
import {playVisitDoor,readVisitMoodSwitch} from '../visit-mood.mjs';
import {readTry,clearTry,retryLastTry} from '../try-flags.mjs';
import {settleHeaderAuth} from './header-initial.mjs';
// #1864: 설정의 '안 보기로 한 것' 목록.
import {loadOnce,warmOnIntent,warmWhenIdle,lazyProxy} from './lazy-panel.mjs';
// #1426: 팔로우한 사람 목록 — 숨긴 기록자의 반대 짝.
import {memberPrefs} from '../member-session.mjs';
import {forgetMemberChoices} from '../workspace-cache.mjs';
export function createSettings(deps){
const { $, notify, setTitleDisplay, openLoginStart, links, screenForView, choose, panel, show, frames, frameLoaded, hideFrames, closeAccountMenu, openAccountMenu, renderAccount, updateAccountControls, openAssets, openEditor, sample, backup, clear, startMember, leaveMember, pauseMember, openFallbackShell, writeLocation, load, flowNavigation, closePanels, renderTreeMenu, requestBoardOpen, lastShelfTreeId, shellHeader, shellDialogs,  shareApi, accountApi, myNewsApi, readTheme, writeTheme, normalizeAccentColor, normalizeDateStyle, normalizeStartPlace, normalizeShareView, normalizeHomeMoment,  readPageTurn, writePageTurn, readShelfView, frameMessage, displayTreeTitle, accountPresentation, createFeedbackDialog, createFeedbackBoard, mountUpdates, mountMyNews, readWriteTab, writeWriteTab, clearCachedWorkspace, forgetLoginSubject, createWorkspaceApi, paintThemeControls, applyTheme, toggleTheme, paintBookDisplayControls, setShelfView } = deps;
const $on=(id,fn)=>{const el=$(id);if(el)el.onclick=fn;};
const publicOwnerApi=createCommunityApi();
function advancedKey(){try{return 'lt41.advanced.'+(deps.member?.snapshot().subject||'')}catch{return 'lt41.advanced.'}}
function readAdvanced(){try{return localStorage.getItem(advancedKey())==='1'}catch{return false}}
function applyAdvanced(){const on=readAdvanced();document.body.classList.toggle('lt-advanced',on);const sw=$('settings-advanced');if(sw){sw.setAttribute('aria-checked',String(on));sw.textContent=t(on?'settings.motionOn':'settings.motionOff');}try{$('view').contentWindow.postMessage({type:MSG.advanced,value:on},location.origin)}catch{}}
// #368: 설정 "내 데이터"의 내 보관 파일 열기. 창 위에 보관 파일 창이 열리고 닫으면 이 버튼으로 초점이 돌아온다.
// #2022: 파일 올리기를 막으면 보관 파일을 여는 두 입구와 권리 안내·용량 표시를 치운다.
applyUploadGate(document);
 if(uploadsEnabled()){
 $('settings-assets-open').onclick=()=>openAssets($('settings-assets-open'));
 $('editor-assets-open').onclick=()=>openAssets($('editor-assets-open'));
 }
 for(const b of document.querySelectorAll('[data-set-theme]'))b.onclick=()=>deps.setTheme(b.dataset.setTheme);
const themeToggleTop=$('theme-toggle');if(themeToggleTop)themeToggleTop.onclick=()=>{toggleTheme();};
 // 고급 기능 보기 스위치는 설정 '화면' 탭의 '더 보기(고급)' 안에 있다(2026-11-16 계정 메뉴에서 옮김). 저장 키(lt41.advanced.<subject>)는 그대로다.
 $('account-open-settings').onclick=()=>{closeAccountMenu();void settingsDialog.openAccountSettings();};
 // 고객 의견 창구 (#540): 로그인=계정 메뉴, 로그아웃=첫 화면 아래 작은 링크·접기 메뉴. 모두 같은 창을 쓴다.
 const FEEDBACK_SCREEN={'src064-orbit.html':'첫 화면','track59-sketchbook.html':'책','track58-pinboard.html':'보드','track56-network.html':'지도','track61-tree.html':'트리','track32-bookshelf.html':'서재'};
 function feedbackContext(){
  const owned=!!deps.member?.snapshot().owned;
  const screen=$('community-panel')?.open?'둘러보기':$('account-settings')?.open?'설정':(FEEDBACK_SCREEN[deps.current]||'첫 화면');
  const treeId=owned&&deps.source==='server'&&window.LT41?.tree?.id?String(window.LT41.tree.id):'';
  // #1072 A-16: 최근 오류 기록(최대 20건 — 메시지·위치·시각만)을 '함께 보낼 정보'로 실어 보낸다.
  const recentErrors=reportEntries();
  return {screen,viewport:window.innerWidth+'x'+window.innerHeight,theme:readTheme(localStorage),version:'4.1',loggedIn:owned,treeId,recentErrors};
 }
 const feedbackDialog=createFeedbackDialog({$,notify,getContext:feedbackContext,show:()=>panel('feedback-panel'),openMyPosts:()=>{shellDialogs.requestClose('feedback-panel');feedbackBoard.openMyPosts();},onSent:post=>feedbackBoard.addSentPost(post)});
 // 2026-11-16 계정 메뉴 정리: 메뉴의 '의견 보내기' 칸을 없애고 내 의견 창 안에서 바로 보내게 했다.
 // 보내기 창은 로그아웃 첫 화면 작은 링크($('feedback-link'))와 같은 창을 쓴다(feedbackDialog).
 $('myposts-send').onclick=()=>{shellDialogs.requestClose('myposts-panel');feedbackDialog.open();};
 // 첫 화면으로 교대하는 동안 받은 안내 요청은 현재 첫 화면 문서가 준비될 때 보낸다.
 let guideRequested=false;
 function sendRequestedGuide(){
  if(!guideRequested)return;
  if(deps.current!=='src064-orbit.html'){guideRequested=false;return;}
  const frame=$('view'),doc=frame?.contentDocument;
  if(frame?.hidden||!doc||frame.lt41TransitionToken?.(doc)===undefined||
    !doc.getElementById('orbit')?.shadowRoot?.getElementById('guidePanel'))return;
  guideRequested=false;
  frame.contentWindow.postMessage({type:MSG.openGuide},location.origin);
 }
 window.addEventListener(MSG.viewReady,sendRequestedGuide);
 window.addEventListener('lt41-frame-revealed',sendRequestedGuide);
 frames().forEach(frame=>frame.addEventListener('load',sendRequestedGuide));
 function openGuideFromMenu(){
  closeAccountMenu();
  guideRequested=true;
  if(deps.current!=='src064-orbit.html'||$('community-panel')?.open)show('src064-orbit.html');
  sendRequestedGuide();
 }
 $('account-guide').onclick=openGuideFromMenu;
 $('feedback-link').onclick=()=>feedbackDialog.open();
 // 2차: AI 고객 '오늘 사용 일지'·모든 로그인 사용자 '내 의견'.
 // #611 4번: 새 답글 알림 — 단추 점과 '내 의견' 옆 숫자를 함께 갱신한다.
 const dotState={updates:false,replies:false,news:false};
 let accountTip='';
 // 이슈 644 2번: 아바타 점과 계정 메뉴 항목의 점·개수·설명을 함께 갱신한다.
 // #1098 3단계: 내 소식 점이 묶음에 참가한다 — 읽지 않은 내 소식(0이면 점 없음)이 아바타·'내 소식' 항목에 같이 보인다.
 function paintAccountDots(){
  const avatar=$('account-avatar');
  if(avatar){
   // #2542 보충: 휴대폰에서는 내 글 반응 점만 동그라미(C)에, 러브트리 새 소식 점은 ☰에 붙는다. 넓은 화면은 기존대로 새 소식 점도 동그라미에 붙는다.
   const phoneLayout=matchMedia('(max-width:780px), (max-width:1000px) and (max-height:520px) and (orientation:landscape)').matches;
   avatar.classList.toggle('has-dot',!!(dotState.replies||dotState.news||(dotState.updates&&!phoneLayout)));
   const names=[];
   if(dotState.replies)names.push(t('news.kindReply'));
   if(dotState.news)names.push(t('account.myReactions'));
   if(dotState.updates&&!phoneLayout)names.push(t('shell.updates'));
   const tip=names.length===2?t('settings.dotTipTwo',{a:names[0],b:names[1]}):names.length===1?t('settings.dotTipOne',{name:names[0]}):'';
   accountTip=tip;
   avatar.title=tip||t('common.myAccount');
  }
  const updatesItem=$('account-updates'),updatesCount=$('account-updates-count');
  if(updatesItem){
   updatesItem.classList.toggle('has-dot',!!dotState.updates);
   updatesItem.setAttribute('aria-label',dotState.updates?t('account.lovetreeUpdatesUnread'):t('account.lovetreeUpdates'));
  }
  // 새 소식 읽음 상태는 기존 mountUpdates.onDot()에서만 받아온다.
  const more=$('mobile-more');
  if(more){
   const labels=[t('shell.moreAria')];
   if(dotState.updates)labels.push(t('account.lovetreeUpdatesUnread'));
   more.classList.toggle('has-updates-dot',labels.length>1);
   more.setAttribute('aria-label',labels.join(' · '));
  }
  const mobileUpdates=document.querySelector('#header-overflow .lt-updates-entry');
  if(mobileUpdates){
   mobileUpdates.classList.toggle('has-dot',!!dotState.updates);
   mobileUpdates.setAttribute('aria-label',dotState.updates?t('account.lovetreeUpdatesUnread'):t('account.lovetreeUpdates'));
  }
  if(updatesCount){updatesCount.hidden=!dotState.updates;if(dotState.updates)updatesCount.textContent='1';}
  const postsItem=$('account-my-posts');
  if(postsItem)postsItem.classList.toggle('has-dot',dotState.replies);
  const newsItem=$('account-my-news'),newsCount=$('account-my-news-count');
  if(newsItem)newsItem.classList.toggle('has-dot',!!dotState.news);
  const mobileNews=document.querySelector('#header-overflow .lt-my-news-entry');
  if(mobileNews){
   mobileNews.classList.toggle('has-dot',!!dotState.news);
   mobileNews.setAttribute('aria-label',dotState.news?t('account.myReactionsUnread'):t('account.myReactions'));
  }
  if(newsCount){const n=myNewsMount?.lastCount?.()||0;newsCount.hidden=!(n>0);if(n>0)newsCount.textContent=String(n);}
 }
 paintV5Links(document,getLang());
 try{onLangChange(()=>{paintAccountDots();paintV5Links(document,getLang());applyAdvanced();});}catch{}
 function onReplyCount(count){
  dotState.replies=count>0;
  for(const badge of document.querySelectorAll('[data-lt-reply-count]')){
   badge.hidden=!dotState.replies;
   badge.textContent=dotState.replies?String(count):'';
  }
  paintAccountDots();
 }
 const feedbackBoard=createFeedbackBoard({$,notify,show:()=>panel('journal-panel'),showFull:()=>panel('myposts-panel'),onReplyCount,onOpenUpdates:version=>{void updatesMount.openUpdates(version);},isLoggedIn:()=>!!deps.member?.snapshot().owned, memberPhase:()=>deps.member?.snapshot().phase||''});
 $('account-journal').onclick=()=>feedbackBoard.openJournal();
 $('account-my-posts').onclick=()=>feedbackBoard.openMyPosts();
 function openFeedbackFromAccountMenu(open){
  closeAccountMenu();
  $('account-avatar').focus({preventScroll:true});
  void open();
 }
 $('account-menu-my-posts').onclick=()=>openFeedbackFromAccountMenu(feedbackBoard.openMyPosts);
 $('account-menu-journal').onclick=()=>openFeedbackFromAccountMenu(feedbackBoard.openJournal);
 // #611 새 소식: 계정 메뉴·설정 아래쪽·로그아웃 작은 링크 모두 같은 창을 쓴다.
 // #2174: 첫 방문 안내가 뜨는 방문의 처음 온 손님에게는 '새로워졌어요' 카드를 띄우지 않는다(회원·다시 온 방문은 그대로).
 const updatesMount=mountUpdates({$,showPanel:id=>panel(id),onDot:unread=>{dotState.updates=!!unread;paintAccountDots();},suppressCard:()=>globalThis.LT41_FIRST_VISIT===true&&!deps.member?.snapshot().owned});
 window.addEventListener('lt41:member-synced',()=>updatesMount.retrySuppressedCard());
 $('account-updates').onclick=()=>{closeAccountMenu();void updatesMount.openUpdates();};
 // #1098 3단계: 내 소식 — 계정 메뉴 입구·목록 창·점. 서버 길은 #1159의 두 경로(myNewsApi)만 쓴다.
 // 로그아웃·빈 계정이면 이 입구 자체가 열리지 않는다(계정 메뉴는 로그인한 사람만 연다). 점 숫자가 0이면 점도 숨는다.
 // #1495: 둘러보기 소개 줄(화면 쪽)도 같은 창·같은 점 숫자로 보인다.
 // 설정을 누를 때만 회원의 숨김·팔로우 목록을 붙인다. 입구에 마우스나 초점이 닿으면 코드만 미리 받는다.
 const loadLists=loadOnce(()=>import('../record-settings-lists.mjs'));
 warmOnIntent($('account-open-settings'),loadLists);
 const mountLists=loadOnce(async()=> (await loadLists()).mountRecordSettingsLists({$,notify}));
 // #2351 3단계: 회원 제재 안내(쓰기 제한 창·정지 안내 화면·이의 신청 칸). 첫 신호(회원 확인·강제 탈퇴 확인·쓰기 거절)에 코드를 받는다 —
 // 손님은 신호가 없어 요청도 없다. 받은 뒤의 신호는 안내 모듈이 직접 듣는다.
 const loadSanctionNotice=loadOnce(async()=>(await import('../sanction-notice.mjs')).mountSanctionNotice({logout:()=>$('logout')?.click()}));
 const SANCTION_SIGNALS=['lt41:member-synced','lt41:sanction-check','lt41:write-restricted'];
 let sanctionStarted=false;
 const firstSanctionSignal=event=>{if(sanctionStarted)return;sanctionStarted=true;void loadSanctionNotice().then(notice=>notice.check(event.type==='lt41:member-synced'?{}:{force:true})).catch(()=>{sanctionStarted=false;});};
 for(const name of SANCTION_SIGNALS)window.addEventListener(name,firstSanctionSignal);
 if(document.documentElement.dataset.ltSanctionCheck==='1')firstSanctionSignal({type:'lt41:sanction-check'});
 const myNewsMount=mountMyNews({$,showPanel:id=>panel(id),fetchNews:()=>myNewsApi.myNews(),fetchCount:()=>myNewsApi.myNewsUnread(),getTrees:()=>deps.model?.trees||[],onCount:count=>{dotState.news=Number(count)>0;paintAccountDots();},getLocalLines:()=>deps.discoverNewsLines?.()||[],localUnread:()=>deps.unseenDiscoverCount?.()||0,onLocalSeen:()=>deps.markDiscoverNewsSeen?.(),onDiscover:treeId=>deps.introduceTree?.(treeId),onAppeal:()=>{shellDialogs.requestClose('my-news-panel');void loadSanctionNotice().then(notice=>notice.openAppeal()).then(opened=>{if(!opened)feedbackDialog.open();}).catch(()=>feedbackDialog.open());},onOpenLine:({treeId,momentId,shareId,commentsShareId})=>{
  if(deps.model?.trees?.some(tree=>tree.id===treeId)){choose(treeId,momentId);show('track59-sketchbook.html');
   // #1929: 댓글 줄은 그 순간을 연 책 위에, 그 순간의 댓글을 읽고 지울 수 있는 댓글·반응 창을 함께 연다(방문 창과 같은 창).
   if(commentsShareId)document.dispatchEvent(new CustomEvent('lt41-visit-community',{detail:{shareId:commentsShareId,treeId,momentId}}));
   return;}
  if(shareId && /^[A-Za-z0-9_-]{1,80}$/.test(shareId)){
   $('my-news-panel')?.close?.();
   location.hash='#share/'+encodeURIComponent(shareId)+'/book';
  }
 },onOpenOwner:handle=>{
  // #1443: 답글 줄의 트리 주인 @아이디 → 그 사람의 개인 페이지.
  const hash=personHash(handle);if(!hash)return;
  $('my-news-panel')?.close?.();
  location.hash=hash;
 }});
 $('account-my-news').onclick=()=>{closeAccountMenu();void myNewsMount.open();};
 $('updates-link').onclick=()=>{void updatesMount.openUpdates();};
 // #1488: 안쪽 화면에서 뺀 바닥 링크의 '의견 보내기'·처리방침·약관도 계정 메뉴에 둔다 — 같은 창·같은 주소다.
 $('account-feedback').onclick=()=>{closeAccountMenu();feedbackDialog.open();};
 for(const link of document.querySelectorAll('#account-popover a[role=menuitem]'))link.addEventListener('click',()=>closeAccountMenu());
 $('settings-updates-open').onclick=()=>{$('account-settings').close();void updatesMount.openUpdates();};
 // #952: 첫 접속 안내는 새 소식 여부를 확인한 뒤 차례로 올린다.
 const updatesReady=updatesMount.start();
 if(deps.member?.snapshot?.().owned)void feedbackBoard.refreshReplyDot();
 if(deps.member?.snapshot?.().owned)void myNewsMount.refreshCount();
 $('empty-file').onclick=()=>$('file').click();
 const shareHome=$('empty-share-home');if(shareHome)shareHome.onclick=()=>document.querySelector('.brand')?.click();
 for(const b of document.querySelectorAll('[data-title-display]'))b.onclick=()=>setTitleDisplay(b.dataset.titleDisplay);
  const accountTry=$('account-try-toggle');
  if(accountTry)accountTry.onclick=()=>{
   // #2078 7번: 보던 화면과 주소를 지키고 시험 보기만 바꾼다. 로그아웃 위 줄이므로 로그아웃은 늘 마지막이다.
   if(readTry(window).length)clearTry(window);else retryLastTry(window);
   readVisitMoodSwitch(window);
   const on=readTry(window).length>0;
   // #2542: 스위치 상태만 갱신한다(이름표는 사전 키로 header.mjs가 그린다).
   accountTry.setAttribute('aria-checked',on?'true':'false');
   accountTry.classList.toggle('lt-try-on',on);
   closeAccountMenu();
   accountTry.blur();
   show(deps.current,false);
  };
 $('account-logout').onclick=()=>{closeAccountMenu();$('logout').click();};
// #368: 빈 화면의 "내 기록 불러오기" — 로그아웃이면 로그인으로, 읽기 전용이면 설정 "내 데이터"로, 평소엔 순간 추가(새 트리)로.
$('empty-records').onclick=()=>{if($('empty').dataset.emptyFailed==='1'){void deps.member?.act('retry');return;}
  if(!deps.member?.snapshot().owned){
  if($('empty').dataset.emptyGuest==='1'){
   // 2026-11-23: 서재·책·보드·지도에서 로그인해도 같은 화면으로 돌아온다.
   const next='/v41/'+(location.hash||'#home');
   location.assign(loginUrlWithTheme(`/auth/login?next=${encodeURIComponent(next)}`,readTheme(localStorage)));
  }else openLoginStart('first');
  return;
 }deps.member.snapshot().writable?openEditor():settingsDialog.openAccountData();};
$('empty-sample').onclick=sample;
$('sample').onclick=sample;$('clear').onclick=async()=>{if(!(await leaveMember()))return;++deps.loadGeneration;clear();$('save-feedback').hidden=true;$('file').value='';if($('account-settings').open)$('account-settings').close();};
$('server').onclick=()=>{void startMember().catch(error=>openFallbackShell(error));};
// #368: 프로필 묶음 표시. 동그라미 글자는 표시 이름 첫 글자 → 이메일 첫 글자 → 나(#368 2차, header-state 규칙),
// 색은 고른 색이고 고르지 않으면 지금 기본색이다. 이메일은 가리지 않는다(자기 계정 화면).
// (프레임 문서 속성 + lt41-page-turn 메시지)이다.
function currentPageTurn(){return readPageTurn(localStorage);}
function applyPageTurnToFrame(frame){
 const message=frameMessage('pageTurn',currentPageTurn());
 try{frame.contentDocument?.documentElement?.setAttribute('data-lt-page-turn',currentPageTurn());}catch{}
 sendToFrame(frame,message);
}
function currentDateStyle(){if(isVisitMode())return normalizeDateStyle(readVisitPrefs()?.dateStyle);return readViewPreference(deps.member,localStorage,'dateStyle')}
function sendToFrame(frame,message){
 try{frame.contentWindow?.postMessage(message,location.origin);}catch{}
}
// #481 T6: 실제로 보내는 값도 frame-wiring 한 곳에서 만든다(시험이 그 목록을 그대로 돈다).
function applyDateStyleToFrame(frame){
 const message=frameMessage('dateStyle',currentDateStyle());
 try{frame.contentDocument?.documentElement?.setAttribute('data-lt-date-style',message.value);}catch{}
 sendToFrame(frame,message);
}
function currentStartPlace(){try{return normalizeStartPlace(memberPrefs(deps.member)?.startPlace)}catch{return 'resume'}}
const NETWORK_VIEW_KEY='lt41.network.view';
// 지도 화면이 쓰는 보기는 이어진 길(network)·묶음(tag)·시간 순(time) 셋이다. 옛 저장값 'concentric'(동심원)은 묶음으로 읽는다(network.js와 같은 규칙).
const NETWORK_VIEW_NAMES={network:'이어진 길',tag:'묶음',time:'시간 순'};
function currentNetworkView(){try{const v=localStorage.getItem(NETWORK_VIEW_KEY);return v==='concentric'?'tag':Object.hasOwn(NETWORK_VIEW_NAMES,v)?v:'network'}catch{return 'network'}}
function applyNetworkViewToFrame(frame){try{frame.contentWindow?.postMessage({type:MSG.networkView,value:currentNetworkView()},location.origin);}catch{}}
// 2026-11-16 대표 요청: 쉬운 추가가 처음 고르는 트리 — 지금 보고 있는 트리(기본) 또는 늘 같은 트리.
// 이 기기 설정(localStorage lt41.* 규칙)이고, 고른 트리를 지우면 지금 보고 있는 트리로 돌아간다
// (쉬운 추가·자세한 추가가 이 한 벌(quickTargetPreference)을 따른다).
const QUICK_TARGET_KEY='lt41.quickAddTarget';
const QUICK_TARGET_TREE_KEY='lt41.quickAddTreeId';
function quickAddTargetMode(){try{return localStorage.getItem(QUICK_TARGET_KEY)==="fixed"?"fixed":"current"}catch{return "current"}}
function quickAddFixedTreeId(){try{return localStorage.getItem(QUICK_TARGET_TREE_KEY)||""}catch{return ""}}
function quickTargetPreference(){return {mode:quickAddTargetMode(),treeId:quickAddFixedTreeId()}}
// #2626 2: 쉬운 추가 트리 목록의 ★('늘 열릴 트리') — 같은 한 벌을 쓰고, 별표를 끄면 설정 자체를 지운다(기본 = 모아둔 순간).
function setQuickTargetPreference(pref){try{
  if(pref?.mode==='fixed'&&pref.treeId){localStorage.setItem(QUICK_TARGET_KEY,'fixed');localStorage.setItem(QUICK_TARGET_TREE_KEY,String(pref.treeId));}
  else{localStorage.removeItem(QUICK_TARGET_KEY);localStorage.removeItem(QUICK_TARGET_TREE_KEY);}
}catch{}return quickTargetPreference();}
function currentShareView(){try{return normalizeShareView(memberPrefs(deps.member)?.shareView)}catch{return 'book'}}
// #1696: 보드 판 테마(종이/밤)도 계정 설정이 정본이고, 기기값은 첫 그림 캐시다.
// 바꾸면 열린 보드·지도에 바로 반영한다(프레임 속성 + lt41-board-theme 메시지).
// #853(도현 1~2회차): 기본값은 사용자 테마를 따른다 — 밤 테마면 밤 판, 정원(낮)이면 종이 판.
// 사용자가 [종이|밤]으로 직접 고른 값은 저장해 계속 쓰고, 앱 테마를 바꾸면(syncBoardThemeToApp)
// 다시 그 테마에 맞는 판으로 함께 바뀐다.
// #891(13:59 대표 결정): 판 고르기는 세 상태 — 테마 따라가기(auto, 기본)·종이·밤. 저장값이 없거나
// 'auto'면 앱 테마를 따른다(#853). 화면 단추·메뉴는 저장한 상태를 그대로 보여 주고, 프레임에는
// 해결된 판(종이/밤)을 넘긴다.
function storedBoardTheme(){if(isVisitMode())return 'auto';return readViewPreference(deps.member,localStorage,'boardTheme')}
function resolveBoardTheme(){return storedBoardTheme()==='auto'?(themeTone(readVisitTheme()||readTheme(localStorage))==='light'?'paper':'night'):storedBoardTheme()}
function currentBoardTheme(){return storedBoardTheme()}
function paintBoardThemeControls(){const value=currentBoardTheme();for(const b of document.querySelectorAll('button[data-board-theme]'))b.setAttribute('aria-checked',String(b.dataset.boardTheme===value));}
function applyBoardThemeToFrame(frame){
 const message=frameMessage('boardTheme',resolveBoardTheme());
 try{frame.contentDocument?.documentElement?.setAttribute('data-lt-board-theme',message.value);}catch{}
 sendToFrame(frame,message);
}
function saveBoardTheme(value){
 if(isVisitMode())return false;
 try{writeViewPreference(deps.member,localStorage,'boardTheme',value);if(deps.member?.snapshot().owned&&window.LT41)window.LT41.prefs=memberPrefs(deps.member);}catch{return false;}
 paintBoardThemeControls();
 for(const f of frames())applyBoardThemeToFrame(f);
 return true;
}
for(const b of document.querySelectorAll('button[data-board-theme]'))b.onclick=()=>{
 const next=b.dataset.boardTheme==='night'?'night':b.dataset.boardTheme==='paper'?'paper':'auto';
 if(!saveBoardTheme(next))return;
 notify(t(next==='night'?'settings.boardNightNotify':next==='paper'?'settings.boardPaperNotify':'settings.boardAutoNotify'));
};
// #853: 앱 테마(밤/정원)를 바꾸면 '테마 따라가기' 판도 함께 바뀐다. 사용자가 종이·밤을 직접 골랐으면
// 그 선택을 존중해 그대로 둔다. 열린 화면에 바로 반영한다.
function syncBoardThemeToApp(theme){
 paintBoardThemeControls();
 for(const f of frames())applyBoardThemeToFrame(f);
}
paintBoardThemeControls();
window.addEventListener('message',e=>{
 if(e.origin!==location.origin)return;
 // #891: 보드·지도 드롭의 고르기 요청 — 보드가 이미 적용·저장했으므로 셸은 같은 값으로 맞추고
 // 다른 화면(지도·설정)에 알린다. 알림 문구는 보르지 않는다(판이 바로 바뀌어 보이므로).
 if(e.data?.type===MSG.boardThemeChoice){
  const value=e.data.value==='night'?'night':e.data.value==='paper'?'paper':'auto';
  saveBoardTheme(value);
  return;
 }
 if(e.data?.type===MSG.homeMoment){
  // #1696: 계정이 있으면 먼저 계정에 쓰고 기기 캐시는 그 값을 비춘다.
  const value=normalizeHomeMoment(e.data.value);
  // 같은 선택을 셸 → 첫 화면 → 셸로 다시 받았을 때 저장하지 않는다(화면 메시지는 유지).
  if(JSON.stringify(value)===JSON.stringify(readViewPreference(deps.member,localStorage,'homeMoment')))return;
  try{writeViewPreference(deps.member,localStorage,'homeMoment',value);if(deps.member?.snapshot().owned&&window.LT41)window.LT41.prefs=memberPrefs(deps.member);}catch{}
 }
 if(e.data?.type===MSG.boardTheme){
  const next=e.data.value==='night'?'night':'paper';
  saveBoardTheme(next);
 }
});
$('logout').onclick=async()=>{if(deps.member){await deps.member.act('logout');if(deps.member.snapshot().dirty){notify('미저장 기록이 있어 로그아웃하지 않았어요. 다시 저장하거나 백업해 주세요.');return;}/* 로그아웃 뒤 머리글만 바뀌고 첫 화면 본문·카드·숫자 줄이 회원 상태로 남았다 — 새 문서로 다시 열어 셸 전체를 비로그인 상태로 그린다(account=1·#my/... 같은 기록 주소도 함께 사라진다). */settleHomeTitleHint(false,0,localStorage);try{sessionStorage.setItem('lt41.logoutNotice','1');}catch{}location.replace(location.pathname);return;}const answer=await createWorkspaceApi().logout();if(answer.ok){clearCachedWorkspace(localStorage);forgetLoginSubject(localStorage);forgetMemberChoices(localStorage);settleHomeTitleHint(false,0,localStorage);}notify(answer.ok?'로그아웃했습니다.':'로그아웃하지 못했어요. 다시 시도해 주세요.');};
$('file').onchange=async()=>{
 if(isVisitMode()){$('file').value='';return;}
 const f=$('file').files[0];
 if(!f)return;
 let parsed=null, readError=null;
 try{
  // #1870: 작업공간 저장 한도(server/http.js WORKSPACE_MAX_BODY_BYTES)와 같은 160MiB까지 연다.
  if(f.size>167772160)throw Error('160MiB 이하 파일만 읽습니다.');
  parsed=JSON.parse(await f.text());
 }catch(e){readError=e;}
 if(readError||!backupHasV5(parsed)){
  if(!(await leaveMember()))return;
  const generation=++deps.loadGeneration;
  try{
   if(readError)throw readError;
   if(generation!==deps.loadGeneration)return;
   const d=parsed;
   load(withImportSource(d.state?d:{revision:0,state:d},'backup'),'file');
   if($('account-settings').open)$('account-settings').close();
   notify('파일을 열었어요. 서버에는 저장하지 않습니다.');
  }catch(e){
   if(generation===deps.loadGeneration)notify('불러오기 실패: '+e.message);
  }
  return;
 }
 const generation=++deps.loadGeneration;
 try{
  const doc=readBackupDocument(parsed);
  if(!doc)throw Error('지원하지 않는 러브트리 파일이에요.');
  const snap=deps.member?.snapshot?.()||{};
  if(!snap.owned){
   if(!(await leaveMember()))return;
   if(generation!==deps.loadGeneration)return;
   load(withImportSource({revision:0,state:doc},'backup'),'file');
   if($('account-settings').open)$('account-settings').close();
   notify(t('settings.importNeedLogin'));
   return;
  }
  if(!snap.writable){notify(t('settings.importWorkspaceFailed'));return;}
  const adopted=adoptBackupTrees(deps.member.state(), doc);
  if(generation!==deps.loadGeneration)return;
  deps.member.apply('importBackup',{state:adopted.state});
  const flushed=await deps.member.flushPending();
  if(generation!==deps.loadGeneration)return;
  if(!flushed){notify(t('settings.importWorkspaceFailed'));return;}
  const ready=prepareExtrasImport(remapV5Bundle(readV5Bundle(parsed), adopted.maps), adopted.state);
  const packed=chunkExtrasPayloads(ready.trees);
  const posted=await importExtrasChunks(packed.chunks, (trees)=>fetch('/api/v5/tree-extras/import',{
   method:'POST', credentials:'same-origin',
   headers:{accept:'application/json','content-type':'application/json'},
   body:JSON.stringify({trees})
  }));
  const invalid=posted.invalid+packed.invalid.length+ready.invalid.length;
  if(generation!==deps.loadGeneration)return;
  if($('account-settings').open)$('account-settings').close();
  if(posted.stopped)notify(t('settings.importPartial',{imported:posted.imported,skipped:posted.skipped,invalid}));
  else notify(t('settings.importSaved',{imported:posted.imported,skipped:posted.skipped,invalid}));
 }catch(e){
  if(generation===deps.loadGeneration)notify('불러오기 실패: '+e.message);
 }
};
// #368: #trees select는 옛 내 기록 창의 것으로 함께 없앴다. 트리 고르기는 트리 ▾ 드롭다운(renderTreeMenu)이 맡는다.
// #380 4 2차: 전체 화면·가운데 창 공통 틀을 쓰는 대화상자(편집기·순간 잇기·트리 관리)는 × 도 바깥 클릭·Esc와 같은 규칙을 쓴다.
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{const target=$(b.dataset.close);if(target?.dataset?.ltPanel){shellDialogs.requestClose(b.dataset.close);return;}target.close();});
// #1443: 공유·방문 주소는 첫 그림부터 머리줄 '확인 중'을 건다(index.html 첫 스크립트) — 방문 머리줄에 없는 '순간 추가'가 첫 그림에 보였다 사라지며 머리줄이 밀리지 않게.
// 그 '확인 중'은 이 계정 확인이 끝날 때 푼다(로그인됨·로그아웃·실패·시간 초과 모두). 푸는 곳은 첫 화면·내 화면·둘러보기와 같은 settleHeaderAuth 이고,
// 계정 확인은 내 화면의 회원 확인과 같은 요청 시간 제한(api.mjs DEFAULT_REQUEST_TIMEOUT_MS)을 쓴다 — 늦거나 실패해도 그 안에 로그아웃 모양으로 확정된다.
// 머리줄을 방문 모양으로 그린 뒤에 풀어야 한다(#1963: 먼저 풀면 가려 둔 단추가 잠깐 보였다 사라진다) — 그래서 방문 화면·안내 화면을 그리는 자리에서만 부른다.
let visitorAccountCheck=null,publicRouteLoads=0;
function checkVisitorAccount(generation){
 const check=accountApi.account().catch(()=>null).then(account=>{
  if(visitorAccountCheck===check)visitorAccountCheck=null;
  const here=generation===deps.loadGeneration&&deps.source==='share';
  if(here)deps.onVisitorAccount?.(account?.ok?account:null);
  else{
   // 그사이 다른 화면으로 옮겼다. 내 기록을 확인하는 중이면 그 확인이 머리줄을 확정하므로 여기서 먼저 풀지 않는다.
   if(deps.member?.snapshot()?.phase==='checking')return;
   flowNavigation();
  }
  settleHeaderAuth(!!account?.ok);
  // #2948: 방문 화면은 계정 확인이 끝난 뒤(확인 중 → 확정) 팔로우 단추를 다시 그린다.
  if(here)flowNavigation();
 });
 visitorAccountCheck=check;
}
function publicProblem(answer){
 shellHeader?.setPublicOwner?.(null);
 // #1929: 볼 수 없는 공유 화면에서도 로그인한 회원에게는 계정 단추를 보인다(계정 확인은 성공 화면과 같은 한 번).
 checkVisitorAccount(deps.loadGeneration);
 document.body.removeAttribute('data-public-ai-tester');
 deps.source='share';deps.activeShareId=null;deps.model={trees:[]};window.LT41=null;document.body.dataset.recordSource='share';flowNavigation();document.body.classList.remove('home-screen');hideFrames();$('empty').hidden=false;$('empty-sample').hidden=true;$('empty-records').hidden=true;$('empty-file').hidden=true;if(shareHome)shareHome.hidden=false;
 const messages={share_invalid:['공유 주소를 찾을 수 없어요.','주소를 다시 확인해 주세요.'],share_not_found:['공유 주소를 찾을 수 없어요.','주소가 잘못되었거나 존재하지 않아요.'],share_revoked:['공유가 취소됐어요.','소유자가 이 공유 주소를 회수했습니다.'],share_removed:['공유된 트리가 없어졌어요.','트리가 삭제되었거나 더 이상 공개할 수 없어요.'],share_empty:['아직 공개할 순간이 없어요.','소유자가 순간을 남긴 뒤 다시 열어 주세요.'],share_private:['이 공유는 볼 수 없어요.','소유자가 트리를 비공개로 바꿨어요.'],share_forbidden:['이 공유는 볼 수 없어요.','접근 권한을 확인해 주세요.']};
 messages.public_tree_too_large=['공개 트리를 열 수 없어요.',answer.message||'공개로 불러올 수 있는 기록 크기를 넘었어요.'];
 const [title,detail]=messages[answer.code]||['공유 기록을 불러오지 못했어요.',answer.code==='timeout'?'서버 응답 시간이 초과됐어요. 다시 시도해 주세요.':'잠시 뒤 다시 시도해 주세요.'];$('empty').querySelector('h1').textContent=title;$('empty').querySelector('p').textContent=detail;links();
 // #3074: 불러오지 못했을 때는 [다시 시도]를 보인다 — 같은 주소를 다시 연다(기다리는 시간을 늘리지 않는다).
 const retry=$('empty-share-retry');
 if(retry){retry.hidden=!answer.retry;retry.onclick=()=>{if(answer.retry)answer.retry();};}
}
async function showPublicRoute(route){
 if(route.kind==='visit'&&route.view==='shelf')document.documentElement.dataset.ltVisitShelfEntry='1';
 else delete document.documentElement.dataset.ltVisitShelfEntry;
 publicRouteLoads+=1;
 try{await openPublicRoute(route);}
 finally{
  publicRouteLoads-=1;
  if(!publicRouteLoads)delete document.documentElement.dataset.ltVisitShelfEntry;
  // #1443: 주소가 바뀌어 중간에 그만둔 경우에도 머리줄이 '확인 중'에 남지 않게 한다. 다른 공개 주소를 여는 중이면 그쪽이 맡는다.
  if(!publicRouteLoads&&!visitorAccountCheck&&document.documentElement.dataset.ltAuthPhase==='pending')checkVisitorAccount(null);
 }
}
async function openPublicRoute(route){
 // #1443 3단계(11-27 결정 2): 공유 주소(#share/…, /t/…)는 들어오는 길로만 쓴다 — 같은 기록 칸에서 방문 화면 주소(#visit/…)로 바꿔 연다.
 // 공유 링크는 링크에 적힌 보기로 연다(결정 6). 순간을 가리킨 링크(?moment=)도 그대로 넘긴다.
 if(route.kind!=='visit'&&route.shareId){
  const linkView=['tree','book','board','network'].includes(route.view)?route.view:'';
  const linkMoment=new URLSearchParams(location.hash.split('?')[1]||'').get('moment')||'';
  const linkReel=new URLSearchParams(location.hash.split('?')[1]||'').get('reel')==='1';
  const visitHash=visitEntryRoute(route.shareId,{view:linkView,momentId:linkMoment,reel:linkReel});
  if(visitHash){history.replaceState(history.state,'',visitHash);deps.handledHash=visitHash;route={...route,kind:'visit',view:linkView,...(linkReel?{reel:true}:{})};}
 }
 const requestedHash=location.hash;
 const visiting=route.kind==='visit',wasVisiting=isVisitMode();
 const savedVisit=history.state?.lt41VisitShare===route.shareId?history.state:null;
 // 로그인한 방문자의 계정 연결은 보존하고, 이 트리의 데이터만 읽기 전용으로 싣는다.
 if(!wasVisiting&&deps.member&&!(await (deps.member.snapshot().owned?pauseMember():leaveMember()))){
  if(location.hash===requestedHash)writeLocation('replace');
  return;
 }
 if(location.hash!==requestedHash)return;
 // #1443 2단계: 방문 중에는 기기 저장(lt41.theme)을 읽지 못하므로, 방문자 테마는 저장 차단을 켜기 전에 읽어 둔다.
 const visitorTheme=readTheme(localStorage);
 setVisitMode(visiting);
 // #2015: 방문 길이 시작되는 순간 문을 지나는 전환(약 0.5초)을 시작한다 — 읽기·그리기와 겹쳐 돌아 방문 화면을 늦추지 않는다.
 if(visiting&&!wasVisiting)playVisitDoor('enter');
 if(visiting&&!route.shareId){publicProblem({code:'share_invalid'});return;}
 const generation=++deps.loadGeneration;
 document.body.removeAttribute('data-public-ai-tester');
 deps.activeShareId=route.shareId;
 const views=visiting?['shelf','tree','book','board','network']:['tree','book','board','network'];
 deps.current=screenForView(views.includes(route.view)?route.view:'book')[1];
 deps.handledHash=location.hash;
 $('empty').querySelector('h1').textContent='공유된 순간을 펼치고 있어요.';
 $('empty').querySelector('p').textContent='소유자가 공개한 트리 한 개만 확인합니다.';
 $('empty-sample').hidden=true;$('empty-records').hidden=true;$('empty-file').hidden=true;if(shareHome)shareHome.hidden=true;$('view').hidden=true;$('empty').hidden=false;
 const answer=await (visiting?shareApi.readVisit(route.shareId):shareApi.read(route.shareId||''));if(generation!==deps.loadGeneration||location.hash!==requestedHash)return;if(!answer.ok){publicProblem({...answer,retry:()=>{void showPublicRoute(route);}});return;}
 // 성공 응답이어도 방문·공유 정보와 트리가 없으면 그리지 않고 안내 화면으로 간다(빈 화면·스크립트 오류로 멈추지 않게).
 if(!(visiting?answer.visit:answer.share)||!Array.isArray(answer.tree?.moments)){publicProblem({code:'share_invalid'});return;}
 const share=visiting?answer.visit:answer.share,meta=visiting?answer.visit:answer;
 const handle=publicOwnerHandle(share.owner);
 const exploreUrl=handle?ownerExploreUrl(handle):'';
 // #3001: 공개 아이디·팔로워 수·봇 표시를 머리줄 주인 정보에 함께 싣는다.
 const followerCount=Number.isSafeInteger(share.owner?.followerCount)&&share.owner.followerCount>=0?share.owner.followerCount:undefined;
 const ownerFields={...(followerCount!==undefined?{followerCount}:{}),...(meta.aiTester===true?{aiTester:true}:{})};
 const shelfVisit=visiting&&(views.includes(route.view)?route.view:share.view)==='shelf';
 let publicOwner=handle?{handle,exploreUrl,...ownerFields}:null;
 // #2081: 서재의 안내 줄이 확정된 뒤 프레임을 열어 도구와 본문을 다시 밀지 않는다.
 if(shelfVisit&&handle){
   const result=await publicOwnerApi.discover({owner:handle,limit:1}).catch(()=>null);
   if(generation!==deps.loadGeneration||location.hash!==requestedHash)return;
   const count=result?.owner?.treeCount;
   if(result?.ok&&result.owner?.handle===handle&&Number.isSafeInteger(count)&&count>=0)publicOwner={handle,treeCount:count,exploreUrl,...ownerFields};
 }
 shellHeader?.setPublicOwner?.(publicOwner);
 document.body.toggleAttribute('data-public-ai-tester',meta.aiTester===true);
 if(visiting){setVisitPrefs(share.prefs);if(!wasVisiting||!readVisitTheme())setVisitTheme(visitorTheme);window.LT41=null;}
 deps.activeShareId=share.shareId||share.id;
 const view=views.includes(route.view)?route.view:share.view;
 // #1443: 개인 페이지 최근 순간에서 왔으면 그 순간으로. 일반 공유 주소니까 방문 상태(순간보다 화면 기록)보다 요청을 우선함. 응답에 없는 순간은 첫 순간으로 돌림.
 const requestedMoment=new URLSearchParams((requestedHash.split('?')[1]||'')).get('moment')||'';
 const entryId=requestedMoment&&answer.tree.moments.some(moment=>moment.id===requestedMoment)?requestedMoment:share.entryMomentId;
 const momentId=(visiting&&(savedVisit?.lt58MomentId||savedVisit?.lt41VisitMoment))||entryId;
 deps.current=screenForView(view)[1];
 // #2347: 안내 줄 공감·댓글 칩의 수가 첫 화면부터 보이게 방문 응답의 통계를 셸 전역에 보관한다.
 if(visiting&&answer.stats&&typeof answer.stats==='object')window.LT41_VISIT_STATS=answer.stats;
 load({revision:0,state:{version:1,trees:[answer.tree]},visitShelf:answer.shelf},'share',{treeId:answer.tree.id,momentId});
 // #891: 공유 주소가 특정 순간을 가리키면 보드에서 상세 판을 연다.
 if(view==='board'&&momentId&&savedVisit?.lt41BoardDetail!==false)requestBoardOpen(momentId);
 deps.activeShareId=share.shareId||share.id;show(deps.current,false);writeLocation('replace');
 if(handle&&!shelfVisit)void publicOwnerApi.discover({owner:handle,limit:1}).then(result=>{
   if(generation!==deps.loadGeneration||deps.source!=='share'||!result.ok||result.owner?.handle!==handle)return;
   const treeCount=result.owner.treeCount;
   if(Number.isSafeInteger(treeCount)&&treeCount>=0)shellHeader?.setPublicOwner?.({handle,treeCount,exploreUrl,...ownerFields});
 });
 // 기존 공개 읽기 API만 사용한다. 별도로 계정 화면을 불러오지 않고 로그인 표시만 확인한다. 확인이 끝나면 머리줄 '확인 중'도 푼다.
 if(visiting||!deps.member?.snapshot().owned)checkVisitorAccount(generation);
 notify([t('visit.intro'),meta.aiTester?t('visit.introAi'):'',meta.omittedPrivateMedia?t('visit.introPrivateMedia',{count:meta.omittedPrivateMedia}):''].filter(Boolean).join(' '),{visitorIntro:true});
}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{
 // 2026-11-23: 로그아웃 서재 탭도 로그인으로 즉시 이동시키지 않고 빈 상태에서 로그인 단추를 안내한다.
 // 261118 대표 지적 2차 5: 서재 화면에서 콕·보드·지도는 마지막에 본 트리(서재 가운데 책의 트리)로 연다.
 if(!isVisitMode()&&deps.current==='track32-bookshelf.html'&&b.dataset.view!=='track32-bookshelf.html'){const treeId=lastShelfTreeId();
  if(treeId&&deps.model?.trees?.some(t=>t.id===treeId)&&window.LT41?.tree?.id!==treeId){deps.current=b.dataset.view;choose(treeId);writeLocation();return;}}
 show(b.dataset.view,true,'',true);});
for(const f of frames())f.addEventListener('load',()=>{frameLoaded(f);
 // #894: 새로 뜬 안쪽 화면에도 움직임 끄기 상태를 알린다(메모리 상태 — 화면을 다시 열면 처음 상태).
 try{f.contentWindow.postMessage({type:MSG.motion,paused:deps.motionPaused},location.origin)}catch{}});
// #1924 59번 3차: 설정 창(#account-settings) 몫은 누를 때 불러오고 한가할 때 미리 받는다.
// 부팅에 필요한 답(공개 주소·프레임 적용·머리줄 점·고급 기능 판정)은 지금처럼 같은 묶음에 둔다.
const loadSettingsDialog=loadOnce(()=>import('./settings.mjs').then(m=>m.createSettingsDialog({deps,boot:{
 applyAdvanced,readAdvanced,advancedKey,currentDateStyle,currentPageTurn,currentStartPlace,currentNetworkView,currentShareView,currentBoardTheme,
 applyDateStyleToFrame,applyPageTurnToFrame,applyNetworkViewToFrame,applyBoardThemeToFrame,sendToFrame,mountLists,quickAddTargetMode,quickAddFixedTreeId,QUICK_TARGET_KEY,QUICK_TARGET_TREE_KEY,NETWORK_VIEW_KEY,NETWORK_VIEW_NAMES
}})));
const settingsDialog=lazyProxy(loadSettingsDialog);
warmOnIntent($('account-open-settings'),loadSettingsDialog);
warmWhenIdle(()=>settingsDialog.__warm());
return {
 updatesReady, showPublicRoute, getFeedbackDialog:()=>feedbackDialog, getFeedbackBoard:()=>feedbackBoard, clearReplyCount:()=>onReplyCount(0), refreshMyNewsCount:()=>myNewsMount.refreshCount(), openMyNews:(options)=>myNewsMount.open(options), getAccountTip:()=>accountTip, applyAdvanced, applyDateStyleToFrame, applyPageTurnToFrame, applyNetworkViewToFrame, applyBoardThemeToFrame, syncBoardThemeToApp, quickTargetPreference, setQuickTargetPreference, readAdvanced, advancedKey, currentDateStyle, currentPageTurn, sendToFrame, currentStartPlace, currentShareView, currentBoardTheme, paintBoardThemeControls,
 profileDirty:(...a)=>settingsDialog.profileDirty(...a),
 paintSettingsProfile:(...a)=>settingsDialog.paintSettingsProfile(...a),
 accountConfirmMatches:(...a)=>settingsDialog.accountConfirmMatches(...a),
 openAccountData:(...a)=>settingsDialog.openAccountData(...a),
 openAccountSettings:(...a)=>settingsDialog.openAccountSettings(...a),
 paintDateStyleControls:(...a)=>settingsDialog.paintDateStyleControls(...a),
 paintSettingsShelfView:(...a)=>settingsDialog.paintSettingsShelfView(...a),
 paintStartPlaceControls:(...a)=>settingsDialog.paintStartPlaceControls(...a),
 paintShareControls:(...a)=>settingsDialog.paintShareControls(...a),
 paintQuickTargetControls:(...a)=>settingsDialog.paintQuickTargetControls(...a),
 paintNetworkViewControls:(...a)=>settingsDialog.paintNetworkViewControls(...a),
 paintPageTurnControls:(...a)=>settingsDialog.paintPageTurnControls(...a),
 paintTreeVisibilityList:(...a)=>settingsDialog.paintTreeVisibilityList(...a),
 paintSettingsUsage:(...a)=>settingsDialog.paintSettingsUsage(...a),
 loadTreeVisibility:(...a)=>settingsDialog.loadTreeVisibility(...a),
 paintTreeManagerVisibility:(...a)=>settingsDialog.paintTreeManagerVisibility(...a),
 paintSettingsTab:(...a)=>settingsDialog.paintSettingsTab(...a),
 focusSettingsSection:(...a)=>settingsDialog.focusSettingsSection(...a),
 fillProfileForm:(...a)=>settingsDialog.fillProfileForm(...a),
 paintScreenControls:(...a)=>settingsDialog.paintScreenControls(...a)
};
}








