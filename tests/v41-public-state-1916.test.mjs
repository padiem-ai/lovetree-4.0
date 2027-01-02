// 공개 상태 표시 — #1916 (1·18·49번). 서버가 아는 공개 여부와 화면 표시가 같아야 한다.
// 화면 시험은 크롬이 있을 때만 돈다(LT_1916_REQUIRE=1 이면 없을 때 실패 — CI 화면 잡). 새 소식 읽음은 브라우저 없이 돈다.
// 로그인한 기록은 가짜 서버 응답으로 채운다(시험 계정·실제 기록 없음). 390×844·1440×900, 밤.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { mountUpdates, readSeen, markSeen } from '../public/v41/updates.mjs';

const REQUIRE = process.env.LT_1916_REQUIRE === '1';
let chromium, skip = null;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Chromium 실행 파일 없음';
} catch { skip = 'playwright 패키지 없음'; }
const BROWSER = { skip: REQUIRE ? false : (skip || undefined), timeout: 240000 };
const SIZES = [[390, 844], [1440, 900]];
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const JSON_HEAD = { contentType: 'application/json' };
const toastText = (page) => page.evaluate(() => document.getElementById('toast')?.textContent || '');

const moment = (id, title, date) => ({
  id, parentId: null, title, note: '', emotion: '설렘', date, relation: '', links: [], url: '', createdAt: date + 'T09:00:00.000Z'
});
// 트리는 시작 순간이 하나여야 한다 — 앞 순간 아래로 이어 붙인다.
function makeTree(id, title, count, label) {
  const list = Array.from({ length: count }, (_, i) => moment(id + '-m' + i, label + ' ' + (i + 1), '2026-10-' + String(1 + (i % 28)).padStart(2, '0')));
  return { id, title, subject: '가수', edges: [], moments: list.map((item, i) => ({ ...item, parentId: i ? list[i - 1].id : null })) };
}
const WORKSPACE = (trees, bound = true) => JSON.stringify({
  revision: 1, state: { version: 1, trees, prefs: {} }, subject: 'fixture-1916', writeSubjectBound: bound, savedAt: '2026-11-20T09:00:00.000Z'
});

// 가짜 서버. visibility: 트리별 공개 상태(조회 실패는 lookupFail 에 트리 번호를 넣는다). 부른 길은 calls 에 쌓인다.
async function installApi(ctx, { trees, shares = [], visibility = {}, lookupFail = false, writeFail = false, bound = true, putStatus = 0 }) {
  const server = { calls: [], visibility: { ...visibility }, lookupFail, writeFail, putStatus, shares };
  await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, ...JSON_HEAD, body: '{"ok":true,"items":[],"shares":[]}' }));
  await ctx.route('**/api/workspace**', (route) => {
    const request = route.request();
    if (request.method() === 'PUT' && server.putStatus) return route.fulfill({ status: server.putStatus, ...JSON_HEAD, body: '{"ok":false,"error":{"code":"revision_conflict"}}' });
    if (request.method() === 'PUT') {
      // 실제 서버의 PUT 응답 모양(server/workspace-service.js)과 같게: 요청의 expectedRevision 다음 번호와 저장 시각만 준다(#2049).
      const { expectedRevision } = request.postDataJSON();
      return route.fulfill({ status: 200, ...JSON_HEAD, body: JSON.stringify({ revision: expectedRevision + 1, savedAt: '2026-11-20T09:00:00.000Z' }) });
    }
    return route.fulfill({ status: 200, ...JSON_HEAD, body: WORKSPACE(trees, bound) });
  });
  await ctx.route('**/api/shares', (route) => route.fulfill({ status: 200, ...JSON_HEAD, body: JSON.stringify({ ok: true, shares: server.shares, nextCursor: null }) }));
  await ctx.route('**/api/trees/*/visibility', (route) => {
    const request = route.request();
    const treeId = decodeURIComponent(new URL(request.url()).pathname.split('/')[3]);
    server.calls.push(request.method() + ' ' + treeId);
    if (request.method() === 'PUT') {
      if (server.writeFail) return route.fulfill({ status: 500, ...JSON_HEAD, body: '{"ok":false,"error":{"code":"server_error"}}' });
      server.visibility[treeId] = request.postDataJSON().visibility;
      return route.fulfill({ status: 200, ...JSON_HEAD, body: JSON.stringify({ treeId, visibility: server.visibility[treeId], discover: false }) });
    }
    if (server.lookupFail) return route.fulfill({ status: 500, ...JSON_HEAD, body: '{"ok":false,"error":{"code":"server_error"}}' });
    return route.fulfill({ status: 200, ...JSON_HEAD, body: JSON.stringify({ treeId, visibility: server.visibility[treeId] || 'private', discover: false }) });
  });
  return server;
}

