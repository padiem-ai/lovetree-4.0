import test from 'node:test';
import assert from 'node:assert/strict';
// #369 1~4: 공유 창의 단계 표시·링크 만들기 이유·복사 안내·둘러보기 스위치·공개 범위 접기.
import fs from 'node:fs';
import { createMessages } from '../public/v41/shell/messages.mjs';
import { createShareApi } from '../public/v41/share-api.mjs';
import { createSettingsDialog } from '../public/v41/shell/settings.mjs';
import { createDiscoverRuntime } from '../public/v41/shell/discover-runtime.mjs';
import { createTree } from '../src/domain.js';
import { createShareHandler, createShareService } from '../server/share-service.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryTreeDiscoverRepo } from '../server/testing/memory-tree-discover-repo.js';

const html = fs.readFileSync(new URL('../public/v41/index.html', import.meta.url), 'utf8');
const shareHtml = html.slice(html.indexOf('<dialog id="share-panel"'), html.indexOf('</dialog>', html.indexOf('<dialog id="share-panel"')));

function fakeElement(extra = {}) {
  const node = {
    value: '', textContent: '', hidden: false, open: false, disabled: false, checked: false,
    children: [], attrs: {}, dataset: {},
    addEventListener(type, fn) { this.listeners = this.listeners || {}; this.listeners[type] = fn; },
    setAttribute(name, value) { this.attrs[name] = value; },
    getAttribute(name) { return this.attrs[name] ?? null; },
    removeAttribute(name) { delete this.attrs[name]; delete this[name]; },
    replaceChildren(...kids) { this.children = kids; this.textContent = ''; },
    append(...kids) { this.children.push(...kids); },
    select() { this.selected = true; },
    focus() { this.focused = true; },
    click() { this.clicked = (this.clicked || 0) + 1; },
    close() { this.open = false; },
    showModal() { this.open = true; },
    querySelector: () => fakeElement(),
    querySelectorAll: () => []
  };
  return Object.assign(node, extra);
}

function shareHarness({ runtime = null, confirmAnswer = true, clipboard = null, visibilityAnswer = null, discoverAnswer = false, visibility = 'public', activeShare = false, shareRows = null, listWait = null, revokeAnswer = null } = {}) {
  const saved = {LT41_DISCOVER:globalThis.LT41_DISCOVER, LT41_DISCOVER_PENDING:globalThis.LT41_DISCOVER_PENDING, window: globalThis.window, document: globalThis.document, location: globalThis.location, addEventListener: globalThis.addEventListener, dispatchEvent: globalThis.dispatchEvent, confirm: globalThis.confirm, LT41Confirm: globalThis.LT41Confirm};
  for (const key of ['window', 'document', 'location', 'addEventListener', 'confirm']) delete globalThis[key];
  const els = {};
  const events = {};
  const calls = {notify: [], panels: [], confirm: []};
  const requests = [];
  const remembered = [];
  globalThis.addEventListener = (type, fn) => { events[type] = fn; };
  globalThis.dispatchEvent = event => events[event.type]?.(event);
  globalThis.location = {origin: 'https://lovetree-4-0.pages.dev', hostname: 'lovetree-4-0.pages.dev', hash: ''};
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute(n,v){this.attrs[n]=String(v)}, getAttribute(n){return this.attrs[n]??null}, append(...k){this.children.push(...k)}, querySelector(){return null}, querySelectorAll(){return []} }), createElement: () => fakeElement(), querySelectorAll: () => []};
  globalThis.confirm = () => confirmAnswer;
  globalThis.LT41Confirm = {ask: async (message, options) => { calls.confirm.push([message, options]); return confirmAnswer; }};
  if (clipboard) Object.defineProperty(globalThis, 'navigator', {value: {clipboard}, configurable: true});
  globalThis.window = {LT41: {tree: {id: 'tree1', title: '윤슬', moments: [{id: 'm1', title: '첫 순간'}]}, momentId: 'm1', trees: [{id: 'tree1', moments: [{id: 'm1'}]}]}};
  els['community-panel'] = fakeElement();
  els['community-menu'] = fakeElement();
  els['account-entry'] = fakeElement();
  els['view'] = fakeElement();
  const shareSteps = [1, 2, 3].map(step => fakeElement({dataset: {step: String(step)}}));
  els['share-steps'] = fakeElement({children: shareSteps});
  els['share-create-reason'] = fakeElement({textContent: '먼저 미리보기를 확인해 주세요.'});
  const member = {snapshot: () => ({owned: true, writable: true, dirty: false})};
  const discoverNow = {discover: discoverAnswer, has: false}; // has=false = 아직 서버 값을 못 본 상태(null)
  let visibilityReads = 0, discoverReads = 0;
  const shareApi = {
    preview: async payload => { requests.push(['preview', payload]); return {ok: true, preview: {previewToken: 'tok-1', tree: {title: '윤슬', moments: [{title: '첫 순간', emotion: '설렘', date: '2026-11-01'}]}}}; },
    create: async payload => { requests.push(['create', payload]); return {ok: true, share: {id: 'share-1', view: 'book'}, treeId: 'tree1', visibility: 'private', discover: discoverAnswer}; },
    list: async () => { if(listWait)await listWait; return {ok: true, shares: shareRows ?? (activeShare ? [{id: 'share-1', treeId: 'tree1', status: 'active', view: 'book', createdAt: '2026-11-12T09:00:00Z', discoverable: false}] : [])}; },
    setDiscoverable: async (id, next) => { requests.push(['discoverable', id, next]); return {ok: true}; },
    setTreeVisibility: async (treeId, nextVisibility) => { requests.push(['visibility', treeId, nextVisibility]); return visibilityAnswer ?? {ok: true}; },
    getTreeVisibility: async () => { visibilityReads += 1; return {ok: true, visibility}; },
    getTreeDiscover: async () => { discoverReads += 1; return {ok: true, discover: discoverNow.discover}; },
    setTreeDiscover: async (treeId, next) => { requests.push(['discover', treeId, next]); discoverNow.discover = next === true; return {ok: true}; }, // 261116 결정 — 스위치가 쓰는 discover 한 벌
    revoke: async id => { requests.push(['revoke', id]); const answer = revokeAnswer ?? {ok: true}; if (answer.discoverStopped === true) discoverNow.discover = false; return answer; }
  };
  const messages = createMessages({
    $: id => (els[id] ||= fakeElement()),
    getCurrent: () => 'track59-sketchbook.html',
    setCurrent: () => {},
    getModel: () => globalThis.window.LT41,
    getSource: () => 'server',
    getMember: () => member,
    shareApi,
    discoverOf: treeId => discoverNow.has ? discoverNow.discover : null,
    rememberDiscover: (treeId, value, listed, pending) => {
      discoverNow.has = value !== null;
      if (discoverNow.has) discoverNow.discover = value === true;
      remembered.push([treeId, value, listed, pending]);
      runtime?.rememberDiscover(treeId, value, listed, pending);
    },
    notify: text => calls.notify.push(text),
    panel: id => { calls.panels.push(id); (els[id] ||= fakeElement()).open = true; },
    show: () => {},
    links: () => {},
    writeLocation: () => {},
    choose: () => {},
    openEditor: () => {},
    openLoginStart: () => {},
    openAccountMenu: () => {},
    sample: () => {},
    applyTheme: () => {},
    paintThemeControls: () => {},
    viewForFile: file => (file === 'track59-sketchbook.html' ? 'book' : 'home'),
    exampleTree: {id: 'example', moments: []},
    journey: {}
  });
  return {
    messages, els, calls, requests, remembered, shareSteps, shareApi,
    readCounts: () => ({visibilityReads, discoverReads}),
    stage: () => shareSteps.map(li => li.dataset.state).join(','),
    next: () => els['share-next'].textContent,
    reason: () => ({hidden: els['share-create-reason'].hidden, text: els['share-create-reason'].textContent}),
    restore: () => {
      for (const key of Object.keys(saved)) { if (saved[key] === undefined) delete globalThis[key]; else globalThis[key] = saved[key]; }
      if (clipboard) delete globalThis.navigator;
    }
  };
}

