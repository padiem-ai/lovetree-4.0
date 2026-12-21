import test from 'node:test';
import assert from 'node:assert/strict';
// #231 1-B②-2: 옮긴 헤더 함수를 직접 불러 결과를 본다(소스 글자 시험이 아니라 최소 가짜 DOM).
import { createHeader } from '../public/v41/shell/header.mjs';
import { createAuth } from '../public/v41/shell/auth.mjs';

function fakeEl(extra = {}) {
  return {
    hidden: false,
    title: '',
    textContent: '',
    dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    querySelectorAll: () => [],
    querySelector: () => null,
    attrs: {},
    setAttribute(name, value) { this.attrs[name] = String(value); },
    removeAttribute(name) { delete this.attrs[name]; },
    getAttribute(name) { return this.attrs[name] ?? null; },
    focus() {},
    ...extra
  };
}

function harness({ owned = false, trees = 0, tree = null, source = 'example', current = 'src064-orbit.html', dirty = false, accountApi = null, subject = 's1', cachedName = '' } = {}) {
  const els = {
    'tree-views': fakeEl(),
    'record-menu': fakeEl(),
    'source-label': fakeEl(),
    'write-menu': fakeEl(),
    'share-menu': fakeEl(),
    'account-entry': fakeEl(),
    'account-avatar': fakeEl({ hidden: true }),
    'account-email': fakeEl(),
    'account-popover': fakeEl({ hidden: true }),
    'account-settings-ops': fakeEl(),
    'account-logout': fakeEl(),
    'account-journal': fakeEl(),
    'server': fakeEl(),
    'logout': fakeEl()
  };
  const saved = { document: globalThis.document, sessionStorage: globalThis.sessionStorage, localStorage: globalThis.localStorage };
  const store = new Map();
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  // 직전 동그라미 글자(lt41.avatarLetter)는 localStorage에 한 글자로 남는다(#465 4) — 가짜 저장소를 직접 본다.
  globalThis.localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key)
  };
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute(n,v){this.attrs[n]=String(v)}, getAttribute(n){return this.attrs[n]??null}, append(...k){this.children.push(...k)}, querySelector(){return null}, querySelectorAll(){return []} }),  querySelectorAll: () => [] , body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, dataset: {} } };
  globalThis.window = globalThis;
  globalThis.LT41 = tree ? { tree } : null;
  let tips = 0;
  let ownedState = owned;
  const member = { snapshot: () => ({ owned: ownedState, writable: true, dirty, subject }) };
  const header = createHeader({
    $: id => els[id] ?? null,
    navBar: null,
    getMember: () => (owned === null ? null : member),
    getModel: () => (trees === null ? null : { trees: Array.from({ length: trees }, (_, i) => ({ id: 't' + i })) }),
    getSource: () => source,
    getCurrent: () => current,
    accountApi: accountApi ?? { account: async () => ({ ok: false }) },
    getCachedName: () => cachedName,
    delegate: { syncTreeTips: () => { tips += 1; } }
  });

  const restore = () => {
    globalThis.document = saved.document;
    globalThis.sessionStorage = saved.sessionStorage;
    if (saved.sessionStorage === undefined) delete globalThis.sessionStorage;
    globalThis.localStorage = saved.localStorage;
    if (saved.localStorage === undefined) delete globalThis.localStorage;
    delete globalThis.LT41;
  };
  return { header, els, store, tips: () => tips, setOwned: (value) => { ownedState = value; }, restore };
}

test('flowNavigation: 로그아웃에서도 화면 탭을 유지하고 트리 선택만 숨긴다', () => {
  const h = harness({ owned: false, trees: 0, tree: null });
  try {
    h.header.flowNavigation();
    assert.equal(h.els['tree-views'].hidden, false, '서재·책·보드·지도 화면 탐색 유지(#1231)');
    // #222: 로그아웃은 트리 선택도 숨긴다(글자는 다음 로그인을 위해 '트리 고르기'로 남겨 둔다).
    assert.equal(h.els['record-menu'].hidden, true, '트리 선택은 숨김');
    assert.equal(h.els['source-label'].textContent, '트리 고르기');
    assert.equal(h.els['write-menu'].hidden, true, '순간 남기기도 숨김(#222)');
    assert.equal(h.els['share-menu'].hidden, true, '공유는 숨김');
    assert.equal(h.tips(), 1, '말풍선 동기화를 부른다');
  } finally {
    h.restore();
  }
});

