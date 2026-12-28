// #1917 46번 — 운영센터 화면: 시험 계정 안내, 실패한 답글·상태 바꾸기 알림, 다음 쪽 이어 읽기.
// 가짜 응답(route)으로만 움직인다. 운영 주소에는 닿지 않는다. 브라우저는 한 번에 하나, 창 없이 띄우고 끝나면 닫는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createHeader } from '../public/v41/shell/header.mjs';

const REQUIRE = process.env.LT_1917_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #1917 46번 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #1917 46번 화면 시험을 건너뜀'; }
const skipFor = skip && !REQUIRE ? skip : false;
const json = (status, body) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const POST = { id: 'o1', kind: 'opinion', category: 'bug', status: 'received', replyCount: 0, issueNumber: '', displayTitle: '고장 의견', body: '본문입니다', createdAt: '2026-11-18T09:00:00Z', subjectId: null, replies: [], persona: null, memo: '' };
const ROW = (id, title, createdAt) => ({ id, kind: 'opinion', category: 'bug', status: 'received', replyCount: 0, issueNumber: '', displayTitle: title, createdAt });

test('#1917 46 3번: 답글·상태 바꾸기가 실패하면 쉬운 말로 알리고, 쓴 내용은 그대로 두어 다시 누를 수 있다', { skip: skipFor, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await context.route(u => u.pathname === '/api/admin/session', r => r.fulfill(json(200, { ok: true, authenticated: true, admin: true })));
    await context.route(u => u.pathname === '/api/admin/feedback/o1', r => r.request().method() === 'GET'
      ? r.fulfill(json(200, { ok: true, feedback: POST }))
      : r.fulfill(json(500, { error: { code: 'internal', message: '서버 오류' } })));
    await context.route(u => u.pathname === '/api/admin/feedback/o1/reply', r => r.fulfill(json(500, { error: { code: 'internal', message: '서버 오류' } })));
    const page = await context.newPage();
    await page.goto(base + '/admin.html#feedback/o1', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-reply-form]', { timeout: 20000 });
    await page.fill('[data-reply-form] textarea[name=body]', '답글 시험');
    await page.click('[data-reply-form] button[type=submit]');
    await page.waitForFunction(() => (document.querySelector('.lt-reply-form ~ .lt-status')?.textContent || '').includes('다시'), null, { timeout: 10000 });
    const replyLine = await page.locator('.lt-reply-form ~ .lt-status').innerText();
    assert.match(replyLine, /답글을 남기지 못했어요/, '답글 실패가 보인다: ' + replyLine);
    assert.match(replyLine, /다시 눌러 주세요/);
    assert.equal(await page.inputValue('[data-reply-form] textarea[name=body]'), '답글 시험', '쓴 내용이 남는다');
    await page.click('[data-set-status="reviewing"]');
    await page.waitForFunction(() => (document.querySelector('[data-save-status]')?.textContent || '').includes('다시'), null, { timeout: 10000 });
    assert.match(await page.locator('[data-save-status]').innerText(), /상태를 바꾸지 못했어요/);
    assert.equal(await page.isEnabled('[data-reply-form] button[type=submit]'), true, '다시 누를 수 있다');
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
});

test('#1917 46 1번: 시험 계정(tester)은 운영센터 목록을 읽지 않고 관리자만 쓸 수 있다는 안내를 본다', { skip: skipFor, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    let listCalls = 0;
    await context.route(u => u.pathname === '/api/admin/session', r => r.fulfill(json(200, { ok: true, authenticated: true, admin: false, role: 'tester' })));
    await context.route(u => u.pathname === '/api/admin/feedback', r => { listCalls += 1; return r.fulfill(json(403, { error: { code: 'admin_forbidden', message: '관리자만 볼 수 있어요.' } })); });
    const page = await context.newPage();
    await page.goto(base + '/admin.html#board', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.body.innerText.includes('운영센터는 관리자 계정만 볼 수 있어요'), null, { timeout: 20000 });
    await page.waitForTimeout(500);
    assert.equal(listCalls, 0, '관리자가 아니면 고객 글 목록을 읽지 않는다');
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
});

