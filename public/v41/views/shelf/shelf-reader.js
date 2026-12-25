// 내 트리(책장) 읽기(펼침·장 넘김·끌기) 화면 동작 (#231 후속, 2026-11-09).
// views/shelf/shelf.js 안에 있던 함수를 그대로 옮겼다 — 조건·문구·id·순서 변경 0.
// 화면(DOM)을 다루므로 node에서는 createReader(가짜 DOM)로 시험한다.
import { escapeShelf, leftPageMarkup, pageMeta, pageTarget, rightPageMarkup, youtubeId as youtubeIdOf } from './shelf-model.mjs';
import { normalizeBookDisplay } from '../../domain.mjs';
import { coverFallbackAttrs } from '../../thumb-fallback.mjs';
import { mountExpandControls } from '../../yt-expand.mjs';
import { t } from '../../i18n/index.mjs';

export function createReader(deps) {
  const { $, $$, state, getBook, showToast, save, renderShelf, getShelfCard, onOpenTree, onBackToShelf } = deps;
  // #1920 3: 표지 끌기 상태. shelf.js 가 만든 drag 는 이 파일로 넘어오지 않아 끌 때마다 'drag is not defined' 예외로 죽었다 — 쓰는 곳(bindBookDrag)이 직접 가진다.
  const drag = { active: false, mode: '', startX: 0, startY: 0, moved: false, startProgress: 0 };
  const esc = escapeShelf;
  const leftMarkup = leftPageMarkup, rightMarkup = rightPageMarkup;
  const youtubeId = (url) => youtubeIdOf(url, window.LTMedia && window.LTMedia.describe);
  // #1094: 서재에서 책을 누르면 고른 방식으로 곧바로 연다(중간 화면 없음).
  // 부모의 계정 값(셸 prefs.bookDisplay) → 기기 미러(lt41.bookDisplay) → 기본 책 순으로 읽는다.
  function shelfBookDisplay() {
    try {
      const saved = (typeof parent !== 'undefined' && parent && parent.LT41 && parent.LT41.prefs) ? parent.LT41.prefs.bookDisplay : null;
      if (saved === 'book' || saved === 'list') return normalizeBookDisplay(saved);
    } catch {}
    try {
      const mirror = localStorage.getItem('lt41.bookDisplay');
      if (mirror === 'book' || mirror === 'list') return normalizeBookDisplay(mirror);
    } catch {}
    return 'book';
  }
  // #1631: 부모가 방문자 자신의 계정·기기 설정을 판정해 준다.
  function shelfOpenMode() {
    try { const value = parent.document.documentElement.dataset.ltShelfOpenMode; if (value === 'preview' || value === 'direct') return value; } catch {}
    try { return localStorage.getItem('lt41.shelfOpenMode') === 'direct' ? 'direct' : 'preview'; } catch { return 'preview'; }
  }
  function openBookInShell(book, index) {
    const chapter = book.chapters[Math.max(0, index)];
    const demo = (typeof LTDEMO !== 'undefined') ? LTDEMO : null;
    if (!chapter || !demo || typeof demo.openBook !== 'function') return false;
    demo.openBook(chapter.id, book.id);
    return true;
  }

  function setCover(book) {
        var cover=$('#bookCoverFace');
        // #2017 시험 보기: 영상 썸네일 표지(coverVideo는 스위치가 켜졌을 때만 참)는 그림을 어둡게 누르지 않고 글자를 올리지 않는다.
        cover.classList.toggle('is-video-cover',!!book.coverVideo);
        cover.style.setProperty('--cover',book.color);
        cover.style.setProperty('--cover-accent',book.accent);
        // --tilt 기본값(0deg)과 같은 대입은 뺀다(#886) — 표지 면의 자세는 --cover-angle만 쓴다.
        // #256-3: 디자인 표지는 책장과 같은 판정(shelf-model coverChoice) 결과를 쓴다. 없으면 속성을 뺀다(기존 화면 변화 0).
        if(book.design)cover.setAttribute('data-cover-design',book.design);else cover.removeAttribute('data-cover-design');
        var coverMedia=$('#coverMedia');if(book.coverMedia){var cands=book.coverCandidates&&book.coverCandidates.length?book.coverCandidates:[book.coverMedia];coverMedia.setAttribute('data-lt-candidates',JSON.stringify(cands));coverMedia.setAttribute('data-lt-cand-index','0');coverMedia.setAttribute('data-lt-fallback-mode','cover');if(coverMedia.dataset)delete coverMedia.dataset.ltThumbSettled;coverMedia.src=book.coverMedia;coverMedia.hidden=false;}else{coverMedia.hidden=true;coverMedia.removeAttribute('src');coverMedia.removeAttribute('data-lt-candidates');}
        cover.querySelector('.cover-symbol span').textContent=book.symbol;
        $('#coverTitle').textContent=book.name;
        $('#coverTitle').textContent=book.name;
        $('#coverBack').innerHTML=esc(t('shelf.recordOfMoments'))+'<br /><small>'+esc(t('shelf.nextChapterOf', { name: book.name }))+'</small>';
        $('#readerLabel').textContent=t('shelf.bookWord');
        $('#stageBookCode').textContent=t('shelf.recordOfMoments');
        $('#readerEyebrow').textContent=t('shelf.bookWord');
        $('#readerTitle').textContent=t('shelf.readerTitle', { name: book.name });
        $('#readerDescription').textContent=book.description;
        $('#chapterCount').textContent=t('shelf.metaCount', { count: book.chapters.length });
      }
  function renderChapterList(book) {
        $('#chapterList').innerHTML=book.chapters.map(function(chapter,index){
          var nodeValue = index%2?book.accent:book.color;
          var nodeMatch = String(nodeValue||'').match(/--lt-cover-(\d)/);
          return '<button class="chapter-item '+(index===state.chapterIndex?'active':'')+(nodeMatch?' chapter-node-'+nodeMatch[1]:'')+'" type="button" data-index="'+index+'"><span class="num">'+String(index+1).padStart(2,'0')+'</span><span><strong>'+esc(chapter.title)+'</strong><small>'+esc(chapter.mood||t('emotion.unpicked'))+'</small></span><span class="arrow">›</span></button>';
        }).join('');
        $$('#chapterList [data-index]').forEach(function(item){item.addEventListener('click',function(){var index=Number(item.dataset.index);if(state.open){turnPage(index>state.chapterIndex?1:-1,index);}else if(shelfBookDisplay()==='list'&&openBookInShell(book,index)){state.chapterIndex=index;save();}else{state.chapterIndex=index;save();renderChapterList(book);showToast(t('shelf.chapterPicked', { index: String(index+1).padStart(2,'0') }));}});});
      }
  function clearVideo() {
        $$('#rightPage iframe, #sheetFront iframe, #sheetBack iframe').forEach(function(frame){frame.remove();});
      }
  function renderPage(book) {
        clearVideo();
        $('#leftPage').innerHTML=leftMarkup(book,state.chapterIndex);
        $('#rightPage').innerHTML=rightMarkup(book,state.chapterIndex);
        $('#underPage').innerHTML=state.chapterIndex<book.chapters.length-1?rightMarkup(book,state.chapterIndex+1):rightMarkup(book,state.chapterIndex);
        $('#underPage').classList.add('hidden');
        var meta=pageMeta(state.chapterIndex, book.chapters.length);
        $('#pageCounter').textContent=meta.counter;
        $('#prevPage').disabled=meta.prevDisabled;
        $('#nextPage').disabled=meta.nextDisabled;
      }
  function mountVideo() {
        var book=getBook(state.selectedId);
        if(!book||state.pageTurning)return;
        var chapter=book.chapters[state.chapterIndex];
        var id=youtubeId(chapter.url);
        if(!id){
          // #791: 틱톡 순간은 공용 크게 보기(틱톡 재생기)로 연다. #791 2단계: 비메오도 공용 크게 보기(가로)로 연다.
          var sourceInfo=window.LTMedia&&LTMedia.describe(chapter.url||'');
          if(sourceInfo&&sourceInfo.kind==='tiktok'){LTMedia.openLightbox(chapter.url,chapter.title,true);return;}
          if(sourceInfo&&sourceInfo.kind==='vimeo'){LTMedia.openLightbox(chapter.url,chapter.title,false,{startSeconds:chapter.startSeconds,endSeconds:chapter.endSeconds,thumbnail:chapter.mediaMetadata?.thumbnail||chapter.mediaMetadata?.thumbnailUrl||''});return;}
          showToast(t('shelf.noYoutubeId'));return;
        }
        clearVideo();
        var holder=$('#rightPage [data-video-holder]');
        if(!holder)return;
        var frame=document.createElement('iframe');
        frame.id='pageVideo';
        frame.className=/youtube\.com\/shorts/i.test(chapter.url||'')?'is-short':'';
        frame.title=chapter.title;
        frame.allow='autoplay; encrypted-media; picture-in-picture';
        frame.allowFullscreen=true;
        frame.src='https://www.youtube.com/embed/'+id+'?autoplay=1&rel=0';
        // #833: 서재 읽기 재생 칸도 모서리 단추로 크게 본다(안 되면 덮는 창).
        holder.innerHTML='';
        const cell=mountExpandControls(holder,{url:chapter.url,openUrl:chapter.url,title:chapter.title,vertical:/youtube\.com\/shorts/i.test(chapter.url||''),lightbox:(u,t,v)=>window.LTMedia&&LTMedia.openLightbox(u,t,v)});
        cell.stage.appendChild(frame);
      }
  function applyOpenProgress() {
        var book3d=$('#book3d');
        if(!book3d)return;
        var progress=state.open?1:Math.max(0,Math.min(1,state.openProgress));
        book3d.classList.toggle('open',state.open);
        book3d.style.setProperty('--open-progress',progress);
        book3d.style.setProperty('--cover-angle',(-165*progress)+'deg');
        book3d.style.setProperty('--page-opacity',progress);
        book3d.style.setProperty('--body-rotate',(state.open?0:(-9+9*progress))+'deg');
        book3d.style.setProperty('--book-lift',(28*progress)+'px');
      }
  function animateOpenProgress(target,done) {
        var book3d=$('#book3d');
        if(!book3d){if(done)done();return;}
        var start=state.openProgress;
        var started=Date.now();
        var duration=720;
        book3d.classList.add('dragging');
        function frame(){
          var progress=Math.min(1,(Date.now()-started)/duration);
          var eased=progress<.5?2*progress*progress:1-Math.pow(-2*progress+2,2)/2;
          state.openProgress=start+(target-start)*eased;
          applyOpenProgress();
          if(progress<1){requestAnimationFrame(frame);return;}
          state.openProgress=target;
          book3d.classList.remove('dragging');
          applyOpenProgress();
          if(done)done();
        }
        requestAnimationFrame(frame);
      }
  function renderReader() {
        var book=getBook(state.selectedId);
        if(!book)return;
        if(state.chapterIndex>=book.chapters.length)state.chapterIndex=0;
        setCover(book);
        renderChapterList(book);
        if(state.open||state.openProgress>0)renderPage(book);
        applyOpenProgress();
        $('#openBookButton').classList.toggle('hidden',state.open);
        $('#closeBookButton').classList.toggle('hidden',!state.open);
        $('#readerHint').textContent=state.open?t('shelf.hintOpen'):t('shelf.hintClosed');
      }
  function animateSharedBook(fromRect,toRect,done) {
        if(!fromRect||!toRect){if(done)done();return;}
        var source=document.createElement('div');
        source.className='transfer-book';
        var cover=document.createElement('div');
        cover.className='book-cover';
        cover.style.setProperty('--cover',getBook(state.selectedId)?.color||'#6b5873');
        if(selected?.design)cover.setAttribute('data-cover-design',selected.design);
        var selected=getBook(state.selectedId);cover.innerHTML=(selected?.coverMedia?'<img class="book-cover-media" src="'+esc(selected.coverMedia)+'"'+coverFallbackAttrs(selected.coverCandidates||[selected.coverMedia])+' alt="" referrerpolicy="no-referrer">':'')+'<span class="cover-symbol"><span>'+esc(selected?.symbol||'♡')+'</span></span><strong class="cover-title">'+esc(selected?.name||'LoveTree')+'</strong>';
        source.appendChild(cover);
        document.body.appendChild(source);
        function place(rect){source.style.left=rect.left+'px';source.style.top=rect.top+'px';source.style.width=rect.width+'px';source.style.height=rect.height+'px';}
        place(fromRect);
        source.classList.add('is-lifting');
        requestAnimationFrame(function(){requestAnimationFrame(function(){place(toRect);source.classList.remove('is-lifting');source.classList.add('is-landed');});});
        var finished=false;
        function finish(){if(finished)return;finished=true;source.remove();if(done)done();}
        source.addEventListener('transitionend',finish,{once:true});
        setTimeout(finish,820);
      }
  // #1839 1단계: 찾기 결과에서 부르면 momentId로 그 장을 고르고, 셸의 책 화면으로 건너뛰지 않고
  // 이 서재 안에서 연다(local). 뒤로 가기로 돌아오면 찾기 결과가 그대로 남아 있다.
  function openReader(id,sourceCard,momentId,options) {
        var book=getBook(id);
        if(!book)return;
        // #2711: 책을 열면 그 트리 새 반응을 본 것으로 남긴다(셸이 기기 저장 시각으로 받는다).
        if(typeof onOpenTree==='function')onOpenTree(id);
        var local=!!(options&&options.local);
        var wanted=momentId?book.chapters.findIndex(function(chapter){return chapter.id===momentId;}):book.chapters.findIndex(m=>m.id===LTDEMO.get());
        state.selectedId=id;state.shelfIndex=Math.max(0,state.shelfList.findIndex(function(item){return item.id===id;}));state.chapterIndex=Math.max(0,wanted);state.open=false;state.openProgress=0;save();
        var display=local?'preview':shelfOpenMode();
        // #1094 목록 방식: 중간 화면(표지 애니메이션)을 거치지 않고 표지+순간 목록을 곧바로 보인다.
        if(display==='preview'){
          $('#shelfScreen').classList.add('is-covered');
          $('#shelfScreen').classList.remove('is-leaving');
          $('#readerScreen').classList.add('active');
          $('#readerScreen').classList.remove('is-preparing');
          renderReader();
          return;
        }
        // #1094 책 방식: 표지+순간 목록 화면을 한 장도 그리지 않고 책으로 곧바로 간다(중간 화면 표시 0회).
        // 셸이 없으면 예전처럼 표지 애니메이션을 거친다(바탕 화면은 그대로 둔다).
        if(typeof LTDEMO!=='undefined'&&LTDEMO&&typeof LTDEMO.openBook==='function'){
          LTDEMO.openBook(book.chapters[state.chapterIndex].id,book.id);
          return;
        }
        var source=sourceCard&&sourceCard.querySelector('.book-cover');
        var sourceRect=source?source.getBoundingClientRect():null;
        $('#shelfScreen').classList.add('is-leaving');
        $('#readerScreen').classList.add('active','is-preparing');
        renderReader();
        var targetRect=$('#bookCoverFace').getBoundingClientRect();
        animateSharedBook(sourceRect,targetRect,function(){
          // #984: 애니메이션이 끝나면 리더 숨김을 먼저 푼다 — 책 화면으로의 넘어감이 늦어도 읽던 책이 보인다
          // (예전에는 넘어감을 기다리며 리더가 숨김(is-preparing)으로 남아, 표지 라이브 갱신도 볼 수 없었다).
          $('#readerScreen').classList.remove('is-preparing');
          if(LTDEMO.openBook){LTDEMO.openBook(book.chapters[state.chapterIndex].id,book.id);return;}
          $('#shelfScreen').classList.add('is-covered');
          $('#shelfScreen').classList.remove('is-leaving');
          window.scrollTo({top:0,behavior:'smooth'});
        });
      }
  function backToShelf() {
        var book=getBook(state.selectedId);
        if(!book){$('#readerScreen').classList.remove('active');return;}
        clearVideo();
        state.open=false;state.openProgress=0;state.pageTurning=false;
        $('#turnSheet').className='sheet';
        renderReader();
        var sourceRect=$('#bookCoverFace').getBoundingClientRect();
        $('#readerScreen').classList.add('is-preparing');
        $('#shelfScreen').classList.remove('is-covered');
        renderShelf();
        // #2711: 돌아오면 새 반응 집계를 다시 묻는다(열어 본 트리는 그 시각 이후만 센다).
        if(typeof onBackToShelf==='function')onBackToShelf();
        var target=getShelfCard(state.shelfIndex);
        var targetRect=target?target.querySelector('.book-cover').getBoundingClientRect():null;
        animateSharedBook(sourceRect,targetRect,function(){
          $('#readerScreen').classList.remove('active','is-preparing');
          state.selectedId=null;save();
          $('#crumbLabel').textContent=t('shelf.titleWord');
          window.scrollTo({top:0,behavior:'smooth'});
        });
      }
  function openBook(options) {
        var book=getBook(state.selectedId);
        if(!book||state.open)return;
        // #1094 목록 방식에서 '책 열기'는 셸의 책으로 곧바로 간다(바탕 화면은 3D 책으로 열린다).
        // #1839: 찾기 결과에서 온 열기는 이 서재 안에서 펼친다(뒤로 가기로 결과에 돌아오게).
        if(!(options&&options.local)&&openBookInShell(book,state.chapterIndex)){save();return;}
        renderPage(book);
        animateOpenProgress(1,function(){
          state.open=true;state.openProgress=1;save();renderReader();
          showToast(t('shelf.bookOpened'));
        });
      }
  function closeBook() {
        var book=getBook(state.selectedId);
        if(!book)return;
        clearVideo();
        state.pageTurning=false;
        $('#turnSheet').className='sheet';
        animateOpenProgress(0,function(){state.open=false;state.openProgress=0;save();renderReader();});
      }
  function turnPage(direction,forcedIndex) {
        var book=getBook(state.selectedId);
        if(!book||state.pageTurning)return;
        if(!state.open){openBook();return;}
        var next=pageTarget(state.chapterIndex, book.chapters.length, direction, forcedIndex);
        if(next===null){showToast(typeof forcedIndex==='number'||state.chapterIndex+direction<0?t('shelf.firstMomentToast'):t('shelf.lastMomentToast'));return;}
        var current=state.chapterIndex;
        var forward=next>current;
        clearVideo();
        var sheet=$('#turnSheet');
        sheet.className='sheet';
        if(forward){
          $('#leftPage').innerHTML=leftMarkup(book,current);
          $('#rightPage').innerHTML=rightMarkup(book,next);
          $('#underPage').classList.remove('hidden');
          $('#underPage').innerHTML=rightMarkup(book,next);
          $('#sheetFront').innerHTML=rightMarkup(book,current);
          $('#sheetBack').innerHTML=leftMarkup(book,next);
          void sheet.offsetWidth;
          sheet.className='sheet turn-next';
        }else{
          $('#leftPage').innerHTML=leftMarkup(book,next);
          $('#rightPage').innerHTML=rightMarkup(book,next);
          $('#underPage').classList.add('hidden');
          $('#sheetFront').innerHTML=leftMarkup(book,current);
          $('#sheetBack').innerHTML=rightMarkup(book,next);
          void sheet.offsetWidth;
          sheet.className='sheet turn-prev';
        }
        state.pageTurning=true;
        setTimeout(function(){
          state.chapterIndex=next;state.pageTurning=false;sheet.className='sheet';renderPage(book);renderChapterList(book);save();
        },840);
      }

  function bindBookDrag() {
        var book3d=$('#book3d');
        book3d.addEventListener('pointerdown',function(event){
          if(!state.open&& !event.target.closest('.book-cover-face'))return;
          if(state.open&&event.target.closest('button, a'))return;
          drag.active=true;drag.mode=state.open?'page':'cover';drag.startX=event.clientX;drag.startY=event.clientY;drag.moved=false;drag.startProgress=state.openProgress;
          book3d.classList.add('dragging');book3d.setPointerCapture(event.pointerId);
        });
        book3d.addEventListener('pointermove',function(event){
          if(!drag.active)return;
          var dx=event.clientX-drag.startX,dy=event.clientY-drag.startY;
          if(Math.abs(dx)>5||Math.abs(dy)>5)drag.moved=true;
          if(drag.mode==='cover'){
            var progress=drag.startProgress+(dx>=0?dx/220:dx/900);
            state.openProgress=Math.max(0,Math.min(1,progress));
            applyOpenProgress();
          }else{
            book3d.style.setProperty('--body-rotate',(dx*.07)+'deg');
            book3d.style.setProperty('--body-tilt',(-dy*.04)+'deg');
          }
        });
        book3d.addEventListener('pointerup',function(event){
          if(!drag.active)return;
          var dx=event.clientX-drag.startX,mode=drag.mode,progress=state.openProgress;
          drag.active=false;book3d.classList.remove('dragging');
          book3d.style.removeProperty('--body-rotate');book3d.style.removeProperty('--body-tilt');
          if(mode==='cover'){
            if(progress>=.45){openBook();return;}
            animateOpenProgress(0,function(){if(dx<0)showToast(t('shelf.coverRightOnly'));});
            return;
          }
          if(Math.abs(dx)>55)turnPage(dx<0?1:-1);
        });
        book3d.addEventListener('pointercancel',function(){drag.active=false;book3d.classList.remove('dragging');book3d.style.removeProperty('--body-rotate');book3d.style.removeProperty('--body-tilt');if(drag.mode==='cover')animateOpenProgress(0);});
      }
  return { setCover, renderChapterList, clearVideo, renderPage, mountVideo, applyOpenProgress, animateOpenProgress, renderReader, animateSharedBook, openReader, backToShelf, openBook, closeBook, turnPage, bindBookDrag, shelfBookDisplay, openBookInShell };
}
