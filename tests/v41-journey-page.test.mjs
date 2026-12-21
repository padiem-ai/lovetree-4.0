// 첫 여정 페이지 함수 시험 (#231 후속, 2026-11-09).
// 전: public/v41/views/first-journey.html 인라인 스크립트를 정규식으로 보던 시험(8건).
// 후: public/v41/views/journey/journey-page.mjs의 createJourneyPage를 가짜 문서로 띄우고
//     셸 메시지·단계 탭·주소 복원·닫기를 실제로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeEl } from './helpers/fake-dom.mjs';
import { createJourneyPage } from '../public/v41/views/journey/journey-page.mjs';

const draftStorage = (initial = {}) => {
  const data = {...initial};
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
    removeItem: (key) => { delete data[key]; }
  };
};

function field(name, value = '') {
  const el = fakeEl({name, value, disabled: false});
  el.addEventListener = (type, fn) => { (el.listeners[type] ||= []).push(fn); };
  return el;
}

function pageHarness({hash = '', search = '', embedded = false, stored = null, parentElement = 'frame', titleWaitMs = undefined, fetchImpl = null} = {}) {
  const storage = draftStorage(stored ? {'lovetree.v41.first-journey': JSON.stringify(stored)} : {});
  const elements = {};
  const created = [];
  const make = (id, extra = {}) => {
    const el = fakeEl({id, children: [], attrs: {}, ...extra});
    el.replaceChildren = () => { el.children = []; };
    el.append = (...nodes) => { el.children.push(...nodes); };
    el.querySelectorAll = (sel) => (sel.includes('[data-pane]') ? (el.children || []).filter((c) => c.dataset?.pane) : []);
    el.focus = () => { doc.activeElement = el; };
    el.closest = () => null;
    elements[id] = el;
    return el;
  };

  const formFields = {
    subject: field('subject'), url: field('url'), note: field('note'), date: field('date'),
    reason: field('reason'), nextUrl: field('nextUrl'), nextReason: field('nextReason')
  };
  const form = make('form', {elements: formFields});
  const steps = make('steps');
  for (let i = 0; i <= 4; i += 1) {
    const li = fakeEl({dataset: {step: String(i)}, classList: fakeEl().classList});
    li.closest = (sel) => (sel === 'li[data-step]' ? li : null);
    steps.children.push(li);
  }
  const panes = [0, 1, 2, 3, 4].map((n) => make(`pane-${n}`, {dataset: {pane: String(n)}}));
  for (const id of ['error', 'eyebrow', 'headline', 'lead', 'finish-note', 'primary', 'skip', 'back',
    'grow-stage', 'grow-kicker', 'grow-count', 'grow-note', 'emotions', 'url-preview', 'next-preview',
    'close', 'restore', 'restore-question', 'restore-yes', 'restore-no', 'restore-discard', 'subject', 'url', 'reason', 'next-url',
    'visibility-public', 'visibility-private']) make(id);
  elements['visibility-public'].onclick = null;
  elements.form = form;

  const doc = fakeEl({
    body: fakeEl({dataset: {}}),
    activeElement: null,
    visibilityState: 'visible',
    getElementById: (id) => elements[id] || null,
    querySelector: (sel) => {
      const name = /^\[name="(.+)"\]$/.exec(sel);
      if (name) return formFields[name[1]] || null;
      return null;
    },
    querySelectorAll: (sel) => (sel === '[data-pane]' ? panes : []),
    createElement: (tag) => {
      const el = fakeEl({tag, children: [], dataset: {}, attrs: {}, classList: fakeEl().classList});
      el.append = (...nodes) => { el.children.push(...nodes); };
      el.replaceChildren = () => { el.children = []; };
      el.querySelectorAll = () => [];
      el.focus = () => { doc.activeElement = el; };
      created.push(el);
      return el;
    },
    listeners: {},
    addEventListener(type, fn) { (doc.listeners[type] ||= []).push(fn); }
  });

  const win = fakeEl({
    parent: embedded ? {postMessage: (msg) => calls.posted.push(msg)} : null,
    scrollTo: () => { calls.scrolled += 1; },
    localStorage: storage,
    listeners: {},
    addEventListener(type, fn) { (win.listeners[type] ||= []).push(fn); },
    LTMedia: undefined,
    fetch: fetchImpl || undefined
  });
  const calls = {
    posted: [], assigned: [], pushed: [], replaced: [], scrolled: 0,
    journal: []
  };
  const location = {
    origin: 'https://lovetree-4-0.pages.dev',
    search, hash,
    assign: (url) => calls.assigned.push(url)
  };
  const history = {
    state: {lt41Journey: 0},
    pushState: (state, _title, url) => { calls.pushed.push({state, url}); },
    replaceState: (state, _title, url) => { calls.replaced.push({state, url}); }
  };

  const page = createJourneyPage({window: win, document: doc, location, history, ...(titleWaitMs === undefined ? {} : {titleWaitMs})});
  return {page, doc, win, location, history, storage, calls, elements, formFields, steps, created,
    click: (el) => el.onclick?.(), submit: () => { (form.listeners.submit || []).forEach((fn) => fn({preventDefault() {}})); },
    send: (data) => (win.listeners.message || []).forEach((fn) => fn({origin: location.origin, source: win.parent, data})),
    stepClick: (index) => (steps.listeners.click || []).forEach((fn) => fn({target: steps.children[index]}))};
}