test('#1917 46 2번: 고객 글 목록은 다음 쪽까지 이어서 받아 뒤쪽 글도 보인다', { skip: skipFor, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const cursors = [];
    await context.route(u => u.pathname === '/api/admin/session', r => r.fulfill(json(200, { ok: true, authenticated: true, admin: true })));
    await context.route(u => u.pathname === '/api/admin/feedback', r => {
      const before = new URL(r.request().url()).searchParams.get('before') || '';
      cursors.push(before);
      if (!before) return r.fulfill(json(200, { ok: true, feedback: [ROW('n1', '새 글 시험', '2026-11-18T09:00:00Z')], nextCursor: 'CURSOR-1' }));
      return r.fulfill(json(200, { ok: true, feedback: [ROW('o9', '오래된 글 시험', '2026-11-01T09:00:00Z')], nextCursor: null }));
    });
    const page = await context.newPage();
    await page.goto(base + '/admin.html#board', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.body.innerText.includes('오래된 글 시험'), null, { timeout: 20000 });
    assert.deepEqual(cursors, ['', 'CURSOR-1'], '첫 쪽 다음에 다음 쪽 자리로 한 번 더 받는다');
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
});

// #1917 46 1번: 사용 일지 입구는 로그인한 모든 계정에 보인다(AI 고객만이 아니다). 머리줄 가짜 DOM으로 메뉴 상태를 본다.
function fakeEl(extra = {}) {
  return {
    hidden: false, title: '', textContent: '', dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    querySelectorAll: () => [], querySelector: () => null, attrs: {},
    setAttribute(name, value) { this.attrs[name] = String(value); },
    removeAttribute(name) { delete this.attrs[name]; },
    getAttribute(name) { return this.attrs[name] ?? null; },
    focus() {}, ...extra
  };
}
function headerHarness({ owned = true } = {}) {
  const els = {};
  for (const id of ['tree-views', 'record-menu', 'source-label', 'write-menu', 'share-menu', 'account-entry', 'account-avatar', 'account-email', 'account-popover', 'account-settings-ops', 'account-logout', 'account-journal', 'server', 'logout']) els[id] = fakeEl(id === 'account-avatar' || id === 'account-popover' ? { hidden: true } : {});
  const saved = { document: globalThis.document, sessionStorage: globalThis.sessionStorage, localStorage: globalThis.localStorage };
  const store = new Map();
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.localStorage = { getItem: (key) => (store.has(key) ? store.get(key) : null), setItem: (key, value) => store.set(key, String(value)), removeItem: (key) => store.delete(key) };
  globalThis.document = { createElementNS: (ns, tag) => ({ tagName: String(tag), namespaceURI: String(ns), attrs: {}, children: [], setAttribute() {}, getAttribute: () => null, append() {}, querySelector: () => null, querySelectorAll: () => [] }), querySelectorAll: () => [], body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, dataset: {} } };
  globalThis.window = globalThis;
  let ownedState = owned;
  const member = { snapmember: null, snapshot: () => ({ owned: ownedState, writable: true, dirty: false, subject: 's1' }) };
  const header = createHeader({
    $: (id) => els[id] ?? null,
    navBar: null,
    getMember: () => member,
    getModel: () => ({ trees: [] }),
    getSource: () => 'example',
    getCurrent: () => 'src064-orbit.html',
    accountApi: { account: async () => ({ ok: false }) },
    getCachedName: () => '',
    delegate: { syncTreeTips: () => {} }
  });
  const restore = () => {
    globalThis.document = saved.document;
    globalThis.sessionStorage = saved.sessionStorage;
    if (saved.sessionStorage === undefined) delete globalThis.sessionStorage;
    globalThis.localStorage = saved.localStorage;
    if (saved.localStorage === undefined) delete globalThis.localStorage;
  };
  return { header, els, setOwned: (value) => { ownedState = value; }, restore };
}

test('#1917 46 1번: 사용 일지 입구는 로그인한 일반 회원에게도 보이고, 로그아웃하면 숨는다', () => {
  const h = headerHarness({ owned: true });
  try {
    h.header.updateAccountControls();
    assert.equal(h.els['account-journal'].hidden, false, '일반 회원(AI 고객이 아님)도 일지 입구가 보인다');
    h.setOwned(false);
    h.header.updateAccountControls();
    assert.equal(h.els['account-journal'].hidden, true, '로그아웃이면 숨긴다');
  } finally {
    h.restore();
  }
});

