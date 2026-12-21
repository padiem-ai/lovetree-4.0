// #2286 화면 간 시험: 서재가 열린 채 다른 곳(셸 글쓰기 판의 쉬운 추가)에서 순간을 담으면
// 서재 카드의 순간 수가 새로 고침 없이 늘어난다. 공용 저장소(LT41MomentStore)의 한 신호로
// 서재를 다시 만드는지 검사하고, 되돌리면 순간 저장 알림(momentsSaved)을 받지 못해 실패한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const REQUIRE = process.env.LT_SHARED_STATE_2286_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 화면 시험을 건너뜀'; }
if (REQUIRE && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 화면 시험을 건너뜀(확장자 검사)';

function tree(n) {
  let t = createTree({ subject: '시험 가수', title: '시험 트리 ' + n, note: '', emotion: '설렘', date: '2026-12-07', url: '' }, '2026-12-07T00:00:00Z');
  for (let i = 1; i < 3; i++) t = addMoment(t, { title: '순간 ' + i, note: '', emotion: '설렘', date: '2026-12-0' + i, url: '' }, t.moments[0].id, '2026-12-07T00:0' + i + ':00Z');
  return t;
}

test('#2286 서재가 열린 채 담은 순간이 새로 고침 없이 서재 카드에 보인다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#333"/></svg>' }));
    await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const state = { version: 1, trees: [tree(1)], prefs: {} };
    await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-12-07T09:00:00.000Z' }) }));
    const page = await ctx.newPage();
    await page.goto(origin + '/v41/?account=1', { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.evaluate(() => { location.hash = '#my/shelf'; });
    await page.waitForFunction(() => { const f = document.querySelector('#view:not([hidden])'); return f?.contentDocument?.documentElement?.dataset?.v41Screen === 'shelf'; }, null, { timeout: 20000 });
    const frame = () => page.frames().filter((f) => /track32-bookshelf/.test(f.url())).find((f) => { try { const el = f.frameElement?.(); return !!el && !el.hidden; } catch { return false; } });
    await frame().waitForSelector('.book-card', { timeout: 15000 });
    const metaText = () => frame().locator('.book-card .book-card-meta-date .meta-full').first().innerText();
    assert.match(await metaText(), /^3개/, '서재 카드가 처음에 순간 3개를 보인다(실제 값: ' + (await metaText().catch(() => '(없음)')) + ')');
    // 공용 저장소가 이 문서에 싣어 있는지 — 신호 한 벌의 앞 조건이다.
    assert.equal(await frame().evaluate(() => typeof globalThis.LT41MomentStore?.subscribe), 'function', '공용 저장소 모듈이 서재 문서에 싣어 진다');
    // 다른 화면(셸 글쓰기 판의 쉬운 추가)에서 순간을 담는다 — 서재 프레임은 그대로 둔다.
    await page.click('#write-menu');
    await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 5000 });
    await page.fill('#quick-url', 'https://example.com/2286-added.jpg');
    await page.waitForFunction(() => !document.getElementById('quick-submit')?.disabled, null, { timeout: 5000 });
    await page.click('#quick-submit');
    // 새로 고침 없이 같은 프레임에서 카드가 3개로 바뀌는지 — 저장 알림(momentsSaved)이 한 신호로 온다.
    await page.waitForFunction(() => {
      const f = document.querySelector('#view:not([hidden])');
      const el = f?.contentDocument?.querySelector('.book-card .book-card-meta-date .meta-full');
      return !!el && el.textContent.startsWith('4개');
    }, null, { timeout: 15000 });
    assert.match(await metaText(), /^4개/, '담은 직후 서재 카드가 순간 4개를 보인다');
    // 프레임이 다시 열리지 않았는지(옛 길의 location.reload 대신 같은 문서에서 다시 그린다).
    const same = await page.evaluate(() => {
      const f = document.querySelector('#view:not([hidden])');
      return !!f && /track32-bookshelf/.test(f.contentWindow.location.href);
    });
    assert.equal(same, true, '서재 프레임이 새로 고침 없이 같은 문서로 남는다');
    await ctx.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('#2286 책이 열린 채 담은 순간이 새로 고침 없이 책 목록에 보인다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#333"/></svg>' }));
    await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const state = { version: 1, trees: [tree(1)], prefs: {} };
    await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-12-07T09:00:00.000Z' }) }));
    const page = await ctx.newPage();
    await page.goto(origin + '/v41/?account=1', { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    // 같은 문서가 남는지 보는 표시 — 다시 열리면 지워진다.
    await page.evaluate(() => { globalThis.__LT2286_BOOK_MARK__ = 'kept'; });
    await page.evaluate(() => { location.hash = '#my/book'; });
    await page.waitForFunction(() => { const f = document.querySelector('#view:not([hidden])'); return f?.contentDocument?.documentElement?.dataset?.v41Screen === 'book'; }, null, { timeout: 20000 });
    const frame = () => page.frames().filter((f) => /track59-sketchbook/.test(f.url())).find((f) => { try { const el = f.frameElement?.(); return !!el && !el.hidden; } catch { return false; } });
    await frame().waitForFunction(() => !!globalThis.__TRACK59__?.getState, null, { timeout: 20000 });
    const before = await frame().evaluate(() => ({
      count: globalThis.LTDEMO?.moments?.length ?? -1,
      total: globalThis.__TRACK59__?.getState?.()?.total ?? -1,
      pageIds: globalThis.__TRACK59__?.getState?.()?.pageIds?.length ?? -1,
    }));
    assert.equal(before.count, 3, '책이 처음에 순간 3개를 보인다(실제 값: ' + JSON.stringify(before) + ')');
    // 앞 조건: 공용 저장소 모듈이 이 문서에 싣어 있고 구독이 실제로 걸려 있어야 한다 — 되돌리면 여기서 실패한다.
    // 모듈이 이미 실려 있어도 되돌린 코드는 아직 구독하지 않으므로, 신호 횟수는 0으로 남는다.
    const storeInfo = await frame().evaluate(() => ({
      subscribe: typeof globalThis.LT41MomentStore?.subscribe,
      version: globalThis.LT41MomentStore?.version?.() ?? -1,
    }));
    assert.equal(storeInfo.subscribe, 'function', '공용 저장소 모듈이 책 문서에 싣어 진다');
    await frame().evaluate(() => { globalThis.__LT2286_BOOK_MARK__ = 'kept'; });
    assert.equal(storeInfo.version, 0, '책이 열린 뒤 아직 저장 신호가 없다(구독 앞 조건) — 실제: ' + JSON.stringify(storeInfo));
    const hrefBefore = await frame().evaluate(() => location.href);
    // 다른 화면(셸 글쓰기 판의 쉬운 추가)에서 순간을 담는다 — 책 프레임은 그대로 둔다.
    await page.click('#write-menu');
    await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 5000 });
    await page.fill('#quick-url', 'https://example.com/2286-book-added.jpg');
    await page.waitForFunction(() => !document.getElementById('quick-submit')?.disabled, null, { timeout: 5000 });
    await page.click('#quick-submit');
    // 새로 고침 없이 같은 프레임의 순간 목록·쪽 수·최근본이 새 순간을 포함한다 — 저장 알림(momentsSaved)이 한 신호로 온다.
    // 신호 횟수(store.version)가 1 이상 오르고 그 뒤에야 목록이 따라온 것까지 본다 — 옛 알림만으로는 이 순서를 만들 수 없다.
    await page.waitForFunction(() => {
      const f = document.querySelector('#view:not([hidden])');
      const win = f?.contentWindow;
      const demo = win?.LTDEMO;
      const st = win?.__TRACK59__?.getState?.();
      const version = win?.LT41MomentStore?.version?.() ?? -1;
      return !!demo && demo.moments?.length === 4 && !!st && st.pageIds?.length === 4 && st.recent?.length >= 2 && version >= 1;
    }, null, { timeout: 15000 }).catch(async () => {
      const dump = await frame().evaluate(() => ({
        count: globalThis.LTDEMO?.moments?.length ?? -1,
        state: globalThis.__TRACK59__?.getState?.() || null,
        version: globalThis.LT41MomentStore?.version?.() ?? -1,
      })).catch(() => null);
      assert.fail('담은 직후 책이 새로 고침 없이 따라오지 않음: ' + JSON.stringify(dump));
    });
    const after = await frame().evaluate(() => ({
      count: globalThis.LTDEMO?.moments?.length ?? -1,
      pageIds: globalThis.__TRACK59__?.getState?.()?.pageIds?.length ?? -1,
      recent: globalThis.__TRACK59__?.getState?.()?.recent?.length ?? -1,
      version: globalThis.LT41MomentStore?.version?.() ?? -1,
      href: location.href,
    }));
    assert.ok(after.version >= 1, '담은 뒤 공용 저장소 신호 횟수가 올랐다(실제: ' + after.version + ')');
    assert.equal(after.count, 4, '담은 직후 책 순간이 4개가 된다');
    assert.equal(after.pageIds, 4, '담은 직후 책 쪽 목록에 새 순간이 들어간다');
    assert.ok(after.recent >= 2, '담은 직후 최근본 목록에 새 순간이 오른다');
    assert.equal(after.href, hrefBefore, '책 프레임이 새로 고침 없이 같은 문서로 남는다');
    // 같은 문서가 실제로 남았는지는 표시로 본다 — 주소가 같아도 다시 열리면 표시가 사라진다.
    const markAfter = await frame().evaluate(() => globalThis.__LT2286_BOOK_MARK__ || '(없음)');
    assert.equal(markAfter, 'kept', '담은 뒤에도 같은 책 문서가 남는다(다시 열리지 않는다) — 실제: ' + String(markAfter));
    const shellCount = await page.evaluate(() => window.LT41?.tree?.moments?.length);
    assert.equal(shellCount, 4, '셸 원본도 같은 순간을 본다');
    await ctx.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('#2286 첫 화면이 열린 채 담은 순간이 새로 고침 없이 숫자에 보인다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#333"/></svg>' }));
    await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const state = { version: 1, trees: [tree(1)], prefs: {} };
    await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-12-07T09:00:00.000Z' }) }));
    const page = await ctx.newPage();
    await page.goto(origin + '/v41/?account=1', { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    const homeFrame = () => page.frames().find((f) => /\/v41\/home\.html/.test(f.url()) && !f.url().includes('home.js'));
    await page.waitForFunction(() => {
      const f = [...document.querySelectorAll('iframe')].find((el) => /home\.html/.test(el.src) && !el.hidden);
      return !!f?.contentWindow?.LT41MomentStore;
    }, null, { timeout: 20000 }).catch(() => {});
    for (let i = 0; i < 40 && !homeFrame(); i++) await page.waitForTimeout(250);
    assert.ok(homeFrame(), '첫 화면 프레임이 열리지 않음');
    await homeFrame().waitForFunction(() => typeof globalThis.LT41MomentStore?.subscribe === 'function', null, { timeout: 20000 });
    // 숫자 줄은 순간을 보유한 회원일 때만 그려지며 궤도 그림자 안에 있다 — 셸 기록이 도착해 줄이 보일 때까지 기다린다.
    await homeFrame().waitForFunction(() => {
      const roots = [document];
      const orbitEl = document.querySelector('#orbit');
      if (orbitEl?.shadowRoot) roots.push(orbitEl.shadowRoot);
      return roots.some((root) => [...root.querySelectorAll('.home-count-item')].some((n) => /순간\s*3/.test(n.textContent || '')));
    }, null, { timeout: 20000 });
    const readCount = () => homeFrame().evaluate(() => {
      const roots = [document];
      const orbitEl = document.querySelector('#orbit');
      if (orbitEl?.shadowRoot) roots.push(orbitEl.shadowRoot);
      const items = roots.flatMap((root) => [...root.querySelectorAll('.home-count-item')].map((n) => (n.textContent || '').trim()));
      const momentsItem = items.find((t) => t.startsWith('순간')) || '';
      return { items, momentsItem, version: globalThis.LT41MomentStore?.version?.() ?? -1, href: location.href };
    });
    const before = await readCount();
    assert.match(before.momentsItem, /순간\s*3/, '첫 화면이 처음에 순간 3개를 보인다(실제: ' + JSON.stringify(before) + ')');
    assert.equal(await homeFrame().evaluate(() => typeof globalThis.LT41MomentStore?.subscribe), 'function', '공용 저장소 모듈이 첫 화면 문서에 싣어 진다');
    assert.equal(before.version, 0, '첫 화면이 열린 뒤 아직 저장 신호가 없다(구독 앞 조건) — 실제: ' + before.version);
    await homeFrame().evaluate(() => { globalThis.__LT2286_HOME_MARK__ = 'kept'; });
    const hrefBefore = before.href;
    // 다른 화면(셸 글쓰기 판의 쉬운 추가)에서 순간을 담는다 — 첫 화면 프레임은 그대로 둔다.
    await page.click('#write-menu');
    await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 5000 });
    await page.fill('#quick-url', 'https://example.com/2286-home-added.jpg');
    await page.waitForFunction(() => !document.getElementById('quick-submit')?.disabled, null, { timeout: 5000 });
    await page.click('#quick-submit');
    await homeFrame().waitForFunction(() => {
      const roots = [document];
      const orbitEl = document.querySelector('#orbit');
      if (orbitEl?.shadowRoot) roots.push(orbitEl.shadowRoot);
      const item = roots.flatMap((root) => [...root.querySelectorAll('.home-count-item')].map((n) => (n.textContent || '').trim())).find((t) => t.startsWith('순간')) || '';
      const version = globalThis.LT41MomentStore?.version?.() ?? -1;
      return /순간\s*4/.test(item) && version >= 1;
    }, null, { timeout: 15000 }).catch(async () => {
      const dump = await readCount().catch(() => null);
      assert.fail('담은 직후 첫 화면 숫자가 새로 고침 없이 따라오지 않음: ' + JSON.stringify(dump));
    });
    const after = await readCount();
    assert.match(after.momentsItem, /순간\s*4/, '담은 직후 첫 화면 숫자가 순간 4개를 보인다');
    assert.ok(after.version >= 1, '담은 뒤 공용 저장소 신호 횟수가 올랐다(실제: ' + after.version + ')');
    assert.equal(after.href, hrefBefore, '첫 화면 프레임이 새로 고침 없이 같은 문서로 남는다');
    const markAfter = await homeFrame().evaluate(() => globalThis.__LT2286_HOME_MARK__ || '(없음)');
    assert.equal(markAfter, 'kept', '담은 뒤에도 같은 첫 화면 문서가 남는다(다시 열리지 않는다) — 실제: ' + String(markAfter));
    const shellCount = await page.evaluate(() => window.LT41?.tree?.moments?.length);
    assert.equal(shellCount, 4, '셸 원본도 같은 순간을 본다');
    await ctx.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('#2286 보드가 열린 채 담은 순간이 새로 고침 없이 보드 카드에 보인다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#333"/></svg>' }));
    await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const state = { version: 1, trees: [tree(1)], prefs: {} };
    await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-12-07T09:00:00.000Z' }) }));
    const page = await ctx.newPage();
    await page.goto(origin + '/v41/?account=1', { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.evaluate(() => { location.hash = '#my/board'; });
    await page.waitForFunction(() => { const f = document.querySelector('#view:not([hidden])'); return f?.contentDocument?.documentElement?.dataset?.v41Screen === 'board'; }, null, { timeout: 20000 });
    const frame = () => page.frames().filter((f) => /track58-pinboard/.test(f.url())).find((f) => { try { const el = f.frameElement?.(); return !!el && !el.hidden; } catch { return false; } });
    await frame().waitForFunction(() => document.querySelectorAll('#cardLayer .card').length > 0, null, { timeout: 20000 });
    await page.waitForTimeout(1200);
    const before = await frame().evaluate(() => ({
      cards: document.querySelectorAll('#cardLayer .card').length,
      moments: globalThis.__LT58?.state?.moments ?? -1,
      version: globalThis.LT41MomentStore?.version?.() ?? -1,
    }));
    assert.equal(before.cards, 3, '보드가 처음에 카드 3장을 보인다(실제 값: ' + JSON.stringify(before) + ')');
    assert.equal(await frame().evaluate(() => typeof globalThis.LT41MomentStore?.subscribe), 'function', '공용 저장소 모듈이 보드 문서에 싣어 진다');
    assert.equal(before.version, 0, '보드가 열린 뒤 아직 저장 신호가 없다(구독 앞 조건) — 실제: ' + before.version);
    await frame().evaluate(() => { globalThis.__LT2286_BOARD_MARK__ = 'kept'; });
    const hrefBefore = await frame().evaluate(() => location.href);
    // 다른 화면(셸 글쓰기 판의 쉬운 추가)에서 순간을 담는다 — 보드 프레임은 그대로 둔다.
    await page.click('#write-menu');
    await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 5000 });
    await page.fill('#quick-url', 'https://example.com/2286-board-added.jpg');
    await page.waitForFunction(() => !document.getElementById('quick-submit')?.disabled, null, { timeout: 5000 });
    await page.click('#quick-submit');
    await page.waitForFunction(() => {
      const f = document.querySelector('#view:not([hidden])');
      const win = f?.contentWindow;
      const st = win?.__LT58?.state;
      const version = win?.LT41MomentStore?.version?.() ?? -1;
      return !!st && st.moments === 4 && version >= 1;
    }, null, { timeout: 15000 }).catch(async () => {
      const dump = await frame().evaluate(() => ({
        cards: document.querySelectorAll('#cardLayer .card').length,
        state: globalThis.__LT58?.state || null,
        version: globalThis.LT41MomentStore?.version?.() ?? -1,
      })).catch(() => null);
      assert.fail('담은 직후 보드가 새로 고침 없이 따라오지 않음: ' + JSON.stringify(dump));
    });
    const after = await frame().evaluate(() => ({
      cards: document.querySelectorAll('#cardLayer .card').length,
      moments: globalThis.__LT58?.state?.moments ?? -1,
      version: globalThis.LT41MomentStore?.version?.() ?? -1,
      href: location.href,
      mark: globalThis.__LT2286_BOARD_MARK__ || '(없음)',
    }));
    assert.equal(after.cards, 4, '담은 직후 보드 카드가 4장이 된다');
    assert.equal(after.moments, 4, '담은 직후 보드 상태 순간이 4개가 된다');
    assert.ok(after.version >= 1, '담은 뒤 공용 저장소 신호 횟수가 올랐다(실제: ' + after.version + ')');
    assert.equal(after.href, hrefBefore, '보드 프레임이 새로 고침 없이 같은 문서로 남는다');
    assert.equal(after.mark, 'kept', '담은 뒤에도 같은 보드 문서가 남는다(다시 열리지 않는다) — 실제: ' + String(after.mark));
    const shellCount = await page.evaluate(() => window.LT41?.tree?.moments?.length);
    assert.equal(shellCount, 4, '셸 원본도 같은 순간을 본다');
    await ctx.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
