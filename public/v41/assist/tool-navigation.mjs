// 주소·선택자·이벤트 이름은 인자로 받지 않는다. 지금 화면의 기존 입구에만 연결한다.
import { sameScreenUrl, screenUrl, viewForFile } from '../shell/navigation.mjs';
import { frameHasDraft, transientBoard } from './tool-frames.mjs';
import { isVisitMode } from '../visit-mode.mjs';

const graphEntries = {
  walk: '#walkBtn', more: '.d-fans-more', filter: '.g-legend-item',
  hub: 'g[data-hub-key]', moment: 'g[data-moment]'
};
const journeyEntries = { back: '#back', next: '#primary', skip: '#skip', steps: '#steps li[data-step]' };
const boardLinks = '#dConn .connCard[data-cid][data-dir]';
const controls = {
  home: {
    moments: '[data-do="moments"]', recent: '.recent-card', floating: '.card[data-id]', choose: '[data-recent-head]',
    previous: '[data-connected-dir="prev"]', next: '[data-connected-dir="next"]',
    tree: '#mediaTreeChipHome', book: '#mediaBookHome', board: '#mediaBoardHome', map: '#mediaNetworkHome', more: '#mediaMoreHome',
    stages: '#mediaSameSongHome button', guide: '[data-do="guide"]', first: '.lt-first-tree-compact button',
    start: '[data-do="guide-new"]', explore: '[data-do="guide-community"]'
  },
  shelf: {
    new_tree: '#shelfNewTree', manage: '[data-manage-id]', recent: '.shelf-recent-item',
    search: '#searchInput', more: '.shelf-find-more'
  },
  tree: {
    book: '#openMoment', board: '#treeDetailBoard', map: '#treeDetailMap',
    reflection: '#treePathReflection', why: '.ts-why-dot', gift: '.lt-xmas-gift-group', ornament: '.lt-xmas-moment',
    story: '#treeDetailWhy .ts-why-add', segment: '#treePlaySetRange', source: '#treeDetailSource',
    path: '#treeDetailPin:not([data-mode="play"])', paths: '#treePathChips button[data-path-id]'
  },
  board: {
    tools: '#leftCollapse', more: '#detailMoreBtn', previous: boardLinks, next: boardLinks,
    map: '#detailMapBtn', viewer: '#openMoment', connections: boardLinks
  },
  book: {
    flow: '#tocFlowBtn', spreads: '#tocSpreadBtn', branch_search: '#branchSearch',
    more: '[data-moment-more]', edit: '[data-title-edit], [data-note-edit]', viewer: '[data-detail-viewer], #openViewerBtn',
    next: '[data-next-moment]', other: '[data-open-tree]', note: '[data-note-more]', video: '[data-yt-expand]'
  },
  map: {
    connect: '#mapConnectBtn', pair: '#mapConnectHere',
    help: '#helpBtn', detail_help: '#detailHelpBtn', title: '#detailTitleToggle', groups: '.ribbon-more', more: '#detailMoreBtn',
    viewer: '#detailOpen', book: '#openMoment', connections: '#dConn .connCard'
  }
};
const labels = {
  home: '첫 화면의 최근 카드·순간 목록·이어진 순간·다른 보기·안내 열기',
  shelf: '서재에서 새 트리 입력·관리·최근 순간·검색 열기', tree: '트리에서 해당 순간의 다른 보기나 길 입력·목록 열기',
  board: '보드의 도구·더보기·앞뒤 순간·지도·감상 열기', book: '책의 순간 메뉴·고치기·감상·다음 입력·다른 책 열기',
  map: '지도에서 도움말·묶음·더보기·감상·책·이어진 순간 열기'
};
const views = ['tree', 'board', 'book', 'map', 'moment'];
const frameEntries = {
  title: '[data-lt-title-edit]', tag: '.lt-tagline-toggle', back: '#shelfBackBtn',
  wide: '.lt1359-info button[data-moment-id]', mobile: '.lt-moment-picker button',
  fullscreen: '#fullscreenBtn', cards: '.lt-a11y-focusable', expand: '[data-lt-expand]',
  seek: '#cinProgress', choose: '.lt-moment-picker select',
  photo_previous: '.lt-lightbox', photo_next: '.lt-lightbox'
};
export const navigationTools = [
  { name: 'open_frame_entry', description: '현재 화면의 제목·태그 입력, 서재 복귀, 넓은 화면·휴대폰 목록과 감상 입구를 엽니다.',
    screens: [...views, 'shelf'], choices: { action: Object.keys(frameEntries) } },
  { name: 'open_check_finding', description: '점검한 순간이나 그 순간의 정리·이동 판을 엽니다.',
    screens: views, target: 'moment', owned: true, choices: { action: ['moment', 'cleanup', 'move'] } },
  ...Object.entries(controls).map(([view, actions]) => ({
    name: `open_${view}_control`, description: labels[view],
    screens: view === 'shelf' ? [view] : [view, 'moment'], view,
    choices: { action: Object.keys(actions) }
  })),
  { name: 'navigate_graph', description: '그래프 걷기·멈춤, 더 보기 또는 중심점·순간·필터 목록으로 이동합니다.',
    screens: ['map'], file: 'track60-graph.html', choices: { action: Object.keys(graphEntries) } },
  { name: 'step_journey', description: '여정의 이전·다음·건너뛰기·단계에 초점을 둡니다. 제출이나 입력 변경은 직접 합니다.',
    screens: ['home'], file: 'first-journey.html', choices: { action: Object.keys(journeyEntries) } },
  { name: 'open_graph_tag_suggestions', description: '그래프에서 태그 제안 판만 엽니다.', screens: ['map'],
    file: 'track60-graph.html', selector: '#shelfHint' },
  { name: 'open_journey_book', description: '첫 여정에서 저장한 책을 여는 단추로 이동합니다. 제출은 직접 합니다.', screens: ['home'],
    file: 'first-journey.html', selector: '#primary' },
  { name: 'open_toolbar_more', description: '화면 도구 줄의 더보기 열기', screens: [...views, 'shelf'] },
  { name: 'open_move_picker', description: '순간을 옮길 트리 선택 판만 열기', screens: views, target: 'moment', owned: true },
  { name: 'open_moment_editor', description: '선택한 순간의 편집 판만 열기', screens: views, target: 'moment', owned: true }
];

