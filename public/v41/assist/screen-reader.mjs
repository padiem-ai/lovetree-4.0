// 화면 전체 텍스트나 저장소 목록을 읽지 않는다. 화면이 그린 카드와 제목 칸만 확인한다.
import { createCommunityApi } from '../community-api.mjs';
import { parseTag } from '../tags.mjs';
import { screenState } from '../assist-entry.mjs';
import { displayTreeTitle } from '../tree-name.mjs';
import { titleView } from '../book-usability.mjs';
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
  const result = await api.assistPublicTrees();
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
  // #2794: 390 반 화면 판은 화면 아래를 덮기만 할 뿐 화면 자체를 바꾸지 않는다.
  // 판 위로 보이는 부분만 읽으면 휴대폰에서 트리·책·보드·순간 자세히의 문맥이 비어 버린다 — 화면이 그린 그대로 읽는다.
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
  // 공개 제목인 경우에만 뽑는다. 비공개 순간은 자동 문맥에서 뺀다.
  if (!title || !m || privateCard(m) || ![m.title, m.mediaMetadata?.title].some(value => value?.trim() === title)) return null;
  return { type: 'moment', ...ownerRef(ctx, treeId), momentId: id, title, selected, tags };
}

// #2902: 트리 화면은 접힌 가지(+N개 묶음)와 화면에 태그를 그리지 않는 카드 때문에 DOM만 읽으면
// 공개 순간과 태그가 빠진다. 트리의 공개 순간 전체를 제목·태그·수와 함께 읽는다(비공개 순간·트리는 뺀다).
export function treeScreenCards(tree, ctx, picked = '') {
  if (!tree || privateCard(tree)) return [];
  const name = String(tree.title || tree.subject || '').trim();
  const title = displayTreeTitle(name) || name;
  const moments = (Array.isArray(tree.moments) ? tree.moments : [])
    .filter(moment => moment && typeof moment.id === 'string' && moment.id && !privateCard(moment));
  const cards = title ? [{ type: 'tree', ...ownerRef(ctx, tree.id), title, count: moments.length }] : [];
  for (const moment of moments) {
    const raw = typeof moment.title === 'string' ? moment.title.trim() : '';
    const media = typeof moment.mediaMetadata?.title === 'string' ? moment.mediaMetadata.title.trim() : '';
    const shown = titleView({ ...moment, note: moment.note ?? moment.memo }).main;
    const momentTitle = [raw, media].find(value => value && value === shown) || raw || media;
    if (!momentTitle) continue;
    const tags = (Array.isArray(moment.keywords) ? moment.keywords : [])
      .filter(tag => typeof tag === 'string' && tag.trim())
      .map(tag => tag.trim());
    cards.push({ type: 'moment', ...ownerRef(ctx, tree.id), momentId: moment.id, title: momentTitle, selected: moment.id === picked, tags });
  }
  return cards;
}

