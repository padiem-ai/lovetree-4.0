import '../src/styles.css';
import { mountOrbit, ORBIT_EXAMPLE } from '../src/views/orbit.js';
import {viewContext} from './views/contract.js';
import {createScreenRegistry} from './views/registry.js';
import { mountBook } from './views/book.js';
import { mountShelf } from './views/shelf.js';
import { lastRead, remember } from '../src/views/memory.js';
import { EMPTY_STATE, validateState, createTree, addMoment, editMoment, removeMoment, importTrees, MAX_TREES, MAX_LINKS, EMOTIONS, treeLayout, pathTo, stemGroups, linkMoments, unlinkMoments, relatedMoments, localDateOnly } from '../src/domain.js';
import { createSyncController, createWorkspaceApi, mountSync } from './sync.js';
import { authEntry, refreshAuthEntries } from './auth-entry.js';
import { EXAMPLES } from './examples.js';
import { mediaLinkView, describeLinkForField } from '../src/media.js';
import { SERVICE, GO_HOME, GO_TREES, GO_EXAMPLES, READ_BOOK, NEW_TREE, CONTINUE_MOMENT, BOOK_IS_READING } from '../src/terms.js';

const $ = (selector, root = document) => root.querySelector(selector);
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (name, cls = '') => `<svg class="icon ${cls}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${({
  leaf: '<path d="M12 21V9m0 7C3 16 2 8 3 4c7-1 12 4 9 12Zm0-4c0-7 5-10 10-9 0 7-4 10-10 9Z"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  heart: '<path d="m12 20-8-8C-1 5 7 0 12 7c5-7 13-2 8 5Z"/>',
  play: '<path d="m9 5 11 7-11 7Z"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  tree: '<circle cx="5" cy="12" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 12c6 0 5-7 10-7M7 12c6 0 5 7 10 7"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
  edit: '<path d="m14 4 6 6M3 21l5-1L21 7l-5-5L3 15Z"/>',
  link: '<path d="m10 14 4-4M8 16l-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m2 1 2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  check: '<path d="m5 12 4 4L20 5"/>', back: '<path d="m12 4-8 8 8 8M4 12h16"/>',
  external: '<path d="M14 3h7v7m0-7-12 12M10 3H3v18h18v-7"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  flower: '<path d="M12 8C5-2 0 8 8 12c-10 7 0 12 4 4 7 10 12 0 4-4 10-7 0-12-4-4Z"/><circle cx="12" cy="12" r="2"/>'
})[name] || ''}</svg>`;

// View-only preferences live in memory; existing browser storage is not read.
const volatile = new Map();
const storage = { getItem: key => volatile.get(key) ?? null, setItem: (key, value) => volatile.set(key, String(value)) };
const draftStorage = (() => { try { return globalThis.sessionStorage; } catch { return null; } })();
let state = EMPTY_STATE();
let selectedId = null;
let navPath = null;
let branchPicker = null;
let viewMode = 'tree';
let zoom = 1;
let activeTreeId = null;
let toastTimer;
let disposeView = () => {};
const shelfView = {query: '', subject: '', mode: 'shelf', selectedId: null};
const DEMOS = [...EXAMPLES, ORBIT_EXAMPLE];
let opener;
let formDirty = false;
let scrollLocked = false;
let scrollLockY = 0;
let formSubmitting = false;
let dialogOriginHash = '';
let dialogOriginIdx = 0;
let savingNavigation = false;
let focusToken = 0;
let restoringHash = false;
let navCounter = 0;
let currentIdx = 0;
const dialog = $('#moment-dialog');
const linkDialog = $('#link-dialog');