test('공유 창을 열면 1단계(고르기)가 현재이고, 링크 만들기가 막힌 이유를 버튼 옆에 보여 준다', async () => {
  const h = shareHarness();
  try {
    await h.messages.openSharePanel();
    assert.equal(h.calls.panels.at(-1), 'share-panel');
    assert.equal(h.stage(), 'current,todo,todo', '① 고르기가 현재');
    assert.match(h.next(), /고른 뒤/);
    assert.equal(h.reason().hidden, false, '이유 문구가 보인다');
    assert.equal(h.reason().text, '먼저 미리보기를 확인해 주세요.');
  } finally { h.restore(); }
});

test('#3213 첫 목록 조회와 다시 열기 동안 예전 주소 대신 기존 불러오는 문구가 보인다', async () => {
  const h = shareHarness({activeShare:true});
  const list = h.shareApi.list;
  try {
    for (let pass = 0; pass < 2; pass++) {
      const gate = Promise.withResolvers(), started = Promise.withResolvers();
      h.shareApi.list = async () => { started.resolve(); await gate.promise; return list(); };
      const opening = h.messages.openSharePanel();
      await started.promise;
      try {
        assert.equal(h.els['share-panel'].open, true);
        assert.deepEqual(h.els['share-list'].children.map(p => p.textContent), ['공유 내역을 불러오는 중입니다.']);
        assert.equal(h.els['share-current-url'].textContent, '');
      } finally { gate.resolve(); await opening; }
      assert.equal(buttonsNamed(h.els['share-list'], '공유 취소').length, 1);
      assert.match(h.els['share-current-url'].textContent, /share-1$/);
      h.els['share-panel'].close();
    }
  } finally { h.restore(); }
});

test('#2962 이미 공유 주소가 있는 트리도 공개 여부·둘러보기 소개 칸을 첫 화면에 바로 보여 준다', async () => {
  const h = shareHarness({ activeShare: true });
  try {
    await h.messages.openSharePanel();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.els['share-current'].hidden, false, '지금 주소가 보인다');
    assert.equal(h.els['share-visibility'].hidden, false, '공개 여부·둘러보기 소개 칸이 보인다');
    assert.equal(h.els['share-intro'].hidden, false, '공유 안내 줄도 보인다');
    assert.equal(h.els['share-steps'].hidden, true, '새 주소 단계는 새 주소를 만들 때만');
    assert.equal(h.els['share-form'].hidden, true, '새 주소 폼도 숨김');
    assert.equal(h.els['share-start-new'].hidden, false, '새 주소 만들기는 따로');
    await h.els['share-start-new'].onclick();
    assert.equal(h.els['share-visibility'].hidden, false, '새 주소 만들기로 가도 공개·소개 칸은 그대로');
    assert.equal(h.els['share-steps'].hidden, false, '새 주소를 만들 때 단계가 나타난다');
    assert.equal(h.els['share-form'].hidden, false);
    assert.equal(h.els['share-start-new'].hidden, true, '새 주소를 만드는 동안 새 주소 단추는 숨는다');
  } finally { h.restore(); }
});

test('미리보기를 확인하면 3단계(링크 만들기)가 현재가 되고 이유 문구가 숨는다', async () => {
  const h = shareHarness();
  try {
    await h.messages.openSharePanel();
    await h.els['share-preview'].onclick();
    assert.equal(h.stage(), 'done,done,current', '①②는 끝, ③이 현재');
    assert.match(h.next(), /링크를 만들어 주세요/);
    assert.equal(h.reason().hidden, true, '누를 수 있으면 이유 문구는 숨는다');
  } finally { h.restore(); }
});

test('선택을 바꾸면 단계가 고르기로 돌아가고 이유 문구가 다시 보인다', async () => {
  const h = shareHarness();
  try {
    await h.messages.openSharePanel();
    await h.els['share-preview'].onclick();
    h.els['share-view'].onchange();
    assert.equal(h.stage(), 'current,todo,todo');
    assert.equal(h.reason().hidden, false);
  } finally { h.restore(); }
});

for (const [field, value] of [['share-moment', 'm2'], ['share-view', 'board']]) {
  test(`#3213 ${field} 변경 전 미리보기는 다시 같은 선택으로 돌아와도 새 응답을 덮지 않는다`, async () => {
    const h = shareHarness(), first = Promise.withResolvers(), second = Promise.withResolvers();
    try {
      window.LT41.tree.moments.push({id:'m2', title:'두 번째 순간'});
      await h.messages.openSharePanel();
      const pick = h.els[field], original = pick.value;
      const preview = h.els['share-preview'];
      const result = title => ({ok:true, preview:{previewToken:title, tree:{title, moments:[]}}});
      h.shareApi.preview = () => first.promise;
      const outdated = preview.onclick();
      pick.value = value;
      pick.onchange();
      first.resolve(result('이전'));
      await outdated;
      assert.equal(h.els['share-preview-result'].hidden, true);
      assert.equal(h.els['share-create'].disabled, true);
      assert.equal(h.stage(), 'current,todo,todo');
      assert.equal(preview.disabled, false);
      pick.value = original;
      pick.onchange();
      h.shareApi.preview = () => second.promise;
      const delayed = preview.onclick();
      for (const choice of [value, original]) { pick.value = choice; pick.onchange(); }
      h.shareApi.preview = async () => result('최신');
      await preview.onclick();
      second.resolve(result('늦은 응답'));
      await delayed;
      assert.match(h.els['share-preview-summary'].textContent, /최신/);
      assert.equal(h.stage(), 'done,done,current');
      await h.els['share-create'].onclick();
      assert.deepEqual(h.requests, [['create', {treeId:'tree1', entryMomentId:'m1', view:'book', previewToken:'최신'}]]);
    } finally { h.restore(); }
  });
}

