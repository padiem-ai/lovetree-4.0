// 저장 상태 화면(#1985): 새로 고친 뒤·탭을 다시 연 뒤·로그인 뒤의 머리줄 단추와 저장 띠가 같은 상태를 보이고,
// 로그인 안내와 "복원했어요" 문구가 실제로 있었던 일과 맞는지 본다.
// 화면 시험은 실제 서버 처리기 대신 가짜 서버(GET·PUT)를 쓰고, 헤드리스 크롬으로 실제 셸 머리줄을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMemberSession } from '../public/v41/member-session.mjs';
import { createTree } from '../public/v41/domain.mjs';
import { listenOnSafePort } from './helpers/safe-port.mjs';

const BROWSER_REQUIRE = process.env.LT_SAVE_1985_REQUIRE === '1';
let chromium = null, browserSkip = null;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) browserSkip = 'Playwright Chromium이 없어 저장 상태 화면 시험을 건너뜀';
} catch { browserSkip = 'playwright 패키지가 없어 저장 상태 화면 시험을 건너뜀'; }
const browserOpt = { skip: BROWSER_REQUIRE ? false : (browserSkip || undefined), timeout: 300000 };

const ROOT = fileURLToPath(new URL('../dist', import.meta.url));
const ROOT_PUBLIC = fileURLToPath(new URL('../public', import.meta.url));
const SITE = existsSync(join(ROOT, 'v41', 'home.html')) ? ROOT : ROOT_PUBLIC;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const PREFS = { titleDisplay: 'both', displayName: '', accentColor: '', dateStyle: 'dot', startPlace: 'resume', shareView: 'book', shareDiscover: false, treeChipOrder: [], bookDisplay: 'book', shelfView: 'shelf', shelfOpenMode: 'preview', homeMoment: { mode: 'last', treeId: '', momentId: '' } };
const docOf = trees => ({ version: 1, trees, prefs: PREFS });
const treeOf = (subject, title) => createTree({ subject, title, note: '기록', emotion: '설렘', date: '2026-12-03', url: '' }, '2026-12-03T00:00:00.000Z');
const fields = { subject: '별', title: '처음', note: '기억할 마음', date: '2026-12-03', emotion: '설렘', url: '' };

// ---------------------------------------------------------------- 가짜 서버(화면 시험용)
async function serve1985({ subject = 'usr_1985' } = {}) {
  const state = { revision: 1, doc: docOf([treeOf('시험', '시험 트리')]) };
  const ctrl = { putMode: null };
  const server = createHttpServer(async (req, res) => {
    const path = decodeURIComponent((req.url || '/').split('?')[0]);
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };
    if (req.method === 'GET' && path === '/api/workspace') return send(200, { revision: state.revision, state: state.doc, subject, writeSubjectBound: true, savedAt: '2026-12-03T00:00:00.000Z' });
    if (req.method === 'PUT' && path === '/api/workspace') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      let body = {};
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { body = {}; }
      if (ctrl.putMode === '401') return send(401, { error: { code: 'unauthenticated', message: '로그인이 만료되었어요.' } });
      if (ctrl.putMode === '429') return send(429, { error: { code: 'rate_limited', message: '저장 요청이 잠시 많아요.' } });
      if (ctrl.putMode === '413') return send(413, { error: { code: 'payload_too_large', message: '보내는 기록이 너무 커요. 서버에 저장하지 못했어요.' } });
      if (ctrl.putMode === '400') return send(400, { error: { code: 'invalid_document', message: '기록 형식을 확인해 주세요.' } });
      if (ctrl.putMode === '500') return send(500, { error: { code: 'server', message: '서버가 잠시 멈췄어요.' } });
      if (ctrl.putMode === 'drop') return req.socket.destroy();
      if (body.expectedRevision !== state.revision) return send(409, { error: { code: 'revision_conflict', currentRevision: state.revision, message: '다른 곳에서 먼저 저장했어요.' } });
      state.doc = body.state; state.revision += 1;
      return send(200, { revision: state.revision, savedAt: '2026-12-03T00:00:00.000Z' });
    }
    if (req.method === 'POST' && (path === '/auth/refresh' || path === '/auth/logout')) return send(200, { ok: true });
    if (path.startsWith('/api/') || path.startsWith('/auth/')) return send(404, { error: { code: 'none', message: 'none' } });
    for (const candidate of [join(SITE, path), join(SITE, path.replace(/\/$/, ''), 'index.html')]) {
      try {
        const data = await readFile(candidate);
        res.writeHead(200, { 'content-type': MIME[candidate.slice(candidate.lastIndexOf('.'))] || 'application/octet-stream' });
        return res.end(data);
      } catch { /* 다음 후보 */ }
    }
    res.writeHead(404); res.end('none');
  });
  await listenOnSafePort(server, '127.0.0.1');
  return { server, state, ctrl, base: `http://127.0.0.1:${server.address().port}` };
}