// #1917 46 1번: 사용 일지 탭은 글쓴이 종류(일반 회원·시험 계정·AI 고객·관리자)를 줄마다 구분해 보인다.
const JOURNAL = (id, title, authorRole) => ({ id, kind: 'journal', category: 'other', status: 'received', replyCount: 0, score: 4, issueNumber: '', displayTitle: title, journalDate: '2026-11-18', subjectId: 'sub_' + id, authorName: title.slice(0, 3), authorRole, createdAt: '2026-11-18T01:00:00Z', body: '본문', memo: '' });
test('#1917 46 1번: 운영센터 사용 일지 탭은 글쓴이 종류를 줄마다 구분해 보인다', { skip: skipFor, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await context.route(u => u.pathname === '/api/admin/session', r => r.fulfill(json(200, { ok: true, authenticated: true, admin: true })));
    await context.route(u => u.pathname === '/api/admin/feedback', r => r.fulfill(json(200, { ok: true, feedback: [
      JOURNAL('j1', '일반 회원 일지', null),
      JOURNAL('j2', '시험 계정 일지', 'tester'),
      JOURNAL('j3', 'AI 고객 일지', 'ai_customer'),
      JOURNAL('j4', '관리자 일지', 'admin')
    ], nextCursor: null })));
    const page = await context.newPage();
    await page.goto(base + '/admin.html#board?kind=journal', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.body.innerText.includes('관리자 일지'), null, { timeout: 20000 });
    const label = async (id) => (await page.locator('[data-open="' + id + '"] [data-author-kind]').innerText()).trim();
    assert.equal(await label('j1'), '일반 회원');
    assert.equal(await label('j2'), '시험 계정');
    assert.equal(await label('j3'), 'AI 고객');
    assert.equal(await label('j4'), '관리자');
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
});

// #1917 46 2번: 운영센터 개요의 사용 일지 카드도 다음 쪽까지 이어서 받는다(뒤쪽 일지 고객이 보인다).
test('#1917 46 2번: 운영센터 개요의 사용 일지 카드도 다음 쪽까지 이어서 받아 뒤쪽 일지 고객이 보인다', { skip: skipFor, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const cursors = [];
    await context.route(u => u.pathname === '/api/admin/session', r => r.fulfill(json(200, { ok: true, authenticated: true, admin: true })));
    await context.route(u => u.pathname === '/api/admin/journals', r => {
      const before = new URL(r.request().url()).searchParams.get('before') || '';
      cursors.push(before);
      if (!before) return r.fulfill(json(200, { ok: true, journals: [JOURNAL('j1', '앞쪽 일지', null)], nextCursor: 'JCURSOR-1' }));
      return r.fulfill(json(200, { ok: true, journals: [{ ...JOURNAL('j9', '뒤쪽 일지', null), subjectId: 'sub_j9', authorName: '뒤쪽 고객', journalDate: '2026-11-01', createdAt: '2026-11-01T01:00:00Z' }], nextCursor: null }));
    });
    const page = await context.newPage();
    await page.goto(base + '/admin.html#overview', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.body.innerText.includes('뒤쪽 고객'), null, { timeout: 20000 });
    assert.deepEqual(cursors, ['', 'JCURSOR-1'], '첫 쪽 다음에 다음 쪽 자리로 한 번 더 받는다');
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
});