test('링크를 만들면 열어 보기 주소가 채워진다(#538: 둘러보기 스위치는 자동 소개로 정리됐다)', async () => {
  const h = shareHarness();
  try {
    await h.messages.openSharePanel();
    await h.els['share-preview'].onclick();
    const readsBeforeCreate = h.readCounts();
    await h.els['share-create'].onclick();
    assert.deepEqual(h.readCounts(), readsBeforeCreate, '생성 응답의 상태를 쓰고 같은 값을 다시 조회하지 않는다');
    assert.equal(h.els['share-vis-private'].getAttribute('aria-checked'), 'true', '응답의 나만 보기 상태를 그린다');
    assert.equal(h.els['share-vis-public'].getAttribute('aria-checked'), 'false');
    assert.equal(h.els['share-disc-off'].getAttribute('aria-checked'), 'true', '응답의 둘러보기 꺼짐을 유지한다');
    assert.match(h.els['share-feedback'].textContent, /공개 상태와 둘러보기 설정은 그대로/);
    assert.equal(h.els['share-open'].href, 'https://lovetree-4-0.pages.dev/t/share-1');
    assert.equal(h.els['share-open'].hidden, false);
    assert.equal(h.els['share-reel-open'].href, 'https://lovetree-4-0.pages.dev/t/share-1?reel=1', '#2251: 만든 공유의 릴 주소를 채운다');
    assert.equal(h.els['share-reel-copy'].dataset.url, 'https://lovetree-4-0.pages.dev/t/share-1?reel=1');
    assert.equal(h.stage(), 'done,done,done', '세 단계 모두 끝');
    assert.match(h.next(), /복사하거나 열어 보세요/);
  } finally { h.restore(); }
});

test('복사하면 복사했어요 안내를 role=status 자리에 띄운다', async () => {
  const h = shareHarness({clipboard: {writeText: async () => {}}});
  try {
    await h.messages.openSharePanel();
    await h.els['share-preview'].onclick();
    await h.els['share-create'].onclick();
    await h.els['share-copy'].onclick();
    assert.equal(h.els['share-copy-note'].textContent, '복사했어요.');
  } finally { h.restore(); }
});

test('#2251 만든 공유의 릴 주소를 복사할 수 있다', async () => {
  const copied = [];
  const h = shareHarness({clipboard: {writeText: async text => { copied.push(text); }}});
  try {
    await h.messages.openSharePanel();
    await h.els['share-preview'].onclick();
    await h.els['share-create'].onclick();
    await h.els['share-reel-copy'].onclick();
    assert.deepEqual(copied, ['https://lovetree-4-0.pages.dev/t/share-1?reel=1']);
    assert.match(h.els['share-copy-note'].textContent, /릴 주소를 복사했어요/);
  } finally { h.restore(); }
});

// (261116 결정) 비공개 전환 단추는 공유 판에서 정리됐다 — 링크까지 막는 완전 비공개는 무료 안내만 남는다(#830).
// 대신 둘러보기 소개 스위치가 고른 값을 discover PUT으로 저장하고 상태 줄·단추가 같은 값을 따른다.
test('둘러보기 소개 스위치: 고른 값은 discover PUT으로 저장되고 상태 줄이 따라 바뀐다', async () => {
  const h = shareHarness({});
  try {
    await h.messages.openSharePanel();
    await new Promise(r => setImmediate(r)); // paintShareDiscover의 가짜 GET 응답 한 바퀴
    assert.equal(h.els['share-disc-off'].getAttribute('aria-checked'), 'true', '기본 꺼짐(#739)은 안 함이 선택');
    assert.equal(h.els['share-disc-on'].getAttribute('aria-checked'), 'false');
    assert.equal(h.els['share-disc-off'].getAttribute('aria-checked'), 'true');
    await h.els['share-disc-on'].onclick();
    await new Promise(r => setImmediate(r)); // 다시 그리기(paintShareDiscover)의 가짜 GET 한 바퀴
    assert.deepEqual(h.requests.filter(r => r[0] === 'discover'), [['discover', 'tree1', true]], '판단은 서버에 맡긴다');
    // 스위치 뒤 상자 안 문장들(순간 수 힌트·상태 줄)이 같은 상태를 말한다(261116 2차 지적).
    assert.equal(h.els['share-disc-on'].getAttribute('aria-checked'), 'true', '켜짐은 소개가 선택');
    assert.equal(h.els['share-disc-on'].getAttribute('aria-checked'), 'true');
    assert.equal(h.els['share-disc-off'].getAttribute('aria-checked'), 'false');
    assert.match(h.els['share-feedback'].textContent, /둘러보기에 소개했어요/);
  } finally { h.restore(); }
});

function buttonsNamed(node, name, found = []) {
  if (!node || typeof node !== 'object') return found;
  if (node.textContent === name && typeof node.onclick === 'function') found.push(node);
  for (const child of node.children || []) buttonsNamed(child, name, found);
  return found;
}

function watchVisibility(h, respond) {
  const calls = [];
  const api = createShareApi({fetchImpl: async (path, init) => {
    calls.push([path, init.method, JSON.parse(init.body)]);
    return respond();
  }});
  h.shareApi.setTreeVisibility = async (...args) => {
    const result = await api.setTreeVisibility(...args);
    // 이 대역의 닫기 뒤 새 조회는 처리 전 고정 목록이 아니라 닫힌 서버 상태를 읽는다.
    if (result.ok && args[2]?.closeLinks === true) {
      h.shareApi.getTreeVisibility = async () => ({ok:true, treeId:args[0], visibility:'private', discover:false});
      h.shareApi.getTreeDiscover = async () => ({ok:true, treeId:args[0], discover:false, listed:false, pending:false});
      h.shareApi.list = async () => ({ok:true, shares:[]});
    }
    return result;
  };
  return calls;
}