test('flowNavigation: 트리가 있으면 탭·트리 이름·공유가 모두 열린다', () => {
  const tree = { id: 't0', title: '리센느', moments: [] };
  const h = harness({ owned: true, trees: 1, tree, source: 'server' });
  try {
    h.header.flowNavigation();
    assert.equal(h.els['tree-views'].hidden, false, '트리 보기 탭 표시');
    assert.equal(h.els['source-label'].textContent, '리센느');
    assert.equal(h.els['record-menu'].getAttribute('aria-label'), '트리: 리센느, 트리 바꾸기');
    assert.equal(h.els['share-menu'].hidden, false, '공유 표시');
    assert.equal(h.els['record-menu'].hidden, true);
  } finally {
    h.restore();
  }
});

test('flowNavigation: 방문자는 공용 탭을 쓰고 트리 선택·쓰기만 숨긴다', () => {
  const tree = { id: 't0', title: '리센느', moments: [] };
  const h = harness({ owned: false, trees: 1, tree, source: 'share' });
  try {
    h.header.flowNavigation();
    assert.equal(h.els['tree-views'].hidden, false, '공용 책·보드·지도 탭 표시');
    assert.equal(h.els['record-menu'].hidden, true, '트리 선택도 숨김');
    assert.equal(h.els['write-menu'].hidden, true);
    assert.equal(h.els['share-menu'].hidden, true);
  } finally {
    h.restore();
  }
});

test('renderAccount: 로그아웃은 로그인 알약, 로그인은 첫 글자 동그라미', () => {
  const out = harness({ owned: false });
  try {
    out.header.renderAccount();
    assert.equal(out.els['account-entry'].hidden, false);
    assert.equal(out.els['account-entry'].textContent, '로그인');
    assert.equal(out.els['account-avatar'].hidden, true);
  } finally {
    out.restore();
  }
  const inn = harness({ owned: true });
  try {
    inn.header.renderAccount();
    assert.equal(inn.els['account-entry'].hidden, true);
    assert.equal(inn.els['account-avatar'].hidden, false);
    assert.ok(inn.els['account-avatar'].getAttribute('aria-label'), 'aria-label 을 채운다');
  } finally {
    inn.restore();
  }
});

test('closeAccountMenu: 열려 있을 때만 닫는다', () => {
  const h = harness({ owned: true });
  try {
    h.els['account-popover'].hidden = false;
    h.header.closeAccountMenu();
    assert.equal(h.els['account-popover'].hidden, true);
  } finally {
    h.restore();
  }
});

// #368 1·2 + #2921: 계정 메뉴와 머리줄 단추의 글자·제목·읽기 이름에는 이메일 주소를 쓰지 않는다.
test('renderAccount: 이메일이 있어도 머리줄 단추·계정 메뉴의 글자·제목·읽기 이름에 이메일이 없다', async () => {
  const email = 'kimbs5993+tutorial02@example.com';
  const h = harness({
    owned: true,
    accountApi: { account: async () => ({ ok: true, confirmKind: 'email', email }) }
  });
  try {
    await h.header.loadAccountEmail();
    assert.equal(h.els['account-email'].textContent, '내 계정', '메뉴 이름은 내 계정');
    assert.equal(h.els['account-email'].title, '내 계정', '제목에도 이메일이 없다');
    assert.equal(h.els['account-email'].getAttribute('aria-label'), null, '읽기 이름은 글자·제목으로 충분해 따로 덮지 않는다');
    const shown = [h.els['account-email'].textContent, h.els['account-email'].title, h.els['account-email'].getAttribute('aria-label') || ''].join(' ');
    assert.ok(!shown.includes(email) && !shown.includes('@'), '계정 메뉴 글자·제목·읽기 이름에 이메일 형태가 없다');
    assert.equal(h.els['account-avatar'].textContent, 'K', '동그라미 글자 = 이메일 첫 글자(대문자)');
    assert.equal(h.els['account-avatar'].getAttribute('aria-label'), '내 계정 메뉴, 내 계정으로 로그인됨');
    assert.ok(!h.els['account-avatar'].getAttribute('aria-label').includes('@'));
    assert.ok(!h.els['account-avatar'].title.includes('@'));
  } finally {
    h.restore();
  }
});