// #3376: 공연 요청 · 직캠 추천 · 회원 짧은 글의 신고. 유튜브도 가짜 쪽으로 바꿔 부르지 않는다.
const SIZES = [{ width: 1366, height: 900 }, { width: 390, height: 844 }];
async function openOps({ session = { ok: true, authenticated: true, admin: true }, on = true }, run) {
  if (skip) assert.fail(skip);
  const server = await serve(), base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const viewport of SIZES) {
      const calls = [], videos = [], errors = [];
      const asks = [{ id: 'ak.1', kind: 'open', what: '<b>봄 공연</b> 열어 주세요', state: 'wait', at: '2026-12-28T01:00:00Z', handle: 'bob' }, { id: 'ak.2', kind: 'sync', what: '둘째 노래 소리가 늦어요', state: 'wait', at: '2026-12-28T00:00:00Z', handle: '' }];
      const seats = [{ id: 'fs.1', stage: 'stage000001', video: 'fancam00001', title: '왼쪽 자리', song: '노래', gap: 12.4, own: false, state: 'wait', hidden: false, at: '2026-12-28T01:00:00Z', handle: 'bob' }];
      const report = (kind, id, post) => ({ id: 'r-' + kind, shareId: id, reason: 'x', reportReasonCode: 'spam', status: 'open', commentId: null, momentId: null, targetKind: kind, createdAt: '2026-12-28T01:00:00Z', hidden: false, post });
      const reports = [report('say', 'sy.1', { missing: false, text: '속마음 글' }), report('edit', 'ed.1', { missing: false, text: '내 컷 · 노래' }), report('dance', 'dn.1', { missing: true }),
        report('seat', 'fs.1', { missing: false, text: '왼쪽 자리 · 노래', stage: 'stage000001', video: 'fancam00001', gap: -3 })];
      const context = await browser.newContext({ locale: 'ko-KR', viewport, reducedMotion: 'reduce' });
      await context.route(u => u.hostname !== '127.0.0.1', r => { if (r.request().url().includes('youtube')) videos.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'text/html', body: '' }); });
      await context.route(u => u.pathname.startsWith('/api/'), r => {
        const request = r.request(), url = new URL(request.url()), path = url.pathname, body = request.postDataJSON();
        if (path === '/api/admin/session') return r.fulfill(json(200, session));
        calls.push([request.method(), path + url.search, body]);
        const rows = path === '/api/admin/show-asks' ? asks : path === '/api/admin/fan-seats' ? seats : null, key = rows === asks ? 'asks' : 'seats';
        if (rows && request.method() === 'GET') return r.fulfill(json(200, { ok: true, on, [key]: on ? rows.filter(row => row.state === url.searchParams.get('state')) : [] }));
        if (rows) {
          if (body.id === 'ak.2') return r.fulfill(json(503, { error: { code: 'v5_asks_unavailable', message: '' } }));
          rows.find(row => row.id === body.id).state = body.state; return r.fulfill(json(200, { ok: true, ...body }));
        }
        if (path === '/api/community/admin/reports') return r.fulfill(json(200, { ok: true, reports }));
        if (path.startsWith('/api/community/admin/reports/')) {
          const row = reports.find(one => path.endsWith(one.id)); row.status = body.status; row.hidden = body.visibility === 'hidden';
          return r.fulfill(json(200, { ok: true, report: { id: row.id } }));
        }
        return r.fulfill(json(200, { ok: true, feedback: [] }));
      });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(String(error)));
      const open = hash => page.goto(base + '/admin.html' + hash, { waitUntil: 'domcontentloaded' });
      const fits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, viewport.width + ' 가로 넘침');
      await run({ page, open, fits, calls, videos, viewport });
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally { await browser.close(); server.close(); }
}

test('#3376 운영센터: 공연 요청을 처리하고, 직캠은 미리 틀어 본 뒤 보이거나 거절한다', { skip: skipFor, timeout: 120000 }, () => openOps({}, async ({ page, open, fits, calls, videos }) => {
  await open('#shows');
  await page.waitForSelector('[data-show-row="ak.1"]', { timeout: 20000 });
  assert.equal(await page.locator('[data-show-row="ak.1"] .lt-post-title').innerText(), '<b>봄 공연</b> 열어 주세요', '회원의 글은 글자로만 보인다');
  await fits();
  await page.click('[data-show-row="ak.2"] [data-show-act="ok"]');
  await page.waitForFunction(() => /처리하지 못했어요/.test(document.querySelector('[data-show-row="ak.2"] [data-show-status]').textContent));
  assert.equal(await page.isEnabled('[data-show-row="ak.2"] [data-show-act="ok"]'), true, '실패하면 줄이 남고 다시 누를 수 있다');
  await page.click('[data-show-row="ak.1"] [data-show-act="ok"]');
  await page.waitForSelector('[data-show-row="ak.1"]', { state: 'detached' });
  await page.click('[data-show-tab="asks"][data-state="ok"]');
  await page.waitForSelector('[data-show-row="ak.1"] [data-show-act="wait"]');
  await page.click('[data-show-tab="seats"][aria-pressed="false"]');
  await page.waitForSelector('[data-show-row="fs.1"]');
  assert.equal(videos.length, 0, '누르기 전에는 유튜브를 부르지 않는다');
  await page.click('[data-seat-preview]');
  await page.waitForFunction(() => document.querySelectorAll('.lt-seat-video iframe').length === 2);
  assert.deepEqual(await page.$$eval('.lt-seat-video iframe', all => all.map(one => { const url = new URL(one.src); return [url.pathname, url.searchParams.get('start')]; })), [['/embed/fancam00001', '12'], ['/embed/stage000001', '0']]);
  await fits();
  await page.click('[data-seat-preview]');
  assert.equal(await page.locator('.lt-seat-video').count(), 0, '닫으면 영상도 없어진다');
  await page.click('[data-show-act="no"]');
  await page.waitForSelector('[data-show-row="fs.1"]', { state: 'detached' });
  await page.click('[data-show-tab="seats"][data-state="no"]');
  await page.click('[data-show-row="fs.1"] [data-show-act="ok"]');
  await page.click('[data-show-tab="seats"][data-state="ok"]');
  await page.waitForSelector('[data-show-row="fs.1"] [data-show-act="no"]');
  assert.deepEqual(calls.filter(([method, path]) => method === 'PUT' && path.endsWith('fan-seats')).map(call => call[2]), [{ id: 'fs.1', state: 'no' }, { id: 'fs.1', state: 'ok' }]);
}));

