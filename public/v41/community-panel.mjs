import {createCommunityApi,publicOwnerHandle} from './community-api.mjs';
import {showCommentUndo} from './comment-undo.mjs';
import {communityBody} from './panel-templates/community.mjs';
import {createDiscoverViewPicker,renderDiscoverPreview,startDiscoverPreviewCycle,stopDiscoverPreviewCycle} from './community-discover-views.mjs';
import {visitEntryRoute} from './selection-location.mjs';
import {personHash} from './person-route.mjs';
import {commentHead} from './community-comment-head.mjs';
// #1846 2단계: 답글(한 단계) 묶음·접기·쓰기 칸은 순간 댓글과 같은 한 벌을 쓴다.
import {commentErrorMessage,commentThreads,threadNodes} from './community-comment-thread.mjs';
import {attachTextTranslation} from './text-translation.mjs';
import {memberLoginUrl} from './member-entry.mjs';
import {readTheme} from './header-state.mjs';
import {displayTreeTitle} from './tree-name.mjs';
import {tagKey} from './tags.mjs';
import {youtubeIdFrom} from './youtube-id.mjs';
import {videoThumbnailCandidates} from './community-moment-trees.mjs';
import {setThumbnailCandidates} from './thumb-fallback.mjs';
// #480 L13: 둘러보기 카드·댓글의 날짜도 책·보드·지도와 같은 한 벌로 적는다.
import {formatDisplayDate} from './book-usability.mjs';
import {matchGroups,sectionGroups} from './group-search.mjs';
// #547·#701 규칙: 서버가 내려주는 시각(UTC 타임스탬프)은 기기 지역 날짜로 바꿔 보여 준다(#547 한 벌).
import {localDateOnly} from './local-date.mjs';
// #792 4단계 ⑤: 공개 무대 담기 단추와 '이번 주 인기 무대' 줄의 규칙은 community-stages.mjs 한 곳에 둔다.
import {POPULAR_STAGE_TITLE,publicStageCount,stageVoteLabel,stageVoteNotice,stageMomentTitle,readStage,toggleStage} from './community-stages.mjs';
// #1025: [순간] 탭 — 공개 세로 순간 숏츠 보기(서버 조회·세로 판정은 기존 한 벌 재사용).
import {shellViewReady} from './shell/view-ready.mjs';
import {watchCommunityShare} from './shell/community-screen.mjs';
import {mountMoments} from './community-moments.mjs';
import {createViewerHide,ensureViewerHideMember} from './community-viewer-hide.mjs';
import {peopleMode,peopleUsable,peopleFallback,peopleItems,uniqueCards,personRowParts,followStrip,followPeopleRows} from './community-people.mjs';
import {createExploreLayers} from './community-history.mjs';
// #1098 2단계: 판의 순간 목록 — 순간 카드에 그 순간의 ♡·댓글 수, ♡ 누르기·댓글 쓰기는 순간 단위 API(서버 #1136).
import {mountMomentList} from './community-moment-list.mjs';
import {askAppConfirm} from './confirm.mjs';
import {openDialog,closeDialog} from './dialog-host.mjs';
import {NO_FOLLOWS} from './community-follows.mjs';
import {t,applyStaticLang} from './i18n/index.mjs';
import {normalizeFavoriteCountries} from './domain.mjs';
import {DISCOVER_MIN_MOMENTS} from './first-tree-guide.mjs';
const MY_ARTISTS_KEY='lt41.myArtists';
const el=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!=null)node.textContent=text;return node;};
const emotionLabel=value=>{const text=String(value||'').trim();return text?t(text):'';};
// 셸이 낯선 주소를 #home으로 바꾸기 전에(module import 시점) 직접 들어온 주소를 기억한다(#1025).
const hashNow=()=>typeof location!=='undefined'?(location.hash||''):'';
const momentsHash=()=>{const match=/^#explore\/moments(?:\?(.*))?$/.exec(hashNow());if(!match)return null;const query=new URLSearchParams(match[1]||'');return {scope:query.get('scope')||'all',share:query.get('share')||'',moment:query.get('moment')||'',explicit:query.has('scope')||query.has('share'),artist:query.get('artist')||'',explicitArtist:query.has('artist')};};
// #1843: 트리 둘러보기의 공개 주인 조건은 주소를 기준으로 한다.
const ownerHash=()=>{const match=/^#explore(?:\?(.*))?$/.exec(hashNow());return match?String(new URLSearchParams(match[1]||'').get('owner')||'').trim().toLowerCase():'';};
const followHash=()=>/^#explore\?/.test(hashNow())&&new URLSearchParams(hashNow().split('?')[1]).get('scope')==='follow';
export function mountCommunity({button,dialog,onOpenShare,onStartRecord,onShareOwn,hasOwnTree,getDateStyle,onAddToTree,onOpenOwnMoment=null,onVisitTree=null,visitSave=null,notify,memberLogin,onOpenSettings=null,isMember=()=>false,requireLogin=null,writeMember=null,communityFollows=null,getFavoriteCountries=null,setFavoriteCountries=null,getShareContext=watchCommunityShare()}){
 let visitItem=null;
 let dupTitles=new Set();
 const canHide=writeMember||isMember;
 if(!dialog.querySelector('#community-search-form')) dialog.querySelector('#community-preview').insertAdjacentHTML('beforebegin',communityBody);
 applyStaticLang(dialog);
 // 제목은 줄바꿈, 안내 줄은 개수를 쓴다.
 const templateTitle=dialog.querySelector('#community-title');if(templateTitle)templateTitle.innerHTML=t('explore.heading');
 const templateNote=dialog.querySelector('#community-note-text');if(templateNote)templateNote.textContent=t('explore.noteMinTrees',{count:DISCOVER_MIN_MOMENTS});
 const tabTreesButton=dialog.querySelector('#community-tab-trees');if(tabTreesButton)tabTreesButton.textContent=t('explore.tabTrees');
 const tabMomentsButton=dialog.querySelector('#community-tab-moments');if(tabMomentsButton)tabMomentsButton.textContent=t('explore.tabMoments');
 const tabsList=dialog.querySelector('.community-tabs');if(tabsList)tabsList.setAttribute('aria-label',t('explore.tabsAria'));
 // #2130: 로그인한 사람의 공개 아이디 — 내 공개 트리 카드에 '내 트리' 표시를 단다. 로그아웃이면 묻지 않는다.
 let ownHandle='',ownHandleAsked=false;
 function askOwnHandle(){
  // #2015: 방문(감상) 화면에 들어갈 때는 둘러보기 판이 닫혀 있다 — 내 공개 아이디는 둘러보기를 열었을 때만 묻는다(방문 요청 유지).
  if(!dialog.open)return;
  if(ownHandleAsked||!(typeof communityFollows?.ownHandle==='function'&&communityFollows.isMember()))return;
  ownHandleAsked=true;
  void Promise.resolve(communityFollows.ownHandle()).then(handle=>{
   if(typeof handle==='string'&&handle&&handle!==ownHandle){ownHandle=handle;render();}
  }).catch(()=>{});
 }
 // #2130: 로그인이 늦게 확인되어도 표시가 붙게 — 보는 사람이 바뀌면 다시 묻는다.
 communityFollows?.onChange?.(kind=>{if(kind==='viewer'){ownHandle='';ownHandleAsked=false;askOwnHandle();}});
 const api=createCommunityApi({requireLogin,isMember:canHide}),form=dialog.querySelector('#community-search-form'),query=dialog.querySelector('#community-query'),list=dialog.querySelector('#community-list'),feedback=dialog.querySelector('#community-feedback'),more=dialog.querySelector('#community-more'),preview=dialog.querySelector('#community-preview'),sortSelect=dialog.querySelector('#community-sort');
 // #1025: [트리] [순간] 탭 — 주소 #explore/moments 는 새로고침·공유로 유지한다.
 const treeTab=dialog.querySelector('#community-tab-trees'),momentsTab=dialog.querySelector('#community-tab-moments');
 // #1802: 휴대폰 쇼츠는 머리줄을 숨겨 영상 높이를 지킨다 — 그 줄 끝의 ☰가 머리줄의 같은 공통 메뉴를 연다.
 const foldMenu=document.getElementById?.('header-overflow')||null,foldMore=document.getElementById?.('mobile-more')||null;
 const momentsMenu=el('button','moments-menu-button','☰');
 momentsMenu.type='button';
 momentsMenu.setAttribute('aria-label',t('explore.commonMenu'));
 momentsMenu.setAttribute('aria-haspopup','true');
 momentsMenu.setAttribute('aria-controls','header-overflow');
 momentsMenu.setAttribute('aria-expanded','false');
 momentsMenu.onclick=event=>{event.stopPropagation();foldMore?.click();};
 const treePanel=dialog.querySelector('#community-tree-panel'),momentsPanel=dialog.querySelector('#community-moments-panel');
 // 트리 목록의 검색·정렬·즐겨찾기와 쇼츠 조작 단추는 같은 탭 줄을 쓴다.
 const toolbarTabs=dialog.querySelector('.community-tabs'),topRow=el('div','community-top-row'),sortLabel=form.querySelector('.community-sort-label');
 // #2543: 제목 → ※ 표시 → 위쪽 줄 → 카드 차례. 위쪽 줄을 ※ 표시 바로 뒤에 둔다.
 const treeNote=dialog.querySelector('#community-tree-panel .panel-note');
 let treeHeading0=dialog.querySelector('#community-tree-panel .panel-heading');
 if(treeNote&&treeHeading0&&!treeHeading0.contains(treeNote))treeHeading0.append(treeNote);
 const treeHeading=treeHeading0;
 // #2633 1번: 줄은 제목 블록 뒤에 둔다.
 if(treeHeading&&typeof treeHeading.after==='function')treeHeading.after(topRow);else toolbarTabs.before(topRow);
 // 붙는 자리에는 패널 안쪽 여백이 있다. 기준점과 줄을 같은 자리에 두고 실제로 붙는 순간을 잰다.
 const stuckSentinel=typeof IntersectionObserver==='function'?document.createElement('div'):null;
 const paintStuck=()=>{
  if(!stuckSentinel||!dialog.open)return;
  const stuck=!topRow.classList.contains('is-moments')&&topRow.getBoundingClientRect().top>stuckSentinel.getBoundingClientRect().bottom+.5;
  topRow.classList.toggle('is-stuck',stuck);
 };
 if(stuckSentinel){
  stuckSentinel.setAttribute('aria-hidden','true');
  stuckSentinel.style.cssText='height:2px;margin:-2px 0 0;pointer-events:none';
  topRow.before(stuckSentinel);
  dialog.addEventListener('scroll',paintStuck,{passive:true});
  window.addEventListener('resize',paintStuck);
 }
 if(foldMenu&&typeof MutationObserver==='function')new MutationObserver(()=>momentsMenu.setAttribute('aria-expanded',String(foldMenu.hidden===false))).observe(foldMenu,{attributes:true,attributeFilter:['hidden']});
 // #1766: 이모지 돋보기 대신 다른 화면과 같은 선 아이콘을 찾기 칸 앞에 둔다.
 query.placeholder=t('youtubeSearch.button');query.setAttribute('aria-label',t('explore.searchLabel'));
 function searchIcon(){
  const ns='http://www.w3.org/2000/svg',icon=document.createElementNS(ns,'svg');
  icon.setAttribute('class','community-search-icon');icon.setAttribute('viewBox','0 0 24 24');
  icon.setAttribute('aria-hidden','true');
  for(const {tag,...attrs} of [{tag:'circle',cx:'10.5',cy:'10.5',r:'6.5'},{tag:'line',x1:'15.3',y1:'15.3',x2:'21',y2:'21'}]){
   const part=document.createElementNS(ns,tag);
   for(const [name,value] of Object.entries(attrs))part.setAttribute(name,value);
   icon.append(part);
  }
  return icon;
 }
 const searchToggle=el('button','community-search-toggle');
 searchToggle.type='button';searchToggle.setAttribute('aria-label',t('explore.searchOpen'));
 searchToggle.setAttribute('aria-expanded','false');searchToggle.setAttribute('aria-controls',form.id);
 searchToggle.append(searchIcon());form.prepend(searchIcon());form.hidden=true;
 const searchClose=el('button','community-search-close','×');
 searchClose.type='button';searchClose.setAttribute('aria-label',t('explore.searchClose'));searchClose.hidden=true;
 const favoritesToggle=el('button','community-favorites-toggle','☆');
 favoritesToggle.type='button';
 favoritesToggle.setAttribute('aria-label',t('explore.favoritesToggle'));favoritesToggle.setAttribute('aria-haspopup','dialog');
 favoritesToggle.setAttribute('aria-controls','community-favorites');favoritesToggle.setAttribute('aria-expanded','false');
 // #2543: '돌려 보기'는 기본 꺼짐. 켜기 단추를 바꾸면 카드를 다시 그려 순환을 켜고 끈다.
 const discoverViews=createDiscoverViewPicker(()=>{swapCardViews();},()=>{swapCardViews();});
 // #2543 보충: 휴대폰에서는 [트리·순간]도 정렬 단추와 같은 접은 단추 + 같은 모양 목록이다.
 const mobileTabsWrap=el('div','community-mobile-tabs');
 const mobileTabsButton=el('button','community-mobile-tabs-button');
 mobileTabsButton.type='button';
 mobileTabsButton.setAttribute('aria-label',t('explore.viewAria'));
 mobileTabsButton.setAttribute('aria-haspopup','menu');
 mobileTabsButton.setAttribute('aria-expanded','false');
 const mobileTabsMenu=el('div','community-sort-menu community-mobile-tabs-menu');
 mobileTabsMenu.setAttribute('role','menu');
 mobileTabsMenu.setAttribute('aria-label',t('explore.viewAria'));
 mobileTabsMenu.hidden=true;
 const mobileTabItems=[['trees',t('explore.tabTrees'),treeTab],['moments',t('explore.tabMoments'),momentsTab]];
 const mobileTabOptions=mobileTabItems.map(([value,label,tab])=>{
  const option=el('button','community-sort-option',label);
  option.type='button';
  option.setAttribute('role','menuitemradio');
  option.dataset.tab=value;
  option.onclick=()=>{closeMobileTabs();tab?.click();mobileTabsButton.focus();};
  mobileTabsMenu.append(option);
  return option;
 });
 const setChipLabel=(node,label)=>{
  const doc=node.ownerDocument||document;
  if(typeof node.replaceChildren==='function'&&typeof doc?.createTextNode==='function'){
   const caret=doc.createElement('span');caret.className='community-chip-caret';caret.textContent=' ▾';
   node.replaceChildren(doc.createTextNode(label),caret);
  }else node.textContent=label+' ▾';
 };
 mobileTabsWrap.append(mobileTabsButton,mobileTabsMenu);
 function paintMobileTabs(){
  const momentsOn=currentTab==='moments';
  setChipLabel(mobileTabsButton,momentsOn?t('explore.tabMoments'):t('explore.tabTrees'));
  mobileTabOptions.forEach((option,index)=>{
   const on=mobileTabItems[index][0]===currentTab;
   option.setAttribute('aria-checked',String(on));
   option.classList.toggle('is-selected',on);
   option.textContent=(on?'✓  ':'')+mobileTabItems[index][1];
  });
 }
 function closeMobileTabs(){
  if(mobileTabsMenu.hidden)return;
  mobileTabsMenu.hidden=true;
  mobileTabsButton.setAttribute('aria-expanded','false');
 }
 function openMobileTabs(){
  paintMobileTabs();
  mobileTabsMenu.hidden=false;
  mobileTabsButton.setAttribute('aria-expanded','true');
  pinMenu(mobileTabsMenu,mobileTabsButton,128);
  const options=[...mobileTabsMenu.querySelectorAll('.community-sort-option')];
  (options.find(option=>option.getAttribute('aria-checked')==='true')||options[0])?.focus();
 }
 mobileTabsButton.onclick=()=>{mobileTabsMenu.hidden?openMobileTabs():closeMobileTabs();};
 mobileTabsButton.addEventListener('keydown',event=>{
  if(event.key==='ArrowDown'||event.key==='Enter'||event.key===' '){event.preventDefault();openMobileTabs();}
 });
 mobileTabsMenu.addEventListener('keydown',event=>{
  const options=[...mobileTabsMenu.querySelectorAll('.community-sort-option')];
  const index=options.indexOf(document.activeElement);
  if(event.key==='Escape'){event.preventDefault();closeMobileTabs();mobileTabsButton.focus();}
  else if(event.key==='Tab'){closeMobileTabs();}
  else if(event.key==='ArrowDown'||event.key==='ArrowUp'){
   event.preventDefault();
   const next=event.key==='ArrowDown'?(index+1)%options.length:(index-1+options.length)%options.length;
   options[next]?.focus();
  }else if(event.key==='Home'){event.preventDefault();options[0]?.focus();}
  else if(event.key==='End'){event.preventDefault();options[options.length-1]?.focus();}
 });
 dialog.addEventListener('pointerdown',event=>{if(!mobileTabsMenu.hidden&&!mobileTabsWrap.contains(event.target))closeMobileTabs();});
 mobileTabsButton.addEventListener('blur',()=>{setTimeout(()=>{if(!mobileTabsWrap.contains(document.activeElement))closeMobileTabs();},0);});
 topRow.append(toolbarTabs,mobileTabsWrap,discoverViews.element,searchToggle,form,searchClose,favoritesToggle,sortLabel,momentsMenu);
 const searchClear=el('button','community-search-clear','⌫');
 searchClear.type='button';searchClear.setAttribute('aria-label',t('explore.searchClear'));
 form.append(searchClear);
 sortSelect.setAttribute('aria-hidden','true');sortSelect.tabIndex=-1;
 const popularOption=sortSelect?.querySelector('option[value=popular]');
 if(popularOption)popularOption.textContent=t('explore.sortPopular');
 const newestOption=sortSelect?.querySelector('option[value=newest]');
 if(newestOption)newestOption.textContent=t('explore.sortNewest');
 // 값은 기존 select에 남겨 API·설정 계약을 유지하고, 실제 고르는 판은 화면 안에서 그린다.
 const sortButton=el('button','community-sort-trigger');
 sortButton.type='button';sortButton.setAttribute('aria-label',t('explore.sortAria'));
 sortButton.setAttribute('aria-haspopup','listbox');sortButton.setAttribute('aria-expanded','false');
 const sortMenu=el('div','community-sort-menu');
 sortMenu.id='community-sort-menu';sortMenu.setAttribute('role','listbox');sortMenu.setAttribute('aria-label',t('explore.sortSelectAria'));sortMenu.hidden=true;
 const sortItems=[['newest',t('explore.sortNewest')],['popular',t('explore.sortPopular')]];
 let sortActive=0;
 const sortOptions=sortItems.map(([value,label])=>{
  const option=el('button','community-sort-option');option.type='button';option.dataset.sort=value;
  option.setAttribute('role','option');option.id='community-sort-'+value;
  option.onclick=()=>chooseSort(value);
  sortMenu.append(option);return option;
 });
 const paintSort=()=>{
  sortItems.forEach(([value,label],i)=>{
   sortOptions[i].textContent=(sortSelect.value===value?'✓  ':'　')+label;
   sortOptions[i].setAttribute('aria-selected',String(sortSelect.value===value));
   sortOptions[i].classList.toggle('is-selected',sortSelect.value===value);
   sortOptions[i].classList.toggle('is-active',i===sortActive);
  });
  setChipLabel(sortButton,(sortItems.find(([value])=>value===sortSelect.value)||sortItems[0])[1]);
  if(!sortMenu.hidden)sortMenu.setAttribute('aria-activedescendant',sortOptions[sortActive]?.id||'');
 };
 const closeSort=()=>{sortMenu.hidden=true;sortButton.setAttribute('aria-expanded','false');sortMenu.removeAttribute('aria-activedescendant');};
 const openSort=()=>{sortActive=Math.max(0,sortItems.findIndex(([v])=>v===sortSelect.value));paintSort();sortMenu.hidden=false;sortButton.setAttribute('aria-expanded','true');sortMenu.setAttribute('aria-activedescendant',sortOptions[sortActive]?.id||'');pinMenu(sortMenu,sortButton,168);};
 function chooseSort(value){
  const changed=sortSelect.value!==value;sortSelect.value=value;paintSort();closeSort();sortButton.focus();
  if(changed)sortSelect.onchange?.();
 }
 sortButton.onclick=()=>sortMenu.hidden?openSort():closeSort();
 sortButton.addEventListener('keydown',event=>{
  if(event.key==='Escape'){if(!sortMenu.hidden){event.preventDefault();event.stopPropagation();closeSort();}return;}
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
   event.preventDefault();if(sortMenu.hidden)openSort();
   else{sortActive=(sortActive+(event.key==='ArrowDown'?1:-1)+sortItems.length)%sortItems.length;paintSort();}
  }
  if(event.key==='Enter'&& !sortMenu.hidden){event.preventDefault();chooseSort(sortItems[sortActive][0]);}
 });
 sortMenu.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();closeSort();sortButton.focus();}});
 sortLabel.append(sortButton,sortMenu);
 // 바깥 누름 및 탭 이동 시 접고, 선택값은 유지한다.
 dialog.addEventListener('pointerdown',event=>{if(!sortMenu.hidden&&!sortLabel.contains(event.target))closeSort();});
 sortButton.addEventListener('blur',()=>{setTimeout(()=>{if(!sortLabel.contains(document.activeElement))closeSort();},0);});
 paintSort();

 // #480 L13: 계정 설정의 날짜 표기. 넘겨받지 않으면 기본(dot) — 새 규칙을 만들지 않는다.
 const dateStyle=()=>(typeof getDateStyle==='function'?getDateStyle():'dot');
 // 하은 1회차(261116,#728 후속): 새벽(KST 0~9시, UTC 전날)에 담은 순간의 둘러보기 카드가
 // '2026. 11. 15'(UTC 날짜 절단)로 나왔다. 예전 String(createdAt).slice(0,10) 절단 대신
 // localDateOnly(#547 한 벌)로 기기 지역 날짜를 만들어 formatDisplayDate에 넘긴다.
 const when=value=>formatDisplayDate(localDateOnly(value),dateStyle());
 const historyLayers=createExploreLayers();
 let exploreReady;
 const painted = (tab, valid) => { if (tab === currentTab) exploreReady?.(() => tab === currentTab && valid()); };
 const viewerHide=createViewerHide(undefined,{api});
 // #2440 2단계: 지역 고르기 상태 — 고른 값은 이 기기에만 기억한다(설정 국가는 계정 prefs이며 바꾸지 않는다).
 const REGION_KEY='lt41.discover.region';
 let rememberedRegion=null;
 try{const storedRegion=localStorage.getItem(REGION_KEY);if(storedRegion==='mine'||storedRegion==='all'||/^[a-z]{2}$/.test(storedRegion||''))rememberedRegion=storedRegion;}catch{}
 const ownCountryCode=()=>{const code=globalThis.LT41?.prefs?.country;return typeof code==='string'&&/^[a-z]{2}$/.test(code)?code:'';};
 let discoverRegion=rememberedRegion||'all';
 let regionNeedsCountry=false,regionFewActive=false,regionFewBoundary=0,regionCountries=[];
 const saveDiscoverRegion=value=>{rememberedRegion=value;discoverRegion=value;regionFewActive=false;regionFewBoundary=0;try{localStorage.setItem(REGION_KEY,value);}catch{}};
 // 직접 고른 적이 없으면(기억값 없음) 처음 불러올 때 내 나라가 있으면 그 나라로 시작한다(#2440 ②).
 const resolveDefaultRegion=()=>{if(rememberedRegion===null)discoverRegion=ownCountryCode()?'mine':'all';};
 resolveDefaultRegion();
 // 계정 동기화가 정본보다 늦게 도착해 첫 목록이 전 세계로 열린 경우, 동기화 알림에 기본값을 다시 맞춰 연다.
 try{globalThis.addEventListener?.('lt41:member-synced',()=>{if(rememberedRegion!==null)return;const before=discoverRegion;resolveDefaultRegion();if(ownCountryCode()!==regionPaintedOwn)paintRegionOptions();if(before!==discoverRegion){paintRegionScope();if(currentTab==='trees'&&treesLoaded)void load(false);}});}catch{}
 const moments=momentsPanel?mountMoments({communityFollows,canHide,viewerHide,onViewerHideChange:()=>render(),panel:momentsPanel,onPaint:valid=>painted('moments', valid),onOpenShare,onAddToTree,onOpenOwnMoment,onStartRecord,hasOwnTree,notify,memberLogin,api,when,historyLayers,isMember,requireLogin,getFavoriteArtists:()=>myArtists,openFavoriteArtists:()=>openFavorites({catalog:true,fromMoments:true}),getShareContext:()=>getShareContext()||dialog?.dataset?.ltShareContext||'',getRegion:()=>discoverRegion==='all'?'':discoverRegion,onScopeChange:(scope,shareId,artist,opts)=>writeMomentsScopeHash(scope,shareId,artist,opts)}):null;
 if(typeof window!=='undefined'&&typeof window.addEventListener==='function')window.addEventListener('lt41:viewer-hide',()=>{viewerHide.refresh();refreshHiddenFeed();});
 function refreshHiddenFeed(){render();moments?.reloadHidden();}
 // 주소(#)의 가수·범위를 먼저 적용한다. 주소에 없는 것은 이 기기에 기억한 값으로 연다(#1845 2번).
 const applyMomentsAddress=scope=>{if(!scope)return;if(scope.explicitArtist)moments?.applyArtist?.(scope.artist);else moments?.applyRememberedArtist?.();if(scope.explicit)moments?.applyScope(scope.scope,scope.share,scope.moment);else moments?.applyRemembered?.();};
 let currentTab='trees',hashGuard=false;
 const writeHash=value=>{
  if(typeof history==='undefined'||typeof history.pushState!=='function'||typeof history.replaceState!=='function')return;
  hashGuard=true;
  (value?history.pushState:history.replaceState).call(history,null,'',value||'#home');
  setTimeout(()=>{hashGuard=false;},0);
 };
  function writeMomentsScopeHash(scope,shareId,artist='',{replace=false}={}){
   // #1845 2번: 가수는 주소에 함께 쓴다. 가수가 있으면 범위도 적어 새로고침 뒤에도 같은 자리가 된다.
   const parts=[];
   if(scope==='mine')parts.push('scope=mine');
   else if(scope==='tree'&&shareId)parts.push('scope=tree','share='+encodeURIComponent(shareId));
   else if(artist)parts.push('scope=all');
   if(artist)parts.push('artist='+encodeURIComponent(artist));
   const value='#explore/moments'+(parts.length?'?'+parts.join('&'):'');
   if(hashNow()===value)return;
   hashGuard=true;
   if(replace)history.replaceState(null,'',value);else history.pushState(null,'',value);
   setTimeout(()=>{hashGuard=false;},0);
  }
  let cursor='',loading=false,items=[],selectedId=null,selectedArtist='',loadId=0,publicGroups=[];
 let totalVisible=0,peopleShown=false,peopleOff=false;
 // #2633 5번: '다음 공개 트리 보기' 단추 옆 'N개 중 M개 봄' 표시와, 카드를 열어 돌아온 뒤 자리(스크롤·이어 붙인 수) 유지.
 const seenProgress=el('span','community-seen-progress');
 seenProgress.hidden=true;seenProgress.setAttribute('role','status');
 if(more.parentNode)more.parentNode.insertBefore(seenProgress,more.nextSibling);
 else if(typeof more.after==='function')more.after(seenProgress);
 const paintSeenProgress=()=>{if(!totalVisible||!items.length){seenProgress.hidden=true;return;}seenProgress.hidden=false;seenProgress.textContent=t(peopleShown?'discover.seenPeople':'discover.seenProgress',{total:totalVisible,seen:Math.min(items.length,totalVisible)});};
 let returnScrollTop=null;
 let visitReturn=null;
 // #3074: 누르고 있는 카드 — 목록이 다시 그려져 카드가 사라져도 누름을 잃지 않게 적어 둔다.
 let pressedCard=null;
 // #3074: 뗀 자리에서 대신 연 뒤 새 카드에 오는 click 을 한 번 거른다(두 번 열리지 않게).
 let suppressNextClick=false;
 // #3074: 길게 누른 뒤 오는 click 은 열지 않는다(누른 시각을 적어 둔다).
 let pressStartedAt=0;
 let pressTooLong=false;
 let visitScrollToken=0;
 let visitAnchorCleanup=null;
 let treesLoaded=false;
 let treeReadFailed=false;
 // 표시된 목록은 #community-list에서만 읽는다. 검색어·주인은 대화 전환 비교용이다.
 dialog.assistView=()=>currentTab==='moments'?{view:'moments'}:{
  view:'trees.'+discoverViews.view(), loading:loading||!treesLoaded, failed:treeReadFailed||preview.open,
  filters:[sortSelect?.value,treeFollowing?'follow':''].filter(Boolean),
  filterKey:[query.value,selectedArtist,ownerHandle,discoverRegion], selection:preview.open?selectedId:null
 };
 // #2440: 지역 고르기 상태는 순간 모듈 연결부 위(REGION_KEY)에 있다 — 아래는 고르기 판만 그린다.
 // #1843: 공통 메뉴와 쇼츠를 건드리지 않고 트리 목록 안에서만 주인 필터를 표시한다.
 let ownerHandle=ownerHash(),ownerCount=0;
 const canFollow=()=>communityFollows?.isMember()??isMember();
 let treeFollowing=canFollow()&&followHash()&&!ownerHandle,noFollows=false;
 const treeScope=el('details','community-tree-scope'),treeScopeTrigger=el('summary','community-tree-scope-trigger');
 const treeScopeOptions=el('div','community-tree-scope-options');
 const treeScopes=[['#explore',t('explore.scopeAllTrees')],['#explore?scope=follow',t('person.follow')]];
 const treeScopeButtons=treeScopes.map(([address,label])=>{
  const option=el('button','community-tree-scope-option',label);option.type='button';
  option.onclick=()=>{treeScope.open=false;treeScopeTrigger.focus();location.hash=address;};
  return option;
 });
 treeScopeOptions.append(...treeScopeButtons);
 treeScope.append(treeScopeTrigger,treeScopeOptions);
 // #2440 2단계: 지역 고르기(전 세계/내 나라/나라 목록) — 범위 칩과 같은 메뉴 모양. 트리 탭에서 보인다.
 // #2633 4번: 메뉴는 전 세계 → ★ 즐겨찾기(내 나라가 있으면 맨 앞) → 나라 찾기 입력 칸 순서다.
 // 공개 트리가 없는 나라는 '(아직 없음)'으로 흐리게 보이고, 고를 수는 있다. 즐겨찾기는 계정 설정에 저장한다.
 const regionScope=el('details','community-region-scope'),regionScopeTrigger=el('summary','community-region-trigger');
 const regionScopeOptions=el('div','community-region-options');
 let regionLocale='',regionNames,searchableCountries;
 function countryNames(){
  const lang=document.documentElement.lang||'ko';
  if(regionLocale!==lang){regionLocale=lang;regionNames=new Intl.DisplayNames([lang],{type:'region',fallback:'none'});searchableCountries=null;}
  return regionNames;
 }
 const regionCountryName=code=>{try{return countryNames().of(code.toUpperCase())||code.toUpperCase();}catch{return code.toUpperCase();}};
 function countriesByName(){
  try{
   const names=countryNames();
   if(searchableCountries)return searchableCountries;
   // 번역된 지역 이름 중 여러 나라를 묶는 코드와 시험용 이름은 나라 고르기에서 뺀다.
   const groups=new Set(['EU','EZ','QO','UN','XA','XB','ZZ']);
   const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
   return searchableCountries=[...alphabet].flatMap(a=>[...alphabet].flatMap(b=>{
    const code=a+b;
    return !groups.has(code)&&names.of(code)&&new Intl.Locale('und-'+code).region===code?[code.toLowerCase()]:[];
   }));
  }catch{return [];}
 }
 const favoriteCountries=()=>{try{return normalizeFavoriteCountries(typeof getFavoriteCountries==='function'?getFavoriteCountries():globalThis.LT41?.prefs?.favoriteCountries);}catch{return [];}};
 const toggleFavoriteCountry=(code,value,searching)=>{
  if(!isMember()){requireLogin?.();return;}
  const current=favoriteCountries();
  const next=current.includes(code)?current.filter(value=>value!==code):[code,...current];
  try{if(!setFavoriteCountries||setFavoriteCountries(next)===false)return;}catch{return;}
  paintRegionOptions();
  const host=searching?regionSearchResults:regionScopeOptions;
  const updated=host.querySelector?.(`[data-region="${value}"] .community-region-star`);
  if(updated)updated.focus();else regionSearch.focus();
 };
 let regionPaintedOwn=null;

 const regionPicked=value=>{regionScope.open=false;regionScopeTrigger.focus();if(discoverRegion!==value){saveDiscoverRegion(value);paintRegionScope();if(currentTab==='trees')void load(false);else moments?.reloadRegion?.();}};
 function regionButton(value,label,empty=false,searching=false){
  const row=el('div','community-region-row');row.dataset.region=value;
  const button=el('button','community-region-option'+(empty?' community-region-option-empty':''),label);
  button.type='button';button.setAttribute('aria-pressed',String(value===discoverRegion));
  button.onclick=()=>regionPicked(value);
  row.append(button);
  const code=value==='mine'?ownCountryCode():value;
  if(code&&value!=='all'){
   const active=favoriteCountries().includes(code);
   const star=el('button','community-region-star',active?'★':'☆');star.type='button';
   star.setAttribute('aria-label',t('discover.favoriteCountry'));
   star.setAttribute('aria-pressed',String(active));
   star.onclick=()=>toggleFavoriteCountry(code,value,searching);
   row.append(star);
  }
  return row;
 }
 // 나라 찾기 입력 칸 — 아무 나라나 검색해 고른다(서버가 보낸 트리 있는 나라와 즐겨찾기·내 나라를 함께 찾는다).
 const regionSearchWrap=el('div','community-region-search');
 const regionSearch=el('input','community-region-search-input');
 regionSearch.type='search';regionSearch.placeholder=t('discover.searchCountryHint');regionSearch.setAttribute('aria-label',t('discover.searchCountry'));
 regionSearchWrap.append(el('span','community-region-search-label',t('discover.searchCountry')),regionSearch);
 const regionSearchResults=el('div','community-region-search-results');
 regionSearchWrap.append(regionSearchResults);
 function paintRegionSearchResults(queryText){
  const query=String(queryText||'').trim().toLowerCase();
  regionSearchResults.replaceChildren();
  if(!query)return;
  const pool=new Map();
  for(const code of [ownCountryCode(),...favoriteCountries()])if(code)pool.set(code,regionCountOf(code));
  for(const country of regionCountries)if(!pool.has(country.code))pool.set(country.code,country.count);
  for(const code of countriesByName())if(!pool.has(code))pool.set(code,0);
  const hits=[...pool.entries()].filter(([code])=>code===query||regionCountryName(code).toLocaleLowerCase().includes(query)).slice(0,12);
  for(const [code,count] of hits){
   const empty=!count;
   const label=regionCountryName(code)+(empty?' '+t('discover.noTreesYet'):' · '+count);
   const row=regionButton(code,label,empty,true);
   regionSearchResults.append(row);
  }
 }
 regionSearch.addEventListener('input',()=>paintRegionSearchResults(regionSearch.value));
 const regionCountOf=code=>{const found=regionCountries.find(country=>country.code===code);return found?found.count:0;};
 function paintRegionOptions(){
  const own=ownCountryCode();regionPaintedOwn=own;
  const favorites=favoriteCountries();
  const options=[[ 'all',t('discover.world'),false ]];
  // #2633: ★ 즐겨찾기 — 내 나라가 있으면 맨 앞, 그다음 저장한 순서.
  const favCodes=[...(own?[own]:[]),...favorites.filter(code=>code!==own)];
  for(const code of favCodes){
   if(!code)continue;
   const value=code===own?'mine':code;
   const label=(code===own?t('discover.myCountry')+' ('+regionCountryName(code)+')':regionCountryName(code))+(regionCountOf(code)?' · '+regionCountOf(code):' '+t('discover.noTreesYet'));
   options.push([value,label,!regionCountOf(code)]);
  }
  const nodes=options.map(([value,label,empty])=>regionButton(value,label,empty));
  regionScopeOptions.replaceChildren(...nodes);
  regionScopeOptions.append(regionSearchWrap);
  paintRegionSearchResults(regionSearch.value);
  paintRegionScope();
 }
 function paintRegionScope(){
  const own=ownCountryCode();
  const mineLabel=own?t('discover.myCountry')+' ('+regionCountryName(own)+')':t('discover.myCountry');
  const label=t('explore.regionLabel',{name:discoverRegion==='mine'?mineLabel:discoverRegion==='all'?t('discover.world'):regionCountryName(discoverRegion)});
  // #2543: 휴대폰에서는 이름만 짧게('지역 ▾') 보이고, 전체 이름은 aria-label에 남긴다.
  const narrow=typeof matchMedia==='function'&&matchMedia('(max-width: 780px)').matches;
  regionScopeTrigger.textContent=(narrow?t('explore.regionShort'):label)+' ▾';
  regionScopeTrigger.setAttribute('aria-label',label);
  regionScope.classList.toggle('is-filtered',discoverRegion!=='all');
  for(const row of regionScopeOptions.querySelectorAll?.('.community-region-row')||[]){
   row.firstElementChild?.setAttribute('aria-pressed',String(row.dataset.region===discoverRegion));
  }
 }
 regionScope.append(regionScopeTrigger,regionScopeOptions);
 regionScope.addEventListener('toggle',()=>{if(regionScope.open)pinMenu(regionScopeOptions,regionScopeTrigger,128);});
 try{matchMedia('(max-width: 780px)').addEventListener?.('change',()=>paintRegionScope());}catch{}
 paintRegionOptions();
 // #2440 2단계: 트리 있는 나라 목록은 서버가 센다(코드·개수만). 실패하면 전 세계/내 나라만 남긴다.
 void (async()=>{try{const answer=await api.regions?.();if(answer?.ok&&Array.isArray(answer.countries)){regionCountries=answer.countries.filter(country=>/^[a-z]{2}$/.test(country?.code||'')).map(country=>({code:country.code,count:Math.max(0,Number(country?.count)||0)}));paintRegionOptions();}}catch{}})();
 // #1963: 보는 범위는 칩 줄(트리·순간·찾기·정렬·즐겨찾기) 안의 칩이다. 따로 한 줄로 두면 회원 확인 뒤에 결과 앞에 끼어
 // 결과를 52px 밀었다(CLS 0.0098~0.0108). 트리 보기에서는 즐겨찾기 다음, 줄 맨 끝 칩이다.
 momentsMenu.before(treeScope);
