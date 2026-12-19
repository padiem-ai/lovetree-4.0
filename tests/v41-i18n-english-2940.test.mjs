// #2940 영어 화면에 남은 한국어 3곳 — 순간 옮기기 창 · What's new/연혁 · 도우미 트리 태그 분류 이름.
// ?lang=en 으로 열어 보이는 글자·읽기 이름에 한글(가-힣)이 남지 않는지 숫자로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { openShellState, openHeaderSettings, fixtureTree, SHARE_ID } from './helpers/shell-states.mjs';
import { workspaceContract } from './helpers/v41-trash-client.mjs';
import { assistWorkspace, openAssist, askReply } from './helpers/assist-panel.mjs';

const REQUIRE = process.env.LT_I18N_EN_2940_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2940 영어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2940 영어 화면 시험을 건너뜀'; }
if (skip && REQUIRE) throw new Error(skip);

const HANGUL = /[\uAC00-\uD7A3]/;

// 한 요소(또는 문서 전체) 안에서 보이는 한글 글자와 접근 이름을 모은다.
const HANGUL_FN = (selector = '') => {
  const host = selector ? document.querySelector(selector) : document;
  if (!host) return ['missing ' + selector];
  const out = [], seen = new Set();
  const visible = (el) => {
    if (!el) return false;
    try { if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true })) return false; } catch {}
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
  };
  const push = (kind, el, text) => {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    if (!value || !/[\uAC00-\uD7A3]/.test(value)) return;
    const key = kind + '|' + value;
    if (seen.has(key)) return;
    seen.add(key);
    let path = el.tagName.toLowerCase();
    if (el.id) path += '#' + el.id;
    else if (typeof el.className === 'string' && el.className.trim()) path += '.' + el.className.trim().split(/\s+/)[0];
    out.push(`${kind} ${path} :: ${value.slice(0, 100)}`);
  };
  const walk = (root) => {
    const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = it.nextNode())) {
      const el = node.parentElement;
      if (!el || ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'].includes(el.tagName)) continue;
      if (!visible(el)) continue;
      push('text', el, node.nodeValue);
    }
    for (const el of root.querySelectorAll ? root.querySelectorAll('[aria-label],[title],[placeholder],[alt]') : []) {
      if (!visible(el)) continue;
      for (const attr of ['aria-label', 'title', 'placeholder', 'alt']) {
        const value = el.getAttribute(attr);
        if (value) push(attr, el, value);
      }
    }
    for (const el of root.querySelectorAll ? root.querySelectorAll('*') : []) if (el.shadowRoot) walk(el.shadowRoot);
  };
  walk(host);
  return out;
};

async function hangulIn(page, selector = '') {
  return page.evaluate(HANGUL_FN, selector);
}

