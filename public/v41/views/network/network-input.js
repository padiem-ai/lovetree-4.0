// #1924: 지도 화면의 역할별 함수 묶음. 기존 실행 순서는 입구에서 연결한다.
// #1096: 잇기 모듈이 없거나 꺼져 있을 때의 빈 연결(기존 입력은 그대로 돈다).
const NO_CONNECT = Object.freeze({ active: false, dragging: false, pointerDown: () => false, pointerMove: () => false, pointerUp: () => false, cancelDrag() {}, tap: () => false, keyDown: () => false });
// #1096·#2786: 점 옮기기 모듈이 없을 때의 빈 연결.
const NO_MOVE = Object.freeze({ armed: false, moving: false, pointerDown() {}, pointerMove: () => false, pointerUp: () => false, cancel: () => false, keyDown: () => false });
function createLT56Input({ $,state,canvas,edges,byId,nodes,CLUSTERS,TAG_CLUSTERS,TAG_INDEX,bounds,s2w,w2s,denseFit,clamp,bezierGeometry,pointBezier,edgeShown=()=>true,hitTest,selectTagCluster,selectCluster,clearSelection,selectMoment,cancelPlayback,setMode,applyPathHighlight,syncRibbon,scheduleDraw,cancelFlight,flightSwipe=()=>false,connect=NO_CONNECT,move=NO_MOVE }) {
  function zoomAt(f, cx = bounds.vw / 2, cy = bounds.vh / 2) {
    cancelFlight();
    const before = s2w(cx, cy);
    // #1640: 밀집 지도에서만 0.5보다 작은 맞춤 배율을 허용한다.
    // 기존 26/60순간의 최소 0.5 및 최대 4배는 그대로 유지한다.
    const fit = denseFit();
    if (!fit) {
      // #461: 기존 26·60순간의 0.5~4배 계약을 그대로 유지한다.
      state.scale = Math.max(0.5, Math.min(4, state.scale * f));
    } else {
      state.scale = Math.max(Math.min(0.5, fit.scale), Math.min(4, state.scale * f));
    }
    state.tx = cx - before.x * state.scale;
    state.ty = cy - before.y * state.scale;
  }
  /* #461 세로 진행 막대는 지도가 화면에 다 들어와 쓸 일이 없어 숨겼다(network.css). */
  // #366 선 올리기/누르기: 연결 이유(relation)가 있을 때만 표시(없으면 생략). 값은 상세 판의 '연결 이유'와 같은 원본(reason).
  let edgeTipTimer = 0;
  function paintEdgeTip(edge, x, y, pinned = false) {
    const el = $('edgeTip'),
      text = LT56Model.relationText(edge);
    if (!text) {
      hideEdgeTip();
      return;
    }
    el.textContent = text;
    el.classList.add('show');
    const rect = el.getBoundingClientRect();
    const tx = clamp(x - rect.width / 2, 10, Math.max(10, bounds.vw - rect.width - 10));
    const above = y - rect.height - 16,
      ty = Math.max(10, above < 10 ? y + 18 : above);
    el.style.left = tx + 'px';
    el.style.top = ty + 'px';
    clearTimeout(edgeTipTimer);
    if (pinned) edgeTipTimer = setTimeout(hideEdgeTip, 3200);
  }
  function hideEdgeTip() {
    $('edgeTip').classList.remove('show');
    state.hoverEdge = null;
    clearTimeout(edgeTipTimer);
  }
  function edgeAt(sx, sy) {
    let best = null,
      bd = 9;
    for (const e of edges) {
      const a = byId[e.a],
        b = byId[e.b];
      if (!a || !b) continue;
      // #2509: 그리지 않은 묶음 사이 선은 누를 수 없다(보이지 않는 선의 이유 풍선이 뜨지 않게).
      if (!edgeShown(e)) continue;
      if (
        state.mobile &&
        ['cross', 'support', 'bridge', 'bridgeSecondary', 'anchor'].includes(e.kind)
      )
        continue;
      const g = bezierGeometry(a, b, e);
      for (let i = 1; i <= 12; i++) {
        const q = pointBezier(g, i / 12);
        const d = Math.hypot(q.x - sx, q.y - sy);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
    }
    return best;
  }
  /* #1921 53: 두 손가락 확대 — 누른 손가락을 따로 기억해 둘째 손가락이 닿으면 끌기 대신 두 손가락 사이 거리 비율로
  확대·축소(zoomAt, 배율 한계 그대로)하고 가운데 점을 따라 옮긴다. 두 손가락을 쓴 동안은 떼어도 순간을 고르지 않는다. */
  const touchPts = new Map();
  let pinch = null;
  const pinchOf = () => {
    const [a, b] = [...touchPts.values()];
    return { d: Math.hypot(b.x - a.x, b.y - a.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  const endPointer = e => {
    touchPts.delete(e.pointerId);
    if (touchPts.size < 2) pinch = null;
  };
  // #2240 2단계: 날아가는 동안 손가락·펜으로 지도를 좌우로 밀면 다음·이전 순간으로 넘긴다. 그냥 누르면 예전처럼 끝낸다.
  let flightTouch = null;
  canvas.addEventListener('pointerdown', e => {
    if (state.flight && e.pointerType !== 'mouse') {
      flightTouch = e.isPrimary ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
      return;
    }
    flightTouch = null;
    cancelFlight();
    if (e.isPrimary) touchPts.clear(); // 새 동작의 첫 손가락 — 놓친 떼기가 남긴 점을 지운다.
    touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touchPts.size === 1) state.pinched = false;
    if (touchPts.size === 2) {
      connect.cancelDrag();
      move.cancel();
      pinch = pinchOf();
      state.pinched = true;
      state.drag = false;
      canvas.setPointerCapture(e.pointerId);
      hideEdgeTip();
      return;
    }
    if (touchPts.size > 2) return;
    // #1096 잇기를 켠 상태에서 점 위에서 시작한 끌기는 이동이 아니라 잇기다(휴대폰 폭은 두 번 누르기).
    if (connect.pointerDown(e)) {
      state.drag = false;
      canvas.setPointerCapture(e.pointerId);
      hideEdgeTip();
      return;
    }
    state.drag = true;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    state.downX = e.clientX;
    state.downY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
    hideEdgeTip();
    // #1096·#2786: 내 트리에서 점 위를 길게 누르면(그동안 거의 움직이지 않으면) 화면 이동 대신 점 끌기로 바뀐다.
    move.pointerDown(e, hitTest(e.clientX, e.clientY));
  });
  canvas.addEventListener('pointermove', e => {
    if (state.flight) return;
    if (touchPts.has(e.pointerId)) touchPts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && touchPts.size >= 2) {
      const now = pinchOf();
      if (pinch.d > 0 && now.d > 0) zoomAt(now.d / pinch.d, now.x, now.y);
      state.tx += now.x - pinch.x;
      state.ty += now.y - pinch.y;
      pinch = now;
      document.querySelector('.hero').classList.add('dim');
      scheduleDraw();
      return;
    }
    if (state.pinched) return;
    if (move.pointerMove(e)) {
      hideEdgeTip();
      return;
    }
    if (connect.pointerMove(e)) {
      hideEdgeTip();
      return;
    }
    if (state.drag) {
      state.tx += e.clientX - state.lastX;
      state.ty += e.clientY - state.lastY;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      document.querySelector('.hero').classList.add('dim');
      hideEdgeTip();
      scheduleDraw();
      return;
    }
    const h = hitTest(e.clientX, e.clientY);
    state.hover = h?.kind === 'moment' ? h : null;
    canvas.classList.toggle('is-point', !!h);
    canvas.classList.toggle('is-grab', !h);
    if (h) {
      /* #366 연결 이유: 동심원처럼 선이 짧은 배치에서는 선 위에 정확히 올리기 어렵다 — 순간에 올리면 그 순간으로 들어온 연결 이유를 보여 준다. */ if (
        h.kind === 'moment'
      ) {
        const inc = edges.find(x => x.b === h.id && LT56Model.relationText(x));
        if (inc) {
          const p = w2s(h.x, h.y);
          paintEdgeTip(inc, p.x, p.y);
        } else hideEdgeTip();
      } else hideEdgeTip();
      scheduleDraw();
      return;
    }
    const he = edgeAt(e.clientX, e.clientY);
    state.hoverEdge = he;
    paintEdgeTip(he, e.clientX, e.clientY);
    scheduleDraw();
  });
  canvas.addEventListener('pointerup', e => {
    if (flightTouch) {
      const begin = flightTouch;
      flightTouch = null;
      if (begin.id !== e.pointerId || !state.flight) return;
      const dx = e.clientX - begin.x, dy = e.clientY - begin.y;
      if (!flightSwipe(dx, dy) && Math.abs(dx) < 7 && Math.abs(dy) < 7) cancelFlight();
      return;
    }
    endPointer(e);
    if (move.pointerUp(e)) {
      state.drag = false;
      return;
    }
    if (connect.pointerUp(e)) {
      state.drag = false;
      return;
    }
    const dx = Math.abs(e.clientX - state.downX),
      dy = Math.abs(e.clientY - state.downY);
    state.drag = false;
    if (state.pinched) return;
    if (dx < 7 && dy < 7) {
      const h = hitTest(e.clientX, e.clientY);
      // #1096 잇기를 켠 동안 점·선·빈 곳 누르기는 잇기가 맡는다(상세 판을 열지 않는다).
      if (connect.tap(h, { x: e.clientX, y: e.clientY })) return;
      if (h && TAG_CLUSTERS.includes(h)) selectTagCluster(h);
      else if (h && CLUSTERS.includes(h)) selectCluster(h);
      else if (h?.kind === 'moment') {
        if (state.selected?.id === h.id) clearSelection();
        else {
          selectMoment(h);
          const inc = edges.find(x => x.b === h.id && LT56Model.relationText(x));
          if (inc) {
            const pp = w2s(h.x, h.y);
            paintEdgeTip(inc, pp.x, pp.y, true);
          }
        }
      } else if (h?.kind === 'anchor') selectCluster(CLUSTERS[h.cluster]);
      else {
        const he = edgeAt(e.clientX, e.clientY);
        if (he && LT56Model.relationText(he)) paintEdgeTip(he, e.clientX, e.clientY, true);
        else {
          hideEdgeTip();
          if (state.selected) clearSelection();
        }
      }
    }
  });
  canvas.addEventListener('pointercancel', e => {
    flightTouch = null;
    endPointer(e);
    connect.cancelDrag();
    move.cancel();
    state.drag = false;
    hideEdgeTip();
    scheduleDraw();
  });
  canvas.addEventListener('pointerleave', () => {
    if (!state.drag) {
      hideEdgeTip();
      state.hover = null;
      scheduleDraw();
    }
  });
  // #366 키보드: 마우스 없이도 지도를 볼 수 있게 — 캘버스에 초점을 받으면 방향키로 순간을 옮긴다(그물·동심원 공통).
  // 방향키는 그 순간까지의 길만 밝히고(미리보기, 상세 판은 열지 않는다), Enter/Space는 상세 판과 함께 열며,
  // 선택한 순간으로 들어오는 연결 이유는 #edgeTip(role=status)에 띄워 화면 낭독기도 읽는다.
  function kbNodes() {
    return nodes.filter(n => n.kind === 'moment');
  }
  function kbRelation(n) {
    const e = edges.find(x => x.b === n.id && x.kind === 'parent' && LT56Model.relationText(x));
    if (!e) {
      hideEdgeTip();
      return;
    }
    const p = w2s(n.x, n.y);
    paintEdgeTip(e, p.x, p.y, false);
  }
  function kbPlace(n) {
    const p = w2s(n.x, n.y);
    // #1640: 밀집 지도에서는 캔버스 전체가 아니라 실제 지도 칸에 Home/End를 놓는다.
    if (denseFit()) {
      const margin = 12;
      if (p.x < bounds.BOX.x + margin || p.x > bounds.BOX.x + bounds.BOX.w - margin ||
          p.y < bounds.BOX.y + margin || p.y > bounds.BOX.y + bounds.BOX.h - margin) {
        state.tx += bounds.BOX.x + bounds.BOX.w / 2 - p.x;
        state.ty += bounds.BOX.y + bounds.BOX.h / 2 - p.y;
      }
      return;
    }
    if (p.x < 60 || p.x > bounds.vw - 60 || p.y < 90 || p.y > bounds.vh - 60) {
      state.tx += bounds.vw / 2 - p.x;
      state.ty += bounds.vh / 2 - p.y;
    }
  }
  function kbHighlight(n) {
    if (!n) return;
    cancelPlayback(false);
    state.selected = n;
    state.cluster = state.view === 'network' ? CLUSTERS[n.cluster] : null;
    state.mobileCluster = state.view === 'tag' ? (TAG_INDEX.get(n.id) ?? 0) : n.cluster;
    setMode('MOMENT_FOCUS');
    applyPathHighlight(n);
    kbPlace(n);
    kbRelation(n);
    syncRibbon();
    scheduleDraw();
  }
  canvas.addEventListener('keydown', e => {
    if (connect.keyDown(e)) return;
    if (move.keyDown(e)) return;
    const list = kbNodes();
    if (!list.length) return;
    const key = e.key;
    if (key === 'Escape') {
      e.preventDefault();
      hideEdgeTip();
      clearSelection();
      return;
    }
    if (key === 'Enter' || key === ' ') {
      e.preventDefault();
      const n = state.selected;
      if (n && n.kind === 'moment') {
        selectMoment(n, true);
        kbRelation(n);
      }
      return;
    }
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'].includes(key)) return;
    e.preventDefault();
    const cur =
      state.selected?.kind === 'moment' ? list.findIndex(n => n.id === state.selected.id) : -1;
    let next;
    if (key === 'Home') next = 0;
    else if (key === 'End') next = list.length - 1;
    else {
      const step = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
      next = cur < 0 ? (step > 0 ? 0 : list.length - 1) : (cur + step + list.length) % list.length;
    }
    kbHighlight(list[next]);
  });
  canvas.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))
        zoomAt(e.deltaY < 0 ? 1.08 : 0.92, e.clientX, e.clientY);
      else state.ty -= e.deltaY * 0.82;
      document.querySelector('.hero').classList.add('dim');
      scheduleDraw();
    },
    { passive: false }
  );
  return {zoomAt,edgeAt};
}