test('한국어 첫 여정은 저장 뒤 피어남과 이어짐 문구를 그대로 그린다', () => {
  const stored = {subject: '그날의 무대', url: 'https://example.com/a', step: 2};
  const h = pageHarness({embedded: true, search: '?step=2', stored});
  const saved = {type: 'lt41-journey-result', ok: true, treeId: 'tree-1', firstMomentId: 'moment-1'};
  h.send(saved);
  assert.equal(h.page.state.phase, 'bloom');
  assert.match(h.elements.headline.innerHTML, /피어났어요/);
  h.submit();
  assert.equal(h.page.state.step, 3);
  h.formFields.nextUrl.value = 'https://example.com/encore';
  h.submit();
  h.send(saved);
  assert.equal(h.page.state.phase, 'connected');
  assert.match(h.elements.headline.innerHTML, /이어졌어요/);
});

test('셸 안에서는 단계를 알리고 주소를 직접 쓰지 않는다', () => {
  const h = pageHarness({embedded: true, hash: '#journey/00'});
  assert.deepEqual(h.calls.posted.at(-1), {type: 'lt41-journey-step', step: 0}, '처음에 00단계를 알린다');
  h.page.state.step = 2;
  h.page.reportStep();
  assert.deepEqual(h.calls.posted.at(-1), {type: 'lt41-journey-step', step: 2});
  assert.equal(h.calls.pushed.length + h.calls.replaced.length, 0, '셸이 주소를 맡으므로 화면은 기록하지 않는다');
});

test('셸의 단계 복귀 메시지는 입력을 먼저 읽고 그 단계로 간다', () => {
  const h = pageHarness({embedded: true, hash: '#journey/00'});
  h.formFields.subject.value = '적어 둔 이름';
  h.send({type: 'lt41-journey-goto', step: 3});
  assert.equal(h.page.state.step, 3);
  assert.equal(h.page.state.draft.subject, '적어 둔 이름', '되돌아가기 전에 form을 읽어 둔다');
  assert.equal(h.page.state.phase, 'form', '복귀하면 폼 단계다');
});

test('다른 출처·다른 창의 메시지는 무시한다', () => {
  const h = pageHarness({embedded: true, hash: '#journey/00'});
  const before = h.page.state.step;
  (h.win.listeners.message || []).forEach((fn) => fn({origin: 'https://evil.example', source: h.win.parent, data: {type: 'lt41-journey-goto', step: 4}}));
  assert.equal(h.page.state.step, before);
  (h.win.listeners.message || []).forEach((fn) => fn({origin: h.location.origin, source: {}, data: {type: 'lt41-journey-goto', step: 4}}));
  assert.equal(h.page.state.step, before, '다른 창에서 온 메시지도 무시한다');
});

