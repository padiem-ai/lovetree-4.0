import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// 시험 정비 2차(2026-11-15): community 배선 검사는 mountCommunity를 직접 띄워 동작으로 본다.
import { mountCommunity } from '../public/v41/community-panel.mjs';
import { createSettingsDialog } from '../public/v41/shell/settings.mjs';
import { accountPresentation } from '../public/v41/header-state.mjs';

// #453 CTO 점검 1차 PR 2: 설정 창 정리(C) · 자세한 추가 파일 단추(B-2) · 빈 화면 정리(D) · 예시 책 제목(E).
// 화면 배선은 글자로, 순수 규칙은 함수로 고정한다.
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const shell = read('public/v41/shell.mjs');
const html = read('public/v41/index.html');
const css = read('public/v41/shell.css');
const notice = read('public/v41/shell/notice.mjs');
const upload = read('public/v41/private-upload.mjs');

// 둘러보기 하네스 — tests/v41-date-style-one-piece.test.mjs의 communityHarness에
// 가짜 fetch·탭 줄·빈 화면 요소·닫기 흉내를 얹은 모양.
function fakeElement(extra = {}) {
  return Object.assign({
    value: '', textContent: '', innerHTML: '', hidden: false, open: false, disabled: false, classList: { items:new Set(), add(...v){v.forEach(x=>this.items.add(x))}, remove(...v){v.forEach(x=>this.items.delete(x))}, toggle(v,on){if(on===undefined)on=!this.items.has(v);on?this.items.add(v):this.items.delete(v);return on}, contains(v){return this.items.has(v)} },
    children: [], attrs: {}, dataset: {}, className: '', style: {}, tagName: '', listeners: {},
    addEventListener(type, fn) { this.listeners[type] = fn; },
    dispatch(type) { const fn = this.listeners[type]; if (fn) fn(); },
    setAttribute(n, v) { this.attrs[n] = String(v); },
    removeAttribute(n) { delete this.attrs[n]; },
    getAttribute(n) { return this.attrs[n] ?? null; },
    focus() {},
    replaceChildren(...k) { this.children = k; },
    append(...k) { this.children.push(...k); },
    before() {}, prepend(...k) { this.children.unshift(...k); },
    insertBefore(node) { this.children.unshift(node); },
    contains(node) { return node === this || this.children.includes(node); },
    querySelector: () => fakeElement(), querySelectorAll: () => [],
    close() { this.open = false; }, showModal() { this.open = true; }
  }, extra);
}

const COMMUNITY_ITEM = {
  shareId: 's1', title: '리센느, 나의 순간들', subject: '바다의 기억', summary: '첫 기록',
  momentCount: 2, createdAt: '2026-11-01T09:30:00.000Z',
  cover: { emotion: '설렘', title: '첫 순간' }, emotions: ['설렘'],
  stats: { hearts: 3, favorites: 1, hearted: false, favored: false, reactions: { heart: 3 }, mine: [] }
};

