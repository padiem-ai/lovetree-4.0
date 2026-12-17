/* === V1.2 ACTUAL YOUTUBE MEDIA / SOURCE-SWITCH PATCH === */
(function(){
  // #480 L12: 썸네일은 공용 한 벌(thumb-fallback.mjs)만 쓴다. 예전에는 이 파일이 자체 SVG(youtubePreviewAsset)를
  // 돌려줬는데, board-extras.js에서 그 함수를 없애며 여기 남은 참조가 페이지 오류를 냈다. 이제 공용 후보를 쓴다.
  const V12_FALLBACK = (url) => {
    const api = window.LTThumbFallback;
    if (!api) return '';
    const list = api.thumbnailCandidates({ url: String(url || '') }, { autoLoad: true });
    return list[0] || '';
  };
  // #1060: ytimg 단계 주소 글자는 정본(youtube-id.mjs) 한 벌에서만 만든다.
  // 보드 상세의 크기 순서(maxres → hq → mq)와 onerror 대체는 그대로 두고 크기 옵션만 넘긴다.
  const stageThumb = (id, stage) => {
    const api = globalThis.LTYouTubeId || globalThis.LTThumbFallback;
    return api && typeof api.youtubeStageThumbUrl === 'function' ? api.youtubeStageThumbUrl(id, stage) : '';
  };
  const REAL_YT_TEST = '';
  function ytId(url=''){ return youtubeId(url); }
  function ytMax(url=''){ let id=ytId(url); return id?stageThumb(id,'maxresdefault'):''; }
  function ytHQ(url=''){ let id=ytId(url); return id?stageThumb(id,'hqdefault'):''; }
  function ytEmbed(url=''){ let id=ytId(url); return id?`https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0&modestbranding=1&autoplay=1`:''; }
  function isYtMoment(m){ return !!m && (m.type==='youtube' || (m.type==='video' && m.videoSource==='youtube')); }
  function originalUrl(m){ return m?.sourceUrl || m?.url || ''; }
  function ytMediaHTML(url, extra=''){
    let id=ytId(url), fallback=V12_FALLBACK(url||'VIDEO');
    if(!id) return `<div class="ytThumbWrap"><img src="${fallback}" alt="YouTube preview"><span class="ytLoadState fail">${window.LT41_I18N?.t('board.enterValidYoutubeUrl') ?? ''}</span>${extra}</div>`;
    const api=window.LTThumbFallback;
    const moment={url};
    const candidates=api?.thumbnailCandidates(moment)||[ytHQ(url)];
    const attrs=api?.thumbFallbackAttrs(moment,{candidates,mode:'cover'})||'';
    return `<div class="ytThumbWrap"><img src="${esc(candidates[0])}"${attrs} alt="" referrerpolicy="no-referrer"><span class="ytLoadState">${window.LT41_I18N?.t('board.youtubePreview') ?? ''}</span><span class="ytSourceBadge">YOUTUBE</span>${extra}</div>`;
  }
  window.__LT58YT={id:ytId,max:ytMax,hq:ytHQ,embed:ytEmbed,mediaHTML:ytMediaHTML,isYtMoment,originalUrl};
  const board=(window.LT58Board=window.LT58Board||{});
  const cards=(board.cards=board.cards||{});
  const composer=(board.composer=board.composer||{});
  cards.media={ytId,originalUrl};
  composer.realYtTest=REAL_YT_TEST;
  // #480 L12: 보드가 다시 정의하지 않고 board-extras.js의 한 벌(공용 후보의 첫 주소)을 그대로 쓴다.
  // (이 두 줄이 있으면 썸네일 주소가 화면마다 달라진다 — board-extras.js에서 온 공용 값을 덮어쓰지 않는다.)

  /* Existing sample YouTube moment now uses a real source URL. */
  moments.forEach(m=>{
    if(m.type==='youtube'){
      if(!ytId(m.url||'')) m.url=REAL_YT_TEST;
      m.sourceUrl=m.url;
      m.thumbnailUrl=ytMax(m.url);
      m.videoId=ytId(m.url);
      m.source=m.source&&m.source.includes('sample')?'YouTube · sample':m.source||'YouTube';
    }
    if(m.type==='video' && !m.videoSource) m.videoSource='local';
  });

  function addVideoSource(){return document.querySelector('input[name="addVideoSource"]:checked')?.value||'local'}
  composer.media={ytId,ytMax,isYtMoment,fallback:V12_FALLBACK,addVideoSource,mediaHTML:ytMediaHTML};

  /* Wire overwritten handlers and render actual YouTube source. */
  $('#deleteMomentBtn').onclick=()=>{const m=moments.find(x=>x.id===selected);if(!m||LTDEMO.readOnly)return;parent.postMessage({type:globalThis.LT41_MSG.deleteMoment,treeId:LTDEMO.treeId,momentId:m.id},location.origin);};
  renderCards();updateKeywordFilter();window.LT58Board.composer.formFor(addType);releaseBoardBootHold();boardStartView();applyPathHighlight();boardScope.on(window, 'DOMContentLoaded', () => {
    bootDetailPanel();
    globalThis.LT41_viewPainted?.('board', visible => {
      if (!moments.length) return visible('#viewport');
      return visible('#cardLayer .card[data-id]') && (!$('#detail').classList.contains('open') || visible('#detail.open'));
    });
  }, {once:true});
  // #627: 꼬리표 줄 모듈(tag-line.mjs)이 늦게 붙는다 — 카드 칩은 규칙이 도착하면 한 번 다시 그린다.
  boardScope.on(window, 'lt41-tagline-ready',()=>{if(moments.some(m=>(m.keywords||[]).length))renderCards()});
  // #627: 꼬리표 저장은 iframe을 다시 그리지 않는 길(boardSync)이라 답으로 카드 사본의 keywords만 바꾼다.
  boardScope.on(window, 'lt41-tags-changed',e=>{const d=e.detail||{};const idx=moments.findIndex(x=>x.id===d.momentId);const m=idx>=0?moments[idx]:null;if(m&&Array.isArray(d.keywords)&&(m.keywords||[]).join('\u0000')!==d.keywords.join('\u0000')){moments[idx]={...m,keywords:[...d.keywords]};renderCards()}});
  // #1378: 공용 썸네일·대체 그림은 유지하며 재생 클릭은 크게 보기로 이동합니다.
  const labelBoardYoutube=()=>{const l=window.LT41_I18N?.t('board.watchVideoLarge'); if(l) $('#cardLayer').querySelectorAll('.card .lt-media [data-lt-play]').forEach(b=>b.setAttribute('aria-label',l));};
  labelBoardYoutube();
  boardScope.observe(new MutationObserver(labelBoardYoutube),$('#cardLayer'),{childList:true,subtree:true});
  let boardYoutubePointer=null;
  const cardLayerYoutube=$('#cardLayer');
  cardLayerYoutube.addEventListener('pointerdown',e=>{
    const card=e.target.closest('.card[data-id]');
    if(card&&ytId(originalUrl(moments.find(m=>m.id===card.dataset.id)))){
      boardYoutubePointer={id:card.dataset.id,x:e.clientX,y:e.clientY,moved:false,thumbnail:!!e.target.closest('.lt-yt-preview')};
    }else boardYoutubePointer=null;
  },true);
  cardLayerYoutube.addEventListener('pointermove',e=>{
    if(boardYoutubePointer&&Math.hypot(e.clientX-boardYoutubePointer.x,e.clientY-boardYoutubePointer.y)>6){
      boardYoutubePointer.moved=true;
    }
  },true);
  cardLayerYoutube.addEventListener('pointercancel',()=>{boardYoutubePointer=null},true);
  boardScope.on(window, 'click',e=>{
    const card=e.target.closest('.card[data-id]');
    if(!card||!ytId(originalUrl(moments.find(m=>m.id===card.dataset.id))))return;
    const pointer=e.detail!==0&&boardYoutubePointer?.id===card.dataset.id?boardYoutubePointer:null;
    if(!e.target.closest('.lt-yt-preview,[data-lt-play]')&&!pointer?.thumbnail)return;
    if(pointer?.moved)return;
    e.preventDefault();e.stopImmediatePropagation();
    openViewer(card.dataset.id);
    boardYoutubePointer=null;
  },true);
  // A different item can replace an open lightbox in the same task. Keep one
// history entry until the entire overlay closes, rather than popping history
// during the replacement's close/open pair.
let viewerHistoryActive = false;
boardScope.on(document, 'lt-media-lightbox-open', () => {
  if (viewerHistoryActive) return;
  viewerHistoryActive = true;
  pushBoardPanel('viewer');
});
boardScope.on(document, 'lt-media-lightbox-close', () => {
  queueMicrotask(() => {
    if (document.querySelector('.lt-lightbox')) return;
    viewerHistoryActive = false;
    dismissBoardPanelHistory('viewer');
  });
});
  window.__LT58V12={...window.__LT58V11,ytId,ytMax,ytHQ,ytEmbed,isYtMoment,openViewer,openEdit,get cinema(){return typeof cinemaV11!=='undefined'?{...cinemaV11}:null},get state(){return{moments:moments.length,connections:connections.length,selected,theme:document.body.dataset.theme,ytMoments:moments.filter(isYtMoment).map(m=>({id:m.id,url:originalUrl(m),videoId:ytId(originalUrl(m)),thumb:ytMax(originalUrl(m)),source:m.videoSource||m.type}))}}};
})();
