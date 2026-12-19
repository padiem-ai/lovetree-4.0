// 카드 순서, 배치 모드, 되돌리기와 다시하기. 상태와 시작 순서는 board.js가 맡는다.
function boardModeKey() {
  const id = boardTreeId();
  return id ? BOARD_MODE_KEY + ':' + id : BOARD_MODE_KEY;
}

function readBoardMode() {
  if (LTDEMO.visitReadOnly) return 'date';
  try {
    return localStorage.getItem(boardModeKey()) === 'mine' ? 'mine' : 'date';
  } catch {
    return 'date';
  }
}

function writeBoardMode(mode) {
  if (LTDEMO.visitReadOnly) return;
  try {
    localStorage.setItem(boardModeKey(), mode);
  } catch {
    /* 저장소를 못 쓰면 이번 화면에서만 기억 */
  }
}

// 첫 트리 안내(#213 3번)와 같은 저장 규칙: 닫았을 때만 localStorage에 '봤음'을 남긴다.
const BOARD_MODE_GUIDE_KEY = 'lt41.tips.boardMode';
function boardModeGuideSeen() {
  try { return localStorage.getItem(BOARD_MODE_GUIDE_KEY) === '1'; } catch { return false; }
}

// #2238(CTO 2차 3번): 안내가 떠 있는 동안에는 단추 설명 말풍선을 겹쳐 띄우지 않는다 — board-extras.js가 물어본다.
function boardModeGuideShowing() {
  const el = $('#toast');
  return !!(el && el.classList.contains('boardModeGuide'));
}

function showBoardModeGuide() {
  if (LTDEMO.visitReadOnly || boardModeGuideSeen()) return false;
  const el = $('#toast');
  if (!el) return false;
  toastTimer.cancel();
  // 이미 떠 있는 단추 설명(누름 직전 초점으로 뜬 것)은 감춘다.
  if (typeof hideBoardTip === 'function') hideBoardTip();
  const message = document.createElement('span');
  message.textContent = globalThis.LT41_I18N?.t('board.modeGuide') ?? '카드를 끌어서 내 마음대로 놓아 보세요. 되돌리기로 한 단계씩 되돌릴 수 있어요.';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'boardModeGuideClose';
  close.setAttribute('aria-label', globalThis.LT41_I18N?.t('board.guideCloseAria') ?? '안내 닫기');
  close.textContent = globalThis.LT41_I18N?.t('board.close') ?? '닫기';
  close.addEventListener('click', () => {
    try { localStorage.setItem(BOARD_MODE_GUIDE_KEY, '1'); } catch {}
    toastTimer.cancel();
    el.classList.remove('boardModeGuide', 'show');
    el.replaceChildren();
  }, { once: true });
  el.replaceChildren(message, close);
  el.classList.add('boardModeGuide', 'show');
  return true;
}

function setBoardMode(mode, { save = true, replace = true, animate = false, reposition = false } = {}) {
  if (mode !== 'date' && mode !== 'mine') return;
  boardMode = mode;
  updateBoardHistoryControls();
  if (save) writeBoardMode(mode);
  for (const b of document.querySelectorAll('[data-board-mode]'))
    b.setAttribute('aria-pressed', b.dataset.boardMode === mode ? 'true' : 'false');
  // #619-6: '내 배치'는 좌표 복원이 아니라 순서 배치다(순서가 있으면 순서대로 쌓는다; 옛 좌표는 payload 보존만).
  if (replace) {
    if (animate) cardLayer.querySelectorAll('.card').forEach(el => el.classList.add('shiftPreview'));
    placeAll();
    settlePlacedCards();
  }
  applyView(false, { reposition });
  // #619-4: 배치를 바꾼 뒤 화면에 카드가 하나도 없으면 자동으로 전체 맞춤한다(전환 직후 빈 화면 방지).
  if (replace && !visibleCardCount()) fitAll(false);
}