function communityHarness({ items = [], defer = false, emptyHidden = true, confirmAnswer = true, hasOwnTree = () => false, onStartRecord = () => {}, onShareOwn = () => {} } = {}) {
  const saved = {};
  for (const key of ['window', 'document', 'location', 'addEventListener', 'fetch', 'LT41Confirm']) { saved[key] = globalThis[key]; delete globalThis[key]; }
  globalThis.addEventListener = () => {};
  globalThis.location = { origin: 'https://example.test', hostname: 'lovetree-4-0.pages.dev' };
  let resolveFetch = () => {};
  const requests = [];
  globalThis.fetch = defer
    ? url => { requests.push(String(url)); return new Promise((resolve) => { resolveFetch = resolve; }); }
    : async url => { requests.push(String(url)); return { ok: true, status: 200, json: async () => ({ items, totalVisible: items.length, nextCursor: '' }) }; };
  globalThis.LT41Confirm = {ask: async () => confirmAnswer};
  globalThis.window = {};
  const els = {};
  const get = (id) => (els[id] ||= fakeElement({ id }));
  const tab = fakeElement();
  tab.setAttribute('aria-current', 'true');
  const emptyEl = fakeElement({ hidden: emptyHidden });
  globalThis.document = {
    createElement: (tag) => fakeElement({ tagName: String(tag).toUpperCase() }),
    createElementNS: (ns, tag) => fakeElement({ tagName: String(tag).toUpperCase(), namespaceURI: String(ns) }),
    querySelectorAll: (sel) => (sel === 'nav [data-view]' ? [tab] : []),
    getElementById: (id) => (id === 'empty' ? emptyEl : null)
  };
  const dialog = fakeElement({ id: 'community-panel' });
  dialog.querySelector = (sel) => get(String(sel).replace(/^#/, ''));
  mountCommunity({
    button: get('community-menu'), dialog,
    onOpenShare: () => {}, onStartRecord, onShareOwn, hasOwnTree,
    getDateStyle: () => 'dot'
  });
  return {
    get, tab, button: get('community-menu'), dialog, requests,
    open: () => get('community-menu').onclick(),
    close: () => dialog.dispatch('close'),
    search: async () => { get('community-search-form').onsubmit({ preventDefault() {} }); await new Promise((r) => setTimeout(r, 0)); },
    searchNow: () => get('community-search-form').onsubmit({ preventDefault() {} }),
    resolveFetch: async (body) => { resolveFetch({ ok: true, status: 200, json: async () => body }); await new Promise((r) => setTimeout(r, 0)); },
    restore() { for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete globalThis[k]; else globalThis[k] = saved[k]; } }
  };
}

test('D1: 대화상자를 닫으면 빈 화면이 아닐 때만 탭의 "지금 보는 곳"을 되살린다', async () => {
  // 전: community-panel.mjs의 emptyShown 배선 글자 → 후: mountCommunity를 띄우고 열었다 닫아 본다.
  // screens.mjs가 빈 화면에서 aria-current를 전부 지우는 동작은 tests/v41-shell-screens.test.mjs가
  // createScreens로 직접 부러 본다.
  for (const c of [
    { emptyHidden: true, restored: 'true', name: '빈 화면이 아니면 원래 현재 탭을 되살린다' },
    { emptyHidden: false, restored: 'false', name: '빈 화면이면 되살리지 않는다' }
  ]) {
    const h = communityHarness({ emptyHidden: c.emptyHidden });
    try {
      h.open();
      await new Promise((r) => setTimeout(r, 0)); // 열기 때 시작된 목록 불러오기를 마친다
      assert.equal(h.tab.attrs['aria-current'], 'false', '둘러보기가 열린 동안 탭 표시를 내려놓는다');
      assert.equal(h.tab.dataset.wasCurrent, '1', '원래 현재였던 탭을 기억한다');
      h.close();
      assert.equal(h.tab.dataset.wasCurrent, undefined, '기억은 닫을 때 지운다');
      assert.equal(h.tab.attrs['aria-current'], c.restored, c.name);
      assert.equal(h.button.attrs['aria-current'], 'false', '둘러보기 단추 표시도 내려놓는다');
    } finally { h.restore(); }
  }
});

test('#1541 둘러보기 숨기기는 앱 확인 창의 취소·확인을 따른다', async () => {
  const find = (node, text) => node.textContent === text ? node : (node.children || []).map(child => find(child, text)).find(Boolean);
  for (const answer of [false, true]) {
    const h = communityHarness({items: [COMMUNITY_ITEM], confirmAnswer: answer});
    try {
      h.open();
      await new Promise(resolve => setTimeout(resolve, 0));
      const card = h.get('community-list').children.find(node => node.dataset.shareId === 's1');
      card.onclick();
      const block = find(h.get('community-preview'), '이 공개자의 트리 숨기기');
      assert.ok(block);
      await block.onclick();
      assert.equal(h.requests.some(url => url.includes('/block')), answer);
      assert.equal(h.get('community-list').children.some(node => node.dataset.shareId === 's1'), !answer);
    } finally { h.restore(); }
  }
});

test('D3: 결과가 있어도 미리보기는 닫혀 있고, 카드를 누를 때 연다', async () => {
  const empty = communityHarness({ items: [] });
  try {
    await empty.search();
    assert.equal(empty.get('community-preview').open, false, '빈 결과에서는 미리보기가 닫혀 있다');
  } finally { empty.restore(); }
  const some = communityHarness({ items: [COMMUNITY_ITEM] });
  try {
    await some.search();
    assert.equal(some.get('community-preview').open, false, '목록을 불러와도 미리보기는 열리지 않는다');
    const card=some.get('community-list').children.find(node=>node.dataset.shareId==='s1');
    assert.equal(card.tagName,'BUTTON','카드 전체가 키보드로도 열리는 단추다');
    assert.equal(card.children.some(node=>node.tagName==='BUTTON'),false,'카드 안에는 별도 액션 단추가 없다');
    card.onclick();
    assert.equal(some.get('community-preview').open,true,'카드를 누르면 미리보기가 열린다');
    const close=some.get('community-preview').children[0].children.find(node=>node.className==='community-preview-close');
    close.onclick();
    assert.equal(some.get('community-preview').open,false,'닫기 단추로 미리보기를 닫는다');
  } finally { some.restore(); }
  const loading = communityHarness({ defer: true });
  try {
    loading.searchNow();
    assert.equal(loading.get('community-preview').open, false, '불러오는 중에도 미리보기는 닫혀 있다');
    // #2824 B: 필터 없는 기본 목록은 사람 목록(GET /api/community/people)을 먼저 부른다 — 그 모양으로 답한다.
    await loading.resolveFetch({ items: [], nextCursor: null, counts: { people: 0 } });
  } finally { loading.restore(); }
});

// #1443 3단계(11-27 결정 7): 즐겨찾기는 ♡ 줄의 ⋯ 안 맨 위로 옮겼다 — 단추와 바로 아래 안내 칸 묶음(community-fav-wrap)은 그대로다.
const favWrapOf = (body) => body.children.find(node => node.className === 'community-preview-actions')
  .children.find(node => node.className === 'community-more-menu')
  .children.find(node => node.className === 'community-more-panel')
  .children.find(node => node.className === 'community-fav-wrap');

// #824 결정 7·1·2(2026-11-18): 3 미만 숫자 숨김 · 이번 주 담은 수 · '많이 담긴 순' 정렬.
test('#824: 3 미만 숫자는 라벨만 남기고, 3부터 숫자가 보인다', async () => {
  const small = communityHarness({ items: [{ ...COMMUNITY_ITEM, stats: { ...COMMUNITY_ITEM.stats, favorites: 0, hearts: 2, weeklyFavorites: 2 } }] });
  try {
    await small.search();
    const card = small.get('community-list').children.find(node => node.dataset.shareId === 's1');
    const meta = card.children.find(node => (node.className||'').split(' ').includes('community-card-meta')).attrs['aria-label']||'';
    assert.doesNotMatch(meta, /공감 2/, '공감 2는 숫자를 숨긴다');
    assert.doesNotMatch(meta, /이번 주/, '이번 주 2명도 숨긴다');
    card.onclick();
    const body = small.get('community-preview').children.find(node => node.className === 'community-preview-body');
    const fav = favWrapOf(body).children[0].textContent;
    assert.equal(fav, '즐겨찾기', '즐겨찾기 0은 라벨만 남긴다');
    const previewMeta = body.children.find(node => node.className === 'community-preview-meta').textContent;
    assert.doesNotMatch(previewMeta, /공감 2/);
  } finally { small.restore(); }
  const big = communityHarness({ items: [{ ...COMMUNITY_ITEM, stats: { ...COMMUNITY_ITEM.stats, favorites: 3, hearts: 4, weeklyFavorites: 5 } }] });
  try {
    await big.search();
    const card = big.get('community-list').children.find(node => node.dataset.shareId === 's1');
    const meta = card.children.find(node => (node.className||'').split(' ').includes('community-card-meta')).attrs['aria-label']||'';
    assert.match(meta, /공감 4/, '3 이상은 숫자를 보여 준다');
    assert.match(meta, /이번 주 5명/, '이번 주 담은 수는 3 이상일 때 따라온다');
    card.onclick();
    const body = big.get('community-preview').children.find(node => node.className === 'community-preview-body');
    const fav = favWrapOf(body).children[0].textContent;
    assert.equal(fav, '즐겨찾기 3', '즐겨찾기 3은 숫자를 보여 준다');
  } finally { big.restore(); }
});

test('#824: 정렬 고르기로 많이 담긴 순을 고르면 sort=popular로 부른다', async () => {
  const h = communityHarness({ items: [COMMUNITY_ITEM] });
  try {
    const calls = [];
    const previous = globalThis.fetch;
    globalThis.fetch = async (input) => { calls.push(String(typeof input === 'string' ? input : input.url)); return { ok: true, status: 200, json: async () => ({ items: [COMMUNITY_ITEM], totalVisible: 1, nextCursor: '' }) }; };
    h.open();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(calls.some(url => url.includes('sort=popular')), false, '기본(최신순)으로는 popular를 부르지 않는다');
    const sortSelect = h.get('community-sort');
    sortSelect.value = 'popular';
    sortSelect.onchange();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(calls.some(url => url.includes('sort=popular')), true, '많이 담긴 순을 고르면 sort=popular로 부른다');
    assert.match(h.get('community-feedback').textContent, /많이 담긴 순서예요\./, '안내 말도 정렬을 따라간다');
    globalThis.fetch = previous;
  } finally { h.restore(); }
});

test('#824·#903: 가입 7일 미만이 담기를 누르면 안내가 단추 바로 다음 줄에 뜨고, 담기에 성공하면 지워진다', async () => {
  const item = { ...COMMUNITY_ITEM, stats: { ...COMMUNITY_ITEM.stats, favorites: 5, favored: false } };
  const h = communityHarness({ items: [item] });
  try {
    const calls = [];
    let failFavorite = true;
    const previous = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = String(typeof input === 'string' ? input : input.url), method = String(init?.method || 'GET');
      calls.push(method + ' ' + url);
      if (method !== 'GET' && url.includes('/favorite')) {
        if (failFavorite === 'server') return { ok: false, status: 500, json: async () => ({ error: { code: 'server_error', message: '' } }), message: undefined };
        if (failFavorite) return { ok: false, status: 403, json: async () => ({ error: { code: 'vote_too_new', message: '가입하고 7일이 지나면 투표할 수 있어요.' } }), message: undefined };
        return { ok: true, status: 200, json: async () => ({ ok: true, stats: { ...item.stats, favored: method === 'PUT', favorites: method === 'PUT' ? 6 : 5 } }) };
      }
      return { ok: true, status: 200, json: async () => ({ items: [item], totalVisible: 1, nextCursor: '' }) };
    };
    h.open();
    await new Promise((r) => setTimeout(r, 0));
    const card = h.get('community-list').children.find(node => node.dataset.shareId === 's1');
    card.onclick();
    const body = h.get('community-preview').children.find(node => node.className === 'community-preview-body');
    const fav = favWrapOf(body).children.find(node => node.dataset.communityAction === 'favorite');
    assert.equal(fav.textContent, '즐겨찾기 5', '누르기 전에는 담지 않은 상태다');
    // #903: 안내 칸은 담기 단추 묶음 안에서 담기 단추 바로 다음 자리다 — 막히기 전에는 숨어 있다.
    // (#903 후속 2026-11-22: 반응 칩이 펼쳐져도 안내가 담기 단추 바로 다음 줄에 오게, 담기 단추 전용 아래칸(community-fav-wrap)으로 옮겼다.)
    const noteOf = (nowBody) => {
      const nowFavWrap = favWrapOf(nowBody);
      const nowFav = nowFavWrap.children.find(node => node.dataset.communityAction === 'favorite');
      return nowFavWrap.children[nowFavWrap.children.indexOf(nowFav) + 1];
    };
    const note = noteOf(body);
    assert.equal(note.className, 'community-vote-note', '안내 칸은 담기 단추 바로 다음 자리에 둔다');
    assert.equal(note.hidden, true, '막히기 전에는 안내 칸이 보이지 않는다');
    fav.onclick();
    await new Promise((r) => setTimeout(r, 0));
    assert.doesNotMatch(h.get('community-feedback').textContent, /가입하고 7일/, '투표 막힘 안내는 상태 줄에 내리지 않는다(#903 — 단추 아래 칸 하나만)');
    assert.equal(fav.textContent, '즐겨찾기 5', '막힌 담기는 하트 상태를 바꾸지 않는다');
    assert.equal(fav.attrs['aria-pressed'], 'false', '눌림 표시도 원래대로다');
    assert.equal(calls.some(call => call.startsWith('PUT ') && call.includes('/favorite')), true, '담기 요청은 서버로 나갔다');
    assert.equal(note.hidden, false, '막히면 안내 칸을 단추 바로 다음 줄에 보인다');
    // #1929 7번: 즐겨찾기를 눌렀는데 '투표'라는 말이 나오지 않게 그 일의 이름으로 안내한다(서버 문구는 그대로 둔다).
    assert.equal(note.textContent, '가입하고 7일이 지나면 즐겨찾기를 할 수 있어요.', '막힘 안내를 즐겨찾기 말로 단추 옆에 내린다');
    assert.doesNotMatch(note.textContent, /투표/, '즐겨찾기 안내에 투표라는 말이 없다');
    // 담기에 성공하면 안내는 지워진다(미리보기를 다시 그려 새 안내 칸은 숨은 채로 둔다).
    failFavorite = false;
    fav.onclick();
    await new Promise((r) => setTimeout(r, 0));
    const body2 = h.get('community-preview').children.find(node => node.className === 'community-preview-body');
    const fav2 = favWrapOf(body2).children.find(node => node.dataset.communityAction === 'favorite');
    assert.equal(fav2.textContent, '✓ 즐겨찾기 6', '성공한 담기는 하트 상태를 바꾼다');
    assert.equal(noteOf(body2).hidden, true, '담기에 성공하면 안내 칸은 다시 숨는다');
    // #1929 3번: 투표 막힘이 아닌 실패(서버 고장)도 누른 단추 아래 안내 칸에 보인다 — 맨 아래 상태 줄에만 두면
    // 위쪽 단추를 눌러도 아무 변화가 없어 보인다(예전에는 상태 줄로만 내렸다).
    failFavorite = 'server';
    const fav3 = favWrapOf(body2).children.find(node => node.dataset.communityAction === 'favorite');
    fav3.onclick();
    await new Promise((r) => setTimeout(r, 0));
    const failedNote = noteOf(h.get('community-preview').children.find(node => node.className === 'community-preview-body'));
    assert.equal(failedNote.hidden, false, '다른 실패도 단추 아래 칸에 보인다');
    assert.equal(failedNote.textContent, '요청을 처리하지 못했어요.', '다른 실패 안내 글');
    assert.notEqual(h.get('community-feedback').textContent, '요청을 처리하지 못했어요.', '같은 말을 상태 줄에 되풀이하지 않는다');
    globalThis.fetch = previous;
  } finally { h.restore(); }
});

