// 셸의 첫 여정 연결 시험 (#231 1-B③-3 후속, 2026-11-09).
// 전: shell/journey.mjs 소스를 정규식으로 보던 시험(v41-first-journey 마지막 시험).
// 후: createJourney를 가짜 DOM·history·location으로 띄우고 함수를 직접 불러 결과를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createJourney } from '../public/v41/shell/journey.mjs';
import { fakeEl } from './helpers/fake-dom.mjs';

const SCREENS = [
  ['첫 화면', 'src064-orbit.html'],
  ['내 책장', 'track32-bookshelf.html'],
  ['기억책', 'track59-sketchbook.html']
];

const DRAFT = {
  subject: '그날의 무대',
  url: 'https://www.youtube.com/watch?v=nqofkzQD19E',
  note: '우연히 보게 됐는데 하루 종일 생각났어.',
  emotion: '위로',
  date: '2026-11-07',
  reason: '다시 봐도 그 표정이 오래 남아서',
  nextUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  nextReason: '댓글을 따라 찾아봤어요',
  step: 4
};

function harness({
  owned = true, writable = true, source = 'server', current = 'src064-orbit.html',
  hash = '#home', depth = 0, trees = [{ id: 'tree-1', moments: [{ id: 'moment-1' }] }],
  modelTrees = null, setTreeVisibility = null, flushPending = null
} = {}) {
  const calls = {
    postMessage: [], replace: [], historyPush: [], historyReplace: [], go: [],
    login: [], notify: [], panel: [], show: [], choose: [], writeLocation: [], handled: [], flow: 0, applied: [], visibility: []
  };
  const els = {
    view: fakeEl({
      contentWindow: {
        postMessage: (msg) => calls.postMessage.push(msg),
        location: { replace: (url) => calls.replace.push(url) }
      }
    }),
    empty: fakeEl(),
    'community-panel': fakeEl({ open: false, close() { this.open = false; } })
  };
  const saved = {
    document: globalThis.document, history: globalThis.history,
    location: globalThis.location, window: globalThis.window
  };
  globalThis.window = globalThis;
  const state = { lt41Journey: depth };
  globalThis.location = { origin: 'https://lovetree-4-0.pages.dev', hash };
  globalThis.history = {
    get state() { return state.lt41Journey ? { lt41Journey: state.lt41Journey } : null; },
    pushState(next, _t, url) { calls.historyPush.push(url); state.lt41Journey = next?.lt41Journey ?? 0; globalThis.location.hash = url; },
    replaceState(next, _t, url) { calls.historyReplace.push(url); state.lt41Journey = next?.lt41Journey ?? 0; globalThis.location.hash = url; },
    go(n) { calls.go.push(n); }
  };
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute(n,v){this.attrs[n]=String(v)}, getAttribute(n){return this.attrs[n]??null}, append(...k){this.children.push(...k)}, querySelector(){return null}, querySelectorAll(){return []} }),  body: { classList: { add: () => {}, remove: () => {} } }, querySelectorAll: () => [] };

  const member = {
    snapshot: () => ({ owned, writable, subject: 's1' }),
    hasMoment: (treeId, momentId) => trees.some(tree => tree.id === treeId && tree.moments.some(moment => moment.id === momentId)),
    flushPending: flushPending || (async () => true),
    apply: (mode, payload, ids) => {
      calls.applied.push({ mode, payload, ids });
      return { treeId: 'tree-1', momentId: mode === 'new' ? 'moment-1' : 'moment-2' };
    }
  };
  let screen = current;

  const journey = createJourney({
    $: (id) => els[id] ?? null,
    getCurrent: () => screen,
    setCurrent: (next) => { screen = next; },
    getMember: () => member,
    getModel: () => ({ trees: modelTrees || [] }),
    getSource: () => source,
    setTreeVisibility: setTreeVisibility ? async (treeId, visibility) => {
      calls.visibility.push([treeId, visibility]);
      return setTreeVisibility(treeId, visibility);
    } : undefined,
    notify: (msg) => calls.notify.push(msg),
    openSettingsData: () => { calls.settingsData = (calls.settingsData || 0) + 1; },
    show: (next) => { calls.show.push([next]); if (typeof next === 'string') screen = next; },
    screens: SCREENS,
    choose: (...args) => { calls.choose.push(args); },
    writeLocation: () => calls.writeLocation.push(1),
    openLoginStart: (kind) => calls.login.push(kind),
    flowNavigation: () => { calls.flow += 1; },
    setHandled: (value) => calls.handled.push(value)
  });

  const restore = () => {
    globalThis.document = saved.document;
    globalThis.history = saved.history;
    globalThis.location = saved.location;
    globalThis.window = saved.window;
  };
  return { journey, els, calls, restore, screen: () => screen };
}