test('#3213 이미 나만 보기여도 직접 선택하면 메모·영상 주소를 모두 닫고 소개와 복사도 끈다', async () => {
  const shareRows = ['book', 'video'].map(mode => ({id:mode, treeId:'tree1', status:'active', mode, view:'book'}));
  const h = shareHarness({visibility:'private', confirmAnswer:false, discoverAnswer:true, shareRows});
  try {
    const calls = watchVisibility(h, () => Response.json({treeId:'tree1', visibility:'private', discover:false, closedLinks:2}));
    await h.messages.openSharePanel();
    assert.equal(h.els['share-vis-private'].getAttribute('aria-checked'), 'true');
    assert.equal(h.els['share-vis-private'].disabled, false);
    assert.equal(buttonsNamed(h.els['share-list'], '공유 취소').length, 2);
    assert.equal(h.els['share-line-copy'].disabled, false);
    await h.els['share-vis-private'].onclick();
    assert.deepEqual(calls, [['/api/trees/tree1/visibility', 'PUT', {visibility:'private', closeLinks:true}]]);
    assert.deepEqual(h.requests, [], '링크별 취소나 별도 소개 쓰기는 없다');
    assert.equal(h.els['share-current'].hidden, true);
    assert.equal(h.els['share-current-url'].textContent, '');
    assert.equal(h.els['share-current-url'].title, '');
    assert.ok(!h.els['share-current-open'].href && !h.els['share-current-reel-open'].href);
    assert.ok(!h.els['share-current-copy'].dataset.url && !h.els['share-current-reel-copy'].dataset.url);
    assert.equal(h.els['share-line-copy'].disabled, true);
    assert.equal(buttonsNamed(h.els['share-list'], '공유 취소').length, 0);
    assert.equal(h.els['share-disc-off'].getAttribute('aria-checked'), 'true');
    assert.deepEqual(h.remembered.at(-1), ['tree1', false, false, false]);
  } finally { h.restore(); }
});

test('#3213 방금 만든 주소도 직접 나만 보기를 누르면 사라지고 새 미리보기 단계가 된다', async () => {
  const h = shareHarness();
  try {
    const calls = watchVisibility(h, () => Response.json({treeId:'tree1', visibility:'private', discover:false, closedLinks:1}));
    await h.messages.openSharePanel();
    await h.els['share-preview'].onclick();
    await h.els['share-create'].onclick();
    assert.deepEqual(calls, [], '#2729 링크 만들기로 공개 여부를 바꾸지 않는다');
    assert.equal(h.els['share-created'].hidden, false);
    assert.ok(h.els['share-url'].value);
    await h.els['share-vis-private'].onclick();
    assert.equal(h.els['share-created'].hidden, true);
    assert.equal(h.els['share-url'].value, '');
    assert.ok(!h.els['share-url'].dataset.shareId && !h.els['share-reel-copy'].dataset.url);
    assert.ok(!h.els['share-open'].href && !h.els['share-reel-open'].href);
    assert.equal(h.els['share-line-copy'].disabled, true);
    assert.equal(h.stage(), 'current,todo,todo');
    assert.equal(h.els['share-vis-private'].getAttribute('aria-checked'), 'true');
  } finally { h.restore(); }
});

test('#3213 닫기 실패 시 공개 여부·소개와 주소를 다시 읽고 확인한 주소만 남긴다', async () => {
  for (const state of ['closed', 'changed', 'unavailable']) {
    const h = shareHarness({activeShare:true, discoverAnswer:true});
    try {
      await h.messages.openSharePanel();
      assert.match(h.els['share-current-url'].textContent, /share-1$/);
      const calls = [], active = state === 'changed';
      Object.assign(h.shareApi, createShareApi({fetchImpl:async (path, init) => {
        calls.push([init.method || 'GET', path]);
        if (init.method === 'PUT') {
          if (state === 'closed') throw new Error('lost response');
          return Response.json({error:{code:'server_error'}}, {status:500});
        }
        if (state === 'unavailable') throw new Error('offline');
        if (path === '/api/shares') return Response.json({shares:active ? [{treeId:'tree1', id:'different', status:'active', view:'book'}] : []});
        if (path.endsWith('/discover')) return Response.json({treeId:'tree1', discover:active, listed:active, pending:false});
        return Response.json({treeId:'tree1', visibility:active ? 'public' : 'private', discover:active});
      }}));
      await h.els['share-vis-private'].onclick();
      assert.deepEqual(calls[0], ['PUT', '/api/trees/tree1/visibility']);
      assert.deepEqual(calls.slice(1).sort(), [['GET', '/api/shares'], ['GET', '/api/trees/tree1/discover'], ['GET', '/api/trees/tree1/visibility']]);
      assert.equal(h.els['share-current'].hidden, !active);
      assert.equal(h.els['share-current-url'].textContent, active ? 'https://lovetree-4-0.pages.dev/t/different' : '');
      assert.equal(h.els['share-line-copy'].disabled, !active);
      assert.equal(h.els['share-vis-private'].getAttribute('aria-checked'), String(state === 'closed'));
      assert.equal(h.els['share-vis-public'].getAttribute('aria-checked'), String(active));
      assert.equal(h.els['share-disc-on'].getAttribute('aria-checked'), String(active));
      assert.match(h.els['share-feedback'].textContent, /바꾸지 못했어요/);
    } finally { h.restore(); }
  }
});

async function connectShareServer(h, afterReply) {
  const owner = {productId:'share-test', subjectId:'owner'};
  const tree = createTree({subject:'공유', title:'첫 순간', date:'2026-12-01'});
  const workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({repo:workspaceRepo, productId:owner.productId});
  await workspace.write(owner, {state:{version:1, trees:[tree]}, expectedRevision:0, clientKey:'seed'});
  const service = createShareService({productId:owner.productId, workspaceRepo, shareRepo:createMemoryShareRepo(),
    visibilityRepo:createMemoryTreeVisibilityRepo(), discoverRepo:createMemoryTreeDiscoverRepo()});
  const handle = createShareHandler({productId:owner.productId, service, authenticate:async () => owner});
  window.LT41 = {tree, trees:[tree], momentId:tree.moments[0].id};
  Object.assign(h.shareApi, createShareApi({fetchImpl:async (path, {method='GET', headers, body=''}) => {
    const reply = await handle({path, method, headers, body, query:new URLSearchParams()});
    await afterReply(path, method, reply);
    return Response.json(reply.body, {status:reply.status});
  }}));
  return tree;
}