// #886 PR 1: 코드 이전으로 지운 '이름·용량·공유 보기 이름' 글자 단정을 동작 시험으로 대체한다.
// 설정 프로필이 표시 이름을 먼저 쓰고 이메일은 한 번만 쓰는 것을 실제 모듈로 확인한다.
test('C3 동작: 설정 프로필은 표시 이름을 먼저 쓰고 이메일은 한 번만 표시한다', () => {
  const saved = { document: globalThis.document, window: globalThis.window, location: globalThis.location, localStorage: globalThis.localStorage };
  const els = new Map();
  const mk = (id = '') => ({ id, textContent: '', hidden: false, value: '', open: false, tabIndex: 0, disabled: false, dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, setAttribute() {}, getAttribute() { return null; }, replaceChildren() {}, append() {}, addEventListener() {}, removeEventListener() {}, querySelectorAll() { return []; }, querySelector() { return null; }, focus() {}, scrollIntoView() {}, closest() { return null; } });
  const $ = id => { if (!els.has(id)) els.set(id, mk(id)); return els.get(id); };
  globalThis.document = { getElementById: $, querySelectorAll: () => [], querySelector: () => null, createElement: () => mk(), addEventListener() {}, body: mk('body'), activeElement: mk(), documentElement: mk('html') };
  globalThis.window = { innerWidth: 1440, innerHeight: 900, addEventListener() {}, LT41: { tree: { id: 't1', title: '트리', moments: [] } } };
  globalThis.location = { origin: 'http://test', href: 'http://test/v41/', hash: '', search: '', assign() {} };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  try {
    const stub = new Proxy(function () {}, { get: () => stub, apply: () => stub });
    const deps = new Proxy({ $, notify() {}, accountPresentation, normalizeAccentColor: () => '', member: { snapshot: () => ({ owned: true, subject: 'u1' }), state: () => ({ prefs: { displayName: '러브', accentColor: '' } }) } }, { get(t, k) { return k in t ? t[k] : stub; } });
    // #2187: 설정 창 몫은 createSettingsDialog({deps, boot})로 나뉘었다. 부팅 판정 값(boot)은
    // settings-boot.mjs가 주지만 이 단정은 프로필 표시만 보므로 deps와 같은 대역(Stub)을 boot로 준다.
    const boot = new Proxy({}, { get: () => stub, apply: () => stub });
    const settings = createSettingsDialog({ deps, boot });
    settings.paintSettingsProfile('fan@example.com');
    assert.equal($('settings-profile-name').textContent, '러브', '표시 이름을 이메일보다 먼저 쓴다');
    assert.equal($('settings-profile-email').textContent, 'fan@example.com', '이메일은 한 번 표시한다');
    deps.member.state = () => ({ prefs: { displayName: '', accentColor: '' } });
    settings.paintSettingsProfile('fan@example.com');
    assert.equal($('settings-profile-name').textContent, '이름 없음', '표시 이름이 없으면 이름 없음으로 표시한다');
  } finally {
    for (const [key, value] of Object.entries(saved)) globalThis[key] = value;
  }
});