test('새 트리 진입: 로그아웃이면 로그인으로, 편집 불가면 안내+설정 내 데이터로 보낸다', () => {
  const out = harness({ owned: false });
  try {
    out.journey.openFirstJourney();
    assert.deepEqual(out.calls.login, ['new-tree']);
    assert.equal(out.calls.replace.length, 0, '여정 화면을 열지 않는다');
    assert.equal(out.screen(), 'src064-orbit.html');
  } finally { out.restore(); }

  const readOnly = harness({ owned: true, writable: false });
  try {
    readOnly.journey.openFirstJourney();
    assert.equal(readOnly.calls.settingsData, 1, '설정 "내 데이터"를 연다');
    assert.equal(readOnly.calls.notify.length, 1);
    assert.match(readOnly.calls.notify[0], /편집 연결이 아직 준비되지 않았어요/);
  } finally { readOnly.restore(); }
});

test('새 트리 진입: 로그인·편집 가능이면 여정 화면을 열고 주소에 트리 이름을 붙인다', () => {
  const h = harness({ hash: '#home' });
  try {
    h.journey.openFirstJourney({ subject: '그날의 무대' });
    assert.equal(h.screen(), 'first-journey.html');
    assert.equal(h.calls.replace.length, 1);
    assert.equal(h.calls.replace[0], 'https://lovetree-4-0.pages.dev/v41/views/first-journey.html?subject=%EA%B7%B8%EB%82%A0%EC%9D%98+%EB%AC%B4%EB%8C%80');
    assert.equal(h.els.view.title, '러브트리 · 첫 여정');
    assert.equal(h.els.view.hidden, false);
    assert.equal(h.els.empty.hidden, true);
    assert.equal(h.calls.flow, 1, '헤더 탭을 여정 화면에 맞춘다');
    assert.deepEqual(h.calls.historyPush, ['#journey/00'], '첫 단계를 history에 남긴다');
    assert.deepEqual(h.calls.handled, ['#journey/00']);
  } finally { h.restore(); }

  const plain = harness();
  try {
    plain.journey.openFirstJourney();
    assert.equal(plain.calls.replace[0], 'https://lovetree-4-0.pages.dev/v41/views/first-journey.html', '이름이 없으면 물음표도 없다');
  } finally { plain.restore(); }
});

test('단계 이동·복귀: #journey/NN을 남기고, 뒤로가기는 그 기록만큼 되돌린다', () => {
  const h = harness({ current: 'first-journey.html', hash: '#journey/01' });
  try {
    h.journey.openFirstJourney({ step: 3, route: true });
    assert.equal(h.calls.replace[0].endsWith('?step=3'), true, '주소의 단계로 연다');
    assert.deepEqual(h.calls.historyReplace, ['#journey/03'], '들어올 때는 새 기록을 쌓지 않는다');

    h.journey.noteJourneyStep(2);
    assert.deepEqual(h.calls.historyPush.at(-1), '#journey/02');
    // 같은 단계로 다시 쓰지 않는다(주소가 이미 #journey/02면 history를 건드리지 않는다).
    const before = h.calls.historyPush.length + h.calls.historyReplace.length;
    h.journey.noteJourneyStep(2);
    h.journey.noteJourneyStep(2, { replace: true });
    assert.equal(h.calls.historyPush.length + h.calls.historyReplace.length, before, '같은 단계는 다시 쓰지 않는다');

    const back = harness({ current: 'first-journey.html', depth: 3 });
    try {
      back.journey.closeFirstJourney();
      assert.deepEqual(back.calls.go, [-3], '주소로 들어온 여정은 기록만큼 뒤로 간다');
      assert.equal(back.screen(), 'first-journey.html', '아직 화면을 닫지 않는다');
    } finally { back.restore(); }

    const normal = harness({ current: 'first-journey.html', hash: '#journey/02' });
    try {
      normal.journey.closeFirstJourney();
      assert.equal(normal.screen(), 'src064-orbit.html', '직접 연 여정은 첫 화면으로 닫는다');
      assert.deepEqual(normal.calls.historyReplace.at(-1), '#home');
    } finally { normal.restore(); }
  } finally { h.restore(); }
});