test('#2940 영어 순간 옮기기 창: 제목·안내·닫기 읽기 이름에 한글이 없다(390·1280)', { skip, timeout: 240000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  try {
    for (const width of [390, 1280]) {
      const baseTree = fixtureTree();
      const tree = { ...baseTree, title: 'Spring Day', subject: 'Notes', moments: baseTree.moments.map((m, i) => ({ ...m, title: 'Moment ' + (i + 1), note: 'note ' + (i + 1) })) };
      const other = { ...tree, id: 'tree-other', title: 'Other tree', subject: 'Other', moments: tree.moments.slice(0, 1) };
      const { ctx, page } = await openShellState(browser, base, {
        kind: 'member', screen: 'tree', lang: 'en', width, height: width === 390 ? 844 : 900,
        tree, extraTrees: [other], workspaceWrites: workspaceContract, returning: true
      });
      try {
        await page.waitForFunction(() => window.LT41?.tree?.moments?.length > 0, null, { timeout: 20000 });
        const momentId = await page.evaluate(() => window.LT41.tree.moments[0].id);
        let frame = null;
        for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find(f => /track61/.test(f.url())); if (!frame) await page.waitForTimeout(100); }
        assert.ok(frame, width + ': 트리 화면 프레임이 있다');
        await frame.evaluate((id) => parent.postMessage({ type: 'lt41-move', momentId: id }, location.origin), momentId);
        await page.waitForFunction(() => document.getElementById('move-picker')?.open === true && !!document.querySelector('#move-picker-list .move-picker-item'), null, { timeout: 10000 });
        await page.waitForTimeout(200);
        const copy = await page.evaluate(() => ({
          eyebrow: document.querySelector('#move-picker .eyebrow')?.textContent.trim(),
          title: document.getElementById('move-picker-title')?.textContent.trim(),
          note: document.querySelector('#move-picker [data-i18n="movePicker.note"]')?.textContent.trim(),
          close: document.querySelector('#move-picker [data-close="move-picker"]')?.getAttribute('aria-label')
        }));
        assert.deepEqual(copy, {
          eyebrow: 'Move moment',
          title: 'Which tree should it move to?',
          note: 'Picking a tree moves the moment there right away. You can undo the move afterward.',
          close: 'Close move window'
        }, width + ': 영어 옮기기 창 문구');
        for (const row of await hangulIn(page, '#move-picker')) failures.push(`${width} move-picker: ${row}`);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  assert.deepEqual(failures, [], '영어 순간 옮기기 창에 남은 한글:\n' + failures.join('\n'));
});

test('#2940 영어 What\'s new·연혁: 업데이트 문구와 세대 카드에 한글이 없다(390·1280)', { skip, timeout: 240000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  try {
    for (const width of [390, 1280]) {
      const tree = { ...fixtureTree(), title: 'Spring Day', subject: 'Notes' };
      const { ctx, page } = await openShellState(browser, base, {
        kind: 'member', screen: 'home', lang: 'en', width, height: width === 390 ? 844 : 900,
        tree, workspaceWrites: workspaceContract, returning: true
      });
      try {
        await page.waitForFunction(() => document.getElementById('updates-panel') && typeof window.LT41_I18N !== 'undefined', null, { timeout: 20000 });
        await page.evaluate(() => document.getElementById('updates-link')?.click());
        await page.waitForFunction(() => document.getElementById('updates-panel')?.open === true && !!document.querySelector('#updates-list .updates-version, #updates-list .updates-version-card'), null, { timeout: 15000 });
        await page.waitForFunction(() => document.getElementById('eras') && document.getElementById('eras').hidden === false, null, { timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(400);
        const panel = await page.locator('#updates-panel').innerText();
        assert.doesNotMatch(panel, HANGUL, `${width}: 영어 새 소식 패널 글자`);
        assert.match(panel, /LoveTree 4\.1\.21/);
        assert.match(panel, /Quick add now has a 'Find and add' tab/);
        for (const row of await hangulIn(page, '#updates-panel')) failures.push(`${width} updates-panel: ${row}`);
        // 최신 버전 전체 펼침(6줄 제한 뒤 더 보기 포함)
        const more = page.locator('#updates-list .updates-more-btn').first();
        if (await more.count() && await more.isVisible()) {
          await more.click();
          await page.waitForTimeout(200);
          for (const row of await hangulIn(page, '#updates-panel')) failures.push(`${width} updates-more: ${row}`);
        }
        const summary = page.locator('#eras .eras-summary');
        await summary.click();
        await page.waitForFunction(() => document.getElementById('eras')?.open === true, null, { timeout: 5000 });
        await page.waitForTimeout(300);
        const eras = await page.locator('#eras-list').innerText();
        assert.doesNotMatch(eras, HANGUL, `${width}: 영어 연혁 글자`);
        assert.match(eras, /First seed/);
        assert.match(eras, /LoveTree 4\.1/);
        for (const row of await hangulIn(page, '#eras')) failures.push(`${width} eras: ${row}`);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  assert.deepEqual(failures, [], '영어 What\'s new·연혁에 남은 한글:\n' + failures.join('\n'));
});

test('#2940 영어 도우미 트리 문맥: 태그 분류 이름이 영어로 넘어가고 한글 분류가 없다(1280)', { skip, timeout: 240000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const SHARE = 'public-test-000000000001';
  const ws = assistWorkspace({
    untagged: 0, tagged: 1,
    patch: { m1: { title: 'Made My Night stage', note: 'a note', emotion: 'joy', keywords: ['가수:LE', '노래:Made My Night', '무대:Music Core'] } },
    tree: { title: 'LE', subject: 'Notes' }
  });
  try {
    const run = await openAssist(browser, base, {
      width: 1280, height: 900, workspace: ws, view: 'track61-tree.html',
      init: () => { try { sessionStorage.setItem('lt41.lang.query', 'en'); } catch {} },
      answers: { ask: askReply('The tags are Artist: LE and Song: Made My Night.') }
    });
    try {
      const { page, frame, record, context } = run;
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'en', '영어 화면으로 열린다');
      await page.route('**/api/ai-assist/status', route => route.fulfill({ json: { ok: true, enabled: true, screenContextEnabled: true, toolExecutionEnabled: true, reviewEnabled: false } }));
      await page.route('**/api/community/me/public-trees', route => route.fulfill({ json: { ok: true, trees: [{ treeId: 't1', shareId: SHARE }] } }));
      await frame.waitForFunction(() => !!document.querySelector('.lt-toolbar-tools .lt-assist-entry') || !!document.querySelector('.lt-toolbar-more'), null, { timeout: 10000 });
      const entry = frame.locator('.lt-toolbar-tools .lt-assist-entry');
      if (!(await entry.count())) await frame.locator('.lt-toolbar-more').click();
      await frame.locator('.lt-assist-entry').first().click();
      await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
      await page.locator('#assist-panel .lt-assist-compose textarea').fill('List the tags in this tree');
      await page.locator('#assist-panel .lt-assist-send').click();
      for (let i = 0; i < 120 && !record.assistCalls.length; i++) await page.waitForTimeout(100);
      const body = record.assistCalls[0]?.body || {};
      const contextWire = body.screen_context;
      assert.ok(contextWire, '화면 문맥이 실린다');
      const moment = contextWire.items.find(item => item.type === 'moment');
      assert.deepEqual(moment.tags, ['Artist:LE', 'Song:Made My Night', 'Stage:Music Core'], '영어 분류 이름, 사용자 값은 그대로');
      assert.doesNotMatch(JSON.stringify(contextWire), /[가-힣]/, '영어 문맥에 한글이 없다');
      await page.getByText('The tags are Artist: LE and Song: Made My Night.', { exact: true }).last().waitFor({ timeout: 10000 });
      await page.waitForTimeout(150);
      for (const row of await hangulIn(page, '#assist-panel')) assert.fail('영어 도우미 패널에 한글이 남았다: ' + row);
    } finally { await run.context.close(); }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
// #790 日本語(ja) 화면 — ?lang=ja로 열었을 때 사용자 자료 밖에 한글(가-힣)이 남지 않는지 본다.
// 화면: 첫 화면·서재·책·보드·지도·트리·공유 창·쉬운/자세한 추가·도우미·설정·둘러보기·방문.
const JA_USER_TEXT = ['Spring Day', 'Notes', 'First moment', 'Second moment', 'Third moment', 'Fourth moment', 'a note', 'another note', 'tester'];

function jaRomanTree() {
  const base = fixtureTree();
  const titles = ['First moment', 'Second moment', 'Third moment', 'Fourth moment'];
  return {
    ...base,
    title: 'Spring Day',
    subject: 'Notes',
    moments: base.moments.map((m, i) => ({ ...m, title: titles[i] || m.title, note: 'note ' + (i + 1) }))
  };
}

const JA_HANGUL_FN = (userText = []) => {
  const out = [];
  const seen = new Set();
  const visible = (el) => {
    if (!el) return false;
    try { if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true })) return false; } catch { /* 무시 */ }
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  };
  const push = (kind, el, text) => {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    const scan = userText.reduce((copy, item) => copy.replaceAll(item, ''), value);
    if (!scan || !/[\uAC00-\uD7A3]/.test(scan)) return;
    const key = kind + '|' + value;
    if (seen.has(key)) return;
    seen.add(key);
    let path = el.tagName.toLowerCase();
    if (el.id) path += '#' + el.id;
    else if (typeof el.className === 'string' && el.className.trim()) path += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.');
    out.push(`${kind} ${path} :: ${value.slice(0, 120)}`);
  };
  const walk = (root) => {
    const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = it.nextNode())) {
      const el = node.parentElement;
      if (!el || ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'].includes(el.tagName)) continue;
      if (!visible(el)) continue;
      push('text', el, node.nodeValue);
    }
    for (const el of root.querySelectorAll('[aria-label],[title],[placeholder],[alt]')) {
      if (!visible(el)) continue;
      for (const attr of ['aria-label', 'title', 'placeholder', 'alt']) {
        const value = el.getAttribute(attr);
        if (value) push(attr, el, value);
      }
    }
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) walk(el.shadowRoot);
  };
  walk(document);
  return out;
};

async function jaCollect(page, userText = JA_USER_TEXT, { includeFrames = true } = {}) {
  const rows = await page.evaluate(JA_HANGUL_FN, userText);
  const out = rows.map((row) => 'shell ' + row);
  if (!includeFrames) return out;
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    try {
      const name = frame.url().split('/').pop().split('?')[0];
      for (const row of await frame.evaluate(JA_HANGUL_FN, userText)) out.push(name + ' ' + row);
    } catch { /* 닫히는 프레임 */ }
  }
  return out;
}

test('#790 일본어 화면: ?lang=ja로 연 주요 화면에 한글이 남지 않는다 (390·1440)', { skip, timeout: 480000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  const expectClean = async (page, label, opts) => {
    for (const row of await jaCollect(page, JA_USER_TEXT, opts)) failures.push(`${label}: ${row}`);
  };
  try {
    for (const width of [390, 1440]) {
      const height = width === 390 ? 844 : 900;
      const tree = jaRomanTree();
      // 서재·트리·보드·책·지도 — 다섯 화면
      for (const screen of ['shelf', 'tree', 'board', 'book', 'map']) {
        const h = await openShellState(browser, base, { kind: 'member', screen, lang: 'ja', width, height, tree, returning: true });
        try {
          assert.equal(await h.page.evaluate(() => document.documentElement.lang), 'ja', `${width} ${screen}: 문서 언어 ja`);
          await expectClean(h.page, `${width} ${screen}`);
        } finally { await h.ctx.close(); }
      }
      // 설정 — 계정 메뉴에서 연다
      {
        const h = await openShellState(browser, base, { kind: 'member', screen: 'tree', lang: 'ja', width, height, tree, returning: true });
        try {
          await openHeaderSettings(h.page);
          await h.page.locator('#account-settings[open]').waitFor({ timeout: 15000 });
          await h.page.waitForTimeout(600);
          await expectClean(h.page, `${width} settings`);
        } finally { await h.ctx.close(); }
      }
      // 쉬운 추가·자세한 추가
      {
        const h = await openShellState(browser, base, { kind: 'member', screen: 'tree', lang: 'ja', width, height, tree, returning: true });
        try {
          await h.page.locator('#write-menu').evaluate((b) => b.click());
          await h.page.locator('#write-panel[open]').waitFor({ timeout: 10000 });
          await h.page.waitForTimeout(600);
          await expectClean(h.page, `${width} easy add`);
          const detailed = h.page.locator('#write-tab-detailed');
          if (await detailed.count()) { await detailed.click(); await h.page.waitForTimeout(700); await expectClean(h.page, `${width} detailed add`); }
        } finally { await h.ctx.close(); }
      }
      // 공유 창
      {
        const h = await openShellState(browser, base, { kind: 'member', screen: 'tree', lang: 'ja', width, height, tree, returning: true });
        try {
          await h.page.locator('#share-menu').evaluate((b) => b.click());
          await h.page.locator('#share-panel[open]').waitFor({ timeout: 10000 });
          await h.page.waitForTimeout(600);
          await expectClean(h.page, `${width} share panel`);
        } finally { await h.ctx.close(); }
      }
      // 둘러보기
      {
        const h = await openShellState(browser, base, { kind: 'member', screen: 'tree', lang: 'ja', width, height, tree, returning: true });
        try {
          await h.page.goto(`${base}/v41/?lang=ja&account=1#explore`, { waitUntil: 'load' });
          await h.page.waitForTimeout(2500);
          await expectClean(h.page, `${width} explore`);
        } finally { await h.ctx.close(); }
      }
      // 방문(공개 감상 손님) — 책·지도
      for (const screen of ['book', 'map']) {
        const h = await openShellState(browser, base, { kind: 'share', screen, lang: 'ja', width, height, tree: jaRomanTree() });
        try {
          await h.page.waitForTimeout(2200);
          await expectClean(h.page, `${width} visit ${screen}`);
        } finally { await h.ctx.close(); }
      }
    }
  } finally {
    await browser?.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(failures, [], '일본어 화면에 남은 한글:\n' + failures.join('\n'));
});

test('#790 일본어 도우미 패널: ?lang=ja로 열면 패널 글자·인사말에 한글이 없다 (1280)', { skip, timeout: 240000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const SHARE = 'public-test-000000000001';
  const ws = assistWorkspace({
    untagged: 0, tagged: 1,
    patch: { m1: { title: 'Made My Night stage', note: 'a note', emotion: 'joy', keywords: ['artist:LE', 'song:Made My Night'] } },
    tree: { title: 'LE', subject: 'Notes' }
  });
  const failures = [];
  try {
    const run = await openAssist(browser, base, {
      width: 1280, height: 900, workspace: ws, view: 'track61-tree.html',
      init: () => { try { sessionStorage.setItem('lt41.lang.query', 'ja'); } catch {} },
      answers: { ask: askReply('Tags are Artist: LE and Song: Made My Night.') }
    });
    try {
      const { page, frame } = run;
      assert.equal(await page.evaluate(() => document.documentElement.lang), 'ja', '일본어 화면으로 열린다');
      await page.route('**/api/ai-assist/status', (route) => route.fulfill({ json: { ok: true, enabled: true, screenContextEnabled: true, toolExecutionEnabled: true, reviewEnabled: false } }));
      await page.route('**/api/community/me/public-trees', (route) => route.fulfill({ json: { ok: true, trees: [{ treeId: 't1', shareId: SHARE }] } }));
      await frame.waitForFunction(() => !!document.querySelector('.lt-toolbar-tools .lt-assist-entry') || !!document.querySelector('.lt-toolbar-more'), null, { timeout: 10000 });
      const entry = frame.locator('.lt-toolbar-tools .lt-assist-entry');
      if (!(await entry.count())) await frame.locator('.lt-toolbar-more').click();
      await frame.locator('.lt-assist-entry').first().click();
      await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
      await page.waitForTimeout(800);
      for (const row of await page.evaluate(JA_HANGUL_FN, ['LE', 'Made My Night stage', 'a note'])) failures.push('assist-panel: ' + row);
      const greeting = await page.locator('#assist-panel').innerText();
      assert.doesNotMatch(greeting, HANGUL, '일본어 도우미 패널 글자');
    } finally {
      await run.context.close();
    }
  } finally {
    await browser.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(failures, [], '일본어 도우미 패널에 남은 한글:\n' + failures.join('\n'));
});

// 첫 화면은 vite 진입점(public/v41/home.html은 빌드 결과에만 있다)이라 빌드 뒤에만 돈다(영어 #2801과 같은 방식).
const JA_HOME_BUILT = existsSync(new URL('../dist/v41/home.html', import.meta.url));

test('#790 일본어 첫 화면: 단추·읽기 이름·예시 카드 제목이 일본어이고 한글이 없다 (1280·390)', { skip: skip || !JA_HOME_BUILT ? (skip || '빌드 결과가 없어 첫 화면 일본어 시험을 건너뜀') : false, timeout: 300000 }, async () => {
  const { boot952, close952 } = await import('./helpers/home-952-boot.mjs');
  const failures = [];
  const browser = await chromium.launch({ headless: true });
  const memoTree = {
    id: 'tree-790', title: 'Spring Day', subject: 'Notes', createdAt: '2026-11-20T00:00:00.000Z', updatedAt: '2026-11-20T00:00:00.000Z', createdOrder: 1,
    moments: [{ id: 'mm1', title: 'First moment', note: 'a note', date: '2026-11-20', emotion: 'joy', parentId: null, relation: '', type: 'memo', url: '', createdAt: '2026-11-20T00:00:00.000Z', createdOrder: 1, keywords: [] }]
  };
  const ws = { revision: 1, state: { version: 1, trees: [memoTree], prefs: {} }, subject: 'tester', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z' };
  const memberRoutes = {
    '/api/workspace': (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ws) }),
    '/api/shares': (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, shares: [] }) }),
    '/api/community/stats': (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ trees: 11, moments: 42 }) })
  };
  try {
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      for (const member of [false, true]) {
        const h = await boot952(browser, {
          width, height, member, lang: 'ja',
          initStorage: { 'lt41.tips.firstTree': '1', 'lt41.theme': 'night' },
          routes: member ? memberRoutes : {}
        });
        const frame = h.frame;
        const tag = `${width} ${member ? 'member' : 'guest'}`;
        const scan = async (state) => {
          for (const row of await frame.evaluate(JA_HANGUL_FN, JA_USER_TEXT)) failures.push(`${tag} ${state}: ${row}`);
        };
        try {
          await frame.waitForFunction(() => !!document.getElementById('orbit')?.shadowRoot?.querySelector('section.app'), null, { timeout: 25000 });
          await h.page.waitForTimeout(800);
          await scan('첫 화면');
          const labels = await frame.evaluate(() => {
            const root = document.getElementById('orbit').shadowRoot;
            const q = (sel) => root.querySelector(sel);
            const text = (sel) => (q(sel)?.textContent || '').trim();
            const guide = q('#lt-first-tree-guide');
            const guideVisible = !!guide && !guide.hidden && guide.getBoundingClientRect().height > 0;
            return {
              lang: document.documentElement.lang, title: document.title,
              app: q('section.app')?.getAttribute('aria-label'),
              book: text('#mediaBookHome'), board: text('#mediaBoardHome'), map: text('#mediaNetworkHome'),
              close: q('#mediaCloseHome')?.getAttribute('aria-label'),
              play: q('#mediaPlayHome')?.getAttribute('aria-label'),
              more: q('#mediaMoreHome')?.getAttribute('aria-label'),
              exampleTitle: root.querySelector('.card .caption span')?.textContent || '',
              guide: guideVisible ? (guide.getAttribute('aria-label') || '') : ''
            };
          });
          assert.equal(labels.lang, 'ja', `${tag}: 첫 화면 문서 언어`);
          assert.equal(labels.title, 'LoveTree 4.1 · ホーム', `${tag}: 첫 화면 문서 제목`);
          assert.equal(labels.app, 'LoveTree ホーム', `${tag}: 첫 화면 영역 읽기 이름`);
          assert.equal(labels.book, '本で続きを読む', `${tag}: 책에서 이어 보기`);
          assert.equal(labels.board, 'ボードで見る', `${tag}: 보드에서 보기`);
          assert.equal(labels.map, 'マップで見る', `${tag}: 지도에서 보기`);
          assert.equal(labels.close, '閉じる', `${tag}: 닫기 읽기 이름`);
          assert.equal(labels.play, 'プレビュー再生', `${tag}: 미리보기 재생 읽기 이름`);
          assert.equal(labels.more, 'もっと', `${tag}: 더 보기 읽기 이름`);
          assert.equal(labels.exampleTitle, '第一印象', `${tag}: 예시 카드 제목이 일본어다`);
          if (member) assert.equal(labels.guide, '最初のツリーガイド', `${tag}: 첫 트리 안내 읽기 이름`);
        } finally { await close952(h); }
      }
    }
  } finally {
    await browser?.close().catch(() => {});
  }
  assert.deepEqual(failures, [], '일본어 첫 화면에 남은 한글:\n' + failures.join('\n'));
});