async function openMember(browser, origin, size, api, { hash = '#my/shelf', init } = {}) {
  const [width, height] = size;
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'ko-KR', hasTouch: width <= 780, isMobile: width <= 780 });
  await ctx.addInitScript((initial) => { try { localStorage.setItem('lt41.theme', 'night'); for (const [k, v] of Object.entries(initial || {})) localStorage.setItem(k, v); } catch {} }, init || {});
  const server = await installApi(ctx, api);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (error) => { if (!/localStorage/.test(error.message)) errors.push(error.message); });
  await page.goto(origin + '/v41/?account=1' + hash, { waitUntil: 'load' });
  await page.waitForFunction(() => window.LT41?.source === 'server', null, { timeout: 30000 });
  await page.waitForFunction(() => document.getElementById('stage-loading')?.hidden === true, null, { timeout: 20000 });
  // 내 기록이 쓰기 가능으로 확인된 뒤에야 트리 관리 창이 열린다(셸 규칙) — 그 전에 누르면 안내만 뜬다.
  await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: 30000 });
  // 계정 단추가 보이면 셸이 계정 상태를 받아 처리할 준비가 된 것이다(v41-account-settings.test.mjs 와 같은 준비 신호).
  await page.waitForFunction(() => !document.getElementById('account-avatar')?.hidden, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  const intro = page.getByRole('button', { name: '아니요', exact: true });
  if (await intro.isVisible().catch(() => false)) await intro.click();
  return { ctx, page, server, errors };
}

async function shelfReady(page) {
  await page.waitForFunction(() => {
    const f = document.querySelector('iframe#view');
    return !!f && !f.hidden && f.contentWindow?.location.pathname.endsWith('/track32-bookshelf.html') && !!f.contentDocument?.querySelector('#shelfRail [data-book-index]');
  }, null, { timeout: 30000 });
}

// 값이 맞을 때까지 잠깐 기다린다. 끝내 안 맞으면 마지막 값을 돌려줘 단정 글에 찍힌다.
async function until(read, ok, ms = 5000) {
  const start = Date.now();
  let value = await read();
  while (!ok(value) && Date.now() - start < ms) { await sleep(120); value = await read(); }
  return value;
}

async function withBrowser(work) {
  if (skip) assert.fail(skip);
  const server = await serve({}, { port: Number(process.env.LT_TEST_PORT || 0) });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try { await work(browser, origin); } finally {
    await browser.close();
    await new Promise((done) => server.close(done));
  }
}