test('저장: 로그인·편집 가능·연결 상태에 따라 apply 인자와 응답이 달라진다', () => {
  const cases = [
    {
      name: '로그아웃',
      opts: { owned: false, source: 'example' },
      expect: { ok: false, message: /로그인한 뒤/ }
    },
    {
      name: '편집 불가',
      opts: { owned: true, writable: false, source: 'server' },
      expect: { ok: false, message: /편집 연결이 아직 준비되지 않았어요/ }
    }
  ];
  for (const c of cases) {
    const h = harness(c.opts);
    try {
      h.journey.saveFirstJourney(DRAFT);
      const reply = h.calls.postMessage.at(-1);
      assert.equal(reply.type, 'lt41-journey-result');
      assert.equal(reply.ok, c.expect.ok, c.name);
      assert.match(reply.message, c.expect.message, c.name);
      assert.equal(h.calls.applied.length, 0, '저장하지 않는다');
    } finally { h.restore(); }
  }

  const connected = harness({});
  try {
    connected.journey.saveFirstJourney(DRAFT);
    assert.deepEqual(connected.calls.applied.map((a) => a.mode), ['new', 'add'], '트리+첫 순간 뒤 이어진 순간');
    assert.deepEqual(connected.calls.applied[1].ids, { treeId: 'tree-1', momentId: 'moment-1' });
    const reply = connected.calls.postMessage.at(-1);
    assert.deepEqual(
      { ok: reply.ok, treeId: reply.treeId, firstMomentId: reply.firstMomentId, momentId: reply.momentId, connected: reply.connected },
      { ok: true, treeId: 'tree-1', firstMomentId: 'moment-1', momentId: 'moment-2', connected: true }
    );
  } finally { connected.restore(); }

  const single = harness({});
  try {
    single.journey.saveFirstJourney({ ...DRAFT, nextUrl: '', nextReason: '', skipped: true });
    assert.deepEqual(single.calls.applied.map((a) => a.mode), ['new'], '다음 링크가 없으면 첫 순간만');
    assert.equal(single.calls.postMessage.at(-1).connected, false);
  } finally { single.restore(); }

  const broken = harness({});
  try {
    broken.journey.saveFirstJourney({ ...DRAFT, url: 'ftp://example.com/a.png' });
    const reply = broken.calls.postMessage.at(-1);
    assert.equal(reply.ok, false);
    assert.match(reply.message, /http 또는 https/);
  } finally { broken.restore(); }
});

test('#2947 트리가 이미 있으면 새 트리 만들기 문구로 열고, 공개 범위 선택을 서버에 저장한다', async () => {
  const h = harness({ modelTrees: [{ id: 'tree-1', moments: [{ id: 'moment-1' }] }] });
  try {
    h.journey.openFirstJourney();
    assert.equal(h.screen(), 'first-journey.html');
    assert.equal(h.calls.replace[0], 'https://lovetree-4-0.pages.dev/v41/views/first-journey.html?mode=new', '트리가 있으면 새 트리 모드로 연다');
    assert.equal(h.els.view.title, '러브트리 · 새 트리 만들기');
  } finally { h.restore(); }

  const privateSave = harness({ modelTrees: [{ id: 'tree-0' }] });
  try {
    privateSave.journey.saveFirstJourney({ ...DRAFT, visibility: 'private' });
    assert.equal(privateSave.calls.postMessage.at(-1).ok, true);
    assert.equal(privateSave.calls.visibility.length, 0, '기본값 나만 보기는 서버 기본값이라 따로 부르지 않는다');
  } finally { privateSave.restore(); }

  const publicSave = harness({ modelTrees: [{ id: 'tree-0' }], setTreeVisibility: async () => ({ ok: true }) });
  try {
    await publicSave.journey.saveFirstJourney({ ...DRAFT, visibility: 'public' });
    assert.deepEqual(publicSave.calls.visibility, [['tree-1', 'public']], '공개 선택을 기존 공개 API로 저장한다');
    assert.equal(publicSave.calls.postMessage.at(-1).ok, true);
    assert.equal(publicSave.calls.postMessage.at(-1).firstMomentId, 'moment-1', '첫 순간까지 함께 저장한다');
  } finally { publicSave.restore(); }

  const failedPublic = harness({ modelTrees: [{ id: 'tree-0' }], setTreeVisibility: async () => { throw new Error('visibility'); } });
  try {
    await failedPublic.journey.saveFirstJourney({ ...DRAFT, visibility: 'public' });
    assert.equal(failedPublic.calls.postMessage.at(-1).ok, true, '공개 전환이 실패해도 만든 트리는 알린다');
    assert.match(failedPublic.calls.notify.at(-1), /공개 범위를 저장하지 못했어요/);
  } finally { failedPublic.restore(); }
});