function eligible(el) {
  if (el.isConnected === false || el.disabled || el.inert || el.hidden || el.closest('[inert],[hidden],[aria-hidden="true"]') ||
      el.getAttribute('aria-disabled') === 'true') return false;
  return el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false;
}

function openPicker(ctx, name, target, action) {
  const state = ctx.member?.snapshot?.();
  if (!state?.owned || !state.writable || state.dirty || ctx.source !== 'server' || isVisitMode() ||
      !target?.treeId || !target.momentId || ctx.stateSelection?.().treeId !== target.treeId ||
      !ctx.member.hasMoment(target.treeId, target.momentId) || ctx.formDirty?.()) return false;
  if (name === 'open_check_finding') {
    if (action === 'cleanup') return !!ctx.shellCleanup?.open && ctx.shellCleanup.open({ momentId: target.momentId }) !== false;
    if (action === 'moment') return !!ctx.choose && ctx.choose(target.treeId, target.momentId) !== false;
    if (action !== 'move') return false;
  }
  if (name === 'open_move_picker' || name === 'open_check_finding') {
    if (!ctx.shellCleanup?.openMove) return false;
    return ctx.shellCleanup.openMove({ momentId: target.momentId }) !== false;
  }
  if (!ctx.openEditor || !ctx.choose) return false;
  ctx.choose(target.treeId, target.momentId, true);
  if (ctx.stateSelection().momentId !== target.momentId) return false;
  return ctx.openEditor('edit');
}

function runAuxiliary(doc, tool, action) {
  const graph = tool.file === 'track60-graph.html';
  const selector = tool.selector || (graph ? graphEntries : journeyEntries)[action];
  const buttons = [...doc.querySelectorAll(selector)].filter(eligible);
  if (!buttons.length) return false;
  const [button] = buttons;
  if (!graph || ['hub', 'moment', 'filter'].includes(action)) {
    if (!graph && action === 'steps' && !button.hasAttribute('tabindex')) button.tabIndex = -1;
    button.focus();
    return doc.activeElement === button;
  }
  if (buttons.length !== 1) return false;
  button.click();
  return true;
}