test('#1568 공개자 숨기기: 요청 중 중복 클릭을 막고 실패 뒤 다시 활성화한다', async () => {
  const h = communityHarness({items: [COMMUNITY_ITEM]});
  const find = (node, text) => node.textContent === text ? node : (node.children || []).map(child => find(child, text)).find(Boolean);
  const savedFetch = globalThis.fetch;
  let first, second, retry;
  const deferred = [];
  let blockRequests = 0;
  try {
    h.open();
    await new Promise(resolve => setTimeout(resolve, 0));
    const card = h.get('community-list').children.find(node => node.dataset.shareId === 's1');
    assert.ok(card);
    card.onclick();
    const block = find(h.get('community-preview'), '이 공개자의 트리 숨기기');
    assert.ok(block);
    globalThis.fetch = (url, init) => {
      if (String(url).includes('/block')) {
        blockRequests += 1;
        return new Promise(resolve => deferred.push(resolve));
      }
      return savedFetch(url, init);
    };
    const fail = () => ({ok: false, status: 503, json: async () => ({error: {message: '잠시 오류'}})});
    first = block.onclick();
    second = block.onclick();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(blockRequests, 1, '확인 및 요청이 진행되는 동안 한 번만 전송한다');
    assert.equal(block.disabled, true, '요청 중 단추 비활성화');
    for (const release of deferred.splice(0)) release(fail());
    await Promise.all([first, second]);
    assert.equal(block.disabled, false, '실패해도 단추가 다시 활성화된다');

    retry = block.onclick();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(blockRequests, 2, '실패 뒤 다시 요청할 수 있다');
    for (const release of deferred.splice(0)) release(fail());
    await retry;
    assert.equal(block.disabled, false);
  } finally {
    for (const release of deferred) release({ok: false, status: 503, json: async () => ({})});
    await Promise.allSettled([first, second, retry].filter(Boolean));
    h.restore();
  }
});