test('#1916 1번 트리 관리 창이 서버의 공개 여부를 그대로 보여 주고, 바꾸면 표시도 따라간다', BROWSER, async () => {
  await withBrowser(async (browser, origin) => {
    for (const size of SIZES) {
      const tag = size.join('×');
      const tree = makeTree('tree-a', '공개 트리', 3, '순간');
      const { ctx, page, server, errors } = await openMember(browser, origin, size, {
        trees: [tree], visibility: { 'tree-a': 'public' }, shares: [{ treeId: 'tree-a', status: 'active', shareId: 'share-a' }]
      });
      try {
        await shelfReady(page);
        const read = () => page.evaluate(() => {
          const pub = document.querySelector('[data-tree-manager-public]'), priv = document.querySelector('[data-tree-manager-private]');
          const size = (button) => { const r = button.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; };
          return {
            open: document.getElementById('tree-manager').open, pub: pub.getAttribute('aria-checked'), priv: priv.getAttribute('aria-checked'),
            pubSize: size(pub), privSize: size(priv), note: document.getElementById('tree-manager-visibility-note')?.textContent || '',
            toast: document.getElementById('toast')?.textContent || ''
          };
        });
        const openManager = async () => {
          await page.frameLocator('#view').locator('[data-manage-id]').first().evaluate((button) => button.click());
          await page.frameLocator('#view').locator('#bookManageMenu [data-manage-tree]').click();
          const opened = await page.waitForFunction(() => document.getElementById('tree-manager')?.open, null, { timeout: 10000 }).then(() => true, () => false);
          assert.ok(opened, tag + ' 트리 관리 창이 열리지 않는다: ' + await toastText(page));
        };
        const closeManager = async () => {
          await page.locator('[data-close="tree-manager"]').click();
          const closed = await page.waitForFunction(() => !document.getElementById('tree-manager')?.open, null, { timeout: 10000 }).then(() => true, () => false);
          assert.ok(closed, tag + ' 트리 관리 창이 닫히지 않는다: ' + await toastText(page));
        };
        // 1) 서버가 공개라고 답하면 공개가 골라진 채로 열린다. 두 단추의 크기가 같고 누름 영역이 44 이상이다.
        await openManager();
        let state = await until(read, (s) => s.pub === 'true');
        assert.equal(state.pub, 'true', tag + ' 공개 트리의 관리 창에서 공개가 선택돼 보인다');
        assert.equal(state.priv, 'false', tag + ' 나만 보기는 선택되지 않는다');
        assert.ok(server.calls.includes('GET tree-a'), tag + ' 창을 열면 서버 공개 여부를 읽는다 (' + server.calls.join(',') + ')');
        assert.ok(state.pubSize.h >= 44 && state.privSize.h >= 44, tag + ' 두 단추 누름 영역 44 이상 (' + JSON.stringify([state.pubSize, state.privSize]) + ')');
        assert.equal(state.pubSize.h, state.privSize.h, tag + ' 두 단추 높이가 같다(한쪽만 작아 보이지 않는다)');
        // 2) 나만 보기 → 서버가 바뀌고 표시가 따라간다. 다시 공개로.
        await page.locator('[data-tree-manager-private]').click();
        state = await until(read, (s) => s.priv === 'true');
        assert.equal(server.visibility['tree-a'], 'private', tag + ' 서버가 나만 보기로 바뀐다');
        assert.deepEqual([state.pub, state.priv], ['false', 'true'], tag + ' 표시가 나만 보기로 따라간다');
        await page.locator('[data-tree-manager-public]').click();
        state = await until(read, (s) => s.pub === 'true');
        assert.equal(server.visibility['tree-a'], 'public', tag + ' 서버가 공개로 바뀐다');
        assert.deepEqual([state.pub, state.priv], ['true', 'false'], tag + ' 표시가 공개로 따라간다');
        // 3) 다른 곳에서 나만 보기로 바꾼 뒤 다시 열면 새 값을 읽어 보여 준다.
        await closeManager();
        server.visibility['tree-a'] = 'private';
        await openManager();
        state = await until(read, (s) => s.priv === 'true');
        assert.deepEqual([state.pub, state.priv], ['false', 'true'], tag + ' 다시 열면 서버의 새 값을 보여 준다');
        // 4) 못 읽으면 어느 쪽도 고른 것처럼 보이지 않고, 못 읽었다고 알려 준다.
        await closeManager();
        server.visibility['tree-a'] = 'public';
        server.lookupFail = true;
        await openManager();
        state = await until(read, (s) => s.note.length > 0);
        assert.deepEqual([state.pub, state.priv], ['false', 'false'], tag + ' 못 읽으면 어느 쪽도 선택돼 보이지 않는다');
        assert.match(state.note, /불러오지 못했어요/, tag + ' 못 읽었다는 안내가 보인다');
        // 5) 바꾸지 못하면 표시는 그대로이고 실패를 알린다.
        await closeManager();
        server.lookupFail = false;
        await openManager();
        await until(read, (s) => s.pub === 'true');
        server.writeFail = true;
        await page.locator('[data-tree-manager-private]').click();
        state = await until(read, (s) => /바꾸지 못했어요/.test(s.toast));
        assert.match(state.toast, /바꾸지 못했어요/, tag + ' 바꾸지 못하면 알린다');
        assert.deepEqual([state.pub, state.priv], ['true', 'false'], tag + ' 못 바꾸면 표시도 그대로다');
        assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
      } finally { await ctx.close(); }
    }
  });
});