// ---------------------------------------------------------------- 화면 도우미
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function openTab(context, base, hash = '#home') {
  const page = await context.newPage();
  await page.goto(`${base}/v41/?account=1${hash}`, { waitUntil: 'load' });
  return page;
}
async function waitSynced(page) {
  await page.waitForFunction(() => { const a = document.getElementById('account-avatar'); return !!a && !a.hidden; }, null, { timeout: 20000 });
}
async function quickAdd(page, url) {
  if (await page.locator('#write-menu').isVisible().catch(() => false)) await page.click('#write-menu');
  else if (await page.locator('#mobile-add').isVisible().catch(() => false)) await page.click('#mobile-add');
  else { await page.click('#mobile-more'); await page.locator('#header-overflow button', { hasText: '순간 추가' }).first().click(); }
  await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 5000 });
  await page.fill('#quick-url', url);
  await page.waitForFunction(() => !document.getElementById('quick-submit')?.disabled, null, { timeout: 5000 });
  await page.click('#quick-submit');
}
async function waitBand(page, text) {
  await page.waitForFunction(t => {
    const box = document.getElementById('save-feedback');
    return !!box && !box.hidden && (document.getElementById('save-message')?.textContent || '').includes(t);
  }, text, { timeout: 20000 });
}
// 머리줄 저장 상태: 저장 안 됨 단추(#write-menu)가 실제로 보이는지, 띠의 글과 단추가 무엇인지.
const headerView = page => page.evaluate(() => {
  const el = document.getElementById('write-menu');
  const style = el ? getComputedStyle(el) : null;
  const rect = el ? el.getBoundingClientRect() : null;
  const band = document.getElementById('save-feedback');
  return {
    auth: document.documentElement.dataset.ltAuthPhase || '',
    writeText: (el?.textContent || '').trim(),
    writeShown: !!el && !el.hidden && style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0,
    bandShown: !!band && !band.hidden,
    bandText: document.getElementById('save-message')?.textContent || '',
    bandButtons: [...document.querySelectorAll('#save-actions button')].filter(b => b.getClientRects().length).map(b => b.textContent.trim())
  };
});
// 같은 계정을 두 탭으로 열고, 한 탭이 먼저 저장한 뒤 다른 탭이 고쳐 충돌 띠를 만든다.
async function conflictPair(h, context, hash = '#home') {
  const p1 = await openTab(context, h.base, hash);
  await waitSynced(p1);
  const p2 = await openTab(context, h.base, hash);
  await waitSynced(p2);
  await quickAdd(p1, 'https://example.com/1985-other.jpg');
  for (let i = 0; i < 400 && h.state.revision !== 2; i += 1) await wait(50);
  assert.equal(h.state.revision, 2, '다른 탭이 먼저 저장했다');
  await quickAdd(p2, 'https://example.com/1985-mine.jpg');
  await p2.keyboard.press('Escape');
  await waitBand(p2, '다른 곳에서 기록이 바뀌었어요');
  return { p1, p2 };
}
const tabStore = page => page.evaluate(() => {
  const out = {};
  for (let i = 0; i < sessionStorage.length; i += 1) { const key = sessionStorage.key(i); out[key] = sessionStorage.getItem(key); }
  return out;
});
// 닫은 탭을 다시 여는 흉내: 숨김 보관(pagehide)을 돌린 뒤, 그 탭의 임시 저장소를 새 탭에 옮긴다.
async function reopenTab(context, page, base) {
  await page.evaluate(() => dispatchEvent(new Event('pagehide')));
  const kept = await tabStore(page);
  await page.close();
  await context.addInitScript(entries => {
    if (sessionStorage.getItem('__lt1985_moved')) return;
    for (const [key, value] of Object.entries(entries)) sessionStorage.setItem(key, value);
    sessionStorage.setItem('__lt1985_moved', '1');
  }, kept);
  return openTab(context, base);
}