function toast(message, actions = [], onAction = () => {}) {
  const element = $('#toast');
  element.textContent = message;
  for (const action of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button small';
    button.textContent = action.label;
    button.addEventListener('click', () => { element.classList.remove('visible'); void onAction(action.name); });
    element.append(' ', button);
  }
  element.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('visible'), actions.length ? 15000 : 4500);
}
function lockScroll() {
  if (scrollLocked) return;
  scrollLockY = window.scrollY;
  const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
  document.body.style.overflow = 'hidden';
  if (scrollbarWidth > 0) document.body.style.paddingRight = scrollbarWidth + 'px';
  scrollLocked = true;
}
function unlockScroll() {
  if (!scrollLocked) return;
  document.body.style.overflow = '';
  document.body.style.paddingRight = '';
  window.scrollTo(0, scrollLockY);
  scrollLocked = false;
}
function commit(next) {
  if (!sync.snapshot().owned) throw new Error('저장하려면 오른쪽 위 로그인 버튼을 눌러 주세요.');
  state = validateState(next);
  sync.markLocalSave();
}
function currentTree() {
  const route = location.hash.slice(1);
  const [kind, id] = route.split('/');
  return ['demo','demo-book'].includes(kind) ? DEMOS.find(t => t.id === id) : state.trees.find(t => t.id === id);
}
const isDemo = () => /^#demo(?:-book)?\//.test(location.hash);
function go(hash) {
  if (location.hash === hash) render(); else location.hash = hash;
}
function dateLabel(date) { return date.replaceAll('-', '.'); }
// 상단 로그인 진입의 현재 상태. sync 컨트롤러가 소유한 값만 읽는다.
const authSnapshot = () => ({ ...sync.snapshot(), phase: sync.status().phase });
function header(active) {
  return `<header class="site-header"><a href="#start" class="brand" aria-label="${SERVICE} ${GO_HOME}">${icon('leaf')}<span>${SERVICE}<span class="brand-dot">.</span></span></a>
    <nav aria-label="주 메뉴"><a href="#start" ${active === 'start' ? 'aria-current="page"' : ''}>${GO_HOME}</a><a href="#trees" ${active === 'trees' ? 'aria-current="page"' : ''}>${GO_TREES}${state.trees.length ? `<span class="nav-count">${state.trees.length}</span>` : ''}</a><a href="#examples" ${active === 'examples' ? 'aria-current="page"' : ''}>${GO_EXAMPLES}</a></nav>
    <button class="button primary header-cta" data-action="new">${icon('plus')}<span>${NEW_TREE}</span></button>${authEntry(authSnapshot(), 'button secondary header-auth')}</header>`;
}
function footer() { return `<footer class="site-footer"><a class="footer-brand" href="#start">${icon('leaf')} ${SERVICE}.</a><p>좋아하는 마음은, 이어질수록 자라니까.</p><span>당신의 작은 순간을 소중히.</span></footer>`; }
function art(kind, cls = '') { return `<div class="art art-${kind} ${cls}" aria-hidden="true"><img src="/art/${kind === 'stage' ? 'stage' : 'sky'}.svg" alt="" /></div>`; }
function nodeCard(moment, pos, selected) {
  return `<button class="graph-node ${selected ? 'selected' : ''}" style="left:${pos.x}px;top:${pos.y}px" data-action="select-moment" data-id="${escape(moment.id)}" aria-pressed="${selected}"><span class="node-date">${moment.parentId ? dateLabel(moment.date) : `${icon('leaf')} 이 마음의 시작`}</span><strong>${escape(moment.title)}</strong><span class="node-note">${escape(moment.note)}</span><span class="node-footer"><span class="emotion emotion-${escape(moment.emotion)}">${escape(moment.emotion)}</span>${icon('arrow')}</span></button>`;
}
function fitScale(tree) {
  const { width, height } = treeLayout(tree);
  const board = $('.tree-board');
  const box = $('.graph-scroll');
  // Measure the board and the box outline, so a scrollbar never feeds back into the fitted scale.
  const availableWidth = Math.max(240, (board?.clientWidth || 930) - 30);
  const availableHeight = Math.max(180, (box?.offsetHeight || 485) - 30);
  const target = Math.min(availableWidth / width, availableHeight / height);
  const scale = Math.max(.18, Math.min(1, Math.floor(target * 100) / 100));
  // A tree too large for one screen is not silently cropped; the bar says so and points to the stem overview.
  return { scale, fits: target >= .18 };
}
function graph(tree, scale) {
  const { positions, width, height } = treeLayout(tree);
  let edges = '';
  for (const m of tree.moments) {
    if (!m.parentId) continue;
    const parent = positions.get(m.parentId), child = positions.get(m.id);
    if (!parent || !child) continue;
    const x1 = parent.x + 225, y1 = parent.y + 80, x2 = child.x, y2 = child.y + 80;
    edges += `<path d="M${x1} ${y1}C${x1 + 34} ${y1} ${x2 - 34} ${y2} ${x2} ${y2}"/><circle cx="${x2}" cy="${y2}" r="4"/>`;
  }
  const linked = new Set();
  for (const m of tree.moments) {
    for (const target of m.links || []) {
      const key = [m.id, target].sort().join('|');
      if (linked.has(key)) continue;
      linked.add(key);
      const from = positions.get(m.id), to = positions.get(target);
      if (!from || !to) continue;
      const x1 = from.x + 112, y1 = from.y + 81, x2 = to.x + 112, y2 = to.y + 81;
      edges += `<path class="link-edge" d="M${x1} ${y1}C${x1 + (x2 - x1) / 2} ${y1 - 70} ${x2 - (x2 - x1) / 2} ${y2 - 70} ${x2} ${y2}"/>`;
    }
  }
  return `<div class="graph-scroll" tabindex="0" role="region" aria-label="순간 연결 트리. 방향키나 스크롤로 이동할 수 있습니다."><div class="graph-sizer" style="width:${width * scale}px;height:${height * scale}px"><div class="graph-canvas" style="width:${width}px;height:${height}px;transform:scale(${scale})"><svg class="graph-edges" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">${edges}</svg>${tree.moments.map(m => nodeCard(m, positions.get(m.id), m.id === selectedId)).join('')}</div></div></div>`;
}
function timeline(tree) {
  return `<div class="moment-timeline">${[...tree.moments].sort((a,b) => a.date.localeCompare(b.date)).map(m => `<button class="timeline-moment ${m.id === selectedId ? 'selected' : ''}" data-action="select-moment" data-id="${escape(m.id)}" aria-pressed="${m.id === selectedId}"><span class="timeline-dot"></span><time>${dateLabel(m.date)}</time><strong>${escape(m.title)}</strong><p>${escape(m.note)}</p><span class="emotion emotion-${escape(m.emotion)}">${escape(m.emotion)}</span></button>`).join('')}</div>`;
}
function board(tree) {
  const selected = tree.moments.find(m => m.id === selectedId) || tree.moments[0];
  const path = new Set();
  let current = selected;
  while (current) {
    path.add(current.id);
    current = current.parentId ? tree.moments.find(m => m.id === current.parentId) : null;
  }
  const cards = [...tree.moments].sort((a, b) => a.date.localeCompare(b.date)).map(moment => {
    const parent = moment.parentId ? tree.moments.find(m => m.id === moment.parentId) : null;
    const links = relatedMoments(tree, moment.id).length;
    return `<div role="listitem"><button class="board-card ${moment.id === selectedId ? 'selected' : ''} ${path.has(moment.id) ? 'on-path' : ''}" data-action="select-moment" data-id="${escape(moment.id)}" aria-pressed="${moment.id === selectedId}"><span class="board-date">${moment.parentId ? dateLabel(moment.date) : `${icon('leaf')} 이 마음의 시작`}</span><strong>${escape(moment.title)}</strong><span class="board-note">${escape(moment.note)}</span><span class="board-foot"><span class="emotion emotion-${escape(moment.emotion)}">${escape(moment.emotion)}</span>${links ? `<span class="board-links" aria-label="관련 순간 ${links}개">${icon('link')} ${links}</span>` : ''}${parent ? `<small>${escape(parent.title)}에서</small>` : ''}</span></button></div>`;
  }).join('');
  return `<div class="moment-board" role="list" aria-label="순간 보드. 선택한 순간까지의 경로가 강조됩니다.">${cards}</div>`;
}
function stemView(tree) {
  const groups = stemGroups(tree);
  const route = pathTo(tree, selectedId);
  const stemId = route[1]?.id || route[0]?.id;
  const range = moments => {
    const dates = moments.map(m => m.date).sort();
    return dates.length > 1 ? `${dateLabel(dates[0])} ~ ${dateLabel(dates.at(-1))}` : dateLabel(dates[0]);
  };
  return `<div class="stem-board" role="list" aria-label="줄기 조망. 첫 순간에서 갈라진 줄기마다 순간을 모아 보여 줍니다.">${groups.map((group, index) => `<section class="stem-card ${group.root ? 'stem-root' : ''} ${group.id === stemId ? 'on-stem' : ''}" role="listitem" aria-labelledby="stem-${index}"><header><span class="stem-index">${group.root ? 'START' : String(index).padStart(2, '0')}</span><h3 id="stem-${index}">${escape(group.title)}</h3><span class="stem-meta">${group.root ? '이야기의 시작' : `${group.moments.length}개의 순간`} · ${range(group.moments)}</span></header>${group.root ? '<p class="stem-note">모든 줄기가 여기에서 시작했어요.</p>' : `<ol>${group.moments.map(m => `<li><button class="stem-moment" data-action="select-moment" data-id="${escape(m.id)}" aria-pressed="${m.id === selectedId}"><time>${dateLabel(m.date)}</time><span>${escape(m.title)}</span><span class="emotion emotion-${escape(m.emotion)}">${escape(m.emotion)}</span></button></li>`).join('')}</ol>`}</section>`).join('')}</div>`;
}
function routeNav(tree, moment) {
  const route = (navPath && navPath.some(m => m.id === moment.id))
    ? navPath
    : pathTo(tree, moment.id);
  const children = tree.moments.filter(m => m.parentId === moment.id);
  if (route.length < 2 && children.length === 0) return '';
  const index = route.findIndex(m => m.id === moment.id);
  if (index < 0) return '';
  const disablePrev = index === 0;
  const disableNext = children.length === 0 && index === route.length - 1;
  return `<div class="route-nav" role="group" aria-label="경로 따라가기"><button class="route-step" data-action="route-prev" aria-label="이전 순간으로" ${disablePrev ? 'disabled' : ''}>${icon('back')}</button><span class="route-position" aria-live="polite">${index + 1} / ${route.length}</span><button class="route-step" data-action="route-next" aria-label="다음 순간으로" ${disableNext ? 'disabled' : ''}>${icon('arrow')}</button><small>여기까지 온 길</small></div>`;
}
function routeList(tree, moment) {
  const route = pathTo(tree, moment.id);
  if (route.length < 2) return '';
  return `<nav class="detail-route" aria-label="이 순간까지 온 길"><span class="detail-route-title">여기까지 온 길</span><ol>${route.map(m => `<li>${m.id === moment.id ? `<span aria-current="true">${escape(m.title)}</span>` : `<button class="text-button small" data-action="select-moment" data-id="${escape(m.id)}">${escape(m.title)}</button>`}</li>`).join('')}</ol></nav>`;
}
// #14 링크 표시: 저장된 원본 문자열은 그대로 두고, 여는 주소와 문장만 media.js로 해석한다.
function mediaLinkHtml(url) {
  const link = mediaLinkView(url);
  if (!link) return '';
  if (link.kind === 'invalid') return `<span class="media-unrecognized" role="note">${escape(link.text)}</span>`;
  return `<a class="button secondary full" href="${escape(link.href)}" target="_blank" rel="noopener noreferrer">${icon('external')} ${escape(link.text)}</a>`;
}
function relatedBlock(tree, moment, demo) {
  if (demo) return '';
  const related = relatedMoments(tree, moment.id);
  return `<div class="detail-links"><span class="detail-links-title">관련 순간${related.length ? ` ${related.length}` : ''}</span>${related.length ? `<ul>${related.map(m => `<li><button class="link-chip" data-action="select-moment" data-id="${escape(m.id)}">${escape(m.title)}</button><button class="link-unlink" data-action="unlink" data-id="${escape(moment.id)}" data-target="${escape(m.id)}" aria-label="${escape(m.title)} 관련 연결 끊기">${icon('close')}</button></li>`).join('')}</ul>` : '<p class="detail-links-empty">부모 관계와 별개로, 함께 떠오르는 순간을 이어 둘 수 있어요.</p>'}<button class="text-button small" data-action="link" data-id="${escape(moment.id)}">${icon('link')} 관련 순간 잇기</button></div>`;
}
function detail(tree, moment, demo) {
  const parent = tree.moments.find(m => m.id === moment.parentId);
  return `<aside class="moment-detail" aria-label="선택한 순간"><div class="detail-kicker"><span>${moment.parentId ? '이어진 순간' : '이 마음의 시작'}</span>${icon('heart')}</div>${moment.art ? art(moment.art, 'detail-art') : ''}<time>${dateLabel(moment.date)}</time><h2>${escape(moment.title)}</h2><span class="emotion emotion-${escape(moment.emotion)}">${escape(moment.emotion)}</span><p class="detail-note">${escape(moment.note)}</p>${parent ? `<div class="connection-note">${icon('tree')}<div><small>${escape(parent.title)}에서 이어진 마음</small><p>${escape(moment.relation || '이 마음에서 다음 순간이 이어졌어요.')}</p></div></div>` : ''}<div class="detail-actions">${demo ? `<button class="button primary full" data-action="new">${NEW_TREE} ${icon('plus')}</button>` : `<button class="button primary full" data-action="add" data-id="${escape(moment.id)}">${CONTINUE_MOMENT} ${icon('plus')}</button><div class="detail-small-actions"><button class="text-button" data-action="edit" data-id="${escape(moment.id)}">${icon('edit')} 순간 수정</button><button class="text-button danger" data-action="delete-moment" data-id="${escape(moment.id)}">${icon('trash')} 삭제</button></div>`}</div>${routeList(tree, moment)}${relatedBlock(tree, moment, demo)}${mediaLinkHtml(moment.url)}</aside>`;
}
// #40 — 첫 저장 직후의 주 행동은 "다음 순간 연결"이고, 기억책 감상은 보조 행동으로 남긴다.
function saveGuide(tree, moment) {
  return `<div class="save-guide" role="status"><span class="save-guide-mark">${icon('check')}</span><div class="save-guide-copy"><strong>첫 순간을 남겼어요.</strong><p>다음 순간을 이으면 두 마음이 한 줄기로 이어져요. 아직 하나라도 괜찮아요.</p></div><div class="save-guide-actions"><button class="button primary" data-action="add" data-id="${escape(moment.id)}">${CONTINUE_MOMENT} ${icon('plus')}</button><a class="text-button small" href="#book/${escape(tree.id)}" title="${BOOK_IS_READING}">${READ_BOOK}</a><button class="icon-button" data-action="dismiss-guide" aria-label="안내 닫기">${icon('close')}</button></div></div>`;
}
let guideTreeId = null;
function workspace() {
  const tree = currentTree(), demo = isDemo();
  if (!tree) return `${header('trees')}<main id="main" class="wrap empty-state" tabindex="-1"><h1>이 트리를 찾을 수 없어요.</h1><p>다른 브라우저의 기록이라면 백업 파일을 가져와 주세요.</p><a class="button primary" href="#trees">${GO_TREES}로 돌아가기</a></main>${footer()}`;
  if (activeTreeId !== tree.id) { activeTreeId = tree.id; zoom = 1; navPath = null; branchPicker = null; }
  if (!tree.moments.some(m => m.id === selectedId)) {
    // 새로고침·돌아온 화면은 이 트리의 읽던 위치부터 복원한다(기억책과 같은 시작점). 없으면 첫 순간.
    const readBack = lastRead(storage, tree);
    selectedId = (readBack || tree.moments.find(m => m.parentId === null)).id;
  }
  if (navPath && !navPath.every(m => tree.moments.some(x => x.id === m.id))) { navPath = null; branchPicker = null; }
  if (navPath && !navPath.some(m => m.id === selectedId)) navPath = pathTo(tree, selectedId);
  const selected = tree.moments.find(m => m.id === selectedId);
  // 트리에서 고른 순간도 읽던 위치다 — 기억책·책장·새로고침이 같은 순간을 가리키게 한다(저장 형식은 그대로).
  if (selected && !demo) remember(storage, tree.id, selected.id);
  const fit = zoom === 'fit' ? fitScale(tree) : null;
  const graphScale = fit ? fit.scale : zoom;
  return `${header(demo ? 'examples' : 'trees')}<main id="main" class="workspace wrap" tabindex="-1"><a href="${demo ? '#examples' : '#trees'}" class="back-link">${icon('back')} ${demo ? GO_EXAMPLES : GO_TREES}</a><div class="workspace-heading"><div><div class="eyebrow">${escape(tree.subject)} <span class="mode-badge">${demo ? '가상 예시 · 체험' : '내 브라우저에 보관'}</span></div><h1>${escape(tree.title)}</h1><p>${demo ? '순간을 눌러, 이어지는 마음을 따라가 보세요.' : '순간을 고르고, 그 마음에서 다음 이야기를 이어 보세요.'} 기억책은 ${BOOK_IS_READING}이에요.</p></div>${demo ? `<button class="button secondary" data-action="new">${NEW_TREE} ${icon('plus')}</button>` : `<button class="button secondary" data-action="export-tree" data-id="${escape(tree.id)}">${icon('download')} 파일로 보관</button>`}</div>${!demo && selected && tree.id === guideTreeId ? saveGuide(tree, selected) : ''}<div class="workspace-grid"><section class="tree-board" aria-label="트리 작업 공간"><div class="board-toolbar"><div class="view-switch" aria-label="보기 방식"><button data-action="view" data-view="tree" aria-pressed="${viewMode === 'tree'}" aria-label="트리로 보기">${icon('tree')}<span class="view-label">트리로 보기</span></button><button data-action="view" data-view="list" aria-pressed="${viewMode === 'list'}" aria-label="시간으로 보기">${icon('list')}<span class="view-label">시간으로 보기</span></button><button data-action="view" data-view="board" aria-pressed="${viewMode === 'board'}" aria-label="보드로 보기">${icon('grid')}<span class="view-label">보드로 보기</span></button><button data-action="view" data-view="stems" aria-pressed="${viewMode === 'stems'}" aria-label="줄기로 보기">${icon('leaf')}<span class="view-label">줄기로 보기</span></button></div><a class="text-button small" href="#${demo ? 'demo-book' : 'book'}/${escape(tree.id)}" title="${BOOK_IS_READING}">${READ_BOOK}</a><span class="moment-count">${tree.moments.length}개의 순간</span></div>${viewMode === 'tree' ? graph(tree, graphScale) : viewMode === 'list' ? timeline(tree) : viewMode === 'board' ? board(tree) : stemView(tree)}<div class="board-bottom"><span class="board-hint">${icon('leaf')} ${viewMode === 'board' ? (demo ? '선택한 순간까지의 길을 따라가 볼 수 있어요.' : '선택한 순간까지 이어진 경로를 강조했어요.') : viewMode === 'stems' ? (demo ? '첫 순간에서 갈라진 줄기마다 순간을 모아 보여 줘요.' : '첫 순간에서 갈라진 줄기마다, 이어 온 순간을 모아 봐요.') : (demo ? '당신의 마음도 이렇게 자랄 수 있어요.' : '작은 순간들이 모여, 나만의 이야기가 돼요.')}</span><div class="board-tools">${viewMode === 'tree' && fit && !fit.fits ? `<span class="zoom-note" role="status">한 화면에 다 담지 못해 ${Math.round(graphScale * 100)}%까지만 줄였어요. ${tree.moments.length > 40 ? '줄기로 보기에서 전체 흐름을 볼 수 있어요.' : '나누어 살펴보세요.'}</span>` : ''}${routeNav(tree, selected)}${branchPicker ? `<div class="branch-picker" role="group" aria-label="다음 순간 선택">${branchPicker.map(c => `<button class="text-button small" data-action="branch-pick" data-id="${escape(c.id)}">${escape(c.title)}</button>`).join('')}<button class="text-button small" data-action="branch-cancel">취소</button></div>` : ''}${viewMode === 'tree' ? `<div class="zoom-controls"><button data-action="zoom-out" aria-label="트리 축소" ${graphScale <= .18 ? 'disabled' : ''}>−</button><button data-action="zoom-reset" aria-label="트리 배율 초기화">${Math.round(graphScale*100)}%</button><button data-action="zoom-in" aria-label="트리 확대" ${graphScale >= 1.4 ? 'disabled' : ''}>+</button><button class="zoom-fit" data-action="zoom-fit" aria-label="전체가 보이도록 맞추기" aria-pressed="${zoom === 'fit'}">맞춤</button></div>` : ''}</div></div></section>${detail(tree, selected, demo)}</div></main>${footer()}`;
}
// 로그인·로그아웃 진입 클릭. 그림자 뷰 안의 버튼도 같은 위임으로 받는다(composedPath).
document.addEventListener('click', (event) => {
  const button = event.composedPath().find((node) => node instanceof Element && node.hasAttribute('data-auth-action'));
  if (!button || button.disabled) return;
  const snapshot = authSnapshot();
  const requested = button.getAttribute('data-auth-action');
  void sync.act(requested === 'logout' && snapshot.owned ? 'logout' : 'login');
});