test('셸 안 새로고침(?step=NN)은 보관값이 있으면 그 단계로, 이미 만든 트리 아래로는 내려가지 않는다', () => {
  const stored = {subject: '그날의 무대', url: 'https://example.com/a', step: 1};
  const h = pageHarness({embedded: true, search: '?step=2', stored});
  assert.equal(h.page.state.step, 2, '주소의 단계를 읽는다');

  const made = pageHarness({embedded: true, search: '?step=1', stored: {...stored, savedTreeId: 'tree-1', savedMomentId: 'moment-1'}});
  assert.equal(made.page.state.step, 3, '이미 만든 트리는 성장 단계 아래로 내려가지 않는다');

  const none = pageHarness({embedded: true, search: '?step=3'});
  assert.equal(none.page.state.step, 0, '보관값이 없으면 00부터 시작한다');
});

test('지나온 단계 탭은 그 단계로 돌아가고, 앞 단계·폼 밖에서는 무시한다', () => {
  const h = pageHarness({hash: '#journey/03'});
  h.page.state.step = 3;
  h.page.state.phase = 'form';
  h.stepClick(1);
  assert.equal(h.page.state.step, 1, '이미 지나온 단계로만 돌아간다');
  h.page.state.step = 2;
  h.stepClick(4);
  assert.equal(h.page.state.step, 2, '앞 단계 탭은 무시한다');
  h.page.state.phase = 'bloom';
  h.stepClick(1);
  assert.equal(h.page.state.step, 2, '폼 단계가 아니면 무시한다');
});

test('단독 미리보기: 주소의 단계로 열고, 임시 보관값이 없으면 #journey/NN이어도 00부터', () => {
  const withStored = pageHarness({hash: '#journey/02', stored: {subject: '그날의 무대', url: 'https://example.com/a', step: 2}});
  assert.equal(withStored.page.state.step, 2, '보관값이 있으면 주소 단계로 연다');

  const empty = pageHarness({hash: '#journey/02'});
  assert.equal(empty.page.state.step, 0, '보관값이 없으면 00부터 시작한다');
});

test('단독 미리보기: ?step=NN으로 단계 화면을 연다', () => {
  const h = pageHarness({search: '?step=3'});
  assert.equal(h.page.state.step, 3);
  assert.equal(h.page.state.phase, 'form');
});

test('단독 미리보기: 주소 기록은 #journey/NN 규칙을 따르고 단계마다 깊이를 더한다', () => {
  const h = pageHarness({hash: ''});
  assert.deepEqual(h.calls.replaced.at(-1), {state: {lt41Journey: 0}, url: '#journey/00'}, '처음에는 00을 replace로');
  h.page.state.step = 1;
  h.page.syncHistory('push');
  assert.equal(h.calls.pushed.at(-1).url, '#journey/01');
  assert.equal(h.calls.pushed.at(-1).state.lt41Journey, 1);
  h.page.syncHistory('replace');
  assert.equal(h.calls.replaced.at(-1).url, '#journey/01', 'replace는 깊이를 더하지 않는다');
});

test('#2645 이름만 적은 초안은 버리면 사라지고 다시 열어도 안내가 없다', () => {
  const stored = {subject: '이름만 적은 초안'};
  const h = pageHarness({embedded: true, hash: '#journey/00', search: '?subject=씨앗이름', stored});
  assert.equal(h.elements.restore.hidden, false, '다시 열면 작성 중이던 첫 순간 안내가 보인다');
  assert.ok(h.elements['restore-discard'], '안내에 버리기 단추가 있다');
  h.click(h.elements['restore-discard']);
  assert.equal(h.storage.getItem('lovetree.v41.first-journey'), null, '버리면 초안이 삭제된다');
  assert.equal(h.elements.restore.hidden, true, '버린 뒤 안내는 사라진다');
  assert.equal(h.formFields.subject.value, '', '씨앗 이름까지 비운다(닫아도 다시 저장되지 않는다)');
  const raw = h.storage.getItem('lovetree.v41.first-journey');
  const reopened = pageHarness({embedded: true, hash: '#journey/00', search: '?subject=씨앗이름', stored: raw ? JSON.parse(raw) : null});
  assert.equal(reopened.elements.restore.hidden, true, '다시 열어도 안내가 없다');
});

test('닫기: 셸 안이면 메시지, 단독 미리보기면 첫 화면으로 보낸다', () => {
  const embedded = pageHarness({embedded: true, hash: '#journey/00'});
  embedded.click(embedded.elements.close);
  assert.deepEqual(embedded.calls.posted.at(-1), {type: 'lt41-journey-close'});

  const alone = pageHarness({hash: '#journey/00'});
  alone.click(alone.elements.close);
  assert.deepEqual(alone.calls.assigned, ['/v41/'], '단독 미리보기 닫기는 첫 화면');
});

