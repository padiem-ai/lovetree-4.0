// 셸의 현재 프레임에만 전달한다. 서버도 이 목록을 읽으므로 DOM은 실행할 때만 참조한다.
import { sameScreenUrl, screenUrl } from '../shell/navigation.mjs';

const direction = ['previous', 'next'];
export const frameTools = [
  { name: 'move_map_view', description: '지도를 확대·축소하거나 전체를 보고 이전·다음·마지막 순간에 초점을 옮깁니다.',
    screens: ['map'], choices: { action: ['zoom_in', 'zoom_out', 'overview', 'previous', 'next', 'last'] } },
  { name: 'focus_map_first', description: '지도에서 첫 순간을 선택해 자세히 봅니다.', screens: ['map'], choices: {} },
  { name: 'select_map_group', description: '사용자가 직접 고르도록 지도 묶음이나 태그 목록으로 이동합니다.', screens: ['map'], choices: {} },
  { name: 'play_map_path', description: '예시 지도에서 선택한 순간의 경로를 재생합니다.', screens: ['map', 'moment'], choices: {} },
  { name: 'choose_map_play_branch', description: '지도 재생 도중 사용자가 직접 고르도록 열린 갈림길 목록으로 이동합니다.',
    screens: ['map'], choices: {} },
  { name: 'control_map_flight', description: '지도 따라가기를 시작하거나 앞뒤로 이동하고 멈춤·계속·도착한 순간 열기·종료를 합니다.',
    screens: ['map'], choices: { action: ['start', 'previous', 'next', 'finish', 'pause', 'open'] } },
  { name: 'move_board_view', description: '보드를 확대·축소하거나 전체를 화면에 맞춥니다.',
    screens: ['board'], choices: { action: ['zoom_in', 'zoom_out', 'fit'] } },
  { name: 'control_board_playback', description: '보드를 처음이나 상세에서 고른 순간부터 이어 보고 재생을 조작하거나 현재 장면을 엽니다.',
    screens: ['board', 'moment'], choices: { action: ['start', 'from_selected', 'previous', 'next', 'toggle', 'restart', 'open', 'close'] } },
  { name: 'move_tree_view', description: '트리를 상하좌우로 옮기거나 확대·축소하고 뿌리나 전체 보기로 돌아갑니다.',
    screens: ['tree'], choices: { action: ['left', 'right', 'up', 'down', 'zoom_in', 'zoom_out', 'home', 'fit'] } },
  { name: 'step_tree_moment', description: '트리 상세에서 이전 순간이나 첫 번째 다음 순간으로 이동합니다.', screens: ['tree', 'moment'], choices: { direction } },
  { name: 'toggle_tree_branch', description: '순간에 묶인 가지를 펼치거나 접습니다.',
    screens: ['tree', 'moment'], choices: { action: ['expand', 'collapse'] }, target: 'moment' },
  { name: 'focus_frame_moments', description: '화면에 보이는 최근 순간이나 휴대폰의 순간 고르기로 이동합니다.',
    screens: ['board', 'map'], choices: {} },
  { name: 'open_selected_moment', description: '현재 화면에서 고른 순간의 상세를 엽니다.',
    screens: ['tree', 'board', 'map'], choices: {}, target: 'moment' },
  { name: 'select_path', description: '저장한 길을 직접 고르도록 길 목록으로 이동하거나 길 고정을 풉니다.',
    screens: ['tree', 'moment'], choices: { action: ['select', 'unpin', 'previous', 'next'] } },
  { name: 'play_path', description: '트리의 고정한 길이나 읽기 전용 상세에 열린 순간의 길을 재생합니다.', screens: ['tree', 'moment'], choices: {} },
  { name: 'control_path_playback', description: '트리의 길 재생을 조작하거나 재생할 순간을 직접 고르는 목록으로 이동합니다.',
    screens: ['tree', 'moment'], choices: { action: ['close', 'previous', 'next', 'toggle', 'restart', 'retry', 'select'] } },
  { name: 'move_shelf', description: '회전 보기에서 이전 책이나 다음 책으로 이동합니다.', screens: ['shelf'], choices: { direction } },
  { name: 'open_shelf_book', description: '서재에서 선택한 표지로 이동(focus)하거나 미리보기의 책 열기·닫기·서재 복귀를 실행합니다.',
    screens: ['shelf'], choices: { action: ['focus', 'open', 'close', 'back'] } },
  { name: 'select_shelf_recent', description: '서재에서 최근 순간을 직접 고르도록 목록으로 이동합니다.', screens: ['shelf'], choices: {} },
  { name: 'turn_shelf_page', description: '서재 안에서 펼친 책의 이전 장이나 다음 장으로 넘깁니다.', screens: ['shelf'], choices: { direction } },
  { name: 'open_book_index', description: '책의 목차를 엽니다.', screens: ['book'], choices: {} },
  { name: 'open_book_branch', description: '현재 쪽의 갈림길을 엽니다.', screens: ['book'], choices: {} },
  { name: 'select_book_chapter', description: '목차에서 사용자가 직접 순간을 고르도록 목록으로 이동합니다.', screens: ['book', 'shelf'], choices: {} },
  { name: 'select_book_branch', description: '사용자가 직접 이어 갈 가지를 고르도록 갈림길 목록으로 이동합니다.', screens: ['book'], choices: {} },
  { name: 'control_book_playback', description: '책을 이어 보거나 릴로 봅니다. 재생을 조작하거나 직접 고를 영상 목록으로 이동합니다.',
    screens: ['book'], choices: { action: ['open', 'reel', 'previous', 'next', 'toggle', 'restart', 'retry', 'select', 'close'] } },
  { name: 'open_book_first', description: '책의 마지막 장에서 처음으로 돌아갑니다.', screens: ['book'], choices: {} },
  { name: 'turn_book_page', description: '책의 이전 쪽이나 다음 쪽으로 넘깁니다.', screens: ['book'], choices: { direction } },
];

