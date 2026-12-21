// 접기 메뉴와 트리 메뉴 연결.
import { MSG } from "../frame-messages.mjs";
import {memberPrefs} from "../member-session.mjs";
import {displayTreeTitle} from "../tree-name.mjs";
import {headerBadge, cleanupAvailable} from "../inbox-model.mjs";
import {createTreeMenu} from "./tree-menu.mjs";
import {readTry, clearTry, retryLastTry, hasTryNames} from "../try-flags.mjs";
import {normalizeTitleDisplay, normalizeAccentColor, normalizeDateStyle, normalizeStartPlace, normalizeShareView, normalizeHomeMoment, normalizeBookDisplay, normalizeShelfView, coverModeOf, normalizeCoverDesign} from "../domain.mjs";
import {thumbnailCandidates, coverFallbackAttrs, fallbackCardData, emotionToneOf, mountThumbFallback} from "../thumb-fallback.mjs";
import { t,getLang } from "../i18n/index.mjs";
import {DISPLAY_LANGS,chooseDisplayLang} from "../display-lang-choices.mjs";

const phoneMenuQuery='(max-width:780px), (max-width:1000px) and (max-height:520px) and (orientation:landscape)';
const moreTrigger='#mobile-more, .moments-menu-button';

export function createNavigationMenu(ctx){
  let moreButton, moreMenu, treePopover, treeTrigger, shellTreeMenu, escHTML, treeMomentThumb, treeCoverMarkup, renderTreeMenu, scrollTreeItemIntoView, openTreeMenu, closeTreeMenu;
  let moreOpener;
  function closeMore(restoreFocus=false){
   if(!moreMenu||moreMenu.hidden)return;
   moreMenu.classList.remove('is-open');moreMenu.hidden=true;
   moreButton.setAttribute('aria-expanded','false');
   if(restoreFocus)moreOpener?.focus();
   moreOpener=null;
  }

  function buildFoldMenu(phone){
   moreMenu.replaceChildren();
   // #1942 32번(CTO 확정): 넓은 화면의 ☰ 메뉴는 머리줄에 없는 항목만 남으므로 한 줄씩 세로로 두고 판 폭을 항목에 맞춘다(빈칸 없음).
   moreMenu.classList.toggle('lt-fold-compact',!phone);
   const {$}=ctx;
   const owned=!$('account-avatar').hidden;
   const group=(name,style='')=>{
    const section=document.createElement('div');
    section.className=`lt-fold-group ${style}`.trim();
    section.setAttribute('role','group');if(name)section.setAttribute('aria-label',name);
    moreMenu.append(section);return section;
   };
   let section=moreMenu;
   const add=(label,click,mark,tab=false)=>{
    const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.textContent=label;
    if(tab)b.classList.add('lt-menu-tab');if(mark)b.setAttribute('aria-current','true');
     b.onclick=()=>{closeMore(true);click()};section.append(b);return b;
    };
    const addCopy=(entry,click)=>{
     const item=entry.cloneNode(true);
     item.removeAttribute('id');
     item.setAttribute('role','menuitem');
     item.onclick=()=>{closeMore(true);click?.();};
     section.append(item);
     return item;
    };
    const addTryItem=()=>{
     // 눌러도 다시 불러오지 않고 보던 화면(주소·해시)은 그대로 둔다. 전체 화면은 프레임만 다시 그려 시험 스위치를 읽게 한다.
     const on=readTry(window).length>0;
     const item=add(t('account.tryView'),()=>{
      if(on){clearTry(window);}
      else{
       // #2117: 저장이 없는 새 브라우저에서는 기억한 이름이 없다 — 기본 시제품을 켠다.
       // 켤 시제품이 하나도 없으면 켜지 않은 채로 그렇다고 알린다.
       if(!hasTryNames()){(0,ctx.notify)('지금은 켤 수 있는 시험 보기가 없어요.');return;}
       retryLastTry(window);
      }
      try{window.LT41_READ_VISIT_MOOD?.();}catch{}
      (0,ctx.show)(ctx.current,false);
     });
     item.classList.add('lt-try-toggle');
     item.classList.toggle('lt-try-on',on);
     // #2542: 계정 메뉴와 같은 스위치 — 지금 상태가 손잡이와 aria-checked로 보인다.
     item.setAttribute('role','switch');
     item.setAttribute('aria-checked',on?'true':'false');
     const knob=document.createElement('span');knob.className='lt-try-switch';knob.setAttribute('aria-hidden','true');item.append(knob);
    };
    // #2542 보충: 휴대폰 이동판에서는 계정 줄·로그인을 두지 않는다(머리줄 오른쪽 단추가 맡는다). 묶음 이름 없이 구분선만 쓴다.
   section=group(phone?'':t('shell.groupMove'),'lt-fold-navigation');
   // #1802: ☰ 메뉴 안에서도 머리줄과 같은 여섯 탭 규칙을 쓴다. 둘러보기 화면이면 둘러보기 하나만 지금 화면이다.
   const explore=document.getElementById?.('community-panel')?.open===true||!!document.body?.classList?.contains?.('community-screen');
   // #380 2번: 접기 메뉴도 맨 위 메뉴와 같은 구조 — 첫 화면(로고)·둘러보기 · 서재·책·보드·지도 · 순간 추가.
   // 261117 대표 확정: 서재가 탭 줄 [서재][책][보드][지도]의 첫 자리 — 접기 메뉴도 같은 순서를 미러한다.
   // #458: 지금 보고 있는 화면 항목에 aria-current를 남긴다(메뉴를 열 때마다 다시 만들어 지금 상태를 반영한다).
   // #1942 32번: 넓은 화면에서 머리줄 탭이 실제로 보이면(창에 덮이지 않고 탭 줄 안에 보이면) ☰ 메뉴에 같은 탭을 또 두지 않는다.
   // 휴대폰, 탭 줄이 창에 덮였을 때, 탭 줄에서 밀려 안 보이는 탭은 지금처럼 메뉴에 둔다. 로고뿐인 '첫 화면'은 그대로 둔다.
   const inHeader=tab=>{
    if(phone||!tab||tab.hidden)return false;
    const r=tab.getBoundingClientRect();
    if(r.width<1||r.height<1)return false;
    const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return !!hit&&(hit===tab||tab.contains(hit));
   };
   const viewTab=file=>ctx.$('tree-views').querySelector('[data-view="'+file+'"]');
   add(t('shell.home'),()=>document.querySelector('.brand').click(),!explore&&ctx.current==='src064-orbit.html');
   if(!inHeader($('community-menu'))){
    const discoverItem=add(t('header.homeBrowse'),()=>$('community-menu').click(),explore,true);
    // #1285 11번: 390에서는 접힌 메뉴 안에서도 둘러보기를 테두리·나침반으로 구분한다.
    discoverItem.classList.add('lt-discover-item');
    const compass=ctx.$('community-menu')?.querySelector('.header-compass');
    if(compass)discoverItem.prepend(compass.cloneNode(true));
   }
   // 2026-11-23: 모바일 접기 메뉴도 머리줄 탭과 같은 동작 — 로그아웃이면 해당 빈 화면을 연다.
   // 일반 공유와 방문 서재의 구분은 머리줄 탭의 표시·이동 규칙을 그대로 쓴다.
   if(phone){
    // #2542 보충: 휴대폰에서는 다섯 화면을 늘 같은 모양으로 두고, 로그인해야 쓸 수 있는 화면은 자물쇠와 함께 로그인으로 보낸다.
    // 공개 감상(share)에서는 다섯 화면이 공개로 열려 있어 자물쇠 없이 그대로 간다.
    // 인증이 끝나기 전에는 자물쇠로 보내지 않는다(#1487: 확인 중에도 고른 주소와 불러오는 중을 유지).
    const foldLocked=!owned&&ctx.source!=='share'&&document.documentElement?.dataset.ltAuthPhase==='ready';
    for(const [label,file] of [[t('header.homeShelf'),'track32-bookshelf.html'],[t('shell.tree'),'track61-tree.html'],[t('tree.panel.board'),'track58-pinboard.html'],[t('header.book'),'track59-sketchbook.html'],[t('tree.panel.map'),'track56-network.html']]){
     const item=add(label,()=>{
      if(foldLocked){(0,ctx.openLoginStart)('first');return;}
      (0,ctx.show)(file,true,'',true);
     },!explore&&ctx.current===file,true);
     if(foldLocked){
      const lock=document.createElement('span');lock.className='lt-fold-lock';lock.textContent='🔒';lock.setAttribute('aria-hidden','true');
      item.append(lock);
      item.setAttribute('aria-label',label+t('shell.loginNeededSuffix'));
     }
    }
    // #2542 보충: '+ 순간 추가'는 이동 메뉴와 분리한 단추 한 줄이다. 로그아웃이면 로그인 안내를 연다. 공개 감상(share)에서는 쓰기 입구를 두지 않는다.
    if(ctx.source!=='share'){
     section=group('','lt-fold-add');
     add(t('shell.writeAdd'),()=>{
      if(!owned){ctx.loginPrompt.requireLogin();return;}
      $('write-menu').click();
     });
    }
   }else{
   const shelfTab=viewTab('track32-bookshelf.html');
   if(shelfTab && !shelfTab.hidden && !inHeader(shelfTab))add(t('header.homeShelf'),()=>shelfTab.click(),!explore&&ctx.current==='track32-bookshelf.html',true);
   // 2026-11-17 대표 결정: 트리 0개여도 네 화면이 모두 열리므로 접기 메뉴에서도 책·보드·지도를 늘 둔다(머리줄에 보이는 탭은 위 #1942 규칙대로 뺀다).
   for(const [label,file] of [[t('shell.tree'),'track61-tree.html'],[t('tree.panel.board'),'track58-pinboard.html'],[t('header.book'),'track59-sketchbook.html'],[t('tree.panel.map'),'track56-network.html']]){
    if(!inHeader(viewTab(file)))add(label,()=>(0,ctx.show)(file,true,'',true),!explore&&ctx.current===file,true);
   }
   }
    // #2229: 계정 메뉴와 같은 묶음 순서 — 내 활동 → 알림·도움 → 운영(운영자만) → 약관·계정.
    // #2542 보충: 휴대폰 이동판에는 내 활동 덩어리를 두지 않는다(계정 동그라미 메뉴가 맡는다). 넓은 화면은 그대로 둔다.
    if(!phone&&!owned){
     section=group(t('shell.groupActivity'),'lt-fold-activity');
     if(owned){
      const newsItem=$('account-my-news');
      const newsEntry=add('',()=>newsItem.click());
      newsEntry.append(newsItem.querySelector('.lt-menu-label').cloneNode(true));
      newsEntry.classList.add('lt-my-news-entry');
      const newsUnread=newsItem.classList.contains('has-dot');
      newsEntry.classList.toggle('has-dot',newsUnread);
      newsEntry.setAttribute('aria-label',newsUnread?t('account.myReactionsUnread'):t('account.myReactions'));
      newsEntry.setAttribute('aria-description',newsItem.getAttribute('aria-description'));
      addCopy($('account-menu-my-posts'),()=>$('account-my-posts').click());
     }
     add(t('account.sendFeedback'),()=>$('account-feedback').click());
     if(owned)addCopy($('account-menu-journal'),()=>$('account-journal').click());
    }
    section=group(phone?'':t('shell.groupAlerts'),'lt-fold-news');
    if(phone||!owned){
     const updatesEntry=add(t('account.lovetreeUpdates'),()=>$('updates-link').click());
     const unread=$('account-updates').classList.contains('has-dot');
     updatesEntry.classList.add('lt-updates-entry');
     updatesEntry.classList.toggle('has-dot',unread);
     updatesEntry.setAttribute('aria-label',unread?t('account.lovetreeUpdatesUnread'):t('account.lovetreeUpdates'));
    }
    const noticeEntry=add(t('shell.notices'),()=>$('notices-link').click());
    const noticeUnread=$('notices-link').classList.contains('has-dot');
    noticeEntry.classList.toggle('has-dot',noticeUnread);
    noticeEntry.setAttribute('aria-label',noticeUnread?t('shell.noticesUnread'):t('shell.notices'));
    if(phone||!owned)addCopy($('account-guide'),()=>$('account-guide').click());
    if(phone)add(t('account.sendFeedback'),()=>$('account-feedback').click());
    // #2229: 운영 묶음은 운영자 계정에만 그린다(계정 메뉴와 같은 규칙).
    const opsLink=$('account-ops');
    if(owned&&opsLink&&!opsLink.hidden){
     section=group(t('shell.groupOps'),'lt-fold-try');
     const opsItem=addCopy(opsLink);
     opsItem.classList.add('lt-ops-entry');
     addTryItem();
    }
    if(phone||!owned){
     section=group(phone?'':t('shell.groupPolicyAccount'),'lt-fold-footer');
    // #2132: 약관 둘은 아래 줄 그대로 개인정보 처리방침 → 이용약관 순서로 둔다(첫 화면 아래 줄과 같은 순서).
    for(const link of document.querySelectorAll('.home-links a.feedback-link'))addCopy(link);
     if(owned&&!phone)add(t('account.logout'),()=>$('account-logout').click());
     }
    // #3075: 손님은 좁은 화면(머리줄 언어 단추가 숨는 폭)에서도 ☰ 메뉴로 여섯 언어 중 하나를 고를 수 있다.
    if(!owned){
     section=group(t('settings.displayLang'),'lt-fold-lang');
     for(const[code,label]of DISPLAY_LANGS){
      const item=add(label,()=>chooseDisplayLang(code));
      item.setAttribute('role','menuitemradio');item.lang=code;item.dataset.displayLang=code;item.setAttribute('aria-checked',String(code===getLang()));
     }
    }
   }
   Object.defineProperties(ctx,{
    closeMore:{value:closeMore},
    treeMomentThumb:{get:()=>treeMomentThumb,set:value=>{treeMomentThumb=value;}},
    renderTreeMenu:{get:()=>renderTreeMenu,set:value=>{renderTreeMenu=value;}},
    closeTreeMenu:{get:()=>closeTreeMenu,set:value=>{closeTreeMenu=value;}}
  });
  return {mount(){
    moreButton=(0,ctx.$)('mobile-more'),moreMenu=(0,ctx.$)('header-overflow');

    treePopover=(0,ctx.$)('tree-popover'),treeTrigger=(0,ctx.$)('record-menu');
    if(treePopover?.parentElement!==document.body)document.body.append(treePopover);

    shellTreeMenu=createTreeMenu({$:ctx.$, document, window, location, get model(){return ctx.model}, get member(){return ctx.member}, get current(){return ctx.current}, get source(){return ctx.source}, treePopover, treeTrigger, thumbnailCandidates, coverFallbackAttrs, coverModeOf, normalizeCoverDesign, displayTreeTitle, cleanupAvailable, writeLocation:ctx.writeLocation, renderAccount:ctx.renderAccount, flowNavigation:ctx.flowNavigation, choose:ctx.choose, show:ctx.show, openEditor:ctx.openEditor, openLoginStart:ctx.openLoginStart, get shellCleanup(){return ctx.shellCleanup}, get shellTagManager(){return ctx.shellTagManager}, get shellPanels(){return ctx.shellPanels}, get playlistExportEnabled(){return ctx.playlistExportEnabled===true}, openPlaylistExport:()=>ctx.shellPlaylistExport?.open(), notify:text=>(0,ctx.notify)(text)
     });

    ({ escHTML, treeMomentThumb, treeCoverMarkup, renderTreeMenu, scrollTreeItemIntoView, openTreeMenu, closeTreeMenu }=shellTreeMenu);

    addEventListener('lt41-trees-changed',()=>{
     if(treePopover&&!treePopover.hidden)renderTreeMenu();
     // #1924 59번 3차: 설정 창 모듈이 안 불려졌으면 창이 닫혀 있다는 뜻 — 창 안의 고르기 표시를 다시 그리려고 모듈을 읽지 않는다.
     if((0,ctx.$)('account-settings')?.open)(0,ctx.paintQuickTargetControls)();
     try {
      const titles=(window.LT41?.trees||[]).map(t=>({id:t.id,title:t.title}));
      // #984: frames()는 iframe 요소다 — contentWindow로 보내야 한다(f?.postMessage는 TypeError로 삼켜져 한 번도 나가지 않았다).
      for(const f of (0,ctx.frames)()) f.contentWindow?.postMessage({type:MSG.treesRenamed,titles},location.origin);
     } catch {}
    });

    const phone=matchMedia(phoneMenuQuery);
    const accountMenu=ctx.$('account-popover'),accountButton=ctx.$('account-avatar');
    // #2078 6번: 넓은 화면(머리줄 계정 단추가 보이는 폭)에서는 ☰ 를 두지 않고, ☰ 에만 있던
    // 첫 화면·공지를 계정 메뉴로 합친다. 좁은 화면(#1802 휴대폰 머리줄)에서는 ☰ 를 그대로 둔다.
    function syncWideMenus(){
     const wide=!phone.matches,owned=!accountButton.hidden;
     for(const id of ['account-home','account-notices']){const item=ctx.$(id);if(item)item.hidden=!wide||!owned;}
    }
    ctx.$('account-home')?.addEventListener('click',()=>{
     ctx.closeAccountMenu();
     document.querySelector('.brand')?.click();
    });
    ctx.$('account-notices')?.addEventListener('click',()=>{
     ctx.closeAccountMenu();
     accountButton.focus({preventScroll:true});
     ctx.$('notices-link')?.click();
    });
    accountButton.addEventListener('click',syncWideMenus,true);
    syncWideMenus();
    (0,ctx.$)('mobile-more').addEventListener('click',()=>{
     if(!moreMenu.hidden){closeMore(true);return;}
     ctx.closeAccountMenu();
     ctx.$('toast').hidden=true;
     moreOpener=moreButton.checkVisibility({checkVisibilityCSS:true})?moreButton:document.querySelector('.moments-menu-button');
     buildFoldMenu(phone.matches);
     moreMenu.hidden=false;moreMenu.classList.add('is-open');moreButton.setAttribute('aria-expanded','true');
     moreMenu.querySelector('[role=menuitem]')?.focus({preventScroll:true});
     if(phone.matches&&ctx.member?.snapshot().owned){
      void ctx.shellSettings.getFeedbackBoard().refreshReplyDot();
      void ctx.shellSettings.refreshMyNewsCount();
     }
    });
    // 닫는 누름은 바깥 단추와 프레임 안으로 전달하지 않는다. 두 메뉴 단추로는 바로 바꿀 수 있다.
    function dismissOutside(event){
     const accountOpen=!accountMenu.hidden;
     if(moreMenu.hidden&&!accountOpen)return;
     const target=event.target;
     if((accountOpen?accountMenu:moreMenu).contains(target)||target.closest?.(`${moreTrigger}, #account-avatar`))return;
     event.preventDefault();event.stopImmediatePropagation();
     if(event.type==='click'){
      if(accountOpen){ctx.closeAccountMenu();accountButton.focus();}
      else closeMore(true);
     }
    }
    for(const type of ['pointerdown','pointerup','click','contextmenu'])addEventListener(type,dismissOutside,true);
    addEventListener('keydown',event=>{
     if(event.key!=='Escape'||(moreMenu.hidden&&accountMenu.hidden)||ctx.$('lt-confirm')?.open)return;
     event.preventDefault();event.stopImmediatePropagation();
     if(!moreMenu.hidden)closeMore(true);
     else{ctx.closeAccountMenu();accountButton.focus();}
    },true);
    phone.addEventListener('change',()=>{closeMore();ctx.closeAccountMenu();syncWideMenus();});

    // #458: 화상 키보드가 올라오면(시각 창이 눌리면) 떠 있는 단추가 입력 칸을 가리지 않게 숨긴다.
    if(window.visualViewport){const fabKbd=()=>document.body.classList.toggle('lt-kbd',window.visualViewport.height<window.innerHeight-120);window.visualViewport.addEventListener('resize',fabKbd);fabKbd();}
  }};
}