// ---------------------------------------------------------------- 1·2 화면: 머리줄 단추와 띠, 로그인 안내 글
test('#1985 1440·밤: 새로 고친 뒤 되살린 충돌 — 띠가 보이면 머리줄 저장 안 됨 단추도 보인다', browserOpt, async () => {
  if (browserSkip) assert.fail(browserSkip);
  const h = await serve1985({ subject: 'usr_1985_reload' });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    const { p2 } = await conflictPair(h, context);
    await p2.reload({ waitUntil: 'load' });
    await waitBand(p2, '다른 곳에서 기록이 바뀌었어요');
    const view = await headerView(p2);
    assert.equal(view.auth, 'ready', '머리줄 확인이 끝나 있다(확인 중이면 저장 안 됨이 가려진다)');
    assert.equal(view.writeShown, true, '띠가 보이는 동안 머리줄 저장 안 됨 단추도 보인다');
    assert.equal(view.writeText, '저장 안 됨');
    await context.close();
  } finally { await browser.close(); h.server.close(); }
});

test('#1985 1440·밤: 탭을 닫았다 다시 연 뒤 충돌 띠가 뜨면 머리줄 저장 안 됨 단추도 보인다', browserOpt, async () => {
  if (browserSkip) assert.fail(browserSkip);
  const h = await serve1985({ subject: 'usr_1985_reopen' });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    const { p2 } = await conflictPair(h, context);
    const p3 = await reopenTab(context, p2, h.base);
    await waitBand(p3, '따로 보관해 둘게요');
    const view = await headerView(p3);
    assert.equal(view.auth, 'ready', '다시 연 탭의 머리줄 확인이 끝나 있다');
    assert.equal(view.writeShown, true, '다시 연 탭에서도 머리줄 저장 안 됨 단추가 보인다');
    assert.equal(view.writeText, '저장 안 됨');
    await context.close();
  } finally { await browser.close(); h.server.close(); }
});

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`#1985 ${width}×${height}·밤: 로그인이 만료된 저장을 로그인 뒤 되살리면 저장 안 됨과 복원 글이 맞는다`, browserOpt, async () => {
    if (browserSkip) assert.fail(browserSkip);
    const h = await serve1985({ subject: `usr_1985_login_${width}` });
    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height } });
      await context.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      const p = await openTab(context, h.base);
      await waitSynced(p);
      h.ctrl.putMode = '401';
      await quickAdd(p, 'https://example.com/1985-login.jpg');
      await waitBand(p, '로그인이 만료되어');
      h.ctrl.putMode = null;
      await p.reload({ waitUntil: 'load' });
      await waitBand(p, '로그인 전에 저장하지 못한 내용을 복원했어요');
      const view = await headerView(p);
      assert.equal(view.auth, 'ready');
      if (width === 1440) {
        assert.equal(view.writeShown, true, '1440에서는 띠가 보이는 동안 저장 안 됨 단추도 보인다');
        assert.equal(view.writeText, '저장 안 됨');
      }
      await context.close();
    } finally { await browser.close(); h.server.close(); }
  });
}

