boardScope.on(window, 'resize', boardResize);

window.LT58Board.cards.renderInitial();
window.LT58Board.composer.formInitial(addType);
scheduleBoardStartView(40);

window.__LT58 = {
  moments,
  get connections() { return connections; },
  get state() {
    return {
      moments: moments.length,
      connections: connections.length,
      view: { ...view },
      selected,
      cinema
    };
  },
  fitAll,
  startCinema: window.LT58Board.cinema.startInitial,
  selectMoment: window.LT58Board.selection.selectInitial,
  addDemo: (type = 'photo') => {
    addType = type;
    formFor(type);
    confirmAdd();
  },
  connect: (a, b, why = 'QA connection') => {
    snapshot();
    connections.push({ id: 'qa' + Date.now(), a, b, why, color: 'cyan' });
  },
  undo,
  refs: { moments, connections }
};

/* === V1.1 PRODUCTIZATION PATCH === */
document.body.dataset.theme = 'pearl';

/* #536: '진주빛 보드 · 읽기 전용' 표시는 예시·공유(읽기 전용)에서만 '읽기 전용'을 붙인다.
   전에는 자기 기록(쓰기 가능)인데도 HTML에 박힌 '읽기 전용'이 그대로 보였다. */
/* 2026-11-16 대표 결정: 쓰기 가능한 내 보드에서는 고급 기능의 원본 테마 이름('진주빛 보드') 글자가
   고객에게 뜻이 없으니 표시 자체를 숨기고 글자도 비워 둔다(테마 고르기·lt41.boardTheme·[종이|밤] 스위치·
   '판' 이름표는 그대로). 읽기 전용(예시·남의 공개 보드·공유 감상)에서는 '진주빛 보드 · 읽기 전용'로 그대로 둔다. */
function boardThemeNameOf() {
  const b = document.querySelector('.themeBtn.active');
  return (b?.textContent || '진주빛').trim();
}
function paintThemeBadge() {
  const el = document.getElementById('themeBadge');
  if (!el) return;
  if (!LTDEMO.readOnly) {
    el.hidden = true;
    el.textContent = '';
    return;
  }
  el.hidden = false;
  el.textContent = window.LT41_I18N?.t('board.readOnlyBadge', { theme: boardThemeNameOf() }) ?? (boardThemeNameOf() + ' 보드 · 읽기 전용');
}
paintThemeBadge();
/* 정적 번역(data-i18n)이 모듈 로드 때 표지에 기본 글을 다시 넣으므로, 사전이 준비된 뒤 한 번 더 그려
   자기 기록에서는 지우고 읽기 전용에서는 지금 테마 이름으로 맞춘다. */
boardScope.on(window, 'DOMContentLoaded', () => { try { paintThemeBadge(); } catch (e) {} });

const LT_KEYWORDS = [
  '첫만남',
  '무대',
  '표정',
  '목소리',
  '계절',
  '밤',
  '이동',
  '저장',
  '다시보기',
  '추천',
  '우연',
  '위로',
  '벚꽃',
  '드라이브',
  '편지',
  '여행',
  '팬심'
];

const LT_EMOTIONS = [
  '설렘',
  '행복',
  '그리움',
  '위로',
  '놀람',
  '몰입',
  '울컥함',
  '아쉬움',
  '감사',
  '각성',
  '궁금함',
  '확신'
];

const LT_PIN_STYLES = ['pearl', 'crystal', 'flower', 'heart', 'star', 'magnet', 'disc'];

const LT_CARD_STYLES = ['photo', 'postit', 'memo', 'rounded', 'film', 'ticket'];

let defaultPinStyle = 'pearl',
  defaultCardStyle = 'photo',
  lastAddedId = null,
  lastParentId = null,
  pathOnly = false;

// #619-6: 꾸밈 카드 스타일(필름의 검은 테두리 등)은 예시 보드에서만 돌아가며 붙인다.
// 서버 기록은 사람이 고른 스타일이 없으면 기본(photo)으로 둔다 — 마지막 열에 검은 테두리 카드가 섞이던 원인.
moments = moments.map((m, i) => ({
  ...m,
  keywords: m.keywords || [],
  pinStyle: m.pinStyle || LT_PIN_STYLES[i % LT_PIN_STYLES.length],
  cardStyle: m.cardStyle || (exampleBoard ? LT_CARD_STYLES[i % LT_CARD_STYLES.length] : 'photo'),
  privacy: m.privacy || 'PRIVATE',
  ...(m.type === 'youtube' ? { thumbnailUrl: youtubeThumbUrl(m.url || '') } : {}),
  createdOrder: m.createdOrder || i + 1,
}));

