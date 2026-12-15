// 화면 전체 텍스트나 저장소 목록을 읽지 않는다. 화면이 그린 카드와 제목 칸만 확인한다.
import { createCommunityApi } from '../community-api.mjs';
import { displayTreeTitle } from '../tree-name.mjs';
import { screenOf } from './assist-features.mjs';
import { menuLabels, privateCard } from './screen-context.mjs';

export async function publicShares(signal) {
  // 공개에서 내 전용으로 바뀔 수 있어 공감 줄의 캐시 대신 질문마다 현재 공개 목록을 확인한다.
  const limit = AbortSignal.any([signal, AbortSignal.timeout(5000)]);
  const api = createCommunityApi({ fetchImpl: (url, init) => fetch(url, { ...init, signal: limit, cache: 'no-store' }) });
  // 지도 방문은 링크만으로도 가능하다. 공감 통계 읽기는 지금 공개 중인 트리만 허용한다.
  const current = globalThis.LT41;
  if (current?.source === 'share') {
    const id = current.tree?.id;
    if (typeof id !== 'string' || !/^[\w-]{20,64}$/.test(id)) return null;
    const answer = await api.socialStats(id);
    return answer.ok && answer.stats ? new Map([[id, id]]) : new Map();
  }
  const result = await api.myPublicTrees();
  if (!result?.ok || !Array.isArray(result.trees)) return null;
  return new Map(result.trees.map(row => [row.treeId, row.shareId]));
}