test('#1916 18번 서재 공개만은 저장 알림이 와도 공개 트리를 그대로 보여 준다', BROWSER, async () => {
  await withBrowser(async (browser, origin) => {
    for (const size of SIZES) {
      const tag = size.join('×');
      const trees = [makeTree('tree-a', '공개 트리', 3, '순간'), makeTree('tree-b', '나만 보는 트리', 3, '하루')];
      const { ctx, page, errors } = await openMember(browser, origin, size, {
        trees, visibility: { 'tree-a': 'public' }, shares: [{ treeId: 'tree-a', status: 'active', shareId: 'share-a' }]
      });
      try {
        await shelfReady(page);
        const frame = page.frameLocator('#view');
        const read = () => page.evaluate(() => {
          const doc = document.querySelector('#view').contentDocument;
          return { count: doc.querySelector('#resultCount').textContent, cards: [...doc.querySelectorAll('#shelfRail .book-card [data-book-id]')].map((b) => b.dataset.bookId) };
        });
        await frame.locator('#shelf-filter-inline [data-filter="public"]').click();
        let state = await until(read, (s) => s.cards.length === 1);
        assert.deepEqual(state.cards, ['tree-a'], tag + ' 공개만: 공개 트리 한 권');
        // 셸이 저장을 마치고 화면에 보내는 두 가지 알림(member-runtime.mjs)을 그대로 보낸다.
        const messages = [
          ['저장 알림', { type: 'lt41-trees-saved' }],
          ['배경 저장 알림', { type: 'lt41-trees-saved', background: true, treeId: 'tree-b', momentId: 'tree-b-m0' }]
        ];
        for (const [label, message] of messages) {
          await page.evaluate((value) => document.querySelector('#view').contentWindow.postMessage(value, location.origin), message);
          state = await until(read, (s) => s.cards.length === 1, 1500);
          assert.deepEqual(state.cards, ['tree-a'], tag + ' ' + label + ' 뒤에도 공개만은 공개 트리 한 권');
          assert.equal(state.count, '트리 1개', tag + ' ' + label + ' 뒤 개수 표시');
        }
        await frame.locator('#shelf-filter-inline [data-filter="all"]').click();
        state = await until(read, (s) => s.cards.length === 2);
        assert.equal(state.cards.length, 2, tag + ' 전체로 돌아가면 두 권');
        assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
      } finally { await ctx.close(); }
    }
  });
});