for (const elsewhere of [false, true]) {
  test(`#3213 늦은 닫기 성공이 ${elsewhere ? '다른 창' : '공유 창'}의 재공개와 새 주소를 덮지 않는다`, async () => {
    const closed = Promise.withResolvers(), release = Promise.withResolvers();
    const h = shareHarness({confirmAnswer:false});
    try {
      const tree = await connectShareServer(h, async (path, method, reply) => {
        if (path.endsWith('/visibility') && method === 'PUT' && reply.body.visibility === 'private') {
          closed.resolve(reply);
          await release.promise;
        }
      });
      const api = h.shareApi, els = h.els;
      await h.messages.openSharePanel();
      await els['share-vis-public'].onclick();
      await els['share-preview'].onclick();
      await els['share-create'].onclick();
      const old = els['share-url'].dataset.shareId;
      assert.equal((await api.read(old)).status, 200);
      const closing = els['share-vis-private'].onclick();
      assert.equal((await closed.promise).body.closedLinks, 1);
      assert.equal((await api.read(old)).status, 410);
      if (elsewhere) {
        assert.equal((await api.setTreeVisibility(tree.id, 'public')).ok, true);
        const input = {treeId:tree.id, entryMomentId:tree.moments[0].id, view:'book'};
        const {preview} = await api.preview(input);
        assert.equal((await api.create({...input, previewToken:preview.previewToken})).status, 201);
      } else {
        await els['share-vis-public'].onclick();
        if (!els['share-start-new'].hidden) els['share-start-new'].onclick();
        await els['share-preview'].onclick();
        await els['share-create'].onclick();
      }
      assert.equal((await api.setTreeDiscover(tree.id, true)).ok, true);
      const active = (await api.list()).shares.filter(row => row.status === 'active');
      assert.equal(active.length, 1);
      assert.notEqual(active[0].id, old);
      assert.equal((await api.read(active[0].id)).status, 200);
      assert.equal((await api.getTreeVisibility(tree.id)).visibility, 'public');
      release.resolve();
      await closing;
      assert.equal(els['share-vis-public'].getAttribute('aria-checked'), 'true');
      assert.equal(els['share-vis-private'].getAttribute('aria-checked'), 'false');
      assert.equal(els['share-disc-on'].getAttribute('aria-checked'), 'true');
      assert.equal(els['share-current-copy'].dataset.url, location.origin + '/t/' + active[0].id);
      assert.equal(els['share-line-copy'].disabled, false);
      assert.equal(buttonsNamed(els['share-list'], '공유 취소').length, 1);
      assert.doesNotMatch(els['share-feedback'].textContent, /나만 보기로 바꿨어요/);
    } finally { release.resolve(); h.restore(); }
  });
}

test('#3213 이전 창의 닫기가 늦게 끝나도 같은 트리의 공유 창을 다시 여는 동작은 취소되지 않는다', async () => {
  const h = shareHarness({activeShare:true});
  const close = Promise.withResolvers(), read = Promise.withResolvers(), started = Promise.withResolvers();
  try {
    await h.messages.openSharePanel();
    h.shareApi.setTreeVisibility = () => close.promise;
    const closing = h.els['share-vis-private'].onclick();
    h.els['share-panel'].close();
    h.shareApi.getTreeVisibility = () => { started.resolve(); return read.promise; };
    const opening = h.messages.openSharePanel();
    await started.promise;
    h.shareApi.getTreeVisibility = async () => ({ok:true, visibility:'public'});
    h.shareApi.list = async () => ({ok:true, shares:[{treeId:'tree1', id:'new', status:'active', view:'book'}]});
    close.resolve({ok:true, treeId:'tree1', visibility:'private', discover:false, closedLinks:1});
    await closing;
    read.resolve({ok:true, visibility:'private'});
    await opening;
    assert.equal(h.els['share-panel'].open, true);
    assert.equal(h.els['share-vis-public'].getAttribute('aria-checked'), 'true');
    assert.equal(h.els['share-current-copy'].dataset.url, location.origin + '/t/new');
    assert.deepEqual(h.calls.confirm, []);
  } finally { h.restore(); }
});

test('#3213 닫기 전에 서버가 만든 주소의 늦은 응답과 이전 미리보기는 되살아나지 않는다', async () => {
  const created = Promise.withResolvers(), release = Promise.withResolvers();
  const h = shareHarness({confirmAnswer:false});
  try {
    const tree = await connectShareServer(h, async (path, method, reply) => {
      if (path === '/api/shares' && method === 'POST') {
        created.resolve(reply);
        await release.promise;
      }
    });
    await h.messages.openSharePanel();
    await h.els['share-preview'].onclick();
    assert.equal(h.els['share-create'].disabled, false);
    const making = h.els['share-create'].onclick();
    const first = await created.promise;
    assert.equal(first.status, 201);
    assert.equal(first.body.visibility, 'private', '#2729 생성만으로 공개되지 않는다');
    const id = first.body.share.id;
    assert.equal((await h.shareApi.read(id)).status, 200);
    await h.els['share-vis-private'].onclick();
    assert.equal((await h.shareApi.read(id)).status, 410);
    release.resolve();
    await making;
    assert.equal(h.els['share-created'].hidden, true, '거둔 뒤 도착한 생성 응답을 복사할 수 없다');
    assert.equal(h.els['share-line-copy'].disabled, true);
    await h.els['share-preview'].onclick();
    assert.equal(h.els['share-create'].disabled, false);
    await h.els['share-vis-private'].onclick();
    assert.equal(h.els['share-create'].disabled, true, '서버에서 닫은 미리보기를 재사용하지 않는다');
    await h.els['share-preview'].onclick();
    await h.els['share-create'].onclick();
    const active = (await h.shareApi.list()).shares.filter(row => row.status === 'active');
    assert.equal(active.length, 1);
    assert.notEqual(active[0].id, id);
    assert.ok(h.els['share-current-url'].textContent.endsWith('/' + active[0].id));
    assert.equal((await h.shareApi.getTreeVisibility(tree.id)).visibility, 'private');
  } finally { release.resolve(); h.restore(); }
});

test('#3213 나만 보기를 직접 고르면 늦은 목록으로 이전 주소나 공개 확인을 되살리지 않는다', async () => {
  const list = Promise.withResolvers();
  const h = shareHarness({visibility:'private', activeShare:true, listWait:list.promise});
  try {
    const calls = watchVisibility(h, () => Response.json({treeId:'tree1', visibility:'private', discover:false, closedLinks:1}));
    const opening = h.messages.openSharePanel();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.els['share-panel'].open, true);
    await h.els['share-vis-private'].onclick();
    list.resolve();
    await opening;
    assert.equal(h.els['share-current'].hidden, true);
    assert.deepEqual(h.calls.confirm, []);
    assert.equal(calls.length, 1);
  } finally { list.resolve(); h.restore(); }
});

function settingsHarness(t, fetchImpl, runtime = null) {
  const h = shareHarness({activeShare:true, discoverAnswer:true, runtime});
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    h.restore();
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  });
  Object.defineProperty(globalThis, 'localStorage', {value:{getItem:() => null}, configurable:true});
  const $ = id => (h.els[id] ||= fakeElement());
  const pub = fakeElement(), priv = fakeElement();
  const row = fakeElement({dataset:{treeVisibilityTree:'tree2', treeVisibilityValue:'private'}});
  $('settings-tree-visibility-list').querySelectorAll = selector => selector === '[data-tree-visibility-value]' ? [row] : [];
  document.querySelector = () => null;
  document.querySelectorAll = selector => ({'[data-tree-manager-public]':[pub], '[data-tree-manager-private]':[priv]})[selector] || [];
  const deps = {
    $, shareApi:createShareApi({fetchImpl}), notify:text => h.calls.notify.push(text),
    member:{snapshot:() => ({owned:true})}, model:{trees:[window.LT41.tree, {id:'tree2', title:'다른 트리'}]},
    displayTreeTitle:name => name, readShelfView:() => 'shelf', readWriteTab:() => 'easy'
  };
  const boot = {
    currentPageTurn:() => 'paper', currentShareView:() => 'book', currentDateStyle:() => 'dot',
    currentNetworkView:() => 'network', currentStartPlace:() => 'home', quickAddTargetMode:() => 'current', quickAddFixedTreeId:() => ''
  };
  if (runtime) {
    Object.assign(h.shareApi, deps.shareApi);
    Object.assign(runtime, {source:'server', model:deps.model, shareApi:h.shareApi});
    createDiscoverRuntime(runtime).mount();
  }
  const settings = createSettingsDialog({deps, boot});
  return {settings, row, pub, priv, notices:h.calls.notify, share:h};
}