// #619-6: '내 배치'의 순서는 좌표가 아니라 저장된 순서다(서버 변경 없이 y에 순위를 실어 보낸다 — board-model의 orderOfMoments).
// 순서 값이 없으면 옛 x·y(핀보드 칸 자리)를 순서로 한 번 바꿔 읽고, 좌표는 그대로 둔다(지우지 않는다).
function projectBoardOrder() {
  const saved = LT58Model.orderOfMoments(LTDEMO.moments);
  if (saved) return saved;
  const slots = savedSlotsOf(moments);
  const rest = LT58Model.dateDescOrder(moments.filter(m => !slots.has(m.id)));
  return LT58Model.orderFromSaved(slots, rest);
}

function orderRank(id) {
  return momentOrder.indexOf(id);
}

function captureBoardOrderState() {
  return {
    mode: boardMode,
    momentOrder: momentOrder.slice(),
    hasSavedBoardOrder,
    clearSavedBoardOrder,
    saved: moments.map(m => ({
      id: m.id,
      savedPos: !!m.savedPos,
      savedXY: m.savedXY ? { ...m.savedXY } : null
    }))
  };
}

function restoreBoardOrderState(state, { mode = state?.mode } = {}) {
  if (!state) return;
  const currentIds = new Set(moments.map(m => m.id));
  momentOrder = (state.momentOrder || []).filter(id => currentIds.has(id));
  const restored = new Set(momentOrder);
  momentOrder.push(...LT58Model.dateDescOrder(moments).filter(id => !restored.has(id)));
  hasSavedBoardOrder = state.hasSavedBoardOrder === true;
  clearSavedBoardOrder = state.clearSavedBoardOrder === true;
  const saved = new Map((state.saved || []).map(item => [item.id, item]));
  for (const m of moments) {
    const old = saved.get(m.id);
    if (!old) continue;
    m.savedPos = old.savedPos;
    m.savedXY = old.savedXY ? { ...old.savedXY } : null;
  }
  setBoardMode(mode === 'date' ? 'date' : 'mine');
}

// #619-6: 끼워 넣기 — 끄는 동안 자리를 보이기 위해 끌고 있는 카드를 뺀 나머지 카드를 현재 순서로 다시 쌓은 자리다.
function insertCells(excludeId) {
  const seq = momentOrder.filter(id => id !== excludeId);
  const positions = boardStackPositions(seq);
  const els = cardElsById();
  const windowed = isWindowed();
  const byId = windowed ? new Map(moments.map(m => [m.id, m])) : null;
  const featured = windowed ? featuredForWidth() : '';
  if (windowed) ensureCardSizes(featured);
  return seq.map((id, i) => {
    const pos = positions.get(id);
    const el = els.get(String(id));
    const m = windowed ? byId.get(id) : null;
    const box = windowed
      ? modelCardSize(m, featured)
      : {
          w: el ? el.offsetWidth || 242 : 242,
          h: el?.offsetHeight || boardReservedHeight(id)
        };
    return { id, index: i, x: pos.x, y: pos.y, w: box.w, h: box.h };
  });
}

