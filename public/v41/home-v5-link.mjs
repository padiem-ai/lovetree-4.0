// #2840: 4.1 첫 화면의 작은 '러브트리 5 미리 보기' 단추(대표 결정 2026-12-18).
// 기존 배치는 하나도 옮기지 않는다. 단추는 셸 위 오른쪽 아래 빈 자리에 떠 있고,
// 아래쪽 띠(새 소식·공지·링크 줄·상태 띠·알림 줄·첫 방문 안내)나 첫 화면의 누르는 것·글자가 그 자리를 쓰면 그 위로 올라간다.
// 올린 자리가 첫 화면 가운데 내용이나 머리글과 겹치면 그때는 보이지 않는다(data-lt-v5-off).
// 첫 화면 위에 창·판(순간 목록·상세·대화창)이 열리거나 빈 화면 안내가 보이면 단추는 숨는다 —
// 그때는 첫 화면이 아니라 창이 주인공이다(#2858 화면 공통 검사기: 390 순간 목록을 가리던 문제).
const GAP = 8;
const SHELL_BANDS = ['#updates-card', '#notice-banner', '.home-links', '#mobile-add', '.lt-state-strip', '#toast', '#tree-tips'];
// 셸이 창·판이 열렸다고 표시하는 상태(shell.css가 아래 고정 요소를 숨기는 조건과 같은 줄기).
const LAYER_CLASSES = ['lt-sheet-open', 'lt-frame-dialog-open', 'lt-moment-index-open', 'lt-layer-open', 'lt-viewer-open', 'lt-book-lightbox-open'];
// 단추가 가리면 안 되는 것 — 누르는 것과 글자.
const SOLID = 'a[href],button,input,select,textarea,summary,[role="button"],[role="link"],img,video,h1,h2,h3,h4,p,li,label';

function shown(win, el) {
  if (!el || el.hidden || !el.getClientRects().length) return false;
  const style = win.getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0;
}

function box(rect, dx = 0, dy = 0) {
  return { left: rect.left + dx, top: rect.top + dy, right: rect.right + dx, bottom: rect.bottom + dy };
}

const cross = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom + GAP && a.bottom + GAP > b.top;