test('이슈 457 5번: 공유할 내 트리가 없으면(로그아웃·트리 0개) "내 트리 공유하기"가 "첫 트리 만들기"로 바뀐다',async()=>{
 for(const hasTree of [false,true]){
  const calls=[];
  const h=communityHarness({hasOwnTree:()=>hasTree,onStartRecord:()=>calls.push('record'),onShareOwn:()=>calls.push('share')});
  try{
   await h.search();
   const action=h.get('community-list').children[0].children[1];
   assert.equal(action.textContent,hasTree?'내 트리 공유하기':'첫 트리 만들기');
   action.onclick();
   assert.deepEqual(calls,[hasTree?'share':'record']);
  }finally{h.restore();}
 }
});

// #2440 2단계: 지역 고르기 — 기본값(기억값 우선·없으면 내 나라)·나라 목록·적은 지역 이어붙이기·랜덤 순간 지역.
function regionHarness({ remembered = null, ownCountry = '', countries = [], favorites = [], discoverByRegion = {}, momentBody = { items: [], total: 0, groups: [] } } = {}) {
  const saved = {};
  for (const key of ['window', 'document', 'location', 'addEventListener', 'fetch', 'LT41Confirm', 'localStorage', 'LT41', 'history', 'matchMedia']) { saved[key] = globalThis[key]; delete globalThis[key]; }
  globalThis.addEventListener = () => {};
  globalThis.location = { origin: 'https://example.test', hostname: 'lovetree-4-0.pages.dev', hash: '' };
  globalThis.history = { pushState() {}, replaceState() {} };
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
  const store = new Map();
  if (remembered !== null) store.set('lt41.discover.region', remembered);
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  globalThis.LT41 = ownCountry ? { prefs: { country: ownCountry } } : {};
  const created = [];
  const tab = fakeElement(); tab.setAttribute('aria-current', 'true');
  const emptyEl = fakeElement({ hidden: true });
  globalThis.document = {
    createElement: (tag) => { const node = fakeElement({ tagName: String(tag).toUpperCase() }); created.push(node); return node; },
    createElementNS: (ns, tag) => { const node = fakeElement({ tagName: String(tag).toUpperCase(), namespaceURI: String(ns) }); created.push(node); return node; },
    querySelectorAll: (sel) => (sel === 'nav [data-view]' ? [tab] : []),
    getElementById: (id) => (id === 'empty' ? emptyEl : null),
    documentElement: { lang: 'ko' },
    dispatchEvent: () => true,
    addEventListener: () => {}
  };
  const requests = [];
  globalThis.fetch = async (url) => {
    const text = String(url); requests.push(text);
    const answerFor = (answer) => ({ ok: true, status: 200, json: async () => answer });
    if (text.startsWith('/api/community/regions')) return answerFor({ ok: true, countries, totalTrees: countries.reduce((sum, c) => sum + c.count, 0) });
    if (text.startsWith('/api/community/shares')) {
      const region = new URL(text, 'https://example.test').searchParams.get('region') || '';
      return answerFor({ ok: true, groups: [], groupsAll: [], nextCursor: null, totalVisible: 0, ...(discoverByRegion[region] || {}) });
    }
    if (text.startsWith('/api/public/moments')) return answerFor({ ok: true, ...momentBody });
    return answerFor({ ok: true, items: [], totalVisible: 0, nextCursor: null });
  };
  globalThis.LT41Confirm = { ask: async () => false };
  globalThis.window = {};
  const els = {};
  const get = (id) => (els[id] ||= fakeElement({ id }));
  const dialog = fakeElement({ id: 'community-panel' });
  dialog.querySelector = (sel) => get(String(sel).replace(/^#/, ''));
  mountCommunity({ button: get('community-menu'), dialog, onOpenShare: () => {}, onStartRecord: () => {}, onShareOwn: () => {}, hasOwnTree: () => false, getDateStyle: () => 'dot', getFavoriteCountries: () => favorites });
  const tick = async () => { for (let i = 0; i < 4; i += 1) await new Promise((r) => setTimeout(r, 0)); };
  return {
    get, requests, store, tick,
    open: () => get('community-menu').onclick(),
    findByClass: (cls) => created.filter((node) => node.className === cls),
    restore() { for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete globalThis[k]; else globalThis[k] = saved[k]; } }
  };
}

test('#2440 2단계: 처음이면 내 나라로 시작하고, 고른 값은 기억하며, 적은 지역은 전 세계를 잇는다', async () => {
  const krItem = { ...COMMUNITY_ITEM, shareId: 'kr00000000000000000001' };
  const usItem = { ...COMMUNITY_ITEM, shareId: 'us00000000000000000002' };
  const worldItem = { ...COMMUNITY_ITEM, shareId: 'wo00000000000000000003' };

  // ① 기억값 없음 + 내 나라(kr) → region=mine으로 시작하고, 목록은 전 세계·내 나라·즐겨찾기 순서다.
  const first = regionHarness({
    ownCountry: 'kr',
    countries: [{ code: 'kr', count: 1 }, { code: 'us', count: 1 }, { code: 'vn', count: 1 }],
    favorites: ['kr', 'us'],
    discoverByRegion: { mine: { items: [krItem], totalVisible: 1 } }
  });
  try {
    first.open(); await first.tick();
    const firstShares = first.requests.find((url) => url.startsWith('/api/community/shares'));
    assert.equal(new URL(firstShares, 'https://example.test').searchParams.get('region'), 'mine', '처음 열면 내 나라로 시작한다');
    const options = first.findByClass('community-region-options')[0];
    assert.deepEqual(options.children.filter((row) => row.dataset.region).map((row) => row.dataset.region), ['all', 'mine', 'us'], '내 나라를 중복하지 않고 저장한 즐겨찾기만 찾기 칸 앞에 둔다');
    assert.equal(options.children.at(-1).className, 'community-region-search', '메뉴 맨 아래에 나라 찾기 입력 칸이 있다');
    assert.match(first.findByClass('community-region-trigger')[0].textContent, /내 나라/, '고르기 단추에 내 나라가 적힌다');
  } finally { first.restore(); }

  // ② 기억값(all)이 있으면 내 나라가 있어도 그 값을 먼저 쓴다.
  const remembered = regionHarness({ remembered: 'all', ownCountry: 'kr', discoverByRegion: { '': { items: [], totalVisible: 0 } } });
  try {
    remembered.open(); await remembered.tick();
    const shares = remembered.requests.find((url) => url.startsWith('/api/community/shares'));
    assert.equal(new URL(shares, 'https://example.test').searchParams.get('region'), null, '기억값(all)이 기본값보다 먼저다');
  } finally { remembered.restore(); }

  // ③ 적은 지역(us, regionFew) → 지역 카드 뒤에 안내, 그 아래 전 세계 카드가 이어진다.
  const few = regionHarness({
    remembered: 'us',
    countries: [{ code: 'us', count: 1 }],
    discoverByRegion: {
      us: { items: [usItem], totalVisible: 1, regionFew: true },
      '': { items: [worldItem], totalVisible: 5 }
    }
  });
  try {
    few.open(); await few.tick();
    const children = few.get('community-list').children;
    const noticeAt = children.findIndex((node) => node.className === 'community-region-few');
    assert.ok(noticeAt > 0, '적은 지역 안내가 지역 카드 뒤에 있다');
    assert.equal(children[noticeAt - 1].dataset.shareId, usItem.shareId, '안내 위는 지역 카드다');
    assert.equal(children[noticeAt + 1].dataset.shareId, worldItem.shareId, '안내 아래는 전 세계 카드다');
    assert.match(children[noticeAt].textContent, /아직 적어요/, '안내 문구가 있다');
  } finally { few.restore(); }
});

test('#2440 2단계: 랜덤 순간도 고른 지역으로 받는다', async () => {
  const h = regionHarness({ ownCountry: 'kr', discoverByRegion: { mine: { items: [], totalVisible: 0 } } });
  try {
    h.open(); await h.tick();
    const momentsTab = h.get('community-tab-moments');
    assert.equal(typeof momentsTab.listeners.click, 'function', '순간 탭을 누를 수 있다');
    momentsTab.dispatch('click'); await h.tick();
    const momentsCall = h.requests.find((url) => url.startsWith('/api/public/moments'));
    assert.ok(momentsCall, '순간 피드를 받는다');
    assert.equal(new URL(momentsCall, 'https://example.test').searchParams.get('region'), 'mine', '랜덤 순간도 내 나라 지역을 따른다');
  } finally { h.restore(); }
});

// #2824 B: 좁히기 없는 기본 목록은 사람 단위(GET /api/community/people)로, 찾으면 지금처럼 트리 단위로 받는다.
const PERSON_ROW = (handle, extra = {}) => ({
  owner: { handle, aiTester: false }, bio: null, treeCount: 3, lastActivityAt: '2026-11-02T09:30:00.000Z', fresh: false, representative: 'auto',
  card: { ...COMMUNITY_ITEM, shareId: 's-' + handle, owner: { handle } }, ...extra
});
function peopleFetch(calls, { people = null, peopleStatus = 200, trees = [COMMUNITY_ITEM] } = {}) {
  return async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.includes('/api/community/people')) {
      if (peopleStatus !== 200) return { ok: false, status: peopleStatus, json: async () => ({ error: { code: 'not_found' } }) };
      return { ok: true, status: 200, json: async () => people };
    }
    return { ok: true, status: 200, json: async () => ({ items: trees, totalVisible: trees.length, nextCursor: '' }) };
  };
}
const classesOf = (node) => String(node.className || '').split(' ');
const textsIn = (node) => [node, ...(node.children || []).flatMap((child) => [child, ...(child.children || [])])].map((part) => part.textContent).filter(Boolean);
const peopleCalls = (calls) => calls.filter((url) => url.includes('/api/community/people?'));
const treeCalls = (calls) => calls.filter((url) => url.includes('/api/community/shares?'));