// 끌고 있는 카드가 어디에 끼어드는지: 남은 카드 가운데 가장 가까운 카드의 앞/뒤로 들어간다.
function insertIndexAt(px, py, excludeId) {
  const cells = insertCells(excludeId);
  if (!cells.length) return { index: 0, target: null, after: false };
  let best = null,
    bd = Infinity;
  for (const c of cells) {
    const cx = c.x + c.w / 2,
      cy = c.y + c.h / 2;
    const d = (px - cx) * (px - cx) + (py - cy) * (py - cy);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  const cx = best.x + best.w / 2,
    cy = best.y + best.h / 2;
  const dx = px - cx;
  let after;
  // #1635: 영상 조작 줄로 카드 높이가 달라져도 중앙선 ±1px에서는 좌우 위치로 앞뒤를 판단한다.
  // 화면 배율·소수점 반올림 때문에 같은 줄 끌기가 한 칸 뒤로 바뀌지 않도록 한다.
  if (Math.abs(dx) > best.w / 2 || Math.abs(py - cy) <= 1) after = dx > 0;
  else after = py > cy;
  return { index: best.index + (after ? 1 : 0), target: best.id, after };
}

// 놓으면 그 자리에 끼어들고 나머지는 순서대로 다시 쌓인다. 저장은 순서(순위) 그대로다.
function commitInsert(id, index, { before = captureBoardOrderState(), showUndo = true } = {}) {
  const seq = momentOrder.filter(x => x !== id);
  const at = Math.max(0, Math.min(seq.length, index));
  seq.splice(at, 0, id);
  if (before.momentOrder.length === seq.length && before.momentOrder.every((value, i) => value === seq[i])) {
    restoreBoardOrderState(before);
    return false;
  }
  momentOrder = seq;
  hasSavedBoardOrder = true;
  clearSavedBoardOrder = false;
  setBoardMode('mine', { animate: before.mode !== 'mine' });
  saveBoardLayout(before, () => { if (showUndo) showBoardOrderUndo(); });
  return true;
}

// #1072 A-17: 카드 순서 단추 한 벌과 순서 옮기기 — 키보드로도 '내 배치' 순서를 바꿀 수 있게 한다.
// 끌기와 같은 저장 경로(commitInsert·persistBoard)를 쓴다. 첫 장에서 앞으로·끝 장에서 뒤로는 아무 것도 하지 않는다.
function cardOrderHTML(m) {
  if (!canEditBoard || LTDEMO.readOnly) return '';
  const label = esc(titleMain(m));
  return `<div class="cardOrder"><button type="button" class="orderBtn" data-order-id="${m.id}" data-order-dir="prev" aria-label="${esc(globalThis.LT41_I18N?.t('board.cardForwardAria', { title: titleMain(m) }) ?? (titleMain(m) + ' 카드를 한 장 앞으로'))}"><span aria-hidden="true">↑</span></button><button type="button" class="orderBtn" data-order-id="${m.id}" data-order-dir="next" aria-label="${esc(globalThis.LT41_I18N?.t('board.cardBackAria', { title: titleMain(m) }) ?? (titleMain(m) + ' 카드를 한 장 뒤로'))}"><span aria-hidden="true">↓</span></button></div>`;
}

function moveCardOrder(id, dir) {
  if (boardLayoutSaving || drag || !canEditBoard || LTDEMO.readOnly) return false;
  const at = momentOrder.indexOf(id);
  if (at < 0) return false;
  const to = dir === 'prev' ? at - 1 : at + 1;
  if (to < 0 || to >= momentOrder.length) return false;
  return commitInsert(id, to, { showUndo: false });
}

async function resetBoardOrder() {
  if (!boardSaveEnabled() || boardMode !== 'mine' || boardLayoutSaving || drag) return;
  if (!await askConfirm(globalThis.LT41_I18N?.t('board.resetOrderConfirm') ?? '내가 정한 카드 자리와 순서를 초기화할까요? 날짜순으로 돌아갑니다.')) return;
  if (!boardSaveEnabled() || boardMode !== 'mine' || boardLayoutSaving || drag) return;
  const before = captureBoardOrderState();
  // #1919 16번: dateDescOrder는 이미 id 배열을 돌려준다 — 한 번 더 .id를 읽으면 순서가 undefined로 채워져
  // 앞으로·뒤로가 아무 일도 하지 않고 끌어 놓기 자리가 어긋났다.
  momentOrder = LT58Model.dateDescOrder(moments);
  hasSavedBoardOrder = false;
  clearSavedBoardOrder = true;
  for (const m of moments) {
    m.savedPos = false;
    m.savedXY = null;
  }
  setBoardMode('date');
  saveBoardLayout(before, () => toast(globalThis.LT41_I18N?.t('board.orderReset') ?? '배치를 초기화했어요.'));
}

function updateBoardHistoryControls() {
  const editable = canEditBoard && !LTDEMO.readOnly;
  for (const [id, stack] of [['undoBtn', undoStack], ['redoBtn', redoStack]]) {
    const button = document.getElementById(id);
    if (!button) continue;
    button.hidden = !editable;
    button.disabled = boardLayoutSaving || !stack.length;
  }
  const reset = $('#boardResetOrderBtn');
  if (reset) {
    reset.hidden = !boardSaveEnabled() || boardMode !== 'mine';
    reset.disabled = boardLayoutSaving;
  }
}

function recordBoardHistory(entry) {
  dismissBoardOrderUndo();
  undoStack.push(entry);
  redoStack.length = 0;
  updateBoardHistoryControls();
}

function captureBoardSnapshot() {
  return JSON.stringify({ moments, connections, order: captureBoardOrderState() });
}

function snapshot() {
  recordBoardHistory({ board: captureBoardSnapshot() });
}

function saveBoardChange(onSettled) {
  if (exampleBoard) {
    onSettled({ ok: true });
    return;
  }
  boardLayoutSaving = true;
  updateBoardHistoryControls();
  persistBoard({
    onSettled: result => {
      boardLayoutSaving = false;
      onSettled(result);
      updateBoardHistoryControls();
    }
  });
}

function saveBoardLayout(before, onSaved) {
  saveBoardChange(result => {
    if (!result.ok) {
      restoreBoardOrderState(before);
      failNotice(globalThis.LT41_I18N?.t('board.orderSaveFailed') ?? '배치를 저장하지 못했어요. 원래 자리로 되돌렸어요.');
      return;
    }
    recordBoardHistory({ order: before });
    onSaved();
  });
}

function restoreBoardHistory(entry) {
  if (entry.order) {
    restoreBoardOrderState(entry.order);
    return;
  }
  // #2956: 저장 기준(_boardKnown·_boardLoaded)은 지금 값을 지킨다 — 스냅숏의 옛 기준을 되살리면
  // 되돌린 칸이 '불러온 값과 같다'고 여겨 서버로 다시 전해지지 않는다(처음 모양으로 되돌리기 실패).
  const bases = new Map(moments.map((m) => [m.id, { known: m._boardKnown, loaded: m._boardLoaded }]));
  const state = JSON.parse(entry.board);
  moments = state.moments;
  for (const m of moments) {
    const base = bases.get(m.id);
    if (!base) continue;
    if (base.known === undefined) delete m._boardKnown; else m._boardKnown = base.known;
    if (base.loaded === undefined) delete m._boardLoaded; else m._boardLoaded = base.loaded;
  }
  connections = state.connections;
  restoreBoardOrderState(state.order);
  renderCards();
}

function stepBoardHistory(from, to, message) {
  if (boardLayoutSaving || drag || !canEditBoard || LTDEMO.readOnly || !from.length) return false;
  const entry = from.at(-1);
  const current = entry.order ? { order: captureBoardOrderState() } : { board: captureBoardSnapshot() };
  dismissBoardOrderUndo();
  restoreBoardHistory(entry);
  saveBoardChange(result => {
    if (!result.ok) {
      restoreBoardHistory(current);
      failNotice(globalThis.LT41_I18N?.t('board.orderSaveFailed') ?? '배치를 저장하지 못했어요. 원래 자리로 되돌렸어요.');
      return;
    }
    from.pop();
    to.push(current);
    updateBoardHistoryControls();
    toast(message);
  });
  return true;
}

function undo() {
  return stepBoardHistory(undoStack, redoStack, globalThis.LT41_I18N?.t('board.undoDone') ?? '이전 배치로 돌아왔어요.');
}

function redo() {
  return stepBoardHistory(redoStack, undoStack, globalThis.LT41_I18N?.t('board.redoDone') ?? '배치를 다시 적용했어요.');
}

function toast(t) {
  dismissBoardOrderUndo();
  let el = $('#toast');
  el.classList.remove('boardOrderToast', 'boardModeGuide');
  delete el.dataset.boardOrderUndo;
  el.textContent = t;
  el.classList.add('show');
  toastTimer.arm(el, window.LTToastTimer.PLAIN_TOAST_MS, () => el.classList.remove('show'));
}

// #662 후속(CTO 지시): 상세 판이 열리면 안내 풍선은 즉시 치운다 — 안내는 '순간을 선택하라'는 뜻이라 이미 선택해
// 판이 열렸으면 필요 없고, 넓은 판에서는 풍선 자리가 판 안쪽('이어진 순간' 줄)과 포개진다. 다른 풍선(마음 저장 등)은 그대로 뜬다.
function hideToast() {
  dismissBoardOrderUndo();
  const el = $('#toast');
  toastTimer.cancel();
  el.classList.remove('boardModeGuide');
  el.classList.remove('show');
}

function dismissBoardOrderUndo() {
  const active = activeBoardOrderUndo;
  if (!active) return;
  activeBoardOrderUndo = null;
  toastTimer.cancel();
  const el = $('#toast');
  if (el?.dataset.boardOrderUndo === active.token) {
    delete el.dataset.boardOrderUndo;
    el.classList.remove('boardOrderToast', 'show');
    el.replaceChildren();
  }
}

function showBoardOrderUndo(text) {
  const el = $('#toast');
  if (!el) return;
  dismissBoardOrderUndo();
  const action = { token: `board-undo-${Date.now()}-${Math.random()}` };
  const message = document.createElement('span');
  message.textContent = (typeof text === 'string' && text) ? text : (globalThis.LT41_I18N?.t('board.orderSaved') ?? '배치를 저장했어요');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'boardOrderUndo';
  button.textContent = globalThis.LT41_I18N?.t('board.undoBtn') ?? '되돌리기';
  button.addEventListener('click', () => { if (activeBoardOrderUndo === action) undo(); });
  el.replaceChildren(message, button);
  el.dataset.boardOrderUndo = action.token;
  el.classList.add('boardOrderToast', 'show');
  activeBoardOrderUndo = action;
  toastTimer.arm(el, window.LTToastTimer.ACTION_TOAST_MS, () => {
    if (activeBoardOrderUndo === action) dismissBoardOrderUndo();
    el.classList.remove('show');
  });
}

function bindBoardOrderControls() {
  for (const b of document.querySelectorAll('[data-board-mode]')) {
    b.setAttribute('aria-pressed', b.dataset.boardMode === boardMode ? 'true' : 'false');
    b.onclick = () => {
      if (b.dataset.boardMode === boardMode) return;
      setBoardMode(b.dataset.boardMode, { reposition: true });
      noteUserView();
      if (b.dataset.boardMode !== 'mine' || !showBoardModeGuide())
        toast(b.dataset.boardMode === 'mine'
          ? (globalThis.LT41_I18N?.t('board.modeMineToast') ?? '내가 꽂은 자리를 그대로 보여요.')
          : (globalThis.LT41_I18N?.t('board.modeDateToast') ?? '날짜 최신순 바둑판으로 보여요. 꽂은 자리는 지우지 않아요.'));
    };
  }
  $('#boardResetOrderBtn')?.addEventListener('click', resetBoardOrder);
  $('#undoBtn').onclick = undo;
  $('#redoBtn').onclick = redo;
  updateBoardHistoryControls();
  boardScope.on(document, 'keydown', event => {
    if (event.defaultPrevented || event.isComposing || !event.ctrlKey || event.altKey || event.metaKey || event.key.toLowerCase() !== 'z') return;
    if (event.target.closest?.('input,textarea,select') || event.target.isContentEditable ||
        document.querySelector('dialog[open],.lt-lightbox,#addModal.open,#editModal.open')) return;
    if (event.shiftKey ? redo() : undo()) event.preventDefault();
  });
}