test('#1985 1440·밤: 로그인 안내가 기기 보관에 실패하면 "새로고침하면 복원"이라고 하지 않는다', browserOpt, async () => {
  if (browserSkip) assert.fail(browserSkip);
  const h = await serve1985({ subject: 'usr_1985_nokeep' });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    // 이 탭의 임시 저장소에 보관 요청 쓰기만 실패하게 한다(보관 실패 상황).
    await context.addInitScript(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (this === sessionStorage && String(key).startsWith('lovetree.v41.pending-write:')) throw new DOMException('quota', 'QuotaExceededError');
        return original.call(this, key, value);
      };
    });
    const p = await openTab(context, h.base);
    await waitSynced(p);
    h.ctrl.putMode = '401';
    await quickAdd(p, 'https://example.com/1985-nokeep.jpg');
    await waitBand(p, '로그인이 만료되어');
    const text = (await headerView(p)).bandText;
    assert.doesNotMatch(text, /새로고침/, '보관에 실패했는데 새로고침하면 복원된다고 말하면 안 된다: ' + text);
    assert.match(text, /이 기기에도? 잠시 담아 두지 못했어요/, '보관 실패를 사실대로 말한다: ' + text);
    await context.close();
  } finally { await browser.close(); h.server.close(); }
});

test('#1985 1440·밤: 로그인 안내가 기기 보관에 성공했을 때는 새로고침으로 복원된다고 말한다', browserOpt, async () => {
  if (browserSkip) assert.fail(browserSkip);
  const h = await serve1985({ subject: 'usr_1985_keep' });
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    const p = await openTab(context, h.base);
    await waitSynced(p);
    h.ctrl.putMode = '401';
    await quickAdd(p, 'https://example.com/1985-keep.jpg');
    await waitBand(p, '로그인이 만료되어');
    const text = (await headerView(p)).bandText;
    assert.match(text, /새로고침하면 입력을 복원/, '보관된 경우에만 복원 말을 한다: ' + text);
    await context.close();
  } finally { await browser.close(); h.server.close(); }
});


for (const mode of ['413', '429', '400', '500', 'drop']) {
  test(`#1985 1440·밤: 저장을 받지 못한(${mode}) 내용을 새로 고치면 머리줄 저장 안 됨 단추가 보인다`, browserOpt, async () => {
    if (browserSkip) assert.fail(browserSkip);
    const h = await serve1985({ subject: `usr_1985_${mode}` });
    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
      await context.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      const p = await openTab(context, h.base);
      await waitSynced(p);
      h.ctrl.putMode = mode;
      await quickAdd(p, `https://example.com/1985-${mode}.jpg`);
      await p.waitForFunction(() => !document.getElementById('save-feedback')?.hidden, null, { timeout: 20000 });
      // 서버가 계속 거부하는 상태에서 새로 고친다(거부 상태가 되살아나는지 보는 것이므로 응답은 그대로 둔다).
      await p.reload({ waitUntil: 'load' });
      await p.waitForFunction(() => !document.getElementById('save-feedback')?.hidden, null, { timeout: 20000 });
      const view = await headerView(p);
      assert.equal(view.bandShown, true, '새로 고친 뒤 저장 띠가 다시 보인다: ' + view.bandText);
      assert.equal(view.auth, 'ready', '머리줄 확인이 끝나 있다');
      assert.equal(view.writeShown, true, '띠가 보이는 동안 머리줄 저장 안 단추도 보인다: ' + view.bandText);
      assert.ok(['저장 안 됨', '저장 대기'].includes(view.writeText), '머리줄 단추 글: ' + view.writeText);
      await context.close();
    } finally { await browser.close(); h.server.close(); }
  });
}

for (const hash of ['', '#my/shelf', '#my/tree', '#my/board', '#my/network']) {
  test(`#1985 1440·밤: 주소 "${hash || '(없음)'}"에서 충돌 띠를 새로 고쳐도 머리줄 저장 안 됨 단추가 보인다`, browserOpt, async () => {
    if (browserSkip) assert.fail(browserSkip);
    const h = await serve1985({ subject: 'usr_1985_hash' });
    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
      await context.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      const { p2 } = await conflictPair(h, context, hash);
      await p2.reload({ waitUntil: 'load' });
      await waitBand(p2, '다른 곳에서 기록이 바뀌었어요');
      const view = await headerView(p2);
      assert.equal(view.auth, 'ready', '머리줄 확인이 끝나 있다');
      assert.equal(view.writeShown, true, '띠가 보이는 동안 머리줄 저장 안 됨 단추도 보인다(글: ' + view.writeText + ')');
      assert.equal(view.writeText, '저장 안 됨');
      await context.close();
    } finally { await browser.close(); h.server.close(); }
  });
}