test('#3213 설정·트리 관리에서 주소를 닫으면 서재 소개 표시와 공유 창에 남은 주소도 비운다', async t => {
  const closed = new Set();
  const {share, settings, row, priv} = settingsHarness(t, async (path, init) => {
    const treeId = path.split('/')[3];
    if (path === '/api/shares') return Response.json({shares:closed.has('tree1') ? [] : [{treeId:'tree1', id:'share-1', status:'active', view:'book'}]});
    if (init.method === 'PUT') {
      closed.add(treeId);
      return Response.json({treeId, visibility:'private', discover:false, closedLinks:1});
    }
    const active = !closed.has(treeId);
    if (path.endsWith('/discover')) return Response.json({treeId, discover:active, listed:active, pending:false});
    return Response.json({treeId, visibility:active ? 'public' : 'private', discover:active});
  }, {});
  await share.messages.openSharePanel();
  assert.equal(share.els['share-line-copy'].disabled, false);
  share.els['share-panel'].close();
  settings.paintTreeVisibilityList();
  await row.onclick();
  assert.deepEqual(share.remembered.at(-1), ['tree2', false, false, false]);
  assert.match(share.els['share-current-url'].textContent, /share-1$/);
  await priv.onclick();
  assert.deepEqual(share.remembered.at(-1), ['tree1', false, false, false]);
  assert.equal(share.els['share-current-url'].textContent, '');
  assert.equal(share.els['share-line-copy'].disabled, true);
});

test('#3213 트리 관리와 설정 목록은 각각 고른 트리의 나만 보기에만 닫기를 붙인다', async t => {
  const calls = [];
  const h = settingsHarness(t, async (path, init) => {
    const treeId = path.split('/')[3];
    if (init.method !== 'PUT') return Response.json({treeId, visibility:'private', discover:false});
    const body = JSON.parse(init.body);
    calls.push([path, body]);
    return Response.json({treeId, visibility:body.visibility, discover:false, ...(body.closeLinks ? {closedLinks:1} : {})});
  });
  await h.settings.paintTreeManagerVisibility();
  assert.equal(h.priv.getAttribute('aria-checked'), 'true');
  await h.priv.onclick();
  await h.pub.onclick();
  await h.row.onclick();
  assert.deepEqual(calls, [
    ['/api/trees/tree1/visibility', {visibility:'private', closeLinks:true}],
    ['/api/trees/tree1/visibility', {visibility:'public'}],
    ['/api/trees/tree2/visibility', {visibility:'private', closeLinks:true}]
  ]);
  assert.equal(h.pub.getAttribute('aria-checked'), 'true', '다른 트리 설정으로 관리 중인 트리가 바뀌지 않는다');
});

test('#3213 트리 관리·설정에서 닫기 응답이 끊기면 해당 트리만 다시 읽는다', async t => {
  const calls = [];
  const h = settingsHarness(t, async (path, init) => {
    const treeId = path.split('/')[3];
    calls.push([treeId, init.method || 'GET']);
    if (init.method === 'PUT') throw new Error('offline');
    return Response.json({treeId, visibility:calls.length === 1 ? 'public' : 'private', discover:false});
  });
  await h.settings.paintTreeManagerVisibility();
  assert.equal(h.pub.getAttribute('aria-checked'), 'true');
  await h.priv.onclick();
  await h.row.onclick();
  assert.deepEqual(calls, [['tree1','GET'], ['tree1','PUT'], ['tree1','GET'], ['tree1','GET'], ['tree2','PUT'], ['tree2','GET'], ['tree2','GET']]);
  assert.equal(h.priv.getAttribute('aria-checked'), 'true');
  assert.match(h.notices.at(-1), /바꾸지 못했어요/);
});

for (const outcome of ['closed', 'changed', 'offline', 'late']) {
  test(`#3213 트리 관리 닫기 뒤 공유 창과 서재는 서버에서 다시 확인한 값만 쓴다: ${outcome}`, async t => {
    const ctx = {}, reads = [], committed = Promise.withResolvers(), release = Promise.withResolvers();
    let current = 'old';
    const h = settingsHarness(t, async (path, init) => {
      const treeId = 'tree1';
      if (init.method === 'PUT') {
        const body = JSON.parse(init.body);
        if (body.visibility === 'public') {
          current = 'new';
          return Response.json({treeId, visibility:'public', discover:true});
        }
        current = outcome === 'changed' ? 'new' : outcome === 'offline' ? 'offline' : '';
        committed.resolve(body);
        if (outcome !== 'late') throw new Error('lost');
        await release.promise;
        return Response.json({treeId, visibility:'private', discover:false, closedLinks:1});
      }
      reads.push(path);
      if (current === 'offline') throw new Error('unavailable');
      if (path === '/api/shares') return Response.json({shares:current ? [{id:current, treeId, status:'active', view:'book'}] : []});
      if (path.endsWith('/discover')) return Response.json({treeId, discover:!!current, listed:current === 'old', pending:current === 'new'});
      return Response.json({treeId, visibility:current ? 'public' : 'private', discover:!!current});
    }, ctx);
    const {els, messages} = h.share;
    ctx.rememberDiscover('tree2', true, true, false);
    await messages.openSharePanel();
    assert.deepEqual(globalThis.LT41_DISCOVER, {tree1:true, tree2:true});
    assert.equal(els['share-current-copy'].dataset.url, location.origin + '/t/old');
    reads.length = 0;
    const closing = h.priv.onclick();
    try {
      assert.deepEqual(await committed.promise, {visibility:'private', closeLinks:true});
      if (outcome === 'late') await h.pub.onclick();
    } finally { release.resolve(); await closing; }
    const active = current === 'new';
    assert.equal(els['share-current-url'].textContent, active ? location.origin + '/t/new' : '');
    assert.equal(els['share-line-copy'].disabled, !active);
    assert.equal(els['share-disc-on'].getAttribute('aria-checked'), String(active));
    assert.equal(els['share-vis-private'].getAttribute('aria-checked'), String(outcome === 'closed'));
    assert.equal(h.priv.getAttribute('aria-checked'), String(outcome === 'closed'));
    assert.equal(h.pub.getAttribute('aria-checked'), String(active));
    assert.deepEqual(globalThis.LT41_DISCOVER, {tree2:true});
    const pendingOf = (id) => ctx.pendingState.get(id);
    assert.equal(pendingOf('tree1'), outcome === 'offline' ? undefined : active);
    assert.equal(ctx.discoverOf('tree1'), outcome === 'offline' ? null : active);
    // 나만 보기로 확인되면 열린 링크가 남았는지 한 번 더 읽는다.
    assert.deepEqual(reads.sort(), ['/api/shares', '/api/trees/tree1/discover', '/api/trees/tree1/visibility', ...(outcome === 'closed' ? ['/api/trees/tree1/visibility?active=1'] : [])]);
    if (outcome === 'late') assert.deepEqual(h.notices, ['이 트리를 공개로 바꿨어요.']);
    else assert.match(h.notices.at(-1), /바꾸지 못했어요/);
    if (outcome === 'offline') {
      current = '';
      await ctx.loadDiscoverForTrees();
      assert.equal(ctx.discoverOf('tree1'), false);
      assert.deepEqual(reads.slice(3), ['/api/trees/tree1/discover']);
    }
  });
}

