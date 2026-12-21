import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import { openShellState } from './helpers/shell-states.mjs';

// #2329: 배경 조용 확인(check)의 GET /api/workspace 응답을 붙잡아 두고, 그 사이 쉬운 추가로 순간을 담아
// 저장 응답(개정+1)이 끝난 뒤에 옛 개정(순간 3개) 그대로 보낸다. 셸이 옛 응답으로 표시본·세션 문서를 덮으면
// 첫 화면 숫자가 3으로 되돌아간다. 부하 없이 순서만으로 재현한다.
const REQUIRED = process.env.LT_STALE_SYNC_2329_REQUIRE === '1';
let chromium, unavailable = '';
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) unavailable = '화면 시험용 브라우저가 없습니다.';
} catch { unavailable = '화면 시험용 브라우저가 없습니다.'; }
if (!existsSync(new URL('../dist/v41/home.html', import.meta.url))) unavailable = '화면 빌드가 없습니다.';

const at = day => '2026-11-' + String(day).padStart(2, '0') + 'T00:00:00.000Z';

function chainTree() {
  let tree = createTree({ subject: '시험 트리', title: '시험 첫 순간', note: '', emotion: '설렘', date: '2026-11-01', url: '' }, at(1));
  const firstId = tree.moments[0].id;
  tree = addMoment(tree, { title: '시험 가운데 순간', note: '', emotion: '설렘', date: '2026-11-05', url: '' }, firstId, at(9));
  const midId = tree.moments.at(-1).id;
  tree = addMoment(tree, { title: '시험 끝 순간', note: '', emotion: '설렘', date: '2026-11-03', url: '' }, midId, at(3));
  return { ...tree, inbox: false, createdAt: at(1), updatedAt: at(9), moments: tree.moments.map(m => ({ ...m, links: m.links || [] })) };
}