// #368 보완 2: subject(usr_…) 첫 글자는 동그라미에 쓰지 않는다 — 이메일이 없으면 점으로 안전하게 둔다.
test('renderAccount: 이메일이 없으면 subject를 쓰지 않고 점·내 계정으로 둔다', () => {
  const h = harness({ owned: true, subject: 'usr_member_abc' });
  try {
    h.header.renderAccount();
    assert.equal(h.els['account-email'].textContent, '내 계정', '이메일 없을 때 표시는 내 계정');
    assert.equal(h.els['account-avatar'].textContent, '나', 'subject 첫 글자는 동그라미가 아니다 — 이름·이메일이 없으면 나');
    assert.equal(h.els['account-avatar'].getAttribute('aria-label'), '내 계정 메뉴, 내 계정으로 로그인됨');
  } finally {
    h.restore();
  }
});

// #368 보완 1: 이메일을 메뉴를 열 때가 아니라 로그인 직후(updateAccountControls) 불러온다.
test('updateAccountControls: 로그인 직후 계정 API를 불러 동그라미·라벨이 이메일을 쓰게 한다', async () => {
  const email = 'fay@example.test';
  let calls = 0;
  const h = harness({ owned: true, accountApi: { account: async () => { calls += 1; return { ok: true, confirmKind: 'email', email }; } } });
  try {
    h.header.updateAccountControls();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(calls, 1, '메뉴를 열기 전에 한 번 부른다');
    assert.equal(h.els['account-email'].textContent, '내 계정', '메뉴를 열지 않아도 이름은 내 계정(#2921)');
    assert.equal(h.els['account-email'].title, '내 계정', '제목에도 이메일이 없다');
    assert.equal(h.els['account-avatar'].textContent, 'F');
    assert.ok(!h.els['account-avatar'].getAttribute('aria-label').includes(email));
    h.header.openAccountMenu();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(calls, 1, '이미 받았으면 메뉴를 열 때 다시 부르지 않는다');
  } finally {
    h.restore();
  }
});

test('updateAccountControls: 이메일 없는 계정은 한 번만 부르고, 실패했을 때는 다시 시험한다', async () => {
  let calls = 0;
  const none = harness({ owned: true, accountApi: { account: async () => { calls += 1; return { ok: true, confirmKind: 'phrase' }; } } });
  try {
    none.header.updateAccountControls();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(none.els['account-email'].textContent, '내 계정');
    none.header.openAccountMenu();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(calls, 1, '이메일이 없는 계정(옛 계정)은 로그인마다 다시 부르지 않는다');
  } finally {
    none.restore();
  }
  let failed = 0;
  const down = harness({ owned: true, accountApi: { account: async () => { failed += 1; throw new Error('down'); } } });
  try {
    down.header.updateAccountControls();
    await new Promise((resolve) => setTimeout(resolve, 0));
    down.header.openAccountMenu();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(failed, 2, '불러오기가 실패하면 메뉴를 열 때 다시 시험한다');
    assert.equal(down.els['account-email'].textContent, '내 계정', '실패해도 표시는 안전하게 유지된다');
  } finally {
    down.restore();
  }
});

test('updateAccountControls: 로그아웃하면 이메일을 지워 다음 계정에 남기지 않는다', async () => {
  const email = 'kate@example.test';
  const h = harness({ owned: true, accountApi: { account: async () => ({ ok: true, confirmKind: 'email', email }) } });
  try {
    h.header.updateAccountControls();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(h.header.currentAccountEmail(), email);
    h.setOwned(false);
    h.header.updateAccountControls();
    assert.equal(h.header.currentAccountEmail(), '', '로그아웃 시 이메일을 지운다');
    assert.equal(h.els['account-email'].textContent, '');
    assert.equal(h.els['account-avatar'].hidden, true);
  } finally {
    h.restore();
  }
});