test('기억책 열기: 그 트리에 그 순간이 있을 때만 책장으로 넘어간다', () => {
  const ok = harness({ current: 'first-journey.html' });
  try {
    ok.journey.openJourneyBook({ treeId: 'tree-1', firstMomentId: 'moment-1' });
    assert.equal(ok.screen(), 'track59-sketchbook.html');
    assert.deepEqual(ok.calls.choose.at(-1), ['tree-1', 'moment-1']);
    assert.equal(ok.calls.show.length, 1);
    assert.equal(ok.calls.writeLocation.length, 1);
    assert.equal(ok.journey.saved(), true);
  } finally { ok.restore(); }

  const missing = harness({ current: 'first-journey.html' });
  try {
    missing.journey.openJourneyBook({ treeId: 'tree-1', firstMomentId: 'moment-9' });
    assert.equal(missing.screen(), 'first-journey.html', '없는 순간이면 그대로 둔다');
    assert.equal(missing.calls.choose.length, 0);
  } finally { missing.restore(); }
});

test('마치기·떠나기: 저장 뒤에는 첫 화면으로, 도중에 나가면 돌아올 화면으로', () => {
  const done = harness({ current: 'first-journey.html' });
  try {
    done.journey.finishJourney();
    assert.equal(done.calls.show.at(-1)[0], 'src064-orbit.html');
    assert.deepEqual(done.calls.historyReplace.at(-1), '#home');
    assert.equal(done.journey.saved(), false, '완료하면 저장 표시를 지운다');
  } finally { done.restore(); }

  const fromShelf = harness({ current: 'first-journey.html' });
  try {
    fromShelf.journey.openFirstJourney();          // 내 책장에서 열면 돌아올 곳이 책장이 된다
    fromShelf.journey.leaveJourney();
    assert.equal(fromShelf.calls.show.at(-1)[0], 'src064-orbit.html', '첫 화면에서 열었으면 첫 화면으로');
    assert.equal(fromShelf.calls.handled.at(-1), '#journey/00');
  } finally { fromShelf.restore(); }
});

// ── 주소 처리와 첫 여정의 조합 (6차, 2026-11-09) ─────────────────────────────
// 전: shell/location.mjs·journey.mjs 소스를 정규식으로 보던 시험(v41-journey-history 7번).
// 후: createLocation을 createJourney와 함께 띄우고 popstate·hashchange를 실제로 발생시킨다.
import { createLocation } from '../public/v41/shell/location.mjs';
import { fakeBrowser } from './helpers/fake-dom.mjs';

function browserHarness({hash = '#home', current = 'first-journey.html', saved = false} = {}) {
  const browser = fakeBrowser({hash});
  const moves = {goto: [], open: [], finish: 0, leave: 0, setCurrent: [], choose: [], notify: [], show: [], handled: [], startMember: 0, publicRoute: []};
  let screen = current;
  const locationApi = createLocation({
    $: () => null,
    getCurrent: () => screen,
    setCurrent: (next) => { screen = next; moves.setCurrent.push(next); },
    getMember: () => ({snapshot: () => ({owned: true, subject: 's1'})}),
    getSource: () => 'server',
    getActiveShareId: () => null,
    setHandled: (value) => moves.handled.push(value),
    getHandled: () => moves.handled.at(-1),
    show: (...args) => moves.show.push(args),
    choose: (...args) => moves.choose.push(args),
    notify: (msg) => moves.notify.push(msg),
    startMember: () => { moves.startMember += 1; },
    showPublicRoute: (route) => moves.publicRoute.push(route),
    journey: {saved: () => saved},
    gotoJourneyStep: (step) => moves.goto.push(step),
    openFirstJourney: (args) => moves.open.push(args),
    finishJourney: () => { moves.finish += 1; },
    leaveJourney: () => { moves.leave += 1; },
    getModel: () => ({trees: []})
  });
  return {browser, moves, locationApi, screen: () => screen, restore: () => browser.restore()};
}