const screens = {
  'track56-network.html': 'map',
  'track58-pinboard.html': 'board',
  'track61-tree.html': 'tree',
  'track32-bookshelf.html': 'shelf',
  'track59-sketchbook.html': 'book',
};

function available(el) {
  if (!el || el.disabled || el.hidden || el.inert || el.isConnected === false ||
      el.getAttribute('aria-disabled') === 'true' || el.closest('[inert], .hidden, .filteredOut')) return false;
  // 폭이 좁으면 같은 도구 단추가 접힌 더보기 안으로 이동한다.
  const hidden = el.closest('[hidden]');
  return hidden ? hidden.classList.contains('lt-toolbar-menu') : el.checkVisibility?.({ visibilityProperty: true }) !== false;
}

function unique(items, match) {
  const matches = [...items].filter(match);
  return matches.length === 1 ? matches[0] : null;
}

function press(el) {
  if (!available(el) || typeof el.click !== 'function') return false;
  el.click();
  return true;
}

// 별칭이 없는 길·장·묶음은 목록 안에 초점만 준다. 첫 항목을 대신 누르지 않는다.
function offer(doc, selector) {
  const options = [...doc.querySelectorAll(selector)].filter(el => available(el) && el.options?.length !== 0);
  const choice = options.find(el => el.getAttribute('aria-pressed') === 'true' ||
    el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-current') === 'step' ||
    ['active', 'current', 'current-path'].some(key => el.classList.contains(key))) || options[0];
  if (!choice) return false;
  choice.focus();
  return doc.activeElement === choice;
}

const has = (doc, id, cls = 'open') => !!doc.getElementById(id)?.classList.contains(cls);

function runBook(doc, name, { direction, action }) {
  const book = doc.defaultView.__TRACK59__;
  if (['PAGE_DRAGGING', 'PAGE_COMMITTING', 'LANDING'].includes(book?.getState?.().machineState)) return false;
  const archive = has(doc, 'archivePanel'), branch = has(doc, 'branchModal');
  const playing = has(doc, 'playback');
  const click = id => press(doc.getElementById(id));
  if (name === 'control_book_playback') {
    if (action === 'open' || action === 'reel') {
      return !archive && !branch && !playing && click(action === 'reel' ? 'bookReelOpen' : 'playAllBtn') && has(doc, 'playback');
    }
    if (!playing) return false;
    if (action === 'select') return offer(doc, '#pbChips button[data-playback-index]');
    return click({ previous: 'pbPrev', next: 'pbNext', toggle: 'pbToggle', restart: 'pbRestart', retry: 'pbRetry', close: 'pbClose' }[action]);
  }
  if (playing) return false;
  if (name === 'open_book_index' || name === 'select_book_chapter') {
    if (branch) return false;
    // 책 표시 방식(환경 설정)을 바꾸지 않고 기존 목차만 연다.
    if (!archive) book?.openArchive?.();
    return has(doc, 'archivePanel') && (name === 'open_book_index' || offer(doc, '#archivePanel button[data-jump]'));
  }
  if (archive) return false;
  if (name === 'open_book_branch' || name === 'select_book_branch') {
    if (!branch && !click('branchTab')) return false;
    return has(doc, 'branchModal') && (name === 'open_book_branch' || offer(doc, '#branchChoices button[data-branch-target]'));
  }
  if (name === 'open_book_first') return !branch && press(doc.querySelector('[data-story-end-first]'));
  return !branch && name === 'turn_book_page' && click(direction === 'next' ? 'nextBtn' : 'prevBtn');
}