// ---------------------------------------------------------------- 3 단위: 복원 문구는 실제로 로그인 전 내용일 때만 로그인 말을 한다
function memStorage() {
  const map = new Map();
  return { getItem: key => (map.has(key) ? map.get(key) : null), setItem: (key, value) => { map.set(key, String(value)); }, removeItem: key => { map.delete(key); }, key: index => [...map.keys()][index] ?? null, get length() { return map.size; } };
}
function fakeApi() {
  const api = { mode: 'ok', server: { version: 1, trees: [] }, revision: 0, writes: [] };
  api.get = async () => ({ ok: true, revision: api.revision, state: structuredClone(api.server), subject: 'member-1985', writeSubjectBound: true });
  api.put = async body => {
    api.writes.push(body);
    if (api.mode === 'ok') { api.server = structuredClone(body.state); return { ok: true, revision: ++api.revision }; }
    if (api.mode === '401') return { ok: false, status: 401, code: 'unauthenticated', message: null };
    if (api.mode === '429') return { ok: false, status: 429, code: 'rate_limited', retryAfterSeconds: 60, message: null };
    return { ok: false, status: 413, code: 'payload_too_large', message: '보내는 기록이 너무 커요.' };
  };
  api.logout = async () => ({ ok: true });
  return api;
}
function sessionFor(api, draftStorage) {
  return createMemberSession({ api, draftStorage, cacheStorage: null, delay: () => new Promise(() => {}), schedule: () => 0, cancelSchedule: () => {}, makeClientKey: (() => { let i = 0; return () => `k-${++i}`; })() });
}
// 저장을 실패시킨 탭이 남긴 보관본으로 다시 열면, 그 복원 문구를 돌려준다.
async function restoreAfter(mode) {
  const api = fakeApi(), draftStorage = memStorage();
  const first = sessionFor(api, draftStorage);
  await first.start();
  first.apply('new', fields);
  api.mode = mode;
  await first.act('retry');
  api.mode = 'ok';
  const again = sessionFor(api, draftStorage);
  await again.start();
  return again.status();
}

test('#1985 복원 문구: 로그인 만료로 남긴 내용은 로그인 전 내용이라고 말한다', async () => {
  const got = await restoreAfter('401');
  assert.match(got.detail || '', /로그인 전에 저장하지 못한 내용을 복원했어요/, 'detail: ' + got.detail);
});

test('#1985 복원 문구: 요청이 너무 많아 남긴 내용은 로그인과 상관없다고 말한다', async () => {
  const got = await restoreAfter('429');
  assert.doesNotMatch(got.detail || '', /로그인/, '로그인과 무관한 복원에 로그인 말이 나오면 안 된다: ' + got.detail);
  assert.match(got.detail || '', /저장하지 못한 내용을 되살렸어요/, 'detail: ' + got.detail);
});

test('#1985 복원 문구: 서버가 받지 않은 크기 초과 내용도 로그인과 상관없다고 말한다', async () => {
  const got = await restoreAfter('413');
  assert.doesNotMatch(got.detail || '', /로그인/, '로그인과 무관한 복원에 로그인 말이 나오면 안 된다: ' + got.detail);
  assert.match(got.detail || '', /저장하지 못한 내용을 되살렸어요/, 'detail: ' + got.detail);
});

// ---------------------------------------------------------------- 2 단위: 로그인 안내의 사실 — 보관 실패는 사실대로
test('#1985 로그인 안내: 기기 보관에 실패하면 보관 실패를 사실대로 말한다', async () => {
  const api = fakeApi();
  const failing = { getItem: () => null, setItem() { throw new Error('quota'); }, removeItem() {}, key: () => null, length: 0 };
  const session = sessionFor(api, failing);
  await session.start();
  session.apply('new', fields);
  api.mode = '401';
  await session.act('retry');
  const got = session.status();
  assert.equal(got.phase, 'login');
  assert.match(got.detail || '', /이 기기에도? 잠시 담아 두지 못했어요/, 'detail: ' + got.detail);
  assert.doesNotMatch(got.detail || '', /새로고침/, 'detail: ' + got.detail);
});
