// Accessibility styles intentionally override legacy screen-specific sizing, colors and motion; board/map styles are maintained separately.
// 화면 접근성 어댑터. 원본 뷰의 구조·시각 결과는 바꾸지 않고,
// 셸이 iframe을 불러온 뒤 이름·키보드·포커스만 보완한다.
import { t } from './i18n/index.mjs';
export const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
export const DIALOGS = Object.freeze([
  ['#archivePanel', 'open'], ['#detail', 'open'], ['#viewer', 'open'],
  // #1712: 회원 기록의 책에서 실제로 열리는 창 — 상세 판(#detailSide, hidden 속성으로 열고 닫음)과
  // 재생 창(#playback)도 공용 초점 규칙을 쓴다. #detail·#viewer는 예시 경로의 창이다.
  ['#detailSide', 'hidden'], ['#playback', 'open'],
  ['#branchModal', 'open'],
  ['#viewerModal', 'open'], ['#addModal', 'open'], ['#editModal', 'open'],
  ['#nextChooser', 'open'], ['#branchChooser', 'open'], ['#ltViewer', 'open'],
  // #1365: 영화관 조작층·종료 화면과 동적으로 붙는 미디어 크게 보기.
  ['#finalCTA', 'show'], ['#cinemaControls', 'show'], ['.lt-lightbox', 'attached']
]);

// 초점을 가두지는 않지만 셸의 ＋ 단추가 가리는 판(#1817: 390 트리의 순간 판은 트리 아래에서 열린다).
// 셸은 이 상태도 lt-layer-open으로 받아 ＋ 단추를 숨긴다. 판이 닫히면(hidden) 목록에서 빠진다.
const LAYER_ONLY = Object.freeze(['#treeDetail:not([hidden])']);

// #1865: the list of public trees opens above a big view; the view's own layer rules must not inert it.
const PUBLIC_LIST = 'dialog.lt-same-moment-dialog';
const FULL_DIALOGS = {
  book: '#viewer,#branchModal,#archivePanel,#playback,.lt-lightbox',
  network: '#ltViewer,#branchChooser,.lt-lightbox'
};

export const connectionLabel = count => { const n = Number.isSafeInteger(Number(count)) ? Number(count) : 0; return t('board.connectionLabel', { count: n }); };
export const filterLabel = kind => kind === 'media' ? t('board.mediaFilterLabel') : kind === 'keyword' ? t('board.keywordFilterLabel') : '';
export const isSmallTarget = (width, height) => width < 44 || height < 44;

export function nodeStep(index, length, key) {
  if (!length) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return length - 1;
  if (['ArrowRight', 'ArrowDown'].includes(key)) return (Math.max(-1, index) + 1) % length;
  if (['ArrowLeft', 'ArrowUp'].includes(key)) return (index <= 0 ? length : index) - 1;
  return Math.max(0, Math.min(index, length - 1));
}

export function focusWrap(index, length, backward = false) {
  if (!length) return -1;
  if (index < 0) return backward ? length - 1 : 0;
  if (backward) return (index - 1 + length) % length;
  return (index + 1) % length;
}

// 닫힌 뒤 돌아갈 곳: 연결되어 있고 화면에 보이는 opener를 우선하고, 아니면 fallback.
export function focusReturnTarget(opener, fallback) {
  try {
    if (opener?.isConnected && opener.getClientRects?.().length) return opener;
  } catch { /* detached opener */ }
  return fallback;
}

// #923: 닫힘 뒤 초점을 준 카드가 재렌더(요소 교체)로 떨어져 나가 초점이 몸통으로 빠지는 것을 막는다.
// 회원 화면이 뜬 직후에는 카드 층이 여러 번 다시 그려지므로, 잠시(holdMs) 동안 카드 층을 지켜보면서
// 초점이 몸통에 남아 있을 때마다 같은 순간 id의 카드를 다시 찾아 초점을 돌려준다. 다른 곳에 초점이
// 있으면(사용자가 옮긴 것) 건드리지 않고, id의 카드가 없어지면(순간이 사라짐) 지켜보기를 끝낸다.
export function watchCardReturn(doc, momentId, holdMs = 3000) {
  const layer = doc.getElementById('cardLayer');
  if (!layer || !momentId) return () => {};
  let stopped = false;
  const refocus = () => {
    if (stopped) return;
    const active = doc.activeElement;
    if (active && active !== doc.body && active !== doc.documentElement) return;
    let card = null;
    try { card = layer.querySelector(`article.card[data-id="${CSS.escape(momentId)}"]`); } catch { return; }
    if (!card) { stopped = true; observer.disconnect(); return; }
    card.focus?.({ preventScroll: true });
  };
  const observer = new MutationObserver(refocus);
  observer.observe(layer, { childList: true, subtree: true });
  const stop = () => { stopped = true; observer.disconnect(); };
  setTimeout(stop, holdMs);
  return stop;
}