test('#2947 새 트리 모드: 첫 여정 문구 대신 새 트리 만들기 문구와 공개 범위 선택(기본 나만 보기)을 보여 준다', () => {
  const h = pageHarness({embedded: true, hash: '#journey/00', search: '?mode=new'});
  assert.match(h.elements.headline.innerHTML, /새 트리를/);
  assert.equal(h.elements.headline.innerHTML.includes('처음 심어볼까요'), false, '트리가 있을 때 첫 여정 문구를 쓰지 않는다');
  assert.equal(h.elements['grow-kicker'].textContent, '새 트리 미리보기');
  assert.equal(h.elements['visibility-private'].getAttribute('aria-checked'), 'true', '기본값은 지금과 같은 나만 보기');
  assert.equal(h.elements['visibility-public'].getAttribute('aria-checked'), 'false');
  assert.equal(h.page.state.draft.visibility, 'private');

  h.click(h.elements['visibility-public']);
  assert.equal(h.page.state.draft.visibility, 'public');
  assert.equal(h.elements['visibility-public'].getAttribute('aria-checked'), 'true');
  assert.equal(h.elements['visibility-private'].getAttribute('aria-checked'), 'false');
  const stored = JSON.parse(h.storage.getItem('lovetree.v41.first-journey'));
  assert.equal(stored.visibility, 'public', '고른 공개 범위를 임시 값에 저장한다');

  // 이름을 적고 다음으로 넘어가면 첫 순간 담기 단계로 자연스럽게 이어진다.
  h.formFields.subject.value = '새 트리';
  h.submit();
  assert.equal(h.page.state.step, 1, '다음 단계는 첫 순간 담기');
  assert.match(h.elements.primary.textContent, /마음 남기기/);
  assert.equal(h.page.state.draft.visibility, 'public', '단계를 옮겨도 선택이 남는다');

  const savedDraft = JSON.parse(h.storage.getItem('lovetree.v41.first-journey'));
  assert.equal(savedDraft.visibility, 'public');
  const restored = pageHarness({embedded: true, hash: '#journey/00', search: '?mode=new', stored: savedDraft});
  restored.click(restored.elements['restore-yes']);
  assert.equal(restored.page.state.draft.visibility, 'public');
  assert.equal(restored.elements['visibility-public'].getAttribute('aria-checked'), 'true', '다시 열어도 고른 공개 범위를 보여 준다');

  // 첫 트리(트리가 하나도 없을 때)는 기존 첫 여정 문구를 그대로 둔다.
  const first = pageHarness({embedded: true, hash: '#journey/00'});
  assert.match(first.elements.headline.innerHTML, /처음 심어볼까요/);
  assert.equal(first.elements['grow-kicker'].textContent, '내 첫 트리 미리보기');
});

test('#2973 미리보기: 01·02 제목이 각각 다르고 02는 다음 순간 영상 제목을 쓴다', () => {
  const stored = {
    subject: '그날의 무대', step: 3,
    url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', nextUrl: 'https://www.youtube.com/watch?v=bbbbbbbbbbb',
    mediaTitle: '첫 번째 영상 제목', nextMediaTitle: '두 번째 영상 제목', nextReason: '댓글을 따라 찾아봤어요'
  };
  const h = pageHarness({embedded: true, hash: '#journey/03', search: '?step=3', stored});
  const titles = h.elements['grow-stage'].children
    .filter((c) => typeof c.className === 'string' && c.className.includes('moment-card'))
    .map((card) => card.children.find((c) => c.tag === 'strong')?.textContent);
  assert.deepEqual(titles, ['첫 번째 영상 제목', '두 번째 영상 제목'], '02 다음 순간 제목이 01과 같지 않다');
});