// #2912: 첫 화면 내 트리 목록 카드 — 이름·순간 수만 고른다(순간 제목·태그·메모는 넘기지 않는다).
export function homeTreeCards(ctx) {
  if (!ctx?.owned || !Array.isArray(ctx.myTrees)) return [];
  const cards = [];
  for (const tree of ctx.myTrees) {
    if (!tree || typeof tree.id !== 'string' || !tree.id) continue;
    const title = String(tree.title || '').trim();
    if (!title) continue;
    cards.push({ type: 'tree', treeId: tree.id, title,
      ...(Number.isSafeInteger(tree.count) && tree.count >= 0 ? { count: tree.count } : {}),
      ...(tree.signals && typeof tree.signals === 'object' ? { signals: tree.signals } : {}) });
  }
  return cards;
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
  // #2912: 첫 화면은 아직 문맥이 거의 없다. 내 트리 목록(이름·순간 수)을 함께 싣되
  // 비공개 트리 내용(순간 제목·태그·메모)은 싣지 않는다. 공개 여부는 buildScreen이 공개 목록과 대조해 붙인다.
  const cards = buttons.filter(visible).map(el => ({ type: 'entry', code: el.dataset.do, title: text(el) }));
  cards.push(...homeTreeCards(ctx));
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

// #2794: 책은 펼침면을 화면 상태에서 읽는다 — 390 한 장 배치에서는 지금 보이는 한 순간만 싣는다.
// #2810: 보이는 순간만 보내되, 트리 전체 순간 수(total)와 지금 자리(view: '첫-끝/전체', 한 장은 'n/전체')를 함께 싣는다.
// #2831: 한 장 보기(390)에서도 실제로 보이는 한 순간만 싣고, 비공개 순간은 items·total에서 뺀다.
function positionView(positions, total) {
  const list = positions.filter(n => Number.isInteger(n) && n > 0).sort((a, b) => a - b);
  if (!list.length || !total) return '';
  const first = list[0], last = list[list.length - 1];
  return (first === last ? String(first) : `${first}-${last}`) + '/' + total;
}

function bookSpread(doc, ctx, picked) {
  const book = doc.defaultView.__TRACK59__;
  const tree = ctx.treeOf?.(ctx.treeId);
  if (tree && privateCard(tree)) return { cards: [], total: 0 };
  const spread = book?.currentSpread?.();
  const state = book?.getState?.() || {};
  const playback = (typeof book?.playbackMoments === 'function' ? book.playbackMoments() : [])
    .filter(m => m && typeof m.id === 'string' && !privateCard(m));
  const fallback = (Array.isArray(tree?.moments) ? tree.moments : []).filter(m => m && !privateCard(m));
  const bookMoments = playback.length ? playback : fallback;
  const total = bookMoments.length;
  let moments = [];
  if (state.view === 'single') {
    const id = (Array.isArray(state.pageIds) ? state.pageIds[state.page] : '') || book?.momentAtPos?.(state.page)?.id || '';
    const hit = bookMoments.find(m => m.id === id) || [spread?.left, spread?.right].find(m => m?.id === id);
    if (hit && !privateCard(hit)) moments = [bookMoments.find(m => m.id === hit.id) || hit];
  } else {
    moments = [spread?.left, spread?.right]
      .filter(m => m && typeof m.id === 'string' && m.id && !privateCard(m))
      .map(m => bookMoments.find(item => item.id === m.id) || m)
      .filter(m => !privateCard(m));
  }
  if (!moments.length) return { cards: [], total: total > 0 ? total : undefined };
  const nodes = all(doc, layouts.book[0]);
  const cards = moments.map(m => {
    const node = nodes.find(el => el.dataset?.moment === m.id && el.getClientRects().length);
    // 한 쪽 배치라 짝이 되는 면이 그려지지 않았으면 그 순간의 꼬리표에서 같은 값을 읽는다(그린 쪽은 표시된 꼬리표).
    const tags = node ? labels(node, '.chip, .ts-tag, [data-tag]')
      : (Array.isArray(m.keywords) ? m.keywords.map(raw => parseTag(raw)?.value).filter(Boolean) : []);
    const title = node ? text(node.querySelector(layouts.book[1])) : String(m.title || '').trim();
    return momentCard(ctx, ctx.treeId, m.id, title || String(m.title || '').trim(), m.id === picked, tags);
  }).filter(Boolean);
  const positions = moments.map(m => bookMoments.findIndex(item => item?.id === m.id) + 1).filter(n => n > 0);
  const view = positionView(positions, total);
  return { cards, total: total > 0 ? total : undefined, view: view || undefined };
}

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
  const tree = screen === 'tree' || screen === 'board' || screen === 'book' ? ctx.treeOf?.(ctx.treeId) : null;
  const privateTree = !!tree && privateCard(tree);
  const spread = screen === 'book' ? bookSpread(doc, ctx, picked) : null;
  if (screen === 'tree') cards.push(...treeScreenCards(tree, ctx, picked));
  else if (spread) cards.push(...spread.cards);
  else if (!privateTree || screen !== 'board') for (const node of all(doc, cardSelector)) {
    if (!visible(node) || node.closest('[aria-hidden="true"], .flip-sheet, .filteredOut')) continue;
    const id = node.dataset.id || node.dataset.moment;
    const card = momentCard(ctx, ctx.treeId, id, text(node.querySelector(titleSelector)), id === picked, labels(node, '.chip, .ts-tag, [data-tag]'));
    if (card) cards.push(card);
  }
  const filterKey = all(doc, '[data-filter][aria-pressed="true"], [data-filter][aria-checked="true"]').map(el => el.dataset.filter);
  if (screen === 'board') filterKey.push(doc.getElementById('mediaFilter')?.value, doc.getElementById('keywordFilter')?.value);
  let total = spread?.total, view = spread?.view;
  // #2831: 보드는 보이는 카드만 items로 두고, 트리 전체 공개 순간 수와 지금 보이는 자리 범위를 함께 싣는다.
  if (screen === 'board') {
    const allMoments = Array.isArray(tree?.moments) ? tree.moments : (Array.isArray(win.LTDEMO.moments) ? win.LTDEMO.moments : []);
    const publicMoments = privateTree ? [] : allMoments.filter(m => m && !privateCard(m));
    total = publicMoments.length;
    const positions = cards.map(c => publicMoments.findIndex(m => String(m.id) === String(c.momentId)) + 1).filter(n => n > 0);
    view = positionView(positions, total) || undefined;
  }
  return { screen, cards, selection: picked, filterKey,
    ...(Number.isSafeInteger(total) ? { total } : {}), ...(view ? { view } : {}) };
}

