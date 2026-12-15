// 바둑판 배치, 스크롤, 시작 위치와 확대. 상태와 시작 순서는 board.js가 맡는다.
// 현재 판의 줄 top 값들 — 꽂힌 카드의 y가 곧 줄의 top이다(줄 간격이 줄마다 다르므로 균일 공식 대신 실제 값을 본다).
function rowTopsNow(exceptId = null) {
  return [
    ...new Set(moments.filter(o => o.id !== exceptId && Number.isFinite(o.y)).map(o => o.y))
  ].sort((a, b) => a - b);
}

function rowIndexOf(y, ys = rowTopsNow()) {
  if (!ys.length) return 0;
  let best = 0;
  for (let i = 1; i < ys.length; i++) if (Math.abs(ys[i] - y) < Math.abs(ys[best] - y)) best = i;
  return best;
}

function colOf(x) {
  return Math.max(0, Math.round(((Number(x) || 0) - GRID_MARGIN) / GRID_COL_PITCH));
}

function savedSlotsOf(list) {
  const ys = rowTopsNow();
  const out = new Map();
  for (const m of list)
    if (m.savedPos && Number.isFinite(m.x) && Number.isFinite(m.y) && LT58Model.isPinboardSlot(m.x))
      out.set(m.id, { col: colOf(m.x), row: rowIndexOf(m.y, ys) });
  return out;
}

// 전체 판 계획: '내 배치'에서는 저장 자리를 그대로 두고(#395 계약) 나머지는 날짜 최신순으로 빈 칸에 채운 뒤,
// 줄의 y는 그 줄의 최대 예약 높이로 정한다(#553 규칙 — 큰 카드가 있는 줄은 그만큼 벌어진다).
// '날짜순'에서는 저장 자리도 날짜순 바둑판으로 다시 꽂는다(보여 주기만 — 저장 값을 지우지 않는다).
function featuredMomentId() {
  if (innerWidth >= 700) return '';
  return boardMode === 'date' ? (LT58Model.dateDescOrder(moments)[0] || '') : (momentOrder[0] || '');
}

function boardStackPositions(seq) {
  const ids = Array.isArray(seq) ? seq : [];
  const narrow = innerWidth < 700;
  const screenCols = LT58Model.gridColumns(innerWidth, ids.length);
  // 상세 자리 왼쪽에 읽을 수 있는 크기로 들어가는 열만 쓴다.
  const span = (boardCardAreaWidth() - BOARD_SIDE_GAP) / BOARD_COLUMN_ZOOM;
  const dockCols = Math.max(1, Math.floor((span - 264) / GRID_COL_PITCH) + 1);
  const cols = innerWidth >= 1200 && viewport.clientWidth ? Math.min(screenCols, dockCols) : screenCols;
  const featured = narrow && cols === 2 ? ids[0] : null;
  const rest = featured ? ids.slice(1) : ids;
  const startY = featured ? GRID_MARGIN + boardReservedHeight(featured) + 36 : GRID_MARGIN;
  const layout = LT58Model.stackLayout(rest, {
    cols,
    reservedOf: boardReservedHeight,
    startY
  });
  const margin = narrow ? Math.max(8, (innerWidth - 336) / 2) : GRID_MARGIN;
  const pitch = narrow ? 176 : GRID_COL_PITCH;
  const out = new Map();
  if (featured) out.set(featured, { x: (innerWidth - 264) / 2, y: GRID_MARGIN, rot: -2, featured: true });
  let i = 0;
  for (const id of rest) {
    const slot = layout.get(id);
    if (slot) out.set(id, LT58Model.gridPosition(slot.col, slot.y, i++, { margin, pitch }));
  }
  return out;
}