// #2995: 첫 여정에서 영상 제목이 늦게 와도 저장 전에 잠깐 기다려 실제 제목으로 저장하고,
// 끝내 늦게 오면 저장된 순간에 채워 달라고 셸에 알린다.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function deferredTitleFetch() {
  const calls = [];
  const fetchImpl = (url) => new Promise((resolve) => calls.push({ url, resolve, done: false }));
  const title = (entry, value) => { entry.done = true; entry.resolve({ ok: true, status: 200, json: async () => ({ title: value, authorName: '', thumbnailUrl: '' }) }); };
  const titleAll = (value) => { for (const entry of calls) if (!entry.done) title(entry, value); };
  return { fetchImpl, calls, title, titleAll };
}

test('#2995 첫 여정: 제목이 늦게 와도 저장 전에 기다렸다가 실제 제목으로 저장한다', async () => {
  const titles = deferredTitleFetch();
  const nextUrl = 'https://www.youtube.com/watch?v=WphuadfDC5w';
  const stored = {subject: '그날의 무대', url: 'https://www.youtube.com/watch?v=AzksjbxGa-g', savedTreeId: 'tree-1', savedMomentId: 'moment-1', step: 3, nextUrl, nextReason: '이어서 봤어요'};
  const h = pageHarness({embedded: true, search: '?step=3', hash: '#journey/03', stored, titleWaitMs: 500, fetchImpl: titles.fetchImpl});
  h.submit();
  assert.equal(h.page.state.titleWaiting, true, '제목을 기다리는 중');
  assert.equal(h.elements.primary.textContent, '제목 받는 중…');
  assert.equal(h.calls.posted.filter((m) => m.type === 'lt41-journey-save').length, 0, '제목을 기다리는 동안에는 저장하지 않는다');
  await sleep(10);
  assert.equal(titles.calls.length, 1, '제목을 한 번 요청한다');
  titles.title(titles.calls[0], '두 번째 실제 제목');
  await sleep(20);
  const save = h.calls.posted.find((m) => m.type === 'lt41-journey-save');
  assert.ok(save, '제목이 오면 저장한다');
  assert.equal(save.draft.nextMediaTitle, '두 번째 실제 제목');
  assert.equal(save.draft.mediaTitle, '', '첫 순간 제목은 건드리지 않는다');
});

test('#2995 첫 여정: 저장 뒤 도착한 영상 제목은 저장된 순간(01·03)에 채워 달라고 알린다', async () => {
  for (const sample of [
    {field: 'mediaTitle', step: 2, stored: {subject: '그날의 무대', url: 'https://www.youtube.com/watch?v=AzksjbxGa-g', step: 2}, url: 'https://www.youtube.com/watch?v=AzksjbxGa-g', result: {ok: true, treeId: 'tree-1', firstMomentId: 'moment-1', momentId: 'moment-1', connected: false}, momentId: 'moment-1'},
    {field: 'nextMediaTitle', step: 3, stored: {subject: '그날의 무대', url: 'https://www.youtube.com/watch?v=AzksjbxGa-g', savedTreeId: 'tree-1', savedMomentId: 'moment-1', step: 3, nextUrl: 'https://www.youtube.com/watch?v=WphuadfDC5w', nextReason: '이어서 봤어요'}, url: 'https://www.youtube.com/watch?v=WphuadfDC5w', result: {ok: true, treeId: 'tree-1', firstMomentId: 'moment-1', momentId: 'moment-2', connected: true}, momentId: 'moment-2'}
  ]) {
    const titles = deferredTitleFetch();
    const h = pageHarness({embedded: true, search: '?step=' + sample.step, hash: '#journey/0' + sample.step, stored: sample.stored, titleWaitMs: 10, fetchImpl: titles.fetchImpl});
    h.submit();
    await sleep(30);
    const save = h.calls.posted.find((m) => m.type === 'lt41-journey-save');
    assert.ok(save, '기다린 뒤 제목 없이 저장한다');
    assert.equal(save.draft[sample.field] || '', '', '저장 시점에는 제목이 없다');
    assert.equal(h.calls.posted.some((m) => m.type === 'lt41-journey-title'), false, '저장 전에는 채움을 알리지 않는다');
    h.send({type: 'lt41-journey-result', ...sample.result});
    assert.ok(titles.calls.length >= 1, '저장 뒤에도 제목 요청이 살아 있다');
    titles.titleAll('늦게 온 실제 제목');
    await sleep(20);
    const fill = h.calls.posted.find((m) => m.type === 'lt41-journey-title');
    assert.ok(fill, '늦게 온 제목을 채워 달라고 알린다: ' + sample.field);
    assert.deepEqual({treeId: fill.treeId, momentId: fill.momentId, url: fill.url, title: fill.mediaMetadata.title}, {treeId: 'tree-1', momentId: sample.momentId, url: sample.url, title: '늦게 온 실제 제목'});
    assert.equal(h.page.state.draft[sample.field], '늦게 온 실제 제목', '화면 미리보기 제목도 실제 제목이 된다');
  }
});

