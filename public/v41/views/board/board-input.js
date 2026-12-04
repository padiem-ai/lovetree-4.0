// 포인터, 끌기 미리보기와 휠 입력. 상태와 시작 순서는 board.js가 맡는다.
function previewShift(dragId, hit) {
  if (boardMode !== 'mine' || !hit) {
    clearPreviewShift();
    return;
  }
  const seq = momentOrder.filter(x => x !== dragId);
  const at = Math.max(0, Math.min(seq.length, hit.index));
  seq.splice(at, 0, dragId);
  const sig = at + '|' + seq.join(',');
  if (sig === previewSig) return;
  previewSig = sig;
  const positions = boardStackPositions(seq);
  previewPositions = positions;
  syncCardNodes({ extra: hit.target ? [hit.target] : [] });
  const els = cardElsById();
  for (const id2 of seq) {
    const pos = positions.get(id2);
    if (!pos) continue;
    if (id2 === dragId) {
      if (typeof placeDropPlaceholder === 'function') placeDropPlaceholder(dragId, pos);
      continue;
    }
    const el = els.get(String(id2));
    if (!el) continue;
    el.classList.add('shiftPreview');
    el.style.left = pos.x + 'px';
    el.style.top = pos.y + 'px';
  }
}

function clearPreviewShift() {
  previewSig = '';
  previewPositions = null;
  cardLayer.querySelectorAll('.shiftPreview').forEach(el => el.classList.remove('shiftPreview'));
  cardLayer.querySelector('.boardDropPlaceholder')?.remove();
}

function screenToWorld(cx, cy) {
  let r = viewport.getBoundingClientRect();
  return { x: (cx - r.left - view.x) / view.z, y: (cy - r.top - view.y) / view.z };
}

// #601: 판 자리 바꾸기(끌어 꽂기)는 '정렬 되돌리기'가 쓰던 같은 가드를 쓴다 — 읽기 전용에서는 옮기지 않는다.
function dragGuard() {
  if (boardLayoutSaving) return false;
  const guard = LT58Model.editGuard(canEditBoard);
  if (guard.blocked) {
    toast(guard.message);
    return false;
  }
  return true;
}

function endBoardPointer(e) {
  let moved = (pan && (view.x !== pan.vx || view.y !== pan.vy)) || !!pinch;
  boardPanMoved ||= moved;
  if (e.pointerType === 'touch') {
    boardTouches.delete(e.pointerId);
    if (boardTouches.size < 2) pinch = null;
    if (boardTouches.size === 0) {
      pan = null;
      viewport.classList.remove('panning');
    }
    if (moved && !boardTouches.size) noteUserView();
    return;
  }
  pan = null;
  viewport.classList.remove('panning');
  if (moved) noteUserView();
}

function zoomDecorPause() {
  wheelZooming = true;
  if (typeof applyDecorMotion === 'function') applyDecorMotion();
  clearTimeout(wheelPause);
  wheelPause = setTimeout(() => {
    wheelZooming = false;
    if (typeof applyDecorMotion === 'function') applyDecorMotion();
  }, 160);
}

function bindBoardPointerInput() {
  $('#boardMain').addEventListener('pointerdown', () => { boardPanMoved = false; }, true);
  viewport.addEventListener('pointerdown', e => {
    if (cinema || mobileBoardScroll() || e.target.closest('.card,button,a,input,textarea,select')) return;
    if (e.pointerType === 'touch') {
      boardTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (boardTouches.size === 1) {
        pan = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
      } else if (boardTouches.size === 2) {
        let a = [...boardTouches.values()],
          dx = a[1].x - a[0].x,
          dy = a[1].y - a[0].y;
        pinch = {
          dist: Math.hypot(dx, dy),
          z: view.z,
          x: view.x,
          y: view.y,
          cx: (a[0].x + a[1].x) / 2,
          cy: (a[0].y + a[1].y) / 2
        };
        pan = null;
      }
      return;
    }
    pan = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    viewport.setPointerCapture?.(e.pointerId);
    viewport.classList.add('panning');
  });
  viewport.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' && boardTouches.has(e.pointerId)) {
      boardTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (boardTouches.size === 2 && pinch) {
        let a = [...boardTouches.values()],
          d = Math.hypot(a[1].x - a[0].x, a[1].y - a[0].y),
          nz = Math.max(0.38, Math.min(1.45, (pinch.z * d) / pinch.dist)),
          r = viewport.getBoundingClientRect(),
          wx = (pinch.cx - r.left - pinch.x) / pinch.z,
          wy = (pinch.cy - r.top - pinch.y) / pinch.z;
        view.z = nz;
        view.x = pinch.cx - r.left - wx * nz;
        view.y = pinch.cy - r.top - wy * nz;
        applyView(false);
      } else if (pan) {
        view.x = pan.vx + (e.clientX - pan.x);
        view.y = pan.vy + (e.clientY - pan.y);
        applyView(false);
      }
      return;
    }
    if (!pan) return;
    view.x = pan.vx + (e.clientX - pan.x);
    view.y = pan.vy + (e.clientY - pan.y);
    applyView(false);
  });

  viewport.addEventListener('pointerup', endBoardPointer);
  viewport.addEventListener('pointercancel', endBoardPointer);
}

function bindBoardWheelInput() {
  viewport.addEventListener(
    'wheel',
    e => {
      if (cinema || mobileBoardScroll()) return;
      e.preventDefault();
      let before = screenToWorld(e.clientX, e.clientY),
        factor = Math.exp(-e.deltaY * 0.0012),
        nz = Math.max(0.38, Math.min(1.45, view.z * factor));
      let r = viewport.getBoundingClientRect();
      view.z = nz;
      view.x = e.clientX - r.left - before.x * nz;
      view.y = e.clientY - r.top - before.y * nz;
      applyView(false);
      noteUserView();
      zoomDecorPause();
    },
    { passive: false }
  );
}
