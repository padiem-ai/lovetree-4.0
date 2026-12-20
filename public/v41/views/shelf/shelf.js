import { MSG, isShellMessage } from '../../frame-messages.mjs';
// 내 트리(책장) 동작 (#231 후속, 2026-11-09).
// 계산(표지 색·이름·정보 줄·검색·카드 배치·페이지)은 shelf-model.mjs로 옮기고 여기서는 화면만 다룬다.
// 조건·문구·id·순서 변경 0. #291(궤도)와 같이 모듈로 불러 쓴다.
import {
  COVER_PALETTE, bookMeta, bookMetaShort, buildShelf,
  escapeShelf, filterShelf, findBook, lastMomentDate as lastMomentDateOf,
  recentChapters, resolveShelfIndex, resumeCard, resumeName, shelfBook, shelfRotationLayout, shelfRowLayout,
  treeTitleOf, visitShelfBooks, youtubeId as youtubeIdOf
} from './shelf-model.mjs';
import { shelfOrder } from '../../inbox-model.mjs';
import { titleView, titleDisplayOf, shouldReloadForTitleDisplay } from '../../book-usability.mjs';
import { coverFallbackAttrs, mountThumbFallback } from '../../thumb-fallback.mjs';
import { createReader } from './shelf-reader.js';
import { prepareTreeChoice } from '../../screen-toolbar.mjs';
import { mountShelfMomentSearch } from './shelf-moment-search.js';
import { VIEWS } from './shelf-views.mjs';
import { t } from '../../i18n/index.mjs';

