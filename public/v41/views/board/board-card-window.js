// 카드 글자와 보이는 카드·접힌 점 그리기. 상태와 시작 순서는 board.js가 맡는다.
function titleMode() {
  try {
    return window.parent?.LT41?.prefs?.titleDisplay || 'both';
  } catch {
    return 'both';
  }
}

function titleInfo(m) {
  const v = window.LTTitle?.titleView?.(m, titleMode());
  const note = String(m?.note ?? '').trim();
  // #2256: 제목 규칙(LTTitle)이 아직 도착하지 않은 첫 그림에서는 저장 제목을 그대로 보인다 —
  // 규칙이 오면 'lt-title-ready'에서 카드를 다시 그려 자동 문구를 거른다. 규칙보다 먼저 그리는
  // 첫 그림에서 마음 한마디·'이름 없는 순간'으로 대신 그리면 정상 제목이 잠깐 사라진다.
  if (!v) return { main: m?.title || note || window.LT41_I18N?.t('board.untitledMoment') || '', sub: '' };
  return { main: v.main || note || window.LT41_I18N?.t('board.untitledMoment') || '', sub: v.sub || '' };
}

function titleMain(m) {
  return titleInfo(m).main;
}

function titleSub(m) {
  return titleInfo(m).sub;
}

function dateText(v) {
  return window.LTTitle?.formatDisplayDate?.(v) || v || '';
}

// 순간마다 DOM을 훑으면 순간 수의 제곱이 든다(#1871) — 카드 노드를 id별로 한 번에 모아 쓴다.
function cardElsById() {
  const els = new Map();
  for (const el of cardLayer.querySelectorAll('[data-id]')) if (!els.has(el.dataset.id)) els.set(el.dataset.id, el);
  return els;
}

function isWindowed() {
  return moments.length > BOARD_WINDOW_LIMIT;
}

function windowedCardBox(m) {
  const featured = featuredForWidth();
  ensureCardSizes(featured);
  const size = exactCardSize(m, featured);
  return { x: m.x, y: m.y, w: size.w, h: size.h };
}

function cardBoxOf(m, featured) {
  const size = modelCardSize(m, featured);
  return { x: m.x, y: m.y, w: size.w, h: size.h };
}

// 큰 판은 그리지 않은 카드의 크기를 전부 읽지 않고, 모양별로 한 번 잰 크기와 배치 정보로 잡는다.
function boardCards() {
  if (isWindowed()) {
    const featured = featuredForWidth();
    ensureCardSizes(featured);
    const stamp = `${sizeEpoch}|${sizeRevision}|${layoutVersion}|${moments.length}|${innerWidth}|${featured}`;
    if (boxesCache && boxesCache.arr === moments && boxesCache.stamp === stamp) return boxesCache.list;
    const list = moments.map(m => ({ id: m.id, ...cardBoxOf(m, featured) }));
    boxesCache = { arr: moments, stamp, list };
    return list;
  }
  const els = cardElsById();
  return moments.map(m => {
    const el = els.get(String(m.id));
    return { id: m.id, x: m.x, y: m.y, w: el?.offsetWidth || 242, h: el?.offsetHeight || 260 };
  });
}

// 휴대폰 판: 다음 한 화면 안의 지연 썸네일만 먼저 요청한다(카드 상자는 배치 정보로 잡는다).
function warmThumbsNearViewport() {
  const vh = viewport.clientHeight;
  const featured = featuredForWidth();
  ensureCardSizes(featured);
  let started = 0;
  for (const m of moments) {
    const top = m.y * view.z + view.y;
    if (top > vh * 2 || top + modelCardSize(m, featured).h * view.z < 0) continue;
    const el = cardNodes.get(String(m.id));
    if (!el || el.classList.contains('filteredOut')) continue;
    for (const img of el.querySelectorAll('.lt-yt-preview img[loading="lazy"]')) {
      if (img.complete) continue;
      img.loading = 'eager';
      if (++started >= 8) break;
    }
    if (started >= 8) break;
  }
}