test('#3213 다른 트리의 설정 응답 유실은 그 트리의 소개만 갱신하고 먼저 시작한 서재 조회가 덮지 않는다', async t => {
  const ctx = {}, started = Promise.withResolvers(), gate = Promise.withResolvers(), reads = [];
  let closed = false;
  const h = settingsHarness(t, async (path, init) => {
    const treeId = path.split('/')[3];
    if (init.method === 'PUT') { closed = true; throw new Error('lost'); }
    reads.push(path);
    if (path === '/api/shares') return Response.json({shares:[{id:'keep', treeId:'tree1', status:'active', view:'book'}]});
    const discover = treeId === 'tree1' || !closed;
    if (path.endsWith('/visibility')) return Response.json({treeId, visibility:discover ? 'public' : 'private', discover});
    if (treeId === 'tree2' && !closed) { started.resolve(); await gate.promise; }
    return Response.json({treeId, discover, listed:discover, pending:false});
  }, ctx);
  await h.share.messages.openSharePanel();
  const prior = ctx.loadDiscoverForTrees();
  await started.promise;
  ctx.rememberDiscover('tree2', true, false, true);
  const pendingOf = (id) => ctx.pendingState.get(id);
  assert.equal(pendingOf('tree2'), true);
  reads.length = 0;
  h.settings.paintTreeVisibilityList();
  try { await h.row.onclick(); } finally { gate.resolve(); await prior; }
  assert.equal(ctx.discoverOf('tree2'), false);
  assert.deepEqual(globalThis.LT41_DISCOVER, {tree1:true});
  assert.deepEqual(globalThis.LT41_DISCOVER_PENDING, {});
  assert.equal(h.share.els['share-current-copy'].dataset.url, location.origin + '/t/keep');
  assert.equal(h.share.els['share-disc-on'].getAttribute('aria-checked'), 'true');
  assert.deepEqual(reads.sort(), ['/api/trees/tree2/discover', '/api/trees/tree2/visibility', '/api/trees/tree2/visibility?active=1']);
});

test('#3063 4.1 공유창은 영상만 링크를 지금 주소로 다시 쓰지 않는다', async () => {
  const video = { id: 'video-link-0001', treeId: 'tree1', status: 'active', view: 'book', mode: 'video', createdAt: '2026-12-23T09:00:00Z' };
  const memo = { id: 'memo-link-0001', treeId: 'tree1', status: 'active', view: 'book', createdAt: '2026-11-01T00:00:00Z' };
  const only = shareHarness({ shareRows: [video] });
  try {
    await only.messages.openSharePanel();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(only.els['share-current'].hidden, true, '영상만 링크는 지금 주소가 아니다');
    assert.equal((only.els['share-current-url'] && only.els['share-current-url'].textContent) || '', '');
    assert.equal(only.els['share-steps'].hidden, false, '메모 링크를 새로 만드는 단계가 나온다');
    assert.equal(only.els['share-form'].hidden, false);
    const revoke = buttonsNamed(only.els['share-list'], '공유 취소');
    assert.equal(revoke.length, 1, '영상만 링크는 목록에 남아 그 주소만 취소한다');
    await revoke[0].onclick();
    assert.deepEqual(only.requests.filter(row => row[0] === 'revoke'), [['revoke', video.id]]);
  } finally { only.restore(); }

  const both = shareHarness({ shareRows: [video, memo] });
  try {
    await both.messages.openSharePanel();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(both.els['share-current'].hidden, false);
    assert.equal(both.els['share-current-url'].textContent, 'https://lovetree-4-0.pages.dev/t/memo-link-0001', '더 최근의 영상만 링크가 있어도 지금 주소는 메모 링크다');
    assert.equal(both.els['share-steps'].hidden, true);
  } finally { both.restore(); }
});

test('#3063 4.1 비공개 트리를 공개할 때 영상만 링크를 메모 링크로 복사하지 않는다', async () => {
  const copied = [];
  const video = { id: 'video-link-0001', treeId: 'tree1', status: 'active', view: 'book', mode: 'video', createdAt: '2026-12-23T09:00:00Z' };
  const h = shareHarness({ visibility: 'private', shareRows: [video], clipboard: { writeText: async text => { copied.push(text); } } });
  try {
    await h.messages.openSharePanel();
    assert.deepEqual(h.requests.filter(row => row[0] === 'visibility'), [['visibility', 'tree1', 'public']]);
    assert.deepEqual(copied, [], '영상만 링크를 복사하지 않는다');
    assert.match(h.els['share-feedback'].textContent, /미리보고 링크를 만들면/);
  } finally { h.restore(); }
});

test('#2711 비공개 트리 공유 창: 공개 확인을 한 번 묻고, 확인하면 공개로 바꾸고 링크를 복사한다', async () => {
  const copied = [];
  const h = shareHarness({ visibility: 'private', activeShare: true, clipboard: { writeText: async text => { copied.push(text); } } });
  try {
    await h.messages.openSharePanel();
    assert.equal(h.calls.confirm.length, 1, '열자마자 한 번만 묻는다');
    assert.match(h.calls.confirm[0][0], /공개해야 링크로 볼 수 있어요/, '확인 문구에 이유가 있다');
    assert.equal(h.calls.confirm[0][1].okLabel, '공개하고 링크 복사', '확인 단추 이름');
    assert.deepEqual(h.requests.filter(r => r[0] === 'visibility'), [['visibility', 'tree1', 'public']], '확인하면 공개로 바꾼다');
    assert.deepEqual(copied, ['https://lovetree-4-0.pages.dev/t/share-1'], '바꾼 뒤 기존 링크를 복사한다');
  } finally { h.restore(); }
});

