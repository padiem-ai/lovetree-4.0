// #2240 날아가며 보기의 시간 값은 여기 한 곳에서만 정한다(대표가 고르는 값).
// moveMs: 한 순간에서 다음 순간까지(끝내고 맞춤으로 돌아올 때도 같다). dwellMs: 도착한 순간에 머문 뒤 저절로 넘어가기까지.
const LT56_FLIGHT_TIMING = Object.freeze({ moveMs: 820, dwellMs: 5000 });

// 지도 그림과 같은 좌표로 순간 사이를 이동한다. 장면이 정지하면 그리기 고리도 쉰다.
function createLT56Flight({ $, state, byId, edges, readBounds, fitTransform, prepare, scheduleDraw, autoTitleOf, openViewer, dateText, groupsOf = () => null }) {
  const { dwellMs, moveMs } = LT56_FLIGHT_TIMING;
  const tr = (key, vars, fallback) => { const text = globalThis.LT41_I18N?.t?.(key, vars); return text && text !== key ? text : fallback; };
  const zoom = 2.4;
  const maxZoom = 6;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const panel = $('mapFlight');
  const launch = $('mapFlyBtn');
  const scene = $('mapFlyScene');
  const thumb = $('mapFlyThumb');
  const previous = $('mapFlyPrevious');
  const next = $('mapFlyNext');
  const pause = $('mapFlyPause');
  const finish = $('mapFlyEnd');
  const reasonTip = $('mapFlyReason');
  const lerp = (from, to, t) => from + (to - from) * t;
  let timer = 0;
  let opener = launch;

  // 보기마다 순서가 다르다(#2240 2단계 5).
  // 이어진 길: 첫 순간(뿌리)에서 시작해 이어짐 순서(#2513)로 간다. 갈림길에서는 한 가지의 끝까지 본 뒤 다음 가지로 넘어간다.
  // 시간 순: 날짜 순서. 묶음: 묶음마다 차례로 — 묶음 안에서는 이어짐 순서를 따른다.
  function orderedMoments() {
    const path = LT56Model.flightOrder(LTDEMO.moments, LTDEMO.edges);
    if (state.view === 'time') return LT56Model.timeOrder(LTDEMO.moments);
    const groups = state.view === 'tag' ? groupsOf() : null;
    if (!groups?.length) return path;
    const rank = new Map(path.map((id, i) => [id, i]));
    const seen = new Set();
    const seq = [];
    for (const group of groups) {
      const ids = (group.ids || []).filter(id => rank.has(id) && !seen.has(id)).sort((a, b) => rank.get(a) - rank.get(b));
      for (const id of ids) { seen.add(id); seq.push(id); }
    }
    for (const id of path) if (!seen.has(id)) seq.push(id);
    return seq;
  }

  function measure(flight) {
    const { BOX: box, vh, vw } = readBounds();
    const side = box.w >= 550;
    // 도착한 순간의 썸네일 지름: 1440(옆 판)은 화면 폭의 40%, 390(아래 판)은 70%.
    flight.thumb = Math.round(vw * (side ? 0.4 : 0.7));
    const width = Math.min(side ? 312 : 420, box.w);
    panel.classList.toggle('map-flight-side', side);
    panel.style.setProperty('--fly-width', width + 'px');
    panel.style.setProperty('--fly-left', (side ? box.x + box.w - width : box.x + (box.w - width) / 2) + 'px');
    panel.style.setProperty('--fly-middle', (box.y + box.h / 2) + 'px');
    // 아래 판은 화면 아래에 닿는다. 아래 1/3 안에 다 들어가도록 높이도 화면 1/3으로 막는다.
    panel.style.setProperty('--fly-bottom', (side ? vh - box.y - box.h : 0) + 'px');
    panel.style.setProperty('--fly-height', (side ? box.h : Math.min(box.h, vh / 3)) + 'px');
    flight.focus = {
      x: box.x + (box.w - (side ? width + 16 : 0)) / 2,
      y: box.y + (box.h - (side ? 0 : Math.min(172, box.h / 2))) / 2
    };
    // 아래 판 위 끝(화면 아래 1/3)에서 이어진 순간 점 크기만큼 띄운 선. 옆 판이면 없다.
    flight.floorY = side ? 0 : vh - Math.min(box.h, vh / 3) - 24;
    // 아래 판에서는 도착 원 윗부분이 위 안내 줄(알약) 아래에서 시작하게 한다 — 원 중심만으로는 글꼴·줄 수에 따라 걸친다.
    if (!side) {
      const heroBottom = document.querySelector('.hero p')?.getBoundingClientRect().bottom;
      if (Number.isFinite(heroBottom)) {
        const minY = heroBottom + 8 + flight.thumb / 2;
        if (flight.focus.y < minY) flight.focus.y = minY;
      }
    }
  }

  function paintScene(node, index, count) {
    const { clean, raw } = autoTitleOf(node);
    $('mapFlyTitle').textContent = clean;
    const date = $('mapFlyDate');
    const dateLabel = node.date ? dateText(node.date) : '';
    date.textContent = dateLabel;
    date.hidden = !dateLabel;
    if (node.date) date.setAttribute('datetime', node.date);
    else date.removeAttribute('datetime');
    $('mapFlyStep').textContent = (index + 1) + ' / ' + count;
    const note = $('mapFlyNote');
    note.textContent = node.note;
    note.hidden = !node.note;
    thumb.replaceChildren();
    thumb.hidden = true;
    const api = globalThis.LTThumbFallback;
    const candidates = api?.thumbnailCandidates(raw || node) || [];
    if (!candidates.length) return;
    const image = document.createElement('img');
    image.alt = clean;
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';
    let i = 0;
    const advance = error => {
      const result = api.nextThumbnailStep(candidates, i, {
        error, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight
      });
      if (result.status === 'retry') {
        i = result.index;
        image.src = result.src;
      } else if (result.status === 'ok' && image.parentNode === thumb) {
        thumb.hidden = false;
      }
    };
    image.onload = () => advance(false);
    image.onerror = () => advance(true);
    thumb.append(image);
    image.src = candidates[i];
  }

  function restoreFocus() {
    const target = opener.getClientRects().length ? opener : document.querySelector('.lt-toolbar-more');
    target?.focus({ preventScroll: true });
  }

  function close(restore = false) {
    if (!state.flight) return;
    clearTimeout(timer);
    state.flight = null;
    state.flightLit = null;
    paintReason(null);
    panel.hidden = true;
    opener.setAttribute('aria-expanded', 'false');
    // 날아가며 보기가 끝나면 '내 트리 한눈에' 판을 되돌린다.
    document.querySelector('.app')?.classList.remove('lt-flight-on');
    Object.assign(state, fitTransform());
    if (restore) restoreFocus();
    scheduleDraw();
  }

  function arm(flight) {
    clearTimeout(timer);
    if (!flight.paused) {
      flight.deadline = performance.now() + flight.wait;
      timer = setTimeout(() => step(1), flight.wait);
    }
  }

  // 이어진 순간과의 가장 가까운 거리를 기준으로, 도착 썸네일 바깥으로 선이 나오도록 배율을 정한다.
  function linkedOf(node) {
    return edges
      .filter(e => e.a === node.id || e.b === node.id)
      .map(e => byId[e.a === node.id ? e.b : e.a])
      .filter(o => o && o !== node);
  }

  function arrivalScale(flight, node, fit) {
    const scale = fit.scale * zoom;
    const gaps = linkedOf(node).map(o => Math.hypot(o.x - node.x, o.y - node.y)).filter(d => d > 0);
    if (!flight.thumb || !gaps.length) return scale;
    const need = (flight.thumb / 2 + 28) / Math.min(...gaps);
    let best = Math.min(fit.scale * maxZoom, Math.max(scale, need));
    // 아래 판(390)에서는 바로 이어진 순간과 그 선이 판 위에 남도록 덜 다가간다(#2240 2단계 3).
    // 썸네일과 겹치지 않을 만큼(need)은 늘 지키고, 그래도 닿으면 그대로 둔다.
    if (flight.floorY) {
      const room = flight.floorY - flight.focus.y;
      for (const o of linkedOf(node)) {
        const dy = o.y - node.y;
        if (dy > 0 && room > 0) best = Math.min(best, Math.max(need, room / dy));
      }
    }
    return best;
  }

  // 출발 배율에서 한 번 멀어졌다가(출발 배율의 0.6배, 이동 한가운데) 도착 배율로 다가간다(#2240 2단계 2).
  // 로그 배율에서 앞 반은 출발→가장 먼 배율, 뒤 반은 가장 먼 배율→도착으로 가고, 이음매에서 기울기가 0이라 끊김이 없다.
  // 도착이 그보다 더 먼 배율(끝내고 맞춤으로 돌아갈 때)이면 멀어지는 곳 없이 바로 줄어든다.
  const ZOOM_OUT = 0.6;
  function legScale(leg, t) {
    const a = Math.log(leg.from.scale);
    const c = Math.log(leg.to.scale);
    const m = Math.min(a + Math.log(ZOOM_OUT), c);
    const ease = k => k * k * (3 - 2 * k);
    return Math.exp(t < 0.5 ? a + (m - a) * ease(t * 2) : m + (c - m) * ease(t * 2 - 1));
  }

  // 이동 한가운데에 연결 이유 한마디를 선 위에 잠깐 띄운다. 움직임 줄이기에서는 띄우지 않는다(바로 넘어가므로).
  function paintReason(leg, t, mid) {
    const text = leg?.reason || '';
    const show = !!text && !!mid && t >= 0.2 && t <= 0.8;
    if (!reasonTip) return;
    if (!show) {
      if (!reasonTip.hidden) reasonTip.hidden = true;
      return;
    }
    if (reasonTip.textContent !== text) reasonTip.textContent = text;
    reasonTip.style.setProperty('--fly-reason-x', mid.x + 'px');
    reasonTip.style.setProperty('--fly-reason-y', mid.y + 'px');
    reasonTip.hidden = false;
  }

  function arrive(flight) {
    // 지나온 선은 금색으로 남는다 — 끝낸 뒤에도 본 곳까지의 길이 지도에 남는다(#2240 2단계 2).
    if (flight.leg?.edge) state.flightTrail.add(flight.leg.edge.id);
    state.flightLit = null;
    paintReason(null);
    flight.leg = null;
    if (flight.returning) {
      close(true);
      return;
    }
    flight.arrived = byId[flight.order[flight.index]];
    panel.dataset.phase = 'scene';
    paintScene(flight.arrived, flight.index, flight.order.length);
    scene.hidden = false;
    flight.wait = dwellMs;
    flight.deadline = performance.now() + dwellMs;
    arm(flight);
  }

  function tick(now) {
    const flight = state.flight;
    const leg = flight?.leg;
    if (!leg || (leg.hold && !reduced.matches)) return;
    leg.elapsed = Math.max(0, now - leg.start);
    const progress = reduced.matches ? 1 : Math.min(1, leg.elapsed / leg.duration);
    // 끝마다 속도를 줄이며 같은 화면 좌표에 선과 카메라 중심을 둔다.
    const t = progress * progress * (3 - 2 * progress);
    const scale = legScale(leg, t);
    if (leg.edge) {
      const a = byId[leg.edge.a];
      const b = byId[leg.edge.b];
      const curve = LT56Model.bezierGeometry(
        { x: a.x * scale, y: a.y * scale },
        { x: b.x * scale, y: b.y * scale },
        leg.edge.kind
      );
      const point = LT56Model.bezierPoint(curve, leg.forward ? t : 1 - t);
      state.tx = flight.focus.x - point.x;
      state.ty = flight.focus.y - point.y;
      // 지나는 선은 출발한 쪽부터 금색으로 켜진다.
      state.flightLit = { id: leg.edge.id, t, forward: leg.forward };
      const mid = LT56Model.bezierPoint(curve, 0.5);
      paintReason(leg, t, reduced.matches ? null : { x: mid.x + state.tx, y: mid.y + state.ty });
    } else {
      state.tx = flight.focus.x - scale * lerp(leg.from.x, leg.to.x, t);
      state.ty = flight.focus.y - scale * lerp(leg.from.y, leg.to.y, t);
    }
    state.scale = scale;
    if (progress === 1) arrive(flight);
  }

  function move(flight, node, edge, duration = moveMs) {
    const { x, y } = flight.focus;
    const fit = fitTransform();
    flight.leg = {
      from: { x: (x - state.tx) / state.scale, y: (y - state.ty) / state.scale, scale: state.scale },
      // 이동 중 이름표는 도착할 순간과 바로 이어진 순간만 쓴다(도착 뒤 전체 복귀).
      keep: node ? new Set([node.id, ...linkedOf(node).map(o => o.id)]) : null,
      to: node ? { x: node.x, y: node.y, scale: arrivalScale(flight, node, fit) } : {
        x: (x - fit.tx) / fit.scale, y: (y - fit.ty) / fit.scale, scale: fit.scale
      },
      edge,
      reason: (() => {
        const text = edge ? LT56Model.relationText(edge) : '';
        return text && text !== '관련 순간' ? text : '';
      })(),
      forward: edge?.b === node?.id,
      start: performance.now(),
      elapsed: 0,
      duration
    };
    if (reduced.matches) tick(flight.leg.start);
    scheduleDraw();
  }

  function end() {
    const flight = state.flight;
    if (!flight || flight.returning) return;
    clearTimeout(timer);
    flight.returning = true;
    flight.paused = false;
    panel.dataset.phase = 'returning';
    scene.hidden = true;
    previous.disabled = next.disabled = pause.disabled = true;
    if (panel.contains(document.activeElement)) finish.focus({ preventScroll: true });
    move(flight, null, null);
  }

  function step(direction) {
    const flight = state.flight;
    if (!flight || flight.returning) return;
    const index = flight.index + direction;
    if (index >= flight.order.length) {
      end();
      return;
    }
    if (index < 0) return;
    clearTimeout(timer);
    const node = byId[flight.order[index]];
    const from = flight.arrived;
    const edge = !flight.leg && from && state.view !== 'time' && edges.find(e =>
      (e.a === from.id && e.b === node.id) || (e.b === from.id && e.a === node.id)
    );
    flight.index = index;
    panel.dataset.phase = 'moving';
    previous.disabled = index === 0;
    scene.hidden = true;
    // 멈춰 있어도 직접 고른 장면으로는 이동한다. 도착 후 자동 진행은 계속 멈춘 상태다.
    move(flight, node, edge);
  }

  function setPaused(value) {
    const flight = state.flight;
    if (!flight || flight.returning || flight.paused === value) return;
    flight.paused = value;
    pause.textContent = value ? tr('map.flyResume', {}, '계속') : tr('map.flyPause', {}, '멈춤');
    if (flight.leg) {
      flight.leg.hold = value;
      if (!value) flight.leg.start = performance.now() - flight.leg.elapsed;
      scheduleDraw();
      return;
    }
    if (value) {
      flight.wait = Math.max(0, flight.deadline - performance.now());
      clearTimeout(timer);
    } else arm(flight);
  }

  function start(from = launch) {
    if (state.flight) return;
    const order = orderedMoments();
    if (!order.length) return;
    opener = from;
    const menu = opener.closest('.lt-toolbar-menu');
    if (menu) menu.hidden = true;
    prepare();
    // 새로 날아갈 때 지난번 금색 길을 지운다.
    state.flightTrail = new Set();
    state.flightLit = null;
    // 날아가는 동안 '내 트리 한눈에' 판을 숨겨 비행 판과 겹치지 않게 한다.
    document.querySelector('.app')?.classList.add('lt-flight-on');
    const flight = state.flight = { order, index: -1, paused: false, returning: false };
    measure(flight);
    panel.hidden = false;
    opener.setAttribute('aria-expanded', 'true');
    next.disabled = pause.disabled = false;
    pause.textContent = tr('map.flyPause', {}, '멈춤');
    pause.focus({ preventScroll: true });
    step(1);
  }

  function resize() {
    const flight = state.flight;
    if (!flight) return false;
    measure(flight);
    const node = byId[flight.order[flight.index]];
    if (flight.leg) {
      const { duration, elapsed, hold } = flight.leg;
      move(flight, flight.returning ? null : node, null, Math.max(1, duration - elapsed));
      if (flight.leg) flight.leg.hold = hold;
    } else {
      const scale = arrivalScale(flight, node, fitTransform());
      Object.assign(state, { scale, tx: flight.focus.x - node.x * scale, ty: flight.focus.y - node.y * scale });
    }
    return true;
  }

  // 휴대폰(손가락·펜)은 좌우로 밀어 넘긴다 — 왼쪽으로 밀면 다음, 오른쪽으로 밀면 이전(#2240 2단계 3).
  const SWIPE_MIN = 48;
  function swipe(dx, dy) {
    if (!state.flight || state.flight.returning) return false;
    if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) <= Math.abs(dy) * 1.2) return false;
    step(dx < 0 ? 1 : -1);
    return true;
  }
  let panelSwipe = null;
  panel.addEventListener('pointerdown', event => {
    panelSwipe = event.pointerType === 'mouse' ? null : { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  panel.addEventListener('pointerup', event => {
    const begin = panelSwipe;
    panelSwipe = null;
    if (!begin || begin.id !== event.pointerId) return;
    if (swipe(event.clientX - begin.x, event.clientY - begin.y)) event.preventDefault();
  });
  panel.addEventListener('pointercancel', () => { panelSwipe = null; });

  launch.onclick = () => start();
  previous.onclick = () => step(-1);
  next.onclick = () => step(1);
  finish.onclick = end;
  pause.onclick = () => setPaused(!state.flight?.paused);
  $('mapFlyOpen').onclick = () => {
    if (scene.hidden || !state.flight) return;
    setPaused(true);
    openViewer({ moment: state.flight.arrived, autoplay: false });
  };
  // 스페이스: 멈춤·계속. 단추에 초점이 있어도 그 단추가 눌리지 않게 keyup까지 막는다.
  const isSpace = event => event.key === ' ' || event.code === 'Space';
  const typing = el => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  let spaceHeld = false;
  addEventListener('keydown', event => {
    if (!state.flight || event.defaultPrevented || $('ltViewer').classList.contains('open')) return;
    if (event.key === 'Escape') end();
    else if (event.key === 'ArrowLeft') step(-1);
    else if (event.key === 'ArrowRight') step(1);
    else if (isSpace(event) && !event.ctrlKey && !event.metaKey && !event.altKey && !typing(event.target)) {
      spaceHeld = true;
      if (!event.repeat) setPaused(!state.flight.paused);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  addEventListener('keyup', event => {
    if (!spaceHeld || !isSpace(event)) return;
    spaceHeld = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  reduced.addEventListener('change', () => {
    if (reduced.matches && state.flight?.leg) {
      tick(performance.now());
      scheduleDraw();
    }
  });

  return {
    start,
    swipe,
    // 보기를 바꾸거나 지도를 새로 그리면 금색 길을 지운다.
    clearTrail() { state.flightTrail = new Set(); state.flightLit = null; },
    cancel: close,
    resize,
    tick,
    timing: LT56_FLIGHT_TIMING,
    animating: () => !!state.flight?.leg && !state.flight.leg.hold,
    sync: () => { launch.disabled = !LTDEMO.moments.length; }
  };
}