test('#2329 여는 길: 배경 확인 전용 읽기(view=summary)가 있으면 check()는 옛 개정으로 가지 않는다', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 120000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const tree = chainTree();
    const { ctx, page } = await openHome(browser, base, { width: 1440, tree });
    try {
      const frame = page.frameLocator('#view');
      await frame.locator('.recent-card').waitFor({ state: 'visible', timeout: 15000 });
      await frame.locator('button[aria-label="내 순간 3개 목록 열기"]').waitFor({ state: 'visible', timeout: 15000 });

      // 가짜 서버: 시작 읽기는 끝난 상태다. 배경 확인의 전체 읽기(GET /api/workspace, view 없음) 첫 건만 붙잡는다.
      // summary(개정만 확인) 읽기는 붙잡지 않는다 — summary가 개정 불일치로 답하면 check()가 전체 읽기로 이어진다.
      let workspaceRevision = 1;
      let serverDoc = { version: 1, trees: [tree], prefs: {} };
      let heldRoute = null;
      let heldBody = null;
      await page.route('**/api/workspace**', async route => {
        const req = route.request();
        const url = new URL(req.url());
        const isSummary = url.searchParams.get('view') === 'summary';
        const isOpen = url.searchParams.get('view') === 'open';
        if (req.method() === 'GET' && !isSummary && !isOpen && !heldRoute && heldBody === null) {
          // 옛 개정 본문을 그대로 보관해 두었다가 나중에 보낸다.
          heldRoute = route;
          heldBody = JSON.stringify({ revision: workspaceRevision, state: structuredClone(serverDoc), subject: 'shell-states-member', writeSubjectBound: true, savedAt: at(10) });
          return;
        }
        if (req.method() === 'GET') {
          return fulfillWorkspace(route, { revision: workspaceRevision, state: serverDoc });
        }
        // 쓰기(PUT·PATCH): 저장이 끝날 때마다 개정을 올리고 받은 본문을 서버 본문으로 삼는다.
        const sent = JSON.parse(req.postData() || '{}');
        if (sent.state) serverDoc = { version: 1, trees: sent.state.trees, prefs: sent.state.prefs };
        if (sent.trees) {
          const upserted = new Map((sent.trees.upsert || []).map(t => [t.id, t]));
          const merged = serverDoc.trees.map(t => upserted.get(t.id) || t);
          for (const t of upserted.values()) if (!merged.some(x => x.id === t.id)) merged.push(t);
          serverDoc = { ...serverDoc, trees: merged.filter(t => !(sent.trees.remove || []).includes(t.id)) };
          if (sent.prefs) serverDoc.prefs = sent.prefs;
        }
        workspaceRevision += 1;
        return fulfillWorkspace(route, { revision: workspaceRevision, state: serverDoc });
      });
      function fulfillWorkspace(route, { revision, state }) {
        const url = new URL(route.request().url());
        if (url.searchParams.get('view') === 'summary') {
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision, summary: true, subject: 'shell-states-member', writeSubjectBound: true, savedAt: at(10) }) });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision, state, subject: 'shell-states-member', writeSubjectBound: true, savedAt: at(10) }) });
      }

      // 배경 확인을 일으킨다: 창 초점을 다시 준다(세션의 quietCheck가 check()를 부른다).
      // check()는 먼저 개정만 묻고(summary), 같으면 전체 읽기로 가지 않는다. summary가 다른 개정을
      // 답하게 두면 전체 읽기가 붙잡힌다 — 여기서는 summary에 지금 개정보다 낮은 값을 돌려 전체 읽기를 끌어낸다.
      await page.route('**/api/workspace?view=summary**', async route => {
        await fulfillWorkspaceLower(route);
      });
      function fulfillWorkspaceLower(route) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: workspaceRevision - 1 < 0 ? 0 : workspaceRevision - 1, summary: true, subject: 'shell-states-member', writeSubjectBound: true, savedAt: at(10) }) });
      }
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      const started = Date.now();
      while (!heldRoute && Date.now() - started < 15000) await new Promise(r => setTimeout(r, 100));
      assert.ok(heldRoute, '배경 확인의 전체 읽기가 가짜 서버에 붙잡혀 있어야 합니다.');

      // 그 사이 실제 담기 길로 순간을 담는다(쉬운 추가). 저장이 끝나면 개정은 1씩 오른다.
      await page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready' && document.getElementById('write-menu')?.textContent?.trim() === '＋ 순간 추가', null, { timeout: 15000 });
      await page.click('#write-menu');
      await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 5000 });
      await page.fill('#quick-url', 'https://example.com/2329-added.jpg');
      await page.waitForFunction(() => !document.getElementById('quick-submit')?.disabled, null, { timeout: 5000 });
      const savedResponse = page.waitForResponse(r => r.url().includes('/api/workspace') && r.request().method() !== 'GET', { timeout: 15000 });
      await page.click('#quick-submit');
      await savedResponse;
      // 담기 직후: 셸 표시본 순간 수와 첫 화면 숫자가 4가 된다.
      await page.waitForFunction(() => (window.LT41?.trees || []).reduce((n, t) => n + (t.moments?.length || 0), 0) === 4, null, { timeout: 15000 });
      await frame.locator('button[aria-label="내 순간 4개 목록 열기"]').waitFor({ state: 'visible', timeout: 15000 });
      assert.equal(workspaceRevision, 2, '담기 저장으로 개정이 1 올라야 합니다.');

      // 이제 붙잡아 둔 옛 개정(순간 3개) 응답을 그대로 보낸다.
      const held = heldRoute;
      heldRoute = null;
      await held.fulfill({ status: 200, contentType: 'application/json', body: heldBody });
      // 잠깐 기다린 뒤에도 숫자가 3으로 되돌아가지 않아야 한다.
      await page.waitForTimeout(1500);
      const shellCount = await page.evaluate(() => (window.LT41?.trees || []).reduce((n, t) => n + (t.moments?.length || 0), 0));
      assert.equal(shellCount, 4, '셸 표시본의 순간 수가 옛 응답에도 4로 남아야 합니다.');
      const labelNow = await frame.locator('button[aria-label^="내 순간"]').first().getAttribute('aria-label');
      assert.equal(labelNow, '내 순간 4개 목록 열기', '첫 화면 숫자 단추가 옛 응답에도 4개로 남아야 합니다.');
      assert.equal(await frame.locator('button[aria-label="내 순간 4개 목록 열기"]').count(), 1, '첫 화면에 4개 단추 하나만 보여야 합니다.');
    } finally {
      await ctx.close();
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#2710 첫 동기화 전 서재 다음 트리를 누르면 마지막 화면만 열린다', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false, timeout: 60000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  let release, requested;
  const held = new Promise(resolve => { release = resolve; });
  const requestedWorkspace = new Promise(resolve => { requested = resolve; });
  const workspace = { revision: 1, state: { version: 1, trees: [chainTree()], prefs: {} }, subject: 'fixture-2710', writeSubjectBound: true, savedAt: at(1) };
  try {
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (url.pathname === '/api/workspace') { requested(); await held; return route.fulfill({ json: workspace }).catch(() => {}); }
      if (url.pathname === '/api/account' || url.pathname === '/api/subject') return route.fulfill({ json: { ok: true, subject: workspace.subject } });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [] } });
      return route.continue();
    });
    const page = await context.newPage();
    await page.goto(base + '/v41/?account=1#home', { waitUntil: 'domcontentloaded' });
    await requestedWorkspace;
    await page.locator('#tree-views button[data-view="track32-bookshelf.html"]').click();
    await page.locator('#stage-loading').waitFor({ state: 'visible', timeout: 3000 });
    assert.equal(await page.evaluate(() => document.body.classList.contains('home-screen')), false, '서재를 누르면 첫 화면을 남기지 않는다');
    if (process.env.LT_NAV_2710_CAPTURE_DIR) await page.screenshot({ path: process.env.LT_NAV_2710_CAPTURE_DIR + '/01-wait.png' });
    await page.locator('#tree-views button[data-view="track61-tree.html"]').click();
    assert.equal(await page.evaluate(() => document.body.classList.contains('home-screen')), false, '트리를 누른 뒤에도 첫 화면이 아니다');
    release();
    await page.waitForFunction(() => !document.getElementById('view')?.hidden && /track61-tree/.test(document.getElementById('view')?.contentWindow?.location.pathname || ''), null, { timeout: 15000 });
    assert.equal(new URL(page.url()).hash.startsWith('#my/tree'), true, '마지막에 누른 트리 주소가 유지된다');
    await page.waitForTimeout(1600);
    assert.match(await page.locator('#view').evaluate(frame => frame.contentWindow.location.pathname), /track61-tree/, '늦은 서재 화면이 덮지 않는다');
    // 느린 서재 전환 중 보이는 프레임이 비워져도 이후 트리 선택이 앞선 서재에 덮이지 않는다.
    let releaseShelf, shelfRequested;
    const shelfHold = new Promise(resolve => { releaseShelf = resolve; });
    const shelfSeen = new Promise(resolve => { shelfRequested = resolve; });
    await page.route('**/track32-bookshelf.html**', async route => { shelfRequested(); await shelfHold; await route.continue().catch(() => {}); });
    await page.locator('#tree-views button[data-view="track32-bookshelf.html"]').click();
    await shelfSeen;
    await page.locator('#view').evaluate(frame => frame.contentWindow.location.replace('about:blank'));
    await page.waitForFunction(() => document.getElementById('view').contentWindow.location.href === 'about:blank');
    await page.locator('#tree-views button[data-view="track61-tree.html"]').click();
    releaseShelf();
    await page.waitForTimeout(1800);
    assert.match(await page.locator('#view').evaluate(frame => frame.contentWindow.location.pathname), /track61-tree/, '빈 프레임으로 새 전환을 해도 앞선 서재는 나타나지 않는다');
  } finally {
    release();
    await context.close();
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#2710 첫 동기화가 10초 넘으면 새로고침 대신 실패와 다시 시도를 보인다', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false, timeout: 60000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  let release, requested, oldSettled, reads = 0;
  const oldFinished = new Promise(resolve => { oldSettled = resolve; });
  const held = new Promise(resolve => { release = resolve; });
  const requestedWorkspace = new Promise(resolve => { requested = resolve; });
  const workspace = { revision: 1, state: { version: 1, trees: [chainTree()], prefs: {} }, subject: 'fixture-2710', writeSubjectBound: true, savedAt: at(1) };
  try {
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (url.pathname === '/api/workspace') {
        const old = ++reads === 1;
        if (old) { requested(); await held; }
        const result = old ? { ...workspace, state: { ...workspace.state, trees: [{ ...workspace.state.trees[0], subject: '오래된 시험 트리' }] } } : workspace;
        try { await route.fulfill({ json: result }); } catch {} finally { if (old) oldSettled(); }
        return;
      }
      if (url.pathname === '/api/account' || url.pathname === '/api/subject') return route.fulfill({ json: { ok: true, subject: workspace.subject } });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [] } });
      return route.continue();
    });
    const page = await context.newPage();
    await page.clock.install();
    await page.goto(base + '/v41/?account=1#home', { waitUntil: 'domcontentloaded' });
    await requestedWorkspace;
    await page.locator('#tree-views button[data-view="track32-bookshelf.html"]').click();
    await page.locator('#stage-loading').waitFor({ state: 'visible', timeout: 3000 });
    await page.clock.fastForward(10500);
    const failed = page.locator('#stage-loading-failed');
    assert.equal(await failed.isVisible(), true, '10초 뒤 실패를 보인다');
    assert.match(await failed.innerText(), /불러오지 못했어요/);
    if (process.env.LT_NAV_2710_CAPTURE_DIR) await page.screenshot({ path: process.env.LT_NAV_2710_CAPTURE_DIR + '/02-retry.png' });
    assert.equal(await failed.getByRole('button', { name: '다시 시도' }).isVisible(), true);
    assert.equal(await page.locator('#stage-loading-retry').isVisible(), false, '페이지 전체 새로고침이 아니다');
    await failed.getByRole('button', { name: '다시 시도' }).click();
    await page.waitForFunction(() => !document.getElementById('view')?.hidden && /track32-bookshelf/.test(document.getElementById('view')?.contentWindow?.location.pathname || ''), null, { timeout: 15000 });
    assert.ok(reads >= 2, '다시 시도는 기록을 새로 읽는다');
    release();
    await oldFinished;
    await page.waitForTimeout(300);
    assert.match(await page.locator('#view').evaluate(frame => frame.contentWindow.location.pathname), /track32-bookshelf/, '이전 요청이 늦게 끝나도 선택을 유지한다');
    assert.equal(await page.evaluate(() => window.LT41?.tree?.subject), '시험 트리', '오래된 응답은 새 기록을 덮지 않는다');
  } finally {
    release(); await context.close(); await browser.close(); await new Promise(resolve => server.close(resolve));
  }
});

async function openHome(browser, base, { width = 1440, tree, theme = 'night' } = {}) {
  return openShellState(browser, base, { kind: 'member', screen: 'home', width, height: width === 390 ? 844 : 900, theme, tree });
}