test('loadAccountEmail: 계정 API가 이메일을 주면 갱신하고, 아니면 그대로 둔다', async () => {
  const email = 'kate@example.test';
  const loaded = harness({ owned: true, accountApi: { account: async () => ({ ok: true, confirmKind: 'email', email }) } });
  try {
    await loaded.header.loadAccountEmail();
    assert.equal(loaded.header.currentAccountEmail(), email);
    assert.equal(loaded.els['account-email'].textContent, '내 계정');
    assert.equal(loaded.els['account-email'].title, '내 계정');
    assert.ok(!loaded.els['account-email'].title.includes(email));
  } finally {
    loaded.restore();
  }
  const none = harness({ owned: true, accountApi: { account: async () => ({ ok: true, confirmKind: 'phrase' }) } });
  try {
    await none.header.loadAccountEmail();
    assert.equal(none.header.currentAccountEmail(), '', '이메일 없으면 빈 값 유지');
    assert.equal(none.els['account-email'].textContent, '내 계정');
  } finally {
    none.restore();
  }
});

test('#465 4: 계정 정보를 부르는 동안에도 동그라미가 깜빡이지 않는다 — 저장본 표시 이름으로 먼저 그린다', async () => {
  // API가 실패해(이메일 없음) 저장본 표시 이름의 첫 글자로 동그라미를 그린다('나'가 안 보인다).
  const h = harness({ owned: true, cachedName: '루미', accountApi: { account: async () => ({ ok: false }) } });
  h.header.renderAccount();
  assert.equal(h.els['account-avatar'].textContent, '루', '저장본 표시 이름 첫 글자');
  assert.equal(h.els['account-avatar'].hidden, false);
  await h.header.loadAccountEmail();
  assert.equal(h.els['account-avatar'].textContent, '루', '이메일이 오지 않으면 저장본 글자 유지');
});

test('#465 4: 저장본·직전 글자가 없으면 지금처럼 나였다가 이메일 글자로 바뀐다', async () => {
  const email = 'fay@example.test';
  const h = harness({ owned: true, accountApi: { account: async () => ({ ok: true, confirmKind: 'email', email }) } });
  h.header.renderAccount();
  assert.equal(h.els['account-avatar'].textContent, '나', '다른 근거가 없으면 나로 시작(기존 동작)');
  assert.equal(h.store.has('lt41.avatarLetter'), false, "'나'는 직전 글자로 저장하지 않는다");
  await h.header.loadAccountEmail();
  assert.equal(h.els['account-avatar'].textContent, 'F', '이메일이 오면 첫 글자로 갱신');
  // 직전 글자는 한 글자만 저장하며(전체 이메일 저장 금지), 로그인 알약으로 돌아가면 지운다 — 저장소를 직접 본다.
  assert.equal(h.store.get('lt41.avatarLetter'), 'F', '저장된 것은 한 글자(전체 이메일 저장 금지)');
  h.setOwned(false);
  h.header.renderAccount();
  assert.equal(h.els['account-entry'].textContent, '로그인', '로그인 알약으로 돌아온다');
  assert.equal(h.store.has('lt41.avatarLetter'), false, '로그인 알약으로 돌아가면 직전 글자를 지운다');
});

// #2001: 직전 글자(lt41.avatarLetter)는 어느 계정의 글자인지(lt41.avatarLetterOf)와 함께 남는다. 같은 기기에 다른 계정이 들어오면
// 이름·이메일이 아직 없을 때 지난 계정의 글자가 '나' 대신 보였다.
test('#2001 직전 동그라미 글자는 계정에 묶인다 — 다른 계정에는 쓰지 않고 같은 계정에만 쓴다', () => {
  const seed = h => { h.store.set('lt41.avatarLetter', 'A'); h.store.set('lt41.avatarLetterOf', 'sA'); };
  const other = harness({ owned: true, subject: 'sB' });
  seed(other);
  other.header.renderAccount();
  assert.equal(other.els['account-avatar'].textContent, '나', '다른 계정(sB)에는 지난 계정(sA)의 글자를 쓰지 않는다');
  assert.equal(other.store.has('lt41.avatarLetterOf'), false, '나는 직전 글자로 남기지 않는다');
  const same = harness({ owned: true, subject: 'sA' });
  seed(same);
  same.header.renderAccount();
  assert.equal(same.els['account-avatar'].textContent, 'A', '같은 계정(sA)에는 직전 글자를 그대로 쓴다');
  const legacy = harness({ owned: true, subject: 'sA' });
  legacy.store.set('lt41.avatarLetter', 'A');
  legacy.header.renderAccount();
  assert.equal(legacy.els['account-avatar'].textContent, '나', '어느 계정의 글자인지 모르는 옛 값은 쓰지 않는다');
});