// #619-5: 쌓기 배치(핀터레스트식) — 열마다 위에서부터 차곡차곡 쌓는다. 줄을 맞추지 않으므로
// 세로(쇼츠) 카드가 섞인 열 아래가 비지 않는다. #619-6: '내 배치'는 좌표가 아니라 순서로 쌓는다.
function placeStacked() {
  const seq = boardMode === 'date' ? LT58Model.dateDescOrder(moments) : momentOrder;
  const positions = boardStackPositions(seq);
  const els = cardElsById();
  for (const m of moments) {
    const pos = positions.get(m.id);
    if (!pos) continue;
    m.x = pos.x;
    m.y = pos.y;
    m.rot = pos.rot;
    const el = els.get(String(m.id));
    if (el) {
      el.style.left = pos.x + 'px';
      el.style.top = pos.y + 'px';
      el.style.setProperty('--rot', pos.rot + 'deg');
      el.classList.toggle('isFeatured', !!pos.featured);
    }
  }
  layoutVersion++;
}

// 날짜순·내 배치 모두 쌓기 배치다(순서만 다르다). 전환·처음 열기·창 크기 변경이 함께 쓴다.
function placeAll() {
  placeStacked();
  updateEmptyHint();
  syncCardNodes();
}

// #1026 묶음 C: 카드 자리는 처음부터 종류별 예약 높이로 정하고 그 뒤 옮기지 않는다.
// 썸네일이 늦게 와도 같은 열의 카드 top을 다시 잡지 않으므로 모양 바뀜과 자리 밀림이 없다.
// 자리를 저장한 순간은 그대로 둔다(#395 계약). 예약 높이는 growBoard도 같은 값을 쓰므로 판 크기와도 맞는다.
function settlePlacedCards() {
  const windowed = isWindowed();
  const list = moments
    .filter(m => windowed || cardNodes.has(String(m.id)))
    .map(m => ({ id: m.id, x: m.x, y: m.y, h: reservedH(m) }));
  // #619-6: 카드 전부가 쌓기 배치라서 저장 자리가 따로 없고, 전부 열 안에서 벌림 대상이다.
  // #1273 8번: 휴대폰에서는 같은 열의 빈 틈을 조금 줄인다(예약 높이 330px 기준은 그대로).
  const narrow = typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches;
  const moved = LT58Model.settleColumnGaps(list, new Set(moments.map(m => m.id)), narrow ? 16 : 24);
  for (const m of moments) {
    const y = moved.get(m.id);
    if (!Number.isFinite(y) || y === m.y) continue;
    m.y = y;
    layoutVersion++;
    const el = cardNodes.get(String(m.id));
    if (el) el.style.top = y + 'px';
  }
}

function shortBoard() { return innerWidth >= 700 && innerWidth < 1200 && innerHeight <= 500; }

function mobileBoardScroll() { return (innerWidth < 700 || shortBoard()) && !cinema; }

function mobileBoardBounds() {
  const cards = boardCards();
  if (!cards.length) return null;
  return {
    top: Math.min(...cards.map(c => c.y)),
    bottom: Math.max(...cards.map(c => c.y + c.h)),
    left: Math.min(...cards.map(c => c.x)),
    right: Math.max(...cards.map(c => c.x + c.w))
  };
}

function boardResizeMobile() {
  placeAll();
  const bounds = mobileBoardBounds();
  if (bounds) view.x = viewport.clientWidth / 2 - (bounds.left + bounds.right) * view.z / 2;
  applyView(false);
}

// 카드 위치와 독립적으로 이동형 판의 배경이 보이는 화면을 채우게 한다.
function fitWideSurfaceBackground() {
  const surface = world.querySelector('.surface');
  if (!surface) return;
  if (innerWidth < 1200) {
    surface.style.left = '';
    surface.style.right = '';
    return;
  }
  const width = viewport.clientWidth;
  const zoom = Math.max(0.1, view.z);
  // 화면 양쪽 바깥 24px까지 배경을 펼치되 카드 좌표·배율은 건드리지 않는다.
  surface.style.left = Math.min(48, (-24 - view.x) / zoom) + 'px';
  surface.style.right = Math.min(48, worldSize.w - (width + 24 - view.x) / zoom) + 'px';
}