test('popstate/hashchange 표: 여정 안이면 단계 복귀·닫기, 저장 뒤면 첫 화면, 닫혀 있으면 무시', () => {
  const cases = [
    {name: '여정 안 · 단계 기록', hash: '#journey/01', current: 'first-journey.html', saved: false, event: 'popstate', want: {goto: [1]}},
    {name: '여정 안 · 마지막 단계', hash: '#journey/04', current: 'first-journey.html', saved: false, event: 'hashchange', want: {goto: [4]}},
    {name: '여정 안 · 바깥 주소', hash: '#home', current: 'first-journey.html', saved: false, event: 'popstate', want: {leave: 1}},
    {name: '여정 안 · 저장 뒤 단계 기록', hash: '#journey/04', current: 'first-journey.html', saved: true, event: 'popstate', want: {finish: 1}},
    {name: '여정 밖 · 단계 기록(새로고침·직접 주소)', hash: '#journey/02', current: 'src064-orbit.html', saved: false, event: 'popstate', want: {open: [{step: 2, route: true}]}},
    {name: '여정 밖 · 다른 해시', hash: '#book', current: 'track59-sketchbook.html', saved: false, event: 'popstate', want: {setCurrent: ['track59-sketchbook.html']}}
  ];
  for (const c of cases) {
    const h = browserHarness({hash: c.hash, current: c.current, saved: c.saved});
    try {
      h.browser.fire(c.event);
      const got = {goto: h.moves.goto, open: h.moves.open, finish: h.moves.finish, leave: h.moves.leave};
      const want = {goto: [], open: [], finish: 0, leave: 0, ...c.want};
      assert.deepEqual(got, {goto: want.goto, open: want.open, finish: want.finish, leave: want.leave}, c.name);
      if (want.setCurrent) assert.deepEqual(h.moves.setCurrent, want.setCurrent, c.name);
      assert.deepEqual(h.moves.handled.at(-1), c.hash, `${c.name}: 같은 주소를 다시 처리하지 않도록 기억한다`);
    } finally { h.restore(); }
  }
});

test('이미 처리한 주소는 popstate가 다시 와도 한 번만 처리한다', () => {
  const h = browserHarness({hash: '#journey/01', current: 'first-journey.html'});
  try {
    h.browser.popstate();
    h.browser.popstate();
    h.browser.hashchange();
    assert.deepEqual(h.moves.goto, [1], '단계 이동은 한 번뿐');
  } finally { h.restore(); }
});

test('popstate·hashchange 감시를 실제로 건다', () => {
  const h = browserHarness({hash: '#home'});
  try {
    assert.equal(typeof h.browser.listeners.popstate?.[0], 'function', 'popstate 감시');
    assert.equal(typeof h.browser.listeners.hashchange?.[0], 'function', 'hashchange 감시');
  } finally { h.restore(); }
});

test('여정 화면과 셸이 주고받는 메시지: 단계 알림은 주소 기록으로, 복귀 지시는 화면으로', () => {
  // createJourney가 실제로 postMessage하는지 본다(3차 표의 보완).
  const j = harness({current: 'first-journey.html', hash: '#journey/01'});
  try {
    j.journey.gotoJourneyStep(3);
    const message = j.calls.postMessage.at(-1);
    assert.deepEqual(message, {type: 'lt41-journey-goto', step: 3}, '단계 복귀는 화면에 지시한다');
    j.journey.noteJourneyStep(3);
    assert.equal(j.calls.historyPush.at(-1), '#journey/03');
  } finally { j.restore(); }
});

// #2995: 첫 여정 저장 뒤 늦게 도착한 영상 제목은 기존 backfillTitles 길로 저장된 순간의 자동 제목을 실제 제목으로 바꾼다.
test('#2995 첫 여정 셸: 늦게 온 영상 제목을 backfillTitles로 저장된 순간에 채운다', () => {
  const h = harness({current: 'first-journey.html'});
  try {
    const filled = h.journey.fillJourneyTitle({treeId: 'tree-1', momentId: 'moment-2', url: 'https://www.youtube.com/watch?v=WphuadfDC5w', mediaMetadata: {title: '늦게 온 실제 제목'}});
    assert.equal(filled, true);
    const call = h.calls.applied.at(-1);
    assert.equal(call.mode, 'backfillTitles');
    assert.deepEqual(call.payload, {items: [{treeId: 'tree-1', momentId: 'moment-2', url: 'https://www.youtube.com/watch?v=WphuadfDC5w', mediaMetadata: {title: '늦게 온 실제 제목'}}]});
    assert.equal(h.journey.fillJourneyTitle({treeId: 'tree-1', momentId: 'moment-2', url: 'https://www.youtube.com/watch?v=WphuadfDC5w', mediaMetadata: {title: '  '}}), false, '빈 제목은 넘기지 않는다');
    assert.equal(h.calls.applied.length, 1);
  } finally { h.restore(); }

  const shared = harness({current: 'first-journey.html', source: 'share'});
  try {
    assert.equal(shared.journey.fillJourneyTitle({treeId: 'tree-1', momentId: 'moment-2', url: 'https://www.youtube.com/watch?v=WphuadfDC5w', mediaMetadata: {title: '제목'}}), false, '둘러보기 자료에는 저장하지 않는다');
    assert.equal(shared.calls.applied.length, 0);
  } finally { shared.restore(); }
});
