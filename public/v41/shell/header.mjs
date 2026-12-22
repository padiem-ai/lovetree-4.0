import { mountStageInsets } from './stage-insets.mjs';
import { t, onLangChange } from '../i18n/index.mjs';
import {memberPrefs} from '../member-session.mjs';
// 셸의 헤더 상태·탭·트리 선택·계정 메뉴 (#231 1-B ②-2).
// 2026-11-08 리팩터링: 동작·겉모습 변경 0. shell.mjs에서 조건·조회 방식·인자 형태를 바꾸지 않고 그대로 옮겼다.
// 셸은 자기 상태(member·model·source·current)를 읽기 함수로 넘기고, 이 파일은 헤더만 만진다.
import {hasPendingDraft} from '../sync-controller.mjs';
import {accountPresentation,treePickerText,treePickerVisible,treePickerAriaLabel,treeViewsVisible,writeMenuLabel,headerPartsFor,bookDisplayVisible,shelfViewVisible,readTheme} from '../header-state.mjs';
import {memberLoginUrl} from '../member-entry.mjs';
import {normalizeAccentColor} from '../domain.mjs';
import {displayTreeTitle} from '../tree-name.mjs';
import {settleHeaderAuth} from './header-initial.mjs';
import {syncTopMenuCurrent} from './topmenu-current.mjs';
import {personHash,isPersonVisitHash} from '../person-route.mjs';
import {isPublicSelectionRoute} from '../selection-location.mjs';
import {isVisitMode} from '../visit-mode.mjs';
import {paintVisitMood,playVisitDoor,visitReturnHash} from '../visit-mood.mjs';
import {readTry} from '../try-flags.mjs';
import {lazyPanelStyle} from './lazy-panel.mjs';
import {lastShelfTreeId} from './message-frames.mjs';

