// #2840: 4.1 첫 화면의 작은 '러브트리 5 미리 보기' 단추(대표 결정 2026-12-18).
// 기존 배치는 하나도 옮기지 않는다. 단추는 셸 위 오른쪽 아래 빈 자리에 떠 있고,
// 아래쪽 띠(새 소식·공지·링크 줄·상태 띠·첫 방문 안내)가 그 자리를 쓰면 띠 위로 올라간다.
// 올린 자리가 첫 화면 가운데 내용이나 머리글과 겹치면 그때는 보이지 않는다(data-lt-v5-off).
const GAP = 8;
const SHELL_BANDS = ['#updates-card', '#notice-banner', '.home-links', '#mobile-add', '.lt-state-strip'];

function shown(win, el) {
  if (!el || el.hidden || !el.getClientRects().length) return false;
  const style = win.getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0;
}

function box(rect, dx = 0, dy = 0) {
  return { left: rect.left + dx, top: rect.top + dy, right: rect.right + dx, bottom: rect.bottom + dy };
}

const cross = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom + GAP && a.bottom + GAP > b.top;

// 첫 화면(iframe) 안의 가운데 내용과 첫 방문 안내 자리를 셸 좌표로 읽는다.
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
  if (!root) return { root: null, center: null, guide: null };
  const off = frame.getBoundingClientRect();
  const fwin = doc.defaultView || win;
  const center = root.querySelector('.center');
  const guide = root.querySelector('#lt-first-home-guide');
  return {
    root,
    center: shown(fwin, center) ? box(center.getBoundingClientRect(), off.left, off.top) : null,
    guide: shown(fwin, guide) ? box(guide.getBoundingClientRect(), off.left, off.top) : null,
  };
}

function setOff(link, off) {
  if (link.hasAttribute('data-lt-v5-off') !== off) link.toggleAttribute('data-lt-v5-off', off);
}

export function placeHomeV5Link(win = window) {
  const doc = win.document;
  const link = doc.getElementById('home-v5');
  if (!link) return null;
  const onHome = doc.body.classList.contains('home-screen') && !doc.documentElement.hasAttribute('data-lt-shell-entry');
  const parts = onHome ? homeParts(win) : { root: null };
  const rect = link.getBoundingClientRect();
  if (!parts.root || !rect.height) { setOff(link, true); return { shown: false, lift: 0 }; }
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
  for (let i = 0; i < 6; i += 1) {
    const hit = bands.find(band => cross(spot, band));
    if (!hit) break;
    spot = { ...spot, top: hit.top - GAP - rect.height, bottom: hit.top - GAP };
  }
  const header = doc.querySelector('header');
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
        rootWatch.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
      }
    });
  };
  const rootWatch = new win.MutationObserver(schedule);
  new win.MutationObserver(records => { if (others(records)) schedule(); })
    .observe(doc.body, { subtree: true, attributes: true, attributeFilter: ['hidden', 'class'] });
  new win.MutationObserver(schedule)
    .observe(doc.documentElement, { attributes: true, attributeFilter: ['data-lt-shell-entry', 'data-lt-theme'] });
  win.addEventListener('resize', schedule);
  win.addEventListener('message', schedule);
  for (const frame of doc.querySelectorAll('#stage iframe')) frame.addEventListener('load', schedule);
  schedule();
  return { place: () => placeHomeV5Link(win) };
}