const all = (base, selector) => [...base.querySelectorAll(selector)];
function visible(node) {
  if (!node?.isConnected || node.closest('[hidden], [inert]')) return false;
  if (node.checkVisibility && !node.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
  const win = node.ownerDocument.defaultView;
  const rect = node.getBoundingClientRect();
  let left = Math.max(rect.left, 0), right = Math.min(rect.right, win.innerWidth);
  let top = Math.max(rect.top, 0), bottom = Math.min(rect.bottom, win.innerHeight);
  // 서재의 옆 칸, 가려진 쪽, 내부 스크롤 아래에 미리 그린 카드는 화면 안에 있지 않다.
  for (let p = node.parentElement; p; p = p.parentElement) {
    const css = win.getComputedStyle(p);
    if (css.overflowX === 'visible' && css.overflowY === 'visible') continue;
    const clip = p.getBoundingClientRect();
    if (css.overflowX !== 'visible') {
      left = Math.max(left, clip.left);
      right = Math.min(right, clip.right);
    }
    if (css.overflowY !== 'visible') {
      top = Math.max(top, clip.top);
      bottom = Math.min(bottom, clip.bottom);
    }
  }
  if (win.frameElement) {
    const panel = win.parent.document.querySelector('#assist-panel[data-mode="half"]:not([hidden])');
    if (panel) bottom = Math.min(bottom, panel.getBoundingClientRect().top - win.frameElement.getBoundingClientRect().top);
  }
  return right > left && bottom > top;
}
const text = node => visible(node) ? node.textContent.trim() : '';
const labels = (root, selector) => all(root, selector).map(text).filter(Boolean).map(s => s.replace(/^#/, ''));

function explore(panel) {
  const state = panel.assistView?.();
  if (!state) return null;
  if (state.view === 'moments') return panel.querySelector('#community-moments-panel')?.assistView?.(visible);
  const cards = [];
  for (const el of all(panel, '#community-list .community-card[data-share-id]')) {
    if (!visible(el)) continue;
    const count = el.querySelector('.community-cover-badge.community-count, .community-cover-badge.community-ai');
    cards.push({ type: 'tree', shareId: el.dataset.shareId, title: text(el.querySelector('.community-card-title')),
      tags: labels(el, '.community-card-emotion'), count: visible(count) ? el.assistCount : undefined });
  }
  return { screen: 'explore', ...state, cards };
}

function ownerRef(ctx, id) {
  return ctx.source === 'share' ? { shareId: id } : ctx.owned ? { treeId: id } : {};
}

function shelf(doc, ctx) {
  const rail = doc.getElementById('shelfRail');
  if (!rail?.childElementCount) return null;
  const view = doc.getElementById('shelfViewport')?.dataset;
  const filter = doc.querySelector('[data-filter][aria-checked="true"]')?.dataset.filter;
  const cards = [];
  for (const el of all(rail, '.book-card[data-book-index]')) {
    if (!visible(el)) continue;
    const id = el.querySelector('[data-book-id]')?.dataset.bookId;
    // 반쪽 판이 제목 줄을 덮어도 표지가 보이는 책은 그 카드의 제목만 쓴다.
    const title = text(el.querySelector('.book-card-meta-title')) ||
      (visible(el.querySelector('.book-cover-open')) ? el.querySelector('.book-card-meta-title')?.textContent.trim() : '');
    const meta = text(el.querySelector('.book-card-meta-date'));
    if (!id || !title) continue;
    cards.push({ type: 'tree', ...ownerRef(ctx, id), title, selected: id === view?.selectedBook,
      count: meta ? Number(meta.match(/\d+/)?.[0]) : undefined });
  }
  return { screen: 'shelf', cards, needsShares: ctx.owned, tab: view?.shelfView, selection: view?.selectedBook,
    filters: filter ? [filter] : [], filterKey: doc.getElementById('searchInput')?.value };
}

function momentCard(ctx, treeId, id, title, selected, tags = []) {
  const m = ctx.momentOf(treeId, id);
  // 이름 대신 메모·사이트 이름을 그리는 화면도 있다. 공개 제목인 경우에만 뽑는다.
  if (!title || !m || ![m.title, m.mediaMetadata?.title].some(value => value?.trim() === title)) return null;
  return { type: 'moment', ...ownerRef(ctx, treeId), momentId: id, title, selected, tags };
}

function home(doc, ctx) {
  const orbit = doc.getElementById('orbit')?.shadowRoot;
  if (!orbit) return null;
  const detail = orbit.querySelector('#mediaViewerHome.open');
  if (detail) {
    const { treeId, momentId } = detail.dataset;
    const card = momentCard(ctx, treeId, momentId, text(detail.querySelector('#mediaTitleHome')), true);
    return { screen: 'moment', selection: [treeId, momentId], cards: card ? [card] : [] };
  }
  const buttons = all(orbit, '.center .actions button[data-do]');
  if (!buttons.length) return null;
  const cards = buttons.filter(visible).map(el => ({ type: 'entry', code: el.dataset.do, title: text(el) }));
  return { screen: 'home', cards };
}

// 문패는 셸에, 지도 글자와 캔버스 이름표는 프레임 안에 있다. 판과 겹치는지 셸 좌표로 비교한다.
function mapVisibility(win) {
  const frame = win.frameElement;
  const box = frame.getBoundingClientRect(), css = win.parent.getComputedStyle(frame);
  const dx = box.left + frame.clientLeft + parseFloat(css.paddingLeft);
  const dy = box.top + frame.clientTop + parseFloat(css.paddingTop);
  const panel = win.parent.document.getElementById('assist-panel');
  const cover = visible(panel) ? panel.getBoundingClientRect() : null;
  const { offsetLeft = 0, offsetTop = 0, width = win.parent.innerWidth, height = win.parent.innerHeight } = win.parent.visualViewport ?? {};
  function clear(left, top, right, bottom, framed = true) {
    const x = framed ? dx : 0, y = framed ? dy : 0;
    if (Math.min(right + x, offsetLeft + width) <= Math.max(left + x, offsetLeft) ||
        Math.min(bottom + y, offsetTop + height) <= Math.max(top + y, offsetTop)) return false;
    return !cover || right + x <= cover.left || left + x >= cover.right || bottom + y <= cover.top || top + y >= cover.bottom;
  }
  function shown(node) {
    if (!visible(node)) return false;
    const framed = node.ownerDocument === win.document;
    if (!framed && (node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight)) return false;
    const { left, top, right, bottom } = node.getBoundingClientRect();
    return clear(left, top, right, bottom, framed);
  }
  return { clear, shown, read: node => shown(node) ? node.innerText.trim() : '' };
}

// #2567: 점 목록은 읽지 않는다. 범례·묶음 단추와 캔버스에서 실제로 그린 이름표만 본다.
function mapCards(win, ctx) {
  const { document: doc, __lt: map, LTDEMO: data } = win;
  const canvas = doc.getElementById('stage');
  if (!map?.labels || !visible(canvas) || data.treeId !== ctx.treeId) return null;
  const tree = ctx.treeOf(ctx.treeId);
  if (!tree || privateCard(tree) || data.example) return { screen: 'map', cards: [] };
  const { view, mode, cluster, selected } = map.state;
  const picked = mode === 'CLUSTER_PATH_OVERVIEW' ? cluster?.id : null;
  const ref = ownerRef(ctx, ctx.treeId);
  const cards = [];
  const shot = { screen: 'map', cards, needsShares: true, selection: [picked, selected?.id], tab: view, filterKey: mode };
  const { clear, shown, read } = mapVisibility(win);
  const caption = ctx.source === 'share' ? win.parent.document.getElementById('lt-visitor-caption') : null;
  const title = read(doc.querySelector('.lt-toolbar-tree-name')) || read(caption?.querySelector('.lt-plate-name')) ||
    read(caption?.querySelector(':scope:not(.lt-visit-plate) > span:first-child')).match(/'(.+)'/)?.[1];
  // 비공개 순간의 태그도 묶음 이름을 만들 수 있다. 원본과 화면 중 어느 쪽에 남아 있어도 집계는 빼 둔다.
  const mixed = tree.moments?.some(privateCard) || data.moments.some(privateCard);
  if (title && tree.title && [tree.title, displayTreeTitle(tree.title)].includes(title)) {
    const counts = [caption?.querySelector('.lt-plate-details small'), doc.querySelector('.lt-toolbar-meta'), doc.getElementById('connection-tool')];
    const counted = !mixed && counts.some(el => read(el).match(/(?:순간\s+|^)(\d+)(?=개| moments?\b| ·)/)?.[1] === String(data.moments.length));
    cards.push({ type: 'tree', ...ref, title, count: counted ? data.moments.length : undefined,
      selected: !picked && !selected && shown(doc.querySelector('.lt-toolbar-tree-choice[aria-pressed="true"]')) });
  }
  if (mixed) return shot;
  const groups = view === 'network' ? map.CLUSTERS : view === 'tag' ? map.TAG_CLUSTERS : [];
  const rows = all(doc, '.legend-row');
  const chips = new Map(all(doc, '#mobileRibbon button[data-i]').map(b => [Number(b.dataset.i), b]));
  const labels = new Map();
  for (const { id, text, rect } of map.labels()) {
    if (!rect || rect.l < 0 || rect.t < 0 || rect.r > win.innerWidth || rect.b > win.innerHeight) continue;
    if (!clear(rect.l, rect.t, rect.r, rect.b)) continue;
    if (doc.elementFromPoint((rect.l + rect.r) / 2, (rect.t + rect.b) / 2) === canvas) labels.set(id, text);
  }
  for (const group of groups) {
    if (group.shelf) continue;
    const row = read(rows[group.index]).replace(/^\d+\s+/, '');
    const chip = read(chips.get(group.index)).replace(/^\d+묶음\s*·\s*/, '');
    const counted = [row, chip].includes(`${group.name} · ${group.count}개`);
    if (!counted && row !== group.name && chip !== group.name && labels.get(group.id) !== group.name) continue;
    cards.push({ type: 'section', ...ref, group: group.id, title: group.name,
      count: counted ? group.count : undefined, selected: group.id === picked });
  }
  return shot;
}

const layouts = {
  tree: ['[data-kind="moment"][data-id]', '.ts-title', '#treeDetail:not([hidden])', '#treeDetailTitle'],
  board: ['.card[data-id]', '.cardTitle', '#detail.open', '#dTitle'],
  book: ['.page .moment[data-moment], .mobile-page .moment[data-moment]', '.moment-title-button, .moment-title h3, h2', '#detailSide:not([hidden]), .page-detail', '#detailTitle']
};

function openedTree(doc, ctx, screen) {
  const win = doc.defaultView;
  if (!win.LTDEMO || !ctx.treeId) return null;
  if (screen === 'map') return mapCards(win, ctx);
  const [cardSelector, titleSelector, detailSelector, heading] = layouts[screen];
  const picked = doc.querySelector('.card.selected[data-id], [data-kind="moment"].is-pick')?.dataset.id
    || doc.querySelector('.detail-open[data-moment]')?.dataset.moment || win.__lt?.state?.selected?.id || win.LTDEMO.get?.();
  const detail = doc.querySelector(detailSelector);
  if (visible(detail) && picked) {
    const title = text(doc.querySelector(heading));
    const tags = labels(detail, '.ts-tag, .chip, .detailTag, [data-tag]');
    const card = momentCard(ctx, ctx.treeId, picked, title, true, tags);
    return { screen: 'moment', selection: picked, cards: card ? [card] : [] };
  }
  const cards = [];
  if (screen === 'tree') {
    const tree = ctx.treeOf(ctx.treeId);
    const title = text(doc.querySelector('.lt-toolbar-tree-name')) || text(doc.querySelector('.lt-toolbar-title'))
      || text(win.parent.document.querySelector('#lt-visitor-caption > span'));
    if (title && tree?.title && [tree.title, displayTreeTitle(tree.title)].includes(title)) {
      cards.push({ type: 'tree', ...ownerRef(ctx, ctx.treeId), title });
    }
  }
  for (const node of all(doc, cardSelector)) {
    if (!visible(node) || node.closest('[aria-hidden="true"], .flip-sheet, .filteredOut')) continue;
    const id = node.dataset.id || node.dataset.moment;
    const card = momentCard(ctx, ctx.treeId, id, text(node.querySelector(titleSelector)), id === picked, labels(node, '.chip, .ts-tag, [data-tag]'));
    if (card) cards.push(card);
  }
  const filterKey = all(doc, '[data-filter][aria-pressed="true"], [data-filter][aria-checked="true"]').map(el => el.dataset.filter);
  if (screen === 'board') filterKey.push(doc.getElementById('mediaFilter')?.value, doc.getElementById('keywordFilter')?.value);
  return { screen, cards, selection: picked, filterKey };
}

export function readScreen(ctx, item, doc, t) {
  const section = doc.querySelector('#account-settings[open] [role=tab][aria-selected="true"]')?.id.replace(/^settings-tab-/, '') || item?.section;
  if (section && Object.hasOwn(menuLabels.section, section)) {
    return { screen: 'settings', tab: section, cards: [{ type: 'section', code: section, title: t(menuLabels.section[section]), selected: true }] };
  }
  if (['quickadd', 'translate'].includes(item?.type) || item?.id === 'bookmark-import') return null;
  const panel = doc.getElementById('community-panel');
  if (panel?.open) return explore(panel);
  if (doc.body.classList.contains('community-screen')) return null;
  const frame = doc.getElementById('view');
  const inner = frame?.contentDocument;
  if (!inner || !visible(frame) || inner.readyState === 'loading') return null;
  const screen = ctx.current === 'home.html' ? 'home' : screenOf(ctx.current);
  if (screen === 'home') return home(inner, ctx);
  // 배포판의 확장자 없는 주소도 받아들이되, 교체 중인 다른 프레임은 읽지 않는다.
  const file = inner.location.pathname.split('/').at(-1);
  if (!file || file.replace(/\.html$/, '') !== ctx.current.replace(/\.html$/, '')) return null;
  // 부속 화면은 전용 선언만 보낸다. 그래프 점, 여정의 입력과 저장 결과는 보내지 않는다.
  if (ctx.toolExecutionEnabled && ['track60-graph.html', 'first-journey.html'].includes(ctx.current)) {
    return { screen: ctx.current === 'first-journey.html' ? 'home' : 'map', cards: [], auxiliary: ctx.current };
  }
  if (screen === 'shelf') return shelf(inner, ctx);
  return screen === 'map' || Object.hasOwn(layouts, screen) ? openedTree(inner, ctx, screen) : null;
}