test('#1916 18번 내 순간 찾기는 저장 뒤 새 순간을 보여 주고, 40개가 넘는 결과도 더 보기로 끝까지 볼 수 있다', BROWSER, async () => {
  await withBrowser(async (browser, origin) => {
    for (const size of SIZES) {
      const tag = size.join('×');
      const trees = [makeTree('tree-a', '기억 트리', 130, '기억'), makeTree('tree-b', '다른 트리', 3, '하루')];
      const { ctx, page, errors } = await openMember(browser, origin, size, { trees });
      try {
        await shelfReady(page);
        const frame = page.frameLocator('#view');
        await frame.locator('#shelfMomentLaunch').waitFor({ timeout: 10000 });
        await frame.locator('#shelfMomentLaunch').evaluate((button) => button.click());
        const read = () => page.evaluate(() => {
          const doc = document.querySelector('#view').contentDocument;
          const more = doc.querySelector('.shelf-find-more');
          return {
            count: doc.querySelector('#shelfMomentCount')?.textContent || '',
            cards: doc.querySelectorAll('.shelf-find-card').length,
            first: doc.querySelector('.shelf-find-title')?.textContent || '',
            more: more && !more.hidden ? more.textContent : null,
            moreHeight: more && !more.hidden ? Math.round(more.getBoundingClientRect().height) : 0
          };
        });
        await frame.locator('#shelfMomentQuery').fill('기억');
        // 1) 맞은 130개 가운데 처음 40개만 그리고, 전체 개수와 '더 보기'를 보여 준다.
        let state = await until(read, (s) => s.cards > 0);
        assert.equal(state.count, '130개', tag + ' 찾은 개수는 잘린 40이 아니라 전체');
        assert.equal(state.cards, 40, tag + ' 처음에는 40개를 그린다');
        assert.equal(state.more, '더 보기', tag + ' 나머지를 볼 단추가 있다');
        assert.ok(state.moreHeight >= 44, tag + ' 더 보기 누름 영역 44 이상 (' + state.moreHeight + ')');
        // 2) 눌러 갈수록 늘고, 다 보이면 단추가 사라진다. 상한은 없다.
        const seen = [state.cards];
        for (let guard = 0; guard < 6 && state.more; guard += 1) {
          await frame.locator('.shelf-find-more').evaluate((button) => button.click());
          const before = state.cards;
          state = await until(read, (s) => s.cards > before, 2000);
          seen.push(state.cards);
        }
        assert.deepEqual(seen, [40, 80, 120, 130], tag + ' 더 보기를 누를 때마다 이어서 나온다');
        assert.equal(state.more, null, tag + ' 다 보이면 더 보기가 없다');
        // 3) 저장이 끝나 새 순간이 생기면(셸이 보내는 저장 알림) 다시 치지 않아도 결과에 들어온다.
        await page.evaluate(() => {
          const tree = window.LT41.trees.find((item) => item.id === 'tree-b');
          tree.moments.push({ id: 'tree-b-new', parentId: tree.moments.at(-1).id, title: '기억 새 순간', note: '', emotion: '설렘', date: '2026-12-01', relation: '', links: [], url: '', createdAt: '2026-12-01T09:00:00.000Z' });
          document.querySelector('#view').contentWindow.postMessage({ type: 'lt41-trees-saved' }, location.origin);
        });
        state = await until(read, (s) => s.count === '131개', 3000);
        assert.equal(state.count, '131개', tag + ' 저장 뒤 새 순간까지 센다');
        assert.equal(state.first, '기억 새 순간', tag + ' 가장 최근 새 순간이 맨 앞에 온다');
        assert.ok(state.cards >= 130, tag + ' 이미 펼친 결과는 접히지 않는다 (' + state.cards + ')');
        // 4) 새로 치면 처음 40개부터 다시 본다.
        await frame.locator('#shelfMomentQuery').fill('기억 1');
        state = await until(read, (s) => s.cards > 0);
        assert.ok(state.cards <= 40, tag + ' 새 말로 찾으면 다시 처음 쪽부터 (' + state.cards + ')');
        assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
      } finally { await ctx.close(); }
    }
  });
});

async function openSettingsTab(page, tab) {
  const avatar = page.locator('#account-avatar');
  const desktop = await avatar.isVisible();
  await (desktop ? avatar : page.locator('#mobile-more')).click();
  await page.locator(desktop ? '#account-popover' : '#header-overflow').waitFor({ state: 'visible', timeout: 5000 });
  // #2542: 휴대폰도 동그라미(C) 메뉴의 설정으로 간다(이동판 계정 줄은 없어졌다).
  await page.locator('#account-open-settings').click();
  await page.waitForFunction(() => document.getElementById('account-settings')?.open, null, { timeout: 8000 });
  if (tab !== 'screen') await page.locator('#settings-tab-' + tab).click();
  // 접힌 묶음 안의 설정도 읽을 수 있게 모두 펼친다.
  await page.evaluate(() => { for (const fold of document.querySelectorAll('#account-settings .settings-more-fold')) fold.open = true; });
}