test('#2824 B: 기본 목록은 사람 카드로 그린다 — 트리 수·겹친 가장자리·새로 온 사람·다음 사람 보기', async () => {
  const h = communityHarness();
  try {
    const calls = [];
    globalThis.fetch = peopleFetch(calls, { people: {
      items: [PERSON_ROW('moonfan', { fresh: true }), PERSON_ROW('seafan', { treeCount: 1 }), PERSON_ROW('moonfan', { card: { ...COMMUNITY_ITEM, shareId: 's-again' } })],
      nextCursor: 'next', counts: { people: 14 }
    } });
    h.open();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(peopleCalls(calls).length, 1, '좁히기가 없으면 사람 목록을 한 번 부른다');
    assert.equal(treeCalls(calls).length, 0, '사람 목록을 받았으면 트리 목록은 부르지 않는다');
    const cards = h.get('community-list').children.filter((node) => classesOf(node).includes('community-card'));
    assert.deepEqual(cards.map((node) => node.dataset.shareId), ['s-moonfan', 's-seafan'], '사람당 한 장 — 같은 사람이 또 오면 버린다');
    const [many, single] = cards;
    assert.ok(classesOf(many).includes('community-card-people'), '사람 카드 표시가 붙는다');
    assert.ok(classesOf(many).includes('community-card-stacked'), '트리가 여럿이면 겹친 가장자리를 단다');
    assert.equal(classesOf(single).includes('community-card-stacked'), false, '트리가 하나면 겹친 가장자리가 없다');
    assert.ok(textsIn(many).includes('@moonfan'), '사람 줄에 @아이디가 있다');
    assert.ok(textsIn(many).includes('트리 3개'), '사람 줄에 트리 수가 있다');
    assert.ok(textsIn(many).includes('새로 온 사람'), '새로 온 사람 표시가 있다');
    assert.equal(textsIn(single).some((text) => /^트리 \d+개$/.test(text)), false, '트리가 하나면 트리 수를 적지 않는다');
    assert.equal(textsIn(single).includes('새로 온 사람'), false, '새 사람이 아니면 표시가 없다');
    assert.match(h.get('community-feedback').textContent, /트리를 공개한 사람 14명을 찾았어요\./, '안내는 사람 수로 말한다');
    assert.equal(h.get('community-more').hidden, false);
    assert.equal(h.get('community-more').textContent, '다음 사람 보기');
    h.get('community-more').onclick();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(peopleCalls(calls).length, 2, '다음 쪽도 사람 목록으로 받는다');
    assert.match(peopleCalls(calls)[1], /cursor=next/, '받은 커서를 그대로 넘긴다');
    assert.equal(treeCalls(calls).length, 0);
  } finally { h.restore(); }
});