export function createHeader(deps) {
  const {$} = deps;
  const loadAccountMenuStyle=lazyPanelStyle($('lt-account-menu-style-source'));
  let accountMenuOpening;
  const getMember = deps.getMember;
  const getModel = deps.getModel;
  const getSource = deps.getSource;
  const getCurrent = deps.getCurrent;
  const accountApi = deps.accountApi;
  const delegate = deps.delegate || {};
  const navBar = deps.navBar;
  const narrowNav = () => matchMedia('(max-width:780px)').matches;
  const syncStageInsets = mountStageInsets(document.getElementById?.('stage'));
  // #2977: 계정 메뉴는 머리줄(z-index:5) 밖 문서 바로 아래에 두어 도우미 판(z-index:8·60) 위에 뜨게 한다.
  ensureAccountPopoverPortal($('account-popover'));
  let accountEmail = '';
  // #2542: 등급 배지·일지 줄은 서버가 준 값만 쓴다(tier·aiCustomer).
  let accountTier = '';
  let accountAiCustomer = false;
  let publicOwner=null;
  let publicFollowButton,publicFollowNotice;

function paintPublicFollow(){
  const follows=deps.communityFollows;
  if(!follows||!publicFollowButton)return;
  // #3001: 봇(aiTester)은 공개 트리가 없어도 팔로우 단추를 둔다.
  if(!publicFollowButton.isConnected||!(publicOwner?.treeCount>0||publicOwner?.aiTester===true)){follows.detach(publicFollowButton);return;}
  follows.bind(publicFollowButton,publicOwner.handle,{
    treeCount:publicOwner.treeCount,label:t('person.follow'),followingLabel:t('person.following'),
    confirmUnfollow:true,notice:publicFollowNotice,allowNoTrees:publicOwner.aiTester===true
  });
}
  // #465 4: 동그라미 깜빡임 — 계정 정보를 불러오는 동안 '나'였다가 글자로 바뀐다.
  // 저장본(#408)의 표시 이름과 직전에 그린 글자(localStorage 한 글자, 로그아웃 때 지움)로 먼저 그린다.
  // #2001: 직전 글자는 계정에 묶어 둔다(lt41.avatarLetterOf = 계정 식별자) — 같은 기기에 다른 계정이 들어왔을 때 지난 계정의 글자가
  // '나' 대신 보이지 않게 한다. 계정을 모르거나 다르면 쓰지 않는다.
  const lastLetter = (subject) => { try { return subject && localStorage.getItem('lt41.avatarLetterOf') === subject ? (localStorage.getItem('lt41.avatarLetter') || '') : ''; } catch { return ''; } };
  const rememberLetter = (letter, subject) => { try { if (letter && letter !== '나' && subject) { localStorage.setItem('lt41.avatarLetter', letter); localStorage.setItem('lt41.avatarLetterOf', subject); } else { localStorage.removeItem('lt41.avatarLetter'); localStorage.removeItem('lt41.avatarLetterOf'); } } catch { /* 저장소 접근 불가 */ } };

function renderHeaderLayout({publicReading,tree}) {
  const root=document.body;
  root.classList.toggle('lt-header-visitor',publicReading);
  const browse=$('community-menu');
  if(browse) { browse.hidden=false; browse.removeAttribute?.('aria-hidden'); }
  let label=document.getElementById?.('lt-visitor-caption');
  if(!label && typeof document.createElement==='function' && document.querySelector?.('.app-header')) {
    label=document.createElement('div');
    label.id='lt-visitor-caption';
    label.setAttribute('role','status');
    document.querySelector('.app-header')?.after(label);
  }
  if(!label)return;
  const publicTree=tree||window.LT41?.tree;
  // #1765: 둘러보기는 감상 화면이 아니다 — 화면 위에 겹쳐 열려도 '감상 중' 안내 줄을 남기지 않는다.
  // #1443: 개인 페이지도 감상 화면이 아니다 — 같은 규칙으로 안내 줄을 접는다.
  const onCommunityScreen=!!document.body.classList?.contains?.('community-screen')||!!document.body.classList?.contains?.('person-screen');
  label.hidden=!publicReading||!publicTree||onCommunityScreen;
  if(!publicReading)root.removeAttribute?.('data-public-ai-tester');
  if(publicReading&&publicTree) {
    // #1513: 공개 응답에 허용된 제목과 명예회원 표시만 사용한다.
    const name=String(publicTree.title||t('person.treeUntitled')).trim();
    const aiTester=!!root.hasAttribute?.('data-public-ai-tester');
    const intro=aiTester?t('shell.visitIntroAi'):t('shell.visitIntroPublic');
    // #2015: 방문 문패는 기본, 전환 효과와 테두리는 선택 사항이다.
    const plate=isVisitMode();
    label.classList.toggle('has-owner',!!publicOwner);
    label.classList.toggle('lt-visit-plate',plate);
    label.setAttribute('role',plate?'region':'status');
    if(plate)label.setAttribute('aria-label',t('shell.visitPlateAria'));else label.removeAttribute('aria-label');
    if(plate){
      // #2015: 공개 표지와 이름을 한 문패에 담는다.
      const cover=document.createElement('span');
      cover.className='lt-plate-cover';cover.setAttribute('aria-hidden','true');
      cover.textContent=Array.from(name)[0]||'';
      const thumb=String(window.LT41?.visitShelf?.find?.(item=>item?.shareId===publicTree.id)?.cover?.thumbnailUrl||'');
      if(/^https:\/\//.test(thumb)){
        const img=document.createElement('img');img.alt='';img.decoding='async';img.referrerPolicy='no-referrer';
        img.onerror=()=>img.remove();img.src=thumb;cover.append(img);
      }
      const words=document.createElement('span');
      words.className='lt-plate-words';
      const detail=document.createElement('span');detail.className='lt-plate-details';
      const strong=document.createElement('strong');strong.className='lt-plate-name';strong.textContent=name;
      const count=document.createElement('small');
      // #2130: 'AI 명예회원'이 눌리는 낱말이고, 누르거나 초점을 주면 뜻을 한 줄로 보인다(title 속성만 쓰지 않는다).
      let meaning=null;
      if(aiTester){
       const ai=document.createElement('button');
       ai.type='button';ai.className='lt-plate-ai';ai.textContent=t('shell.visitAiMember');
       ai.setAttribute('aria-expanded','false');ai.setAttribute('aria-controls','lt-plate-ai-meaning');
       meaning=document.createElement('span');
       meaning.id='lt-plate-ai-meaning';meaning.className='lt-plate-ai-meaning';meaning.hidden=true;
       meaning.textContent=t('explore.aiTesterMeaning');
       const show=()=>{meaning.hidden=false;ai.setAttribute('aria-expanded','true');};
       const hide=()=>{meaning.hidden=true;ai.setAttribute('aria-expanded','false');};
       ai.addEventListener('click',event=>{event.stopPropagation();show();});
       ai.addEventListener('focus',show);
       ai.addEventListener('blur',hide);
       const momentCount=Array.isArray(publicTree.moments)?publicTree.moments.length:0;
       count.append(ai,document.createTextNode(' · '+t('shell.visitingMoments',{count:momentCount})));
      }else{
       const momentCount=Array.isArray(publicTree.moments)?publicTree.moments.length:0;
       count.textContent=t('shell.visitingMoments',{count:momentCount});
      }
      detail.append(strong,count);words.append(cover,detail);
      label.replaceChildren(words);if(meaning)label.append(meaning);
    }else{
      const title=document.createElement('span');
      title.textContent=t('shell.visitViewingTitle',{intro,name});
      label.replaceChildren(title);
    }
    if(publicOwner){
      const row=document.createElement('div');
      row.className='visitor-owner';
      const summary=document.createElement('span');
      const {handle,treeCount,followerCount}=publicOwner;
      summary.className='visitor-owner-summary';
      // #1443: @아이디는 그 사람의 개인 페이지로 간다.
      const ownerLink=document.createElement('a');
      ownerLink.className='visitor-owner-handle';
      ownerLink.href=personHash(handle);
      ownerLink.textContent='@'+handle;
      // #3001: 공개 트리에서도 팔로워 수를 보여 준다.
      const parts=[ownerLink];
      if(followerCount!==undefined)parts.push(t('shell.ownerFollowerCount',{count:followerCount}));
      if(treeCount!==undefined)parts.push(t('shell.ownerPublicTreeCount',{count:treeCount}));
      summary.replaceChildren(...parts);
      row.append(summary);
      if(deps.communityFollows&&(treeCount>0||publicOwner.aiTester===true)){
        if(!publicFollowButton){
          publicFollowButton=document.createElement('button');
          publicFollowButton.type='button';
          publicFollowButton.className='visitor-owner-follow';
          publicFollowButton.hidden=true;
          publicFollowNotice=document.createElement('span');
          publicFollowNotice.className='visitor-follow-notice';
        }
        row.append(publicFollowButton);
      }
      if(treeCount>1){
        const link=document.createElement('a');
        link.className='visitor-owner-link';
        // #2504: '이 사람의 다른 트리'는 그 사람의 사람 페이지(#u/<아이디>)로 간다(둘러보기 주인 걸러보기가 아니다).
        link.href=personHash(handle);
        link.textContent=t('shell.otherPublicTrees');
        row.append(link);
      }else if(treeCount===1){
        const note=document.createElement('span');
        note.className='visitor-owner-note';
        note.textContent=t('shell.singlePublicTreeNote');
        row.append(note);
      }
      label.append(row);
      if(publicFollowButton?.isConnected)label.append(publicFollowNotice);
    }
    // #2271: 방문 머리줄의 '순간으로 보기' — 그 트리의 순간만 순간 보기로 연다(#explore/moments?scope=tree&share=).
    // 기존 순간 보기 길(주소 파라미터·applyScope)을 그대로 쓴다. 단추는 방문 줄의 단추 모양(44px)을 따른다.
    {
      const moments=document.createElement('a');
      moments.className='lt-visitor-moments';
      moments.dataset.i18nAria='shell.visitMomentsAria';
      moments.setAttribute('aria-label',t(moments.dataset.i18nAria));
      for(const key of ['shell.visitMoments','shell.visitMomentsShort']){
        const text=document.createElement('span');
        text.dataset.i18n=key;
        text.textContent=t(key);
        moments.append(text);
      }
      const shareId=String(window.LT41?.activeShareId||publicTree.id||'').trim();
      moments.href=shareId?('#explore/moments?scope=tree&share='+encodeURIComponent(shareId)):'#explore/moments';
      label.append(moments);
    }
    // #1929: 공유 주소로 연 감상 화면(#share)에도 방문 화면(#visit)과 같은 단추를 같은 자리에 둔다.
    // #2347: '댓글·반응' 하나를 공감 칩과 댓글 칩 둘로 나눈다 — 공감은 바로 켜고 끄고, 댓글은 지금 창을 연다.
    // 수는 방문 응답의 stats를 셸이 보관한 값에서 읽는다(LT41.visitStats). 없으면 숫자 없이 아이콘만 보인다.
    if(window.LT41?.visitReadOnly||window.LT41?.source==='share'){
      const visitStats=window.LT41?.visitStats||window.LT41_VISIT_STATS||{};
      const heartCount=Number(visitStats.hearts||0);
      const commentCount=Number(visitStats.comments||0);
      const hearted=visitStats.hearted===true;
      const heart=document.createElement('button');
      heart.type='button';
      heart.className='lt-visitor-heart';
      heart.id='lt-visitor-heart';
      heart.dataset.ltVisitorHeart='1';
      heart.setAttribute('aria-pressed',String(hearted));
      heart.setAttribute('aria-label',t('shell.visitHeartAria',{count:Number.isFinite(heartCount)?heartCount:0})+(hearted?' · '+t('explore.iHearted'):''));
      heart.textContent=(hearted?'♥':'♡')+(heartCount>0?' '+heartCount:'');
      heart.onclick=()=>{
        const shareId=String(window.LT41?.activeShareId||window.LT41?.shareId||publicTree.id||'').trim();
        if(!shareId)return;
        document.dispatchEvent(new CustomEvent('lt41-visit-heart',{detail:{shareId}}));
      };
      const social=document.createElement('button');
      social.type='button';
      // #1929: 옛 '.community-link' 색(강제 지정, 어두운 판 전용)이 정원 판에서 글자를 거의 안 보이게(대비 1.5:1) 했다 —
      // 이 단추는 줄 안 글자색(#lt-visitor-caption>button)을 그대로 쓴다. id 는 창을 닫을 때 초점을 돌려줄 기준이다.
      social.className='lt-visitor-social';
      social.id='lt-visitor-social';
      social.textContent=t('shell.visitComments')+(commentCount>0?' '+commentCount:'');
      social.setAttribute('aria-label',t('explore.openCommentsAria',{count:Number.isFinite(commentCount)?commentCount:0}));
      social.setAttribute('aria-haspopup','dialog');
      social.onclick=()=>document.dispatchEvent(new Event('lt41-visit-community'));
      // #2347: 두 칩을 한 묶음으로 나란히 둔다 — 문패 그리드의 어느 열에도 겹쳐 들어가지 않는다.
      const chips=document.createElement('span');
      chips.className='lt-visitor-chips';
      chips.append(heart,social);
      label.append(chips);
    }
    if(plate){
      // #2015: 나가기 — 들어오기 전 화면(없으면 둘러보기)으로. 뒤로 빠지는 전환과 함께 곧바로 옮긴다.
      const exit=document.createElement('a');
      exit.className='lt-visit-exit';exit.textContent=t('shell.visitExit');exit.setAttribute('aria-label',t('shell.visitExitAria'));exit.href=visitReturnHash();
      if(root.classList.contains('owner-visit-screen'))exit.id='owner-visit-exit';
      exit.onclick=event=>{if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();if(!document.dispatchEvent(new Event('lt41-owner-visit-exit',{cancelable:true})))return;playVisitDoor('exit');location.hash=visitReturnHash();};
      label.append(exit);
    }
  }else{
    label.classList.remove('has-owner');
    label.classList.remove('lt-visit-plate');
    label.textContent='';
  }
  // #2015: 방문 중에는 가장자리를 방문한 트리의 표지 색으로 물들인다(둘러보기·개인 페이지에서는 끈다). 스위치가 꺼져 있으면 아무 일도 하지 않는다.
  paintVisitMood({active:!!publicReading&&!!publicTree&&isVisitMode()&&!onCommunityScreen,tree:publicTree,shelf:window.LT41?.visitShelf});
  paintPublicFollow();
}

function setPublicOwner(owner){
  if(publicFollowNotice&&owner?.handle!==publicOwner?.handle)publicFollowNotice.textContent='';
  publicOwner=owner;
  // 감상 화면의 댓글 판이 주인 댓글에 같은 @아이디를 잇도록 남긴다(이미 머리에 보이는 공개 아이디).
  if(owner?.handle)document.body.dataset.ltPublicOwner=owner.handle;else delete document.body.dataset.ltPublicOwner;
  if(getSource()==='share'){
    renderHeaderLayout({publicReading:true});
    syncStageInsets();
  }
}

function flowNavigation(){
  deps.communityFollows?.refreshViewer();
  const owned=!!getMember()?.snapshot().owned;
  const reading=!!window.LT41&&['track61-tree.html','track59-sketchbook.html','track58-pinboard.html','track56-network.html'].includes(getCurrent());
  const publicReading=getSource()==='share';
  document.body.classList.toggle('share-visitor',publicReading);
  // 대표 결정(2026-11-23) + #1236: 서재·책·보드·지도 화면 탭은 로그인 여부·트리 개수와
  // 무관하게 보인다. #213의 권한별 숨김은 트리 선택·쓰기·공유에만 적용한다.
  // 방문자는 서재만 따로 숨기고 책·보드·지도 탭을 그대로 쓴다.
  const parts=headerPartsFor({owned,treeCount:getModel()?.trees?.length||0,publicReading});
  const showTreeViews=treeViewsVisible({owned,phase:getMember()?.snapshot().phase,publicReading});
  $('tree-views').hidden=!showTreeViews;
  for(const b of $('tree-views').querySelectorAll('button[data-view]')){
    // #1802: 공개 감상에서도 서재까지 여섯 탭을 같은 자리에 보인다(방문자에게 숨기지 않는다).
    b.classList.remove('visitor-hidden');
    b.hidden=false;
    b.inert=false;
    b.removeAttribute('aria-hidden');
    b.disabled=false;b.title='';
  }
  // #2608: 묶음 이름은 화면 언어를 따른다(사전이 없으면 지금의 한국어 이름).
  const treeViewsLabel = t('shell.treeViewsAria');
  $('tree-views').setAttribute('aria-label', treeViewsLabel && treeViewsLabel !== 'shell.treeViewsAria' ? treeViewsLabel : '이 트리 보기');
  // #1094: 보기 방식(책/목록) 전환 묶음은 책 화면에서만, #1093 서재 진열 묶음은 서재 화면에서만 보인다.
  // #1092 후속: 둘러보기는 서재 위에 뜨는 화면이라 현재 화면 값이 서재로 남는다 — 둘러보기 화면에서는 둘 다 접는다.
  const entryScreen={'track32-bookshelf.html':'shelf','track59-sketchbook.html':'book','track58-pinboard.html':'board'}[getCurrent()]||'';
  const entryRoot=document.documentElement;
  if(entryRoot?.dataset&&entryScreen)entryRoot.dataset.ltShellEntry=entryScreen;
  // #1231: 깊은 주소의 첫 그림 배치를 인증 확인 중 지우지 않는다. 지우면 서재·책 머리줄이 뒤늦게 40px 커져 CLS가 생긴다.
  else if(entryRoot?.dataset && entryRoot.dataset.ltAuthPhase!=='pending')delete entryRoot.dataset.ltShellEntry;
  const onCommunity=document.body.classList.contains('community-screen');
  const onShelf=getCurrent()==='track32-bookshelf.html';
  // #1093: 서재 진열 토글만 390에서 화면 안 도구 줄로 옮긴다 — #1121 책 보기 토글의 자리·보임은 그대로다.
  const inlineShelfToggle=typeof globalThis.matchMedia==='function' && globalThis.matchMedia('(max-width:520px)').matches;
  const bookToggle=$('book-display-toggle');
  if(bookToggle)bookToggle.hidden=!bookDisplayVisible({current:getCurrent()})||onCommunity;bookToggle?.removeAttribute?.('data-lt-pending');
  const shelfToggle=$('shelf-view-toggle');
  if(shelfToggle)shelfToggle.hidden=!shelfViewVisible({current:getCurrent()})||onCommunity||inlineShelfToggle;shelfToggle?.removeAttribute?.('data-lt-pending');
  // #1447: 머리줄 상태별 표시는 renderHeaderLayout 한 곳에서 그린다. 감춘 항목은 자리를 남기지 않는다.
  renderHeaderLayout({publicReading,tree:getModel()?.trees?.find(t=>t.id===window.LT41?.tree?.id)});
  // 트리 선택은 뒤쪽 탭 묶음 바로 앞에 있고, 로그인 상태에서만 "트리: <이름> ▾"로 보여 준다.
  // 2026-11-18 13:49 대표 결정: 트리 선택은 모든 페이지에서 똑같이 보인다(서재 포함).
  // 로그아웃이면 "트리 고르기", 브라우저에만 남은 미저장 기록이 있으면 "저장 안 된 기록"이다.
  const pendingDraft=hasPendingDraft(sessionStorage,getMember()?.snapshot().subject||null);
  // 방문자에게는 트리 고르기와 서재를 숨기고 내 화면의 책·보드·지도 탭을 재사용한다.
  const treeSlot=document.querySelector?.('.tree-slot');
  if(treeSlot){treeSlot.inert=publicReading;if(publicReading)treeSlot.setAttribute('aria-hidden','true');else treeSlot.removeAttribute('aria-hidden');}
  $('record-menu').hidden=true;
  // #1092: 둘러보기 단추는 community-panel.mjs가 표시한다. 여기서 다시 숨기면 로그인·로그아웃·방문자
  // 모두 둘러보기 탭을 잃는다 — 좁은 화면은 shell.css가 접기 메뉴로 접으므로 이곳에서는 건드리지 않는다.
  // #2910: 서재에서는 ›(다음 책)로 돌린 책의 트리를 머리줄 트리 단추가 따른다(서재 화면이 알려 준 가운데 책).
  const shelfTree=getCurrent()==='track32-bookshelf.html'?getModel()?.trees?.find(t=>t.id===lastShelfTreeId()):null;
  const pickerTree=shelfTree||window.LT41?.tree;
  const pickerState={owned,treeTitle:displayTreeTitle(pickerTree?.title||''),pendingDraft,treeCount:getModel()?.trees?.length||0};
  $('source-label').textContent=treePickerVisible(pickerState);
  $('record-menu').setAttribute('aria-label',treePickerAriaLabel(pickerState));
  // #601: 칸 폭이 고정되어 있으므로(11em) 긴 이름은 말줄임 — 마우스 올림·초점에 전체 이름을 보여 준다.
  $('record-menu').title=owned?(pickerTree?`트리: ${displayTreeTitle(pickerTree.title||'')} — 다른 트리를 고릅니다.`:'열어볼 트리를 고릅니다.'):(pendingDraft?'로그인하면 저장하지 못한 기록을 복원합니다.':'로그인하면 내 트리를 고를 수 있습니다.');
  // #942를 바꾼 #1487 결정(2026-11-27): 첫 화면에서도 내 서버 기록이면 순간이 없어도(트리 0개 포함) 머리줄·모바일 추가를 보인다.
  // 로그인했어도 예시를 보는 중이면 첫 화면 추가는 숨긴다(예시에는 저장하지 않는다).
  const home=getCurrent()==='src064-orbit.html';
  const ownRecords=owned&&getSource()==='server';
  const hasMoments=ownRecords&&(getModel()?.trees||[]).some(t=>t.moments?.length>0);
  document.body.classList.toggle('home-existing',home&&hasMoments);
   // #2501: 좁은 머리줄의 ✦는 손님도 누를 수 있다. 판 대신 공통 로그인 안내를 연다.
  const assistToggle=$('assist-toggle');
  if(assistToggle){
   const hash=globalThis.location?.hash||'';
   const visitAddress=isPublicSelectionRoute(hash)||isPersonVisitHash(hash);
   const visitHead=publicReading||visitAddress;
   // 첫 그림의 방문 표시를 실제 화면과 맞춘다. 같은 문서에서 홈으로 돌아올 때는 지운다.
    entryRoot?.toggleAttribute('data-lt-visit-head',visitHead);
    const on=ownRecords&&!visitHead;
    assistToggle.disabled=getSource()==='file';
    assistToggle.hidden=visitHead;
   assistToggle.toggleAttribute('data-lt-shown',on);
  }
  $('write-menu').hidden=!parts.write||publicReading||(home&&!ownRecords);$('share-menu').hidden=!parts.share||getSource()!=='server'||!window.LT41;
  // 261117 대표 결정: 좁은 화면에서는 '+ 순간 추가'를 '+'로 줄여 위 메뉴(테마 단추 포함)가 넘치지 않게 한다 —
  // 이름은 aria-label이 지킨다. 저장 안 됨('저장 안 됨')은 짧아 그대로다.
  // #3031: 781~960px 중간 너비에서도 '+' 칸(44px)으로 줄여 화면 탭·둘러보기·5 단추가 한 줄에 들어가게 한다(shell.css 같은 구간 44px).
  const narrowHeader=window.innerWidth<=960;
  const memberSnap=getMember()?.snapshot()||{};
  const memberDirty=!!memberSnap.dirty;
  const memberPhase=memberSnap.phase||'';
  // #2949: 저장 중에는 '저장 중', 실패했을 때만 '저장 안 됨'이다(대기 줄은 '저장 대기').
  if(memberPhase==='syncing'||memberPhase==='throttled'||(memberDirty&&['offline','rejected','conflict','login'].includes(memberPhase))){
   $('write-menu').textContent=memberPhase==='syncing'?t('header.savingShort')
    :memberPhase==='throttled'?t('header.unsavedPending'):t('header.unsavedShort');
  }else if(!memberDirty){
   $('write-menu').textContent=narrowHeader?'+':t('shell.writeAdd');
   if(narrowHeader)$('write-menu').setAttribute('aria-label',t('header.writeAddMoment'));else $('write-menu').removeAttribute('aria-label');
  }
  $('write-menu').title=getSource()==='server'?(reading?t('header.writeTitleReading'):t('header.writeTitleNew')):t('header.writeTitleGuest');
  // #458: 모바일 떠 있는 ＋ 단추는 로그인한 내 기록(서버·쓰기 가능)에서만 뜬다. 공유·예시 화면·로그아웃·읽기 전용에서는 숨긴다.
  document.body.classList.toggle('lt-fab-ok',!$('write-menu').hidden&&getSource()==='server'&&owned);
  // #1871: ＋ 단추의 자리(--lt-fab-end-space)는 단추와 따로 정한다. 첫 열기 미리보기(서버가 주인을 확인하고 내준 기록, 쓰기는 잠김)
  // 동안에는 단추를 띄우지 않지만 자리는 미리 비워, 전체 문서가 와서 단추가 뜰 때 책의 높이·이동 줄이 밀리지 않게 한다.
  document.body.classList.toggle('lt-fab-space',document.body.classList.contains('lt-fab-ok')||(getSource()==='server'&&getMember()?.snapshot()?.preview===true));
  /* 이슈 458: 화면마다 아래쪽에 이미 있는 단추·탭 높이가 다르므로 화면별로 단추를 얼마나 올릴지 셸 CSS가 쓴다. */
  document.body.dataset.fabLift={'track59-sketchbook.html':'book','track58-pinboard.html':'board','track56-network.html':'network','track61-tree.html':'tree','track32-bookshelf.html':'shelf'}[getCurrent()]||'';
  if(entryRoot?.dataset)delete entryRoot.dataset.ltHeaderPending;
  const phase=getMember()?.snapshot()?.phase;
  // #1966: 로그인이 확인된 뒤의 저장 상태(저장 중·저장 안 됨·충돌·거부·오프라인·저장 대기)도 확인이 끝난 상태다.
  // 새로 고쳐 충돌·거부 상태를 되살리면 'synced'를 거치지 않아 머리줄이 확인 중으로 남고 '저장 안 됨'이 가려졌다.
  if(phase==='login'||phase==='synced'||(owned&&phase&&phase!=='checking'))settleHeaderAuth(!!getMember()?.snapshot()?.owned);

  // #1802: 지금 화면 표시는 한 곳(topmenu-current)에서 정한다 — 둘러보기 화면이면 둘러보기 탭 하나만 켠다.
  // #1443: 개인 페이지는 둘러보기에서 이어지는 화면이라 둘러보기 탭을 지금 화면으로 켠다.
  syncTopMenuCurrent(document, {current:getCurrent(), explore:document.getElementById?.('community-panel')?.open===true||document.getElementById?.('person-page')?.open===true});
  delegate.syncTreeTips();
  revealCurrentTab();
  syncStageInsets();
}

function updateNavFade(){
 if(!navBar)return;
 const overflowing=navBar.scrollWidth-navBar.clientWidth>1;
 const atStart=navBar.scrollLeft<=1;
 const atEnd=navBar.scrollLeft>=navBar.scrollWidth-navBar.clientWidth-1;
 navBar.classList.toggle('fade-start',overflowing&&!atStart);
 navBar.classList.toggle('fade-end',overflowing&&!atEnd);
}
function revealCurrentTab(){
 if(!navBar||!narrowNav()){updateNavFade();return;}
 const active=navBar.querySelector('[aria-current="true"]')||navBar.querySelector('#record-menu');
 if(active&&active.getClientRects().length){
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  active.scrollIntoView({inline:'center',block:'nearest',behavior:reduce?'auto':'smooth'});
 }
 updateNavFade();
}
if(navBar){navBar.addEventListener('scroll',updateNavFade,{passive:true});addEventListener('resize',()=>revealCurrentTab());}
// #2977: 계정 메뉴를 머리줄 밖(포털)에 두고 화면 좌표로 배치한다 — 도우미 판이 열려 있어도 메뉴가 판 위에 뜬다.
function ensureAccountPopoverPortal(pop=$('account-popover')){
 if(!pop||typeof document==='undefined')return;
 const body=document.body;
 if(!body||typeof body.append!=='function')return;
 try{if(pop.parentElement!==body)body.append(pop);}catch{/* 가짜 문서 등에서는 그대로 둔다 */}
}
function placeAccountPopover(pop=$('account-popover')){
 if(!pop||pop.hidden)return;
 const avatar=$('account-avatar');
 const rect=typeof avatar?.getBoundingClientRect==='function'?avatar.getBoundingClientRect():null;
 if(!rect||typeof pop.style?.setProperty!=='function')return;
 const vw=Number(globalThis.innerWidth)||0;
 if(vw<=0)return;
 const phone=vw<=780;
 const width=Math.min(phone?210:232,Math.max(0,vw-16));
 const offset=phone?4:0;
 const left=Math.round(Math.max(8,Math.min(rect.right-width+offset,vw-width-8)));
 const top=Math.round(Math.max(8,rect.bottom+8));
 pop.style.setProperty('--lt-account-popover-left',left+'px');
 pop.style.setProperty('--lt-account-popover-top',top+'px');
}
if(typeof addEventListener==='function')addEventListener('resize',()=>{const pop=$('account-popover');if(pop&&!pop.hidden)placeAccountPopover(pop);});
function closeAccountMenu(){
 accountMenuOpening=undefined;
 const pop=$('account-popover');
 if(!pop||pop.hidden)return;
 pop.hidden=true;
 $('account-avatar').setAttribute('aria-expanded','false');
}
function renderAccount(){
 const visitor=getSource()==='share'?deps.getVisitorAccount?.():null;
 const owned=!!getMember()?.snapshot().owned||!!visitor;
 if(visitor?.email&&!accountEmail)accountEmail=visitor.email;
 // #368 2차: 동그라미 글자는 표시 이름 첫 글자 → 이메일 첫 글자 → 나, 색은 계정 설정 칸의 고른 색(없으면 기본색).
 const prefs=(()=>{try{return memberPrefs(getMember())||{}}catch{return {}}})();
 // #1320: 로그인 확인 중에는 '로그인' 글자를 보여 주지 않는다. 자리는 그대로 두어 옆 단추가 밀리지 않는다.
 const checking=getMember()?.snapshot()?.phase==='checking'&&getSource()!=='share'&&!visitor;
 const rootDataset=globalThis.document?.documentElement?.dataset;
 if(rootDataset){if(checking)rootDataset.ltAuthChecking='1';else delete rootDataset.ltAuthChecking;}
 const view=accountPresentation({owned,email:accountEmail,name:prefs.displayName||deps.getCachedName?.()||''});
 const accent=owned?normalizeAccentColor(prefs.accentColor):'';
 const login=$('account-entry'),avatar=$('account-avatar');
 if(view.mode==='login'){login.hidden=false;login.textContent=t('common.login');login.removeAttribute('aria-label');
 // #3073: 머리줄의 로그인 링크도 테마·화면 언어를 달고 공용 로그인으로 간다(정적 주소를 그대로 쓰지 않는다).
 try{login.href=memberLoginUrl(readTheme(globalThis.localStorage))}catch{}avatar.hidden=true;avatar.textContent='';avatar.removeAttribute('data-accent');avatar.removeAttribute('aria-label');avatar.removeAttribute('title');const init=$('account-initial');if(init){init.textContent='';init.removeAttribute('data-accent');}const mail=$('account-email');if(mail){mail.textContent='';mail.removeAttribute('title');mail.removeAttribute('aria-label');}const prof=$('settings-profile-email');if(prof){prof.textContent='';prof.hidden=true;}closeAccountMenu();rememberLetter('');}
 else{const letterOf=(()=>{try{return getMember()?.snapshot()?.subject||null}catch{return null}})();const shown=view.initial==='나'?(lastLetter(letterOf)||view.initial):view.initial;
 login.hidden=true;avatar.hidden=false;avatar.textContent=shown;avatar.setAttribute('aria-label',view.ariaLabel);avatar.title=deps.getAccountTip?.()||t('common.myAccount');avatar.dataset.accent=accent;
 const init=$('account-initial');if(init){init.textContent=shown;init.dataset.accent=accent;}
 // #2921: 화면·제목·숨은 글자에도 이메일을 쓰지 않는다 — 안전한 표시 이름은 표시 이름 또는 '내 계정'뿐이다.
 const mailEl=$('account-email');mailEl.textContent=view.label;mailEl.title=view.title;mailEl.setAttribute('aria-label',view.title);rememberLetter(shown,letterOf);}
  // #368: 설정 "프로필" 묶음도 같은 이메일 값을 쓴다(셸이 넘긴 콜백).
  paintAccountMenuLabels();
  deps.onEmailChange?.(accountEmail);}
// #2542: 계정 메뉴 이름은 ko·en 사전 키로만 그린다(묶음 이름 없이 구분선만). 등급 배지는 서버가 준 tier·admin만 쓴다.
function tierBadgeText(){
 if(accountAdmin)return t('account.tierAdmin');
 const key={free:'account.tierFree',plus:'account.tierPlus',pro:'account.tierPro',max:'account.tierMax'}[accountTier];
 return key?t(key):'';
}
function paintAccountMenuLabels(){
 const set=(id,key)=>{const el=$(id);if(el)el.textContent=t(key);};
 set('account-my-news-name','account.myReactions');
 set('account-my-news-note','account.myReactionsNote');
 set('account-menu-my-posts-name','account.myPosts');
 set('account-updates-name','account.lovetreeUpdates');
 set('account-notices','account.notices');
 set('account-guide','account.guide');
 set('account-feedback','account.sendFeedback');
 set('account-open-settings','account.settings');
 set('account-ops','account.opsCenter');
 set('account-try-label','account.tryView');
 set('account-menu-journal','account.todayJournal');
 set('account-home','account.home');
 set('account-logout','account.logout');
 const badge=$('account-tier-badge');
 if(badge){const text=tierBadgeText();badge.textContent=text;badge.hidden=!text;}
}
try{onLangChange(()=>{paintAccountMenuLabels();paintAccountTry();if(getSource()==='share')renderHeaderLayout({publicReading:true,tree:window.LT41?.tree});});}catch{}
function paintAccountTry(){
 // #2542: 시험 보기 줄은 스위치다 — 지금 상태가 손잡이와 aria-checked로 보인다(관리자 덩어리 안에서만 보인다).
 const item=$('account-try-toggle');if(!item)return;
 const on=readTry(window).length>0;
 item.setAttribute('aria-checked',on?'true':'false');
 item.classList.toggle('lt-try-on',on);
 const label=$('account-try-label');if(label)label.textContent=t('account.tryView');
}
async function openAccountMenu(via='keyboard'){
 const owned=!!getMember()?.snapshot().owned;
 if(!owned&&getSource()==='share'&&deps.getVisitorAccount?.()){
   location.hash='#my/home';return; // 실제 계정 화면에서 기존 계정 메뉴를 사용한다.
 }
 if(!owned)return;
 const pop=$('account-popover');
 if(accountMenuOpening)return; // #2175: 펼치는 동안 다시 누르는 것은 닫기가 아니라 기다림이다 — 두 번 누르면 창이 열리지 않는 일이 생겼다.
 if(!pop.hidden){closeAccountMenu();return;}
 const loadingStyle=loadAccountMenuStyle();
 if(loadingStyle){
  const hash=location.hash;
  const request={};
  accountMenuOpening=request;
  try{await loadingStyle;}
  catch{
   if(accountMenuOpening===request)closeAccountMenu();
   return;
  }
  if(accountMenuOpening!==request)return;
  accountMenuOpening=undefined;
  // #2542 보충: 휴대폰에서도 오른쪽 C 단추가 계정 메뉴를 연다(예전 좁은 화면 막기는 뺀다).
  if(location.hash!==hash||!getMember()?.snapshot().owned)return;
 }
 if($('toast'))$('toast').hidden=true;
 paintAccountTry();
 ensureAccountPopoverPortal(pop);
 pop.hidden=false;
 pop.dataset.ltOpenedBy=via;
 $('account-avatar').setAttribute('aria-expanded','true');
 placeAccountPopover(pop);
 pop.querySelector('button:not([hidden])')?.focus();
 if(!accountEmail&&!emailTried)void loadAccountEmail();
}
// #368 보완 1·2: 이메일을 메뉴를 열 때가 아니라 로그인 직후 불러와 동그라미·라벨이 처음부터 이메일을 쓰게 한다.
// 한 번 시험한 뒤에는 성공해도(이메일 없는 계정) 다시 부르지 않고, 실패했을 때만 다시 시험한다.
 let emailTried=false;
 // #2078 5번: 계정 메뉴의 '운영센터' 칸은 서버가 관리자라고 답한 계정에만 보인다(로그아웃 바로 위).
 let accountAdmin=false,adminTried=false;
  // #1917 46(대표 결정 12-03): 로그인한 모든 계정에 사용 일지 입구가 보인다 — 계정 종류로 막지 않는다.
 function applyAccountRoles(){
  const owned=!!getMember()?.snapshot().owned;
  const j=$('account-journal');if(j)j.hidden=!owned;
  // #2229: 운영 묶음(제목·상자·두 줄)은 운영자 계정에만 보인다 — 일반 메뉴와 섞지 않는다.
  const showOps=!!(owned&&accountAdmin);
  const ops=$('account-ops');if(ops)ops.hidden=!showOps;
  const opsItems=$('account-group-ops-items');if(opsItems)opsItems.hidden=!showOps;
  // #2542: 오늘 사용 일지는 페르소나(ai_customer)·관리자만 보인다.
  const journalChunk=$('account-group-journal');if(journalChunk)journalChunk.hidden=!(owned&&(accountAiCustomer||accountAdmin));
 }
async function loadAccountEmail(){emailTried=true;const answer=await accountApi.account().catch(()=>null);if(!answer?.ok){emailTried=false;return;}if(answer.email)accountEmail=answer.email;accountAdmin=answer.admin===true;accountTier=typeof answer.tier==='string'?answer.tier:'';accountAiCustomer=answer.aiCustomer===true;adminTried=true;applyAccountRoles();renderAccount();}
async function loadAccountAdmin(){adminTried=true;const answer=await accountApi.account().catch(()=>null);if(!answer?.ok){adminTried=false;return;}accountAdmin=answer.admin===true;accountTier=typeof answer.tier==='string'?answer.tier:accountTier;accountAiCustomer=answer.aiCustomer===true;applyAccountRoles();renderAccount();}
function updateAccountControls(){deps.communityFollows?.refreshViewer();paintPublicFollow();paintAccountTry();const owned=!!getMember()?.snapshot().owned||getSource()==='share'&&!!deps.getVisitorAccount?.();if(!owned){accountEmail='';emailTried=false;accountAdmin=false;adminTried=false;accountTier='';accountAiCustomer=false;}document.querySelectorAll('[data-guest-login]').forEach(x=>x.hidden=owned);$('server').hidden=!owned;$('logout').hidden=!owned;applyAccountRoles();renderAccount();if(owned&&!accountEmail&&!emailTried)void loadAccountEmail();else if(owned&&!adminTried)void loadAccountAdmin();}
 
  // 창 폭이 바뀌면 390의 토글 자리를 다시 정한다(머리줄 ↔ 화면 안 도구 줄).
  if(typeof addEventListener==='function')addEventListener('resize',()=>flowNavigation());
// #1134: 401 뒤 상단 단추만 로그인으로 바뀌고 계정 메뉴는 그대로 남아 반쯤 로그아웃되던 것을 막는다.
// authRequired()가 부르는 한 벌 — 계정 메뉴의 이메일·운영·로그아웃을 함께 로그아웃 상태로 맞춘다.
function paintAuthExpired(){
  accountEmail='';emailTried=false;
  renderAccount();
  const pop=$('account-popover');if(pop){pop.hidden=true;pop.dataset.ltOpenedBy='';}
  const avatar=$('account-avatar');if(avatar){avatar.hidden=true;avatar.setAttribute('aria-expanded','false');}
  const logout=$('logout');if(logout)logout.hidden=true;
  const menuLogout=$('account-logout');if(menuLogout)menuLogout.hidden=true;
  const ops=$('account-settings-ops');if(ops)ops.hidden=true;
  const menuOps=$('account-ops');if(menuOps)menuOps.hidden=true;
  const menuOpsItems=$('account-group-ops-items');if(menuOpsItems)menuOpsItems.hidden=true;
  const journalChunk=$('account-group-journal');if(journalChunk)journalChunk.hidden=true;
  const journal=$('account-journal');if(journal)journal.hidden=true;
  const entry=$('account-entry');if(entry){entry.hidden=false;entry.textContent=t('common.login');}
}


  return {
    flowNavigation,
    setPublicOwner,
    updateNavFade,
    revealCurrentTab,
    closeAccountMenu,
    renderAccount,
    openAccountMenu,
    loadAccountEmail,
    updateAccountControls,
    paintAuthExpired,
    currentAccountEmail: () => accountEmail
  };
}


