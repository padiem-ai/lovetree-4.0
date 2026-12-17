// #1096·#2786: 지도 점을 손으로 옮긴다 — 내 트리의 이어진 길·묶음 보기에서만.
// 끌기와 화면 이동(팬)을 가르는 기준은 '길게 누르기'다: 점 위를 누른 채 LONG_MS 동안 거의 움직이지 않으면 그때부터 점을 끈다.
// 그 전에 움직이면 지금처럼 화면 이동이다(평소 끌기 저장 0회). 휴대폰 폭도 같은 길이다(손가락 길게 누르기).
// 키보드: 방향키로 고른 순간에서 M을 누르면 옮기기가 시작되고, 방향키로 옮기고 Enter로 놓는다(Esc 취소).
// 놓은 자리는 #2622 지도 배치 저장(보드 '내 배치'와 같은 칸, map-layout-save)에 담고, 되돌리기 한 번을 준다.
// 시간 순 보기는 날짜 줄이라 자리를 저장하지 않는다(그때는 안내만). 잇기를 켠 동안 점 끌기는 잇기가 맡는다.
function createLT56Move({ $, state, canvas, byId, hitTest, dotRadius, shouldDrawNode, w2s, s2w, layout, layoutSave, canEdit, connectActive, paint, scheduleDraw, cancelFlight, autoTitleOf, readBox, toast }) {
  const LONG_MS = 450;
  const SLOP_PX = 7;
  const KEY_STEP = 8;
  const KEY_STEP_BIG = 32;
  const AUTO_HIDE_MS = 15000;
  const ui = { dock: $('mapMove'), live: $('mapMoveLive'), done: $('mapMoveDone'), doneText: $('mapMoveDoneText'), undo: $('mapMoveUndo') };
  const tx = (key, vars) => {
    const text = globalThis.LT41_I18N?.t?.(key, vars);
    return typeof text === 'string' && text !== key ? text : key;
  };
  const demo = () => globalThis.LTDEMO;
  const savedView = () => state.view === 'network' || state.view === 'tag';
  let armed = null, moving = null, pending = false, undo = null, hideTimer = 0;
  const say = text => { if (ui.live) ui.live.textContent = text || ''; };
  const titleOf = n => {
    let t = '';
    try { t = autoTitleOf(n)?.clean || ''; } catch { t = ''; }
    return t || demo()?.moments?.find(m => m.id === n.id)?.title || '';
  };
  const focusEl = el => { try { el?.focus({ preventScroll: true }); } catch {} };

  function clearArm() { if (armed) { clearTimeout(armed.timer); armed = null; } }
  // 점 위에서 누르기가 시작되면 길게 누르기를 기다린다. 화면 이동은 그대로 시작되고, 시간이 차면 점 끌기로 바뀐다.
  function pointerDown(e, h) {
    clearArm();
    if (moving || pending || !canEdit() || connectActive() || state.flight) return;
    if (!h || h.kind !== 'moment' || !e.isPrimary) return;
    const id = h.id, x0 = e.clientX, y0 = e.clientY;
    armed = { id, x0, y0, x: x0, y: y0, pointerId: e.pointerId, timer: setTimeout(() => fire(), LONG_MS) };
  }
  function fire() {
    const a = armed;
    armed = null;
    if (!a) return;
    const n = byId[a.id];
    if (!n || !shouldDrawNode(n)) return;
    if (!savedView()) { toast?.(tx('map.move.timeHint')); say(tx('map.move.timeHint')); return; }
    // 화면 이동을 멈추고 점을 손가락·포인터에 붙인다. 짧게 움직인 화면은 그대로 둔다.
    state.drag = false;
    begin(n, 'pointer', { x: a.x, y: a.y });
  }
  function begin(n, via, at) {
    cancelFlight?.();
    hideDone();
    const p = w2s(n.x, n.y);
    moving = {
      node: n, via, from: { x: n.x, y: n.y },
      before: layout.layoutSnapshot(),
      grab: at ? { dx: p.x - at.x, dy: p.y - at.y } : { dx: 0, dy: 0 },
      moved: false
    };
    canvas.dataset.ltMapMoving = via;
    canvas.classList.add('is-moving');
    say(via === 'key' ? tx('map.move.keyStart', { title: titleOf(n) }) : tx('map.move.start', { title: titleOf(n) }));
    scheduleDraw();
  }
  // 점을 지도 칸(BOX) 안에 둔다 — 저장은 칸 안 비율 좌표라 밖으로 나가면 다음에 엉뚱한 곳에 선다.
  function clampWorld(x, y) {
    const box = readBox();
    if (!box || !box.w || !box.h) return { x, y };
    return { x: Math.min(box.x + box.w, Math.max(box.x, x)), y: Math.min(box.y + box.h, Math.max(box.y, y)) };
  }
  function setScreen(sx, sy) {
    if (!moving) return;
    const w = s2w(sx, sy), c = clampWorld(w.x, w.y);
    if (c.x !== moving.node.x || c.y !== moving.node.y) moving.moved = true;
    moving.node.x = c.x;
    moving.node.y = c.y;
    scheduleDraw();
  }
  function pointerMove(e) {
    if (armed && e.pointerId === armed.pointerId) {
      armed.x = e.clientX; armed.y = e.clientY;
      if (Math.hypot(armed.x - armed.x0, armed.y - armed.y0) >= SLOP_PX) clearArm();
      return false;
    }
    if (!moving || moving.via !== 'pointer') return false;
    setScreen(e.clientX + moving.grab.dx, e.clientY + moving.grab.dy);
    return true;
  }
  function pointerUp() {
    clearArm();
    if (!moving || moving.via !== 'pointer') return false;
    drop();
    return true;
  }
  // 두 손가락·포인터 취소·보기 전환: 끌던 점은 원래 자리로 돌아간다(저장하지 않는다).
  function cancel(announce = true) {
    clearArm();
    if (!moving) return false;
    const m = moving;
    moving = null;
    m.node.x = m.from.x; m.node.y = m.from.y;
    delete canvas.dataset.ltMapMoving;
    canvas.classList.remove('is-moving');
    if (announce) say(tx('map.move.cancelled'));
    scheduleDraw();
    return true;
  }
  async function drop() {
    const m = moving;
    moving = null;
    delete canvas.dataset.ltMapMoving;
    canvas.classList.remove('is-moving');
    if (!m) return;
    if (!m.moved) { m.node.x = m.from.x; m.node.y = m.from.y; say(tx('map.move.cancelled')); scheduleDraw(); return; }
    const to = { x: m.node.x, y: m.node.y };
    m.node.x = m.from.x; m.node.y = m.from.y;
    // 화면 배율·위치는 그대로 둔다(손으로 옮긴 뒤 지도가 튀지 않게).
    const revert = layout.place(new Map([[m.node, to]]), { keepView: true });
    pending = true;
    const result = await layoutSave.saveLayout();
    pending = false;
    if (!result.ok) {
      revert?.();
      showDone(tx('map.move.failed'), false);
      return;
    }
    undo = { before: m.before };
    showDone(tx('map.move.done', { title: titleOf(m.node) }), true);
    if (m.via === 'key') focusEl(canvas);
  }
  async function undoMove() {
    if (!undo || pending) return;
    const u = undo;
    undo = null;
    pending = true;
    ui.undo.setAttribute('aria-busy', 'true');
    const result = await layoutSave.saveLayout(u.before);
    pending = false;
    ui.undo.removeAttribute('aria-busy');
    showDone(result.ok ? tx('map.move.undone') : tx('map.move.failed'), false);
    focusEl(canvas);
  }
  ui.undo?.addEventListener('click', () => undoMove());

  function hideDone() {
    clearTimeout(hideTimer);
    if (ui.done) ui.done.hidden = true;
    if (ui.dock) ui.dock.hidden = true;
  }
  function showDone(text, canUndo) {
    $('toast')?.classList.remove('show');
    ui.doneText.textContent = text;
    ui.undo.hidden = !canUndo;
    ui.done.hidden = false;
    ui.dock.hidden = false;
    say(text);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { if (!ui.done.contains(document.activeElement)) { hideDone(); undo = null; } }, AUTO_HIDE_MS);
    scheduleDraw();
  }

  // 키보드: 고른 순간에서 M → 방향키로 옮기기 → Enter 놓기 / Esc 취소.
  function keyDown(e) {
    if (moving && moving.via === 'key') {
      const k = e.key;
      const step = e.shiftKey ? KEY_STEP_BIG : KEY_STEP;
      const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[k];
      if (d) {
        e.preventDefault();
        const p = w2s(moving.node.x, moving.node.y);
        setScreen(p.x + d[0], p.y + d[1]);
        return true;
      }
      if (k === 'Enter' || k === ' ') { e.preventDefault(); drop(); return true; }
      if (k === 'Escape') { e.preventDefault(); cancel(); return true; }
      if (k === 'Tab') { cancel(); return false; }
      e.preventDefault();
      return true;
    }
    if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const n = state.selected?.kind === 'moment' ? byId[state.selected.id] : null;
      if (!n || !canEdit() || connectActive() || pending) return false;
      e.preventDefault();
      if (!savedView()) { toast?.(tx('map.move.timeHint')); say(tx('map.move.timeHint')); return true; }
      begin(n, 'key');
      return true;
    }
    return false;
  }
  function contextMenu(e) { if (armed || moving) e.preventDefault(); }
  canvas.addEventListener('contextmenu', contextMenu);

  // 겹그림: 옮기는 점 바깥 고리와 원래 자리 점선 고리(썸네일 위에는 그리지 않는다 — 고리는 점 바깥).
  function over(ctx) {
    if (!moving) return;
    const n = moving.node;
    if (!shouldDrawNode(n)) return;
    const r = dotRadius(n) + 7;
    const p = w2s(n.x, n.y), o = w2s(moving.from.x, moving.from.y);
    ctx.save();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = paint('text');
    if (moving.moved) {
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  function viewChanged() { cancel(false); hideDone(); undo = null; }
  // 화면 낭독기 안내: 내 트리에서만 옮기는 법을 덧붙인다(방문·공유·예시는 빈 글).
  function refresh() {
    const el = $('mapMoveHint');
    if (!el) return;
    const text = canEdit() ? tx('map.move.kbHint') : '';
    el.textContent = text === 'map.move.kbHint' ? '' : text;
  }
  addEventListener('load', () => { refresh(); globalThis.LT41_I18N?.onLangChange?.(() => refresh()); }, { once: true });
  refresh();
  new MutationObserver(() => viewChanged()).observe(document.body, { attributes: true, attributeFilter: ['data-lt-view'] });

  return {
    get armed() { return !!armed; },
    get moving() { return !!moving; },
    pointerDown, pointerMove, pointerUp, cancel, keyDown, over, viewChanged, refresh,
    // 시험용: 지금 상태를 읽는다.
    peek: () => ({ armed: !!armed, moving: moving ? { id: moving.node.id, via: moving.via, moved: moving.moved } : null, pending, undo: !!undo, done: !!ui.done && !ui.done.hidden, text: ui.doneText?.textContent || '' })
  };
}
