// 바닥의 iframe 패딩에는 브라우저가 휠·끌기를 전달하지 않는다. 셸의 안전 여백에서
// 받은 입력을 현재 장의 동작면에 전달하고, 기본 스크롤은 실제 스크롤 컨테이너에 적용한다.
export function mountStageInsets(stage) {
  const doc = stage?.ownerDocument;
  if (!doc?.defaultView) return () => {};
  const win = doc.defaultView;
  const root = doc.documentElement;
  const links = doc.querySelector('.home-links');
  const header = doc.querySelector('.app-header');
  const headerActions = header?.querySelector('.header-actions');
  const news = doc.getElementById('updates-card');
  const compactNews = win.matchMedia('(max-width:520px) and (max-height:840px)');
  const banner = doc.getElementById('notice-banner');
  const pointers = new Map();
  let suppressClick = null;
  let observedCaption = null;
  let liftRechecks = null;

  function syncCompactNews() {
    if (!compactNews.matches || !doc.body.classList.contains('home-screen') || !headerActions || !news?.getClientRects().length) return;
    const theme = doc.getElementById('theme-toggle')?.getBoundingClientRect();
    if (!theme?.width) return;
    // 헤더 묶음이 display:contents여도 단추의 실제 자리로 잰다. 떠 있는 ＋ 단추는 이 줄에 없다.
    let rightGroupLeft = theme.left;
    for (const el of headerActions.children) {
      const r = el.getBoundingClientRect();
      if (r.width && r.top < theme.bottom && r.bottom > theme.top) rightGroupLeft = Math.min(rightGroupLeft, r.left);
    }
    const end = rightGroupLeft - 8;
    const brandRight = header.querySelector('.brand')?.getBoundingClientRect().right || 0;
    const inset = (win.innerWidth - end) + 'px';
    const below = end - news.offsetWidth < brandRight + 4;
    if (news.style.getPropertyValue('--lt-news-compact-right') !== inset) news.style.setProperty('--lt-news-compact-right', inset);
    news.toggleAttribute('data-lt-news-below', below);
  }

  function sync() {
    syncCompactNews();
    const caption = doc.getElementById('lt-visitor-caption');
    if (caption !== observedCaption) {
      if (observedCaption) observer.unobserve(observedCaption);
      if (caption) observer.observe(caption);
      observedCaption = caption;
    }
    const row = links?.getBoundingClientRect();
    // 아래 줄이 화면에 고정된 경우에만 그 높이만큼 여백을 둔다. 여정에서는 흐름 안에 있어 겹치지 않는다(#1819).
    const reservesLinks = doc.body.matches('.home-screen, .share-visitor, .lt-journey') && row?.height &&
      win.getComputedStyle(links).visibility !== 'hidden' && win.getComputedStyle(links).position === 'fixed';
    const bannerHeight = banner && !banner.hidden && banner.getClientRects().length ? banner.getBoundingClientRect().height : 0;
    root.style.setProperty('--lt-stage-top', stage.getBoundingClientRect().top + 'px');
    root.style.setProperty('--lt-safe-top', ((caption?.getBoundingClientRect().height || 0) + bannerHeight) + 'px');
    const linkInset=reservesLinks?row.height+parseFloat(win.getComputedStyle(links).bottom):0;
    const countInset=parseFloat(win.getComputedStyle(stage).getPropertyValue('--lt-home-count-inset'))||0;
    // #2213: 방문 담기 막대는 화면 오른쪽 아래에 고정된다. 막대가 보이는 동안에는 그 윗변까지가
    // 화면의 실제 바닥이므로 안전 여백에 막대가 차지한 아래 띠를 더한다 — 화면 iframe은 그 띠에
    // 아예 그리지 않고(#stage>iframe padding-bottom), 그 띠에는 터치 장벽(#stage::after)이 깐다.
    // 막대는 모든 방문 화면에 뜨지만 지부는 막대에 덮이는 줄이 있는 화면만 자리를 비운다:
    // 서재 마지막 줄 이름(#2213)과 방문 책의 쪽 넘김 줄·한마디 줄(#2243)이다.
    // 책은 세로로 충분한 화면(높이 600 이상 — 책 최소 높이 500 + 넘김 줄)에만 비운다.
    // 휴대폰 세로(#2243, 폭 600 이하)의 책은 막대를 우하단 '담기' 단추 하나로 접어(data-book-fab) 띠를 비우지 않는다.
    // 짧은 가로 화면(844×390·740×360)은 #1805가 영상 틀 120픽셀까지 빈틈없이 잰 자리라
    // 막대 띠를 비울 여분이 없어 이전과 같이 화면 끝까지 쓴다. 보드·지도도 같다(#1780).
    // 보이는 장의 주소로 가른다.
    const saveBar=doc.querySelector('.visit-tree-save-actions');
    const saveBarRect=saveBar&&!saveBar.hidden&&saveBar.getClientRects().length?saveBar.getBoundingClientRect():null;
    const visibleFrame=stage.querySelector('#view:not([hidden])');
    const frameHref=visibleFrame?.contentWindow?.location?.href||'';
    const onBookshelf=/track32-bookshelf\.html/.test(frameHref);
    const onBook=/track59-sketchbook\.html/.test(frameHref);
    const bookFab=onBook&&win.innerWidth<=600&&win.innerHeight>win.innerWidth;
    const onBookTall=onBook&&win.innerHeight>=600&&!bookFab;
    if(saveBar) saveBar.toggleAttribute('data-book-fab',bookFab);
    const saveInset=saveBarRect&&(onBookshelf||onBookTall)?Math.max(0,win.innerHeight-saveBarRect.top):0;
    // 휴대폰 방문 책: 쪽 넘김 줄(이어 보기 포함)과 우하단 '담기' 단추가 닿으면 단추를 줄과 12px
    // 띄운다. 줄은 스크롤 위치에 따라 움직이므로 지금 자리와 끝까지 스크롤한 자리를 모두 보고,
    // 아래에 넣는 자리를 먼저 고른다. 책 자체 높이는 그대로 둔다(#2243 자리 그대로).
    if(bookFab){
      const fab=doc.querySelector('.visit-tree-save-fab');
      const pill=visibleFrame?.contentDocument?.querySelector('.nav-pill');
      if(fab&&pill&&fab.getClientRects().length){
        const frameRect=visibleFrame.getBoundingClientRect();
        const frameStyle=win.getComputedStyle(visibleFrame);
        const absRect=()=>{const r=pill.getBoundingClientRect();return{top:frameRect.top+visibleFrame.clientTop+parseFloat(frameStyle.paddingTop)+r.top,bottom:frameRect.top+visibleFrame.clientTop+parseFloat(frameStyle.paddingTop)+r.bottom,height:r.height};};
        const scroller=visibleFrame.contentDocument.scrollingElement;
        const prevScroll=scroller?scroller.scrollTop:0;
        const nowRect=absRect();
        if(scroller) scroller.scrollTop=scroller.scrollHeight;
        const endRect=absRect();
        if(scroller) scroller.scrollTop=prevScroll;
        fab.style.bottom='';
        const fabRect=fab.getBoundingClientRect();
        let lifted='';
        if(nowRect.height>0&&endRect.height>0){
          const maxBottom=Math.max(nowRect.bottom,endRect.bottom);
          const minTop=Math.min(nowRect.top,endRect.top);
          const touching=maxBottom>fabRect.top-12&&minTop<fabRect.bottom+12;
          if(touching){
            const belowTop=maxBottom+12;
            const bottomPx=belowTop+48<=win.innerHeight-4?win.innerHeight-(belowTop+48):win.innerHeight-(minTop-12);
            lifted=Math.max(0,bottomPx)+'px';
          }
        }
        if(fab.style.bottom!==lifted) fab.style.bottom=lifted;
      }
    }else{
      const fab=doc.querySelector('.visit-tree-save-fab');
      if(fab&&fab.style.bottom) fab.style.bottom='';
    }
    // #2283: 방문 서재에서는 막대가 늦게 보여도 아래 여백이 처음부터 같게 — 막대 높이+아래 여백을 예약한다.
    const visitShelfReserve=root.hasAttribute('data-lt-visit-shelf-entry')&&win.innerWidth>780?72:0;
    root.style.setProperty('--lt-safe-bottom',Math.max(linkInset,countInset,saveInset,visitShelfReserve)+'px');

    // 안전 영역은 셸에서 계산하고, 각 장은 이 값을 자기 스크롤 끝에서 쓴다.
    const fabEndSpace = '--lt-fab-end-space';
    const endSpace = win.getComputedStyle(doc.body).getPropertyValue(fabEndSpace).trim();
    for (const frame of stage.querySelectorAll(':scope > iframe')) {
      const style = frame.contentDocument?.documentElement?.style;
      if (style && style.getPropertyValue(fabEndSpace) !== endSpace) style.setProperty(fabEndSpace, endSpace);
    }
  }

  function point(event, frame, child) {
    const rect = frame.getBoundingClientRect();
    const style = win.getComputedStyle(frame);
    const x = event.clientX - rect.left - frame.clientLeft - parseFloat(style.paddingLeft);
    const y = event.clientY - rect.top - frame.clientTop - parseFloat(style.paddingTop);
    return {
      clientX: Math.max(0, Math.min(child.defaultView.innerWidth - 1, x)),
      clientY: Math.max(0, Math.min(child.defaultView.innerHeight - 1, y))
    };
  }

  function surface(event) {
    if (event.target !== stage && !links?.contains(event.target)) return null;
    const frame = stage.querySelector('#view:not([hidden])');
    const child = frame?.contentDocument;
    if (!child?.defaultView || !parseFloat(win.getComputedStyle(frame).paddingBottom)) return null;
    const xy = point(event, frame, child);
    const board = child.getElementById('viewport');
    const map = child.querySelector('canvas#stage');
    const target = board || map || child.elementFromPoint(xy.clientX, xy.clientY);
    if (!target) return null;
    let scroll = target;
    while (scroll && !(scroll.scrollHeight > scroll.clientHeight &&
      /auto|scroll/.test(child.defaultView.getComputedStyle(scroll).overflowY))) scroll = scroll.parentElement;
    return {frame, child, target, scroll: scroll || child.scrollingElement};
  }

  doc.addEventListener('wheel', event => {
    const state = surface(event);
    if (!state) return;
    const {child, target, scroll, frame} = state;
    const forwarded = new child.defaultView.WheelEvent('wheel', {
      bubbles:true, cancelable:true, ...point(event, frame, child),
      deltaX:event.deltaX, deltaY:event.deltaY, deltaMode:event.deltaMode,
      ctrlKey:event.ctrlKey, shiftKey:event.shiftKey, altKey:event.altKey, metaKey:event.metaKey
    });
    // 넓은 보드·지도는 직접 확대하고 preventDefault 한다. 좁은 보드의
    // #viewport.board-scroll은 원래 브라우저의 기본 휠 스크롤을 사용한다.
    if (target.dispatchEvent(forwarded) && scroll && !event.ctrlKey) {
      const unit = event.deltaMode === 1 ? parseFloat(child.defaultView.getComputedStyle(scroll).lineHeight) || 16 :
        event.deltaMode === 2 ? scroll.clientHeight : 1;
      scroll.scrollBy(event.deltaX * unit, event.deltaY * unit);
    }
    event.preventDefault();
  }, {capture:true, passive:false});

  function sendPointer(type, event, state, xy) {
    const forwarded = new state.child.defaultView.PointerEvent(type, {
      bubbles:true, cancelable:true, ...xy, pointerId:event.pointerId, pointerType:event.pointerType,
      isPrimary:event.isPrimary, button:event.button, buttons:event.buttons, pressure:event.pressure
    });
    state.target.dispatchEvent(forwarded);
  }

  doc.addEventListener('pointerdown', event => {
    suppressClick = null;
    if (event.button !== 0) return;
    const state = surface(event);
    if (!state) return;
    state.link = event.target.closest('.home-links > *');
    state.x = event.clientX;
    state.y = state.lastY = event.clientY;
    state.start = point(event, state.frame, state.child);
    state.pointerId = event.pointerId;
    state.dragging = !state.link;
    pointers.set(event.pointerId, state);
    // 같은 셸 요소에서 끝까지 받는다. 링크에 짧게 눌렀다 떼면 원래 click이 간다.
    event.target.setPointerCapture(event.pointerId);
    if (state.dragging) sendPointer('pointerdown', event, state, state.start);
  }, true);

  doc.addEventListener('pointermove', event => {
    const state = pointers.get(event.pointerId);
    if (!state) return;
    if (state.frame.hidden || state.child !== state.frame.contentDocument) {
      pointers.delete(event.pointerId);
      return;
    }
    if (!state.dragging) {
      if (Math.hypot(event.clientX - state.x, event.clientY - state.y) <= 6) return;
      state.dragging = true;
      sendPointer('pointerdown', event, state, state.start);
    }
    if (event.pointerType === 'touch' && state.scroll) state.scroll.scrollTop += state.lastY - event.clientY;
    state.lastY = event.clientY;
    sendPointer('pointermove', event, state, point(event, state.frame, state.child));
    event.preventDefault();
  }, true);

  function finish(event) {
    const state = pointers.get(event.pointerId);
    if (!state) return;
    pointers.delete(event.pointerId);
    if (!state.dragging) return;
    if (state.child === state.frame.contentDocument) sendPointer(event.type, event, state, point(event, state.frame, state.child));
    if (event.type === 'pointerup') suppressClick = state.link;
  }
  doc.addEventListener('pointerup', finish, true);
  doc.addEventListener('pointercancel', event => {
    if (event.pointerType !== 'touch') return finish(event);
    const state = pointers.get(event.pointerId);
    if (!state) return;
    if (!state.dragging) {
      pointers.delete(event.pointerId);
      return;
    }
    // 브라우저가 기본 스크롤을 넘겨받으면 pointermove는 끊기지만 touchmove는 계속 온다.
    state.cancelled = true;
    if (state.child === state.frame.contentDocument) sendPointer(event.type, event, state, point(event, state.frame, state.child));
  }, true);
  doc.addEventListener('touchmove', event => {
    for (const touch of event.changedTouches) {
      const state = [...pointers.values()].find(pointer => pointer.touchId === touch.identifier);
      if (!state?.cancelled || !state.dragging) continue;
      if (state.frame.hidden || state.child !== state.frame.contentDocument) {
        pointers.delete(state.pointerId);
        continue;
      }
      if (state.scroll) state.scroll.scrollTop += state.lastY - touch.clientY;
      state.lastY = touch.clientY;
      event.preventDefault();
    }
  }, {capture:true, passive:false});
  for (const type of ['touchend', 'touchcancel']) doc.addEventListener(type, event => {
    for (const touch of event.changedTouches) {
      const state = [...pointers.values()].find(pointer => pointer.touchId === touch.identifier);
      if (!state) continue;
      if (type === 'touchend' && state.dragging) suppressClick = state.link;
      pointers.delete(state.pointerId);
    }
  }, true);
  doc.addEventListener('touchstart', event => {
    for (const touch of event.changedTouches) {
      const state = [...pointers.values()].find(pointer => pointer.touchId === undefined &&
        Math.hypot(pointer.x - touch.clientX, pointer.y - touch.clientY) <= 1);
      if (state) state.touchId = touch.identifier;
    }
  }, true);
  doc.addEventListener('click', event => {
    if (suppressClick?.contains(event.target) && event.detail !== 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    suppressClick = null;
  }, true);

  const observer = new ResizeObserver(sync);
  for (const el of [stage, header, headerActions, news, links, banner]) if (el) observer.observe(el);
  stage.addEventListener('load', () => {
    sync();
    // 글꼴·그림이 늦게 자리 잡으면 쪽 넘김 줄 위치가 움직인다 — 처음 몇 초는 되풀이해 단추를 다시 잰다.
    if (liftRechecks) clearTimeout(liftRechecks);
    let passes = 0;
    const recheck = () => { sync(); if (++passes < 25) liftRechecks = win.setTimeout(recheck, 200); };
    liftRechecks = win.setTimeout(recheck, 200);
  }, true);
  new MutationObserver(sync).observe(doc.body, {attributes:true, attributeFilter:['class','data-fab-lift','data-member','hidden'], subtree:true});
  sync();
  return sync;
}
