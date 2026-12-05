// 상세 열기와 닫기, 순간으로 이동하고 초점 돌려주기. 상태와 시작 순서는 board.js가 맡는다.
function focusMoment(id, caption) {
  let m = moments.find(x => x.id === id),
    el = cardNodes.get(String(id)),
    size = isWindowed() ? windowedCardBox(m) : { w: el.offsetWidth, h: el.offsetHeight },
    cx = m.x + size.w / 2,
    cy = m.y + size.h / 2;
  let vw = viewport.clientWidth,
    vh = viewport.clientHeight;
  view.z = Math.min(vw < 700 ? 1.05 : 1.22, 1.25);
  view.x = vw / 2 - cx * view.z;
  view.y = vh / 2 - cy * view.z;
  applyView(true);
  setCinemaFocus(id);
  el = cardNodes.get(String(id));
  let v = el?.querySelector('video:not(.lt-user-video)');
  if (v) {
    v.currentTime = 0;
    v.play().catch(() => {});
  }
  if (caption) {
    $('#cinemaCaption').textContent = caption;
    $('#cinemaCaption').classList.add('show');
  }
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function animateHotTip(path, dur = 1900) {
  return new Promise(resolve => {
    let tip = $('#hotTip'),
      len = path.getTotalLength(),
      st = performance.now();
    tip.setAttribute('opacity', '1');
    function f(now) {
      let t = Math.min(1, (now - st) / dur),
        pt = path.getPointAtLength(len * t);
      tip.setAttribute('cx', pt.x);
      tip.setAttribute('cy', pt.y);
      tip.setAttribute('r', String(4 + 2 * Math.sin(t * Math.PI)));
      if (t < 1) requestAnimationFrame(f);
      else {
        tip.setAttribute('opacity', '0');
        resolve();
      }
    }
    requestAnimationFrame(f);
  });
}

function closeBoardDetail() {
  const panel = $('#detail');
  if (!panel.classList.contains('open')) return false;
  panel.classList.remove('open');
  const opener = boardDetailOpener;
  boardDetailOpener = null;
  const target = opener?.isConnected && opener.getClientRects().length ? opener : cardNodes.get(String(selected));
  target?.focus({ preventScroll: true });
  if (window.parent !== window) globalThis.LT41_postViewMessage({ type: globalThis.LT41_MSG.boardDetail, open: false });
  return true;
}

// #891: 보드를 탭·메뉴로 열면 상세 판은 닫은 채 둔다 — 카드를 눌렀을 때만 열린다. 주소가 특정 순간을
// 가리켜 ?open=<순간>으로 들어왔을 때만(공유·이어 보기) 그 순간의 상세 판을 자동으로 연다.
// 셸(screens.mjs)이 주소 판정에서 ?open=을 붙이는 한 벌이므로 여기서는 주소만 본다.
function bootDetailPanel() {
  const openId = new URLSearchParams(location.search).get('open');
  const target = openId || LTDEMO.get();
  if (openId) selectMoment(target, true);
  else {
    selectMoment(target, false);
    $('#detail').classList.remove('open');
  }
}

function bindBoardDetailControls() {
  $('#detailClose').onclick = closeBoardDetail;
  $('#boardMain').addEventListener('click', event => {
    const target = event.target;
    const blank = target === $('#boardMain') ||
      (viewport.contains(target) && !target.closest('.card,.boardDot,button,a,input,textarea,select'));
    if (blank && !boardPanMoved) closeBoardDetail();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open],.lt-lightbox,#addModal.open,#editModal.open,#nextChooser.open')) return;
    if (closeBoardDetail()) event.preventDefault();
  });
  $('#openMoment').onclick = () => openViewer(selected);
}