function render() {
  disposeView(); disposeView = () => {};
  const route = location.hash.slice(1);
  const showBook = (treeId, momentId, readOnly=false) => { selectedId=momentId; go(`#${readOnly?'demo-book':'book'}/${treeId}`); };
  const showWorkspace = (treeId, momentId, readOnly=false) => { selectedId=momentId; go(`#${readOnly?'demo':'tree'}/${treeId}`); };
  // 화면이 바깥에 알리는 유일한 통로. 주소·팝업·저장소는 여기서만 만진다.
  const actions = {
    navigate: (where) => { if (where === 'trees') go('#trees'); else go('#start'); },
    openBook: showBook,
    openWorkspace: showWorkspace,
    requestMoment: (kind, id) => openMoment(kind, id),
    // 기억책이 넘긴 페이지를 앱 선택으로 받는다 — 뒤로가기·새로고침 뒤에도 트리와 기억책이 같은 순간을 가리킨다.
    selectMoment: (momentId) => { if (currentTree()?.moments.some(m => m.id === momentId)) selectedId = momentId; },
    library: (action, id) => libraryAction(action, id)
  };
  const mountShadow = (mount, props) => { $('#app').innerHTML='<main id="main"></main>'; return mount($('#main'), props); };
  const renderWorkspace = () => { $('#app').innerHTML=workspace(); };
  // 화면 등록표: 어떤 경로가 어떤 화면을 여는지 한 곳에 적는다. 먼저 선언된 화면이 이긴다.
  // #78 로그인 진입: 그림자 화면에는 authHtml로 버튼을 싣는다(orbit menuBtn · shelf ghost · book ui-btn).
  const screens = createScreenRegistry([
    { id: 'shelf', matches: r => r === 'trees', activate: () => mountShadow(mountShelf, {trees:state.trees,storage,view:shelfView,context:viewContext({treeId:shelfView.selectedId}),actions,authHtml:authEntry(authSnapshot(),'ghost')}) },
    { id: 'workspace', matches: r => /^(tree|demo)\//.test(r), activate: renderWorkspace },
    { id: 'book', matches: r => /^(book|demo-book)\//.test(r) && !!currentTree(), activate: () => mountShadow(mountBook, {tree:currentTree(),storage,context:viewContext({treeId:currentTree().id,momentId:selectedId,readOnly:isDemo()}),actions:{...actions,navigate:(where)=>{if(where==='trees'){shelfView.selectedId=currentTree().id;go('#trees');}else go('#start');}},authHtml:authEntry(authSnapshot(),'ui-btn')}) },
    { id: 'workspace-missing-tree', matches: r => /^(book|demo-book)\//.test(r), activate: renderWorkspace },
    { id: 'orbit', fallback: true, activate: () => mountShadow(mountOrbit, {trees:state.trees,storage,context:viewContext({readOnly:route==='examples'}),actions,authHtml:authEntry(authSnapshot(),'menuBtn')}) }
  ]);
  const screen = screens.resolve(route);
  const dispose = screen.activate();
  disposeView = typeof dispose === 'function' ? dispose : () => {};
}
function updateTree(tree) { commit({ ...state, trees: state.trees.map(t => t.id === tree.id ? tree : t) }); }

function openMoment(mode, id) {
  if (!sync.snapshot().owned) return toast('저장하려면 오른쪽 위 로그인 버튼을 눌러 주세요.');
  if (mode === 'new' && state.trees.length >= MAX_TREES) return toast(`트리는 ${MAX_TREES}개까지 보관할 수 있어요.`);
  const tree = currentTree();
  if (mode !== 'new' && (!tree || isDemo())) return;
  const m = mode === 'edit' ? tree.moments.find(m => m.id === id) : null;
  if (mode === 'edit' && !m) return;
  const today = localDateOnly(); // #547: 기기의 지역 날짜
  const emotion = m?.emotion || '설렘';
  const emotionOptions = EMOTIONS.includes(emotion) ? EMOTIONS : [emotion, ...EMOTIONS];
  const urlHint = describeLinkForField(m?.url || '');
  opener = document.activeElement;
  while (opener?.shadowRoot?.activeElement) opener = opener.shadowRoot.activeElement;
  formDirty = false;
  dialogOriginHash = location.hash;
  dialogOriginIdx = currentIdx;
  dialog.innerHTML = `<form id="moment-form" data-mode="${mode}" data-id="${escape(id || '')}"><div class="dialog-top"><span class="eyebrow">${mode === 'new' ? 'A LITTLE BEGINNING' : 'ONE MORE MOMENT'}</span><button type="button" class="icon-button" data-action="close-dialog" aria-label="닫기">${icon('close')}</button></div><h2 id="dialog-title">${mode === 'new' ? '간직하고 싶은 순간이 있나요?' : mode === 'edit' ? '그날의 마음을 다듬어 볼까요?' : '이 마음에서, 다음 순간으로.'}</h2><p class="dialog-intro">${mode === 'new' ? '처음 좋아했던 날이 아니어도 좋아요. 지금 떠오르는 장면부터.' : '작은 기록 하나가 나의 이야기를 조금 더 자라게 해요.'}</p>${mode === 'new' ? '<label class="field">누구를, 무엇을 좋아하나요?<input name="subject" maxlength="60" required placeholder="아티스트, 배우, 작품 이름…" autocomplete="off" /></label>' : ''}<label class="field">이 순간에 이름을 붙여 주세요<input name="title" maxlength="80" required value="${escape(m?.title || '')}" placeholder="예: 그 목소리를 처음 만났던 밤" /></label><label class="field">왜 이 순간을 간직하고 싶나요?<textarea name="note" rows="3" maxlength="500" required placeholder="그때의 마음을 짧게 남겨 주세요.">${escape(m?.note || '')}</textarea></label><fieldset class="emotion-field"><legend>그날의 마음</legend><div>${emotionOptions.map(e => `<label class="emotion-choice"><input type="radio" name="emotion" value="${escape(e)}" ${emotion === e ? 'checked' : ''} /><span>${escape(e)}${EMOTIONS.includes(e) ? '' : ' (가져온 값)'}</span></label>`).join('')}</div></fieldset><div class="form-row"><label class="field">순간의 날짜<input name="date" type="date" required value="${m?.date || today}" /></label><label class="field">원본 링크 <span>선택</span><input name="url" type="url" maxlength="2048" value="${escape(m?.url || '')}" placeholder="https://…" aria-describedby="url-hint" /></label><p class="url-hint" id="url-hint" role="status" aria-live="polite" data-tone="${escape(urlHint.tone)}">${escape(urlHint.text)}</p></div>${mode === 'add' ? `<label class="field">어느 순간에서 이어지나요?<select name="parentId">${tree.moments.map(p => `<option value="${escape(p.id)}" ${p.id === id ? 'selected' : ''}>${escape(p.title)}</option>`).join('')}</select></label>` : ''}${mode === 'add' || m?.parentId ? `<label class="field">두 순간이 이어진 이유 <span>선택</span><input name="relation" maxlength="100" value="${escape(m?.relation || '')}" placeholder="예: 다른 무대도 찾아보고 싶어져서" /></label>` : ''}<p class="form-error" role="alert" id="form-error"></p><div class="dialog-bottom"><span>${icon('check')} 서버에 저장돼요</span><button class="button primary" type="submit">${mode === 'edit' ? '수정한 마음 저장하기' : mode === 'new' ? NEW_TREE : CONTINUE_MOMENT} ${icon('arrow')}</button></div></form>`;
  dialog.showModal();
  lockScroll();
  const initialField = mode === 'new' ? 'subject' : 'title';
  setTimeout(() => {
    const field = dialog.querySelector(`[name="${initialField}"]`);
    field?.focus({ preventScroll: true });
  }, 0);
}
function closeDialog() {
  if (formDirty) {
    const activeBefore = document.activeElement;
    if (!window.confirm('작성 중인 내용이 있어요. 저장하지 않고 닫을까요?')) {
      (activeBefore && activeBefore.isConnected ? activeBefore : dialog.querySelector('input,textarea,select,button'))?.focus?.({ preventScroll: true });
      return;
    }
  }
  formSubmitting = false;
  dialogOriginHash = '';
  dialogOriginIdx = 0;
  dialog.close();
}
dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
// 바깥(백드롭) 클릭/터치로 닫기. 내부 클릭·내부에서 시작한 드래그는 닫지 않음.
let momentPointerDownOnBackdrop = false;
function isOutsideDialog(dialogEl, x, y) {
  const rect = dialogEl.getBoundingClientRect();
  return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom;
}
dialog.addEventListener('pointerdown', event => {
  momentPointerDownOnBackdrop = (event.target === dialog) && isOutsideDialog(dialog, event.clientX, event.clientY);
});
dialog.addEventListener('pointerup', event => {
  const upOutside = isOutsideDialog(dialog, event.clientX, event.clientY);
  if (momentPointerDownOnBackdrop && upOutside && event.target === dialog) {
    event.stopPropagation();
    closeDialog();
  }
  momentPointerDownOnBackdrop = false;
});
dialog.addEventListener('pointercancel', () => { momentPointerDownOnBackdrop = false; });
dialog.addEventListener('close', () => { formDirty = false; formSubmitting = false; dialogOriginHash = ''; dialogOriginIdx = 0; const focusTarget = (opener && opener.isConnected) ? opener : (document.querySelector('[data-action="new"]') || document.querySelector('.header-cta')); focusTarget?.focus?.({ preventScroll: true }); if (!linkDialog.open) unlockScroll(); });
dialog.addEventListener('input', () => {
  formDirty = true;
  const hint = dialog.querySelector('#url-hint');
  const field = dialog.querySelector('[name=url]');
  if (!hint || !field) return;
  const info = describeLinkForField(field.value);
  hint.textContent = info.text;
  hint.dataset.tone = info.tone;
});
dialog.addEventListener('submit', event => {
  event.preventDefault();
  if (formSubmitting) return;
  const form = event.target;
  const submitButton = form.querySelector('button[type="submit"]');
  const input = Object.fromEntries(new FormData(form));
  formSubmitting = true;
  if (submitButton) submitButton.disabled = true;
  let saved = false;
  try {
    let tree;
    if (form.dataset.mode === 'new') {
      tree = createTree(input);
      commit({ ...state, trees: [...state.trees, tree] });
      selectedId = tree.moments[0].id;
    } else {
      const current = currentTree();
      if (!current) throw new Error('이어질 트리를 먼저 선택해 주세요.');
      tree = form.dataset.mode === 'edit' ? editMoment(current, form.dataset.id, input) : addMoment(current, input, input.parentId);
      updateTree(tree);
      selectedId = form.dataset.mode === 'edit' ? form.dataset.id : tree.moments.at(-1).id;
      if (form.dataset.mode === 'add') { navPath = pathTo(currentTree(), selectedId); branchPicker = null; }
      if (form.dataset.mode === 'new') { navPath = null; branchPicker = null; }
    }
    saved = true;
    formDirty = false;
    guideTreeId = form.dataset.mode === 'new' ? tree.id : null;
    dialog.close();
    // 첫 저장은 연결 화면에서 주 행동을 바로 제시하고, 그 외 저장은 있던 화면에 머문다.
    const nextHash = `#${form.dataset.mode === 'new' ? 'tree' : /book\//.test(location.hash) ? 'book' : 'tree'}/${tree.id}`;
    savingNavigation = true;
    go(nextHash);
    savingNavigation = false;
    const focusAfterRender = () => {
      const token = ++focusToken;
      setTimeout(() => {
        if (token !== focusToken) return;
        if (location.hash !== nextHash) return;
        if (dialog.open) return;
        const ae = document.activeElement;
        if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) return;
        const mainHost = document.querySelector('#main');
        const shadow = mainHost?.shadowRoot;
        const focusTarget = (shadow?.querySelector(`[data-action="add"]`))
          || document.querySelector(`[data-action="add"][data-id="${CSS.escape(selectedId)}"]`)
          || document.querySelector('[data-action="add"]')
          || document.querySelector(`[data-action="select-moment"][data-id="${CSS.escape(selectedId)}"]`);
        focusTarget?.focus();
      }, 0);
    };
    focusAfterRender();
    toast(form.dataset.mode === 'edit' ? '그날의 마음을 다시 담았어요.' : '새로운 순간이 트리에 자랐어요.');
  } catch (error) { $('#form-error').textContent = error.message; }
  finally {
    formSubmitting = false;
    if (!saved && submitButton) submitButton.disabled = false;
  }
});

function openLinkPicker(id) {
  const tree = currentTree();
  if (!tree || isDemo()) return;
  if (!tree.moments.some(m => m.id === id)) return;
  const related = new Set(relatedMoments(tree, id).map(m => m.id));
  const candidates = tree.moments.filter(m => m.id !== id && !related.has(m.id)).sort((a, b) => a.date.localeCompare(b.date));
  opener = document.activeElement;
  while (opener?.shadowRoot?.activeElement) opener = opener.shadowRoot.activeElement;
  const closeButton = `<div class="dialog-top"><span class="eyebrow">ANOTHER THREAD</span><button type="button" class="icon-button" data-action="close-link" aria-label="닫기">${icon('close')}</button></div>`;
  linkDialog.innerHTML = candidates.length
    ? `<form id="link-form" data-id="${escape(id)}">${closeButton}<h2 id="link-title">어떤 순간과 이어 볼까요?</h2><p class="dialog-intro">지금 순간과 함께 떠오르는 순간을 골라 주세요. 트리에서 이어진 위치는 그대로 두고, 두 순간만 서로 이어 둡니다.</p><label class="field">이을 순간<select name="target">${candidates.map(m => `<option value="${escape(m.id)}">${escape(m.title)} · ${dateLabel(m.date)}</option>`).join('')}</select></label><p class="form-error" role="alert" id="link-error"></p><div class="dialog-bottom"><span>한 순간에 ${MAX_LINKS}개까지 이을 수 있어요</span><button class="button primary" type="submit">관련 순간 잇기 ${icon('link')}</button></div></form>`
    : `${closeButton}<h2 id="link-title">이을 수 있는 순간이 없어요</h2><p class="dialog-intro">이 트리의 모든 순간과 이미 이어져 있거나, 아직 다른 순간이 없어요.</p><div class="dialog-bottom"><span></span><button class="button primary" type="button" data-action="close-link">확인</button></div>`;
  linkDialog.showModal();
  setTimeout(() => { linkDialog.querySelector('select, button')?.focus({ preventScroll: true }); }, 0);
  lockScroll();
}
linkDialog.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const id = form.dataset.id;
  if (!id) return;
  try {
    updateTree(linkMoments(currentTree(), id, new FormData(form).get('target')));
    linkDialog.close();
    render();
    $(`[data-action="link"][data-id="${CSS.escape(id)}"]`)?.focus();
    toast('두 순간을 이어 두었어요. 트리에서 이어진 위치는 그대로예요.');
  } catch (error) { $('#link-error').textContent = error.message; }
});
linkDialog.addEventListener('cancel', event => { event.preventDefault(); linkDialog.close(); });
let linkPointerDownOnBackdrop = false;
linkDialog.addEventListener('pointerdown', event => {
  linkPointerDownOnBackdrop = (event.target === linkDialog) && isOutsideDialog(linkDialog, event.clientX, event.clientY);
});
linkDialog.addEventListener('pointerup', event => {
  const upOutside = isOutsideDialog(linkDialog, event.clientX, event.clientY);
  if (linkPointerDownOnBackdrop && upOutside && event.target === linkDialog) {
    event.stopPropagation();
    linkDialog.close();
  }
  linkPointerDownOnBackdrop = false;
});
linkDialog.addEventListener('pointercancel', () => { linkPointerDownOnBackdrop = false; });
linkDialog.addEventListener('close', () => { const target = (opener && opener.isConnected) ? opener : null; target?.focus?.({ preventScroll: true }); if (!dialog.open) unlockScroll(); });