function runShelf(doc, name, { direction, action }) {
  const reader = has(doc, 'readerScreen', 'active');
  const click = id => press(doc.getElementById(id));
  if (name === 'select_shelf_recent') return !reader && offer(doc, '#shelfRecentRow button[data-moment-id]');
  if (action === 'focus') return !reader && offer(doc, '#shelfRail .book-card.is-center button[data-book-id]');
  if (name === 'move_shelf') {
    if (reader || doc.getElementById('shelfViewport')?.dataset.shelfView !== 'carousel') return false;
    const center = () => doc.querySelector('#shelfRail .book-card.is-center');
    const before = center();
    const arrow = doc.getElementById(direction === 'next' ? 'shelfNext' : 'shelfPrev');
    if (!before || !arrow || arrow.disabled) return false;
    // 책이 적어서 화살표가 접혀도 회전 보기의 좌우 자판 이동은 살아 있다.
    if (arrow.hidden) doc.dispatchEvent(keydown(doc, direction === 'next' ? 'ArrowRight' : 'ArrowLeft'));
    else if (!press(arrow)) return false;
    const after = center();
    return !!after && after !== before;
  }
  // 표지와 shelfJump는 새 반응의 읽음 시각을 기록하므로 미리보기 안의 조작만 허용한다.
  if (!reader || has(doc, 'readerScreen', 'is-preparing') || has(doc, 'book3d', 'dragging') ||
      has(doc, 'turnSheet', 'turn-next') || has(doc, 'turnSheet', 'turn-prev')) return false;
  if (name === 'select_book_chapter') return offer(doc, '#chapterList button[data-index]');
  const open = has(doc, 'book3d');
  if (name === 'turn_shelf_page') return open && click(direction === 'next' ? 'nextPage' : 'prevPage');
  if (action === 'back') return click('backToShelf');
  return action === 'open' ? !open && click('openBookButton') : open && click('closeBookButton');
}

function keydown(doc, key) {
  return new doc.defaultView.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
}

function stageKey(doc, key) {
  const stage = doc.getElementById('stage');
  if (!available(stage)) return false;
  const event = keydown(doc, key);
  stage.dispatchEvent(event);
  return event.defaultPrevented;
}

function zoom(doc, action, readScale, plus = 'zoomIn', minus = 'zoomOut') {
  const before = readScale();
  if (!Number.isFinite(before) || !press(doc.getElementById(action === 'zoom_in' ? plus : minus))) return false;
  return action === 'zoom_in' ? readScale() > before : readScale() < before;
}

function runTree(doc, name, { action, direction }, id) {
  const { state, paths } = doc.defaultView.__LT_TREE_VIEW__;
  const click = key => press(doc.getElementById(key));
  if (name === 'control_path_playback') {
    if (!paths.isPlaying()) return false;
    if (action === 'select') return offer(doc, '#treePlayList button[data-index]');
    return click({ close: 'treePlayClose', previous: 'treePlayPrev', next: 'treePlayNext',
      toggle: 'treePlayToggle', restart: 'treePlayRestart', retry: 'treePlayRetry' }[action]);
  }
  const mode = doc.getElementById('treePathBar')?.dataset.view;
  if (paths?.isPlaying() || mode === 'form' || doc.getElementById('treePathConfirm')?.hidden === false) return false;
  if (name === 'select_path') {
    if (action === 'select') return offer(doc, '#treePathChips button[data-path-id]');
    if (action === 'unpin') return mode === 'view' && paths.isPinned() && click('treePathClose') && !paths.isPinned();
    return click(action === 'next' ? 'treePathChipsNext' : 'treePathChipsPrev');
  }
  if (name === 'play_path') {
    if (paths.isPinned()) return mode === 'view' && click('treePathPlay') && paths.isPlaying();
    // 같은 단추가 내 트리에서는 길 만들기 입력 판을 연다. 읽기 전용 재생 분기만 허용한다.
    const pin = doc.getElementById('treeDetailPin');
    const data = doc.defaultView.LTDEMO;
    return !!state.pick && available(doc.getElementById('treeDetail')) && pin?.dataset.mode === 'play' &&
      (data.readOnly === true || data.visitReadOnly === true || data.writable === false) && press(pin) && paths.isPlaying();
  }
  if (name === 'step_tree_moment') {
    if (!available(doc.getElementById('treeDetail'))) return false;
    const button = doc.querySelector(direction === 'next' ? '#treeDetailNext .ts-path-btn' : '#treeDetailPrev .ts-path-btn');
    return !!button?.dataset.go && press(button) && state.pick === button.dataset.go;
  }
  if (name === 'move_tree_view') {
    const key = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown' }[action];
    if (key) return stageKey(doc, key);
    if (action === 'home' || action === 'fit') return click(action === 'home' ? 'goRoot' : 'goFit');
    return zoom(doc, action, () => state.scale);
  }
  const opening = name === 'open_selected_moment';
  const kind = opening ? 'moment' : action === 'expand' ? 'bundle' : 'fold';
  const cardId = opening ? id : `${id}:${kind}`;
  const card = unique(doc.querySelectorAll('#cards [data-kind][data-id]'),
    el => el.dataset.kind === kind && el.dataset.id === cardId);
  if (!press(card)) return false;
  return opening ? state.pick === id && doc.getElementById('treeDetail')?.hidden === false
    : state.expanded.has(id) === (action === 'expand');
}