test('#1916 49번 설정의 관계 지도 기본 보기가 저장된 묶음·시간 순을 그대로 보여 준다', BROWSER, async () => {
  await withBrowser(async (browser, origin) => {
    for (const size of SIZES) {
      const tag = size.join('×');
      const { ctx, page, errors } = await openMember(browser, origin, size, { trees: [makeTree('tree-a', '트리', 3, '순간')] }, { hash: '#my/tree', init: { 'lt41.network.view': 'time' } });
      try {
        await openSettingsTab(page, 'screen');
        const checked = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-network-view]')].map((b) => [b.dataset.networkView, b.getAttribute('aria-checked')])));
        assert.deepEqual(await checked(), { network: 'false', tag: 'false', time: 'true' }, tag + ' 저장된 시간 순이 선택돼 보인다');
        await page.evaluate(() => document.querySelector('[data-network-view="tag"]').click());
        assert.deepEqual(await checked(), { network: 'false', tag: 'true', time: 'false' }, tag + ' 묶음을 고르면 묶음이 선택돼 보인다');
        assert.equal(await page.evaluate(() => localStorage.getItem('lt41.network.view')), 'tag', tag + ' 저장값은 묶음');
        assert.match(await toastText(page), /묶음/, tag + ' 안내도 묶음으로 말한다');
        await page.evaluate(() => document.querySelector('[data-network-view="time"]').click());
        assert.match(await toastText(page), /시간 순/, tag + ' 시간 순을 고르면 안내도 시간 순');
        await page.evaluate(() => document.querySelector('[data-network-view="network"]').click());
        assert.match(await toastText(page), /이어진 길/, tag + ' 이어진 길을 고르면 안내도 이어진 길');
        assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
      } finally { await ctx.close(); }
    }
  });
});

test('#1916 49번 첫 화면 가운데 순간은 저장하지 못하면 바꿨다고 하지 않는다', BROWSER, async () => {
  await withBrowser(async (browser, origin) => {
    for (const size of SIZES) {
      const tag = size.join('×');
      // 저장 연결이 이 기록의 주인으로 확인되지 않은 상태(읽기만 되는 상태) — 설정은 서버에 저장할 수 없다.
      const { ctx, page, errors } = await openMember(browser, origin, size, { trees: [makeTree('tree-a', '트리', 3, '순간')], bound: false }, { hash: '#my/tree' });
      try {
        await openSettingsTab(page, 'screen');
        const checkedMode = () => page.evaluate(() => [...document.querySelectorAll('#settings-card-pick [role="radio"]')].filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.dataset.homeMoment));
        const before = await checkedMode();
        await page.evaluate(() => document.querySelector('#settings-card-pick [data-home-moment="random"]').click());
        const toast = await toastText(page);
        assert.doesNotMatch(toast, /바꿨어요/, tag + ' 저장하지 못했는데 바꿨다고 말하지 않는다 (' + toast + ')');
        assert.match(toast, /저장하지 못했어요/, tag + ' 저장하지 못했다고 알린다 (' + toast + ')');
        assert.deepEqual(await checkedMode(), before, tag + ' 선택 표시도 그대로다');
        assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
      } finally { await ctx.close(); }
    }
  });
});

test('#1916 49번 설정의 트리별 공개 목록은 못 읽은 트리를 나만 보기로 보여 주지 않는다', BROWSER, async () => {
  await withBrowser(async (browser, origin) => {
    for (const size of SIZES) {
      const tag = size.join('×');
      const trees = [makeTree('tree-a', '공개 트리', 3, '순간'), makeTree('tree-b', '나만 보는 트리', 3, '하루')];
      const { ctx, page, server, errors } = await openMember(browser, origin, size, { trees, visibility: { 'tree-a': 'public', 'tree-b': 'private' }, lookupFail: true }, { hash: '#my/tree' });
      try {
        const rows = () => page.evaluate(() => [...document.querySelectorAll('#settings-tree-visibility-list .settings-row')].map((row) => ({
          id: row.dataset.treeId, text: row.querySelector('.settings-label').textContent,
          checked: [...row.querySelectorAll('[role="radio"]')].filter((b) => b.getAttribute('aria-checked') === 'true').map((b) => b.dataset.treeVisibilityValue)
        })));
        const close = async () => { await page.locator('#account-settings [data-close="account-settings"]').first().click(); await page.waitForFunction(() => !document.getElementById('account-settings')?.open, null, { timeout: 8000 }); };
        // 1) 못 읽으면 어느 쪽도 고른 것처럼 보이지 않고, 못 읽었다고 적는다.
        await openSettingsTab(page, 'records');
        let list = await until(rows, (value) => value.length === 2 && value.every((row) => /불러오지 못했어요/.test(row.text)));
        assert.deepEqual(list.map((row) => row.checked), [[], []], tag + ' 못 읽은 트리는 어느 쪽도 선택돼 보이지 않는다 (' + JSON.stringify(list) + ')');
        assert.ok(list.every((row) => /불러오지 못했어요/.test(row.text)), tag + ' 못 읽었다고 적는다');
        // 2) 다시 열어 읽으면 서버 값 그대로.
        await close();
        server.lookupFail = false;
        await openSettingsTab(page, 'records');
        list = await until(rows, (value) => value.length === 2 && value.every((row) => row.checked.length === 1));
        assert.deepEqual(list.map((row) => [row.id, row.checked[0]]), [['tree-a', 'public'], ['tree-b', 'private']], tag + ' 읽으면 서버 값 그대로');
        assert.ok(list.every((row) => !/불러오지 못했어요/.test(row.text)), tag + ' 읽은 트리에는 못 읽었다는 말이 없다');
        assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
      } finally { await ctx.close(); }
    }
  });
});