// #2995: 새 첫 여정(임시 보관값 없음)에서도 제목 칸이 없어 'undefined'를 읽지 않고, 제목을 기다렸다 저장·늦게 채운다.
test('#2995 첫 여정 빈 초안: 제목을 기다리고, 늦게 온 제목은 "undefined"가 아닌 실제 제목으로 채운다', async () => {
  const titles = deferredTitleFetch();
  const firstUrl = 'https://www.youtube.com/watch?v=AzksjbxGa-g';
  const nextUrl = 'https://www.youtube.com/watch?v=WphuadfDC5w';
  const h = pageHarness({embedded: true, hash: '#journey/00', titleWaitMs: 10, fetchImpl: titles.fetchImpl});
  h.formFields.subject.value = '그날의 무대';
  h.formFields.url.value = firstUrl;
  h.submit();
  assert.equal(h.page.state.step, 1);
  h.submit();
  assert.equal(h.page.state.step, 2);
  h.formFields.note.value = '첫 마음';
  h.submit();
  assert.equal(h.page.state.titleWaiting, true, '첫 영상 제목을 기다린다');
  await sleep(5);
  assert.ok(titles.calls.length >= 1);
  titles.title(titles.calls[0], '첫 번째 실제 제목');
  await sleep(25);
  const firstSave = h.calls.posted.find((m) => m.type === 'lt41-journey-save');
  assert.ok(firstSave);
  assert.equal(firstSave.draft.mediaTitle, '첫 번째 실제 제목');
  h.send({type: 'lt41-journey-result', ok: true, treeId: 'tree-1', firstMomentId: 'm1', momentId: 'm1', connected: false});
  h.submit();
  assert.equal(h.page.state.step, 3);

  h.formFields.nextUrl.value = nextUrl;
  h.formFields.nextReason.value = '이어서 봤어요';
  for (const fn of h.formFields.nextUrl.listeners.input || []) fn();
  h.submit();
  assert.equal(h.page.state.titleWaiting, true, '둘째 영상 제목을 기다리는 동안 제목 받는 중 상태다');
  assert.equal(h.elements.primary.textContent, '제목 받는 중…');
  const savesBeforeWait = h.calls.posted.filter((m) => m.type === 'lt41-journey-save').length;
  assert.equal(savesBeforeWait, 1, '제목을 기다리는 동안에는 둘째 저장을 보내지 않는다');
  await sleep(25);
  const saves = h.calls.posted.filter((m) => m.type === 'lt41-journey-save');
  assert.equal(saves.length, 2, '기다린 뒤 저장한다');
  assert.equal(saves[1].draft.nextMediaTitle || '', '', '저장 시점에는 제목이 비어 있다');
  assert.doesNotMatch(JSON.stringify(saves[1].draft), /"undefined"/i, "초안에 'undefined'가 없다");
  h.send({type: 'lt41-journey-result', ok: true, treeId: 'tree-1', firstMomentId: 'm1', momentId: 'm2', connected: true});
  assert.equal(h.calls.posted.some((m) => m.type === 'lt41-journey-title'), false, '제목이 오기 전에는 채움을 알리지 않는다');
  titles.title(titles.calls[titles.calls.length - 1], '둘째 실제 제목');
  await sleep(25);
  const fill = h.calls.posted.find((m) => m.type === 'lt41-journey-title');
  assert.ok(fill, '늦게 온 제목을 저장된 순간에 채워 달라고 알린다');
  assert.equal(fill.mediaMetadata.title, '둘째 실제 제목');
  assert.notEqual(fill.mediaMetadata.title, 'undefined', "'undefined'를 제목으로 보내지 않는다");
  assert.ok(h.calls.posted.every((m) => m.type !== 'lt41-journey-title' || m.mediaMetadata?.title !== 'undefined'));
});