function download(data, filename, raw = false) {
  const objectUrl = URL.createObjectURL(new Blob([raw ? data : JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = objectUrl; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
function libraryAction(action, id) {
  try {
    if (action === 'delete-tree') {
      const tree = state.trees.find(t => t.id === id);
      if (!tree || !confirm(`“${tree.title}”와 ${tree.moments.length}개의 순간을 지울까요? 필요하면 먼저 파일로 백업해 주세요.`)) return;
      commit({ ...state, trees: state.trees.filter(t => t.id !== id) }); render();
    }
    else if (action === 'export-tree') { const tree = state.trees.find(t => t.id === id); if (tree) download({ version: 1, trees: [tree] }, `lovetree-${id.slice(0, 8)}.json`); }
    else if (action === 'export-all') download(state, `lovetree-backup-${localDateOnly()}.json`);
    else if (action === 'import') $('#import-file').click();
  } catch (error) { toast(error.message); }
}
document.addEventListener('click', event => {
  if (event.target.closest('.skip-link')) {
    event.preventDefault();
    const host = $('#main');
    // Chromium only tabs into a shadow tree when its host is not a tab stop, so focus the first control inside it.
    const inner = host?.shadowRoot?.querySelector('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
    (inner || host)?.focus();
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const action = button.dataset.action, id = button.dataset.id;
  try {
    if (action === 'new') openMoment('new');
    else if (action === 'close-dialog') closeDialog();
    else if (action === 'open-demo') { selectedId = button.dataset.moment || null; go(`#demo/${id}`); }
    else if (action === 'select-moment') {
      const scroll = $('.graph-scroll'); const position = scroll ? [scroll.scrollLeft, scroll.scrollTop] : null;
      selectedId = id; navPath = pathTo(currentTree(), id); branchPicker = null; render();
      if (position && $('.graph-scroll')) { $('.graph-scroll').scrollLeft = position[0]; $('.graph-scroll').scrollTop = position[1]; }
      $(`[data-action="select-moment"][data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
    }
    else if (action === 'view') { viewMode = button.dataset.view; render(); $(`[data-view="${viewMode}"]`)?.focus(); }
    else if (action === 'branch-pick') {
      const tree = currentTree();
      const child = tree?.moments.find(m => m.id === id);
      if (!child) return;
      const route = (navPath && navPath.some(m => m.id === selectedId)) ? navPath : pathTo(tree, selectedId);
      navPath = [...route, child];
      branchPicker = null;
      selectedId = child.id;
      render();
      $(`[data-action="select-moment"][data-id="${CSS.escape(selectedId)}"]`)?.focus({ preventScroll: true });
    }
    else if (action === 'branch-cancel') { branchPicker = null; render(); setTimeout(() => { document.querySelector('[data-action="route-next"]')?.focus({ preventScroll: true }); }, 0); }
    else if (action.startsWith('zoom-')) {
      const scale = zoom === 'fit' ? fitScale(currentTree()).scale : zoom;
      zoom = action === 'zoom-fit' ? 'fit' : action === 'zoom-reset' ? 1 : Math.round(Math.min(1.4, Math.max(.18, scale + (action === 'zoom-in' ? .1 : -.1))) * 10) / 10;
      render(); $(`[data-action="${action}"]`)?.focus();
    }
    else if (action === 'route-prev' || action === 'route-next') {
      const tree = currentTree();
      if (!tree) return;
      const route = (navPath && navPath.some(m => m.id === selectedId))
        ? navPath
        : pathTo(tree, selectedId);
      if (!navPath) navPath = route;
      const index = route.findIndex(m => m.id === selectedId);
      if (index < 0) return;
      if (action === 'route-prev') {
        if (index <= 0) return;
        branchPicker = null;
        selectedId = route[index - 1].id;
        render();
        const btn = $(`[data-action="route-prev"]`);
        (btn && !btn.disabled ? btn : $(`[data-action="select-moment"][data-id="${CSS.escape(selectedId)}"]`))?.focus();
        return;
      }
      // route-next
      if (index + 1 < route.length) {
        branchPicker = null;
        selectedId = route[index + 1].id;
        render();
        const btn = $(`[data-action="route-next"]`);
        (btn && !btn.disabled ? btn : $(`[data-action="select-moment"][data-id="${CSS.escape(selectedId)}"]`))?.focus();
        return;
      }
      // No defined next: use children of current node.
      const children = tree.moments
        .filter(m => m.parentId === selectedId)
        .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
      if (children.length === 0) return;
      if (children.length === 1) {
        navPath = [...route, children[0]];
        branchPicker = null;
        selectedId = children[0].id;
        render();
        const btn = $(`[data-action="route-next"]`);
        (btn && !btn.disabled ? btn : $(`[data-action="select-moment"][data-id="${CSS.escape(selectedId)}"]`))?.focus();
        return;
      }
      // Multiple children: show picker, no arbitrary move.
      branchPicker = children;
      render();
      setTimeout(() => {
        document.querySelector('.branch-picker [data-action="branch-pick"]')?.focus({ preventScroll: true });
      }, 0);
    }
    else if (action === 'add' || action === 'edit') openMoment(action, id);
    else if (action === 'link') openLinkPicker(id);
    else if (action === 'close-link') linkDialog.close();
    else if (action === 'unlink') {
      updateTree(unlinkMoments(currentTree(), id, button.dataset.target));
      render();
      $(`[data-action="link"][data-id="${CSS.escape(id)}"]`)?.focus();

    }
    else if (action === 'delete-moment') {
      if (!confirm('이 순간을 지울까요? 이어진 순간들은 남기고 연결을 정리합니다.')) return;
      updateTree(removeMoment(currentTree(), id)); 
      if (navPath && navPath.some(m => m.id === id)) navPath = null;
      if (branchPicker && branchPicker.some(m => m.id === id)) branchPicker = null;
      selectedId = null; render();
    }
    else if (action === 'dismiss-guide') { guideTreeId = null; render(); document.querySelector('[data-action="add"]')?.focus(); }
    else libraryAction(action, id);
  } catch (error) { toast(error.message); }
});
$('#import-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error('5MB 이하의 러브트리 JSON 파일을 선택해 주세요.');
    const incoming = JSON.parse(await file.text());
    const next = importTrees(state, incoming);
    commit(next); go('#trees');
  } catch (error) { toast(error instanceof SyntaxError ? '올바른 JSON 파일이 아니에요.' : error.message); }
  finally { event.target.value = ''; }
});
window.addEventListener('hashchange', () => {
  const st = history.state;
  if (st && typeof st.idx === 'number') {
    currentIdx = st.idx;
  } else {
    currentIdx = navCounter++;
    try { history.replaceState({ idx: currentIdx }, '', location.href); } catch {}
  }
  if (restoringHash) {
    restoringHash = false;
    render();
    if (location.hash !== '#examples') window.scrollTo({ top: 0 });
    return;
  }
  if (dialog.open && formDirty && !savingNavigation) {
    const ok = window.confirm('작성 중인 내용이 있어요. 저장하지 않고 이동할까요?');
    if (!ok) {
      const origin = dialogOriginHash;
      const delta = dialogOriginIdx - currentIdx;
      if (delta !== 0) {
        restoringHash = true;
        history.go(delta);
      } else {
        // Same entry: rewrite in place and render once.
        try { history.replaceState(null, '', window.location.pathname + window.location.search + origin); } catch {}
        render();
        if (origin && origin !== '#examples') window.scrollTo({ top: 0 });
      }
      return;
    }
    dialog.close();
  } else if (dialog.open && !formDirty) {
    dialog.close();
  }
  if (linkDialog.open) linkDialog.close();
  render();
  if (location.hash !== '#examples') window.scrollTo({ top: 0 });
});
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  // The fitted overview depends on the visible board size, which changes with the layout breakpoints.
  resizeTimer = setTimeout(() => { if (zoom === 'fit' && viewMode === 'tree' && !dialog.open && /^(tree|demo)\//.test(location.hash.slice(1))) render(); }, 160);
});
// Track history position so cancel can return without destroying back/forward stack.
if (!history.state || typeof history.state.idx !== 'number') {
  history.replaceState({ idx: 0 }, '', location.href);
  currentIdx = 0;
  navCounter = 1;
} else {
  currentIdx = history.state.idx;
  navCounter = currentIdx + 1;
}
const sync = createSyncController({
  getState: () => state,
  replaceState: (doc) => { state = validateState(doc); render(); },
  api: createWorkspaceApi(),
  draftStorage,
  // 화면 경로는 이 파일이 소유한다. 안쪽으로 옮길 때는 앱의 이력 추적을 함께 쓴다.
  navigate: (url) => { if (url.startsWith('#')) go(url); else location.assign(url); },
  // 동기화 상태가 바뀌면 화면을 다시 그리지 않고 상단 진입 버튼 문구만 맞춘다.
  onChange: () => { refreshAuthEntries(document, authSnapshot()); }
});
mountSync({ controller: sync, notify: toast, backup: () => download(state, `lovetree-backup-${localDateOnly()}.json`) });
render();
void sync.start();

window.addEventListener('beforeunload', event => { if (sync.snapshot().dirty) { event.preventDefault(); event.returnValue = ''; } });
