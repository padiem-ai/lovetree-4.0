// #1096: 지도 '잇기' — 켠 상태에서만 점을 끌어 다른 순간 위에 놓아 옮기거나 잇고, 선을 눌러 관련 연결을 끊는다.
// 평소 끌기는 지금처럼 화면 이동이다(저장 0회). 저장은 셸이 기존 길(reparent·link·unlink)로 하고, 이 모듈은 입력·겹그림·작은 창만 안다.
// 글은 모두 사전 키(map.connect.*), 색은 --lt-* 토큰만 쓴다. 영상 썸네일 위에는 아무것도 올리지 않는다 —
// 끄는 선은 점 아래에 그리고, 고리는 점 바깥에 그리며, 작은 창은 점·썸네일·이름표를 피해 선다.
function createLT56Connect({ $, state, canvas, byId, hitTest, edgeAt, dotRadius, thumbRects, labels, shouldDrawNode, w2s, paint, scheduleDraw, cancelFlight, autoTitleOf, toast }) {
  const DRAG_PX = 7;
  const AUTO_HIDE_MS = 15000;
  const ui = {
    btn: $('mapConnectBtn'), dock: $('mapConnect'), live: $('mapConnectLive'),
    pick: $('mapConnectPick'), pickText: $('mapConnectPickText'), here: $('mapConnectHere'), pickCancel: $('mapConnectPickCancel'),
    card: $('mapConnectCard'), cardTitle: $('mapConnectCardTitle'), pair: $('mapConnectPair'),
    reasonWrap: $('mapConnectReasonWrap'), reason: $('mapConnectReason'),
    moveNote: $('mapConnectMoveNote'), linkNote: $('mapConnectLinkNote'), note: $('mapConnectNote'),
    move: $('mapConnectMove'), link: $('mapConnectLink'), unlink: $('mapConnectUnlink'), cancel: $('mapConnectCancel'),
    done: $('mapConnectDone'), doneText: $('mapConnectDoneText'), undo: $('mapConnectUndo')
  };
  if (!ui.btn || !ui.dock) return inert();
  const tx = (key, vars) => {
    const text = globalThis.LT41_I18N?.t?.(key, vars);
    return typeof text === 'string' ? text : key;
  };
  let on = false, pick = null, drag = null, card = null, pending = null, undo = null, requestSeq = 0, hideTimer = 0, savedFit = null;
  const demo = () => globalThis.LTDEMO;
  const momentOf = id => demo()?.moments?.find(m => m.id === id) || null;
  const titleOf = id => {
    const n = byId[id];
    let t = '';
    try { t = n ? autoTitleOf(n)?.clean || '' : ''; } catch { t = ''; }
    return t || momentOf(id)?.title || '';
  };
  // 편집할 수 있는 화면은 내 트리(서버 기록)뿐이다. 방문·공유·예시는 단추 자체가 보이지 않는다.
  const canEdit = () => { const d = demo(); return !!(d && d.writable && !d.readOnly && !d.visitReadOnly && !d.example && d.source === 'server'); };
  const inTime = () => state.view === 'time';
  const focusEl = el => { try { el?.focus({ preventScroll: true }); } catch {} };
  const say = text => { if (ui.live) ui.live.textContent = text || ''; };

  // 자기 자신과 그 밑 순간들(옮기면 고리가 생기는 자리).
  function descendantsOf(id) {
    const kids = new Map();
    for (const m of demo().moments) if (m.parentId) { if (!kids.has(m.parentId)) kids.set(m.parentId, []); kids.get(m.parentId).push(m.id); }
    const out = new Set([id]), stack = [id];
    while (stack.length) for (const k of kids.get(stack.pop()) || []) if (!out.has(k)) { out.add(k); stack.push(k); }
    return out;
  }
  const relatedEdge = (a, b) => (demo().edges || []).some(e => e.kind === 'related' && ((e.from === a && e.to === b) || (e.from === b && e.to === a)));
  // 두 순간 사이에서 할 수 있는 일과 막힌 까닭(코드). 셸이 저장 전에 같은 규칙으로 다시 본다.
  function analyze(a, b) {
    const from = momentOf(a), to = momentOf(b), r = { move: '', link: '', sameParent: false, previousReason: '' };
    if (!from || !to) { r.move = r.link = 'failed'; return r; }
    if (a === b) { r.move = r.link = 'self'; return r; }
    if (from.parentId === null) r.move = 'root';
    else if (descendantsOf(a).has(b)) r.move = 'cycle';
    r.sameParent = from.parentId === b;
    r.previousReason = from.relation || '';
    if (relatedEdge(a, b)) r.link = 'linked';
    return r;
  }

  // ── 단추·모드 ──
  function repaintText() {
    ui.btn.textContent = tx('map.connect.toggle');
    ui.btn.setAttribute('aria-label', tx('map.connect.toggleAria'));
    ui.btn.title = inTime() ? tx('map.connect.timeHint') : tx('map.connect.toggleAria');
    ui.pickCancel.textContent = ui.cancel.textContent = tx('map.connect.cancel');
    ui.here.textContent = tx('map.connect.here');
    ui.move.textContent = tx('map.connect.move');
    ui.link.textContent = tx('map.connect.link');
    ui.unlink.textContent = tx('map.connect.unlink');
    ui.undo.textContent = tx('map.connect.undo');
    $('mapConnectReasonLabel').textContent = tx('map.connect.reason');
    ui.dock.setAttribute('aria-label', tx('map.connect.region'));
    if (ui.pick && !ui.pick.hidden) paintPick();
    if (card) paintCard();
  }
  function sync() {
    const editable = canEdit();
    const ready = !!globalThis.LT41_I18N && tx('map.connect.toggle') !== 'map.connect.toggle';
    ui.btn.hidden = !editable || !ready;
    if (!editable && on) turnOff(false);
    if (inTime() && on) { turnOff(false); toast?.(tx('map.connect.timeHint')); }
    ui.btn.setAttribute('aria-pressed', String(on));
    ui.btn.setAttribute('aria-disabled', String(inTime()));
    if (ready) repaintText();
  }
  // ── 390 확대: 켜면 손가락으로 고르기 좋게 키우고, 끄면 원래 맞춤 자리로 돌아간다 ──
  function drawnMoments() {
    return Object.values(byId).filter(n => n.kind === 'moment' && shouldDrawNode(n));
  }
  function minPairDist(pts) {
    const sorted = [...pts].sort((a, b) => a.x - b.x);
    let best = Infinity;
    for (let i = 0; i < sorted.length; i += 1) {
      for (let j = i + 1; j < sorted.length && sorted[j].x - sorted[i].x < best; j += 1) {
        const d = Math.hypot(sorted[j].x - sorted[i].x, sorted[j].y - sorted[i].y);
        if (d < best) best = d;
      }
    }
    return best;
  }
  function zoomForConnect() {
    if (!state.mobile || savedFit) return;
    savedFit = { tx: state.tx, ty: state.ty, scale: state.scale };
    const pts = drawnMoments();
    if (pts.length < 2) return;
    const minD = minPairDist(pts);
    if (!Number.isFinite(minD) || minD <= 0) return;
    const rect = canvas.getBoundingClientRect();
    const cx = rect.width / 2, cy = rect.height / 2;
    const before = { x: (cx - state.tx) / state.scale, y: (cy - state.ty) / state.scale };
    state.scale = Math.max(state.scale, Math.min(4, 44 / minD));
    state.tx = cx - before.x * state.scale;
    state.ty = cy - before.y * state.scale;
    // 점이 화면을 넘으면 고른 점(없으면 첫 순간) 주변을 가운데에 둔다. 끌어서 옮길 수 있다.
    const overflow = pts.some(n => { const p = w2s(n.x, n.y); return p.x < 0 || p.x > rect.width || p.y < 0 || p.y > rect.height; });
    if (overflow) {
      const anchor = pts.find(n => n.id === state.selected?.id) || pts.find(n => n.first) || pts[0];
      state.tx = cx - anchor.x * state.scale;
      state.ty = cy - anchor.y * state.scale;
    }
  }
  function centerOnMoment(id) {
    const n = byId[id];
    if (!n) return;
    const rect = canvas.getBoundingClientRect();
    const p = w2s(n.x, n.y);
    if (p.x >= 0 && p.x <= rect.width && p.y >= 0 && p.y <= rect.height) return;
    state.tx = rect.width / 2 - n.x * state.scale;
    state.ty = rect.height / 2 - n.y * state.scale;
  }
  function restoreFit() {
    if (!savedFit) return;
    state.tx = savedFit.tx; state.ty = savedFit.ty; state.scale = savedFit.scale;
    savedFit = null;
  }
  function turnOn() {
    if (!canEdit()) return;
    if (inTime()) { toast?.(tx('map.connect.timeHint')); return; }
    cancelFlight?.();
    on = true;
    canvas.dataset.ltMapConnecting = 'true';
    ui.btn.setAttribute('aria-pressed', 'true');
    ui.dock.hidden = false;
    hideAll();
    zoomForConnect();
    say(tx('map.connect.on'));
    toast?.(tx('map.connect.on'));
    if (state.mobile) showIdle();
    scheduleDraw();
  }
  function turnOff(restoreFocus = true) {
    on = false; pick = null; drag = null; card = null; pending = null; undo = null;
    clearTimeout(hideTimer);
    delete canvas.dataset.ltMapConnecting;
    canvas.classList.remove('is-connecting');
    ui.btn.setAttribute('aria-pressed', 'false');
    hideAll();
    ui.dock.hidden = true;
    restoreFit();
    say(tx('map.connect.off'));
    if (restoreFocus) focusEl(canvas);
    scheduleDraw();
  }
  // 화면 아래 토스트가 작은 창 단추를 덮지 않게, 창이 뜨면 토스트는 접는다.
  function dismissToast() { $('toast')?.classList.remove('show'); }
  function hideAll() {
    ui.pick.hidden = ui.card.hidden = ui.done.hidden = true;
  }
  ui.btn.addEventListener('click', () => {
    if (!canEdit()) return;
    if (inTime()) { toast?.(tx('map.connect.timeHint')); return; }
    if (on) turnOff(false); else turnOn();
    const menu = ui.btn.closest('.lt-toolbar-menu');
    if (menu) { menu.hidden = true; focusEl(on ? canvas : menu.previousElementSibling); }
  });

  // ── 두 번 누르기(휴대폰·키보드) ──
  function paintPick() {
    if (!pick) return;
    if (pick.stage === 'idle') {
      ui.pickText.textContent = tx('map.connect.pickFirst');
      ui.here.hidden = true;
      ui.pickCancel.hidden = true;
      return;
    }
    const name = titleOf(pick.id);
    if (pick.stage === 'chosen' && state.mobile) {
      ui.pickText.textContent = tx('map.connect.pickChosenMobile', { title: name });
      ui.here.hidden = true;
    } else {
      ui.pickText.textContent = pick.stage === 'target' ? tx('map.connect.pickTarget', { title: name }) : tx('map.connect.pickChosen', { title: name });
      ui.here.hidden = pick.stage === 'target';
    }
    ui.pickCancel.hidden = false;
  }
  function showPick() {
    card = null;
    dismissToast();
    hideAll();
    paintPick();
    ui.pick.hidden = false;
    place();
    say(ui.pickText.textContent);
    if (pick.stage === 'chosen' && !state.mobile) focusEl(ui.here);
    else if (state.mobile) focusEl(canvas);
    scheduleDraw();
  }
  function showIdle() {
    pick = { id: null, stage: 'idle' };
    showPick();
  }
  function momentTapped(id) {
    if (pick && pick.stage === 'target') {
      if (id === pick.id) { pick.stage = 'chosen'; showPick(); } else openCard(pick.id, id);
      return;
    }
    if (pick && pick.stage === 'chosen' && pick.id === id) {
      if (state.mobile) { centerOnMoment(id); showPick(); }
      else { pick.stage = 'target'; showPick(); }
      return;
    }
    // 390에서는 하나 고른 뒤 대상을 누르면 그대로 선택 판을 띄운다(여기에 잇기 단계 없음).
    if (pick && pick.stage === 'chosen' && state.mobile) { openCard(pick.id, id); return; }
    pick = { id, stage: 'chosen' };
    if (state.mobile) centerOnMoment(id);
    showPick();
  }
  ui.here.addEventListener('click', () => { if (pick) { pick.stage = 'target'; showPick(); focusEl(canvas); } });
  ui.pickCancel.addEventListener('click', () => cancelAll());

  // ── 작은 창(옮기기/잇기/끊기) ──
  function paintCard() {
    if (!card) return;
    const pair = card.kind === 'pair';
    ui.cardTitle.textContent = pair ? tx('map.connect.cardPair') : card.kind === 'related' ? tx('map.connect.cardRelated') : tx('map.connect.cardParent');
    ui.pair.textContent = tx('map.connect.pairText', { from: titleOf(card.a), to: titleOf(card.b) });
    ui.reasonWrap.hidden = !pair || !!card.info.move;
    ui.move.hidden = ui.link.hidden = !pair;
    ui.unlink.hidden = card.kind !== 'related';
    ui.moveNote.hidden = !(pair && card.info.move);
    ui.linkNote.hidden = !(pair && card.info.link);
    if (pair) {
      ui.moveNote.textContent = card.info.move ? tx('map.connect.block.' + card.info.move) : '';
      ui.linkNote.textContent = card.info.link ? tx('map.connect.block.' + card.info.link) : '';
    }
    ui.note.hidden = card.kind !== 'parent';
    ui.note.textContent = card.kind === 'parent' ? tx('map.connect.parentNote') : '';
    updateMove();
    ui.link.disabled = !pair || !!card.info.link;
    ui.unlink.disabled = false;
  }
  function updateMove() {
    if (!card || card.kind !== 'pair') return;
    ui.move.disabled = !!card.info.move || (card.info.sameParent && ui.reason.value.trim() === card.info.previousReason);
  }
  ui.reason.addEventListener('input', updateMove);
  function openCard(a, b) {
    pick = null; dismissToast(); hideAll();
    card = { kind: 'pair', a, b, info: analyze(a, b) };
    ui.reason.value = card.info.sameParent ? card.info.previousReason : '';
    ui.dock.hidden = false;
    paintCard();
    ui.card.hidden = false;
    place(); freeNodes([a, b]); place();
    say(tx('map.connect.pairText', { from: titleOf(a), to: titleOf(b) }));
    focusEl([ui.move, ui.link].find(b2 => !b2.disabled) || ui.cancel);
    scheduleDraw();
  }
  function openEdge(edge) {
    pick = null; dismissToast(); hideAll();
    card = { kind: edge.kind === 'related' ? 'related' : 'parent', a: edge.a, b: edge.b, edge };
    ui.dock.hidden = false;
    paintCard();
    ui.card.hidden = false;
    place(); freeNodes([edge.a, edge.b]); place();
    say(ui.pair.textContent);
    focusEl(card.kind === 'related' ? ui.unlink : ui.cancel);
    scheduleDraw();
  }
  function closeCard(restoreFocus = true) {
    if (!card && !pick) return false;
    const had = ui.card.contains(document.activeElement) || ui.pick.contains(document.activeElement);
    card = null; pick = null;
    ui.card.hidden = ui.pick.hidden = true;
    if (restoreFocus && had) focusEl(canvas);
    scheduleDraw();
    return true;
  }
  function cancelAll() { drag = null; canvas.classList.remove('is-connecting'); closeCard(); if (on && state.mobile) showIdle(); }
  ui.cancel.addEventListener('click', () => cancelAll());

  // ── 저장 요청(셸이 reparent·link·unlink로 한 번 저장) ──
  function send(kind) {
    if (!on || pending || !canEdit()) return;
    let op, back = null;
    if (kind === 'undo') {
      if (!undo) return;
      if (!undoStillHolds(undo)) { clearUndo(); showDone(tx('map.connect.undoStale'), false); return; }
      op = { action: undo.action, momentId: undo.momentId, targetId: undo.targetId, relation: undo.relation || '' };
    } else if (card && kind === 'reparent') {
      const from = momentOf(card.a);
      op = { action: 'reparent', momentId: card.a, targetId: card.b, relation: ui.reason.value.trim() };
      back = { action: 'reparent', momentId: card.a, targetId: from.parentId, relation: from.relation || '', expect: { parentId: card.b, relation: op.relation } };
    } else if (card && kind === 'link') {
      op = { action: 'link', momentId: card.a, targetId: card.b, relation: '' };
      back = { action: 'unlink', momentId: card.a, targetId: card.b, expect: { linked: true } };
    } else if (card && kind === 'unlink') {
      op = { action: 'unlink', momentId: card.a, targetId: card.b, relation: '' };
      back = { action: 'link', momentId: card.a, targetId: card.b, expect: { linked: false } };
    } else return;
    const id = ++requestSeq;
    pending = { id, kind, back };
    setBusy(true);
    const ok = globalThis.LT41_postViewMessage?.({ type: globalThis.LT41_MSG.mapConnect, requestId: id, treeId: demo().treeId, ...op });
    if (!ok) { pending = null; setBusy(false); fail('failed'); }
  }
  function setBusy(busy) {
    for (const b of [ui.move, ui.link, ui.unlink, ui.undo, ui.cancel]) if (busy) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy');
    ui.card.dataset.busy = busy ? 'true' : 'false';
    if (busy) for (const b of [ui.move, ui.link, ui.unlink]) b.disabled = true; else if (card) paintCard();
  }
  function undoStillHolds(u) {
    const m = momentOf(u.momentId);
    if (!m) return false;
    if (u.action === 'reparent') return m.parentId === u.expect.parentId && (m.relation || '') === (u.expect.relation || '');
    return relatedEdge(u.momentId, u.targetId) === u.expect.linked;
  }
  function clearUndo() { undo = null; ui.undo.hidden = true; }
  function showDone(text, canUndo) {
    card = null; pick = null; dismissToast(); hideAll();
    ui.doneText.textContent = text;
    ui.undo.hidden = !canUndo;
    ui.done.hidden = false;
    ui.dock.hidden = false;
    place();
    say(text);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { if (!ui.done.contains(document.activeElement)) { ui.done.hidden = true; clearUndo(); } }, AUTO_HIDE_MS);
    scheduleDraw();
  }
  function fail(code) {
    const key = 'map.connect.err.' + (code || 'failed');
    const text = tx(key) === key ? tx('map.connect.err.failed') : tx(key);
    if (card) { ui.note.hidden = false; ui.note.textContent = text; paintCardButtonsAfterFail(); } else showDone(text, !!undo);
    say(text);
  }
  function paintCardButtonsAfterFail() {
    if (!card) return;
    const note = ui.note.textContent, hidden = ui.note.hidden;
    paintCard();
    ui.note.hidden = hidden; ui.note.textContent = note;
  }
  ui.move.addEventListener('click', () => send('reparent'));
  ui.link.addEventListener('click', () => send('link'));
  ui.unlink.addEventListener('click', () => send('unlink'));
  ui.undo.addEventListener('click', () => send('undo'));
  addEventListener('message', event => {
    const data = event.data;
    if (!pending || data?.type !== globalThis.LT41_MSG?.mapConnectResult || !globalThis.LT41_isShellMessage?.(event) || data.requestId !== pending.id) return;
    const { kind, back } = pending;
    pending = null;
    setBusy(false);
    if (!data.ok) { fail(data.code); return; }
    if (kind === 'undo') { clearUndo(); showDone(tx('map.connect.undone'), false); focusEl(canvas); return; }
    undo = back;
    showDone(tx('map.connect.done.' + kind), true);
    focusEl(ui.undo);
  });

  // ── 입력(network-input.js가 부른다) ──
  // 끌기: 켠 상태에서 점 위에서 시작한 끌기만 잇기다. 빈 곳·선 위에서 시작한 끌기와 휴대폰 폭의 끌기는 화면 이동 그대로다.
  function pointerDown(e) {
    if (!on || state.mobile || pending) return false;
    const h = hitTest(e.clientX, e.clientY);
    if (!h || h.kind !== 'moment') return false;
    drag = { id: h.id, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false, targetId: null };
    return true;
  }
  function pointerMove(e) {
    if (!drag) return false;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.moved && Math.hypot(drag.x - drag.x0, drag.y - drag.y0) >= DRAG_PX) {
      drag.moved = true;
      closeCard(false);
      hideAll();
      canvas.classList.add('is-connecting');
    }
    if (drag.moved) {
      const h = hitTest(drag.x, drag.y);
      drag.targetId = h && h.kind === 'moment' && h.id !== drag.id ? h.id : null;
      scheduleDraw();
    }
    return true;
  }
  function pointerUp(e) {
    if (!drag) return false;
    const d = drag;
    drag = null;
    canvas.classList.remove('is-connecting');
    if (!d.moved) momentTapped(d.id);
    else if (d.targetId) openCard(d.id, d.targetId);
    else say(tx('map.connect.dropMiss'));
    scheduleDraw();
    return true;
  }
  function cancelDrag() { if (!drag) return; drag = null; canvas.classList.remove('is-connecting'); scheduleDraw(); }
  // 누르기(끌지 않음): 점은 두 번 누르기의 시작·끝, 선은 끊기 창, 빈 곳은 진행 중인 것을 접는다. 켠 동안은 상세 판을 열지 않는다.
  function tap(h, pointer) {
    if (!on) return false;
    // 점 눌림 범위는 넓어서(지름 44px) 작은 지도에서는 선 위가 점 범위에 들기도 한다 — 보이는 점 반지름 안쪽을 눌렀을 때만 점으로 보고, 그 바깥에서 선 위에 있으면 선을 고른다.
    if (h && h.kind === 'moment') {
      const p = w2s(h.x, h.y);
      const beside = pointer && Math.hypot(pointer.x - p.x, pointer.y - p.y) > dotRadius(h);
      const edgeHere = beside ? edgeAt(pointer.x, pointer.y) : null;
      if (edgeHere) { openEdge(edgeHere); return true; }
      momentTapped(h.id);
      return true;
    }
    if (h) return false;
    const edge = pointer ? edgeAt(pointer.x, pointer.y) : null;
    if (edge) { openEdge(edge); return true; }
    if (card || pick) closeCard();
    return true;
  }
  function keyDown(e) {
    if (!on) return false;
    if (e.key === 'Escape') {
      if (card || pick || drag) { e.preventDefault(); cancelAll(); return true; }
      return false;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      const sel = state.selected && state.selected.kind === 'moment' ? state.selected : null;
      if (!sel) return false;
      e.preventDefault();
      momentTapped(sel.id);
      return true;
    }
    return false;
  }
  // 열린 동안 화면 맨 아래 단추 줄·도구 줄이 바뀌거나 점이 움직이면 창과 안내가 점을 가리지 않게 다시 선다.
  function refresh() {
    sync();
    if (card && (!momentOf(card.a) || !momentOf(card.b))) closeCard(false);
    else if (card && card.kind === 'pair' && !pending) { card.info = analyze(card.a, card.b); paintCard(); }
    if (pick && pick.stage !== 'idle' && !momentOf(pick.id)) closeCard(false);
    if (on && !ui.dock.hidden) place();
    scheduleDraw();
  }
  function viewChanged() { if (on) { closeCard(false); } savedFit = null; sync(); }

  // ── 창 자리: 점·썸네일·이름표를 피해 네 자리(아래·위·오른쪽·왼쪽, 휴대폰은 아래·위) 가운데 가장 덜 가리는 곳 ──
  function avoidRects() {
    const out = [];
    for (const n of Object.values(byId)) {
      if (n.kind !== 'moment' || !shouldDrawNode(n)) continue;
      const p = w2s(n.x, n.y), r = dotRadius(n) + 5;
      out.push({ l: p.x - r, t: p.y - r, r: p.x + r, b: p.y + r });
    }
    for (const r of thumbRects?.() || []) out.push({ l: r.x - 4, t: r.y - 4, r: r.x + r.w + 4, b: r.y + r.h + 4 });
    // 도구 줄·묶음 단추 줄·범례·상세 판·안내도 피한다(창이 그 위에 서지 않게).
    for (const sel of ['.lt-screen-toolbar', '.mobile-ribbon', '.legend', '#detail.open', '.lt1359-info', '.lt-moment-picker', '.hero p', '#tagEmpty']) {
      const el = document.querySelector(sel);
      if (!el || !el.getClientRects().length) continue;
      const q = el.getBoundingClientRect();
      if (q.width > 1 && q.height > 1) out.push({ l: q.left, t: q.top, r: q.right, b: q.bottom });
    }
    for (const l of labels?.() || []) { const q = l?.rect; if (q && Number.isFinite(q.l ?? q.x)) out.push({ l: q.l ?? q.x, t: q.t ?? q.y, r: q.r ?? (q.x + q.w), b: q.b ?? (q.y + q.h) }); }
    return out;
  }
  const area = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
  function place() {
    if (ui.dock.hidden) return;
    const slots = state.mobile ? ['bottom', 'top'] : ['bottom', 'right', 'left', 'top'];
    const avoid = avoidRects();
    let best = null;
    for (const slot of slots) {
      ui.dock.dataset.slot = slot;
      const r = ui.dock.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const rect = { l: r.left, t: r.top, r: r.right, b: r.bottom };
      const inside = rect.l >= 0 && rect.r <= innerWidth && rect.t >= 0 && rect.b <= innerHeight;
      const cost = (inside ? 0 : 1e9) + avoid.reduce((sum, a) => sum + area(rect, a), 0);
      if (!best || cost < best.cost) best = { slot, cost };
      if (cost === 0) break;
    }
    ui.dock.dataset.slot = best ? best.slot : 'bottom';
    // #2888: 점들이 지도 상자의 제 높이를 쓰게 되자 휴대폰에서 고른 자리(아래·위) 둘 다 점이나 썸네일을 덮는 수가 생겼다.
    // 창이 뜬 채로 남는 동안에는 창 자리 바깥으로 지도를 조금 밀어, 어느 점이나 썸네일도 창 밑에 깔리지 않게 한다.
    clearDockFor(ui.dock.dataset.slot);
  }
  // 고른 자리 반대쪽으로 지도를 밀어 모든 점·썸네일을 창 밖으로 낸다(휴대폰만 — 넓은 화면은 네 자리 중 빈 곳을 고른다).
  function clearDockFor(slot) {
    if (!state.mobile) return;
    const r = ui.dock.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const gap = 8;
    const rects = [];
    for (const n of Object.values(byId)) {
      if (n.kind !== 'moment' || !shouldDrawNode(n)) continue;
      const p = w2s(n.x, n.y), rad = dotRadius(n) + 5;
      rects.push({ t: p.y - rad, b: p.y + rad });
    }
    for (const q of thumbRects?.() || []) rects.push({ t: q.y - 4, b: q.y + q.h + 4 });
    if (!rects.length) return;
    if (slot === 'bottom') {
      const bottom = Math.max(...rects.map(q => q.b));
      if (bottom + gap > r.top) { state.ty -= bottom + gap - r.top; scheduleDraw(); }
    } else if (slot === 'top') {
      const top = Math.min(...rects.map(q => q.t));
      if (top - gap < r.bottom) { state.ty += r.bottom + gap - top; scheduleDraw(); }
    }
  }
  // 고른 두 점이 창 밑에 있으면 지도를 창 반대쪽으로 조금 민다(점은 지도 위에서 그대로, 화면 이동만).
  function freeNodes(ids) {
    const r = ui.dock.getBoundingClientRect();
    if (!r.width) return;
    const slot = ui.dock.dataset.slot || 'bottom';
    let dx = 0, dy = 0;
    for (const id of ids) {
      const n = byId[id];
      if (!n) continue;
      const p = w2s(n.x, n.y), rad = dotRadius(n) + 10;
      const hit = p.x + rad > r.left && p.x - rad < r.right && p.y + rad > r.top && p.y - rad < r.bottom;
      if (!hit) continue;
      if (slot === 'bottom') dy = Math.min(dy, -(p.y + rad - r.top));
      else if (slot === 'top') dy = Math.max(dy, r.bottom - (p.y - rad));
      else if (slot === 'right') dx = Math.min(dx, -(p.x + rad - r.left));
      else dx = Math.max(dx, r.right - (p.x - rad));
    }
    if (dx || dy) { state.tx += dx; state.ty += dy; scheduleDraw(); }
  }

  // ── 겹그림 ──
  // under: 점보다 아래 — 끄는 선(썸네일 위를 지나지 않는다). over: 점 바깥 고리.
  function ghostEnds() {
    if (drag && drag.moved) {
      const a = byId[drag.id];
      if (!a) return null;
      const p = w2s(a.x, a.y);
      const t = drag.targetId && byId[drag.targetId] ? w2s(byId[drag.targetId].x, byId[drag.targetId].y) : { x: drag.x, y: drag.y };
      return { ax: p.x, ay: p.y, bx: t.x, by: t.y };
    }
    if (card && card.kind === 'pair' && byId[card.a] && byId[card.b]) {
      const p = w2s(byId[card.a].x, byId[card.a].y), t = w2s(byId[card.b].x, byId[card.b].y);
      return { ax: p.x, ay: p.y, bx: t.x, by: t.y };
    }
    return null;
  }
  function under(ctx) {
    if (!on) return;
    const g = ghostEnds();
    if (!g) return;
    ctx.save();
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = paint('ring');
    ctx.beginPath();
    ctx.moveTo(g.ax, g.ay);
    ctx.lineTo(g.bx, g.by);
    ctx.stroke();
    ctx.restore();
  }
  function ring(ctx, id, dashed) {
    const n = byId[id];
    if (!n || !shouldDrawNode(n)) return;
    const p = w2s(n.x, n.y), r = dotRadius(n) + 7;
    ctx.save();
    ctx.lineWidth = 2.6;
    ctx.setLineDash(dashed ? [5, 4] : []);
    ctx.strokeStyle = paint('text');
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  function over(ctx) {
    if (!on) return;
    if (drag && drag.moved) { ring(ctx, drag.id, false); if (drag.targetId) ring(ctx, drag.targetId, true); }
    else if (card) { ring(ctx, card.a, false); if (card.kind === 'pair') ring(ctx, card.b, true); else ring(ctx, card.b, false); }
    else if (pick) ring(ctx, pick.id, false);
  }
  addEventListener('load', () => { sync(); globalThis.LT41_I18N?.onLangChange?.(() => sync()); }, { once: true });
  new MutationObserver(() => viewChanged()).observe(document.body, { attributes: true, attributeFilter: ['data-lt-view'] });
  addEventListener('resize', () => { if (on && !ui.dock.hidden) place(); });
  sync();
  function inert() {
    return { get active() { return false; }, get dragging() { return false; }, pointerDown: () => false, pointerMove: () => false, pointerUp: () => false, cancelDrag() {}, tap: () => false, keyDown: () => false, refresh() {}, sync() {}, under() {}, over() {}, viewChanged() {} };
  }
  return {
    get active() { return on; },
    get dragging() { return !!drag; },
    pointerDown, pointerMove, pointerUp, cancelDrag, tap, keyDown, refresh, sync, under, over, viewChanged,
    // 시험용: 지금 상태를 읽는다.
    peek: () => ({ on, pick: pick && { ...pick }, card: card && { kind: card.kind, a: card.a, b: card.b }, undo: !!undo, pending: !!pending, slot: ui.dock.dataset.slot || '' })
  };
}