function currentFilterState() {
  return {
    mediaFilter: $('#mediaFilter')?.value || 'all',
    keywordFilter: $('#keywordFilter')?.value || 'all',
    maxOrder: LT58Model.maxCreatedOrder(moments)
  };
}

function paintCardState(el, m, filterState) {
  el.classList.toggle('selected', m.id === selected);
  el.classList.toggle('pathMember', activePathIds.has(m.id));
  el.classList.toggle('filteredOut', !LT58Model.filterVisible(m, filterState, connections));
  if (cinemaFocusId !== null) {
    el.classList.toggle('cinemaFocus', String(m.id) === cinemaFocusId);
    el.classList.toggle('cinemaDim', String(m.id) !== cinemaFocusId);
  }
}

function setCinemaFocus(id) {
  cinemaFocusId = String(id);
  for (const [key, el] of cardNodes) {
    el.classList.toggle('cinemaFocus', key === cinemaFocusId);
    el.classList.toggle('cinemaDim', key !== cinemaFocusId);
  }
}

function clearCinemaFocus() {
  cinemaFocusId = null;
  for (const el of cardNodes.values()) el.classList.remove('cinemaDim', 'cinemaFocus');
}

function replaceCardNodes() {
  cardLayer.innerHTML = '';
  cardNodes.clear();
  clearDotNodes();
  resetSizeCaches();
  syncCardNodes();
}

// 카드 노드를 '보여야 할 카드'와 맞춘다. 큰 판은 화면 근처(extra는 반드시 포함)만, 작은 판은 전부다.
// 끌고 있는 카드와 초점을 가진 카드는 창 밖이어도 떼지 않는다. 노드는 순간 순서대로 끼운다(Tab 순서 유지).
function syncCardNodes({ extra = [] } = {}) {
  if (!activeCardRenderer) return;
  const windowed = isWindowed();
  const hold = windowed && boardBootHold;
  // #2238: 창은 카드가 살아가는 카드 자리(상세 자리를 뺀 폭) 기준으로 본다 — 판(#viewport)이 화면 전체 폭이어도
  // 카드는 그 자리 안에만 있으니, 창을 전체 폭으로 볼 필요는 없다.
  const win = windowed && !hold ? LT58Model.boardWindowOf(view, boardCardAreaWidth(), viewport.clientHeight) : null;
  const extraIds = new Set(extra.map(String));
  const shownIds = new Set();
  for (const m of moments) {
    const id = String(m.id);
    const on = !windowed || (!hold && (extraIds.has(id) || LT58Model.inBoardWindow({ x: m.x, y: m.y, w: 264, h: reservedH(m) }, win)));
    if (on) shownIds.add(id);
  }
  const keep = new Set();
  if (drag) keep.add(String(drag.id));
  const focused = document.activeElement?.closest?.('#cardLayer .card[data-id]');
  if (focused) keep.add(focused.dataset.id);
  // #1919 51번·#1912: 창 안 순간이 상한보다 많으면 카드는 꼭 필요한 것(끄는 카드·초점·extra)만 두고 나머지는 가벼운 판으로 그린다.
  if (windowed && !hold && shownIds.size > BOARD_DRAW_CAP) {
    const real = new Set([...extraIds].filter(id => shownIds.has(id)));
    syncDotNodes(shownIds, new Set([...real, ...keep]));
    shownIds.clear();
    for (const id of real) shownIds.add(id);
  } else if (dotNodes.size) clearDotNodes();
  for (const [id, el] of cardNodes) {
    if (shownIds.has(id) || keep.has(id)) continue;
    el.remove();
    cardNodes.delete(id);
  }
  const fresh = moments.filter(m => shownIds.has(String(m.id)) && !cardNodes.has(String(m.id)));
  const made = new Map();
  let filterState = null;
  if (fresh.length) {
    const featured = featuredForWidth();
    const tpl = document.createElement('template');
    tpl.innerHTML = fresh.map(m => activeCardRenderer(m, featured)).join('');
    for (const el of tpl.content.children) made.set(el.dataset.id, el);
    filterState = currentFilterState();
  }
  let prev = null;
  const created = [];
  for (const m of moments) {
    const id = String(m.id);
    let el = cardNodes.get(id);
    if (!el && made.has(id)) {
      el = made.get(id);
      created.push([m, el]);
      cardNodes.set(id, el);
      const pos = previewPositions?.get(m.id);
      if (pos) {
        el.style.left = pos.x + 'px';
        el.style.top = pos.y + 'px';
      }
      paintCardState(el, m, filterState);
      // #894: 카드 안의 그림·링크 기본 끌기를 막는다 — 끌기가 보드 밖(셸)으로 새어 나가 '놓으면 담아요' 판이 떴다.
      el.querySelectorAll('img,a').forEach(x => {
        x.draggable = false;
        x.setAttribute('draggable', 'false');
      });
      bindCardV11(el);
      cardLayer.insertBefore(el, prev ? prev.nextSibling : cardLayer.firstChild);
    }
    if (el) prev = el;
  }
  // 새로 그린 카드의 실제 크기를 한 번에 읽어 기억한다(그리지 않은 카드는 읽지 않는다).
  if (windowed && created.length) {
    const featured = featuredForWidth();
    syncSizeContext(featured);
    for (const [m, el] of created) {
      const w = el.offsetWidth, h = el.offsetHeight;
      if (w > 0 && h > 0) noteExactSize(m, { w, h }, featured);
    }
  }
}