function applyView(animated = false, { reposition = false } = {}) {
  // #1871: 배치 계산과 카드 그리기 시간을 구간 기록으로 남긴다.
  const clock = globalThis.performance;
  const layoutStart = clock ? clock.now() : 0;
  applyViewLayout(animated, { reposition });
  const drawStart = clock ? clock.now() : 0;
  syncCardNodes({ extra: cinemaFocusId === null ? [] : [cinemaFocusId] });
  try {
    clock?.measure('lt41:layout', { start: layoutStart, end: drawStart });
    clock?.measure('lt41:draw', { start: drawStart, end: clock.now() });
  } catch {}
}

function applyViewLayout(animated = false, { reposition = false } = {}) {
  // #2049: 늦은 배치는 스크롤 사건보다 먼저 올 수 있다. 기존 세로 판의 실제 위치를 먼저 읽는다.
  const keepScroll = !reposition && viewport.classList.contains('board-scroll');
  const previousScrollTop = viewport.scrollTop;
  world.style.setProperty('--lt-board-zoom', view.z);
  growBoard();
  fitWideSurfaceBackground();
  updateEmptyHint();
  const scroll = mobileBoardScroll();
  const space = $('#boardScrollSpace');
  viewport.classList.toggle('board-scroll', scroll);
  viewport.classList.toggle('board-scroll-editing', scroll && boardMode === 'mine');
  scheduleBoardMoreHint();
  if (scroll) {
    const bounds = mobileBoardBounds(), safe = boardSafeArea();
    if (bounds) {
      mobileBoardBaseY = safe.y - bounds.top * view.z;
      if (viewMode === 'fit') mobileBoardBaseY = Math.max(mobileBoardBaseY, view.y);
      // 실제 카드 끝을 지나 빈 판이 끝없이 이어지지 않도록 스크롤 길이를 정한다.
      space.style.height = Math.max(viewport.clientHeight, Math.ceil(mobileBoardBaseY + bounds.bottom * view.z + (viewport.clientHeight - safe.y - safe.h) + 24)) + 'px';
      world.classList.remove('lt-view-pan');
      world.style.transform = `translate(${view.x}px,${mobileBoardBaseY}px) scale(${view.z})`;
      viewport.scrollTop = keepScroll ? previousScrollTop : Math.max(0, mobileBoardBaseY - view.y);
      view.y = mobileBoardBaseY - viewport.scrollTop;
      $('#zoomLabel').textContent = Math.round(view.z * 100) + '%';
      return;
    }
  }
  space.style.height = '';
  viewport.scrollTop = 0;
  world.classList.toggle('lt-view-pan', animated);
  world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`;
  $('#zoomLabel').textContent = Math.round(view.z * 100) + '%';
}

// 순간이 기본 무대 밖(아래 줄)까지 놓이면 판을 늘린다. DOM을 읽지 않는 가벼운 계산이라 화면을 옮길 때마다 불러도 된다.
// #601: 카드마다 예약 높이를 넘겨 판이 실제 카드 높이만큼 자라게 한다 — 전에는 기본 260px로 계산해
// 마지막 줄 카드(썸네일이 실린 긴 카드)가 흰 판 밖으로 삐져나왔다.
function growBoard() {
  let s = LT58Model.boardSize(
    moments.map(m => ({ x: m.x, y: m.y, h: reservedH(m) }))
  );
  if (s.w === worldSize.w && s.h === worldSize.h) return;
  worldSize = s;
  world.style.width = s.w + 'px';
  world.style.height = s.h + 'px';
}

// #2238(대표 결정 12-06 23:06): 카드 자리 폭은 상세 판이 열렸는지에 따라 달라진다.
// 닫혀 있으면 판 전체 폭(오른쪽 빈 바탕 없음), 열려 있으면 상세 판 폭만큼 좁아진다(#2076 — 상세 판은 카드를 가리지 않는다).
// 사람이 놓은 '내 배치' 저장값은 건드리지 않고 보이는 배치만 이 폭에 맞춘다.
function boardDetailPanelOpen() {
  const detail = document.querySelector('#detail');
  return !!detail && detail.classList.contains('open');
}

function boardCardAreaWidth() {
  return Math.max(1, viewport.clientWidth - boardRightPanelReserve());
}

// 오른쪽에 떠 있는 판이 차지하는 폭. 상세 판은 열렸을 때만 카드 자리를 비키고,
// 기록이 적을 때 오는 '내 트리 한눈에' 판(#1359)은 늘 보이므로 두 폭 중 큰 쪽을 비운다.
function boardRightPanelReserve() {
  if (innerWidth < 1200) return 0;
  let reserve = 0;
  if (boardDetailPanelOpen()) {
    // 상세 판 요소의 실제 폭(--lt-board-detail-width:clamp(350px,30vw,440px))을 재고 32px 여백을 더한다.
    // 사용자 정의 속성은 getComputedStyle이 계산값을 주지 않으므로 요소에서 잰다.
    const detail = document.querySelector('.detail');
    const detailWidth = detail ? detail.getBoundingClientRect().width : 0;
    reserve = (detailWidth || Math.min(440, Math.max(350, innerWidth * 0.3))) + 32;
  }
  const info = document.querySelector('.lt1359-info');
  if (info) {
    const r = info.getBoundingClientRect();
    if (r.width > 0) reserve = Math.max(reserve, Math.round(viewport.clientWidth + viewport.getBoundingClientRect().left - r.left) + 16);
  } else if (moments.length <= 8) {
    // 한눈에 판은 기록이 8개 이하일 때 붙는다(wide-info-panel.js). 판이 붙기 전 첫 배치에서도 같은 폭을 비켜
    // 붙은 뒤 카드가 다시 움직이지 않게 한다(#1026 CLS). 폭·오른쪽 여백은 wide-info-panel.css와 같은 식이다.
    const width = Math.min(350, Math.max(250, innerWidth * 0.21));
    const edge = Math.min(76, Math.max(22, innerWidth * 0.03));
    reserve = Math.max(reserve, Math.round(width + edge) + 16);
  }
  return reserve;
}

// 상세 판을 여닫을 때 카드 자리 폭이 바뀌는 만큼을 0.3초 동안 부드럽게 옮긴다.
// 카드 자리(left/top)와 판 변환(transform)을 함께 보간하고, 움직임 줄이기 설정이면 곧바로 바꾼다.
const BOARD_AREA_MOTION_MS = 300;
let boardAreaMotionTimer = 0;
let boardDetailAreaIsOpen = null;
let boardDetailAreaZoom = 0;

function boardAreaMotionReduced() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function startBoardAreaMotion() {
  if (boardAreaMotionReduced()) return;
  cardLayer.classList.add('lt-area-move');
  world.classList.add('lt-view-shift');
  clearTimeout(boardAreaMotionTimer);
  boardAreaMotionTimer = setTimeout(stopBoardAreaMotion, BOARD_AREA_MOTION_MS + 80);
}

function stopBoardAreaMotion() {
  clearTimeout(boardAreaMotionTimer);
  cardLayer.classList.remove('lt-area-move');
  world.classList.remove('lt-view-shift');
}

// 좁아진(또는 넓어진) 카드 자리에 카드 묶음을 가운데 맞추고, 누른 카드가 그 자리 안에 보이게 판을 민다.
function fitBoardCardArea(zoomCap) {
  const areaWidth = boardCardAreaWidth();
  const box = LT58Model.contentBox(boardCards(), 0);
  if (innerWidth >= 1200 && box && box.w > 0) {
    view.z = Math.max(0.05, Math.min(zoomCap, (areaWidth - BOARD_SIDE_GAP) / box.w));
    view.x = (areaWidth - box.w * view.z) / 2 - box.x * view.z;
  }
  keepSelectedCardInArea();
}

function keepSelectedCardInArea() {
  if (innerWidth < 1200 || selected == null) return;
  const m = moments.find(x => String(x.id) === String(selected));
  const el = cardNodes.get(String(selected));
  if (!m || !el) return;
  const safe = boardSafeArea();
  const w = el.offsetWidth || 242;
  const h = el.offsetHeight || 240;
  const left = view.x + m.x * view.z;
  const right = left + w * view.z;
  const top = view.y + m.y * view.z;
  const bottom = top + h * view.z;
  if (left < safe.x) view.x += safe.x - left;
  else if (right > safe.x + safe.w) view.x -= right - (safe.x + safe.w);
  if (top < safe.y) view.y += safe.y - top;
  else if (bottom > safe.y + safe.h) {
    // 누른 카드가 아래쪽 긴 판에 있어도 판의 첫 줄이 안전 영역 위 경계(툴바 아래)를 넘어 올라가지 않게 위로 미는 양을 자른다(#2238·#987).
    const box = LT58Model.contentBox(boardCards(), 0);
    let up = bottom - (safe.y + safe.h);
    if (box && box.w > 0) up = Math.min(up, Math.max(0, view.y + box.y * view.z - safe.y));
    view.y -= up;
  }
}

// 상세 판 클래스(open)가 바뀔 때 한 번만 부른다 — 배치를 두 번 하지 않는다.
function syncBoardDetailArea() {
  const open = boardDetailPanelOpen();
  if (open === boardDetailAreaIsOpen) return;
  if (boardDetailAreaIsOpen === null) {
    boardDetailAreaIsOpen = open;
    return;
  }
  boardDetailAreaIsOpen = open;
  if (open) boardDetailAreaZoom = view.z;
  // 좁은 화면은 상세 판이 아래에서 올라와 카드 자리 폭을 바꾸지 않는다 — 다시 배치할 것이 없다.
  if (innerWidth < 1200) return;
  startBoardAreaMotion();
  placeAll();
  fitBoardCardArea(open ? Math.min(view.z, 0.92) : Math.max(view.z, boardDetailAreaZoom || view.z));
  applyView(false);
}

// 넓은 보드에는 상세 자리까지 제외한 뷰포트가 들어온다. 왼쪽 도구 창만 추가로 고려한다.
function boardSafeArea() {
  let vw = viewport.clientWidth,
    vh = viewport.clientHeight,
    left = 16,
    right = 16,
    top = 12,
    bottom = 12;
  if (innerWidth >= 760) {
    let lp = $('#leftPanel'),
      vr = viewport.getBoundingClientRect();
    if (lp) {
      let r = lp.getBoundingClientRect();
      if (r.width && r.right - vr.left < vw / 2) left = Math.max(16, r.right - vr.left + 12);
    }
    // #2238(대표 결정 12-06 23:06): 오른쪽 판(상세·한눈에)이 차지하는 만큼만 카드 자리에서 비킨다.
    right = 16 + boardRightPanelReserve();
  } else {
    /* #267: 좁은 판에서는 위에 순간 탐색 판(선택·책 열기)이, 오른쪽 아래에 시네마 단추가 카드 위에 뜬다 —
  처음 맞춤이 카드를 그 밑에 두도록 위·아래 자리를 비켜 둔다(판이 없으면 지금처럼 12px만 남긴다). */
    const vr = viewport.getBoundingClientRect();
    const pk = $('.lt-moment-picker');
    if (pk) {
      const r = pk.getBoundingClientRect();
      if (r.width) top = Math.max(top, r.bottom - vr.top + 12);
    }
    // 이어 보기가 공통 도구 줄로 옮겨가면 더 이상 판 위에 떠 있지 않다 — 판 아래 여백을 차지하지 않는다.
    const cb = $('.cinemaBtn');
    if (cb && !cb.closest('.lt-screen-toolbar')) {
      const r = cb.getBoundingClientRect();
      if (r.width) bottom = Math.max(bottom, vr.bottom - r.top + 12);
    }
  }
  // #2331: 아래 안내(#board-more-hint)가 보일 때는 카드 맞춤에서 그 높이만큼 아래를 비운다.
  // 안내는 판 아래 여백 안에 머물러 겹치지 않게 하고, 숨겨지면 원래 여백으로 돌아간다.
  const hint = $('#board-more-hint');
  if (hint && innerWidth >= 700 && !cinema && boardMoreHintVisible()) {
    hint.hidden = false;
    const label = window.LT41_I18N?.t(mobileBoardScroll() ? 'board.moreHintScroll' : 'board.moreHintDrag');
    if (label && hint.textContent !== label) hint.textContent = label;
    const hr = hint.getBoundingClientRect(), vr = viewport.getBoundingClientRect();
    if (hr.height > 0) bottom = Math.max(bottom, vr.bottom - hr.top + 4);
  }
  let w = vw - left - right;
  if (w < 260) {
    left = 16;
    w = vw - 32;
  }
  return { x: left, y: top, w: Math.max(1, w), h: Math.max(1, vh - top - bottom) };
}

function boardTreeId() {
  try {
    return String(window.parent.LT41?.tree?.id || '');
  } catch {
    return '';
  }
}

function readBoardView() {
  if (LTDEMO.visitReadOnly) return null;
  let id = boardTreeId();
  if (!id) return null;
  try {
    return LT58Model.savedView(JSON.parse(localStorage.getItem(BOARD_VIEW_KEY) || '{}')[id]);
  } catch {
    return null;
  }
}

function writeBoardView(v) {
  if (LTDEMO.visitReadOnly) return;
  let id = boardTreeId();
  if (!id) return;
  try {
    let all = JSON.parse(localStorage.getItem(BOARD_VIEW_KEY) || '{}');
    if (v) all = LT58Model.rememberView(all, id, v, Date.now());
    else delete all[id];
    localStorage.setItem(BOARD_VIEW_KEY, JSON.stringify(all));
  } catch {
    /* 저장소를 못 쓰면 이번 화면에서만 기억 */
  }
}

// 사용자가 옮기거나 확대한 뒤 부른다. 화면 가운데의 무대 좌표와 배율을 기억한다.
function noteUserView() {
  if (innerWidth < 700 || cinema || globalThis.__LT58?.transientNavigation) return;
  let vw = viewport.clientWidth,
    vh = viewport.clientHeight;
  userView = { cx: (vw / 2 - view.x) / view.z, cy: (vh / 2 - view.y) / view.z, z: view.z };
  userMoved = true;
  viewMode = 'user';
  clearTimeout(viewSaveTimer);
  viewSaveTimer = setTimeout(() => writeBoardView(userView), 400);
}

// #490: 화면 전환(두 장 앞뒤 바꿈)에서는 이 문서가 숨은 프레임(폭 0)에서 먼저 뜬다. 그때 한 맞춤을 '전체 보기'로
// 기억하면 드러난 뒤 resize가 맞춤(55%)을 다시 적용해 처음 80%·기억한 자리가 무시됐다 → 처음 자리 대기로 둔다.
// #1249: 휴대폰 일반 진입은 첫 카드부터 100% 크기로 실제 스크롤한다.
// 명시적으로 선택한 순간으로 진입할 때는 그 카드로 이동하되 모든 카드에 닿을 수 있다.
function wideBoardHorizontal(cards, viewportWidth, zoom) {
  const box = LT58Model.contentBox(cards, 0);
  if (!box || innerWidth < 1200) return null;
  const readable = cards.length <= 8 ? Math.max(zoom, 0.84) : zoom;
  const z = Math.min(readable, (viewportWidth - BOARD_SIDE_GAP) / box.w);
  return { z, x: (viewportWidth - box.w * z) / 2 - box.x * z };
}

// #1433: 판(.boardWorld)은 첫 자리(배율·위치·넓은 화면 판 여백)를 정한 뒤에 보인다(board.css).
// 정하기 전 모습이 먼저 그려졌다가 판 여백(left)이 바뀌면 판 전체가 밀린 것으로 잡힌다.
// #2111: 실행기가 오래 붐비면 뒤 스타일시트(identity.css)가 판 공개 뒤에 붙어 .lt-media 크기가 다시 잡히며
// 보드 CLS가 0.11까지 커졌다(#1026 느린 조건 390 밤 실패 기록). 판을 보이기 전에 스타일시트가 모두 받아져
// 화면에 적용됐는지 확인하고, 남은 것이 있으면 기다린다. 기다림은 4초에서 끊는다(아래 예외 타이머와 같은 기한).
let boardStyleWaitDeadline = 0;
function markBoardViewReady({ force = false } = {}) {
  if (!force) {
    // 스타일시트 목록을 읽을 수 없는 문서(시험용 가짜 document 등)에서는 기다릴 것이 없다고 보고 바로 판을 보인다.
    const sheets = typeof document.querySelectorAll === 'function' ? [...document.querySelectorAll('link[rel~="stylesheet"]')] : [];
    const pending = sheets.some((l) => !l.sheet || l.media.mediaText === 'print');
    if (pending) {
      if (!boardStyleWaitDeadline) boardStyleWaitDeadline = Date.now() + 4000;
      if (Date.now() < boardStyleWaitDeadline) { setTimeout(markBoardViewReady, 60); return; }
    }
  }
  document.documentElement.dataset.ltBoardView = 'ready';
}

function scheduleBoardStartView(ms) {
  boardStartPending += 1;
  setTimeout(() => {
    boardStartPending -= 1;
    boardStartView();
  }, ms);
}

function boardStartView({ reposition = false } = {}) {
  try {
    boardStartViewInner({ reposition });
  } finally {
    if (!boardStartPending) markBoardViewReady();
  }
}

function boardStartViewInner({ reposition = false } = {}) {
  if (innerWidth < 700) {
    const bounds = mobileBoardBounds();
    viewMode = 'start';
    const openId = new URLSearchParams(location.search).get('open');
    if (openId && typeof focusBoardMoment === 'function' && (reposition || !viewport.classList.contains('board-scroll') || viewport.scrollTop === 0)) focusBoardMoment(openId, false);
    else if (bounds) {
      view.z = 1;
      view.x = viewport.clientWidth / 2 - (bounds.left + bounds.right) / 2;
      view.y = boardSafeArea().y - bounds.top;
      applyView(false, { reposition });
    } else fitAll(false);
    return;
  }
  if (shortBoard()) {
    const bounds = mobileBoardBounds(), safe = boardSafeArea();
    if (bounds) {
      viewMode = 'start';
      // #2331: 짧은 가로 화면은 세로 스크롤로 본다 — 묶음 전체 높이에 맞추면 배율이 3%까지 줄는다(844×390 실측).
      // 폭 기준(읽히는 배율 0.8)을 쓰고, 높이는 스크롤이 맡긴다.
      const boardW = bounds.right - bounds.left;
      view.z = Math.min(0.8, safe.w / Math.max(1, boardW));
      view.x = safe.x + (safe.w - boardW * view.z) / 2 - bounds.left * view.z;
      view.y = safe.y - bounds.top * view.z;
      applyView(false, { reposition });
      return;
    }
  }
  let vw = viewport.clientWidth,
    vh = viewport.clientHeight,
    cards = boardCards(),
    saved = userView || readBoardView();
  // #536: 기억한 자리의 적용·버림 판정까지 모델(LT58Model.startView)이 맡는다 — 처음 자리와 같은
  // 판 규칙(덮거나 가운데)을 함께 거치게 해 넓은 화면에서 판이 한쪽으로 쏠리지 않게 한다.
  growBoard();
  const safe = boardSafeArea();
  let v = LT58Model.startView({
    viewport: { w: vw, h: vh },
    safe,
    cards,
    world: worldSize,
    focusId: LTDEMO.get?.(),
    firstId: moments.find(m => m.first)?.id,
    saved,
    fitSaved: !userMoved
  });
  // #987: 날짜순 첫 화면은 첫 줄과 핀이 제목 아래에서 시작한다. 직접 옮긴 판은 유지한다.
  if (
    v.mode !== 'user' &&
    boardMode === 'date' &&
    cards.length &&
    !new URLSearchParams(location.search).has('open')
  )
    v.y = Math.max(v.y, safe.y + 20 - Math.min(...cards.map(c => c.y)) * v.z);
  viewMode = v.mode === 'user' ? 'user' : 'start';
  if (v.mode === 'user') userView = saved;
  else if (innerWidth >= 1200) {
    const horizontal = wideBoardHorizontal(cards, boardCardAreaWidth(), v.z);
    if (horizontal) Object.assign(v, horizontal);
  }
  Object.assign(view, { x: v.x, y: v.y, z: v.z });
  applyView(false);
  // #987: 상세를 여는 여덟 카드 트리는 실제 회전 카드 경계를 기준으로 판을 다시 맞춘다.
  if (innerWidth >= 1200 && cards.length === 8 && viewMode !== 'user') {
    const bounds = [...cardLayer.querySelectorAll('.card[data-id]')].map(el => el.getBoundingClientRect());
    const frame = viewport.getBoundingClientRect();
    const left = Math.min(...bounds.map(r => r.left)) - frame.left;
    const right = Math.max(...bounds.map(r => r.right)) - frame.left;
    const width = right - left;
    if (left < 16 || right > vw - 16) {
      const worldLeft = (left - view.x) / view.z;
      view.z = Math.min(view.z, (vw - 48) / width * view.z);
      view.x = (vw - width * view.z / v.z) / 2 - worldLeft * view.z;
      applyView(false);
    }
  }
}

// 전체 보기: 순간이 있는 곳 전부를 보이는 칸에 맞춘다(최대 0.92배). 순간이 없으면 무대 전체.
// #856의 '제목 자리 함께 재기'는 판 제목이 무대 밖 머리글로 나가면서(#891 CTO) 필요 없어졌다 —
// 제목은 판(#viewport) 바깥에 있고 판은 제목 아래끝 + 16px부터 시작하므로 카드가 제목에 닿거나 잘릴 수 없다.
function fitAll(animated = true, { reposition = true } = {}) {
  let vw = viewport.clientWidth,
    vh = viewport.clientHeight,
    cards = boardCards();
  if ((innerWidth < 700 || shortBoard()) && cards.length) {
    boardStartView({ reposition });
    viewMode = 'fit';
    applyView(animated, { reposition });
    return;
  }
  if (!cards.length) {
    let z = LT58Model.fitZoom(vw, vh);
    view.z = z;
    view.x = (vw - 2400 * z) / 2;
    view.y = (vh - 2200 * z) / 2;
  } else {
    let v = LT58Model.fitViewBox(cards, null, boardSafeArea(), 0.92);
    if (!v) {
      let z = LT58Model.fitZoom(vw, vh);
      v = { z, x: (vw - 2400 * z) / 2, y: (vh - 2200 * z) / 2 };
    }
    view.z = v.z;
    view.x = v.x;
    view.y = v.y;
  }
  viewMode = 'fit';
  applyView(animated);
}

// 창 크기가 바뀌면: 전체 보기 중이면 다시 맞추고, 아니면 처음 자리(또는 기억한 자리)를 다시 계산한다.
function boardResize() {
  if (innerWidth < 700 || cinema) return;
  placeAll();
  if (viewMode === 'fit') fitAll(false, { reposition: false });
  else boardStartView();
}

// 확대·축소 단추는 화면 가운데를 기준으로 한다(예전에는 무대 왼쪽 위 기준이라 보던 곳이 밀려났다).
function zoomAtCenter(nz) {
  let vw = viewport.clientWidth,
    vh = viewport.clientHeight,
    cx = (vw / 2 - view.x) / view.z,
    cy = (vh / 2 - view.y) / view.z;
  view.z = nz;
  view.x = vw / 2 - cx * nz;
  view.y = vh / 2 - cy * nz;
  applyView(false, { reposition: true });
  noteUserView();
}

// #601: '다음 순간 보기'·'이전 순간 보기' 단추는 상세의 이어진 순간 카드로 대체됐다.
// 전체 보기는 '처음으로' 돌아가는 단추이기도 하다: 기억한 자리를 지운다(다음에 열면 읽을 수 있는 처음 자리).
function fitAllByUser() {
  if (globalThis.__LT58?.transientNavigation) return fitAll(true);
  userView = null;
  userMoved = false;
  clearTimeout(viewSaveTimer);
  writeBoardView(null);
  fitAll(true);
}
