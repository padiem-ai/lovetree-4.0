import test from 'node:test';
import assert from 'node:assert/strict';
import {createTreeMenu} from '../public/v41/shell/tree-menu.mjs';
import {MSG} from '../public/v41/frame-messages.mjs';

function makeHarness({withChoice = false, trees = [], currentTree = null, cleanupAvailable = () => false} = {}) {
  const savedWidth = globalThis.innerWidth;
  globalThis.innerWidth = 390;
  const messages = [];
  const listeners = new Map();
  const choice = {
    expanded: 'false', focused: false,
    setAttribute(name, value) { if (name === 'aria-expanded') this.expanded = value; },
    focus() { this.focused = true; }
  };
  const frameDoc = {
    addEventListener() {},
    querySelector: selector => withChoice && selector === 'button.lt-toolbar-tree-choice' ? choice : null
  };
  const frame = {
    hidden: false, inert: false, contentDocument: frameDoc,
    getClientRects: () => [{}],
    getBoundingClientRect: () => ({left: 100, top: 40, right: 300, bottom: 400}),
    addEventListener() {}
  };
  const frameWin = {
    frameElement: frame, addEventListener() {},
    postMessage(data) { messages.push(data); }
  };
  frame.contentWindow = frameWin;
  const doc = {
    getElementById: id => id === 'view' ? frame : null,
    querySelectorAll: () => [], addEventListener() {}
  };
  const positions = new Map();
  const popover = {
    hidden: true, dataset: {}, innerHTML: '',
    style: {setProperty: (name, value) => positions.set(name, value)},
    classList: {add() {}},
    setAttribute() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => []
  };
  const win = {
    LT41: {tree: currentTree || {id: 't1'}},
    addEventListener: (name, listener) => listeners.set(name, listener)
  };
  const menu = createTreeMenu({
    document: doc, window: win, location: {origin: 'https://example.test'},
    treePopover: popover, source: 'server', current: 'track32-bookshelf.html',
    member: {snapshot: () => ({owned: true, writable: true})},
    model: {trees}, cleanupAvailable,
    thumbnailCandidates: () => [], displayTreeTitle: text => text,
    coverFallbackAttrs: () => '',
    coverModeOf: () => 'image', normalizeCoverDesign: () => ''
  });
  return {
    frame, frameWin, win, popover, positions, messages, listeners, menu, choice,
    restore() {
      if (savedWidth === undefined) delete globalThis.innerWidth;
      else globalThis.innerWidth = savedWidth;
    }
  };
}

test('#1568 트리 고르기: 직접 전달의 종류와 사각형을 검사하고 잘못된 자료를 무시한다', () => {
  const h = makeHarness();
  try {
    const valid = {type: MSG.toolbarTreePicker, via: 'mouse', rect: {left: 5, top: 2, right: 35, bottom: 27}};
    const bad = [
      null, undefined, 12, 'wrong', [], {}, {rect: valid.rect},
      {...valid, type: 'other'},
      {...valid, rect: undefined},
      {...valid, rect: []},
      {...valid, rect: {left: 5, bottom: 27}},
      {...valid, rect: {...valid.rect, left: '5'}},
      {...valid, rect: {...valid.rect, right: Number.POSITIVE_INFINITY}},
      {...valid, rect: {...valid.rect, bottom: Number.NaN}},
      {...valid, rect: {...valid.rect, right: 4}},
      {...valid, rect: {...valid.rect, bottom: 1}}
    ];
    for (const data of bad) {
      assert.doesNotThrow(() => h.win.LT41_OPEN_TREE_PICKER(h.frameWin, data));
      assert.equal(h.popover.hidden, true, '잘못된 요청으로 메뉴가 열리지 않는다');
    }
    const wrongSource = {...h.frameWin, frameElement: h.frame};
    h.win.LT41_OPEN_TREE_PICKER(wrongSource, valid);
    assert.equal(h.popover.hidden, true, '활성 프레임 이외의 출처를 거부한다');
    h.frameWin.frameElement = {};
    h.win.LT41_OPEN_TREE_PICKER(h.frameWin, valid);
    assert.equal(h.popover.hidden, true, '호출 창의 프레임 요소가 다르면 거부한다');
    h.frameWin.frameElement = h.frame;
    h.win.LT41_OPEN_TREE_PICKER(h.frameWin, valid);
    assert.equal(h.popover.hidden, false, '올바른 직접 전달은 메뉴를 연다');
    assert.equal(h.positions.get('--lt-picker-left'), '105px');
    assert.equal(h.positions.get('--lt-picker-top'), '73px');
    for (const data of bad) {
      h.win.LT41_OPEN_TREE_PICKER(h.frameWin, data);
      assert.equal(h.popover.hidden, false, '잘못된 요청으로 열린 메뉴가 닫히지도 않는다');
    }
    h.menu.closeTreeMenu();
    h.listeners.get('message')({origin: 'https://example.test', source: h.frameWin, data: valid});
    assert.equal(h.popover.hidden, false, '메시지 경로도 올바른 자료를 허용한다');
  } finally {
    h.restore();
  }
});