test('#465 4: 저장본 표시 이름이 있으면 이메일과 무관하게 표시 이름 첫 글자를 유지한다', async () => {
  const h = harness({ owned: true, cachedName: '윤슬지기', accountApi: { account: async () => ({ ok: true, confirmKind: 'email', email: 'kate@example.test' }) } });
  await h.header.loadAccountEmail();
  assert.equal(h.els['account-avatar'].textContent, '윤', '표시 이름 첫 글자가 이메일 글자보다 우선(#368 규칙)');
});

test('#1134: 401 뒤 상단 단추·계정 메뉴가 같은 로그아웃 상태로 맞는다', () => {
  const h = harness({ owned: true, trees: 1, tree: { id: 't0', title: '리센느', moments: [] }, source: 'server' });
  try {
    h.els['account-popover'].hidden = false;
    h.els['account-logout'].hidden = false;
    h.els['account-settings-ops'].hidden = false;
    h.header.paintAuthExpired();
    assert.equal(h.els['account-entry'].textContent, '로그인', '상단 단추는 로그인');
    assert.equal(h.els['account-entry'].hidden, false, '로그인 단추는 보인다');
    assert.equal(h.els['account-avatar'].hidden, true, '계정 동그라미는 숨긴다');
    assert.equal(h.els['account-popover'].hidden, true, '계정 메뉴는 닫는다');
    assert.equal(h.els['account-logout'].hidden, true, '로그아웃 항목도 숨긴다');
    assert.equal(h.els['account-settings-ops'].hidden, true, '운영 묶음도 숨긴다');
  } finally { h.restore(); }
});

// #1134 후속: 401 뒤 바로 로그아웃하지 않고 2초·5초 두 번 세션을 다시 확인한다.
function authHarness(checkResults) {
  const savedLoc = globalThis.location;
  globalThis.location = { search: '', pathname: '/v41/', hash: '' };
  const calls = [];
  const checks = [...checkResults];
  const auth = createAuth({
    $: id => ({ textContent: '', hidden: false }),
    getMember: () => ({ snapshot: () => ({ owned: true }) }),
    notify: t => calls.push(['notify', t]),
    closeAccountMenu: () => calls.push(['close']),
    openEditor: () => {},
    showScreen: () => {},
    onAuthRequired: () => calls.push(['paintAuthExpired']),
    sleep: async () => {},
    checkSession: async () => { const v = checks.length ? checks.shift() : false; calls.push(['check', v]); return v; }
  });
  return { auth, calls, restore: () => { globalThis.location = savedLoc; } };
}

test('#1134 후속: 401 한 번 뒤 다시 확인 성공 → 화면 그대로·안내 없음', async () => {
  const h = authHarness([true]);
  try {
    await h.auth.authRequired();
    assert.deepEqual(h.calls, [['check', true]], '한 번만 다시 확인하고 아무 표시도 하지 않는다');
  } finally { h.restore(); }
});

test('#1134 후속: 두 번 다 401 → 로그아웃 상태·안내 1번', async () => {
  const h = authHarness([false, false]);
  try {
    await h.auth.authRequired();
    assert.deepEqual(h.calls, [
      ['check', false], ['check', false],
      ['paintAuthExpired'], ['close'],
      ['notify', '로그인이 풀렸어요. 다시 로그인해 주세요.']
    ], '두 번째 확인도 401일 때만 로그아웃 상태로 바꾸고 안내를 한 번 띄운다');
  } finally { h.restore(); }
});

test('#1134 후속: 동시에 401 여러 개 → 다시 확인 한 벌', async () => {
  const h = authHarness([false, false]);
  try {
    await Promise.all([h.auth.authRequired(), h.auth.authRequired(), h.auth.authRequired()]);
    assert.deepEqual(h.calls.filter(c => c[0] === 'check').length, 2, '401이 여러 번 와도 확인은 두 번(2초·5초)만');
    assert.equal(h.calls.filter(c => c[0] === 'paintAuthExpired').length, 1, '로그아웃 상태 반영은 한 번만');
    assert.equal(h.calls.filter(c => c[0] === 'notify').length, 1, '안내도 한 번만');
  } finally { h.restore(); }
});