test('#3376 운영센터: 새 종류의 신고는 글과 함께 보이고, 그 글만 가리고 되돌린다', { skip: skipFor, timeout: 120000 }, () => openOps({}, async ({ page, open, fits, calls }) => {
  await open('#board?kind=report');
  await page.waitForSelector('[data-report="r-say"]', { timeout: 20000 });
  const text = kind => page.locator('[data-report="r-' + kind + '"]').innerText();
  for (const [kind, name, words] of [['say', '공연 속마음', '속마음 글'], ['edit', '방송', '내 컷 · 노래'], ['dance', '춤', '회원이 삭제했거나'], ['seat', '직캠', '왼쪽 자리 · 노래']]) {
    const seen = await text(kind);
    assert.ok(seen.includes(name) && seen.includes(words), kind + ': ' + seen);
    assert.equal(await page.locator('[data-report="r-' + kind + '"] [data-direct-act]').count(), 0, '트리 단추는 없다');
  }
  await page.click('[data-report="r-seat"] [data-seat-preview]');
  assert.equal(await page.locator('[data-report="r-seat"] iframe').count(), 2);
  await fits();
  await page.click('[data-report="r-say"] [data-report-act="hide"]');
  await page.waitForFunction(() => /글 가림/.test(document.querySelector('[data-report="r-say"]')?.innerText || ''));
  await page.click('[data-report="r-say"] [data-report-act="restore"]');
  await page.waitForFunction(() => /글 보임/.test(document.querySelector('[data-report="r-say"]')?.innerText || ''));
  assert.deepEqual(calls.filter(([method]) => method === 'PATCH').map(([, path, body]) => [path, body.status, body.visibility]), [['/api/community/admin/reports/r-say', 'resolved', 'hidden'], ['/api/community/admin/reports/r-say', 'dismissed', 'visible']]);
}));

test('#3376 운영센터: 관리자가 아니면 공연 탭이 열리지 않고 읽지도 않는다. 표가 없으면 처리 단추가 없다', { skip: skipFor, timeout: 180000 }, async () => {
  for (const [session, words] of [[{ ok: true, authenticated: true, admin: false, role: 'tester' }, '운영센터는 관리자 계정만 볼 수 있어요'], [{ ok: true, authenticated: true, admin: false }, '운영센터는 관리자 계정만 볼 수 있어요'], [{ ok: true, authenticated: false }, '로그인이 필요해요']]) await openOps({ session }, async ({ page, open, calls }) => {
    for (const hash of ['#shows', '#shows?list=seats']) {
      await open('?' + hash.length + hash);
      await page.waitForFunction(text => document.body.innerText.includes(text), words, { timeout: 20000 });
      await page.waitForTimeout(300);
      assert.equal(await page.locator('[data-shows]').count(), 0);
    }
    assert.deepEqual(calls, []);
  });
  await openOps({ on: false }, async ({ page, open }) => {
    await open('#shows?list=seats');
    await page.waitForFunction(() => /아직 열지 않은 기능/.test(document.querySelector('[data-shows]')?.innerText || ''), null, { timeout: 20000 });
    assert.equal(await page.locator('[data-show-act], [data-show-row], [data-show-tab][data-state="ok"]').count(), 0);
  });
});