test('#1582 트리 고르기: 메뉴와 활성 단추 열림 표시는 같은 호출에서 바뀐다', () => {
  const h = makeHarness({withChoice: true});
  const valid = {type: MSG.toolbarTreePicker, via: 'mouse', rect: {left: 5, top: 2, right: 35, bottom: 27}};
  try {
    h.win.LT41_OPEN_TREE_PICKER(h.frameWin, valid);
    assert.equal(h.popover.hidden, false, '직접 전달로 메뉴가 열렸다');
    assert.equal(h.choice.expanded, 'true', '비동기 메시지를 처리하기 전에도 열림 표시가 참이다');
    assert.equal(h.messages.length, 0, '같은 상태의 늦은 메시지를 남기지 않는다');
    h.menu.closeTreeMenu(true);
    assert.equal(h.popover.hidden, true, '메뉴를 닫았다');
    assert.equal(h.choice.expanded, 'false', '닫힘 표시도 같은 호출에서 바뀐다');
    assert.equal(h.choice.focused, true, '닫을 때 단추에 초점을 돌려준다');
    h.listeners.get('message')({origin: 'https://example.test', source: h.frameWin, data: valid});
    assert.equal(h.popover.hidden, false, '메시지 전달로도 메뉴가 열렸다');
    assert.equal(h.choice.expanded, 'true', '메시지 경로도 메뉴와 표시가 함께 바뀐다');
    assert.equal(h.messages.length, 0, '메뉴를 연 뒤 중복 상태 메시지를 보내지 않는다');
  } finally {
    h.restore();
  }
});

test('#1582 트리 고르기: 아직 단추를 찾을 수 없으면 기존 상태 메시지로 알린다', () => {
  const h = makeHarness();
  const valid = {type: MSG.toolbarTreePicker, via: 'mouse', rect: {left: 5, top: 2, right: 35, bottom: 27}};
  try {
    h.win.LT41_OPEN_TREE_PICKER(h.frameWin, valid);
    assert.deepEqual(h.messages, [{type: MSG.toolbarTreePickerState, open: true, focus: false}]);
    h.menu.closeTreeMenu(true);
    assert.deepEqual(h.messages.at(-1), {type: MSG.toolbarTreePickerState, open: false, focus: true});
  } finally {
    h.restore();
  }
});

test('#2879 트리 고르기 행: 이름을 바꾼 inbox 트리(BTS)는 BTS로, 기본 inbox는 모아둔 순간으로 보인다', () => {
  const bts = {id: 't-bts', title: 'BTS', subject: 'BTS', inbox: true, moments: [{id: 'm1'}, {id: 'm2'}, {id: 'm3'}]};
  const inbox = {id: 't-inbox', title: '모아둔 순간', subject: '모아둔 순간', inbox: true, moments: [{id: 'm4'}]};
  const normal = {id: 't-normal', title: '스트레이 키즈 무대', subject: '스트레이 키즈 무대', moments: [{id: 'm5'}]};
  const h = makeHarness({trees: [normal, inbox, bts], currentTree: bts, cleanupAvailable: () => true});
  try {
    h.menu.renderTreeMenu();
    const html = h.popover.innerHTML;
    const rowOf = (id) => {
      const start = html.indexOf(`data-tree-id="${id}"`);
      assert.notEqual(start, -1, `${id} 행이 있다`);
      const end = html.indexOf('</button>', start);
      return html.slice(start, end);
    };
    assert.match(html, /<span class="tree-name">BTS<\/span>/, '바꾼 inbox 이름은 BTS');
    assert.doesNotMatch(rowOf('t-bts'), /모아둔 순간/, '바꾼 inbox 행에 모아둔 순간이 남지 않는다');
    assert.match(rowOf('t-inbox'), /<span class="tree-name">모아둔 순간<\/span>/, '기본 inbox 이름은 그대로');
    assert.match(rowOf('t-normal'), /<span class="tree-name">스트레이 키즈 무대<\/span>/, '일반 트리 이름');
    assert.match(html, /<p class="tree-foot-heading">BTS에서<\/p>/, '아래 동작 줄 제목도 바꾼 이름을 쓴다');
    assert.match(html, /aria-label="BTS에서"/, '동작 줄 읽기 이름도 바꾼 이름을 쓴다');
  } finally {
    h.restore();
  }
});