function boardDotLayer() {
  let layer = document.getElementById('boardDotLayer');
  if (!layer) {
    layer = document.createElement('div');
    layer.id = 'boardDotLayer';
    layer.className = 'boardDotLayer';
    layer.setAttribute('aria-hidden', 'true');
    cardLayer.before(layer);
  }
  return layer;
}

function clearDotNodes() {
  for (const el of dotNodes.values()) el.remove();
  dotNodes.clear();
  dotStamp = '';
}

function dotBox(m, b, at) {
  const p = at(m), s = dotScale;
  return { x: Math.round(p.x * s), y: Math.round(p.y * s), w: Math.max(1, Math.round(b.w * s)), h: Math.max(1, Math.round(b.h * s)) };
}

function syncDotNodes(ids, skip) {
  const layer = boardDotLayer();
  for (const [id, el] of dotNodes) {
    if (ids.has(id) && !skip.has(id)) continue;
    el.remove();
    dotNodes.delete(id);
  }
  const boxes = new Map(boardCards().map(c => [String(c.id), c]));
  const at = m => previewPositions?.get(m.id) || m;
  // 배율이 그린 때와 많이 달라지면(4분의 1 넘게) 줄인 좌표를 다시 잡는다.
  const z = Math.max(0.0001, view.z);
  if (!dotNodes.size || z / dotScale > 1.25 || z / dotScale < 0.8) dotScale = z;
  layer.style.setProperty('--dot-k', String(1 / dotScale));
  const stamp = boxesCache?.stamp + '|' + dotScale + '|' + (previewPositions ? previewSig : '');
  if (stamp !== dotStamp) {
    dotStamp = stamp;
    const byId = new Map(moments.map(m => [String(m.id), m]));
    for (const [id, el] of dotNodes) {
      const m = byId.get(id);
      const b = boxes.get(id);
      if (!m || !b) continue;
      const d = dotBox(m, b, at);
      el.style.setProperty('--x', d.x + 'px');
      el.style.setProperty('--y', d.y + 'px');
      el.style.setProperty('--w', d.w + 'px');
      el.style.setProperty('--h', d.h + 'px');
    }
  }
  const html = [];
  const fresh = [];
  for (const m of moments) {
    const id = String(m.id);
    if (!ids.has(id) || skip.has(id) || dotNodes.has(id)) continue;
    const b = boxes.get(id);
    if (!b) continue;
    const d = dotBox(m, b, at);
    html.push(`<i class="boardDot" data-id="${esc(id)}" style="--x:${d.x}px;--y:${d.y}px;--w:${d.w}px;--h:${d.h}px"></i>`);
    fresh.push(m);
  }
  if (!html.length) return;
  const tpl = document.createElement('template');
  tpl.innerHTML = html.join('');
  const filterState = currentFilterState();
  [...tpl.content.children].forEach((el, i) => {
    const m = fresh[i];
    dotNodes.set(String(m.id), el);
    el.classList.toggle('selected', m.id === selected);
    el.classList.toggle('pathMember', activePathIds.has(m.id));
    el.classList.toggle('filteredOut', !LT58Model.filterVisible(m, filterState, connections));
  });
  layer.append(tpl.content);
}