// #1059: 사본을 걷어내고 정본(youtube-id.mjs → globalThis.LTYouTubeId)을 부른다. 전역 스크립트 화면은 LTMedia를 거친다.
function youtubeId(url = '') {
  try {
    const direct = globalThis.LTYouTubeId?.youtubeIdFrom;
    if (direct) {
      const v = direct(url, { allowThumbnail: false });
      if (v) return v;
    }
    const d =
      window.LTMedia && typeof window.LTMedia.describe === 'function'
        ? window.LTMedia.describe(url)
        : null;
    return d && d.kind === 'youtube' ? d.videoId || '' : '';
  } catch (e) {}
  return '';
}
// #480 L12: 썸네일은 공용 한 벌(thumb-fallback.mjs)만 쓴다. 예전에는 이 파일이 자체 주소(img.youtube.com/hqdefault)와
// 자체 그림(SVG)을 따로 만들었는데, 그러면 책·보관함·첫 화면과 다른 단계(저장 주소 → oardefault/hqdefault → mqdefault → 글 카드)를 가진다.
// board-thumb.mjs가 thumb-fallback의 한 벌을 globalThis.LTThumbFallback으로 내놓는다.
function thumbApi() {
  return globalThis.LTThumbFallback || null;
}
// 저장할 대표 썸네일 주소(모자이크 카드·편집 미리보기가 함께 쓴다): 공용 후보의 첫 주소.
function youtubeThumbUrl(url) {
  const api = thumbApi();
  const moment = { url: String(url || '') };
  const list = api ? api.thumbnailCandidates(moment, { autoLoad: true }) : [];
  return list[0] || '';
}
// 미리보기 그림: 실제 썸네일이 있으면 그 주소, 없으면 글 카드 쪽으로 넘긴다(공용 규칙).
function youtubeThumb(url) {
  return youtubeThumbUrl(url);
}
// #480 L12: 그림이 실패하면 공용 한 벌의 다음 단계를 쓴다 — 깨진 그림이면 글 카드(ASSET.link)로 내려간다.
// 공용 단계(thumb-fallback.nextThumbnailStep)와 같은 판정을 쓰고, 단계가 없으면 예전처럼 data-fallback으로만 내려간다.
function thumbRetryAttrs(m) {
  const api = thumbApi();
  const list =
    api && m?.url ? api.thumbnailCandidates({ url: String(m.url || '') }, { autoLoad: true }) : [];
  const cands = list && list.length ? JSON.stringify(list) : '';
  const idx = cands ? '0' : '';
  const extra = cands ? ` data-lt-candidates='${cands}' data-lt-cand-index='${idx}'${api.isVerticalMoment(m) ? ' data-lt-thumb-vertical' : ''}` : '';
  return `onerror="this.onerror=null;this.src=this.dataset.fallback"${extra}`;
}
function pinClass(m) {
  return `pinStyle-${m.pinStyle || 'pearl'}`;
}
function cardClass(m) {
  return `cardStyle-${m.cardStyle || 'photo'}`;
}
// #1072 A-17: 앞으로·뒤로 단추로 순서를 바꾼다 — 끌기와 같은 저장 경로(moveCardOrder·persistBoard)를 쓴다.
// 옮긴 뒤 같은 단추로 초점을 돌려 보내 키보드로 여러 장을 이어서 옮길 수 있게 한다.
cardLayer.addEventListener('click', e => {
  const b = e.target.closest('.orderBtn');
  if (!b) return;
  const id = b.dataset.orderId;
  if (moveCardOrder(id, b.dataset.orderDir)) {
    const fresh = cardLayer.querySelector(
      `.orderBtn[data-order-id="${id}"][data-order-dir="${b.dataset.orderDir}"]`
    );
    if (fresh) fresh.focus();
  }
});
// #601: 카드 안의 기본 끌기(그림 끌기)는 보드 끌기를 pointercancel로 취소하고 놓으면 화면을 갈아끊는다 — 막아 둔다.
if (cardLayer && !cardLayer.dataset.noNativeDrag) {
  cardLayer.dataset.noNativeDrag = '1';
  cardLayer.addEventListener('dragstart', e => e.preventDefault());
}
function applyDecorMotion() {
  // #536: 휠 확대는 #346 판정의 입력에 없던 것이라 같은 한 벌로 따로 묶는다(이동·드래그 판정은 그대로).
  const zoomPause =
    typeof wheelZooming !== 'undefined' &&
    LT58Model.decorationMotion({ zooming: !!wheelZooming }) === 'paused';
  const movePause =
    LT58Model.decorationMotion({
      pan: !!pan,
      pinch: !!pinch,
      dragging: !!drag,
      touches: boardTouches.size
    }) === 'paused';
  document.body.classList.toggle('decor-paused', zoomPause || movePause);
}
boardScope.on(window, 'pointerdown', () => queueMicrotask(applyDecorMotion));
boardScope.on(window, 'pointerup', () => queueMicrotask(applyDecorMotion));
boardScope.on(window, 'pointercancel', () => queueMicrotask(applyDecorMotion));
boardScope.on(window, 'blur', applyDecorMotion);
// #619-6: 끼워 넣기 자리 표시 — 들어갈 카드에 테두리를 두른다(앞/뒤는 좌·우 테두리).
function clearInsertMark() {
  cardLayer
    .querySelectorAll('.insert-target')
    .forEach(el => el.classList.remove('insert-target', 'insert-after'));
  cardLayer.querySelector('.boardDropPlaceholder')?.remove();
}
function placeDropPlaceholder(dragId, position) {
  if (!position) return;
  const dragged = cardLayer.querySelector(`[data-id="${dragId}"]`);
  if (!dragged) return;
  let placeholder = cardLayer.querySelector('.boardDropPlaceholder');
  if (!placeholder) {
    placeholder = document.createElement('div');
    placeholder.className = 'boardDropPlaceholder';
    placeholder.setAttribute('aria-hidden', 'true');
    cardLayer.appendChild(placeholder);
  }
  placeholder.style.left = position.x + 'px';
  placeholder.style.top = position.y + 'px';
  placeholder.style.width = (dragged.offsetWidth || 242) + 'px';
  placeholder.style.height = (dragged.offsetHeight || BASE_RESERVED_H) + 'px';
  placeholder.style.setProperty('--rot', dragged.style.getPropertyValue('--rot') || '0deg');
}
// #1919 4번: 끄는 카드는 판(무대)의 실제 크기 안에서 손을 따라온다. 옛 고정 범위(세로 120~760, 가로 70~1320)는
// 셋째 줄부터의 카드를 위로 끌어올리고 넓은 판의 오른쪽 열을 막았다. 무대 안쪽 여백 48px는 .surface와 같은 값이다.
function dragClampTo(p, el) {
  const narrow = innerWidth < 700;
  const w = el.offsetWidth || 242,
    h = el.offsetHeight || BASE_RESERVED_H;
  const minX = narrow ? 8 : 70,
    minY = 120;
  const maxX = narrow ? Math.max(minX, innerWidth - (el.offsetWidth || 160)) : Math.max(minX, worldSize.w - 48 - w);
  const maxY = Math.max(minY, worldSize.h - 48 - h);
  return { x: Math.max(minX, Math.min(maxX, p.x)), y: Math.max(minY, Math.min(maxY, p.y)) };
}
function bindCardV11(el) {
  el.tabIndex = -1;
  let id = el.dataset.id,
    down = null,
    moved = false,
    dragOrigin = null,
    readTap = null;
  el.addEventListener('pointerdown', e => {
    readTap = null;
    if (
      e.target.closest('button,input,textarea,select,video') ||
      e.target.classList.contains('pin')
    )
      return;
    if (cinema) return;
    // #1919 9번: 공유 주소로 연 보드(읽기 전용)의 방문자에게 카드 누름은 '이 순간 보기'다 — 옮길 수 없다는 알림 없이
    // 상세 판을 연다. 쓸 수 있어야 할 주인 보드가 지금 못 쓰는 경우의 안내(dragGuard)는 그대로 둔다.
    // 판은 click에서 연다 — 손가락을 뗄 때(pointerup) 열면 휴대폰의 아래 판이 먼저 올라와 뒤따르는 click이 판의 단추를 누른다.
    if (LTDEMO.readOnly && !canEditBoard) {
      readTap = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
      return;
    }
    if (typeof dragGuard === 'function' && !dragGuard()) return;
    e.stopPropagation();
    dragOrigin = typeof captureBoardOrderState === 'function' ? captureBoardOrderState() : null;
    let m = moments.find(x => x.id === id),
      p = screenToWorld(e.clientX, e.clientY);
    drag = { id, dx: p.x - m.x, dy: p.y - m.y };
    document.body.classList.add('board-hint-drag');
    down = { x: e.clientX, y: e.clientY, thumbnail: !!e.target.closest('.lt-yt-preview') };
    moved = false;
    el.classList.add('dragLift');
    el.setPointerCapture?.(e.pointerId);
  });
  // 브라우저가 손짓을 세로 스크롤로 확정하기 전 가로 배치 이동만 선점한다.
  el.addEventListener('touchmove', e => {
    if (!mobileBoardScroll() || drag?.id !== id || !down || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = Math.abs(t.clientX - down.x), dy = Math.abs(t.clientY - down.y);
    if (moved || (dx > 4 && dx >= dy)) {
      if (e.cancelable) e.preventDefault();
    }
  }, { passive: false });
  el.addEventListener('pointermove', e => {
    if (!drag || drag.id !== id) return;
    // #1249: 날짜순 카드의 세로 손짓은 스크롤, 가로 손짓은 #1245 배치 이동으로 이어진다.
    if (!moved && down && mobileBoardScroll() && e.pointerType === 'touch' &&
        boardMode !== 'mine' && Math.abs(e.clientY - down.y) > Math.abs(e.clientX - down.x)) return;
    if (!moved && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) {
      moved = true;
      if (typeof setBoardMode === 'function' && boardMode !== 'mine')
        setBoardMode('mine', { animate: true });
    }
    let p = screenToWorld(e.clientX, e.clientY),
      m = moments.find(x => x.id === id);
    const at = dragClampTo({ x: p.x - drag.dx, y: p.y - drag.dy }, el);
    m.x = at.x;
    m.y = at.y;
    el.style.left = m.x + 'px';
    el.style.top = m.y + 'px';
    // #1245: 끌기가 시작되면 배치 모드를 맞추고, 점선 칸과 카드 이동을 함께 미리 본다.
    if (moved && typeof insertIndexAt === 'function') {
      const hit = insertIndexAt(p.x, p.y, id);
      if (typeof previewShift === 'function') previewShift(id, hit);
    } else if (moved) {
      clearInsertMark();
      if (typeof clearPreviewShift === 'function') clearPreviewShift();
    }
  });
  el.addEventListener('pointerup', e => {
    if (readTap) {
      readTap.ok = readTap.pointerId === e.pointerId && Math.hypot(e.clientX - readTap.x, e.clientY - readTap.y) <= 6;
      return;
    }
    if (drag?.id === id) {
      let m = moments.find(x => x.id === id);
      drag = null;
      document.body.classList.remove('board-hint-drag');
      if (typeof updateEmptyHint === 'function') updateEmptyHint();
      el.classList.remove('dragLift');
      el.releasePointerCapture?.(e.pointerId);
      if (!moved) {
        dragOrigin = null;
        if (!down?.thumbnail) selectMoment(id, true, el);
        return;
      }
      el.classList.add('dropSettle');
      setTimeout(() => el.classList.remove('dropSettle'), 420);
      // #619-6: 끼워 넣기 — 다른 카드 사이에 놓으면 그 자리에 끼어들고 나머지는 밀린다(빈칸 없음).
      // 순서는 좌표가 아니라 순서(순위)로 저장하고, 같은 순서로 다시 쌓는다.
      clearInsertMark();
      if (typeof clearPreviewShift === 'function') clearPreviewShift();
      const pUp = typeof screenToWorld === 'function' ? screenToWorld(e.clientX, e.clientY) : null;
      const hit =
        pUp && typeof insertIndexAt === 'function' ? insertIndexAt(pUp.x, pUp.y, id) : null;
      const origin = dragOrigin;
      dragOrigin = null;
      if (hit && typeof commitInsert === 'function')
        commitInsert(id, hit.index, { before: origin });
      else if (origin && typeof restoreBoardOrderState === 'function')
        restoreBoardOrderState(origin);
    }
  });
  el.addEventListener('click', event => {
    const tap = readTap;
    readTap = null;
    if (tap?.ok && !event.target.closest('.lt-yt-preview')) selectMoment(id, true, el);
  });
  el.addEventListener('pointercancel', e => {
    readTap = null;
    if (drag?.id !== id) return;
    drag = null;
    document.body.classList.remove('board-hint-drag');
    if (typeof updateEmptyHint === 'function') updateEmptyHint();
    el.classList.remove('dragLift', 'dropSettle');
    el.releasePointerCapture?.(e.pointerId);
    clearInsertMark();
    if (typeof clearPreviewShift === 'function') clearPreviewShift();
    if (moved && dragOrigin && typeof restoreBoardOrderState === 'function')
      restoreBoardOrderState(dragOrigin);
    dragOrigin = null;
  });
  el.addEventListener('mouseenter', () => {
    let v = el.querySelector('video:not(.lt-user-video)');
    if (v && !cinema) v.play().catch(() => {});
  });
  el.addEventListener('mouseleave', () => {
    let v = el.querySelector('video:not(.lt-user-video)');
    if (v && !el.classList.contains('cinemaFocus')) {
      v.pause();
      v.currentTime = 0;
    }
  });
}
// #601: 상세 플레이어 — 맨 위에서 바로 재생한다. YouTube는 썸네일을 그린 뒤 재생 단추를 눌러 임베드로,
// 로컬 영상은 controls·autoplay, 사진은 크게, 기록은 큰 글씨로 보여 준다.
// #840(도현 의견 34): 영상 칸 안의 '크게 보기'·'YouTube에서 열기'는 아래 단추 줄(#detailActions)과
// 두 번씩 보였다. 칸 안에서는 도구를 빼고 미리보기·바로 재생만 남긴다(compact 한 벌 — 카드와 같은 판정) —
// 크게 보기·원본 열기는 아래 단추 줄의 한 벌만 쓴다.
function detailPlayerHTML(m) {
  const _yt = window.__LT58YT;
  if (_yt?.isYtMoment?.(m)) {
    const u = _yt.originalUrl(m) || m.url;
    if (u) return LTMedia.markup(u, m.title, m.mediaMetadata, m.id, null, null, { compact: true, visitorYoutubeCover: true });
  }
  if (m.url)
    return LTMedia.markup(m.url, m.title, m.mediaMetadata, m.id, null, null, { compact: true, visitorYoutubeCover: true });
  if (m.type === 'note') return `<div class="detailNoteMedia">"${esc(m.memo)}"</div>`;
  if (m.type === 'video')
    return `<video class="detailVideo" src="${m.video || ''}" poster="${m.asset || ''}" controls muted playsinline></video>`;
  return `<img class="detailPhoto" src="${m.asset || ''}" data-fallback="${ASSET.link}" onerror="this.onerror=null;this.src=this.dataset.fallback" alt="">`;
}
// 이어진 순간 작은 카드: 썸네일 + 제목. 누르면 판이 그 순간으로 부드럽게 이동한다(#583 규칙 그대로).
// 썸네일이 없으면 '…'를 보인다.
function connThumb(t) {
  if (!t) return '';
  const api = thumbApi();
  const moment = {
    url: String(t.url || ''),
    externalUrl: String(t.url || ''),
    mediaMetadata: t.mediaMetadata || null,
    image: t.asset || ''
  };
  const list = api ? api.thumbnailCandidates(moment, { autoLoad: true }) : [];
  if (list.length) {
    // 상세가 열린 뒤에 만드는 영상 썸네일은 회색 후보의 다음 단계도 바로 불러온다.
    const attributes = api.safeYoutubeThumb(list[0]) ? 'decoding="async" referrerpolicy="no-referrer"' : 'loading="lazy"';
    return `<span class="connThumb"><img src="${esc(list[0])}"${api.coverFallbackAttrs(list)}${api.isVerticalMoment(moment) ? ' data-lt-thumb-vertical' : ''} alt="" ${attributes}></span>`;
  }
  if (t.asset)
    return `<span class="connThumb"><img src="${esc(t.asset)}" alt="" loading="lazy"></span>`;
  return `<span class="connThumb connThumbText">…</span>`;
}
// #619-6: 위 내려가기 단계(회색 120×90 판정 포함)가 보드에서도 돌게 공용 감시를 한 번 건다.
// board-thumb.mjs(모듈)가 LTThumbFallback을 내놓은 뒤이므로 DOMContentLoaded에서 건다.
boardScope.on(window, 'DOMContentLoaded', () => {
  try {
    thumbApi()?.mountThumbFallback?.(document);
  } catch (e) {
    globalThis.LT41Report?.report(e, '썸네일 대체 처리');
  }
});
let restoringBoardPanel = false;
function rememberBoardState() {
  try {
    history.replaceState({
      ...(history.state || {}),
      lt58Board: true,
      lt58MomentId: selected,
      lt41BoardDetail: $("#detail").classList.contains('open'),
      lt58View: { ...view },
      lt58Scroll: { left: viewport.scrollLeft, top: viewport.scrollTop }
    }, '');
  } catch {}
}
function boardPanelState(name) {
  return {
    lt58Board: true,
    lt58Panel: name,
    lt41BoardDetail: $('#detail').classList.contains('open'),
    lt58MomentId: selected,
    lt58View: { ...view },
    lt58Scroll: { left: viewport.scrollLeft, top: viewport.scrollTop },
    lt58CinemaIndex: cinemaV11.active ? cinemaV11.index : null
  };
}
function pushBoardPanel(name) {
  const state = boardPanelState(name);
  if (window.parent !== window && window.parent?.LT41_FRAME_MESSAGES) {
    globalThis.LT41_postViewMessage({ type: globalThis.LT41_MSG.boardPanel, state });
    return;
  }
  rememberBoardState();
  try {
    history.pushState(state, '');
  } catch {}
}
// #1298: 닫기 단추로 소비한 덮개 방문기록은 하나만 뒤로 이동한다.
function dismissBoardPanelHistory(panel) {
  if (restoringBoardPanel) return;
  const host = window.parent !== window && window.parent?.LT41_FRAME_MESSAGES ? window.parent : window;
  try {
    if (host.history?.state?.lt58Board && host.history.state.lt58Panel === panel) host.history.back();
  } catch {}
}
function restoreBoardState(state) {
  if (!state?.lt58Board) return;
  const wasCinema = cinemaV11.active;
  restoringBoardPanel = true;
  if (cinemaV11.active) endCinemaV11(false);
  LTMedia.closeLightbox();
  $('#addModal').classList.remove('open');
  $('#nextChooser').classList.remove('open');
  $('#leftPanel').classList.remove('mobileOpen');
  const id = state.lt58MomentId || selected;
  if (moments.some(moment => moment.id === id)) {
    if (state.lt41BoardDetail) selectMoment(id, true);
    else {
      $('#detail').classList.remove('open');
      selectMoment(id, false);
    }
  }
  if (state.lt58View) {
    Object.assign(view, state.lt58View);
    applyView(false, { reposition: true });
  }
  requestAnimationFrame(() => {
    viewport.scrollLeft = state.lt58Scroll?.left || 0;
    viewport.scrollTop = state.lt58Scroll?.top || 0;
    if (state.lt58Panel === 'cinema') {
      startCinemaV11(0, state.lt58MomentId, false);
      setCinemaPosition(state.lt58CinemaIndex || 0, 0);
    }
    restoringBoardPanel = false;
    // #1365: 주소·화면 복원이 끝난 뒤 대화상자 초점 복귀를 알린다.
    document.dispatchEvent(new CustomEvent('lt:board-panel-restored', { detail: { wasCinema } }));
  });
}
boardScope.on(window, 'popstate', () => {
  if (!window.parent?.LT41_FRAME_MESSAGES) restoreBoardState(history.state);
});
addEventListener('message', event => {
  if (!globalThis.LT41_isShellMessage?.(event) || event.data?.type !== globalThis.LT41_MSG.boardRestore) return;
  restoreBoardState({ lt58Board: true, lt58MomentId: event.data.momentId, lt41BoardDetail: event.data.detailOpen, lt58View: event.data.view, lt58Scroll: event.data.scroll, lt58Panel: event.data.panel, lt58CinemaIndex: event.data.cinemaIndex });
}, { signal: boardScope.signal });
function connRow(c, dir) {
  const t = moments.find(x => x.id === (dir === 'next' ? c.b : c.a));
  return `<button type="button" class="connCard" data-cid="${c.id}" data-dir="${dir}">${connThumb(t)}<span class="connName">${esc(titleMain(t))}</span>${c.why && c.why !== '관련 순간' ? `<span class="connWhy">${esc(c.why)}</span>` : ''}</button>`;
}
let editBtn = [...$('#detail').querySelectorAll('button')].find(
  b => b.id === 'editMomentBtn' || b.textContent.trim() === '수정' || b.textContent.trim() === '편집' || b.textContent.trim() === 'Edit'
);
if (editBtn) editBtn.id = 'editMomentBtn';
// #891: '⋯ 더 보기' 메뉴 — 수정·지도에서 관계 보기·다른 트리로 옮기기가 들어간다. 밖 누름·Esc로 닫는다.
(function () {
  const btn = document.getElementById('detailMoreBtn'),
    menu = document.getElementById('detailMoreMenu');
  if (!btn || !menu) return;
  btn.onclick = () => {
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
  };
  boardScope.on(document, 'click', e => {
    if (menu.hidden) return;
    if (e.target.closest?.('#detailMoreBtn') || e.target.closest?.('#detailMoreMenu')) return;
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  });
  boardScope.on(document, 'keydown', e => {
    if (e.key !== 'Escape' || menu.hidden) return;
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    btn.focus();
  });
  menu.addEventListener('click', e => {
    if (e.target.closest?.('.moreItem')) {
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }
  });
})();
/* #315: 공유 감상은 쓰기·편집 도구(순간 추가·되돌리기·수정)를 렌더하지 않는다. */
if (LTDEMO.readOnly) {
  if (editBtn) editBtn.hidden = true;
  const deleteBtn = document.getElementById('deleteMomentBtn');
  if (deleteBtn) deleteBtn.hidden = true;
  for (const id of ['addBtn', 'undoBtn', 'redoBtn']) {
    const b = document.getElementById(id);
    if (b) b.hidden = true;
  }
}
// #601: 내 마음 입력 — 기존 순간 저장 경로(boardPayload의 note)로 그대로 저장한다.
$('#dHeartSave').onclick = () => {
  let m = moments.find(x => x.id === selected);
  if (!m) return;
  const v = $('#dHeartInput').value.trim();
  if (!v) {
    toast(window.LT41_I18N?.t('board.heartNeeded') ?? '마음을 적어 주세요.');
    return;
  }
  // #2535 D6: 서버 제한(500자, domain.mjs 마음 한마디)과 같은 길이를 입력 단계에서 막는다 — 저장 실패 표시 전에 알려 준다.
  if (v.length > 500) {
    toast(window.LT41_I18N?.t('board.heartTooLong') ?? '마음은 500자까지 적을 수 있어요.');
    return;
  }
  snapshot();
  m.memo = v;
  persistBoard();
  selectMoment(m.id, false);
}; /* #905: 자동 저장 성공은 알리지 않는다 — 마음이 카드에 바로 보인다. */
function focusBoardMoment(id, open = true) {
  let m = moments.find(x => x.id === id),
    el = cardNodes.get(String(id));
  if (!m || (!el && !isWindowed())) return;
  const previousState = { lt58View: { ...view }, lt58Scroll: { left: viewport.scrollLeft, top: viewport.scrollTop } };
  const size = isWindowed() ? windowedCardBox(m) : { w: el.offsetWidth, h: el.offsetHeight };
  let cx = m.x + size.w / 2,
    cy = m.y + size.h / 2,
    /* #2238(CTO 2차): 카드는 상세 자리를 뺀 카드 자리에 살므로, 찾아가는 판도 그 자리 안에 가운데 둔다 —
       전체 폭으로 가운데 두면 카드 묶음이 오른쪽(상세 자리)으로 밀린다. */
    vw = boardCardAreaWidth(),
    vh = viewport.clientHeight;
  /* #267: 좁은 판에서는 위의 탐색 판(선택·책 열기) 아래부터 카드가 보이게 한다 — 고정 156px는 판이 현재 위치(99~179)보다 위라 카드 머리가 판에 덮였다. */
  let topOffset = 156;
  if (vw < 700) {
    const pk = document.querySelector('.lt-moment-picker');
    if (pk) {
      const r = pk.getBoundingClientRect(),
        vr = viewport.getBoundingClientRect();
      if (r.width) topOffset = Math.round(r.bottom - vr.top + 12);
    }
  }
  view.z = Math.min(vw < 700 ? 1.0 : 1.06, 1.15);
  view.x = vw / 2 - cx * view.z;
  view.y = vw < 700 ? topOffset - m.y * view.z : vh / 2 - cy * view.z;
  applyView(open, { reposition: true });
  noteUserView();
  if (!open) LTDEMO.select(id, previousState);
  selectMoment(id, open);
}
updateKeywordFilter();
function addMomentV11(m, parent) {
  snapshot();
  moments.push(m);
  if (!momentOrder.includes(m.id)) momentOrder.push(m.id);
  placeAll();
  settlePlacedCards();
  lastAddedId = m.id;
  lastParentId = parent;
  renderCards();
  updateKeywordFilter();
  const el = cardNodes.get(String(m.id));
  el?.classList.add('landing');
  setTimeout(() => el?.classList.remove('landing'), 1000);
  selectMoment(m.id, true);
  if (boardSaveEnabled()) {
    if (parent)
      connections.push({
        id: 'c' + (connections.length + 1),
        kind: 'parent',
        a: parent,
        b: m.id,
        why: '새로 추가한 순간',
        color: m.color || 'rose'
      });
    persistBoard();
  }
  toast(parent ? (window.LT41_I18N?.t('board.momentAddedConnected') ?? '순간이 추가되었어요. 방금 선택한 순간과 이어졌어요.') : (window.LT41_I18N?.t('board.momentAdded') ?? '순간이 추가되었어요.'));
}

/* Wire theme/style inspector quick controls */
let styleSec = document.createElement('div');
styleSec.className = 'section';
styleSec.hidden = false;
styleSec.id = 'styleSection';
styleSec.innerHTML = `<div class="label">STYLE</div><div class="ctaRow"><button class="miniBtn" id="quickPin" data-i18n="board.changePin">핀 바꾸기</button><button class="miniBtn" id="quickCard" data-i18n="board.changeCard">카드 바꾸기</button><button class="miniBtn" id="quickStyleDefault" data-i18n="board.styleDefault">기본으로</button></div>`;
$('#detail .section.ctaRow').before(styleSec);
$('#quickPin').onclick = () => {
  let m = moments.find(x => x.id === selected);
  snapshot();
  m.pinStyle = LT_PIN_STYLES[(LT_PIN_STYLES.indexOf(m.pinStyle) + 1) % LT_PIN_STYLES.length];
  renderCards();
  selectMoment(m.id, true);
  persistBoard();
};
$('#quickCard').onclick = () => {
  let m = moments.find(x => x.id === selected);
  snapshot();
  m.cardStyle = LT_CARD_STYLES[(LT_CARD_STYLES.indexOf(m.cardStyle) + 1) % LT_CARD_STYLES.length];
  renderCards();
  selectMoment(m.id, true);
  persistBoard();
};
// #2956: 핀·카드 모양을 기본값(진주 핀·사진 카드)으로 되돌린다. 한 번 묻고, 되돌린 뒤 토스트의 '되돌리기'로 짧게 취소할 수 있다.
$('#quickStyleDefault').onclick = async () => {
  const m = moments.find(x => x.id === selected);
  if (!m || LTDEMO.readOnly) return;
  if ((m.pinStyle || 'pearl') === 'pearl' && (m.cardStyle || 'photo') === 'photo') {
    toast(window.LT41_I18N?.t('board.styleAlreadyDefault') ?? '이미 기본 모양이에요.');
    return;
  }
  if (!(await askConfirm(window.LT41_I18N?.t('board.styleDefaultConfirm') ?? '핀과 카드 모양을 기본값으로 되돌릴까요?'))) return;
  const again = moments.find(x => x.id === m.id);
  if (!again || selected !== m.id) return;
  snapshot();
  again.pinStyle = 'pearl';
  again.cardStyle = 'photo';
  renderCards();
  selectMoment(again.id, true);
  persistBoard({ onSettled: result => {
    if (!result || result.ok !== true) {
      failNotice(window.LT41_I18N?.t('board.styleSaveFailed') ?? '기본 모양으로 되돌리지 못했어요. 잠시 뒤 다시 시도해 주세요.');
      return;
    }
    showBoardOrderUndo(window.LT41_I18N?.t('board.styleDefaultDone') ?? '핀과 카드 모양을 기본으로 되돌렸어요.');
  } });
};
$('#boardFirstMoment').onclick = () => {
  if (LTDEMO.readOnly) return;
  parent.postMessage({ type: globalThis.LT41_MSG.write, mode: 'add', treeId: LTDEMO.treeId }, location.origin);
};
window.LT58Board.cards.renderExtended();
updateKeywordFilter();
window.LT58Board.composer.formExtended(addType);
fitAll(false, { reposition: false });
applyPathHighlight();
window.__LT58V11 = {
  youtubeId,
  youtubeThumb,
  youtubeThumbUrl,
  chooseNext,
  highlightPath,
  startCinema: startCinemaV11,
  endCinema: endCinemaV11,
  setCinemaPosition,
  theme: t => {
    document.body.dataset.theme = t;
  },
  setMomentStyle: (id, pin, card) => {
    let m = moments.find(x => x.id === id);
    m.pinStyle = pin;
    m.cardStyle = card;
    renderCards();
  },
  get cinema() {
    return {
      active: cinemaV11.active,
      paused: cinemaV11.paused,
      index: cinemaV11.index,
      beat: cinemaV11.beats[cinemaV11.index]?.label,
      focused: cinemaV11.focused
    };
  },
  get state() {
    return {
      moments: moments.length,
      connections: connections.length,
      theme: document.body.dataset.theme,
      selected,
      keywords: [...new Set(moments.flatMap(m => m.keywords || []))]
    };
  }
};

// #1109: 서버 기록이 다시 도착해도 지금 판과 도구 창은 그대로 두고 카드 자료만 반영한다.
// #2286: 담기·저장·꼬리표·이름 신호는 공용 저장소(LT41MomentStore) 한 구독으로 받는다 — 공통 확인(isShellMessage)은
// 저장소 모듈이 분기 안에서 이미 거치므로, 여기서는 그 한 신호로 화면 상태를 바꾼다.
globalThis.LT41MomentStore?.subscribe?.(change => {
  if (!globalThis.LT41MomentStore?.snapshot?.()) return;
  if (change.reason !== 'moments' && change.reason !== 'trees' && change.reason !== 'tags') return;
  if (change.reason === 'trees' && !change.event?.background) return;
  const previousTreeId = LTDEMO.treeId;
  if (!LTDEMO.refresh?.()) return;
  const detailOpen = $('#detail').classList.contains('open');
  canEditBoard = exampleBoard || boardSaveEnabled();
  moments = projectBoardMoments();
  reservedHeights.clear();
  for (const m of LTDEMO.moments)
    reservedHeights.set(
      m.id,
      m.externalUrl
        ? LTMedia.verticalVideo(m.externalUrl, m.mediaMetadata)
          ? YT_VERTICAL_RESERVED_H
          : YT_RESERVED_H
        : BASE_RESERVED_H
    );
  momentOrder = projectBoardOrder();
  hasSavedBoardOrder =
    !!LT58Model.orderOfMoments(LTDEMO.moments) || moments.some(m => m.savedPos);
  clearSavedBoardOrder = false;
  connections = projectBoardConnections();
  // #2356: 다시 실린 순간은 새 기준(_boardKnown·_boardLoaded)으로 적는다.
  stampBoardLoaded();
  replayPath = projectReplayPath();
  const sameTree = LTDEMO.treeId === previousTreeId;
  undoStack = sameTree ? undoStack.filter(entry => entry.order) : [];
  redoStack = sameTree ? redoStack.filter(entry => entry.order) : [];
  updateBoardHistoryControls();
  if (!moments.some(m => m.id === selected)) selected = LTDEMO.get();
  placeAll();
  renderCards();
  updateKeywordFilter();
  applyPathHighlight();
  applyView(false);
  if (detailOpen && selected) selectMoment(selected, true);
});
addEventListener('message', e => {
  if (e.data?.type === globalThis.LT41_MSG.titleDisplay && globalThis.LT41_isShellMessage?.(e)) {
    if (typeof renderCards === 'function') renderCards();
    if (selected) selectMoment(selected, $('#detail').classList.contains('open'));
  }
}, { signal: boardScope.signal });
boardScope.on(window, 'lt-title-ready', () => {
  if (typeof renderCards === 'function') renderCards();
  if (selected) selectMoment(selected, $('#detail').classList.contains('open'));
});

// #368 3차: 설정의 날짜 표기가 바뀌면 카드를 다시 그린다(상세는 다음에 열 때 새 표기).
// #2653: 다시 그리기 전에 카드에 초점이 있으면 그 카드에 돌려준다(트리 #2648과 같은 방식).
// 같은 표기 알림은 보내는 쪽(track58-pinboard.html 모듈)이 막으므로 여기서는 실제로 바뀐 경우만 온다.
boardScope.on(window, 'lt-date-style-changed', () => {
  const focusedId = document.activeElement?.classList?.contains('card') ? document.activeElement.dataset.id : null;
  try {
    renderCards();
  } catch {}
  if (focusedId) cardNodes.get(String(focusedId))?.focus({ preventScroll: true });
});

// #514 메모: 모바일 '선택한 순간' 줄의 top 을 머리줄 높이에서 계산한다.
// 고정 96px 은 머리줄이 두 줄이 되면 '진주빛 보드 · 읽기 전용' 표시와 다시 겹친다.
// 머리줄·테마 표시의 실제 아래끝을 재서 그보다 7px 아래에 둔다(390 한 줄일 때 96px 과 같은 값).
// 같은 재기로 판(boardFrame)의 시작 위치도 내려 보낸다 — 두 줄 머리줄(＋ 순간 추가가 둘째 줄)에서는
// 고정 100px보다 아래끝이 낮아(로그인 화면 107px 실측) 카드가 도구 줄 밑으로 들어가 비쳤다.
function syncMomentPickerTop() {
  const head = document.querySelector('header');
  const badge = document.getElementById('themeBadge');
  const bottoms = [head, document.querySelector('.lt-screen-toolbar'), badge]
    .filter(Boolean)
    .map(el => el.getBoundingClientRect().bottom);
  const bottom = bottoms.length ? Math.max(...bottoms) : 0;
  if (bottom > 0)
    document.documentElement.style.setProperty(
      '--lt-board-picker-top',
      Math.round(bottom + 7) + 'px'
    );
  else document.documentElement.style.removeProperty('--lt-board-picker-top');
  /* #1026 묶음 C: 판 시작 자리는 CSS가 처음부터 최종값(155px·좁은 화면 100px)으로 잡는다.
     여기서 머리글 실측값으로 다시 쓰면 글꼴이 늦게 왔을 때 판 전체가 내려앉아 CLS가 생긴다. */
}
syncMomentPickerTop();
boardScope.on(window, 'resize', syncMomentPickerTop);
if (typeof ResizeObserver === 'function') {
  const pickerTopObserver = new ResizeObserver(syncMomentPickerTop);
  [
    document.querySelector('header'),
    document.getElementById('themeBadge'),
    document.querySelector('.boardTitle'),
    document.querySelector('.lt-screen-toolbar')
  ]
    .filter(Boolean)
    .forEach(el => pickerTopObserver.observe(el));
  boardScope.track(() => pickerTopObserver.disconnect());
}
/* #662: 좁은 폭(≤580)에서는 머리줄이 두 줄이 되는데 테마 표시가 top:66 고정이라 머리줄 둘째 줄(배치 전환) 밑에 깔린다 —
   좁은 폭에서는 표시를 머리줄 안으로 옮겨 둘째 줄에서 함께 흐르게 하고, 넓어지면 제자리(main 안)로 되돌린다. */
function fitThemeBadge() {
  const el = document.getElementById('themeBadge'),
    head = document.querySelector('.lt-toolbar-left');
  if (!el || !head) return;
  const narrow = matchMedia('(max-width:580px)').matches;
  if (narrow && el.parentElement !== head) {
    head.appendChild(el);
    syncMomentPickerTop();
  } else if (!narrow && el.parentElement !== document.querySelector('main')) {
    document.querySelector('main').appendChild(el);
    syncMomentPickerTop();
  }
}
fitThemeBadge();
boardScope.on(window, 'resize', fitThemeBadge);

/* #601: 말풍선 설명(#584의 책 화면 mountTips와 같은 동작) — 마우스 올림·키보드 초점·휴대폰 길게 누름.
   문구는 단추의 aria-label과 같아서 낭독기와 눈이 같은 말을 듣는다. */
let tipTimer = 0,
  tipTarget = null;
function showBoardTip(el) {
  const text = el?.getAttribute?.('data-lt-tip');
  if (!text) return;
  // #2238(CTO 2차 3번): 첫 '내 배치' 안내가 떠 있는 동안에는 단추 설명을 겹쳐 띄우지 않는다.
  if (typeof boardModeGuideShowing === 'function' && boardModeGuideShowing()) return;
  let bubble = document.getElementById('lt-tip-bubble');
  if (!bubble) {
    bubble = document.createElement('div');
    bubble.id = 'lt-tip-bubble';
    bubble.className = 'lt-tip-bubble';
    bubble.setAttribute('role', 'tooltip');
    document.body.appendChild(bubble);
  }
  tipTarget = el;
  bubble.textContent = text;
  bubble.hidden = false;
  const r = el.getBoundingClientRect(),
    b = bubble.getBoundingClientRect();
  const left = Math.max(8, Math.min(r.left + r.width / 2 - b.width / 2, innerWidth - b.width - 8));
  let top = r.top - b.height - 8;
  if (top < 8) top = r.bottom + 8;
  bubble.style.left = left + 'px';
  bubble.style.top = top + 'px';
}
function hideBoardTip() {
  tipTarget = null;
  clearTimeout(tipTimer);
  const bubble = document.getElementById('lt-tip-bubble');
  if (bubble) bubble.hidden = true;
}
// #1288: 휴대폰에서는 올림·초점 말풍선을 띄우지 않고, 페이지로 돌아오면 남은 것을 감춘다.
window.LTHoverTip.mountHoverTipGuard(document);
boardScope.on(document, 'mouseover', e => {
  if (!window.LTHoverTip.isHoverDevice()) return;
  const el = e.target.closest?.('[data-lt-tip]');
  if (el) showBoardTip(el);
});
boardScope.on(document, 'mouseout', e => {
  if (tipTarget && (!e.relatedTarget || !tipTarget.contains(e.relatedTarget))) hideBoardTip();
});
boardScope.on(document, 'focusin', e => {
  if (!window.LTHoverTip.isHoverDevice()) return;
  const el = e.target.closest?.('[data-lt-tip]');
  if (el) showBoardTip(el);
});
boardScope.on(document, 'focusout', () => hideBoardTip());
boardScope.on(window, 'scroll', hideBoardTip, true);
boardScope.on(document, 'keydown', e => {
  if (e.key === 'Escape') hideBoardTip();
});
boardScope.on(
  document,
  'pointerdown',
  e => {
    const el = e.target.closest?.('[data-lt-tip]');
    if (!el || matchMedia('(hover:hover)').matches) return;
    tipTimer = setTimeout(() => showBoardTip(el), 500);
  },
  { passive: true }
);
for (const kind of ['pointerup', 'pointercancel', 'pointermove'])
  boardScope.on(
    document,
    kind,
    e => {
      if (matchMedia('(hover:hover)').matches) return;
      clearTimeout(tipTimer);
      if (kind !== 'pointermove' || !tipTarget?.contains(e.target)) hideBoardTip();
    },
    { passive: true }
  );

/* #2022: 파일 올리기를 막는 동안에는 로컬 파일을 고르는 유형(사진·영상)을 새 순간 창에서 치운다.
   파일 끝에서 부른다 — 위쪽의 기본값(let)이 다 선 뒤에 유형을 바꿔야 한다. */
if (window.LT41_UPLOADS_ENABLED !== true) {
  for (const b of document.querySelectorAll('#typeGrid [data-type="photo"],#typeGrid [data-type="video"]')) b.hidden = true;
  document.querySelector('#typeGrid [data-type="link"]')?.click();
}