// 새 소식 읽음 표시: 옛 소식을 열어도 이미 본 최신 버전 표시가 뒤로 가지 않는다(브라우저 없이 돈다).
test('#1916 49번 옛 새 소식을 열어도 읽음 표시가 뒤로 가지 않는다', async () => {
  const UPDATES = [
    { version: '4.1.17', date: '2026.12.01', items: [{ kind: 'new', text: '최신 소식', source: 'team' }] },
    { version: '4.1.16', date: '2026.11.29', items: [{ kind: 'new', text: '지난 소식', source: 'team' }] },
    { version: '4.1.1', date: '2026.11.01', items: [{ kind: 'fix', text: '아주 옛 소식', source: 'team' }] }
  ];
  const memory = new Map();
  const storage = { getItem: (key) => (memory.has(key) ? memory.get(key) : null), setItem: (key, value) => memory.set(key, String(value)) };
  const els = {};
  const $ = (id) => (els[id] ||= { hidden: true, textContent: '', innerHTML: '', addEventListener() {}, showModal() {} });
  const dots = [];
  const mount = mountUpdates({ $, showPanel() {}, storage, onDot: (unread) => dots.push(unread), fetchJson: async () => UPDATES });
  markSeen(storage, '4.1.17');
  await mount.openUpdates('4.1.1');
  assert.equal(readSeen(storage), '4.1.17', '옛 소식을 열어도 본 버전은 최신 그대로');
  assert.equal(dots.at(-1), false, '새 소식 점이 다시 켜지지 않는다');
  // 아직 못 본 새 소식은 열면 읽음으로 바뀐다.
  markSeen(storage, '4.1.1');
  assert.equal(readSeen(storage), '4.1.1');
  await mount.openUpdates('4.1.16');
  assert.equal(readSeen(storage), '4.1.16', '더 새로운 소식을 열면 읽음이 앞으로 간다');
  assert.equal(dots.at(-1), true, '그래도 최신보다 앞이면 점이 남는다');
  await mount.openUpdates();
  assert.equal(readSeen(storage), '4.1.17', '입구에서 열면 최신까지 읽음');
  assert.equal(dots.at(-1), false);
});

test('트리 관리: 나만 보기인데 링크가 열려 있으면 링크로만 공유로 보인다', BROWSER, async () => {
  await withBrowser(async (browser, origin) => {
    const tree = makeTree('tree-a', '링크 트리', 3, '순간');
    const { ctx, page, errors } = await openMember(browser, origin, SIZES[0], { trees: [tree], visibility: { 'tree-a': 'private' } });
    try {
      await ctx.route('**/api/trees/*/visibility?active=1', (route) => route.fulfill({ status: 200, ...JSON_HEAD, body: JSON.stringify({ treeId: 'tree-a', visibility: 'private', discover: false, activeShares: [{ id: 'share-a' }] }) }));
      await shelfReady(page);
      await page.frameLocator('#view').locator('[data-manage-id]').first().evaluate((button) => button.click());
      await page.frameLocator('#view').locator('#bookManageMenu [data-manage-tree]').click();
      await page.waitForFunction(() => document.getElementById('tree-manager-visibility-note')?.textContent.startsWith('링크로만 공유'), null, { timeout: 10000 });
      assert.equal(await page.locator('[data-tree-manager-private]').first().getAttribute('aria-checked'), 'false');
      assert.equal(await page.locator('[data-tree-manager-public]').first().getAttribute('aria-checked'), 'false');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
});