{
  {
    'use strict';
      var $ = function (selector) { return document.querySelector(selector); };
      var $$ = function (selector) { return Array.prototype.slice.call(document.querySelectorAll(selector)); };
      var sourceLabel = 'bookmarks_LIKE_only_2026-07-28.html';
      // #212: 표지에 보이는 이름은 한 번만 쓴다. 자동 접미사(", 나의 순간들")는 표시 단계에서만 뺀다(tree-name.mjs).
      var namer = function (value) { return (window.LTTreeName && window.LTTreeName.displayTreeTitle) ? window.LTTreeName.displayTreeTitle(value) : value; };
      var treeTitle = function (value) { return treeTitleOf(value, namer); };
      var lastMomentDate = lastMomentDateOf;
      // #212: 표지 색은 테마 변수를 넘긴다. 밤은 장미색이 아닌 값, 정원은 지금 크림색 책장 색이며
      // 실제 색값은 identity.css의 --lt-cover-N에만 있다(테마를 바꿔도 다시 그릴 필요가 없다).
      var palette = COVER_PALETTE;
      var visiting = LTDEMO.visitReadOnly === true;
      var visitShelf = visiting ? parent.LT41?.visitShelf : null;
      // #2017 채택: 기본 표지. 예전 분기는 #1924에서 정리한다.
      var coverTry = true;
      var shelfOpts = { video: coverTry };
      var books = buildShelf(shelfOrder(LTDEMO.library), palette, namer, shelfOpts);
      if (visitShelf?.length) books = visitShelfBooks(visitShelf, LTDEMO.library, palette, namer, shelfOpts);
      var initialFilter='all';if(!visiting)try{var asked=localStorage.getItem('lt41.shelfFilter');if(asked==='public'||asked==='all')initialFilter=asked;localStorage.removeItem('lt41.shelfFilter');}catch{}
      var state = { filter:initialFilter, query:'', selectedId:null, shelfIndex:0, shelfOffset:0, shelfList:[], chapterIndex:0, open:false, openProgress:0, pageTurning:false };
      var drag = { active:false, mode:'', startX:0, startY:0, moved:false, startProgress:0 };
      // #1366: 계정 설정(bookDisplay와 같은 길) → 기기 미러 → 기본 회전.
      function shelfView() {
        try { var v=parent.LT41?.prefs?.shelfView; if(v==='shelf'||v==='carousel')return v; } catch {}
        if(visiting)return 'carousel';
        try { var m=localStorage.getItem('lt41.shelfView'); if(m==='shelf'||m==='carousel')return m; } catch {}
        return 'carousel';
      }
      function paintShelfViewInline(){
        var view=shelfView();
        $$('#shelf-view-inline [data-shelf-view]').forEach(function(b){b.setAttribute('aria-checked',String(b.dataset.shelfView===view));});
      }
      // #1446: 첫 화면 '내 공개 트리'가 서재를 공개만 걸러 열 때 칸 표시도 같이 맞춘다.
      function paintShelfFilterInline(){
        $$('#shelf-filter-inline [data-filter]').forEach(function(b){b.setAttribute('aria-checked',String(b.dataset.filter===state.filter));});
      }
      // #1376 1단계: 값 읽기는 공용에 두고, 보기 모듈에는 이름과 공용 동작만 넘긴다.
      // 저장(prefs.shelfView + lt41.shelfView)과 전환 메시지는 아래 공용 경로를 그대로 쓴다.
      var view = null;
      function relayout() { if (view) view.layout(viewCtx()); }
      function viewCtx() {
        return {
          rail: function () { return $('#shelfRail'); },
          books: function () { return state.shelfList; },
          cards: function () { return $$('#shelfRail .book-card'); },
          railWidth: function () { var rail = $('#shelfRail'); return rail ? rail.clientWidth : 0; },
          center: function () { return state.shelfIndex; },
          setCenter: function (i) { state.shelfIndex = i; },
          offset: function () { return state.shelfOffset || 0; },
          setOffset: function (i) { state.shelfOffset = i; },
          save: save,
          open: function (index) { selectShelfIndex(index); },
          arrows: applyShelfArrows,
          atmosphere: setShelfAtmosphere,
          reported: reportShelfTree,
          relayout: relayout,
          state: state
        };
      }
      function ensureView() {
        var name = shelfView();
        if (view && view.name === name) return;
        if (view) view.destroy();
        view = VIEWS.create(name);
      }
      try {
        var saved = {};
        state.selectedId = null;
        state.shelfIndex = Number.isInteger(saved.shelfIndex) ? saved.shelfIndex : 0;
        state.chapterIndex = Number.isInteger(saved.chapterIndex) ? saved.chapterIndex : 0;
        state.open = false;
        state.openProgress = 0;
      } catch (error) {}
      state.shelfIndex=Math.max(0,books.findIndex(book=>book.id===parent.LT41.tree.id));
      function getBook(id) { return findBook(books, id); }
      function save() {} // Selection belongs to the shell; never persist another account's library.
      // #1446: 공개 트리 여부는 셸 상태가 아니라 서버 shares로만 안다. 실패하면 아무 책도 공개로 표시하지 않는다.
      function readPublicFlags(){
       try{
        fetch('/api/shares',{headers:{accept:'application/json'}}).then(function(r){return r.ok?r.json():null}).then(function(body){
         var ids={};(Array.isArray(body&&body.shares)?body.shares:[]).forEach(function(s){if(s&&s.status==='active'&&s.treeId)ids[s.treeId]=true;});
         var changed=false;
         books.forEach(function(book){var next=ids[book.id]===true;if((book.public===true)!==next)changed=true;book.public=next;});
         if(changed){if(state.filter==='public')renderShelf();else paintShelfIndicators();}
        }).catch(function(){});
       }catch(error){}
      }
      // 새로 만든 책 객체에 이전 책의 공개 여부(true/false)를 옮긴다. 아직 모르는 책(값 없음)은 그대로 둔다.
      function keepPublicFlag(fresh,old){
        if(fresh&&old&&typeof old.public==='boolean')fresh.public=old.public;
        return fresh;
      }
      /* #2711: 책 아래 '공유 중/공유' 자리 — 마지막으로 본 뒤 새 반응 한 줄.
         기준 시각은 전역 읽음(서버 lovetree_community_my_news_reads)과 이 기기의 책 열람 시각 중 늦은 쪽을 서버가 고른다.
         책 열람 시각은 읽기 위치와 같은 기기 저장 패턴으로 트리마다 남긴다. 집계는 책마다 묻지 않고 한 번에 받는다. */
      var NEWS_SEEN_KEY='lt41.shelfNewsSeen.v1';
      var newsCounts={};
      function readNewsSeen(){
        try{var v=JSON.parse(localStorage.getItem(NEWS_SEEN_KEY));return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch(error){return {};}
      }
      function recordNewsSeen(treeId){
        if(!treeId)return;
        var seen=readNewsSeen();seen[treeId]=new Date().toISOString();
        var keys=Object.keys(seen);
        if(keys.length>200){keys.sort(function(a,b){return String(seen[a]).localeCompare(String(seen[b]))});keys.slice(0,keys.length-200).forEach(function(k){delete seen[k];});}
        try{localStorage.setItem(NEWS_SEEN_KEY,JSON.stringify(seen));}catch(error){}
      }
      function newsCountText(counts){
        if(!counts||typeof counts!=='object')return '';
        var f=function(n){var v=Math.max(0,Math.floor(Number(n)||0));return v>99?'99+':String(v);};
        var parts=[];
        if(Number(counts.heart)>0)parts.push('♥'+f(counts.heart));
        if(Number(counts.comment)>0)parts.push('💬'+f(counts.comment));
        if(Number(counts.favorite)>0)parts.push('＋'+f(counts.favorite));
        return parts.join(' · ');
      }
      var newsCountsSent={at:0,key:''};
      function readNewsCounts(){
        // 예시·방문 화면은 내 반응을 묻지 않는다. 열려 있던 옛 프레임도 방문 중에는 요청하지 않는다.
        if(visiting||parent.LT41_VISIT_READ_ONLY===true||parent.LT41?.source!=='server')return;
        // 같은 기준 시각으로 연속해 묻지 않는다(뜰 때의 focus·visibility 겹침 방지) — 책을 열거나 돌아오면 기준이 달라지거나 시간이 지나 다시 묻는다.
        var cutoffs=readNewsSeen(),key=JSON.stringify(cutoffs),now=Date.now();
        if(key===newsCountsSent.key&&now-newsCountsSent.at<2000)return;
        newsCountsSent={at:now,key:key};
        try{
          fetch('/api/community/my-news/tree-counts',{method:'POST',headers:{accept:'application/json','content-type':'application/json'},body:JSON.stringify({cutoffs:cutoffs})}).then(function(r){return r.ok?r.json():null}).then(function(body){
            var trees=body&&body.trees&&typeof body.trees==='object'?body.trees:{};
            var changed=JSON.stringify(trees)!==JSON.stringify(newsCounts);
            newsCounts=trees;
            if(changed)paintShelfIndicators();
          }).catch(function(){});
        }catch(error){}
      }
      var esc = escapeShelf;
      function newsMarkup(book){
        var summary=book.public===true?newsCountText(newsCounts[book.id]):'';
        return summary?'<button type="button" class="book-new-reactions" data-news-tree="'+esc(book.id)+'" aria-label="'+esc(t('shelf.newReactionsAria', { name: book.name, summary: summary }))+'">'+esc(summary)+'</button>':'<span class="book-new-reactions is-empty" aria-hidden="true"></span>';
      }
      function globeMarkup(){
        return '<span class="book-public-globe" role="img" aria-label="'+esc(t('shelf.publicTree'))+'"><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M1.6 8h12.8M8 1.6c1.9 1.7 1.9 11.1 0 12.8M8 1.6c-1.9 1.7-1.9 11.1 0 12.8" fill="none" stroke="currentColor" stroke-width="1.1"/></svg></span>';
      }
      // 숫자와 공개 표시만 갱신한다. 늦게 오는 응답이 표지 이미지를 다시 요청하거나 초점을 잃지 않게 한다.
      function paintShelfIndicators(){
        $$('#shelfRail .book-card').forEach(function(card){
          var book=state.shelfList[Number(card.dataset.bookIndex)];
          if(!book)return;
          var row=card.querySelector('.book-title-row'),globe=row&&row.querySelector('.book-public-globe');
          if(row&&book.public===true&&!globe)row.insertAdjacentHTML('afterbegin',globeMarkup());
          else if(globe&&book.public!==true)globe.remove();
          var news=card.querySelector('.book-new-reactions');
          if(news){
            var template=document.createElement('template');template.innerHTML=newsMarkup(book);
            var next=template.content.firstElementChild;
            if(news.tagName===next.tagName){
              news.textContent=next.textContent;
              if(next.hasAttribute('aria-label'))news.setAttribute('aria-label',next.getAttribute('aria-label'));
            }else{
              var wasFocused=document.activeElement===news;
              news.replaceWith(next);
              if(wasFocused)card.querySelector('.book-manage')?.focus();
            }
          }
        });
      }
      function discoverTextMarkup(){
        return '<span class="mark-full">'+t('shelf.discovered')+'</span><span class="mark-short"><svg class="mark-eye" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="8" r="2" fill="currentColor"/></svg>'+t('shelf.discoverShort')+'</span>';
      }
      // #2990: 소개를 켰지만 아직 목록에 못 오른 트리(공개 순간이 최소 수에 못 미침) — 순간 최소 수를 값으로 받는다.
      function discoverPendingOf(id){
        try{var m=parent.LT41_DISCOVER_PENDING;var n=m&&m[id];return typeof n==='number'&&n>0?n:0;}catch(e){return 0;}
      }
      function discoverPendingTextMarkup(){
        return '<span class="mark-full">'+t('shelf.discoverPending')+'</span><span class="mark-short">'+t('shelf.discoverPendingShort')+'</span>';
      }
      function discoverPendingAria(name,count){return t('shelf.discoverPendingAria', { name: name, count: count });}
      // 소개 상태만 제자리에 갱신한다. 늦은 배치 응답이 카드와 초점을 통째로 다시 그리지 않게 한다.
      function paintShelfDiscover(){
        $$('#shelfRail .book-card').forEach(function(card){
          var book=state.shelfList[Number(card.dataset.bookIndex)];
          if(!book)return;
          var discovered=!visiting&&(function(){try{return !!(parent.LT41_DISCOVER&&parent.LT41_DISCOVER[book.id]===true)}catch(e){return false}})();
          var pendingCount=!visiting&&!discovered?discoverPendingOf(book.id):0;
          if(coverTry){
            var inline=card.querySelector('.book-discover-inline:not(.is-pending)'),pendingInline=card.querySelector('.book-discover-inline.is-pending');
            if(discovered&&!inline){
              var template=document.createElement('template');
              template.innerHTML='<button type="button" class="book-discover-inline" data-discover-share="'+esc(book.id)+'" aria-label="'+esc(t('shelf.discoverAria', { name: book.name }))+'">'+discoverTextMarkup()+'</button>';
              card.appendChild(template.content.firstElementChild);
            }else if(!discovered&&inline)inline.remove();
            if(pendingCount&&!pendingInline){
              var pendingTemplate=document.createElement('template');
              pendingTemplate.innerHTML='<span class="book-discover-inline is-pending" role="img" aria-label="'+esc(discoverPendingAria(book.name,pendingCount))+'">'+discoverPendingTextMarkup()+'</span>';
              card.appendChild(pendingTemplate.content.firstElementChild);
            }else if(!pendingCount&&pendingInline)pendingInline.remove();
            return;
          }
          var cover=card.querySelector('.book-cover'),mark=card.querySelector('.book-discover-mark:not(.is-pending)'),badge=card.querySelector('.book-discover'),pendingMark=card.querySelector('.book-discover-mark.is-pending');
          if(discovered){
            if(!mark&&cover){
              var markTemplate=document.createElement('template');
              markTemplate.innerHTML='<span class="book-discover-mark" data-discover-share="'+esc(book.id)+'" aria-hidden="true">'+discoverTextMarkup()+'</span>';
              cover.appendChild(markTemplate.content.firstElementChild);
            }
            if(!badge){
              var badgeTemplate=document.createElement('template');
              badgeTemplate.innerHTML='<button type="button" class="book-discover" data-discover-share="'+esc(book.id)+'" aria-label="'+esc(t('shelf.discoverAria', { name: book.name }))+'"></button>';
              card.appendChild(badgeTemplate.content.firstElementChild);
            }
          }else{
            if(mark)mark.remove();
            if(badge)badge.remove();
          }
          if(pendingCount&&!pendingMark&&cover){
            var pendingMarkTemplate=document.createElement('template');
            pendingMarkTemplate.innerHTML='<span class="book-discover-mark is-pending" role="img" aria-label="'+esc(discoverPendingAria(book.name,pendingCount))+'">'+discoverPendingTextMarkup()+'</span>';
            cover.appendChild(pendingMarkTemplate.content.firstElementChild);
          }else if(!pendingCount&&pendingMark)pendingMark.remove();
        });
        placeDiscoverButtons();placeBookActions();
      }
      var youtubeId = function (url) { return youtubeIdOf(url, window.LTMedia && window.LTMedia.describe); };
      function showToast(message) { var toast=$('#toast'); toast.textContent=message; toast.classList.add('show'); clearTimeout(showToast.timer); showToast.timer=setTimeout(function(){toast.classList.remove('show');},2400); }
      function coverClasses(book) {
        var cIdx = COVER_PALETTE.indexOf(book.color);
        var aIdx = COVER_PALETTE.indexOf(book.accent);
        var tilt = (String(book.id || '').length % 5) - 2;
        var tiltName = tilt === -2 ? 'tilt-m2' : tilt === -1 ? 'tilt-m1' : tilt === 0 ? 'tilt-0' : tilt === 1 ? 'tilt-p1' : 'tilt-p2';
        return (cIdx >= 0 ? ' cover-c' + (cIdx + 1) : '') + (aIdx >= 0 ? ' cover-a' + (aIdx + 1) : '') + ' ' + tiltName;
      }
       function renderShelf() {
         var list=filterShelf(books, state.filter, state.query);

         state.shelfList=list;
        state.shelfIndex=resolveShelfIndex(list, state.selectedId, state.shelfIndex);
        $('#resultCount').textContent=t('shelf.treeCount', { count: list.length });
         var viewport=$('#shelfViewport');if(viewport)viewport.dataset.shelfView=shelfView();
         paintShelfViewInline();paintShelfFilterInline();
        var railWidth=($('#shelfRail')&&$('#shelfRail').clientWidth)||0;
        // 회전 보기 카드는 만들 때부터 자리 변수(--x 등)를 달고 그린다 — 가운데 겹침에서 날아가는 첫 비행이 보이지 않게.
        var rotLayout=shelfView()==='carousel'?shelfRotationLayout(list.length,railWidth):null;
        var rotCenter=rotLayout?rotLayout.centerFor(state.shelfIndex):0;
        var cardStyle=function(index){return rotLayout?' style="--x:'+rotLayout.xOf(index,rotCenter)+'px;--rot:'+rotLayout.rotate(index,rotCenter)+'deg;--alpha:1;--scale:'+rotLayout.scale(index,rotCenter)+';--z:'+rotLayout.depth(index,rotCenter)+'px;--y:0px"':'';};
        // #944: 시작은 첫 책 왼쪽 끝이 책장 안쪽 여백. 고른 책이 뒤쪽이면 보이게만 최소로 민다.
        // #1366: 선반은 그리드가 모든 책을 보여 주므로 캐러셀 넘김 값을 쓰지 않는다.
        state.shelfOffset=shelfView()==='shelf'?0:shelfRowLayout(list.length, railWidth).offsetFor(state.shelfIndex, state.shelfOffset||0);
        // #889 원래 결정: 화살표는 책이 한 줄에 다 안 들어갈 때(넘김 배치일 때)만 둔다.
        applyShelfArrows(list.length,railWidth);
        // 261118 대표 지적 4: 트리가 있으면 소개 문 대신 이어 보기 띠 한 줄. 트리 0개일 때만 소개 문('…한 권의 책으로.'+'책 열기')이 보인다.
        var hero=document.querySelector('.hero');
        if(hero)hero.classList.toggle('strip-mode',list.length>0);
        // #256-1: 목록이 바뀔 때마다 다시 그린다. 칸은 검색·필터와 무관하게 전체 책 기준이라 좁아져도 그대로다.
        renderResumeCard();
        renderRecent();
        $('#shelfRail').innerHTML=(list.length?list.map(function(book,index){
          // #212: 표지에 이름 한 번만. 사진 표지에는 제목을 올리지 않고(표지 사진만), 표지 아래는 두 줄로 — '제목 · N개 순간' / 'N일 전 추가'(한 줄 넘으면 말줄임).
          // #256-3: 디자인 표지는 shelf-model coverChoice 판정(book.design)을 그대로 쓴다. 없으면 속성도 없다(기존 화면 변화 0).
          var metaParts=bookMeta(book).split(' · ');
          var metaLine1=book.name+' · '+metaParts[0];
          var metaLine2=metaParts.slice(1).join(' · ');
          // #1495: 둘러보기에 소개된 트리만 아주 작게 '둘러보기에 보임' — 누르면 셸이 그 트리 공유 판을 연다. 소개 안 된 트리는 표시 없음.
          var discovered=!visiting&&(function(){try{return !!(parent.LT41_DISCOVER&&parent.LT41_DISCOVER[book.id]===true)}catch(e){return false}})();
          var pendingCount=!visiting&&!discovered?discoverPendingOf(book.id):0;
          // 보이는 글자는 표지 안(테두리 안쪽 8px)에 두어 표지의 기울기·떠오름을 그대로 따르고, 마우스·손가락 누름도 이 글자가 받는다.
          // 단추 안에 단추를 둘 수 없어, 키보드·화면 읽기용 단추는 그 자리에 투명하게 겹치고 누름은 통과시킨다.
          var discoverText=discoverTextMarkup();
          var discoverMark=discovered?'<span class="book-discover-mark" data-discover-share="'+esc(book.id)+'" aria-hidden="true">'+discoverText+'</span>':'';
          var discoverBadge=discovered?'<button type="button" class="book-discover" data-discover-share="'+esc(book.id)+'" aria-label="'+esc(t('shelf.discoverAria', { name: book.name }))+'"></button>':'';
          // #2990: 소개를 켰지만 순간이 최소 수에 못 미치면 같은 자리에 '아직 안 보임' — 누르는 단추가 아니다.
          var discoverPendingMark=pendingCount?'<span class="book-discover-mark is-pending" role="img" aria-label="'+esc(discoverPendingAria(book.name,pendingCount))+'">'+discoverPendingTextMarkup()+'</span>':'';
          /* #2711: 책 아래 자리는 새 반응 한 줄 + ⋯ 쌍으로 늘 같은 자리에 둔다. 공개 트리만 숫자를 보이고,
          새것이 없거나 비공개면 빈 자리(높이 유지)만 둔다. 공유하기는 ⋯ 메뉴 맨 위로 옮겼다. */
          var reactions=newsMarkup(book);
          var bookActions=visiting?'':'<span class="book-actions">'+reactions+'<button type="button" class="book-manage" data-manage-id="'+esc(book.id)+'" aria-label="'+esc(t('shelf.bookMenuAria', { name: book.name }))+'">⋯</button></span>';
          // #2711: 공개 트리는 제목 옆에 작은 지구 아이콘(글자 없음). 비공개는 아무 표시 없음.
          var globe=book.public===true?globeMarkup():'';
          var metaTitleHtml=esc(book.name)+' · '+esc(metaParts[0]);
          // #2017 시험 보기: 표지는 그림(또는 색)만 — 글자·띠·단추를 올리지 않는다(#1632 원칙). 아래에 같은 표지가 젖은 바닥에 비치듯
          // 뒤집혀 사라지고(같은 그림 주소라 새 요청 0건), 그 아래에 제목 한 줄과 '3개 순간 · 오늘 추가' 한 줄을 둔다.
          if(coverTry){
            var coverCls=coverClasses(book)+(book.coverVideo?' is-video-cover':''),designAttr=book.design?' data-cover-design="'+esc(book.design)+'"':'';
            var coverImg=book.coverMedia?'<img class="book-cover-media" src="'+esc(book.coverMedia)+'"'+coverFallbackAttrs(book.coverCandidates||[book.coverMedia])+' alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">':'';
            var reflectImg=book.coverMedia?'<img class="book-cover-media" src="'+esc(book.coverMedia)+'" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">':'';
            // #2266 결정 A: 누름 영역은 표지만. 글자 줄은 따로 여는 단추, 순서는 표지 → 새 반응 자리 → ⋯ → 글자 줄(눈으로 읽는 순서와 같다).
            return '<article class="book-card is-try-cover" data-book-index="'+index+'"'+cardStyle(index)+'><span class="book-try-body"><button type="button" class="book-cover book-cover-open'+coverCls+'" data-book-id="'+esc(book.id)+'" aria-label="'+esc(t('shelf.openBookAria', { name: book.name }))+'"'+designAttr+'>'+coverImg+'</button>'+
              '<span class="book-reflect" aria-hidden="true"><span class="book-cover book-cover-reflection'+coverCls+'"'+designAttr+'>'+reflectImg+'</span></span>'+
              (visiting?'':bookActions)+
              '<button type="button" class="book-title-open"><span class="book-card-meta"><span class="book-title-row">'+globe+'<span class="book-card-meta-title">'+esc(book.name)+'</span></span><span class="book-card-meta-date"><span class="meta-full">'+esc(bookMeta(book))+'</span><span class="meta-short" aria-hidden="true">'+esc(bookMetaShort(book))+'</span></span></span></button></span>'+
              (discovered?'<button type="button" class="book-discover-inline" data-discover-share="'+esc(book.id)+'" aria-label="'+esc(t('shelf.discoverAria', { name: book.name }))+'">'+discoverText+'</button>':pendingCount?'<span class="book-discover-inline is-pending" role="img" aria-label="'+esc(discoverPendingAria(book.name,pendingCount))+'">'+discoverPendingTextMarkup()+'</span>':'')+'</article>';
          }
          return '<article class="book-card" data-book-index="'+index+'"'+cardStyle(index)+'><button type="button" data-book-id="'+esc(book.id)+'" aria-label="'+esc(t('shelf.openBookAria', { name: book.name }))+'">'+
            '<div class="book-cover'+coverClasses(book)+'"'+(book.design?' data-cover-design="'+esc(book.design)+'"':'')+'>'+(book.coverMedia?'<img class="book-cover-media" src="'+esc(book.coverMedia)+'"'+coverFallbackAttrs(book.coverCandidates||[book.coverMedia])+' alt="" loading="lazy" referrerpolicy="no-referrer">':'')+'<span class="cover-symbol"><span>'+esc(book.symbol)+'</span></span>'+(book.coverMedia?'<span class="cover-name-band">'+esc(book.name)+'</span>':'<strong class="cover-title">'+esc(book.name)+'</strong>')+discoverMark+discoverPendingMark+'</div>'+
            '<span class="book-card-meta"><span class="book-title-row">'+globe+'<span class="book-card-meta-title">'+metaTitleHtml+'</span></span><span class="book-card-meta-date">'+esc(metaLine2)+'</span></span></button>'+(visiting?'':bookActions)+discoverBadge+'</article>';
        }).join(''):'<div class="empty"><strong>'+t('shelf.searchEmpty')+'</strong><span>'+t('shelf.searchHint')+'</span></div>');
        // #1285 빈 칸 자리와 배치는 보기 모듈이 맡는다(#1376 1단계).
        relayout();
        placeDiscoverButtons();
        placeBookActions();
      }
      // #1495: 투명 단추를 표지 안 '둘러보기에 보임' 자리에 맞춘다. 위치는 변형 전 배치값(offset)이라 책 기울기·이동과 무관하고, 보기·폭이 바뀔 때만 다시 잰다.
      /* #2236: 회전 보기에서 책 카드는 레일에 잘리므로, 쌍을 카드 밖으로 내밀지 않고 표지 바로 아래
      반사 띠 위(카드 안)에 놓는다. 자리는 변형 전 배치값으로 정한다(기울기·이동과 무관 —
      placeDiscoverButtons와 같은 방법). 선반 보기는 흐름 배치(CSS)를 그대로 쓴다. */
      function placeBookActions(){
        $$('#shelfRail .book-card').forEach(function(card){
          var pair=card.querySelector('.book-actions');
          if(!pair)return;
          var discover=card.querySelector('.book-discover-inline');
          if(visiting||shelfView()!=='carousel'){pair.style.bottom='';return;}
          var cover=card.querySelector('.book-cover'),meta=card.querySelector('.book-title-open')||card.querySelector('.book-card-meta');
          if(!cover||!meta){pair.style.bottom='';return;}
          var at=function(el){var y=0,node=el;while(node&&node!==card){y+=node.offsetTop;node=node.offsetParent;}return y;};
          var freeTop=at(cover)+cover.offsetHeight, titleTop=at(meta);
          var h=pair.offsetHeight||46, shown=!!pair.offsetHeight && getComputedStyle(pair).display!=='none';
          // #2941: ⋯ 쌍은 표지 바로 아래에 두고, 둘러보기 표시는 쌍과 제목 사이 한가운데 둔다 — 두 누름 칸이 서로 겹치지 않게.
          var top=shown?freeTop:freeTop+((titleTop-freeTop)-h)/2;
          pair.style.bottom=(card.offsetHeight-top-h)+'px';
          if(discover){
            var cy;
            if(shown) cy=(freeTop+h+titleTop)/2;
            else {
              var reflect=card.querySelector('.book-reflect');
              cy=reflect?at(reflect)+reflect.offsetHeight/2:(freeTop+titleTop)/2;
            }
            if(titleTop-freeTop>=46)cy=Math.min(Math.max(cy,freeTop+23),titleTop-23);
            card.style.setProperty('--discover-y',cy+'px');
          }
        });
      }
      function placeDiscoverButtons(){
        $$('#shelfRail .book-card').forEach(function(card){
          var button=card.querySelector('.book-discover'),mark=card.querySelector('.book-discover-mark'),cover=card.querySelector('.book-cover');
          var inline=card.querySelector('.book-discover-inline');
          if(inline&&cover){
            // 한 줄이 표지 안쪽 8px(양쪽 16px)에 안 들어가면 '공개'+눈 아이콘으로 줄인다(위 mark 분기와 같은 기준, #1495).
            inline.classList.remove('is-short');if(inline.offsetWidth>cover.clientWidth-16)inline.classList.add('is-short');
            var reflect=card.querySelector('.book-reflect'),node=reflect,y=0;
            while(node&&node!==card){y+=node.offsetTop;node=node.offsetParent;}
            if(node===card)card.style.setProperty('--discover-y',(y+reflect.offsetHeight/2)+'px');
            return;
          }
          if(!button||!mark||!cover)return;
          // 대표 결정 B: 한 줄 '둘러보기에 보임'이 표지 안쪽 8px에 들어가지 않는 좁은 표지에서만 '공개'+눈 아이콘으로 줄인다(두 줄 접기 없음).
          mark.classList.remove('is-short');
          var full=mark.querySelector('.mark-full'),cs=getComputedStyle(mark);
          var need=(full?full.offsetWidth:0)+parseFloat(cs.paddingLeft)+parseFloat(cs.paddingRight)+parseFloat(cs.borderLeftWidth)+parseFloat(cs.borderRightWidth);
          if(need>cover.clientWidth-16)mark.classList.add('is-short');
          var x=0,y=0,node=mark;
          while(node&&node!==card){x+=node.offsetLeft;y+=node.offsetTop;node=node.offsetParent;}
          card.style.setProperty('--discover-x',x+'px');card.style.setProperty('--discover-y',y+'px');
          card.style.setProperty('--discover-w',mark.offsetWidth+'px');card.style.setProperty('--discover-h',mark.offsetHeight+'px');
        });
      }      // #256-1 → 261118 대표 지적 4: 이어 보기 띠 한 줄 — [가로 썸네일] 트리 이름 · 순간 제목 · '이어 보기 ▶'.
      // 마지막 위치는 새로 저장하지 않고, 셸이 이미 저장·복원하는 계정 위치를 읽어 보여 준다.
      // 글자는 썸네일 밖에 놓고(사진 위 겹침 금지), 주소 문구(동영상 사이트 이름)는 넣지 않는다.
      function renderResumeCard() {
        var strip=$('#resumeStrip');
        if(!strip)return;
        var context=window.parent&&window.parent.LT41?window.parent.LT41:null;
        var info=resumeCard({
          source:context?context.source:'server',
          treeId:context&&context.tree?context.tree.id:'',
          momentId:typeof LTDEMO.get==='function'?String(LTDEMO.get()||''):'',
          books:books
        });
        var show=!!info.book;
        strip.hidden=!show;
        if(!show){strip.onclick=null;return;}
        var thumb=$('#resumeThumb');
        if(thumb){
          // #1366 ⑤ 가로 썸네일도 책 표지와 같은 규칙: 그 트리의 표지 사진(첫 순간/바꾼 표지)을 먼저 쓰고,
          // 없으면 순간 사진, 그래도 없으면 표지 색 칸으로 남긴다. 글자는 썸네일 밖에 둔다.
          var fallbackChapter=info.book.chapters.find(function(c){return c.image||(c.thumbCandidates&&c.thumbCandidates.length)});
          var momentCandidates=info.moment&&info.moment.thumbCandidates&&info.moment.thumbCandidates.length?info.moment.thumbCandidates:[];
          var fallbackCandidates=fallbackChapter&&fallbackChapter.thumbCandidates&&fallbackChapter.thumbCandidates.length?fallbackChapter.thumbCandidates:[];
          var src=info.book.coverMedia || momentCandidates[0] || (info.moment&&info.moment.image) || fallbackCandidates[0] || (fallbackChapter&&fallbackChapter.image) || '';
          var candidates=info.book.coverMedia?(info.book.coverCandidates||[src]):(momentCandidates.length?momentCandidates:(fallbackCandidates.length?fallbackCandidates:(src?[src]:[])));
          /* #2236 묶음: 다시 그릴 때마다 img를 새로 만들면 같은 그림을 두 번 요청할 수 있다 — 같은 내용이면 요소를 그대로 둔다. */
          var thumbHtml=src?'<img src="'+esc(src)+'"'+coverFallbackAttrs(candidates||[src])+' alt="" loading="lazy" referrerpolicy="no-referrer">':'<span class="resume-thumb-mark" aria-hidden="true">'+esc(String(info.treeName||info.book.name||t('shelf.bookWord')).slice(0,1))+'</span>';
          // #1273 8번: 그림이 없으면 빈 색 칸으로 남지 않게 트리 이름 첫 글자로 표지를 채운다(사진 위에는 글자를 얹지 않는다).
          if(thumb.innerHTML!==thumbHtml)thumb.innerHTML=thumbHtml;
          thumb.style.setProperty('--cover',info.book.color);
          thumb.style.setProperty('--cover-accent',info.book.accent);
          if(info.book.design)thumb.setAttribute('data-cover-design',info.book.design);else thumb.removeAttribute('data-cover-design');
        }
        var setting=(()=>{try{return parent.LT41?.prefs?.titleDisplay||'both'}catch{return 'both'}})();
        $('#resumeTree').textContent=info.treeName||info.book.name;
        var momentMain=info.moment&&titleView(info.moment,setting).main?titleView(info.moment,setting).main.replace(/[.。!?！？]+$/u,''):'';
        $('#resumeMoment').textContent=momentMain||(info.book.chapters[0]?resumeName(info.book.chapters[0].title):'');
        // #1497 3번: 순간 제목이 트리 이름과 같으면(첫 순간 이름 = 트리 이름) 같은 이름을 두 번 보이지 않게 점과 함께 숨긴다.
        var sameName=resumeName($('#resumeMoment').textContent).replace(/\s+/g,'')===resumeName($('#resumeTree').textContent).replace(/\s+/g,'');
        $('#resumeMoment').hidden=sameName;
        var resumeDot=strip.querySelector('.resume-dot');if(resumeDot)resumeDot.hidden=sameName;
        $('#resumeGo').textContent=info.action+' ▶';
        strip.dataset.resumeKind=info.kind;
        strip.onclick=function(){
          if(info.kind==='first'){parent.postMessage({type:MSG.write,mode:'new'},location.origin);return;}
          // #1094 목록 방식: 띠도 목록으로 곧바로 연다(책 방식은 지금처럼 책으로 바로 간다).
          if(reader&&typeof reader.shelfBookDisplay==='function'&&reader.shelfBookDisplay()==='list'){openReader(info.book.id,null);return;}
          if(info.moment)LTDEMO.openBook(info.moment.id,info.book.id);
          else LTDEMO.openBook(info.book.chapters[0]&&info.book.chapters[0].id,info.book.id);
        };
      }
      // 다른 화면의 크게 보기와 같은 영상 플레이어·사진 확대 형식을 사용한다.
      function openRecentMoment(book,chapter) {
        var media=window.LTMedia&&window.LTMedia.describe?window.LTMedia.describe(chapter.url||''):null;
        if(media&&(media.kind==='youtube'||media.kind==='video')&&typeof window.LTMedia.openLightbox==='function'){
          window.LTMedia.openLightbox(chapter.url,chapter.title||t('shelf.momentFallback'));
          return;
        }
        var previous=document.activeElement;
        var old=document.querySelector('.shelf-recent-viewer');
        if(old)old.remove();
        var overlay=document.createElement('div');
        overlay.className='lt-lightbox shelf-recent-viewer';
        overlay.setAttribute('role','dialog');
        overlay.setAttribute('aria-modal','true');
        overlay.setAttribute('aria-label',t('shelf.viewLargeAria'));
        var stage=document.createElement('div');
        stage.className='lt-lightbox-stage';
        var src=chapter.image||(chapter.thumbCandidates&&chapter.thumbCandidates[0])||'';
        if(src){
          var image=document.createElement('img');
          image.className='shelf-recent-viewer-image';
          image.src=src;
          image.alt=chapter.title||t('shelf.momentFallback');
          image.referrerPolicy='no-referrer';
          stage.appendChild(image);
        }else{
          var note=document.createElement('p');
          note.className='shelf-recent-viewer-text';
          note.textContent=chapter.title||t('shelf.momentFallback');
          stage.appendChild(note);
        }
        var close=document.createElement('button');
        close.type='button';
        close.className='lt-lightbox-close';
        close.setAttribute('aria-label',t('shelf.viewLargeCloseAria'));
        close.textContent='×';
        var caption=document.createElement('p');
        caption.className='lt-lightbox-title';
        caption.textContent=(chapter.title||t('shelf.momentFallback'))+(chapter.date?' · '+chapter.date:'');
        function finish(){
          document.removeEventListener('keydown',onKey,true);
          overlay.remove();
          if(previous&&previous.isConnected)previous.focus({preventScroll:true});
        }
        function onKey(event){if(event.key==='Escape'){event.preventDefault();event.stopPropagation();finish();}}
        document.addEventListener('keydown',onKey,true);
        close.addEventListener('click',finish);
        overlay.addEventListener('click',function(event){if(event.target===overlay)finish();});
        overlay.append(stage,close,caption);
        document.body.appendChild(overlay);
        close.focus();
      }
      // #1366 ⑥: 고른 트리의 최근 순간 여섯 개와 숫자를 책장 아래에 둔다.
      function renderRecent() {
        var sec=$('#shelfRecent'),row=$('#shelfRecentRow'),stats=$('#shelfRecentStats');
        if(!sec||!row||!stats)return;
        var book=state.shelfList[state.shelfIndex];
        if(!book||!book.chapters.length){sec.hidden=true;row.innerHTML='';stats.textContent='';return;}
        var list=recentChapters(book.chapters);
        stats.textContent=bookMeta(book);
        /* #2236 묶음: 같은 내용이면 img를 새로 만들지 않는다(다시 그릴 때 같은 그림을 두 번 요청하는 경주를 뺀다). */
        var recentHtml=list.map(function(chapter){
          var src=chapter.image||(chapter.thumbCandidates&&chapter.thumbCandidates[0])||'';
          var candidates=chapter.thumbCandidates&&chapter.thumbCandidates.length?chapter.thumbCandidates:[src];
          var image=src?'<img src="'+esc(src)+'"'+coverFallbackAttrs(candidates)+' alt="" loading="lazy" referrerpolicy="no-referrer">':'<span class="shelf-recent-letter" aria-hidden="true">'+esc(String(book.name||t('shelf.bookWord')).slice(0,1))+'</span>';
          return '<button type="button" class="shelf-recent-item" data-moment-id="'+esc(chapter.id)+'" aria-label="'+esc(t('shelf.enlargeAria', { title: chapter.title || t('shelf.momentFallback') }))+'">'+
            '<span class="shelf-recent-visual'+(src?'':' shelf-recent-visual--empty')+'" aria-hidden="true">'+image+'</span>'+
            '<span class="shelf-recent-name">'+esc(chapter.title||t('shelf.momentFallback'))+'</span></button>';
        }).join('');
        if(row.innerHTML!==recentHtml){
          row.innerHTML=recentHtml;
          Array.prototype.forEach.call(row.querySelectorAll('[data-moment-id]'),function(button){
            button.onclick=function(){
              var chapter=list.find(function(item){return String(item.id)===button.dataset.momentId;});
              if(chapter)openRecentMoment(book,chapter);
            };
          });
        }
        sec.style.setProperty('--shelf-recent-cover',book.color);
        sec.hidden=false;
      }
      function setShelfAtmosphere(book) {
        var viewport=$('#shelfViewport');
        if(!viewport||!book)return;
        viewport.style.setProperty('--shelf-accent',book.color);
        viewport.setAttribute('data-selected-book',book.id);
      }
      // 화살표 0개(다 들어감) / 2개(넘침). 레일 폭이 정해지기 전에는 잠시 숨기고, ResizeObserver가 다시 맞춘다.
      function applyShelfArrows(count, railWidth) {
        // #1366: 선반은 여러 줄 그리드라 넘김이 없다. 화살표는 회전 보기에서만 둔다.
        var show=shelfView()!=='shelf'&&railWidth>0&&shelfRowLayout(count, railWidth).mode==='carousel'&&count>0;
        var prevArrow=$('#shelfPrev'),nextArrow=$('#shelfNext');
        if(prevArrow)prevArrow.hidden=!show;
        if(nextArrow)nextArrow.hidden=!show;
      }
      function reportShelfTree(center){
        renderRecent();
        // 261118 대표 지적 2차 5: 서재에서 마지막에 본 트리(가운데 책의 트리)를 셸에 알린다 —
        // 서재 화면에서 콕·보드·지도 탭을 누르면 그 트리로 열린다.
        var centered=state.shelfList[center];
        if(!centered)return;
        // #2930: 도구 줄의 트리 고르기 단추(390·1280 모두 보임)가 가운데 책의 트리 이름을 따르게 알린다.
        var root=document.documentElement;
        if(root&&root.dataset&&root.dataset.shelfTree!==centered.id)root.dataset.shelfTree=centered.id;
        if(centered.id!==state.reportedTreeId){state.reportedTreeId=centered.id;try{parent.postMessage({type:MSG.shelfTree,treeId:centered.id},location.origin);}catch{}}
      }
      function selectShelfIndex(index) {
        if(index<0||index>=state.shelfList.length)return;
        if(index!==state.shelfIndex){state.shelfIndex=index;relayout();}
        var book=state.shelfList[index];
        if(!book)return;
        if(visiting){
          parent.postMessage({type:MSG.navigate,visitShareId:book.id},location.origin);
          return;
        }
        openReader(book.id,getShelfCard(index));
      }
      function getShelfCard(index) { return $('#shelfRail [data-book-index="'+index+'"]'); }
      // 읽기(펼침·장 넘김·끌기)는 shelf-reader.js가 맡는다. 상태·도우미만 넘겨 준다.
      var reader = createReader({ $: $, $$: $$, state: state, getBook: getBook, showToast: showToast, save: save, renderShelf: renderShelf, getShelfCard: getShelfCard,
        // #2711: 책을 열면 그 트리 새 반응을 본 것으로 남기고, 돌아오면 집계를 다시 묻는다.
        onOpenTree: function(id){ recordNewsSeen(id); }, onBackToShelf: function(){ readNewsCounts(); } });
      var setCover = reader.setCover, renderChapterList = reader.renderChapterList, clearVideo = reader.clearVideo,
        renderPage = reader.renderPage, mountVideo = reader.mountVideo, applyOpenProgress = reader.applyOpenProgress,
        animateOpenProgress = reader.animateOpenProgress, renderReader = reader.renderReader,
        openReader = reader.openReader, backToShelf = reader.backToShelf, openBook = reader.openBook,
        closeBook = reader.closeBook, turnPage = reader.turnPage, bindBookDrag = reader.bindBookDrag;
      // ── #1468: 배선을 쓰는 것끼리 작은 함수로 나눈다. 등록하는 귀와 처리기 내용은 이전 한 함수와 같다(동작 바뀜 0). ──
      function openNewTree(){parent.postMessage({type:MSG.newTree},location.origin);}
      function openManageTree(id){parent.postMessage({type:MSG.manageTree,treeId:id},location.origin);}
      // #2017 시제품: 책 ⋯ 는 작은 메뉴를 연다 — '표지 바꾸기'(셸의 표지 고르기 창) · '트리 관리'(지금까지의 ⋯ 동작).
      function closeBookMenu(){var old=document.getElementById('bookManageMenu');if(old)old.remove();}
      function openBookMenu(button){
        var id=button.dataset.manageId;closeBookMenu();
        var r=button.getBoundingClientRect(),menu=document.createElement('div');
        var owner=books.find(function(b){return b.id===id;});
        menu.id='bookManageMenu';menu.className='book-manage-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label',t('shelf.bookMenuAria', { name: (owner&&owner.name) || t('shelf.bookWord') }));
        /* #2711: ⋯ 메뉴 맨 위에 공유하기(이름은 늘 '공유하기'). 그 아래는 #2236 묶음 — 이름·표지 바꾸기 / 꼬리표 정리 / 순간 정리(N). 각 항목은 그 트리로 열린다. */
        var momentCount=owner?(owner.momentCount??(Array.isArray(owner.chapters)?owner.chapters.length:0)):0;
        menu.innerHTML='<button type="button" role="menuitem" data-share-tree="'+esc(id)+'">'+t('shelf.shareMenu')+'</button><button type="button" role="menuitem" data-manage-tree="'+esc(id)+'">'+t('shelf.menuRenameCover')+'</button><button type="button" role="menuitem" data-open-tags="'+esc(id)+'">'+t('shelf.menuTags')+'</button><button type="button" role="menuitem" data-cleanup-tree="'+esc(id)+'">'+t('shelf.menuCleanup', { count: momentCount })+'</button>';
        document.body.append(menu);
        /* #2236: 메뉴는 ⋯ 바로 옆(아래)에 붙고, 아래가 모자라면 위로 연다. 서재 판(#shelfScreen) 안에
        가둬 다른 칸('최근 순간' 등)을 덮지 않고 화면 밖으로도 나가지 않는다. Esc·바깥 누르기로 닫는다. */
        var panel=document.getElementById('shelfScreen');
        var box=panel?panel.getBoundingClientRect():{left:8,top:8,right:innerWidth-8,bottom:innerHeight-8};
        var x=Math.max(box.left+8,Math.min(box.right-8-menu.offsetWidth,r.left));
        /* 아래로 열면 '최근 순간' 칸을 덮으므로, 아래 여유는 그 칸의 위 끝까지로 잰다. 모자라면 위로 연다. */
        var recent=document.getElementById('shelfRecent');
        var limit=box.bottom-8;
        if(recent&&!recent.hidden){var rr=recent.getBoundingClientRect();if(rr.height>0)limit=Math.min(limit,rr.top-8);}
        var y;
        if(r.bottom+6+menu.offsetHeight<=limit)y=r.bottom+6;
        else y=r.top-menu.offsetHeight-6;
        if(y<box.top+8)y=box.top+8;
        if(y+menu.offsetHeight>box.bottom-8)y=Math.max(box.top+8,box.bottom-8-menu.offsetHeight);
        menu.style.setProperty('--menu-x',x+'px');menu.style.setProperty('--menu-y',y+'px');
        menu.addEventListener('click',function(event){
          var share=event.target.closest('[data-share-tree]'),manage=event.target.closest('[data-manage-tree]'),tags=event.target.closest('[data-open-tags]'),cleanup=event.target.closest('[data-cleanup-tree]');
          if(!share&&!manage&&!tags&&!cleanup)return;
          closeBookMenu();
          if(share)parent.postMessage({type:MSG.openShare,treeId:share.dataset.shareTree},location.origin);
          else if(manage)openManageTree(manage.dataset.manageTree);
          else if(tags)parent.postMessage({type:MSG.openTags,treeId:tags.dataset.openTags},location.origin);
          else parent.postMessage({type:MSG.cleanup,treeId:cleanup.dataset.cleanupTree},location.origin);
        });
        menu.addEventListener('keydown',function(event){if(event.key==='Escape'){event.preventDefault();closeBookMenu();button.focus();}});
        menu.querySelector('button').focus();
      }
      document.addEventListener('pointerdown',function(event){var menu=document.getElementById('bookManageMenu');if(menu&&!menu.contains(event.target)&&!event.target.closest('[data-manage-id]'))closeBookMenu();},true);
      // 261118 대표 지적 3: '+ 새 트리' 입구는 오른쪽 단추(#shelfNewTree) 하나다. 트리 고치기·만들기는 셸의 흐름으로 넘긴다.
      function bindTreeActions(){
        $('#shelfRail').addEventListener('click',function(event){var newsDirect=event.target.closest('[data-news-tree]');if(newsDirect){event.stopPropagation();recordNewsSeen(newsDirect.dataset.newsTree);try{parent.postMessage({type:MSG.myNewsTree,treeId:newsDirect.dataset.newsTree},location.origin);}catch{}readNewsCounts();return;}var railManage=event.target.closest('[data-manage-id]');if(railManage){if(!coverTry)openManageTree(railManage.dataset.manageId);else if(document.getElementById('bookManageMenu'))closeBookMenu();else openBookMenu(railManage);}var share=event.target.closest('[data-discover-share]');if(share){event.stopPropagation();try{parent.postMessage({type:MSG.openShare,treeId:share.dataset.discoverShare},location.origin);}catch{}}});
        $('#shelfNewTree').addEventListener('click',openNewTree);
      }
      // 보기 전환(회전·선반): 저장과 전환은 셸이 맡긴다.
      function bindViewSwitch(){
       $$('#shelf-view-inline [data-shelf-view]').forEach(function(b){b.onclick=function(){try{parent.postMessage({type:MSG.setShelfView,value:b.dataset.shelfView},location.origin)}catch{}};});
      }
      // 찾기·걸러 보기·지금 책 바로 열기: 목록이 바뀌면 서재를 다시 그린다.
      function bindSearchActions(){
        $('#shelfJump').addEventListener('click',function(){state.query='';state.filter='all';$('#searchInput').value='';paintShelfFilterInline();renderShelf();var book=getShelfCard(state.shelfIndex)?.querySelector('button[data-book-id]');if(book)selectShelfIndex(state.shelfIndex);});
        $('#searchInput').addEventListener('input',function(event){state.query=event.target.value;renderShelf();});
        $$('#shelf-filter-inline [data-filter]').forEach(function(button){button.addEventListener('click',function(){state.filter=button.dataset.filter==='public'?'public':'all';paintShelfFilterInline();renderShelf();});});
      }
      // 화살표·휠: 회전 보기 넘김(휠 한 칸 이동은 #1438 그대로).
      function bindCarouselMoves(){
        $('#shelfPrev').addEventListener('click',function(){view.move(-1);});
        $('#shelfNext').addEventListener('click',function(){view.move(1);});
        // #1366 ⑧: 세로 휠만 회전 넘김으로 쓴다. 레일 밖과 가로 트랙패드는 기본 스크롤에 맡긴다.
        // 한 묶음당 한 칸, 연속 휠은 잠깐 무시해 건너뛰기를 막는다.
        var wheelAt=0;
        $('#shelfRail').addEventListener('wheel',function(event){
          if(shelfView()!=='carousel'||event.ctrlKey)return;
          if(Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
          if(Math.abs(event.deltaY)<2)return;
          event.preventDefault();
          var at=Date.now();
          if(at-wheelAt<320)return;
          wheelAt=at;
          view.move(event.deltaY>0?1:-1);
        },{passive:false});
      }
      // 펼침 보기(책 읽기): 열기·닫기·장 넘김·끌기·키보드.
      // #1839 1단계: 찾기 결과 카드 → 그 트리를 골라 그 순간이 펼쳐진 책으로 이 서재 안에서 연다.
      function openMomentInShelf(treeId,momentId){
        if(!getBook(treeId))return false;
        if(!state.shelfList.some(function(book){return book.id===treeId;})){
          state.query='';state.filter='all';
          var queryInput=$('#searchInput');if(queryInput)queryInput.value='';
          paintShelfFilterInline();renderShelf();
        }
        var at=state.shelfList.findIndex(function(book){return book.id===treeId;});
        if(at<0)return false;
        state.shelfIndex=at;
        openReader(treeId,getShelfCard(at),momentId,{local:true});
        openBook({local:true});
        return true;
      }
      function bindReaderActions(){
        $('#backToShelf').addEventListener('click',backToShelf);
        // #2134: 펼친 책 머리줄에도 트리 고르기 입구를 둔다 — 다섯 화면 도구 줄과 같은 한 벌(#1421)을 재사용하고,
        // 누르면 셸의 기존 트리 고르기 창이 이 단추 위에 열린다. 리더 머리줄에는 제목 자리가 없다.
        prepareTreeChoice($('.reader-head'),'shelf',null,null);
        $('#openBookButton').addEventListener('click',openBook);
        $('#closeBookButton').addEventListener('click',closeBook);
        $('#prevPage').addEventListener('click',function(){turnPage(-1);});
        $('#nextPage').addEventListener('click',function(){turnPage(1);});
        $('#rightPage').addEventListener('click',function(event){if(event.target.closest('[data-play-video]'))mountVideo();});
        bindBookDrag();
        document.addEventListener('keydown',function(event){if(!state.selectedId){if(event.key==='ArrowRight')view.move(1);if(event.key==='ArrowLeft')view.move(-1);return;}if(event.key==='Escape'&&state.open){closeBook();return;}if(state.open&&event.key==='ArrowRight')turnPage(1);if(state.open&&event.key==='ArrowLeft')turnPage(-1);});
      }
      function bind(){
        // #1495: 폭이 바뀌면 표지 크기가 달라지니 투명 단추 자리를 다시 잰다.
        if(typeof addEventListener==='function')addEventListener('resize',function(){requestAnimationFrame(function(){placeDiscoverButtons();placeBookActions();});});
        // #2711: 내 소식 창을 보고 돌아오면 전역 읽음이 남으므로, 다시 보일 때 집계를 새로 묻는다.
        if(typeof addEventListener==='function')addEventListener('focus',function(){readNewsCounts();});
        if(typeof document!=='undefined'&&typeof document.addEventListener==='function')document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')readNewsCounts();});
        if(visiting){
          for(const id of ['shelfNewTree','shelf-view-inline'])$('#'+id)?.setAttribute('hidden','');
          // 방문 중에는 주인 서재에 없는 '+ 새 트리' 빈 칸을 그리지 않는다(만들기 입구 막기).
          for(const slot of $$('.shelf-empty-slot'))slot.remove();
        }else{
          bindTreeActions();bindViewSwitch();
        }
        bindSearchActions();bindCarouselMoves();bindReaderActions();
      }
// #481: 제목 보기가 바뀌면 책장의 제목(이어 읽기·표지)도 다시 그려야 한다. 다만 날짜 표기와 같은 판정으로
// '지금 그린 값과 다르고, 기기 미러가 이미 그 값일 때'만 다시 띄운다 — 받을 때마다 새로고침하면 고리가 된다.
const renderedTitleDisplay=titleDisplayOf((()=>{try{return parent.LT41?.prefs?.titleDisplay||'both'}catch{return 'both'}})());
window.__shelfListenerInstalled=true;
if(typeof addEventListener==='function')addEventListener('message',e=>{
 if(!isShellMessage(e))return;
 if(e.data?.type===MSG.shelfView){
   ensureView();view.mount(viewCtx());
   renderShelf();
   return;
  }
  // #1495: 셸이 소개 상태를 새로 알면(서재가 뜬 뒤 확인·공유 판에서 바꿈) 카드 표시를 다시 그린다.
  // #2140: 여러 알림이 몰려 온(트리마다 확인·저장 뒤 알림) 같은 상태를 여러 번 그리지 않게 — 한 화면 지나에 한 번만 그린다.
  // 배치(서재가 뜬 뒤의 확인)가 끝난 알림이면 그린 뒤 레일에 '확인 끝남' 표시를 남긴다 — 시험·호춣이 그리기 끝남을 기다리게.
 if(e.data?.type===MSG.discoverState){
   if(e.data.batch)state.discoverBatchSeen=true;
   if(!state.discoverPaintQueued){state.discoverPaintQueued=true;requestAnimationFrame(function(){state.discoverPaintQueued=false;paintShelfDiscover();if(state.discoverBatchSeen){var rail=document.getElementById('shelfRail');if(rail)rail.dataset.ltDiscoverBatch='done';}});}
   return;}
 if(e.data?.type===MSG.shelfFilter){
   state.filter=e.data.value==='public'?'public':'all';
   paintShelfFilterInline();renderShelf();
   return;
  }
  if(e.data?.type===MSG.shelfSelectTree){
  window.__pickSeen=e.data.treeId;
  var picked=books.findIndex(b=>b.id===e.data.treeId);
  if(picked>=0){var rail=$('#shelfRail');state.shelfIndex=picked;state.shelfOffset=shelfRowLayout(state.shelfList.length,rail?rail.clientWidth:0).offsetFor(picked,state.shelfOffset||0);relayout();}
  return;
 }
 // #2286: 저장(treesSaved)·이름 바꾸기(treesRenamed)·담기(momentsSaved) 알림은 아래 공용 저장소 구독 한 벌이 받는다.
 if(e.data?.type!==MSG.titleDisplay)return;
 let mirror=null;try{mirror=localStorage.getItem('lt41.titleDisplay');}catch{}
 if(shouldReloadForTitleDisplay({value:e.data.value,rendered:renderedTitleDisplay,mirror}))location.reload();
});
 // #2286: 공용 저장소(LT41MomentStore)의 한 신호로 서재를 통째로 다시 만든다. 셸 원본(parent.LT41)에서
 // 읽은 지연 사영(LTDEMO.library)을 새로 만들고, 책마다 붙여 둔 공개 여부는 그대로 옮겨 붙는다(#1916 18번).
 // 저장 실패 때는 셸이 신호를 보내지 않으므로 책장은 원래 표지를 그대로 둔다(#984와 같다).
 function rebuildFromStore(){
  if(!globalThis.LT41MomentStore?.snapshot?.())return;
  if(!LTDEMO.refresh?.())return;
  LTDEMO.refreshLibrary();
  var booksBefore=books;
  books=buildShelf(shelfOrder(LTDEMO.library),palette,namer,shelfOpts);
  books.forEach(function(book){keepPublicFlag(book,findBook(booksBefore,book.id));});
  renderShelf();
  var openBook=getBook(state.selectedId);if(openBook&&state.open)setCover(openBook);
 }
 // 이름 바꾸기는 저장 전 로컬 값이라 표지는 건드리지 않는다(#984 저장 실패 때 원래 표지 유지). 이름만 다시 쓴다.
 function renameFromStore(){
  var fresh=globalThis.LT41MomentStore?.trees?.();
  if(!Array.isArray(fresh))return;
  if(fresh.length!==books.length){location.reload();return;}
  var changed=false;
  for(const t of fresh){
   const book=books.find(function(b){return b.id===t.id;});
   if(book&&book.name!==treeTitle(t.title)){book.name=treeTitle(t.title);changed=true;}
  }
  if(changed)renderShelf();
 }
 globalThis.LT41MomentStore?.subscribe?.(function(change){
  if(change.reason==='trees'||change.reason==='moments')rebuildFromStore();
  else if(change.reason==='renamed')renameFromStore();
 });

      mountThumbFallback(document);
      ensureView();view.mount(viewCtx());
      // #1871: 첫 그리기에 걸린 시간을 구간 기록으로 남긴다.
      var drawClock=globalThis.performance,drawStart=drawClock?drawClock.now():0;
      renderShelf();renderResumeCard();bind();if(!visiting){readPublicFlags();readNewsCounts();}
      try{drawClock?.measure('lt41:draw',{start:drawStart,end:drawClock.now()});}catch(error){}
      // #1839 1단계: 서재 위쪽 '내 순간 찾기' 입구. 로그아웃·공유 감상이면 모듈이 스스로 붙지 않는다.
      try{mountShelfMomentSearch({openMoment:openMomentInShelf,getBooks:function(){return books;}});}catch(error){}
      globalThis.LT41_viewPainted?.('shelf', visible => visible('#shelfRail .empty') ||
        (visible('#shelfRail .book-card') && (visiting || visible('#resumeStrip'))));
  }
}