const isOpen = (el, mode) => {
  if (!el) return false;
  if (mode === 'attached') return el.isConnected && el.getClientRects().length > 0;
  if (mode === 'hidden') return !el.classList.contains('hidden') && el.getClientRects().length > 0;
  return el.classList.contains(mode) && el.getClientRects().length > 0;
};
const focusables = root => {
  const view = root.ownerDocument?.defaultView;
  return [...root.querySelectorAll(FOCUSABLE)]
    .filter(el => !el.disabled && el.getClientRects().length > 0 && view?.getComputedStyle(el).visibility !== 'hidden');
};

function installStyle(doc) {
  if (doc.getElementById('lt-a11y-view-style')) return;
  const style = doc.createElement('style');
  style.id = 'lt-a11y-view-style';
  style.textContent = `.lt-a11y-focusable:focus-visible,.lt-a11y-open:focus-visible,#stage:focus-visible{outline:2px solid var(--lt-gold,#ffe6a6);outline-offset:3px}.lt-a11y-sr-only{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important}.lt-a11y-open{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important}.lt-a11y-open:focus-visible{position:static!important;width:auto!important;height:auto!important;margin:0 0 8px!important;padding:6px 12px!important;overflow:visible!important;clip:auto!important;border:1px solid currentColor!important;border-radius:999px!important;background:transparent!important;color:inherit!important;font:inherit!important;cursor:pointer!important}`;
  doc.head.append(style);
}