test('#2711 비공개 트리 공유 창: 확인을 취소하면 공개로 바꾸지 않고 복사하지 않는다', async () => {
  const copied = [];
  const h = shareHarness({ visibility: 'private', activeShare: true, confirmAnswer: false, clipboard: { writeText: async text => { copied.push(text); } } });
  try {
    await h.messages.openSharePanel();
    assert.equal(h.calls.confirm.length, 1, '한 번 묻는다');
    assert.deepEqual(h.requests.filter(r => r[0] === 'visibility'), [], '취소하면 공개로 바꾸지 않는다');
    assert.deepEqual(copied, [], '취소하면 링크를 복사하지 않는다');
  } finally { h.restore(); }
});

test('#2711 공유 창을 닫으면 늦은 목록이나 확인 응답이 트리를 공개하지 않는다', async () => {
  let releaseList;
  const listWait=new Promise(resolve=>{releaseList=resolve;});
  const h=shareHarness({visibility:'private',activeShare:true,listWait});
  try {
    const opening=h.messages.openSharePanel();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(h.els['share-panel'].open,true,'공유 창이 열린다');
    h.els['share-panel'].close();
    releaseList();
    await opening;
    assert.deepEqual(h.calls.confirm,[],'닫은 창에 공개 확인을 띄우지 않는다');
    assert.deepEqual(h.requests.filter(r=>r[0]==='visibility'),[],'공개 설정을 바꾸지 않는다');
  } finally { releaseList(); h.restore(); }

  let releaseConfirm;
  const answer=new Promise(resolve=>{releaseConfirm=resolve;});
  const next=shareHarness({visibility:'private',activeShare:true,confirmAnswer:answer});
  try {
    const opening=next.messages.openSharePanel();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(next.calls.confirm.length,1,'확인 창을 띄운다');
    next.els['share-panel'].close();
    releaseConfirm(true);
    await opening;
    assert.deepEqual(next.requests.filter(r=>r[0]==='visibility'),[],'닫은 뒤 늦게 확인해도 공개하지 않는다');
  } finally { releaseConfirm(false); next.restore(); }
});

// #538: '둘러보기에도 올리기' 스위치와 확인창 흐름은 공개 기본으로 바뀌면서 정리됐다.
// 둘러보기 소개는 서버가 조건(공개 && 순간 3개 이상)으로 자동 판단한다.
test('공유 창 화면에는 발견이라는 말이 없고, 단계·이유·공개 상태 틀이 있다', () => {
  assert.equal(shareHtml.includes('발견'), false, '발견 글자 0건');
  assert.match(shareHtml, /<ol id="share-steps"[^>]*aria-label="공유 단계"/);
  assert.match(shareHtml, /<li data-step="1" data-state="current"[^>]*>보여 줄 것 고르기<\/li>/);
  assert.match(shareHtml, /<li data-step="2" data-state="todo"[^>]*>미리보기<\/li>/);
  assert.match(shareHtml, /<li data-step="3" data-state="todo"[^>]*>링크 만들기<\/li>/);
  assert.match(shareHtml, /<p id="share-create-reason"[^>]*hidden[^>]*>먼저 미리보기를 확인해 주세요\.<\/p>/);
  assert.match(shareHtml, /<a id="share-open" class="share-open" target="_blank" rel="noopener" hidden[^>]*>열어 보기<\/a>/);
  assert.match(shareHtml, /<p id="share-copy-note" role="status"><\/p>/);
  assert.match(shareHtml, /공개 여부/);
  assert.match(shareHtml, /둘러보기 소개/);
  assert.match(shareHtml, /id="share-disc-off"/);
  assert.equal(shareHtml.includes('share-disc-on') && shareHtml.includes('id="share-disc-on"'), true, '소개 칸이 있다');
  assert.match(shareHtml, /id="share-disc-on"[^>]*>/);
  assert.match(shareHtml, /둘러보기 소개는 기본 꺼짐/);
  assert.equal(shareHtml.includes('링크 공유와 완전 비공개도'), false, '뜻 불명 문장은 삭제');
  assert.equal(shareHtml.includes('둘러보기에도 올리기'), false, '스위치 문구는 정리됐다');
  assert.match(shareHtml, /<details class="share-scope-more"><summary[^>]*>자세히<\/summary>/);
  // 공개되는 범위(261117 고객 의견): 공개 응답(서버 projectSharedTree)에 트리 제목·순간(메모·날짜·감정·링크)이
  // 그대로 담기고 /api/media/ 업로드 파일의 url은 빈 값으로 빠진다 — 그 사실대로 적었는지 글자로 고정한다.
  assert.match(shareHtml, /지금 트리 하나의 제목과 순간\(메모·날짜·감정·링크\)이 그대로 보여요/);
  assert.match(shareHtml, /사진·영상 파일과 다른 트리는 공개되지 않아요/);
  assert.equal(shareHtml.includes('올린 사진은 나만 볼 수 있어요'), false, '사진을 올린 적 없는 사람도 이해하게 짧게 고쳤다');
});

// #2990: 공개 트리의 마지막 공유 주소를 취소하면 서버가 둘러보기 소개도 끈다 — 한 줄로 알리고 스위치·서재 표시를 맞춘다.
test('#2990 마지막 공유 주소를 취소하면 둘러보기에서도 빠진다고 알리고 소개 스위치를 끈다', async () => {
  const h = shareHarness({ activeShare: true, discoverAnswer: true, revokeAnswer: { ok: true, share: { id: 'share-1', status: 'revoked' }, discoverStopped: true } });
  try {
    await h.messages.openSharePanel();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.els['share-disc-on'].getAttribute('aria-checked'), 'true', '처음엔 소개 켜짐');
    const actions = h.els['share-list'].children[0].children[1];
    const revoke = actions.children[1];
    assert.equal(revoke.textContent, '공유 취소');
    await revoke.onclick();
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(h.requests.filter(r => r[0] === 'revoke'), [['revoke', 'share-1']]);
    assert.equal(h.els['share-feedback'].textContent, '공유를 취소했어요. 둘러보기에서도 빠져요.', '안내 한 줄');
    assert.equal(h.els['share-disc-on'].getAttribute('aria-checked'), 'false', '소개 스위치도 꺼진다');
    assert.deepEqual(h.remembered.at(-1), ['tree1', false, false, false], '서재 표시에 꺼진 상태를 알린다');
  } finally { h.restore(); }
});

test('#2990 남은 공유 주소가 있으면 취소해도 소개는 켜진 채 남는다', async () => {
  const h = shareHarness({ activeShare: true, discoverAnswer: true, revokeAnswer: { ok: true, share: { id: 'share-1', status: 'revoked' } } });
  try {
    await h.messages.openSharePanel();
    await new Promise(resolve => setImmediate(resolve));
    const revoke = h.els['share-list'].children[0].children[1].children[1];
    await revoke.onclick();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(h.els['share-feedback'].textContent, '공유를 취소했어요. 새 요청은 즉시 차단됩니다.', '기존 안내 그대로');
    assert.equal(h.els['share-disc-on'].getAttribute('aria-checked'), 'true', '소개는 그대로');
  } finally { h.restore(); }
});