function releaseBoardBootHold() {
  boardBootHold = false;
}

// #1321: 카드 묶음 아래 빈 판이 240px 이상일 때만 점선 자리를 보여 준다.
// 판 높이는 그대로 두고, 자리 표시는 얹기만 한다. 쓰기 가능·넓은 화면·시네마 밖에서만 쓴다.
function updateEmptyHint() {
  // 카드를 다시 그리면 안내도 함께 지워진다 — 그릴 때마다 다시 붙인다.
  let emptyHint = document.getElementById('boardEmptyHint');
  if (!emptyHint) {
    emptyHint = document.createElement('div');
    emptyHint.id = 'boardEmptyHint';
    emptyHint.className = 'board-empty-hint';
    emptyHint.setAttribute('aria-hidden', 'true');
    const hintSpan = document.createElement('span');
    hintSpan.textContent = window.LT41_I18N?.t('board.dropHereHint') ?? '';
    emptyHint.appendChild(hintSpan);
    emptyHint.hidden = true;
    cardLayer.appendChild(emptyHint);
  }
  const hintLabel = window.LT41_I18N?.t('board.dropHereHint');
  const hintSpanNow = emptyHint.querySelector('span');
  if (hintLabel && hintSpanNow) hintSpanNow.textContent = hintLabel;
  if (!boardSaveEnabled() || mobileBoardScroll() || cinema || !moments.length) {
    emptyHint.hidden = true;
    return;
  }
  const cards = boardCards();
  if (!cards.length) { emptyHint.hidden = true; return; }
  const left = Math.min(...cards.map((c) => c.x));
  const right = Math.max(...cards.map((c) => c.x + c.w));
  const bottom = Math.max(...cards.map((c) => c.y + c.h));
  // 무대 안쪽 여백 48px는 CSS의 .surface inset과 같은 값이다(새 상수를 만들지 않는다).
  const free = worldSize.h - 48 - bottom - 24;
  if (free < 240) { emptyHint.hidden = true; return; }
  emptyHint.hidden = false;
  emptyHint.style.left = left + 'px';
  emptyHint.style.top = bottom + 24 + 'px';
  emptyHint.style.width = Math.max(520, right - left) + 'px';
  // #2167: 판의 기본 높이(2200px) 때문에 여덟 장 아래 안내가 늘 320px이었다.
  // 카드는 그대로 두고 끌어 놓는 짧은 한 줄만 안내로 남긴다.
  const cardHeight = Math.max(...cards.map((c) => c.h));
  const density = cards.length > 8 ? 0.8 : 1;
  const zoom = Math.max(0.5, view.z || 1);
  const rowSpace = Math.min(cardHeight * 0.6 * density, viewport.clientHeight * 0.24 / zoom);
  emptyHint.style.height = Math.max(120, Math.min(free, Math.round(rowSpace))) + 'px';
}

// #619-4: 지금 화면(보이는 칸)에 걸친 카드 수. 배치 모드를 바꾼 뒤 0이면 전체 맞춤으로 되돌린다.
function visibleCardCount() {
  const vr = viewport.getBoundingClientRect();
  let n = 0;
  // #1919 51번: 가벼운 판으로 그린 순간도 보이는 순간이다(전체 보기 뒤 배치를 바꿔도 다시 맞추지 않는다).
  for (const el of world.querySelectorAll('#cardLayer .card, .boardDot')) {
    const r = el.getBoundingClientRect();
    if (
      r.right > vr.left + 4 &&
      r.left < vr.right - 4 &&
      r.bottom > vr.top + 4 &&
      r.top < vr.bottom - 4
    )
      n++;
  }
  return n;
}