function focusMoments(doc) {
  return offer(doc, '.lt1359-info button[data-moment-id]') || offer(doc, '.lt-moment-picker select');
}

// 상세를 다시 그리면 저장 전의 한마디·메모·길 입력이 사라진다. 화면을 떠나는 입구도 함께 막는다.
export function frameHasDraft(doc) {
  const get = id => doc?.getElementById?.(id);
  const input = get('dHeartInput');
  return !!(input && !input.hidden && input.value) || get('treeDetailWhy')?.dataset?.state === 'edit' ||
    get('treePathBar')?.dataset?.view === 'form' || get('treePathConfirm')?.hidden === false;
}

export function transientBoard(win, run) {
  const board = win.__LT58;
  if (!board) return run();
  const previous = board.transientNavigation;
  board.transientNavigation = true;
  try { return run(); }
  finally {
    if (previous === undefined) delete board.transientNavigation;
    else board.transientNavigation = previous;
  }
}

function runBoard(doc, name, { action }, id) {
  const win = doc.defaultView;
  const cinema = win.cinemaV11;
  const click = key => press(doc.getElementById(key));
  if (name === 'control_board_playback') {
    if (action === 'start' || action === 'from_selected') {
      if (cinema.active || (action === 'from_selected' && !has(doc, 'detail'))) return false;
      return click(action === 'start' ? 'cinemaBtn' : 'cinemaFromMoment') && cinema.active;
    }
    if (!cinema.active || (action === 'previous' && cinema.index <= 0) ||
        (action === 'next' && cinema.index >= cinema.beats.length - 1) || (action === 'open' && !cinema.focused)) return false;
    return click({ previous: 'cinPrev', next: 'cinNext', toggle: 'cinPlay', restart: 'cinRestart', open: 'enterBeat', close: 'cinExit' }[action]);
  }
  if (cinema?.active) return false;
  if (name === 'focus_frame_moments') return focusMoments(doc);
  if (name === 'move_board_view') {
    return action === 'fit' ? click('fitBtn') : zoom(doc, action, () => win.__LT58.state.view.z, 'plusBtn', 'minusBtn');
  }
  // 보드의 click 처리는 실제 누름·끌기 이력을 보므로 카드가 쓰는 상세 함수를 직접 호출한다.
  const card = unique(doc.querySelectorAll('#cardLayer .card[data-id]'), el => el.dataset.id === id);
  if (!available(card)) return false;
  win.LT58Board.selection.selectMoment(id, true, card);
  return has(doc, 'detail') && win.__LT58.state.selected === id;
}