export function applyViewAccessibility(doc, win = doc?.defaultView) {
  if (!doc?.documentElement || !win || doc.documentElement.dataset.ltA11y === 'on') return;
  doc.documentElement.dataset.ltA11y = 'on';
  installStyle(doc);
  const all = (selector, root = doc) => [...root.querySelectorAll(selector)];

  // 책장: 카드의 접근 가능한 이름은 화면에 보이는 제목·설명에서 그대로 만든다.
  // 표지 단추(.book-cover-open)는 글자가 없어 이름을 aria-label로 둔다.
  const fixShelf = () => all('button[data-book-id]:not(.book-cover-open)').forEach(button => button.removeAttribute('aria-label'));
  fixShelf();
  const shelf = doc.querySelector('#shelfViewport');
  if (shelf) new MutationObserver(fixShelf).observe(shelf, { childList: true, subtree: true });

  // 기억책: 가장자리 페이지 넘김 영역은 포인터 보조 영역이므로 이름을 제거한다.
  all('#prevEdge,#nextEdge').forEach(edge => {
    edge.removeAttribute('aria-label');
    edge.setAttribute('aria-hidden', 'true');
  });

  const decorateBookMoments = () => all('#book [data-moment],#mobilePage [data-moment]').forEach(piece => {
    // A moment card is a reading surface. Keep only its explicit edit/media controls interactive.
    piece.removeAttribute('role');
    if (piece.dataset.ltA11yMoment === '1' || piece.classList.contains('lt-a11y-focusable')) piece.removeAttribute('tabindex');
    piece.classList.remove('lt-a11y-focusable');
    piece.querySelectorAll('.lt-a11y-open').forEach(button => button.remove());
    piece.dataset.ltA11yMoment = '1';
  });
  decorateBookMoments();
  const book = doc.querySelector('#book');
  if (book) new MutationObserver(decorateBookMoments).observe(book, { childList: true, subtree: true });
  // 책의 돋보기·모바일 돋보기는 확대용 복제본이다. 포커스·낭독 대상에서 빼 중복 탭 정지와
  // 복제본 안의 중첩 버튼 오탐을 막는다.
  for (const lens of all('#lens,#mobileInspect')) lens.setAttribute('inert', '');

  // 기억 보드: 네이티브 select의 이름을 제공한다.
  const media = doc.querySelector('#mediaFilter');
  const keyword = doc.querySelector('#keywordFilter');
  if (media) media.setAttribute('aria-label', filterLabel('media'));
  if (keyword) keyword.setAttribute('aria-label', filterLabel('keyword'));

  const decorateCards = () => all('#cardLayer article.card').forEach(card => {
    if (card.dataset.ltA11yCard === '1') return;
    card.dataset.ltA11yCard = '1';
    card.tabIndex = 0;
    card.classList.add('lt-a11y-focusable');
    card.addEventListener('keydown', event => {
      if (event.target !== card || !['Enter', ' ', 'Spacebar'].includes(event.key)) return;
      event.preventDefault();
      const id = card.dataset.id;
      if (typeof win.selectMoment === 'function') win.selectMoment(id, true, card);
      else card.click();
    });
  });
  decorateCards();
  const cardLayer = doc.querySelector('#cardLayer');
  if (cardLayer) new MutationObserver(decorateCards).observe(cardLayer, { childList: true });

  // 관계 지도: canvas 노드를 화살표 키로 이동하고 이름을 라이브 영역으로 읽는다.
  const canvas = doc.querySelector('#stage[aria-label]');
  if (canvas && win.__lt) {
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', t('map.canvasAria', '순간 관계 지도 전체 보기. 방향키로 순간을 옮기고 Enter로 엽니다.'));
    let status = doc.getElementById('lt-a11y-node-status');
    if (!status) {
      status = doc.createElement('p');
      status.id = 'lt-a11y-node-status';
      status.className = 'lt-a11y-sr-only';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      doc.body.append(status);
    }
    canvas.setAttribute('aria-describedby', status.id);
    let index = -1;
    const nodes = () => (win.__lt.nodes || []).filter(node => node?.kind === 'moment');
    const announce = node => {
      if (!node) return;
      status.textContent = `${node.title}. ${node.emotion ? t(node.emotion) : node.emotion} · ${node.date}. ${index + 1}/${nodes().length}`;
    };
    canvas.addEventListener('keydown', event => {
      const list = nodes();
      if (!list.length || !['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Spacebar'].includes(event.key)) return;
      // 먼저 온 핸들러(지도 입력·잇기)가 이미 맡은 Enter/공백은 상세 판을 또 열지 않는다.
      if ((event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') && event.defaultPrevented) return;
      event.preventDefault();
      if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
        if (list[index]) win.__lt.selectMoment?.(list[index], true);
        return;
      }
      index = nodeStep(index, list.length, event.key);
      const node = list[index];
      win.__lt.state.hover = node;
      announce(node);
    });
  }

  // 대화상자: 열릴 때 첫 조작 요소로, Tab은 내부에서 순환하고 닫히면 연 곳으로 돌아간다.
  const traps = [];
  // 셸이 떠 있는 ＋ 단추를 숨길 수 있도록, 대화창(DIALOGS)이나 순간 판(LAYER_ONLY)이 하나라도 열려 있는 상태를 문서에 적고 알린다(#1816·#1817).
  let layerPublished = null;
  function publishLayerState() {
    const open = traps.length > 0 || LAYER_ONLY.some(sel => doc.querySelector(sel));
    if (open === layerPublished) return;
    layerPublished = open;
    const root = doc.documentElement;
    if (root?.dataset) {
      if (open) root.dataset.ltLayerOpen = '1';
      else delete root.dataset.ltLayerOpen;
    }
    if (typeof doc.dispatchEvent === 'function') doc.dispatchEvent(new Event('lt:layer-state'));
  }
  const screen = doc.documentElement.dataset.v41Screen;
  const fullSelector = FULL_DIALOGS[screen];
  const isFull = el => Boolean(fullSelector && el.matches(fullSelector));
  const openerHints = new WeakMap();
  const covered = new Set();
  let pendingReturn = null;
  const top = () => traps.findLast(entry => isFull(entry.el)) || traps.at(-1);
  const currentHistory = () => screen === 'book' ? win.history.state?.ltBookOverlay : win.history.state?.lt56Overlay;
  const historyKey = el => el.id || 'lightbox';

  function syncBackground(root) {
    const next = new Set();
    for (let el = root; el && el !== doc.body; el = el.parentElement) {
      for (const sibling of el.parentElement?.children || []) {
        if (sibling !== el && !sibling.matches('script,style,link,template,' + PUBLIC_LIST)) next.add(sibling);
      }
    }
    for (const el of covered) if (!next.has(el)) {
      el.inert = false;
      covered.delete(el);
    }
    for (const el of next) if (!el.inert) {
      el.inert = true;
      covered.add(el);
    }
  }

  const available = el => el?.isConnected && el.getClientRects().length &&
    !el.closest('[inert]') && win.getComputedStyle(el).visibility !== 'hidden';

  function restoreFullFocus() {
    if (!pendingReturn || currentHistory() === historyKey(pendingReturn.el)) return;
    const { opener } = pendingReturn;
    const target = opener?.id ? doc.getElementById(opener.id) : opener;
    const menu = target?.closest('.lt-toolbar-menu');
    const destination = menu?.hidden ? menu.closest('.lt-screen-toolbar')?.querySelector('.lt-toolbar-more') : target;
    const current = top();
    if (current && !current.el.contains(destination)) return;
    const active = doc.activeElement;
    if (active && active !== doc.body && active !== doc.documentElement && available(active)) {
      pendingReturn = null;
      return;
    }
    if (!available(destination)) return;
    destination.focus({ preventScroll: true });
    if (doc.activeElement === destination) pendingReturn = null;
  }

  function forgetDialog(at) {
    const entry = traps[at];
    if (entry === top() && isFull(entry.el) && entry.opener) pendingReturn = entry;
    traps.splice(at, 1);
    return entry;
  }

  const tabHandler = event => {
    // #1865: the public tree list is a native modal dialog; the browser keeps Tab inside it.
    if (event.key !== 'Tab' || !traps.length || doc.querySelector(PUBLIC_LIST + '[open]')) return;
    const current = top();
    const list = focusables(current.el);
    if (!list.length) { event.preventDefault(); return; }
    const at = list.indexOf(doc.activeElement);
    if (event.shiftKey && at <= 0) { event.preventDefault(); list[list.length - 1].focus(); }
    else if (!event.shiftKey && (at < 0 || at === list.length - 1)) { event.preventDefault(); list[0].focus(); }
  };
  doc.addEventListener('keydown', tabHandler, true);
  // #2985: 전체 덮개가 비동기로 내용을 바꾸는 사이 초점이 밖으로 밀리면 덮개 안으로 다시 데려온다.
  if (fullSelector) {
    doc.addEventListener('focusin', event => {
      const current = top();
      if (!current || !isFull(current.el) || current.el.contains(event.target)) return;
      const list = focusables(current.el);
      (list[0] || current.el).focus?.({ preventScroll: true });
    }, true);
  }
  // 2026-11-08 #202 후속: 상세 패널은 Esc로도 닫는다. 닫기는 화면의 기존 닫기 버튼과 같은 경로를 타서
  // updateDialogs가 연 곳으로 포커스를 되돌리게 한다. 위에 다른 대화상자가 있으면 건드리지 않는다.
  // #428: 트리 제목 메뉴(tree-title.mjs)가 열려 있으면 그쪽이 맨 위 겹이다 — 등록 순서에 의존하지 않고
  // 여기서 명시적으로 양보한다(메뉴의 캡처 Esc가 preventDefault한 뒤에 이 위임이 돌아도 무해하다).
  doc.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const menu = doc.getElementById('treeMenuPanel');
    if (menu && !menu.hidden) return;
    const current = top();
    if (!current || current.el.id !== 'detail') return;
    const close = current.el.querySelector('.close');
    if (!close) return;
    event.preventDefault();
    close.click();
  }, true);
  const updateDialogs = () => {
    // 동적 크게 보기 노드는 닫을 때 DOM에서 사라지므로 기록도 즉시 걷는다.
    for (let i = traps.length - 1; i >= 0; i--) {
      if (!traps[i].el.isConnected) forgetDialog(i);
    }
    for (const [selector, mode] of DIALOGS) {
      const el = doc.querySelector(selector);
      if (!el) continue;
      const open = isOpen(el, mode);
      // 닫힌 겹은 초점 대상에서 뺀다. 이 화면의 겹 몇몇은 display:none 대신 transform·opacity로
      // 치워 둔다(보드·책의 #detail, 책의 #archivePanel) — 닫혀도 눈에 보이지 않을 뿐
      // 탭이 들어와 초점이 보이지 않는 단추에 남는다. inert는 그리기·본문 동작에 영향이 없다.
      if (open && !covered.has(el)) el.removeAttribute('inert');
      else if (!el.hasAttribute('inert')) el.setAttribute('inert', '');
      const at = traps.findIndex(item => item.el === el);
      if (open && at < 0) {
        // 화면이 뜰 때 저절로 열린 겹(보드 첫 순간 상세)은 연 곳이 없다 — body를 연 곳으로 기록하지 않는다.
        const active = doc.activeElement;
        const candidate = openerHints.get(el) || active;
        const opener = candidate && candidate !== doc.body && candidate !== doc.documentElement && (!isFull(el) || !el.contains(candidate)) ? candidate : null;
        openerHints.delete(el);
        const entry = { el, opener };
        traps.push(entry);
        if (isFull(el)) pendingReturn = null;
        if (el.getAttribute('role') === 'dialog' && !el.hasAttribute('aria-modal')) el.setAttribute('aria-modal', 'true');
        // #460: 초점만 옮기고 화면은 굴리지 않는다(preventScroll). 상세 창이 옆에서 미끄러져 들어오는 동안
        // 초점을 주면 크로미움이 그 자리를 보이려고 .app(overflow:hidden)을 288px 밀어 보드 오른쪽이 비었다.
        setTimeout(() => {
          if (top() !== entry) return;
          if (fullSelector && !isFull(el) && (el.contains(doc.activeElement) || el.contains(pendingReturn?.opener || null))) return;
          const preferred = el.querySelector('[data-lt-initial-focus]');
          if (preferred) preferred.focus?.({ preventScroll: true });
          else (focusables(el)[0] || el).focus?.({ preventScroll: true });
        }, 0);
      } else if (!open && at >= 0) {
        const entry = forgetDialog(at);
        if (isFull(el)) continue;
        // 아래에 다른 겹이 남아 있어도 닫힌 겹을 연 곳으로 돌려준다(#1712 — 책의 상세 판 위 크게 보기).
        // 연 곳은 남은 겹 안에 있으므로 겹 밖으로 초점이 새지 않는다.
        const stacked = traps.length ? focusReturnTarget(entry.opener, null) : null;
        if (stacked) setTimeout(() => stacked.focus?.({ preventScroll: true }), 0);
        if (!traps.length) {
          // 연 곳으로 돌아간다. 연 곳이 없었으면(저절로 열린 겹) 지금 고른 순간 카드로 돌려
          // 키보드가 닫힌 겹 안이나 빈 몸통에 남지 않게 한다.
          const fallback = doc.querySelector('#cardLayer article.card.selected');
          const active = doc.activeElement;
          const target = screen === 'board' && el.id === 'detail'
            ? focusReturnTarget(active?.closest('.lt-moment-picker') ? active : fallback, entry.opener)
            : focusReturnTarget(entry.opener, fallback);
          if (target) setTimeout(() => target.focus?.({ preventScroll: true }), 0);
          // #923: 회원 화면이 뜬 직후 카드가 다시 그려지면(요소 교체) 방금 초점 준 카드가 떨어져 나가
          // 초점이 몸통으로 빠진다 — 초점 대상을 요소가 아니라 순간 id로 기억했다가, 카드 층이 다시
          // 그려질 때 같은 id의 카드를 다시 찾아 초점을 돌려준다(짧은 시간 동안만 지켜본다).
          const returnId = target?.closest('article.card[data-id]')?.dataset?.id;
          if (returnId) watchCardReturn(doc, returnId);
        }
      }
    }
    publishLayerState();
    if (fullSelector) {
      const current = top()?.el;
      syncBackground(current && isFull(current) ? current : null);
      restoreFullFocus();
    }
  };
  if (fullSelector) {
    doc.addEventListener('lt:view-overlay-opening', event => {
      const { overlay, opener } = event.detail;
      openerHints.set(overlay, opener);
    });
    win.addEventListener('popstate', () => queueMicrotask(restoreFullFocus));
  }
  updateDialogs();
  // 미디어 크게 보기는 새 div를 붙였다가 삭제한다. 전체 subtree 관측 대신 기존 열기·닫기 이벤트를 쓴다.
  doc.addEventListener('lt-media-lightbox-open', event => {
    const overlay = doc.querySelector('.lt-lightbox');
    if (fullSelector && overlay && event.detail?.opener) openerHints.set(overlay, event.detail.opener);
    updateDialogs();
  });
  doc.addEventListener('lt-media-lightbox-close', event => {
    if (fullSelector) event.preventDefault();
    updateDialogs();
  });
  new MutationObserver(updateDialogs).observe(doc.body, { subtree: true, childList: Boolean(fullSelector), attributes: true, attributeFilter: ['class', 'hidden', 'inert', 'aria-hidden'] });
}