// 보이는 누르는 것·글자의 자리. 화면 대부분을 덮는 틀(목록 전체 같은 큰 상자)은 빈 자리를 지우므로 뺀다.
function solids(win, root, skip, dx, dy) {
  const out = [];
  const viewArea = Math.max(1, win.innerWidth * win.innerHeight);
  for (const el of root.querySelectorAll(SOLID)) {
    if (skip(el) || !shown(win, el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.width * r.height > viewArea * 0.4) continue;
    out.push(box(r, dx, dy));
  }
  return out;
}

// 첫 화면(iframe) 안의 가운데 내용·첫 방문 안내·누르는 것과 글자 자리를 셸 좌표로 읽는다.
// 셸은 화면 틀(iframe)을 둘(#view·#view-next) 번갈아 쓰므로, 보이는 틀에서 첫 화면을 찾는다.
function homeParts(win) {
  let frame = null;
  let doc = null;
  let root = null;
  for (const candidate of win.document.querySelectorAll('#stage iframe')) {
    if (candidate.hidden || !candidate.getClientRects().length) continue;
    let candidateDoc = null;
    try { candidateDoc = candidate.contentDocument; } catch { candidateDoc = null; }
    if (!candidateDoc?.body) continue;
    for (const el of candidateDoc.body.querySelectorAll('*')) {
      if (el.shadowRoot?.querySelector('.center')) { root = el.shadowRoot; break; }
    }
    if (root) { frame = candidate; doc = candidateDoc; break; }
  }
  if (!root) return { root: null, center: null, guide: null, layer: false, solids: [] };
  const off = frame.getBoundingClientRect();
  const fwin = doc.defaultView || win;
  const center = root.querySelector('.center');
  const guide = root.querySelector('#lt-first-home-guide');
  // 첫 화면 안의 창(순간 목록·상세 판)이 열려 있으면 첫 화면이 아니라 창을 보고 있는 것이다.
  const layer = Boolean(root.querySelector('dialog[open],.detail.open') || doc.querySelector('dialog[open]'));
  // 떠다니는 카드(.card)는 움직이는 장식이라 자리 계산에서 뺀다(카드는 바닥 자리를 지나가지 않는다 — #1018).
  const skip = el => Boolean(el.closest('.card,dialog:not([open])'));
  return {
    root,
    layer,
    center: shown(fwin, center) ? box(center.getBoundingClientRect(), off.left, off.top) : null,
    guide: shown(fwin, guide) ? box(guide.getBoundingClientRect(), off.left, off.top) : null,
    solids: layer ? [] : solids(fwin, root, skip, off.left, off.top),
  };
}

function setOff(link, off) {
  if (link.hasAttribute('data-lt-v5-off') !== off) link.toggleAttribute('data-lt-v5-off', off);
}

function shellLayerOpen(doc) {
  const body = doc.body;
  if (LAYER_CLASSES.some(name => body.classList.contains(name))) return true;
  if (doc.querySelector('dialog[open]')) return true;
  const empty = doc.getElementById('empty');
  return Boolean(empty && !empty.hidden);
}

export function placeHomeV5Link(win = window) {
  const doc = win.document;
  const link = doc.getElementById('home-v5');
  if (!link) return null;
  const onHome = doc.body.classList.contains('home-screen')
    && !doc.documentElement.hasAttribute('data-lt-shell-entry')
    && !shellLayerOpen(doc);
  const parts = onHome ? homeParts(win) : { root: null };
  const rect = link.getBoundingClientRect();
  if (!parts.root || parts.layer || !rect.height) { setOff(link, true); return { shown: false, lift: 0 }; }
  const current = parseFloat(link.style.getPropertyValue('--lt-v5-lift')) || 0;
  const base = box(rect, 0, current);
  let spot = base;
  const bands = [];
  for (const selector of SHELL_BANDS) {
    for (const el of doc.querySelectorAll(selector)) {
      if (shown(win, el)) bands.push(box(el.getBoundingClientRect()));
    }
  }
  if (parts.guide) bands.push(parts.guide);
  const header = doc.querySelector('header');
  const notMine = el => el === link || link.contains(el) || el.contains(link) || Boolean(header && header.contains(el));
  bands.push(...solids(win, doc, notMine, 0, 0), ...parts.solids);
  for (let i = 0; i < 8; i += 1) {
    const hit = bands.find(band => cross(spot, band));
    if (!hit) break;
    spot = { ...spot, top: hit.top - GAP - rect.height, bottom: hit.top - GAP };
  }
  const headerBottom = shown(win, header) ? header.getBoundingClientRect().bottom : 0;
  const lift = Math.max(0, Math.round(base.top - spot.top));
  const blocked = spot.top < headerBottom + GAP
    || bands.some(band => cross(spot, band))
    || Boolean(parts.center && cross(spot, parts.center));
  if (!blocked && link.style.getPropertyValue('--lt-v5-lift') !== `${lift}px`) link.style.setProperty('--lt-v5-lift', `${lift}px`);
  setOff(link, blocked);
  return { shown: !blocked, lift };
}

export function mountHomeV5Link(win = window) {
  const doc = win.document;
  const link = doc.getElementById('home-v5');
  if (!link) return null;
  let frameId = 0;
  let watchedRoot = null;
  // 단추 자신의 속성 변화로는 다시 재지 않는다(재기 → 속성 변경 → 다시 재기 고리를 막는다).
  const others = records => records.some(record => record.target !== link);
  const schedule = () => {
    if (frameId) return;
    frameId = win.requestAnimationFrame(() => {
      frameId = 0;
      placeHomeV5Link(win);
      const root = homeParts(win).root;
      if (root && root !== watchedRoot) {
        rootWatch.disconnect();
        watchedRoot = root;
        // 떠다니는 카드는 매 그림마다 class를 바꾸므로 class는 보지 않는다 — 창 열림(open)·숨김(hidden)·추가·삭제만 본다.
        rootWatch.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open'] });
      }
    });
  };
  const rootWatch = new win.MutationObserver(schedule);
  new win.MutationObserver(records => { if (others(records)) schedule(); })
    .observe(doc.body, { subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'open'] });
  new win.MutationObserver(schedule)
    .observe(doc.documentElement, { attributes: true, attributeFilter: ['data-lt-shell-entry', 'data-lt-theme'] });
  win.addEventListener('resize', schedule);
  win.addEventListener('message', schedule);
  for (const frame of doc.querySelectorAll('#stage iframe')) frame.addEventListener('load', schedule);
  schedule();
  return { place: () => placeHomeV5Link(win) };
}