function runMap(doc, name, { action }, id) {
  const map = doc.defaultView.__lt;
  const { state } = map;
  if (map.connect?.()?.on || has(doc, 'ltViewer')) return false;
  const click = key => press(doc.getElementById(key));
  const flight = state.flight;
  if (name === 'choose_map_play_branch') {
    return !flight && !!state.play?.active && !!state.branchPause && has(doc, 'branchChooser') && offer(doc, '#branchOptions button');
  }
  if (state.branchPause || has(doc, 'branchChooser')) return false;
  // 실제 기록의 mapPlayBtn은 경로가 아니라 비행을 시작한다. 예시와 섞지 않는다.
  if (name === 'play_map_path') {
    if (flight || state.play?.active || !doc.defaultView.LTDEMO.example ||
        state.selected?.kind !== 'moment' || !map.nodes.includes(state.selected)) return false;
    return click(has(doc, 'detail') ? 'cinemaFromMoment' : 'mapPlayBtn') && !!state.play?.active;
  }
  if (name === 'control_map_flight') {
    if (action === 'start') return !flight && click('mapFlyBtn') && !!state.flight;
    if (!flight || flight.returning) return false;
    if (action === 'open') return !!flight.arrived && !flight.leg && click('mapFlyOpen') && has(doc, 'ltViewer');
    return click({ previous: 'mapFlyPrevious', next: 'mapFlyNext', finish: 'mapFlyEnd', pause: 'mapFlyPause' }[action]);
  }
  if (flight) return false;
  if (name === 'focus_frame_moments') return focusMoments(doc);
  if (name === 'select_map_group') {
    const more = doc.querySelector('#mobileRibbon .ribbon-more');
    if (!available(more)) return offer(doc, '#mobileRibbon > button[data-i]');
    if (!has(doc, 'ribbonGroups', 'is-open')) press(more);
    return has(doc, 'ribbonGroups', 'is-open') && offer(doc, '#ribbonGroups button[data-i]');
  }
  if (name === 'open_selected_moment') {
    const node = unique(map.nodes, n => n.kind === 'moment' && n.id === id);
    if (!node) return false;
    map.selectMoment(node, true);
    return state.selected === node && has(doc, 'detail');
  }
  if (name === 'focus_map_first') {
    const first = map.nodes[0];
    return first?.kind === 'moment' && click('focusFirst') && state.selected === first && has(doc, 'detail');
  }
  if (action === 'overview') return click('overviewBtn');
  const key = { previous: 'ArrowLeft', next: 'ArrowRight', last: 'End' }[action];
  return key ? stageKey(doc, key) : zoom(doc, action, () => state.scale);
}

export function runFrame(ctx, name, args = {}, target = {}) {
  const tool = frameTools.find(item => item.name === name);
  const screen = screens[ctx?.current];
  if (!tool || !tool.screens.includes(screen) || !args || typeof args !== 'object' || Array.isArray(args) ||
      Object.keys(args).some(key => !Object.hasOwn(tool.choices, key) && !(key === 'target' && tool.target)) ||
      !Object.entries(tool.choices).every(([key, values]) => Object.hasOwn(args, key) && values.includes(args[key]))) return false;
  try {
    const frame = ctx.$('view');
    if (!frame || frame.hidden || frame.inert || frame.isConnected === false) return false;
    const doc = frame.contentDocument;
    if (doc?.readyState !== 'complete' || frameHasDraft(doc) || frame.ownerDocument?.querySelector?.('dialog:modal')) return false;
    const { origin, pathname } = doc.location;
    if (!sameScreenUrl(origin + pathname, screenUrl(ctx.current, null, origin))) return false;
    if (doc.querySelector('.lt-lightbox, dialog[open], #viewer.open, #addModal.open, #editModal.open, #nextChooser.open')) return false;
    const demo = doc.defaultView.LTDEMO;
    const currentTree = frame.ownerDocument?.defaultView?.LT41?.tree?.id;
    if (screen !== 'shelf' && currentTree && currentTree !== demo?.treeId) return false;
    if (tool.target === 'moment') {
      if (!target?.momentId || (target.treeId && target.treeId !== demo.treeId) ||
          !demo.moments.some(item => item.id === target.momentId)) return false;
    }
    if (screen === 'book') return runBook(doc, name, args);
    if (screen === 'map') return runMap(doc, name, args, target.momentId);
    if (screen === 'board') return transientBoard(doc.defaultView, () => runBoard(doc, name, args, target.momentId));
    if (screen === 'tree') {
      const state = doc.defaultView.__LT_TREE_VIEW__.state;
      const previous = state.transientNavigation;
      state.transientNavigation = true;
      try { return runTree(doc, name, args, target.momentId); }
      finally { state.transientNavigation = previous; }
    }
    if (screen === 'shelf') return runShelf(doc, name, args);
    return false;
  } catch {
    // 판이 바뀌거나 프레임이 이미 닫혔으면 다른 화면으로 대신 보내지 않는다.
    return false;
  }
}