function boardConnection(doc, buttons, action) {
  const win = doc.defaultView;
  const api = win.__LT58;
  if (!api || win.cinemaV11?.active || !doc.getElementById('detail')?.classList.contains('open')) return false;
  const direction = action === 'previous' ? 'prev' : action === 'next' ? 'next' : null;
  const choices = buttons.filter(b => direction ? b.dataset.dir === direction : ['prev', 'next'].includes(b.dataset.dir));
  if (!choices.length) return false;
  if (choices.length > 1) {
    choices[0].focus();
    return doc.activeElement === choices[0];
  }
  const { cid, dir } = choices[0].dataset;
  const matches = api.connections?.filter(c => c.kind === 'parent' && c.id === cid);
  if (matches?.length !== 1 || !win.focusBoardMoment) return false;
  const { a, b } = matches[0];
  const [from, to] = dir === 'next' ? [a, b] : [b, a];
  if (api.state.selected !== from || !win.LTDEMO?.moments.some(item => item.id === to)) return false;
  // 연결선 애니메이션 뒤의 늦은 이동을 예약하지 않는다. 원래 도착 함수를 같은 검사 안에서 호출한다.
  transientBoard(win, () => win.focusBoardMoment(to));
  return api.state.selected === to && doc.getElementById('detail').classList.contains('open');
}

export function runNavigation(ctx, name, args, target) {
  const tool = navigationTools.find(item => item.name === name);
  const frame = ctx.$('view');
  const doc = frame?.contentDocument;
  if (!tool || !frame || frame.hidden || frame.inert || doc?.readyState !== 'complete' || frameHasDraft(doc) ||
      frame.ownerDocument?.querySelector?.('dialog:modal') || doc.querySelector('dialog:modal')) return false;
  const { origin, pathname } = doc.location;
  if (!sameScreenUrl(origin + pathname, screenUrl(ctx.current, null, origin))) return false;
  if (tool.choices && !tool.choices.action.includes(args?.action)) return false;
  if (tool.file) return tool.file === ctx.current && runAuxiliary(doc, tool, args?.action);
  const treeId = frame.ownerDocument?.defaultView?.LT41?.tree?.id;
  if (treeId && !['home', 'shelf'].includes(viewForFile(ctx.current)) && doc.defaultView.LTDEMO?.treeId !== treeId) return false;
  if (tool.owned) return openPicker(ctx, name, target, args.action);
  const view = viewForFile(ctx.current);
  const current = view === 'network' ? 'map' : view;
  if (tool.view && (tool.view !== current || !tool.choices.action.includes(args.action))) return false;
  const scope = current === 'home' ? doc.getElementById('orbit')?.shadowRoot : doc;
  if (!scope) return false;
  const selector = name === 'open_frame_entry' ? frameEntries[args.action] : tool.view ? controls[current][args.action] : '.lt-toolbar-more';
  const items = [...scope.querySelectorAll(selector)].filter(eligible);
  if (tool.view === 'board' && selector === boardLinks) return boardConnection(doc, items, args.action);
  if (items.length && ['ornament', 'cards', 'fullscreen', 'branch_search', 'connect', 'pair'].includes(args.action)) {
    items[0].focus();
    return scope.activeElement === items[0];
  }
  // 여러 건이면 대상 하나를 추측해 누르지 않는다. 사용자가 직접 고를 수 있는 목록으로 이동한다.
  if (['recent', 'manage', 'more', 'edit', 'other', 'connections', 'stages', 'paths', 'floating', 'note', 'video', 'next', 'viewer', 'title', 'wide', 'tag', 'gift', 'why', 'expand'].includes(args.action) && items.length > 1) {
    items[0].focus();
    return scope.activeElement === items[0];
  }
  if (items.length !== 1) return false;
  const [button] = items;
  if (tool.view === 'tree' && args.action === 'why') {
    // 무대의 좌표 없는 클릭은 빈 곳을 누른 것으로 처리된다. 원래 말풍선 표시 상태만 바꾼다.
    for (const other of doc.querySelectorAll('.ts-why-dot.is-open')) {
      if (other !== button) other.classList.remove('is-open');
    }
    button.classList.add('is-open');
    button.focus();
    return button.classList.contains('is-open');
  }
  if (name === 'open_frame_entry' && args.action.startsWith('photo_')) {
    const key = args.action === 'photo_next' ? 'ArrowRight' : 'ArrowLeft';
    return !button.dispatchEvent(new doc.defaultView.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  }
  if (['search', 'source', 'seek', 'choose'].includes(args.action)) {
    button.focus();
    return scope.activeElement === button;
  }
  if (button.getAttribute('aria-expanded') !== 'true') button.click();
  return true;
}