const clipLine = (value, limit) => Array.from(String(value ?? '').replace(/[\u0000-\u001f\u007f]/gu, ' ').trim()).slice(0, limit).join('');
const videoLink = (value) => {
  const text = String(value ?? '').trim();
  return /^https?:\/\/[^\s]{4,300}$/i.test(text) ? text : '';
};
function secondsOf(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  if (/^\d+(?:\.\d+)?$/.test(text)) return Math.floor(Number(text));
  const parts = text.split(':');
  if (parts.length > 3 || parts.some(part => !/^\d{1,2}$/.test(part))) return null;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

// #2794: 순간 추가 창 — 화면 DOM이 아니라 창의 상태값(탭·주소·제목·메모·시작·길이·이어짐·담을 곳)을 읽는다.
function quickaddShot(ctx, item, t) {
  const state = screenState('quickadd');
  if (!state || state.open === false) return null;
  const none = t('assist.quickadd.none');
  const tab = ['easy', 'find', 'detailed'].includes(state.tab) ? state.tab : '';
  const url = videoLink(state.url);
  const title = clipLine(state.title, 200);
  const memo = clipLine(state.memo, 500);
  const start = secondsOf(state.startSeconds);
  const end = secondsOf(state.endSeconds);
  const length = start !== null && end !== null && end > start ? end - start : null;
  const tree = state.treeId ? ctx.treeOf?.(state.treeId) : null;
  const cards = [];
  if (tree) {
    const name = displayTreeTitle(String(tree.title || tree.subject || '').trim());
    if (name) cards.push({ type: 'tree', treeId: tree.id, title: name, selected: true });
  }
  // 이어짐: 지금 트리에 이미 있는 앞 순간 뒤에 담기로 했으면 그 순간을 별칭으로 잇는다.
  const parent = tree && state.parentId ? ctx.momentOf?.(tree.id, state.parentId) : null;
  if (parent?.title) cards.push({ type: 'moment', treeId: tree.id, momentId: parent.id, title: parent.title, selected: false });
  const text = t('assist.quickadd.draft', {
    url: url || none, title: title || none, memo: memo || none,
    start: start === null ? none : t('assist.quickadd.seconds', { sec: start }),
    length: length === null ? none : t('assist.quickadd.seconds', { sec: length }),
    continued: parent?.title ? parent.title : none
  });
  return { screen: 'quickadd', view: tab, cards, needsShares: cards.length > 0, item: { type: 'quickadd', title: t('assist.entry.quickTitle'), text } };
}

// #2794: 번역 창 — 원문이 어디서 왔는지(순간 제목·트리 제목·댓글)와 그 항목의 별칭을 화면 문맥에 싣는다.
function translateShot(doc, ctx, item, t) {
  if (!item || item.type !== 'translate') return null;
  const kind = ['moment_title', 'tree_title', 'comment'].includes(item.kind) ? item.kind : '';
  const original = String(item.text || '').slice(0, 2000);
  if (!original.trim()) return null;
  const shareId = typeof item.shareId === 'string' && /^[\w-]{20,64}$/.test(item.shareId) ? item.shareId : '';
  const cards = [];
  if (shareId && kind === 'tree_title') cards.push({ type: 'tree', shareId, title: String(item.text || '').trim(), selected: true });
  if (shareId && kind === 'moment_title') cards.push({ type: 'moment', shareId, momentId: String(item.id || ''), title: String(item.text || '').trim(), selected: true });
  if (shareId && kind === 'comment') {
    // 댓글은 그 글이 놓인 공개 항목(재생 중인 순간이나 그 트리)을 찾아 별칭으로만 잇는다.
    const panel = doc.getElementById('community-panel');
    const found = panel?.open ? (explore(panel)?.cards || []).find(card => card.shareId === shareId) : null;
    if (found) cards.push({ ...found, selected: true });
  }
  return { screen: 'translate', view: kind, cards, needsShares: cards.length > 0, item: { type: 'translate', title: t('translation.askTitle'), text: original } };
}

export function readScreen(ctx, item, doc, t) {
  const section = doc.querySelector('#account-settings[open] [role=tab][aria-selected="true"]')?.id.replace(/^settings-tab-/, '') || item?.section;
  if (section && Object.hasOwn(menuLabels.section, section)) {
    return { screen: 'settings', tab: section, cards: [{ type: 'section', code: section, title: t(menuLabels.section[section]), selected: true }] };
  }
  if (item?.type === 'quickadd') return quickaddShot(ctx, item, t);
  if (item?.type === 'translate') return translateShot(doc, ctx, item, t);
  if (item?.id === 'bookmark-import') return null;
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