momentsMenu.before(regionScope);
 // 휴대폰에서는 '범위' 알약으로 찾기 앞 빈자리에 두고, 줄이 꽉 차면 맨 끝 칩으로 옮겨 줄을 가로로 넘겨 본다(is-crowded).
 const narrowRow=typeof matchMedia==='function'?matchMedia('(max-width:780px)'):null;
 function fitTopRow(){
  // #2543 보충: 휴대폰 피커도 위쪽 줄에 접은 단추로 남는다(범위 목록으로 옮기지 않는다).
  topRow.classList.remove('is-crowded');
  const crowdable=!!narrowRow?.matches&&!topRow.classList.contains('is-moments')&&!topRow.classList.contains('is-searching');
  if(crowdable&&topRow.scrollWidth>topRow.clientWidth+1)topRow.classList.add('is-crowded');
 }
 // 줄이 가로로 넘어가는 동안에는 줄이 목록을 자르지 않게 목록을 화면 기준 자리(누른 칩 바로 아래)에 띄운다.
 const pinMenu=(menu,trigger,minWidth)=>{
  for(const key of ['position','inset','min-width'])menu.style.removeProperty(key);
  if(!topRow.classList.contains('is-crowded'))return;
  // 화면 기준 자리에서는 목록 최소 폭이 화면 폭을 따라가지 않게 원래 최소 폭을 그대로 준다.
  menu.style.position='fixed';menu.style.inset='0 auto auto 0';menu.style.minWidth=minWidth+'px';
  const origin=menu.getBoundingClientRect(),at=trigger.getBoundingClientRect(),width=menu.offsetWidth;
  const left=Math.max(8,Math.min(at.right-width,innerWidth-8-width));
  menu.style.inset=(at.bottom+6-origin.top)+'px auto auto '+(left-origin.left)+'px';
 };
 function paintTreeScope(){
  treeScope.hidden=!canFollow();
  const label=t('explore.scopeLabel',{name:treeFollowing?t('person.follow'):t('explore.scopeAllTrees')});
  // #2543·#657: 휴대폰은 글자로 '범위'를 보인다 — CSS 로 글자를 0px 로 줄이면 작은글자 검사에 걸린다(지역 단추와 같은 규칙).
  treeScopeTrigger.textContent=(narrowRow?.matches?t('explore.scopeShort'):label)+' ▾';
  treeScopeTrigger.setAttribute('aria-label',label);
  treeScope.classList.toggle('is-filtered',!!treeFollowing);
  treeScopeButtons.forEach((option,index)=>option.setAttribute('aria-pressed',String(index===Number(treeFollowing))));
  fitTopRow();
 }
 treeScope.addEventListener('toggle',()=>{if(treeScope.open)pinMenu(treeScopeOptions,treeScopeTrigger,128);});
 // 줄을 넘기면 열린 목록이 누른 칩을 따라간다(칩이 화면 밖으로 나가도 목록이 엉뚱한 자리에 남지 않게).
 topRow.addEventListener('scroll',()=>{if(!topRow.classList.contains('is-crowded'))return;if(!sortMenu.hidden)pinMenu(sortMenu,sortButton,168);if(!mobileTabsMenu.hidden)pinMenu(mobileTabsMenu,mobileTabsButton,128);if(treeScope.open)pinMenu(treeScopeOptions,treeScopeTrigger,128);if(regionScope.open)pinMenu(regionScopeOptions,regionScopeTrigger,128);},{passive:true});
 narrowRow?.addEventListener?.('change',()=>{paintTreeScope();fitTopRow();});
 if(typeof window!=='undefined'&&typeof window.addEventListener==='function')window.addEventListener('resize',fitTopRow);
 paintTreeScope();
 const ownerBar=el('div','community-owner-filter'),ownerLabel=el('strong','community-owner-label'),ownerClear=el('button','community-owner-all',t('shelf.filterAll'));
 ownerClear.type='button';
 ownerBar.append(ownerLabel,ownerClear);treePanel?.querySelector('.community-results')?.before(ownerBar);
 // #2824 B: 목록 바로 위 한 칸 — 전체 범위에서는 '팔로우한 사람들' 띠, 팔로우 범위에서는 사람별 줄이 들어간다.
 const peopleTop=el('div','community-people-top');peopleTop.hidden=true;
 if(typeof list.before==='function')list.before(peopleTop);
 // #1443: @아이디는 그 사람의 개인 페이지로 간다.
 const paintOwner=()=>{ownerBar.hidden=!ownerHandle;if(!ownerHandle){ownerLabel.textContent='';return;}const link=el('a','community-owner-handle','@'+ownerHandle);link.href=personHash(ownerHandle);ownerLabel.replaceChildren(link,t('explore.ownerTreesSuffix',{count:ownerCount}));};
 ownerClear.onclick=()=>{history.pushState(null,'','#explore');ownerHandle='';ownerCount=0;paintOwner();void load(false);};
 paintOwner();
 let publicGroupsAll=[],artistCatalog=null,myArtists=[];
 try{
  const stored=JSON.parse(localStorage.getItem(MY_ARTISTS_KEY));
  if(Array.isArray(stored))myArtists=stored.filter(name=>typeof name==='string'&&tagKey(name));
 }catch{}
 const suggestions=el('ul','community-suggest');suggestions.setAttribute('role','listbox');suggestions.id='community-suggest';suggestions.hidden=true;
 let suggestActive=-1;
 const groupIndex=(all=publicGroupsAll,top=publicGroups)=>{
  const seen=new Map();
  const add=(name,count)=>{const key=tagKey(name||'');if(!key)return;if(!seen.has(key))seen.set(key,{group:String(name).trim(),count});};
  for(const g of all)add(g.value,g.count);
  for(const g of top)add(g.value,g.count);
  return [...seen.values()].sort((a,b)=>String(a.group).localeCompare(String(b.group),'ko'));
 };
 const message=(text,{routine=false}={})=>{
  feedback.textContent=text;
  const unfiltered=!selectedArtist&&!query.value.trim();
  feedback.hidden=unfiltered&&routine;
  const previewMessage=preview.querySelector('[data-community-preview-message]');if(previewMessage)previewMessage.textContent=text;
 };
 const loginMessage=answer=>answer?.code==='login_required'?'':answer.status===401?t('explore.loginRequired'):answer.message||t('explore.requestFailed');
 // #824 결정 7: 3 미만 숫자는 보여 주지 않는다 — 라벨만 남긴다(0·1·2 모두 같은 규칙, 3부터 숫자가 보인다).
 // '이번 주 담은 사람 수'(결정 1)도 같은 규칙 — 3 이상일 때만 카드·미리보기에 한 줄로 따라온다.
 const smallCountLabel=(label,count)=>Number(count)>=3?`${label} ${count}`:label;
 const weeklyNote=item=>{const n=Number(item.stats?.weeklyFavorites||0);return n>=3?t('explore.weeklySavers',{count:n}):'';};
 // #1098 1단계 후속(대표 지정 2026-11-22): 반응 수는 ♡ 단추 한 곳에만 보이게 — 한 줄 정보에는 댓글 수만 남긴다.
 // 반응 통계가 없는 응답(예전 모양)에서는 예전과 같이 심장(공감) 수로 센다.
 const reactionTotal=item=>{const counts=item.stats?.reactions;if(counts)return Object.values(counts).reduce((sum,value)=>sum+Number(value||0),0);return Number(item.stats?.hearts||0);};
 const previewMetaText=item=>`${emotionLabel(item.cover?.emotion||item.emotions?.[0])||t('explore.publicWord')} · ${when(item.createdAt)} · ${Number(item.stats?.comments||0)>=3?t('explore.commentCount',{count:Number(item.stats?.comments||0)}):t('explore.comments')}${weeklyNote(item)?` · ${weeklyNote(item)}`:''}`;
 // #903: 담기·공감이 서버에 막히면(가입 7일 미만 등) 서버 문구를 단추 바로 다음 줄 안내 칸에도 내린다 —
 // 누른 자리에서 바로 이유를 보게 한다. 칸은 미리보기를 그릴 때 actions 다음에 미리 두고(hidden),
 // 막혔을 때만 보여 준다. 담기에 성공하면 render()가 미리보기를 다시 그려 안내가 지워진다.
 const setVoteNote=(note,text)=>{if(!note)return;note.textContent=text;note.hidden=false;};
 // 투표 막힘(가입 7일 미만)은 단추 아래 안내 칸 하나만 내리고 상태 줄은 그대로 둔다(#903) — 다른 실패는 상태 줄로.
 const voteBlocked=answer=>answer?.code==='vote_too_new';
 // #1929: 거절 안내는 누른 단추 바로 아래 안내 칸에 보인다 — 창 맨 아래 상태 줄에만 두면 위쪽 단추를 눌러도 변화가 안 보인다.
 // 즐겨찾기가 막힐 때는 '투표'라는 말 없이 그 일의 이름으로 안내한다(서버 문구는 투표로 적혀 있다).
 const FAVORITE_TOO_NEW_NOTICE=t('explore.favoriteTooNew');
 const rejectNote=(note,answer,favorite=false)=>{const text=favorite&&voteBlocked(answer)?FAVORITE_TOO_NEW_NOTICE:loginMessage(answer);if(note)setVoteNote(note,text);else message(text);};
 // 댓글 쪽 거절 안내는 그 댓글 줄·쓰기 칸 바로 다음에 놓는다(이미 있으면 글만 바꾼다).
 const nearNote=(anchor,text)=>{
  let note=anchor.nextElementSibling?.classList?.contains('community-near-note')?anchor.nextElementSibling:null;
  if(!note){note=el('p','community-vote-note community-near-note');note.setAttribute('role','status');anchor.after(note);}
  note.textContent=text;note.hidden=false;
 };
 // #792 ⑤: 표지 순간이 공개 무대일 때만 '이 무대 담기' 단추를 그 자리에서 붙인다(아니면 상자를 열지 않는다).
 // 안내 칸은 단추 바로 아래에 둔다 — 즐겨찾기·공감 단추는 윗줄에 그대로 선다.
 async function mountStageVote(item,box,momentId=item.cover?.momentId){
  const stage=await readStage({api,shareId:item.shareId,momentId});
  if(!stage||!box.isConnected)return;
  const note=el('p','community-stage-note');note.setAttribute('role','status');note.hidden=true;
  const button=el('button','community-mini community-stage-vote',stageVoteLabel(stage.voted));
  button.type='button';button.dataset.communityAction='stage';button.setAttribute('aria-pressed',String(stage.voted));
  button.onclick=async()=>{
   button.disabled=true;
   const result=await toggleStage({api,stageId:stage.stageId,voted:button.getAttribute('aria-pressed')==='true'});
   button.disabled=false;
    if(!result.ok){if(result.answer?.code==='login_required')return;note.textContent=stageVoteNotice(result.answer);note.hidden=false;return;}
   button.textContent=stageVoteLabel(result.voted);button.setAttribute('aria-pressed',String(result.voted));
   note.hidden=true;
  };
  box.append(button,note);box.hidden=false;
 }
 function statButton(item,kind,label,voteNote){
  if(kind==='reaction')return reactionButtons(item,label,voteNote);
  const active=kind==='favorite'?item.stats.favored:item.stats.hearted,count=kind==='favorite'?item.stats.favorites:item.stats.hearts,b=el('button','community-mini',`${active?'✓ ':''}${count>=3?t(kind==='favorite'?'explore.favoriteCount':'explore.heartCount',{count}):t(kind==='favorite'?'explore.favorite':'explore.heart')}`);b.type='button';b.dataset.communityAction=kind;b.setAttribute('aria-pressed',String(active));
  b.onclick=async()=>{const answer=await api.favorite(item.shareId,!active);if(!answer.ok){if(answer.code==='login_required')return;rejectNote(voteNote,answer,kind==='favorite');return;}item.stats=answer.stats;render();if(kind==='favorite'&&!active)message(answer.stats?.counted===false?t('explore.savedVoteCountedMessage'):t('explore.savedFavoriteMessage'));};return b;
 }
 // #678 후속·#1098 1단계: 반응은 ♡(공감) 하나를 크게 기본으로 보이고, 길게 누르면 7종 칩이 그 자리에서
 // 펼쳐진다 — 예전 '반응 남기기' 펼침 규칙(host를 칩들로 갈아끼우기)을 그대로 재사용한다. 펼침은
 // 0.45초 길게 누르기 외에 마우스 오른쪽(모바일 길게 누르기가 부르는 contextmenu)·Enter 길게 누르기로도 연다.
 const SVG_NS='http://www.w3.org/2000/svg';
 function heartIcon(filled){
  const svg=document.createElementNS(SVG_NS,'svg');
  for(const [key,value] of Object.entries({viewBox:'0 0 24 24',width:'26',height:'26','aria-hidden':'true',focusable:'false'}))svg.setAttribute(key,value);
  const path=document.createElementNS(SVG_NS,'path');
  path.setAttribute('d','M12 20.2 5 13.2a4.6 4.6 0 1 1 6.5-6.5l.5.5.5-.5a4.6 4.6 0 1 1 6.5 6.5L12 20.2Z');
  path.setAttribute('fill',filled?'currentColor':'none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.7');path.setAttribute('stroke-linejoin','round');
  svg.append(path);return svg;
 }
 function reactionButtons(item,label,voteNote){
  const kinds=['heart','like','love','laugh','wow','sad','angry'];
  const labels={heart:t('explore.heart'),like:t('explore.like'),love:t('explore.love'),laugh:t('explore.laugh'),wow:t('explore.wow'),sad:t('explore.sad'),angry:t('explore.angry')};
  const host=el('span','community-reaction-group');host.setAttribute('role','group');host.setAttribute('aria-label',label||t('explore.reactionsAria'));
  const counts=item.stats.reactions||{heart:item.stats.hearts||0};const mine=new Set(item.stats.mine||[]);
  const active=kind=>mine.has(kind)||(kind==='heart'&&item.stats.hearted&&!item.stats.mine);
  const chips=()=>{
   const out=[];
   for(const reactionKind of kinds){
    const count=counts[reactionKind]||0;
    const isActive=active(reactionKind);
    // 이 칩들은 길게 눌러 펼친 '고르는 자리'에만 쓰인다 — 고르려면 0개인 종류도 보여야 하고(#1098 1단계),
    // 숫자는 #824 결정 7 규칙(3 미만은 라벨만)을 그대로 따른다.
    const b=el('button','community-mini community-reaction',`${isActive?'✓ ':''}${count>=3?t('explore.'+reactionKind+'Count',{count}):labels[reactionKind]||reactionKind}`);
    b.type='button';b.dataset.reactionKind=reactionKind;b.dataset.communityAction='reaction';b.setAttribute('aria-pressed',String(isActive));
    b.onclick=async()=>{const answer=await api.react(item.shareId,!isActive,reactionKind);if(!answer.ok){if(answer.code==='login_required')return;rejectNote(voteNote,answer);return;}item.stats=answer.stats;render();};
    out.push(b);
   }
   return out;
  };
  const reactionCount=reactionTotal(item),heartActive=active('heart');
  const main=el('button','community-mini community-reaction community-heart-main');
  main.type='button';main.dataset.communityAction='reaction';main.dataset.reactionKind='heart';
  main.setAttribute('aria-pressed',String(heartActive));
  main.setAttribute('aria-label',reactionCount>=3?t('explore.reactionCountAria',{count:reactionCount}):labels.heart);
  main.append(heartIcon(heartActive));
  if(reactionCount>=3)main.append(el('span','community-heart-count',String(reactionCount)));
  let pressTimer=null,revealed=false;
  const reveal=()=>{if(pressTimer){clearTimeout(pressTimer);pressTimer=null;}if(revealed)return;revealed=true;host.replaceChildren(...chips());};
  const cancelPress=()=>{if(pressTimer){clearTimeout(pressTimer);pressTimer=null;}};
  const startPress=()=>{cancelPress();pressTimer=setTimeout(reveal,450);};
  main.addEventListener('pointerdown',startPress);
  main.addEventListener('pointerup',cancelPress);
  main.addEventListener('pointercancel',cancelPress);
  main.addEventListener('pointerleave',cancelPress);
  main.addEventListener('contextmenu',event=>{event.preventDefault();reveal();});
  main.addEventListener('keydown',event=>{if((event.key==='Enter'||event.key===' ')&&!event.repeat)startPress();});
  main.addEventListener('keyup',event=>{if(event.key==='Enter'||event.key===' ')cancelPress();});
  // 펼침 직후에 이어지는 click은 펼침의 부산물이니 반응 토글로 이어지지 않게 한 번 삼킨다.
  main.onclick=async()=>{if(revealed){revealed=false;return;}const answer=await api.react(item.shareId,!heartActive,'heart');if(!answer.ok){if(answer.code==='login_required')return;rejectNote(voteNote,answer);return;}item.stats=answer.stats;render();};
  host.append(main);
  return host;
 }
 // #1098 1단계: 댓글을 '··· 더 보기' 메뉴에서 판 아래 바로 꺼낸다 — 최근 3개 + t('explore.allComments').
 // 미리보기를 다시 그릴 때마다 다시 부르지 않게 공유 단위로 한 번만 불러온다(서버 목록은 최신 50개까지).
 const commentMessage=answer=>answer?.code==='login_required'?'':answer.status===401?t('explore.loginRequired'):commentErrorMessage(answer,t('explore.requestFailed'));
 const commentStates=new Map();
 function refreshComments(item,delta=0){
  const state=commentStates.get(item.shareId);
  if(!state)return;
  // #2978: 댓글이 50개를 넘으면 목록은 최신 50개만 받는다 — 다시 받은 목록만으로는 총수를 늘릴 수 없어
  //        더하거나 뺀 수(delta)를 기존 총수에 먼저 반영한 뒤 목록과 맞춘다.
  if(delta&&item.stats)item.stats.comments=Math.max(0,(Number(item.stats.comments)||0)+delta);
  state.list=null;
  state.pending=null;
  if(state.parts.host.isConnected)return comments(item,state.parts);
 }
 async function comments(item,parts){
  const {host,heading=null,meta=null}=parts||{};
  const state=commentStates.get(item.shareId)||{list:null,expanded:false,pending:null};
  state.parts=parts;
  commentStates.set(item.shareId,state);
  const draw=()=>{
   const list=Array.isArray(state.list)?state.list:[];
   // #1918 15번: 제목 수는 서버가 센 전체 수를 쓴다(목록은 최신 50개씩 나눠 받는다).
const visibleCommentCount=list.filter(comment=>!comment.deleted).length;
if(heading)heading.textContent=Math.max(visibleCommentCount,Number(item.stats?.comments)||0)>=3?t('explore.commentCount',{count:Math.max(visibleCommentCount,Number(item.stats?.comments)||0)}):t('explore.comments');
   if(meta&&item.stats)meta.textContent=previewMetaText(item);
   // 방문 안내 줄 댓글 칩도 같은 수로 맞춘다 — 쓴 직후에도 단추 수가 어긋나지 않게(새로고침 때와 같은 값을 칩에 바로 반영한다).
   if(item===visitItem){
    const total=Math.max(0,Number(item.stats?.comments)||0);
    const visitNow=globalThis.LT41;
    if(visitNow?.visitStats&&typeof visitNow.visitStats==='object')visitNow.visitStats.comments=total;
    if(globalThis.LT41_VISIT_STATS&&typeof globalThis.LT41_VISIT_STATS==='object')globalThis.LT41_VISIT_STATS.comments=total;
    const socialChip=document.getElementById?.('lt-visitor-social');
    if(socialChip){socialChip.textContent=total>0?'💬 '+t('explore.commentCount',{count:total}):'💬 '+t('explore.comments');socialChip.setAttribute('aria-label',t('explore.openCommentsAria',{count:total}));}
   }
   // 댓글 한 줄(머리줄·본문·수정/삭제) — 답글도 같은 모양이고, '답글' 단추는 부모 댓글에만 붙는다.
   const rowFor=(comment,{isReply=false}={})=>{
    const row=el('article','community-comment'+(isReply?' is-reply':''));
    const editedNote=comment.edited?t('explore.editedSuffix'):'',head=commentHead(comment,{tail:` · ${when(comment.createdAt)}${editedNote}`,ownerHandle:publicOwnerHandle(item.owner)}),body=el('p','',comment.body);
    row.append(head,body);
    // #2441: 공개 글 옆 '번역 보기' — 본문 글자만 바꿔 보이고 원문·수정·삭제 흐름은 그대로다.
    attachTextTranslation({api,requireLogin,textNode:body,source:{kind:'comment',id:comment.id,shareId:item.shareId,text:comment.body}});
    const tools=el('div','community-comment-tools');
    if(comment.canEdit){const edit=el('button','community-link',t('explore.editComment'));edit.type='button';edit.onclick=()=>startEdit(row,comment,item);tools.append(edit);}
    if(comment.canDelete){const remove=el('button','community-link',t('explore.deleteComment'));remove.type='button';remove.onclick=async()=>{const scope=item===visitItem?item:undefined;const result=await api.removeComment(comment.id,scope);if(result.ok){await refreshComments(item,-1);if(result.canRestore&&host.isConnected)showCommentUndo({host,restore:()=>api.restoreComment(comment.id,scope),onRestored:()=>refreshComments(item,1)});}else if(result.code!=='login_required')nearNote(tools,commentMessage(result));};tools.append(remove);}
    if(tools.children.length)row.append(tools);
    return row;
   };
   // 답글 쓰기 칸 — 그 댓글 바로 아래에 열린다. 권한·길이·횟수·로그인 안내는 보통 댓글과 같은 길을 쓴다.
   const formFor=(comment)=>{
    const form=el('form','community-comment-form'),input=el('textarea',''),submit=el('button','community-mini',t('explore.replySubmit'));
    input.maxLength=1000;input.required=true;input.placeholder=t('explore.replyPlaceholder');input.setAttribute('aria-label',t('explore.replyInputAria'));submit.type='submit';
    form.append(input,submit);
    input.addEventListener('focus',()=>requireLogin?.());
    form.onsubmit=async event=>{
     event.preventDefault();submit.disabled=true;
     const result=await api.comment(item.shareId,input.value,comment.id);
     submit.disabled=false;
     if(!result.ok){if(result.code==='login_required')return;nearNote(form,commentMessage(result));return;}
     await refreshComments(item,1);
    };
    return form;
   };
   const threads=commentThreads(list),shown=state.expanded?threads:threads.slice(0,3);
   const rows=el('div','community-comments');
   const onRestore=async(comment,button)=>{button.disabled=true;const result=await api.restoreComment(comment.id,item===visitItem?item:undefined);if(result.ok)await refreshComments(item);else{button.disabled=false;nearNote(button.parentNode,commentMessage(result));}};
   rows.append(...threadNodes({threads:shown,rowFor,formFor,onRestore,requireLogin}));
   if(!list.length)rows.append(el('p','community-muted',t('explore.firstComment')));
   if(!state.expanded&&threads.length>3){const more=el('button','community-mini',t('explore.allComments'));more.type='button';more.onclick=()=>{state.expanded=true;draw();};rows.append(more);}
// #1918 15번: 서버가 더 있다고 하면 이전 댓글을 이어 받는 단추를 둔다(상한으로 막지 않는다).
if(state.nextBefore){const older=el('button','community-mini',state.moreBusy?t('explore.commentsMoreLoading'):t('explore.commentsOlder'));older.type='button';older.disabled=!!state.moreBusy;older.onclick=()=>loadOlder();rows.append(older);}
   const write=el('form','community-comment-form'),input=el('textarea',''),submit=el('button','community-mini',t('explore.treeCommentSubmit'));input.maxLength=1000;input.required=true;input.placeholder=t('explore.treeCommentPlaceholder');input.setAttribute('aria-label',t('explore.treeCommentInputAria'));submit.type='submit';write.append(input,submit);input.addEventListener('focus',()=>requireLogin?.());write.onsubmit=async event=>{event.preventDefault();submit.disabled=true;const result=await api.comment(item.shareId,input.value);submit.disabled=false;if(!result.ok){if(result.code==='login_required')return;nearNote(write,commentMessage(result));if(result.status===401){write.querySelector('.community-auth-notice')?.remove();const notice=el('p','community-auth-notice community-muted',t('explore.commentLoginRetained')),login=el('a','community-link',t('explore.loginNewWindow'));login.href=memberLoginUrl(readTheme(globalThis.localStorage));login.target='_blank';login.rel='noopener noreferrer';login.style.textDecoration='underline';notice.append(login);write.append(notice);}return;}await refreshComments(item,1);};host.replaceChildren(rows,write);
  };
  // 이전 댓글 묶음을 이어 받는다(받은 것과 겹치는 댓글은 한 번만 보인다).
const loadOlder=async()=>{
 if(state.moreBusy||!state.nextBefore||!Array.isArray(state.list))return;
 state.moreBusy=true;draw();
 const answer=await api.comments(item.shareId,state.nextBefore,{includeDeleted:true});
 state.moreBusy=false;
 if(!host.isConnected||commentStates.get(item.shareId)!==state)return;
 if(!answer.ok){message(t('explore.commentsMoreFailed'));draw();return;}
 const seen=new Set(state.list.map(comment=>comment.id));
 state.list=[...state.list,...(Array.isArray(answer.comments)?answer.comments:[]).filter(comment=>!seen.has(comment.id))];
 state.nextBefore=answer.nextBefore||null;
 if(item.stats)item.stats.comments=Math.max(item.stats.comments||0,state.list.filter(comment=>!comment.deleted).length);
 draw();
};
if(Array.isArray(state.list)){draw();return;}
  const pending=state.pending??=api.comments(item.shareId,'',{includeDeleted:true});
  host.replaceChildren(el('p','community-muted',t('explore.commentsLoadingLong')));
  const answer=await pending;
  // 미리보기를 다시 그리거나 닫아 댓글 자리가 이미 떠났으면(연결 끊김) 그리지 않는다(mountStageVote와 같은 가드).
  if(!host.isConnected||state.pending!==pending||commentStates.get(item.shareId)!==state)return;
  state.pending=null;
  if(!answer.ok){host.replaceChildren(el('p','community-muted',commentErrorMessage(answer,t('explore.commentsFailed'))));return;}
  state.list=Array.isArray(answer.comments)?answer.comments:[];
  state.nextBefore=answer.nextBefore||null;
  // 목록을 다 받았으면(50개 미만이면 그게 정확한 수) 겉에 보이는 댓글 수(stats)도 한 벌로 맞춘다.
  if(item.stats){const visible=state.list.filter(comment=>!comment.deleted).length;item.stats.comments=state.list.length<50?visible:Math.max(item.stats.comments||0,visible);}
  draw();
 }
 function startEdit(row,comment,item){
  if(row.dataset.editing==='1')return;row.dataset.editing='1';
  const original=comment.body||'';const head=row.querySelector('small'),body=row.querySelector('p'),tools=row.querySelector('.community-comment-tools');
  row.replaceChildren();
  const form=el('form','community-comment-edit'),input=el('textarea','',original);input.maxLength=1000;input.required=true;input.value=original;input.setAttribute('aria-label',t('explore.commentEditInputAria'));
  const save=el('button','community-mini',t('explore.commentSave'));save.type='submit';
  const cancel=el('button','community-link',t('explore.commentCancel'));cancel.type='button';
  form.append(input,save,cancel);
  form.onsubmit=async event=>{event.preventDefault();save.disabled=true;const result=await api.editComment(comment.id,input.value,item===visitItem?item:undefined);save.disabled=false;if(!result.ok){if(result.code!=='login_required')nearNote(form,commentMessage(result));return;}await refreshComments(item);};
  cancel.onclick=()=>{delete row.dataset.editing;row.replaceChildren();if(head)row.append(head);if(body)row.append(body);if(tools)row.append(tools);};
  row.append(form);
 }
 function renderCover(item,{loading='lazy'}={}){
  const cover=el('div','community-cover'),video=['video','youtube'].includes(item.cover?.type),vertical=video&&item.cover?.vertical===true;
  cover.dataset.mediaKind=vertical?'video-vertical':video?'video-landscape':'photo';
  // #1330: 위아래 띠 없는 썸네일(mqdefault·maxresdefault)을 먼저 쓰고, 없을 때만 나머지로 내려간다.
  const raw=item.cover?.thumbnailUrl||item.cover?.url||'';
  const youtubeId=youtubeIdFrom(item.cover?.url||'')||youtubeIdFrom(raw);
  // 가로는 띠 없는 썸네일을 먼저, 세로는 서버가 준 세로 원본을 먼저 쓴다(같은 영상 트리 표지와 한 벌).
  const candidates=videoThumbnailCandidates(youtubeId,{vertical,raw});
  if(candidates.length){
   // #1026 묶음 D: 칸은 처음부터 같은 크기로 잡혀 있다(community-cover의 aspect-ratio).
   // 사진은 다 받은 뒤에만 0.2초로 나타난다 — 반쯤 내려온 그림이나 빈 칸→일부→완성 단계가 보이지 않는다.
   const art=el('span','community-cover-art');
   const ready=img=>{if(img.isConnected)img.classList?.add('is-ready')};
   const image=el('img','community-cover-image');image.alt='';image.loading=loading;image.decoding='async';image.referrerPolicy='no-referrer';image.classList?.add('is-loading');
   const fallback=()=>image.replaceWith(el('span','community-cover-fallback',item.cover?.title||t('explore.coverLoadFailed')));
   art.append(image);cover.append(art);
   if(video||youtubeId){
    setThumbnailCandidates(image,candidates,{video:true,vertical,onResult:({status})=>{if(status==='ok')ready(image);}});
   }else{
    image.addEventListener('error',fallback,{once:true});
    image.addEventListener('load',()=>ready(image),{once:true});
    image.src=candidates[0];
   }
  }else cover.append(el('span','community-cover-fallback',item.cover?.title||t('explore.publicMoment')));
  // #1322: 카드 위 배지는 모두 같은 자리·같은 크기로 아래 한 줄에 모은다.
  // #1330: 배지는 한 줄에 하나 — 명예회원 표시와 순간 수를 같은 단추에 담는다.
  const badges=el('span','community-cover-badges');
  const ai=item.aiTester===true;
  badges.append(el('span','community-cover-badge'+(ai?' community-ai':' community-count'),`${ai?'✦ AI · ':''}${t('explore.momentCountBadge',{count:item.momentCount})}`));
  cover.append(badges);
  return cover;
 }
 function moreMenu(item,lead=null){
  const details=el('details','community-more-menu'),summary=el('summary','community-more-button','⋯');
  // #1098 1단계: 댓글은 판 아래 바로 꺼냈고 ··· 메뉴에는 신고·차단만 남긴다.
  // #1443 3단계(11-27 결정 7): ♡와 뜻이 겹치는 즐겨찾기는 ⋯ 맨 위로 옮겼다.
  summary.setAttribute('aria-label',lead?t('explore.moreWithFavoritesAria'):t('explore.moreAria'));
  const panel=el('div','community-more-panel'),reportForm=el('form','community-report-form'),reportInput=el('input',''),reportButton=el('button','community-link',t('explore.report'));
  reportInput.maxLength=500;reportInput.required=true;reportInput.placeholder=t('explore.reportReason');reportInput.setAttribute('aria-label',t('explore.reportReason'));reportButton.type='submit';reportForm.append(reportInput,reportButton);
  reportForm.onsubmit=async event=>{event.preventDefault();const answer=await api.report(item.shareId,reportInput.value);if(answer.code==='login_required')return;message(answer.ok?t('explore.reportReceived'):loginMessage(answer));if(answer.ok)reportInput.value='';};
  const block=el('button','community-link danger',t('explore.blockTrees'));block.type='button';
  block.onclick=async()=>{
   if(block.disabled)return;
   block.disabled=true;
   try{
    if(!(await askAppConfirm(t('explore.blockConfirm'))))return;
     const answer=await api.block(item.shareId);
     if(!answer.ok){if(answer.code!=='login_required')message(loginMessage(answer));return;}
    items=items.filter(value=>value.shareId!==item.shareId);
    selectedId=items[0]?.shareId||null;
    if(preview.open)closeDialog(preview);
    render();
    message(t('explore.blockDone'));
    if(!selectedId)(form.hidden?favoritesToggle:query).focus();
   }finally{block.disabled=false;}
  };
  if(lead)panel.append(lead);
  // #1443 3단계: ⋯ 판은 ♡ 줄 아래로 떠서 열린다 — Esc는 창보다 판을 먼저 닫고 ⋯로 초점을 돌린다(바깥 누름은 아래 창 규칙).
  details.addEventListener('keydown',event=>{if(event.key!=='Escape'||!details.open)return;event.preventDefault();event.stopPropagation();details.open=false;summary.focus();});
  panel.append(reportForm,block);
  const handle=publicOwnerHandle(item.owner);
  if(handle){
   const hideOwner=el('button','community-link',t('explore.hidePerson'));
   hideOwner.type='button';hideOwner.hidden=!canHide();
   hideOwner.onclick=()=>{
    if(!canHide()){requireLogin?.({force:true,host:panel});return;}
    const undo=viewerHide.hide('owner',handle,{title:handle});if(!undo)return;
    if(item===visitItem)closeDialog(preview);else historyLayers.dismiss('tree-preview');refreshHiddenFeed();
    notify?.(t('explore.personHidden'),{hold:true,action:{label:t('explore.undoAction'),run:()=>{if(undo())refreshHiddenFeed();}}});
   };
   details.ontoggle=()=>{
    if(!details.open)return;
    hideOwner.hidden=!canHide();
    if(hideOwner.hidden)requireLogin?.({force:true,host:panel});
    else panel.querySelector('.lt-login-prompt')?.remove();
   };
   panel.append(hideOwner);
  }
  details.append(summary,panel);
  return details;
 }
 // #1443 3단계(11-27 결정 9) 서버 담기 — 방문 화면에서 보고 있는 순간을 내 트리에 새 순간으로 담는다.
 // 담을 트리 목록·저장 번호는 누를 때만 서버에서 읽고, 복사는 서버가 공개 데이터를 다시 읽어 한다(기기 저장 0).
 function visitSaveControl(item,box){
  // #2614: 순간 목록은 트리 전체로 바뀌었고, 담는 대상은 처음 누른(열린) 순간이다.
  const momentId=item.openMoment||item.moments?.[0]?.id||'';
  if(!momentId||!visitSave)return null;
  const button=el('button','community-mini community-visit-save',t('explore.saveToMyTree'));
  button.type='button';button.dataset.communityAction='visit-save';
  button.setAttribute('aria-expanded','false');box.id='community-visit-save-box';button.setAttribute('aria-controls',box.id);
  const note=el('p','community-vote-note community-save-note');note.setAttribute('role','status');note.hidden=true;
  let target=null;
  const say=(text,extra=null)=>{note.textContent=text;note.hidden=!text;if(extra)note.append(' ',extra);};
  const close=()=>{box.hidden=true;box.replaceChildren();button.setAttribute('aria-expanded','false');};
  async function save(tree,allowDuplicate=false,retried=false){
   const answer=await visitSave.save({shareId:item.shareId,momentId,treeId:tree.id,revision:target.revision,subject:target.subject,allowDuplicate});
   if(!box.isConnected)return;
   if(answer?.ok){
    if(Number.isSafeInteger(answer.revision))target.revision=answer.revision;
    box.replaceChildren(note);say(t('explore.savedToTree', {title:tree.title}));return;
   }
   if(answer?.code==='moment_already_present'){
    // #1439 '이미 있음' 알림: 같은 순간이 이미 있으면 묻고, 원할 때만 한 번 더 담는다.
    const again=el('button','community-link',t('explore.saveAnyway'));again.type='button';
    again.onclick=()=>{again.disabled=true;void save(tree,true);};
    say(t('explore.alreadyInTree', {title:tree.title}),again);return;
   }
   if(answer?.code==='revision_conflict'&&!retried){
    // 다른 곳에서 먼저 저장했으면 저장 번호만 새로 읽고 한 번 더 보낸다.
    const fresh=await visitSave.targets();
    if(fresh?.ok){target={...target,revision:fresh.revision};return save(tree,allowDuplicate,true);}
   }
   if(answer?.status===401){requireLogin?.({force:true,host:box});return;}
   say(answer?.message||t('explore.saveFailed'));
  }
  button.onclick=async()=>{
   if(!box.hidden){close();return;}
   if(!canHide()){requireLogin?.({force:true,host:box});box.hidden=false;return;}
   box.hidden=false;button.setAttribute('aria-expanded','true');
   box.replaceChildren(note);say(t('explore.ownTreesLoading'));
   const answer=await visitSave.targets();
   if(box.hidden||!box.isConnected)return;
   if(!answer?.ok){if(answer?.status===401){note.hidden=true;requireLogin?.({force:true,host:box});return;}say(answer?.message||t('explore.ownTreesFailed'));return;}
   target=answer;
   if(!answer.trees.length){say(t('explore.noSaveTree'));return;}
   const title=el('p','community-save-title',t('explore.chooseSaveTree'));
   const list=el('div','community-save-list');list.setAttribute('role','group');list.setAttribute('aria-label',t('explore.saveTreeAria'));
   list.append(...answer.trees.map(tree=>{
    const choice=el('button','community-mini community-save-choice',tree.title);choice.type='button';
    choice.onclick=async()=>{for(const node of list.querySelectorAll('button'))node.disabled=true;say(t('explore.savingMoment'));await save(tree);for(const node of list.querySelectorAll('button'))node.disabled=false;};
    return choice;
   }));
   note.hidden=true;box.replaceChildren(title,list,note);
   list.querySelector('button')?.focus({preventScroll:true});
  };
  return button;
 }
 function renderPreview(item){
  if(!item){preview.replaceChildren();return;}
  // #1443 3단계: 옛 '공개 순간 미리보기' 창은 방문 화면 안 '댓글·반응' 창이 되었다(창만 띄운 단독 페이지는 '공개 트리').
  const head=el('div','community-preview-head'),eyebrow=el('p','community-preview-kicker',item===visitItem?t('explore.visitEyebrow'):t('explore.previewEyebrow')),close=el('button','community-preview-close','×');
  close.type='button';close.setAttribute('aria-label',item===visitItem?t('explore.visitCloseAria'):t('explore.previewCloseAria'));close.onclick=()=>item===visitItem?closeDialog(preview):historyLayers.dismiss('tree-preview');head.append(eyebrow,close);
  const body=el('div','community-preview-body'),title=el('h3','',displayTreeTitle(item.title));title.id='community-preview-title';
  const subject=el('p','community-preview-subject',item.subject||''),moment=el('p','community-preview-moment-title',item.cover?.title||t('explore.publicMoment'));
  const summary=item.summary?el('p','community-preview-summary',item.summary):null;
  const meta=el('p','community-preview-meta',previewMetaText(item) + (Number.isFinite(Number(item.saveCount)) ? t('explore.saveCountMeta',{count:Number(item.saveCount)}) : ''));
  const actions=el('div','community-preview-actions');
  // #903 후속(2026-11-22): 안내 칸은 담기 단추 바로 아래 전용 칸(세로 묶음)으로 미리 둔다(hidden).
  // 반응 칩이 펼쳐져 묶음이 여러 줄이 되어도, 안내가 떠도 ♡와 단추 줄이 갈라지지 않고 안내가 항상 담기 단추 바로 다음 줄에 온다(#1130 검사기 실패 111px).
  const voteNote=el('p','community-vote-note');voteNote.setAttribute('role','status');voteNote.hidden=true;
  // #1443 3단계(11-27 결정 7): 겉에는 ♡ 하나, 즐겨찾기는 ⋯ 안 맨 위. 즐겨찾기 거절 안내는 그 단추 바로 아래(#1929 3번)에 둔다.
  const favNote=el('p','community-vote-note');favNote.setAttribute('role','status');favNote.hidden=true;
  const favWrap=el('div','community-fav-wrap');favWrap.append(statButton(item,'favorite',t('explore.favorite'),favNote),favNote);
  // #792 ⑤: 무대 한 표 단추 자리. 무대가 확인되기 전에는 비어 있고(자리도 차지하지 않는다), 확인되면 그 자리에서 열린다.
  const stageBox=el('div','community-stage-box');stageBox.hidden=true;
  const saveBox=el('div','community-save-box');saveBox.hidden=true;
  const saveButton=item.visiting?visitSaveControl(item,saveBox):null;
  actions.append(statButton(item,'reaction',t('explore.heart'),voteNote),stageBox,...(saveButton?[saveButton]:[]),moreMenu(item,favWrap));
  const open=el('button','community-preview-open',t('explore.previewOpen'));open.type='button';open.onclick=()=>{
    historyLayers.suspend('tree-preview',()=>{if(!dialog.open)openPanel();selectedId=item.shareId;renderPreview(item);if(!preview.open)openDialog(preview);});
    onOpenShare(item);
   };
  const start=el('button','community-preview-start',t('explore.previewStart'));start.type='button';start.onclick=()=>{
    historyLayers.suspend('tree-preview',()=>{if(!dialog.open)openPanel();selectedId=item.shareId;renderPreview(item);if(!preview.open)openDialog(preview);});
    onStartRecord(item.subject);
   };
  const status=el('p','community-preview-message','');status.dataset.communityPreviewMessage='';status.setAttribute('role','status');
  const choices=el('div','community-preview-choices');choices.append(open,start);
   const startHelp=el('p','community-preview-start-help',t('explore.previewStartHelp'));
  // #1098 1단계: 댓글을 판 아래 바로 — 최근 3개 + t('explore.allComments')(⋯ 메뉴에는 신고·차단만 남는다).
  const commentSection=el('section','community-preview-comments');commentSection.setAttribute('aria-label',t('explore.comments'));
  const commentHeading=el('h4','community-menu-title',t('explore.comments')),commentHost=el('div','community-comment-host');
  commentSection.append(commentHeading,commentHost);
  // #1098 2단계: 판의 순간 목록 — 판 위쪽(한 줄 정보·단추·트리 댓글)은 트리 숫자를 유지하고, 이 목록의 순간 카드만 그 순간의 ♡·댓글 수를 보인다.
  const momentSection=el('section','community-moment-list');momentSection.setAttribute('aria-label',t('explore.momentListAria'));momentSection.hidden=true;
  const momentHeading=el('h4','community-menu-title',t('explore.momentListAria')),momentHost=el('div','community-moment-host');
  momentSection.append(momentHeading,momentHost);
  body.append(title,subject,moment);if(summary)body.append(summary);body.append(meta,actions,voteNote,saveBox,commentSection,momentSection);
  if(item!==visitItem)body.append(choices,startHelp);
  body.append(status);
  // #2441: 공개 트리 머리의 제목 옆 '번역 보기'(공유 번호로 트리를 가리킨다 — 서버가 내부 트리 번호로 바꾼다).
  attachTextTranslation({api,requireLogin,textNode:title,source:{kind:'tree_title',id:item.shareId,shareId:item.shareId,text:displayTreeTitle(item.title)}});
  if(item===visitItem)preview.replaceChildren(head,body);
  else preview.replaceChildren(head,renderCover(item,{loading:'eager'}),body);
  // 순간 목록은 판을 그릴 때 한 번 — 응답이 늦게 와도 다시 그리기(렌더 토큰)로 오래된 표시가 남지 않게 한다.
  mountMomentList({section:momentSection,host:momentHost,api,shareId:item.shareId,when,countLabel:smallCountLabel,selectedMoments:item===visitItem?item.moments:null,requireLogin,ownerHandle:publicOwnerHandle(item.owner),openMomentId:item.openMoment||''});
  // 방문 화면에서는 지금 보고 있는 순간이 무대인지 본다(카드에서는 표지 순간).
  // #2614: 목록이 트리 전체가 되어도 무대 판정은 처음 누른 순간을 본다.
  const stageMoment=item===visitItem?(item.openMoment||item.moments?.[0]?.id||''):item.cover?.momentId||'';
  if(stageMoment)mountStageVote(item,stageBox,stageMoment);
  comments(item,{host:commentHost,heading:commentHeading,meta});
 }
 const previewParent=preview.parentNode;
 // #1443 3단계: 떠서 열린 ⋯ 판은 판 바깥(창 안 다른 곳)을 누르면 닫힌다 — 아래 댓글 칸을 가린 채 남지 않는다.
 preview.addEventListener('pointerdown',event=>{const open=preview.querySelector('.community-more-menu[open]');if(open&&!open.contains(event.target))open.open=false;});
 document.addEventListener?.('lt41-visit-community',async event=>{
  const visit=globalThis.LT41;
  // #1929: 주인이 내 소식의 댓글 줄에서 여는 길 — 내 트리의 그 순간을, 줄이 가리킨 공유 주소의 댓글·반응으로 연다.
  const own=event?.detail?.shareId&&visit?.source==='server'&&visit.tree?.id===event.detail.treeId?event.detail:null;
  // #1929: 공유 주소로 연 감상 화면(#share)에서도 같은 창을 연다. 로그아웃이면 창 대신 공통 로그인 안내로 간다.
  if(!own&&!(visit?.visitReadOnly||visit?.source==='share')||!visit?.tree||preview.open)return;
  if(!own&&!visit.visitReadOnly&&!canHide()){requireLogin?.({force:true});return;}
  const {tree}=visit,momentId=own?own.momentId:(typeof event?.detail?.momentId==='string'&&event.detail.momentId?event.detail.momentId:visit.momentId);
  // #1443: 감상 머리에 보이는 주인 공개 아이디를 댓글의 주인 표시에도 쓴다.
  const ownerHandle=publicOwnerHandle({handle:document.body?.dataset?.ltPublicOwner||''});
  const item={shareId:own?own.shareId:(event?.detail?.shareId||visit.shareId||getShareContext()||tree.id),title:tree.title,subject:tree.subject,createdAt:tree.createdAt,visiting:!own&&visit.visitReadOnly===true,
   // #2614: 순간 목록은 트리의 모든 순간을 보여 주고, 처음 누른 순간을 열어 둔다(예전에는 누른 순간 하나만 넘어왔다).
   moments:Array.isArray(tree.moments)?tree.moments:[],stats:{},...(ownerHandle?{owner:{handle:ownerHandle}}:{}),...(momentId?{openMoment:momentId}:{})};
  visitItem=item;
  commentStates.clear();
  document.body.append(preview);
  const message=el('p','community-muted community-preview-loading',t('explore.previewLoading'));
  message.id='community-preview-title';
  const close=el('button','community-link',t('board.close'));
  close.type='button';close.onclick=()=>closeDialog(preview);
  preview.replaceChildren(message,close);
  // #1929: 닫으면 연 단추로 초점이 돌아간다 — 머리가 다시 그려져 단추가 바뀌었으면 같은 자리 새 단추로(주인 길은 계정 단추로).
  preview.dataset.ltReturn=own?'account-avatar':'lt-visitor-social';
  openDialog(preview);
  const answer=await api.socialStats(item.shareId);
  if(!preview.open||visitItem!==item||globalThis.LT41?.tree?.id!==tree.id)return;
  if(!answer.ok){message.textContent=loginMessage(answer);return;}
  item.stats=answer.stats||{};
  renderPreview(item);
 });
 // #2347: 안내 줄 공감 칩 — 창을 열지 않고 트리 공감만 켜고 끈다. 로그인 안 했으면 창 대신 로그인 안내.
 document.addEventListener?.('lt41-visit-heart',async event=>{
  const visit=globalThis.LT41;
  const shareId=String(event?.detail?.shareId||'').trim();
  if(!visit?.visitReadOnly&&visit?.source!=='share'||!shareId)return;
  if(!canHide()){requireLogin?.({force:true});return;}
  // #2925: 누르자마자 눌림·수를 바꾸고, 서버가 막거나 실패하면 원래대로 되돌린다.
  const chip0=document.getElementById?.('lt-visitor-heart');
  const prev={pressed:chip0?.getAttribute('aria-pressed'),text:chip0?.textContent,aria:chip0?.getAttribute('aria-label'),reactions:chip0?.dataset?.ltReactions};
  const current=visit.visitStats||globalThis.LT41_VISIT_STATS||{};
  const mine=new Set(Array.isArray(current.mine)?current.mine:[]);
  const heartActive=mine.has('heart')||(current.hearted===true&&!current.mine);
  const enabled=!heartActive;
  const prevHearts=Number(current.hearts||0);
  const nextHearts=Math.max(0,prevHearts+(enabled?1:-1));
  if(chip0){
   chip0.setAttribute('aria-pressed',String(enabled));
   chip0.setAttribute('aria-label',t('explore.heartCount',{count:nextHearts})+(enabled?' · '+t('explore.iHearted'):''));
   chip0.textContent=(enabled?'♥':'♡')+(nextHearts>0?' '+nextHearts:'');
  }
  const revert=()=>{
   if(chip0){
    if(prev.pressed!==undefined&&prev.pressed!==null)chip0.setAttribute('aria-pressed',prev.pressed);
    if(prev.text!==undefined)chip0.textContent=prev.text;
    if(prev.aria!==undefined&&prev.aria!==null)chip0.setAttribute('aria-label',prev.aria);
    if(prev.reactions===undefined)delete chip0.dataset.ltReactions;else chip0.dataset.ltReactions=prev.reactions;
   }
  };
  let answer;
  try{answer=await api.react(shareId,enabled,'heart');}catch{answer={ok:false,status:0,code:'offline',message:''};}
  if(answer.code==='login_required'){revert();return;}
  if(!answer.ok){revert();message(loginMessage(answer));return;}
  const stats=answer.stats||{};
  visit.visitStats=stats;globalThis.LT41_VISIT_STATS=stats;
  if(visitItem&&visitItem.shareId===shareId)visitItem.stats=stats;
  const chip=document.getElementById?.('lt-visitor-heart');
  if(chip){
   const nowMine=new Set(Array.isArray(stats.mine)?stats.mine:[]);
   const nowActive=nowMine.has('heart')||(stats.hearted===true&&!stats.mine);
   const total=Object.values(stats.reactions||{}).reduce((sum,value)=>sum+Number(value||0),0)||Number(stats.hearts||0);
   chip.setAttribute('aria-pressed',String(nowActive));
   chip.setAttribute('aria-label',t('explore.heartCount',{count:Number(stats.hearts||0)})+(nowActive?' · '+t('explore.iHearted'):''));
   chip.textContent=(nowActive?'♥':'♡')+(Number(stats.hearts||0)>0?' '+Number(stats.hearts||0):'');
   chip.dataset.ltReactions=String(total);
  }
 });
 globalThis.window?.addEventListener?.('hashchange',()=>{if(visitItem&&preview.open)closeDialog(preview);});
 function openPreview(item){delete preview.dataset.ltReturn;selectedId=item.shareId;returnScrollTop=dialog.scrollTop;renderPreview(item);if(!preview.open){openDialog(preview);historyLayers.open('tree-preview',()=>closeDialog(preview));}}
 const artGeneration=new WeakMap();
 function paintCardArt(article,item,{defer=false}={}){
  const generation=(artGeneration.get(article)||0)+1;
  artGeneration.set(article,generation);
  const view=discoverViews.view(),isTree=view==='tree';
  const data=item.previews?.[view]??item.preview;
  const mapPoints=data?.points;
  const mapSparse=view==='map'&&!(Array.isArray(mapPoints)&&mapPoints.filter(p=>p&&Number.isFinite(p.x)&&p.x>=0&&p.x<=1&&Number.isFinite(p.y)&&p.y>=0&&p.y<=1).length>=2);
  const mine=!!ownHandle&&item.owner?.handle===ownHandle;
  const cover=isTree||mapSparse?renderCover(item):renderDiscoverPreview(view,data);
  if(mine&&isTree)cover.querySelector('.community-cover-badges')?.prepend(el('span','community-cover-badge community-own',t('explore.myTree')));
  stopDiscoverPreviewCycle(article);
  const current=()=>artGeneration.get(article)===generation;
  const clear=()=>{for(const old of article.querySelectorAll(':scope > .community-cover, :scope > .community-discover-preview, :scope > .community-discover-cycle, :scope > .community-art-loading'))old.remove();};
  const show=()=>{
   if(!current())return;
   clear();
   const cycled=isTree&&discoverViews.rotateOn()?startDiscoverPreviewCycle(article,cover,item.previews):null;
   if(!cycled)article.insertBefore(cover,article.querySelector('.community-card-title'));
   for(const image of cover.querySelectorAll('img.is-loading'))if(image.complete&&image.naturalWidth>0)image.classList.add('is-ready');
   if(defer)(cycled?.slot||cover).classList.add('community-art-fade');
  };
  if(!defer){show();return;}
  const images=[...cover.querySelectorAll('img')];
  images.forEach(image=>{image.loading='eager';});
  const pending=images.filter(image=>!image.complete);
  if(!pending.length&&images.every(image=>image.naturalWidth>0)){show();return;}
  const placeholder=el('div','community-art-loading');
  placeholder.setAttribute('role','status');
  const waiting=setTimeout(()=>{if(current()){clear();article.insertBefore(placeholder,article.querySelector('.community-card-title'));}},300);
  const showFailure=()=>{
   if(!current())return;
   clear();
   const retry=el('span','community-art-retry',t('state.retry'));retry.setAttribute('role','button');retry.tabIndex=0;
   const again=event=>{event.preventDefault();event.stopPropagation();paintCardArt(article,item,{defer:true});};
   retry.onclick=again;retry.onkeydown=event=>{if(event.key==='Enter'||event.key===' ')again(event);};
   placeholder.replaceChildren(el('span','',t('state.failedPlain',{noun:t('explore.noun')})),retry);
   article.insertBefore(placeholder,article.querySelector('.community-card-title'));
   artGeneration.set(article,generation+1);
  };
  const failed=setTimeout(showFailure,10000);
  Promise.all(images.map(image=>new Promise(resolve=>{
   const finish=ok=>{image.removeEventListener('load',settle);image.removeEventListener('error',settle);resolve(ok);};
   const settle=()=>{
    if(image.dataset.ltFallbackMode==='poster'){
     if(image.dataset.ltThumbState==='pending'||!image.dataset.ltThumbState)return;
     finish(image.dataset.ltThumbState==='ok');return;
    }
    if(image.complete)finish(image.naturalWidth>0);
   };
   image.addEventListener('load',settle);image.addEventListener('error',settle);
   if(image.complete)settle();
  }))).then(results=>{clearTimeout(waiting);clearTimeout(failed);if(results.every(Boolean))show();else showFailure();});
 }
 function swapCardViews(){
  for(const item of items){
   const article=[...list.querySelectorAll('.community-card')].find(node=>node.dataset.shareId===item.shareId);
   if(article){
    const labels=article.querySelector('.community-discover-card-labels');
    const mine=!!ownHandle&&item.owner?.handle===ownHandle;
    if(discoverViews.view()==='tree')labels?.remove();
    else if(!labels&&(mine||item.aiTester===true)){
     const next=el('div','community-discover-card-labels');
     if(mine)next.append(el('span','community-cover-badge community-own',t('explore.myTree')));
     if(item.aiTester===true)next.append(el('span','community-cover-badge community-ai','✦ AI'));
     article.querySelector('.community-card-title')?.after(next);
    }
    paintCardArt(article,item,{defer:true});
   }
  }
 }
 // #2824 B: 팔로우한 사람들 — 전체 범위(좁히기 없음)는 맨 위 띠, 팔로우 범위는 사람별 줄. 로그인한 사람에게만, 한 명 이상일 때만 보인다.
 let followHandles=null,followAsk=0;
 function paintPeopleTop(){
  const seen=handle=>!!handle&&!viewerHide.hidesOwner(handle);
  let node=null;
  if(peopleShown&&canFollow()&&peopleMode({q:query.value.trim(),artist:selectedArtist,owner:ownerHandle})){
   if(treeFollowing){
    const people=items.map(item=>item.person).filter(person=>person&&seen(person.handle));
    if(people.length)node=followPeopleRows({el,title:t('explore.followPeople'),cardsTitle:t('explore.followRepTrees'),people,href:personHash,
     metaText:person=>[t('person.factTrees',{count:person.treeCount}),person.lastActivityAt?t('person.treeLast',{date:when(person.lastActivityAt)}):''].filter(Boolean).join(' · ')});
   }else{
    const people=(followHandles||[]).filter(seen);
    if(people.length)node=followStrip({el,title:t('explore.followPeople'),countText:t('explore.followPeopleCount',{count:people.length}),people,href:personHash});
   }
  }
  if(typeof peopleTop.replaceChildren==='function')peopleTop.replaceChildren(...(node?[node]:[]));
  peopleTop.hidden=!node;
 }
 async function readFollowHandles(){
  const ask=++followAsk,found=await api.myFollows();
  if(ask!==followAsk)return;
  followHandles=found.ok&&Array.isArray(found.items)?found.items.map(row=>publicOwnerHandle(row)).filter(Boolean):null;
  paintPeopleTop();
 }
 // #2824 B: 사람 목록 응답에는 가수 묶음이 없다 — 찾기 제안에 쓰는 묶음은 찾기 칸에 들어설 때 한 번만 따로 받는다.
 let baseGroups=null,baseGroupsAsked=false;
 const useBaseGroups=()=>{publicGroups=baseGroups?.groups||[];publicGroupsAll=baseGroups?.groupsAll||[];if(baseGroups)artistCatalog=groupIndex();};
 async function readBaseGroups(){
  if(baseGroups||baseGroupsAsked)return;
  baseGroupsAsked=true;
  const found=await api.discover({limit:1});
  baseGroupsAsked=false;
  if(!found.ok)return;
  baseGroups={groups:Array.isArray(found.groups)?found.groups:[],groupsAll:Array.isArray(found.groupsAll)?found.groupsAll:[]};
  if(peopleShown){useBaseGroups();updateSuggest();}
 }
 function card(item){
  const titleText=displayTreeTitle(item.title),momentText=item.cover?.title||t('explore.publicMoment');
  const emotionText=emotionLabel(item.cover?.emotion||item.emotions?.[0])||t('explore.publicWord');
  const dateText=when(item.createdAt);
  const heartCount=Number(item.stats?.hearts)||0; // 기존 카드와 같이 ♡(공감) 수만 센다(반응 합산은 프리뷰 칩의 규칙).
  const commentCount=Number(item.stats?.comments)||0;
  const saveCount=Number(item.saveCount)||0;
  const heartLabel=heartCount>=3?t('explore.heartCount',{count:heartCount}):t('explore.cardHearts');
  const commentLabel=commentCount>=3?t('explore.commentCount',{count:commentCount}):t('explore.comments');
  const saveLabel=t('explore.saveCountCard',{count:saveCount});
  const metaText=`${emotionText} · ${dateText} · ${heartLabel}${weeklyNote(item)?` · ${weeklyNote(item)}`:''} · ${commentLabel} · ${saveLabel}`;
  // #2130: 내 공개 트리는 공개 아이디가 서로 같을 때만 안다 — 서버가 주인 id를 공개하지 않으므로 화면에서 공개 아이디로만 비교한다.
  const mine=!!ownHandle&&item.owner?.handle===ownHandle;
  const sameName=dupTitles.has(titleText)&&!!item.owner?.handle&&!mine;
  const aiMeaning=t('explore.aiTesterMeaning');
  // #2633 3번: 올린 사람 줄은 모든 카드에 같은 자리에 둔다. 내 트리는 '나', 남의 트리는 @아이디로 사람 페이지에 간다.
  // 카드 전체가 단추라 링크를 그 안에 넣을 수 없어 틀(div)+전체 덮개 단추+그 위 링크로 나눈다(#2504 방식 유지).
  const ownerHandle=mine?t('discover.me'):item.owner?.handle?('@'+item.owner.handle):'';
  // #2824 B: 사람 카드(item.person)는 사람 줄에 트리 수를 적고, 트리가 둘 이상이면 종이가 겹친 가장자리를, 새로 온 사람이면 표시를 단다.
  const person=item.person||null;
  // #2130 규칙 유지: 같은 이름이 아닌 내 카드는 기존처럼 카드 전체가 단추 하나다(#2870은 주인 줄만 링크로).
  const needsSplit=!!(!mine&&item.owner?.handle);
  const split=needsSplit;
  const personCount=person&&person.treeCount>1?t('explore.personTrees',{count:person.treeCount}):'';
  const personFresh=person?.fresh&&!mine?t('explore.personFresh'):'';
  const personNote=[personCount,personFresh].filter(Boolean).map(text=>' '+text+'.').join('');
  const article=el(split?'div':'button','community-card'+(split?' community-card-split':'')+(person?' community-card-people':'')+(person?.treeCount>1?' community-card-stacked':''));
  if(!split)article.type='button';
  article.dataset.shareId=item.shareId;
  article.assistCount=item.momentCount;
  const opener=split?el('button','community-card-open'):article;
  if(split){opener.type='button';article.append(opener);}
  opener.setAttribute('aria-label',`${titleText}. ${momentText}. ${metaText}${mine?t('explore.myTreeAria'):''}${item.aiTester===true?' '+aiMeaning+'.':''}${personNote}`);
  const view=discoverViews.view(),isTree=view==='tree';
  paintCardArt(article,item);
  article.append(el('h3','community-card-title',titleText));
  if(!isTree&&(mine||item.aiTester===true)){
   const labels=el('div','community-discover-card-labels');
   if(mine)labels.append(el('span','community-cover-badge community-own',t('explore.myTree')));
   if(item.aiTester===true)labels.append(el('span','community-cover-badge community-ai','✦ AI'));
   article.append(labels);
  }
  // #2633 3번: 올린 사람 줄 — 모든 카드에 같은 자리. 내 트리는 '나', 남의 트리는 @아이디(사람 페이지 링크).
  // 서버가 AI 명예회원으로 표시한 트리에만 공개 이름을 붙인다.
  const aiOwner=item.aiTester===true?String(item.publicDisplayName||'').trim():'';
  if(split){
   const ownerText=aiOwner?t('explore.aiMember',{name:aiOwner})+(ownerHandle?' · '+ownerHandle:''):ownerHandle;
   const link=el('a','community-card-owner community-card-handle community-card-handle-link'+(person?' community-card-person':''),person?null:ownerText);
   if(person)link.append(...personRowParts(el,{handle:item.owner.handle,name:ownerText,countText:personCount}));
   link.href=personHash(item.owner.handle);
   article.append(link);
  }else if(mine&&person&&item.owner?.handle){
   // #2870: 내 사람 카드의 주인 줄('나'/'Me')은 내 사람 페이지(#u/<내 공개 아이디>)로 가는 링크다.
   // 카드 본체는 #2130 규칙대로 단추 하나이고, 주인 줄 누름만 카드 열기로 번지지 않게 멈춘다.
   const label=aiOwner?t('explore.aiMember',{name:aiOwner})+(ownerHandle?' · '+ownerHandle:''):ownerHandle;
   const link=el('a','community-card-owner community-card-handle community-card-person community-card-owner-me community-card-owner-link');
   link.href=personHash(ownHandle||item.owner.handle);
   link.append(...personRowParts(el,{handle:ownHandle||item.owner.handle,name:label,countText:personCount}));
   link.addEventListener('click',event=>event.stopPropagation());
   article.append(link);
  }else{
   const label=aiOwner?t('explore.aiMember',{name:aiOwner})+(ownerHandle?' · '+ownerHandle:''):ownerHandle;
   const personOwn=!!(person&&label);
   const own=el('span','community-card-owner community-card-handle'+(mine?' community-card-owner-me':'')+(personOwn?' community-card-person':''),personOwn?null:label);
   if(personOwn)own.append(...personRowParts(el,{handle:mine?ownHandle:person.handle,name:label,countText:personCount}));
   article.append(own);
  }
  // #2869: 사람 카드에만 저장한 한마디(소개)를 한 줄로 보여 준다 — 숨김·빈 값은 서버가 null로 주고 화면도 그리지 않는다.
  const personBio=String(person?.bio||'').replace(/\s+/g,' ').trim();
  if(personBio)article.append(el('p','community-card-bio',personBio));
  // 설명은 두 줄 높이로 고정한다(짧으면 빈자리, 길면 …). 표지 순간의 한마디(summary)가 있으면 그걸, 없으면 감정 흐름을 보인다.
  const storyText=String(item.summary||'').trim()||(item.emotions?.length?item.emotions.map(emotionLabel).join(' → '):'');
  const story=el('p','community-card-moment community-card-story',storyText);
  article.append(story);
  // 맨 아래 한 줄: 왼쪽 감정 칩·날짜, 오른쪽 공감·댓글·담긴 수(선 아이콘+숫자). 카드 바닥에 붙인다.
  const footer=el('div','community-card-meta community-card-footer');
  const footerLeft=el('span','community-card-footer-left');
  footerLeft.append(el('span','community-card-emotion',emotionText),el('span','community-card-date',dateText));
  if(weeklyNote(item))footerLeft.append(el('span','community-card-weekly',weeklyNote(item)));
  const footerRight=el('span','community-card-counts');
  const countItem=(label,count,empty=false)=>{
   const span=el('span','community-card-count'+(empty?' community-card-count-empty':''));
   const NS='http://www.w3.org/2000/svg',icon=document.createElementNS(NS,'svg');
   icon.setAttribute('class','community-card-count-icon');icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');icon.setAttribute('focusable','false');
   const path=document.createElementNS(NS,'path');
   path.setAttribute('fill','none');path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.8');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');
   path.setAttribute('d',label==='heart'?'M12 20.3 4.6 13.4C2.8 11.7 2 9.9 2 8 2 5.2 4.2 3 6.8 3c2 0 3.9 1.1 5.2 3 1.3-1.9 3.2-3 5.2-3C19.8 3 22 5.2 22 8c0 1.9-.8 3.7-2.6 5.4L12 20.3Z':label==='comment'?'M21 11.5a8.5 8.5 0 0 1-8.5 8.5c-1.2 0-2.4-.2-3.4-.7L3 21l1.7-4.2A8.5 8.5 0 1 1 21 11.5Z':'M5 3h11l3 3v15H5V3Zm11 0v3h3M8 12h8M8 16h8');
   icon.append(path);
   span.append(icon,el('span','community-card-count-num',count===0||count>=3?String(count):''));
   span.setAttribute('data-count-kind',label);
   span.setAttribute('aria-label',label==='heart'?t('explore.heartCount',{count}):label==='comment'?t('explore.commentCount',{count}):t('explore.saveCountCard',{count}));
   return span;
  };
  footerRight.append(countItem('heart',heartCount),countItem('comment',commentCount),countItem('save',saveCount,saveCount===0));
  footer.setAttribute('aria-label',metaText);
  footer.append(footerLeft,footerRight);
  article.append(footer);
  // #2130: '✦ AI'의 뜻은 초점을 주면 한 줄로 보인다(title 속성만 쓰지 않는다, 표시는 숨기지 않는다).
  if(item.aiTester===true){
   const hint=el('span','community-card-ai-hint',aiMeaning);
   hint.id='community-ai-hint-'+item.shareId;hint.hidden=true;
   opener.setAttribute('aria-describedby',hint.id);
   article.addEventListener('focusin',()=>{hint.hidden=false;});
   article.addEventListener('focusout',()=>{hint.hidden=true;});
   article.append(hint);
  }
  // 카드의 공유 주소와 고른 보기에 맞는 방문 경로만 사용한다.

  // 셸이 방문 길을 넘겨 줄 때는 고른 보기로 방문하고, 창만 띄운 단독 페이지는 창을 연다(#1443 3단계 계약).
  const rememberVisit=()=>{
   // #2730: pointerdown은 :focus로 글자가 풀리기 전의 카드·스크롤 자리다. 키보드 실행은 onclick에서 보완한다.
   visitReturn={hash:hashNow(),scrollTop:dialog.scrollTop,shareId:item.shareId,cardTop:article.getBoundingClientRect().top};
  };
  // #3074: 누름은 카드 전체(article)가 받는다. 목록이 다시 그려지면 카드가 새것으로 바뀌어
  // 단추(opener)에만 걸어 둔 처리기가 사라지고, 그래서 누른 것이 아무 일도 하지 않았다.
  // 카드 안의 다른 조작 요소(주인 줄 링크·그림 다시 시도 단추)는 그대로 둔다.
  const ownControl=target=>{
   const hit=target?.closest?.('a[href],button,input,select,textarea,summary,[role="button"]');
   return !!hit&&hit!==article&&hit!==opener;
  };
  const openCard=event=>{
   if(ownControl(event?.target))return;
   // #3074: 보조 키를 누른 채 누른 것은 열지 않는다(새 창·새 탭 열기 등 브라우저에 맡긴다).
   if(event?.ctrlKey||event?.metaKey||event?.shiftKey)return;
   // #3074: 길게 누른 뒤 오는 click 은 열지 않는다.
   if(pressTooLong){pressTooLong=false;return;}
   // #3074: 뗀 자리에서 이미 열었으면 새 카드에 오는 click 은 한 번 거른다.
   if(suppressNextClick){suppressNextClick=false;return;}
   if(pressedCard)pressedCard.consumed=true;
   pressedCard=null;
   if(onVisitTree){
    if(visitReturn?.shareId!==item.shareId||visitReturn?.hash!==hashNow())rememberVisit();
    onVisitTree(item,visitEntryRoute(item.shareId,{view:discoverViews.view()}));
   }
   else openPreview(item);
  };
  article.addEventListener('pointerdown',event=>{
   if(ownControl(event.target))return;
   // 새로 누르면 지난 번 거르기 표식은 지운다.
   suppressNextClick=false;
   pressTooLong=false;
   pressStartedAt=Date.now();
   // #3074: 왼쪽 단추·손가락 한 개만, 보조 키 없이 적어 둔다.
   if(event.button!==0||event.isPrimary===false)return;
   if(event.ctrlKey||event.metaKey||event.shiftKey)return;
   if(onVisitTree){rememberVisit();pressedCard={shareId:item.shareId,item,article,consumed:false,x:event.clientX,y:event.clientY,pointerId:event.pointerId};}
  });
  // 시험 하네스는 카드의 onclick을 직접 부른다 — 같은 처리를 속성으로도 둔다.
  article.onclick=openCard;
  if(personFresh)article.append(el('span','community-card-fresh',personFresh));
  return article;
 }
 // #3074: 목록이 다시 그려지는 순간에 누르면 누른 카드가 새 카드로 바뀌어 click 이 오지 않는다(누름이 사라졌다).
 // 그때만 뗀 자리에서 대신 연다 — 오른쪽·가운데 단추, 밖으로 끌어 취소, 글자 고르기, 길게 누르기는 열지 않는다.
 const releasePressed=event=>{
  const held=pressedCard;
  // 떼면 늘 비운다.
  pressedCard=null;
  const heldFor=pressStartedAt?Date.now()-pressStartedAt:0;
  pressStartedAt=0;
  // #3074: 길게 누른 것은 열지 않는다 — 뒤따라 오는 click 도 거른다.
  if(held&&heldFor>600){pressTooLong=true;setTimeout(()=>{pressTooLong=false;},400);return;}
  if(!held||held.consumed)return;
  if(!event)return;
  // 왼쪽 단추·손가락 한 개만, 보조 키 없이.
  if(event.button!==0||event.isPrimary===false)return;
  if(event.ctrlKey||event.metaKey||event.shiftKey)return;
  if(held.pointerId!==undefined&&event.pointerId!==undefined&&held.pointerId!==event.pointerId)return;
  // 누른 카드가 화면에서 사라졌을 때만 대신 연다 — 카드가 그대로면 브라우저의 click 에 맡긴다.
  if(held.article?.isConnected!==false)return;
  // 누른 자리와 뗀 자리가 10px 이내.
  const dx=Number(event.clientX)-Number(held.x),dy=Number(event.clientY)-Number(held.y);
  if(!(Math.hypot(dx,dy)<=10))return;
  // 뗀 자리가 카드 목록 안.
  const list=document.getElementById('community-list');
  if(!list||typeof list.getBoundingClientRect!=='function')return;
  const box=list.getBoundingClientRect();
  if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)return;
  // 목록 창이 아직 열려 있음.
  if(!dialog.open)return;
  // 뗀 자리에서 대신 열었으니, 뒤따라 새 카드에 오는 click 은 한 번 거른다.
  suppressNextClick=true;
  setTimeout(()=>{
   // click 은 pointerup 직후 같은 차례에 오므로, 여기까지 왔으면 거를 click 은 이미 지났다.
   suppressNextClick=false;
   if(held.consumed||pressedCard)return;
   if(!dialog.open)return;
   if(onVisitTree)onVisitTree(held.item,visitEntryRoute(held.item.shareId,{view:discoverViews.view()}));
   else openPreview(held.item);
  },0);
 };
 // 시험 하네스는 globalThis.document를 최소 개체로 바꾼다 — 없는 찾기 함수는 건너뛴다.
 if(typeof document.addEventListener==='function'){
  document.addEventListener('pointerup',releasePressed,true);
  document.addEventListener('pointercancel',()=>{pressedCard=null;},true);
  // 글자 고르기·길게 누르기·스크롤은 누름을 버린다.
  document.addEventListener('contextmenu',()=>{pressedCard=null;},true);
  document.addEventListener('scroll',()=>{pressedCard=null;},true);
 }
 // #1443 3단계: 숫자가 바뀌어 창을 다시 그려도 ⋯(즐겨찾기 자리)는 열린 채, 초점은 누른 단추 자리에 둔다.
 function repaintPreview(target,focusedAction){
  const moreOpen=!!preview.querySelector('.community-more-menu[open]');
  renderPreview(target);
  if(moreOpen)preview.querySelector('.community-more-menu')?.setAttribute('open','');
  if(focusedAction)preview.querySelector(`[data-community-action="${focusedAction}"]`)?.focus();
 }
 function render({append=false}={}){
  const focusedAction=preview.open?document.activeElement?.dataset.communityAction:'';
  if(visitItem&&preview.open){repaintPreview(visitItem,focusedAction);return;}
  // #1864: 숨긴 트리·기록자 모두 빠진다 — 검색·링크로 들어와 찾은 것은 그대로 보인다.
  const shown=query.value.trim()?items:items.filter(item=>!viewerHide.hidesTree(item.shareId)&&!viewerHide.hidesOwner(item.owner?.handle));
  // #2130: 같은 이름 카드가 여럿인지는 지금 보이는 목록 안에서만 센다.
  dupTitles=new Set();
  {const counts=new Map();for(const item of shown){const key=displayTreeTitle(item.title);counts.set(key,(counts.get(key)||0)+1);}for(const [key,count] of counts)if(count>1)dupTitles.add(key);}
  askOwnHandle();
  const existing=append?new Set([...list.querySelectorAll('.community-card')].map(node=>node.dataset.shareId)):null;
  const cards=(existing?shown.filter(item=>!existing.has(item.shareId)):shown).map(card);
  // #2440 ④: 적은 지역 안내를 지역 카드와 전 세계 카드 사이에 둔다.
  if(!append&&regionFewActive&&!loading)cards.splice(Math.min(regionFewBoundary,cards.length),0,el('div','community-region-few',t('discover.fewTrees')));
  if(append)list.append(...cards);else list.replaceChildren(...cards);
  if(!shown.length&&!loading){
   // 이슈 457 5번: 공유할 내 트리가 없으면(로그아웃·트리 0개) "내 트리 공유하기"가 아니라 "첫 트리 만들기"로 바꾼다.
   const canShare=!!hasOwnTree?.();
   // #784: 그룹을 골라 공개 트리가 없을 때 빈 안내를 두 번 겹치지 않는다 — 가운데 카드만 남긴다.
   const emptyText=regionNeedsCountry?t('discover.pickCountry'):treeFollowing?(noFollows?t('explore.noFollows'):t('explore.emptyFollowTrees')):ownerHandle?(ownerCount?t('explore.emptySearchTrees'):t('explore.emptyOwnerTrees')):(selectedArtist?t('explore.emptyArtistTrees',{artist:selectedArtist}):t('explore.emptyDefault'));
   const empty=el('div','community-empty'),text=el('p','',emptyText),share=el('button','community-primary',regionNeedsCountry?t('discover.openSettings'):(canShare?t('explore.shareMine'):t('explore.createFirstTree')));
   share.type='button';share.onclick=regionNeedsCountry?(()=>{(onOpenSettings||memberLogin)?.();}):(canShare?(()=>onShareOwn?.()):(()=>onStartRecord?.()));
   empty.append(text);if(regionNeedsCountry||!treeFollowing)empty.append(share);list.append(empty);
  }
  if (!loading) painted('trees', () => !loading && !!list.firstElementChild);
  if(preview.open&&selectedId){const selected=items.find(item=>item.shareId===selectedId);if(selected)repaintPreview(selected,focusedAction);}
 }
 async function load(append=false,settleStages=null){
  if(append&&loading)return;
  const requestId=++loadId;loading=true;more.disabled=true;message(t('explore.treesLoading'),{routine:true});
  if(!append){items=[];cursor='';render();paintPeopleTop();}
  resolveDefaultRegion();
  if(ownCountryCode()!==regionPaintedOwn)paintRegionOptions();
  const q=query.value.trim(),owner=ownerHandle,follow=treeFollowing,region=discoverRegion;
  if(!append){regionNeedsCountry=false;regionFewActive=false;regionFewBoundary=0;}
  // #2440 ④: 적은 지역으로 전 세계를 이은 뒤의 다음 쪽은 계속 전 세계로 받는다.
  const regionParam=append&&regionFewActive?'':region==='all'?'':region;
  const discoverTimed=async params=>{
   let timer;
   try{return await Promise.race([api.discover(params),new Promise(resolve=>{timer=setTimeout(()=>resolve({ok:false,code:'timeout'}),10000);})]);}
   finally{clearTimeout(timer);}
  };
  // #2824 B: 좁히기가 없으면 사람 단위(사람당 대표 트리 한 장)로 받는다. 사람 목록을 못 쓰는 서버면 지금처럼 트리 목록으로 받는다.
  const peopleTimed=async params=>{
   let timer;
   try{return await Promise.race([api.people(params),new Promise(resolve=>{timer=setTimeout(()=>resolve({ok:false,code:'timeout'}),10000);})]);}
   finally{clearTimeout(timer);}
  };
  const listParams=(pageCursor,pageRegion)=>({q,artist:selectedArtist,owner,scope:follow?'follow':'',cursor:pageCursor,limit:12,sort:sortSelect?.value||'',view:'tree',viewBundle:'1',region:pageRegion});
  const asPeople=raw=>peopleUsable(raw)?{...raw,items:peopleItems(raw),totalVisible:raw.counts.people}:{ok:false,status:raw?.status||0,code:raw?.code||'request_failed',message:raw?.message||''};
  let people=!peopleOff&&peopleMode({q,artist:selectedArtist,owner})&&(!append||peopleShown),answer=null;
  if(people){
   const raw=await peopleTimed(listParams(cursor,regionParam));
   const back=append?'':peopleFallback(raw);
   if(back==='always')peopleOff=true;
   if(back)people=false;else answer=asPeople(raw);
  }
  if(!answer)answer=await discoverTimed(listParams(cursor,regionParam));
  const followed=requestId===loadId&&treeFollowing&&answer.ok&&!answer.totalVisible?await api.myFollows():null;
  if(settleStages)await settleStages();
  if(requestId!==loadId)return;
  loading=false;
  treeReadFailed=!answer.ok;
  noFollows=!!followed?.ok&&Array.isArray(followed.items)&&!followed.items.length;
  if(!answer.ok){
   message(answer.message||t('explore.publicTreesFailed'));
   if(append){more.textContent=t('state.retry');more.hidden=false;more.disabled=false;return;}
   more.hidden=true;more.disabled=false;paintSeenProgress();render();
   // #1940 4번: 대기 덮개가 '불러오는 중'으로 이 실패를 가리지 않게 알린다(셸이 실패와 '다시 시도'를 보인다).
   if(!append&&currentTab==='trees'&&typeof document.dispatchEvent==='function')document.dispatchEvent(new CustomEvent('lt41:explore-load-failed',{detail:{noun:t('explore.nounPublicTrees'),retry:()=>{void load(false);}}}));
   return;}
  treesLoaded=true;regionNeedsCountry=region==='mine'&&answer.needsCountry===true;peopleShown=people;
  const pageItems=Array.isArray(answer.items)?answer.items:[];
  if(!append&&regionParam&&answer.regionFew===true){
   // #2440 ④: 지역 트리가 적으면 안내를 두고 전 세계 첫 쪽을 바로 이어 붙인다(빈 화면 금지).
   regionFewActive=true;regionFewBoundary=pageItems.length;items=pageItems;cursor=answer.nextCursor||'';
   const world=people?asPeople(await peopleTimed(listParams('',''))):await discoverTimed(listParams('',''));
   if(requestId!==loadId)return;
   if(!world?.ok){
    items=pageItems;cursor='';regionFewActive=true;more.hidden=false;more.disabled=false;
    more.textContent=t('state.retry');more.onclick=()=>load(false);
    message(world?.message||t('explore.publicTreesFailed'));paintSeenProgress();render();
    return;
   }
   const shownIds=new Set(pageItems.map(item=>item.shareId)),shownPeople=new Set(pageItems.map(item=>item.person?.handle).filter(Boolean));items=[...pageItems,...(Array.isArray(world.items)?world.items:[]).filter(item=>!shownIds.has(item.shareId)&&!shownPeople.has(item.person?.handle))];cursor=world.nextCursor||'';
  }else{
   items=uniqueCards([...(append?items:[]),...pageItems]);cursor=answer.nextCursor||'';
  }
  more.hidden=!cursor;more.disabled=false;more.textContent=t(people?'explore.morePeople':'explore.moreTrees');more.onclick=()=>load(true);
 if(Number.isFinite(Number(answer.totalVisible))&&Number(answer.totalVisible)>0)totalVisible=Number(answer.totalVisible);
 else if(!append)totalVisible=items.length;
 paintSeenProgress();
  if(ownerHandle){ownerCount=Number(answer.owner?.treeCount)||0;paintOwner();}
  if(!append){
   if(people)useBaseGroups();else publicGroups=Array.isArray(answer.groups)?answer.groups:[];
   if(!people)publicGroupsAll=Array.isArray(answer.groupsAll)?answer.groupsAll:[];
   if(!people&&!q&&!owner&&!follow)artistCatalog=groupIndex();
  }
  // #784: 고른 그룹에 공개 트리가 없을 때 빈 안내를 위 한 줄에도 내지 않는다 — 가운데 카드에 하나만 남긴다.
  if((ownerHandle||selectedArtist||treeFollowing||regionNeedsCountry)&&!answer.totalVisible)message('');
  else message(answer.totalVisible?`${t(people?'explore.foundPeople':'explore.foundTrees',{count:answer.totalVisible})} ${(sortSelect?.value==='popular')?t('explore.foundPopularOrder'):t('explore.foundNewOrder')}`:t('explore.emptyTrees'),{routine:true});
  render({append});
  paintPeopleTop();
  if(!append&&people&&canFollow()&&!follow&&followHandles===null)void readFollowHandles();
 }
 // #824 결정 2: 정렬을 바꾸면 목록을 처음부터 다시 불러온다.
 sortSelect.onchange=()=>load(false);
 for(const link of dialog.querySelectorAll('[data-community-view]'))link.onclick=()=>{closeDialog(dialog);[...document.querySelectorAll('[data-view]')].find(node=>node.dataset.view===link.dataset.communityView)?.click();};
 const tabs=()=>[...document.querySelectorAll('nav [data-view]')];
  // #1025: 탭을 바꿀 때마다 주소를 갱신한다(새로고침·공유로 같은 보기를 연다).
  function selectTab(which,{syncHash=true}={}){
   currentTab=which;
   treeScope.open=false;
   paintTreeScope();
   const momentsOn=which==='moments';
   // #2440: 지역 칩은 트리 탭에서만 보인다. 순간 탭의 랜덤 순간은 고른 지역을 그대로 따른다(③).
   regionScope.hidden=momentsOn;
   if(treeTab){treeTab.setAttribute('aria-selected',String(!momentsOn));treeTab.tabIndex=momentsOn?-1:0;}
   if(momentsTab){momentsTab.setAttribute('aria-selected',String(momentsOn));momentsTab.tabIndex=momentsOn?0:-1;}
   paintMobileTabs();
   if(treePanel)treePanel.hidden=momentsOn;
   // #2633 1번: ※ 안내는 제목 블록 안으로 되돌린다(트리 화면에서만 보인다).
   if(treeNote&&treeHeading&&!treeHeading.contains(treeNote))treeHeading.append(treeNote);
   // #2543: 위쪽 줄은 트리 판 안에서 ※ 표시 뒤에 두되, 순간 화면에서는 판 밖에 둬 숨지 않게 한다.
   // #2633 1번: ※ 안내는 제목 블록 안에 있으므로, 트리 화면 복귀 시 줄은 제목 블록 뒤에 둔다.
   if(momentsOn)treePanel?.before(topRow);else if(treeHeading&&treePanel)treePanel.insertBefore(topRow,treePanel.querySelector('.panel-heading')?.nextSibling||null);else if(treeNote&&typeof treeNote.after==='function')treeNote.after(topRow);
   if(stuckSentinel)topRow.before(stuckSentinel);
   if(momentsPanel)momentsPanel.hidden=!momentsOn;
   if(moments)momentsOn?moments.activate():moments.deactivate();
   topRow.classList.toggle('is-moments',momentsOn);
   fitTopRow();
   paintStuck();
   if(momentsOn){closeSort();if(!form.hidden)closeSearch({focus:false});}
   else if(syncHash&&!loading&&!treesLoaded)void load(false,startPopularStages());
   else if (!loading && list.firstElementChild && syncHash) painted('trees', () => !loading && !!list.firstElementChild);
   if(syncHash){
    let value=momentsOn?'#explore/moments':(ownerHandle?'#explore?owner='+encodeURIComponent(ownerHandle):treeFollowing?'#explore?scope=follow':'#explore');
    if(momentsOn){
     const state=moments?.state?.();
     if(state?.scope==='mine')value='#explore/moments?scope=mine';
     else if(state?.scope==='tree'&&state.scopeShareId)value='#explore/moments?scope=tree&share='+encodeURIComponent(state.scopeShareId);
    }
    if(hashNow()!==value)writeHash(value);
   }
  }
  treeTab?.addEventListener('click',()=>selectTab('trees'));
  momentsTab?.addEventListener('click',()=>selectTab('moments'));
  // 시험 하네스는 globalThis.document를 최소 개체로 바꾼다 — 없는 찾기 함수는 건너뛴다.
  const brandOf=()=>typeof document.querySelector==='function'?document.querySelector('.app-header .brand'):null;
  // #2716: 늦은 뼈대·글꼴·그림을 기다리되, #2730처럼 그 뒤에도 높이가 바뀌면 원래 카드의 화면 안 자리를 지킨다.
  // 픽셀 scrollTop을 다시 넣는 대신 초점 복원 뒤 카드 좌표를 맞추고, 이후 목록 크기 변화에도 같은 좌표로 보정한다.
  const restoreVisitScroll=(resume)=>{
   visitAnchorCleanup?.();
   const token=++visitScrollToken;
   const cancelled=()=>token!==visitScrollToken||!dialog.open||currentTab!=='trees'||hashNow()!==resume.hash;
   let observer=null;
   const cleanup=()=>{
    observer?.disconnect();observer=null;
    dialog.removeEventListener?.('wheel',cancelOnInput);
    dialog.removeEventListener?.('touchmove',cancelOnInput);
    dialog.removeEventListener?.('keydown',cancelOnInput);
    dialog.removeEventListener?.('load',alignCard,true);
    if(visitAnchorCleanup===cleanup)visitAnchorCleanup=null;
   };
   visitAnchorCleanup=cleanup;
   const cancelOnInput=()=>{if(token===visitScrollToken){visitScrollToken++;cleanup();}};
   const alignCard=()=>{
    if(cancelled()){cleanup();return;}
    const card=[...list.querySelectorAll('.community-card')].find(node=>node.dataset.shareId===resume.shareId);
    if(!card?.isConnected){cleanup();return;}
    if(Number.isFinite(resume.cardTop))dialog.scrollTop+=card.getBoundingClientRect().top-resume.cardTop;
    else dialog.scrollTop=resume.scrollTop;
   };
   dialog.addEventListener?.('wheel',cancelOnInput,{once:true,passive:true});
   dialog.addEventListener?.('touchmove',cancelOnInput,{once:true,passive:true});
   dialog.addEventListener?.('keydown',cancelOnInput,{once:true});
   const raf=cb=>{if(typeof requestAnimationFrame==='function')requestAnimationFrame(cb);else setTimeout(cb,16);};
   (async()=>{
    try{await document.fonts?.ready;}catch{}
    const pending=(typeof list.querySelectorAll==='function'?[...list.querySelectorAll('img')]:[]).filter(img=>!img.complete);
    if(pending.length)await Promise.race([Promise.allSettled(pending.map(img=>img.decode?.().catch(()=>{}))),new Promise(r=>setTimeout(r,1500))]);
    const deadline=Date.now()+1200;
    while(!cancelled()&&document.querySelector('#community-panel .community-stages-skeleton')&&Date.now()<deadline)await new Promise(r=>raf(r));
    await new Promise(r=>raf(()=>raf(r)));
    if(cancelled()){cleanup();return;}
    const card=[...list.querySelectorAll('.community-card')].find(node=>node.dataset.shareId===resume.shareId);
    (card?.querySelector('.community-card-open')||card)?.focus?.({preventScroll:true});
    alignCard();
    if(typeof ResizeObserver==='function'){observer=new ResizeObserver(alignCard);observer.observe(list);}
    dialog.addEventListener?.('load',alignCard,true);
   })();
  };
  const openPanel=()=>{
   if(dialog.open)return;
   // #1918 40번: 회원이면 열 때 서버의 그만 보기 목록을 받는다(로그아웃 방문자는 요청하지 않는다).
   if(document.body?.dataset?.member==='in')ensureViewerHideMember(api);
   const ready = shellViewReady('explore', () => dialog.open && exploreReady === ready);
   exploreReady = ready;
   // #1802: 둘러보기 화면이 지금 화면이다 — 머리줄의 로고 표시(첫 화면)는 내린다.
   openDialog(dialog);button.setAttribute('aria-current','true');brandOf()?.removeAttribute('aria-current');
   for(const t of tabs()){if(t.getAttribute('aria-current')==='true'){t.dataset.wasCurrent='1';t.setAttribute('aria-current','false');}}
   const wantMoments=!!momentsHash();
   ownerHandle=ownerHash();ownerCount=0;paintOwner();
   treeFollowing=canFollow()&&followHash()&&!ownerHandle;
   selectTab(wantMoments?'moments':'trees',{syncHash:false});
   const resume=visitReturn;visitReturn=null;
   if(!wantMoments&&resume?.hash===hashNow()&&treesLoaded&&!loading){
    restoreVisitScroll(resume);
    painted('trees',()=>!loading&&!!list.firstElementChild);
    return;
   }
   // 카드 요청은 인기 무대와 동시에 시작하고, 카드 응답 뒤 첫 그리기만 무대 결과를 최대 300ms 기다린다.
   if(!wantMoments){const settleStages=startPopularStages();void load(false,settleStages);}
  };
  if(typeof window!=='undefined'&&typeof window.addEventListener==='function')window.addEventListener('hashchange',()=>{
   if(hashGuard)return;
   const scope=momentsHash();
   if(scope||/^#explore(?:\?|$)/.test(hashNow())){
    const wasOpen=dialog.open;
    const nextOwner=ownerHash(),ownerChanged=ownerHandle!==nextOwner;
    if(ownerChanged){ownerHandle=nextOwner;ownerCount=0;paintOwner();}
    const nextFollow=canFollow()&&followHash()&&!ownerHandle;
    const followChanged=!scope&&treeFollowing!==nextFollow;
    if(!scope)treeFollowing=nextFollow;
    openPanel();selectTab(scope?'moments':'trees',{syncHash:false});
    if(!scope&&wasOpen&&(ownerChanged||followChanged||(!loading&&!treesLoaded)))void load(false,startPopularStages());
    applyMomentsAddress(scope);
   }
  });
 dialog.addEventListener('close',()=>{visitAnchorCleanup?.();visitScrollToken++;if(favorites.open)closeDialog(favorites);if(preview.open)closeDialog(preview);moments?.deactivate();button.setAttribute('aria-current','false');const emptyShown=!document.getElementById('empty')?.hidden;for(const t of tabs()){if(t.dataset.wasCurrent){delete t.dataset.wasCurrent;if(!emptyShown)t.setAttribute('aria-current','true');}}if(document.body?.classList.contains('home-screen'))brandOf()?.setAttribute('aria-current','page');button.focus();
  if(!historyLayers.suspended('tree-preview')&&/^#explore(?:\/moments)?(?:\?|$)/.test(hashNow()))writeHash('');
 });
 preview.addEventListener('close',()=>{commentStates.clear();if(visitItem){visitItem=null;previewParent.append(preview);return;}if(historyLayers.active('tree-preview'))historyLayers.dismiss('tree-preview');if(returnScrollTop!==null){dialog.scrollTop=returnScrollTop;returnScrollTop=null;}[...list.querySelectorAll('.community-card')].find(node=>node.dataset.shareId===selectedId)?.focus({preventScroll:true});});
 preview.addEventListener('click',event=>{if(event.target===preview){if(visitItem)closeDialog(preview);else historyLayers.dismiss('tree-preview');}});
 // #784 자동완성(#784 ②): 검색칸 입력마다 화면에서만 돌린다(네트워크 왕복 없음).
 // 후보를 골라도 입력한 검색어와 같은 공개 검색을 쓴다.
 const hideSuggest=()=>{suggestions.hidden=true;suggestions.replaceChildren();suggestActive=-1;query.setAttribute('aria-expanded','false');query.removeAttribute('aria-activedescendant');};
 const renderSuggest=list=>{
  suggestActive=-1;
  query.setAttribute('aria-expanded','true');
  if(!list.length){suggestions.hidden=false;suggestions.replaceChildren(el('li','community-suggest-empty',t('explore.suggestEmpty')));return;}
  suggestions.hidden=false;
  suggestions.replaceChildren(...list.map((g,i)=>{
   const li=el('li',''),opt=el('button','community-suggest-option',`${g.group}  ·  ${t('explore.suggestOptionCount',{count:g.count??0})}`);
   li.id=`community-suggest-option-${i}`;opt.type='button';opt.setAttribute('role','option');opt.setAttribute('aria-selected','false');
   opt.onclick=()=>{clearTimeout(searchTimer);query.value=g.group;searchClear.hidden=false;hideSuggest();void load(false);query.focus();};
   li.append(opt);return li;
  }));
 };
 const updateSuggest=()=>{
  const q=query.value.trim();
  if(!q){hideSuggest();return;}
  renderSuggest(matchGroups(groupIndex(),q,{limit:5}));
 };
 const suggestMove=delta=>{
  const opts=[...suggestions.querySelectorAll('[role=option]')];
  if(!opts.length)return;
  suggestActive=(suggestActive+delta+opts.length)%opts.length;
  opts.forEach((opt,i)=>opt.setAttribute('aria-selected',String(i===suggestActive)));
  query.setAttribute('aria-activedescendant',`community-suggest-option-${suggestActive}`);
 };
 let searchTimer=null;
 const scheduleSearch=()=>{
  clearTimeout(searchTimer);
  searchClear.hidden=!query.value;
  searchTimer=setTimeout(()=>{load(false);},320);
 };
 searchClear.hidden=!query.value;
 searchClear.onclick=()=>{clearTimeout(searchTimer);query.value='';hideSuggest();searchClear.hidden=true;load(false);query.focus();};
 query.addEventListener('input',()=>{updateSuggest();scheduleSearch();});
 query.addEventListener('focus',()=>{if(peopleShown)void readBaseGroups();});
 query.addEventListener('keydown',event=>{
  if(suggestions.hidden)return;
  if(event.key==='ArrowDown'){event.preventDefault();suggestMove(1);}
  if(event.key==='ArrowUp'){event.preventDefault();suggestMove(-1);}
  if(event.key==='Enter'&&suggestActive>=0){event.preventDefault();suggestions.querySelectorAll('[role=option]')[suggestActive]?.click();}
 });
 query.setAttribute('role','combobox');query.setAttribute('aria-autocomplete','list');
 query.setAttribute('aria-controls',suggestions.id);query.setAttribute('aria-expanded','false');
 form.append(suggestions);
 function closeSearch({focus=true}={}){
  const wasFiltered=!!query.value.trim();
  clearTimeout(searchTimer);query.value='';searchClear.hidden=true;hideSuggest();
  form.hidden=true;searchClose.hidden=true;topRow.classList.remove('is-searching');fitTopRow();
  searchToggle.setAttribute('aria-expanded','false');
  if(wasFiltered)void load(false);
  if(focus)searchToggle.focus();
 }
 searchToggle.onclick=()=>{
  closeSort();
  form.hidden=false;searchClose.hidden=false;topRow.classList.add('is-searching');fitTopRow();
  searchToggle.setAttribute('aria-expanded','true');query.focus();
 };
 searchClose.onclick=()=>closeSearch();
 topRow.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||form.hidden)return;
  event.preventDefault();event.stopPropagation();closeSearch();
 });
 form.onsubmit=event=>{event.preventDefault();clearTimeout(searchTimer);hideSuggest();load(false);};more.onclick=()=>load(true);dialog.querySelector('[data-close="community-panel"]').onclick=()=>closeDialog(dialog);
 const favoriteButton=(className,label)=>{const button=el('button',className,label);button.type='button';return button;};
 const favorites=el('dialog','community-favorites');
 favorites.id='community-favorites';favorites.setAttribute('aria-labelledby','community-favorites-title');
 const favoritesHead=el('div','community-favorites-head'),favoritesTitle=el('h2','',t('explore.favoritesTitle'));
 favoritesTitle.id='community-favorites-title';
 const favoritesClose=favoriteButton('community-favorites-close','×');
 favoritesClose.setAttribute('aria-label',t('explore.favoritesClose'));
 favoritesHead.append(favoritesTitle,favoritesClose);
 const favoritesTabs=el('div','community-favorites-tabs');
 favoritesTabs.setAttribute('role','group');favoritesTabs.setAttribute('aria-label',t('explore.favoritesType'));
 const artistTab=favoriteButton('community-favorites-tab',t('explore.favoriteArtists')),treeFavTab=favoriteButton('community-favorites-tab',t('explore.favoriteTrees'));
 favoritesTabs.append(artistTab,treeFavTab);
 const favoritesAdd=favoriteButton('community-favorites-add',t('explore.favoriteAdd'));
 const catalogBack=favoriteButton('community-favorites-back',t('explore.favoriteBack'));
 const catalogQuery=el('input','community-favorites-query');
 catalogQuery.type='search';catalogQuery.placeholder=t('explore.favoriteSearch');catalogQuery.setAttribute('aria-label',t('explore.favoriteSearch'));
 const favoritesList=el('div','community-favorites-list'),catalogTools=el('div','community-favorites-catalog');
 catalogTools.append(catalogBack,catalogQuery);
 favorites.append(favoritesHead,favoritesTabs,catalogTools,favoritesList);
 dialog.append(favorites);
 let favoriteView='artists',favoritesFromMoments=false,favoritesRequest=0,catalogRequest;
 function selectTreeArtist(name){
  selectedArtist=tagKey(selectedArtist)===tagKey(name)?'':name;
  favoritesToggle.textContent=selectedArtist?'★':'☆';
  favoritesToggle.classList.toggle('is-filtered',!!selectedArtist);
  favoritesToggle.title=selectedArtist;
  void load(false);
 }
 function saveArtist(name,button){
  const key=tagKey(name),saved=myArtists.some(value=>tagKey(value)===key);
  myArtists=saved?myArtists.filter(value=>tagKey(value)!==key):[...myArtists,name];
  try{localStorage.setItem(MY_ARTISTS_KEY,JSON.stringify(myArtists));}catch{}
  if(saved&&key===tagKey(selectedArtist))selectTreeArtist(name);
  moments?.favoriteArtistsChanged(name,saved);
  button.textContent=saved?'☆':'★';button.setAttribute('aria-pressed',String(!saved));
 }
 function paintCatalog(){
  const q=catalogQuery.value.trim(),pool=artistCatalog||[];
  const matches=q?matchGroups(pool,q,{limit:pool.length}):pool;
  favoritesList.replaceChildren();
  if(!matches.length)favoritesList.append(el('p','community-muted',t('explore.favoriteNoMatch')));
  for(const section of sectionGroups(matches)){
   favoritesList.append(el('h3','community-favorites-section',section.label));
   for(const {group} of section.items){
    const row=el('div','community-favorites-artist'),star=favoriteButton('community-favorites-star',myArtists.some(name=>tagKey(name)===tagKey(group))?'★':'☆');
    star.setAttribute('aria-label',t('explore.favoriteArtistAria', {artist:group}));star.setAttribute('aria-pressed',String(star.textContent==='★'));
    star.onclick=()=>saveArtist(group,star);
    row.append(el('span','',group),star);favoritesList.append(row);
   }
  }
 }
 async function showCatalog(request){
  if(!artistCatalog){
   favoritesList.append(el('p','community-muted',t('explore.favoriteArtistsLoading')));
   const pending=catalogRequest??=api.discover({limit:1});
   const answer=await pending;
   if(catalogRequest===pending)catalogRequest=null;
   if(answer.ok)artistCatalog=groupIndex(answer.groupsAll||[],answer.groups||[]);
   if(request!==favoritesRequest)return;
   if(!answer.ok){favoritesList.replaceChildren(el('p','community-muted',t('explore.favoriteArtistsFailed')));return;}
  }
  paintCatalog();
 }
 async function showFavoriteTrees(request){
  const status=el('p','community-muted');status.setAttribute('role','status');favoritesList.append(status);
  if(!isMember()){
   status.textContent=t('explore.favoriteLoginHint');
   const login=favoriteButton('community-favorites-choice',t('common.login'));
   login.onclick=()=>{closeDialog(favorites);if(requireLogin)requireLogin();else memberLogin?.();};
   favoritesList.append(login);return;
  }
  status.textContent=t('explore.favoriteTreesLoading');
  const answer=await api.myFavorites();
  if(request!==favoritesRequest)return;
  if(!answer.ok){status.textContent=t('explore.favoriteTreesFailed');return;}
  const ids=Array.isArray(answer.shareIds)?answer.shareIds:[];
  const more=favoriteButton('community-favorites-choice',t('explore.favoriteMore'));
  more.setAttribute('data-assist-open','more');
  let offset=0,shown=0,failed=false;
  async function appendTrees(){
   more.disabled=true;
   do{
    const batch=ids.slice(offset,offset+12);
    offset+=batch.length;
    const results=await Promise.all(batch.map(id=>api.publicShare(id)));
    if(request!==favoritesRequest)return;
    results.forEach((result,index)=>{
     if(!result.ok){failed||=result.status!==404&&result.status!==410;return;}
     if(!result.tree)return;
     const choice=favoriteButton('community-favorites-choice',displayTreeTitle(result.tree.title));
     choice.onclick=()=>{closeDialog(favorites);onOpenShare?.({shareId:batch[index],view:result.share?.view});};
     favoritesList.insertBefore(choice,more);shown++;
    });
   }while(!shown&&offset<ids.length);
   status.textContent=failed?t('explore.favoritePartial'):shown?'':t('explore.favoriteNoTrees');
   status.hidden=!status.textContent;
   more.hidden=offset>=ids.length;more.disabled=false;
  }
  more.hidden=true;more.onclick=()=>void appendTrees();favoritesList.append(more);
  await appendTrees();
 }
 function showFavorites(view){
  favoriteView=view;
  const request=++favoritesRequest;
  favoritesTitle.textContent=view==='catalog'?t('explore.favoriteAddTitle'):t('explore.favoritesTitle');
  favoritesTabs.hidden=view==='catalog'||favoritesFromMoments;
  artistTab.setAttribute('aria-pressed',String(view==='artists'));
  treeFavTab.setAttribute('aria-pressed',String(view==='trees'));
  catalogTools.hidden=view!=='catalog';
  favoritesList.replaceChildren();
  if(view==='trees'){void showFavoriteTrees(request);return;}
  if(view==='catalog'){catalogQuery.value='';void showCatalog(request);catalogQuery.focus();return;}
  if(!myArtists.length)favoritesList.append(el('p','community-muted',t('explore.favoriteNoArtists')));
  for(const name of myArtists){
   const choice=favoriteButton('community-favorites-choice',name);
   const selected=favoritesFromMoments?moments?.isArtistSelected(name):tagKey(name)===tagKey(selectedArtist);
   choice.setAttribute('aria-pressed',String(selected));
   choice.onclick=()=>{
    if(favoritesFromMoments)moments?.selectFavoriteArtist(name);
    else selectTreeArtist(name);
    closeDialog(favorites);
   };
   favoritesList.append(choice);
  }
  favoritesList.append(favoritesAdd);
 }
 function openFavorites({catalog=false,fromMoments=false}={}){
  if(favorites.open)return;
  favoritesFromMoments=fromMoments;
  openDialog(favorites);
  favoritesToggle.setAttribute('aria-expanded','true');
  showFavorites(catalog?'catalog':'artists');
  if(!catalog)favoritesClose.focus();
 }
 favoritesToggle.onclick=()=>openFavorites();
 favoritesClose.onclick=()=>closeDialog(favorites);
 favoritesAdd.onclick=()=>showFavorites('catalog');
 catalogBack.onclick=()=>{showFavorites('artists');favoritesAdd.focus();};
 catalogQuery.oninput=()=>{if(artistCatalog&&favoriteView==='catalog')paintCatalog();};
 artistTab.onclick=()=>showFavorites('artists');
 treeFavTab.onclick=()=>showFavorites('trees');
 favorites.addEventListener('cancel',event=>{event.preventDefault();closeDialog(favorites);});
 favorites.addEventListener('click',event=>{
  if(event.target!==favorites)return;
  const rect=favorites.getBoundingClientRect();
  if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)closeDialog(favorites);
 });
 favorites.addEventListener('close',()=>{
  if(favorites.open)return;
  favoritesRequest++;
   favoritesToggle.setAttribute('aria-expanded','false');
  if(favoritesFromMoments)moments?.focusScope();else favoritesToggle.focus();
 });
 // #792 ⑤: 서버가 3표 미만을 빼고 내리므로 화면도 같은 규칙으로 거른다.
 const popular=el('section','community-stages');popular.id='community-popular-stages';popular.setAttribute('aria-label',POPULAR_STAGE_TITLE);
 const popularList=el('div','community-stage-list');
 popular.append(el('h3','community-stages-title',POPULAR_STAGE_TITLE),popularList);
 if(treePanel)treePanel.querySelector('.community-results')?.before(popular);
 else feedback?.before(popular);
 const skeleton=el('div','community-stages-skeleton');skeleton.setAttribute('aria-hidden','true');
 const renderPopularStages=rows=>{
  if(treeFollowing){popular.hidden=true;return;}
  const shown=(Array.isArray(rows)?rows:[]).filter(stage=>stage&&stage.stageId&&publicStageCount(stage.weeklyVoters)!==null);
  popularList.replaceChildren();
  // 빈 응답이면 뼈대와 제목을 통째로 접어 빈칸을 남기지 않는다.
  if(!shown.length){popular.hidden=true;popularList.replaceChildren();return;}
  popular.hidden=false;
  for(const stage of shown){
   const row=el('span','community-stage');row.dataset.stageId=stage.stageId;
   row.append(el('span','community-stage-title',stageMomentTitle(stage)),el('span','community-stage-count',t('explore.popularWeekCount',{count:publicStageCount(stage.weeklyVoters)})));
   popularList.append(row);
  }
 };
 function startPopularStages(){
  if(treeFollowing){popular.hidden=true;return null;}
  // 인기 무대 요청은 카드와 동시에 시작한다. 두 응답은 보통 비슷하게 온다(운영 측정 중앙값 각각 약 0.8초, #1343).
  // 카드 응답이 온 뒤 300ms 안에 무대가 오면 함께 그리고, 그보다 늦은 결과는 카드 위치를 밀지 않도록 버린다.
  // 카드보다 먼저 온 무대 결과는 바로 그린다(카드가 아직 없으니 밀림이 없다).
  // 300ms 안에 무대가 오지 않으면 뼈대 줄을 먼저 접어 둔다(불러오는 중 안내가 늦게 크게 밀리지 않게).
  const stage={done:false,late:false};
  const early=setTimeout(()=>{if(!stage.done)renderPopularStages([]);},300);
  const request=Promise.resolve().then(()=>api.popularStages()).catch(()=>null).then(answer=>{
   if(stage.late)return;
   stage.done=true;clearTimeout(early);renderPopularStages(answer?.ok?answer.items:[]);
  });
  return async()=>{
   if(stage.done)return;
   let timer;
   await Promise.race([request,new Promise(resolve=>{timer=setTimeout(resolve,300);})]);
   clearTimeout(timer);
   if(!stage.done){stage.late=true;clearTimeout(early);renderPopularStages([]);}
  };
 }
 communityFollows?.onChange(kind=>{
  followHandles=null;followAsk++;
  const next=canFollow()&&(followHash()||currentTab==='moments'&&treeFollowing)&&!ownerHandle;
  const changed=treeFollowing!==next;
  treeFollowing=next;
  paintTreeScope();
  if(!(changed||kind==='follow'&&treeFollowing)){
   if(dialog.open&&currentTab==='trees'&&peopleShown&&canFollow()&&!treeFollowing)void readFollowHandles();else paintPeopleTop();
  }
  if(changed||kind==='follow'&&treeFollowing){
   treesLoaded=false;
   if(dialog.open&&currentTab==='trees')void load(false,startPopularStages());
  }
 });
 popularList.append(skeleton); // 불러오는 동안만 자리를 고정하는 뼈대
 button.onclick=openPanel;
 button.hidden=false;
 // 직접 들어온 주소와 연결 전에 접기 메뉴에서 고른 주소를 같은 길로 연다.
 if(/^#explore(?:\/moments)?(?:\?|$)/.test(hashNow())){const scope=momentsHash();applyMomentsAddress(scope);openPanel();}
}