test('#2824 B: 찾으면 트리 카드로 받고, 사람 목록이 없는 서버면 트리 목록으로 돌아가 다시 묻지 않는다', async () => {
  const searching = communityHarness();
  try {
    const calls = [];
    globalThis.fetch = peopleFetch(calls, { people: { items: [PERSON_ROW('moonfan')], nextCursor: null, counts: { people: 1 } } });
    searching.get('community-query').value = '바다';
    await searching.search();
    assert.equal(peopleCalls(calls).length, 0, '찾을 때는 사람 목록을 부르지 않는다');
    assert.ok(treeCalls(calls).some((url) => new URL(url, 'https://example.test').searchParams.get('q') === '바다'), '찾는 말은 트리 목록으로 간다');
    const card = searching.get('community-list').children.find((node) => node.dataset.shareId === 's1');
    assert.ok(card, '트리 카드가 그려진다');
    assert.equal(classesOf(card).includes('community-card-people'), false, '트리 카드에는 사람 카드 표시가 없다');
    assert.match(searching.get('community-feedback').textContent, /공개된 트리 1개를 찾았어요\./, '안내는 트리 수로 말한다');
  } finally { searching.restore(); }
  for (const c of [
    { name: '사람 목록이 없는 서버(404)', options: { peopleStatus: 404 } },
    { name: '사람 수가 없는 다른 모양의 응답', options: { people: { items: [COMMUNITY_ITEM], totalVisible: 1, nextCursor: '' } } }
  ]) {
    const old = communityHarness();
    try {
      const calls = [];
      globalThis.fetch = peopleFetch(calls, c.options);
      old.open();
      await new Promise((r) => setTimeout(r, 0));
      const card = old.get('community-list').children.find((node) => node.dataset.shareId === 's1');
      assert.ok(card, `${c.name}: 트리 목록으로 카드를 그린다`);
      assert.equal(classesOf(card).includes('community-card-people'), false, c.name);
      assert.equal(peopleCalls(calls).length, 1, c.name);
      const sortSelect = old.get('community-sort');
      sortSelect.value = 'popular';
      sortSelect.onchange();
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(peopleCalls(calls).length, 1, `${c.name}: 못 쓰는 것을 안 뒤에는 다시 묻지 않는다`);
      assert.ok(treeCalls(calls).some((url) => url.includes('sort=popular')), `${c.name}: 정렬은 트리 목록으로 이어진다`);
    } finally { old.restore(); }
  }
});
