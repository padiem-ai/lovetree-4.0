// #790 日本語(ja) 화면 — ?lang=ja로 열었을 때 사용자 자료 밖에 한글(가-힣)이 남지 않는지 본다.
// 화면: 첫 화면·서재·책·보드·지도·트리·공유 창·쉬운/자세한 추가·도우미·설정·둘러보기·방문.
// 사용자 자료(트리 이름·순간 제목·메모)는 로마자로 둔다. 엔진은 tests/helpers/screen-audit.mjs의 serve를 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { openShellState, openHeaderSettings, fixtureTree, SHARE_ID } from './helpers/shell-states.mjs';

const REQUIRE = process.env.LT_I18N_JA_790_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 일본어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 일본어 화면 시험을 건너뜀'; }
if (skip && REQUIRE) throw new Error(skip);

const HANGUL = /[\uAC00-\uD7A3]/;
const USER_TEXT = ['Spring Day', 'Notes', 'First moment', 'Second moment', 'Third moment', 'Fourth moment', 'a note', 'another note', 'tester'];

// 시험용 트리 — 사용자 자료는 로마자(한글 잔존 검사에서 사용자 자료를 뺀다).
function romanTree() {
  const base = fixtureTree();
  const titles = ['First moment', 'Second moment', 'Third moment', 'Fourth moment'];
  return {
    ...base,
    title: 'Spring Day',
    subject: 'Notes',
    moments: base.moments.map((m, i) => ({ ...m, title: titles[i] || m.title, note: 'note ' + (i + 1) }))
  };
}

// 한 문서 안에서 보이는 한글을 모은다(그림자 DOM 포함, 화면 밖·숨은 것은 뺀다).
const HANGUL_FN = (userText = []) => {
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

async function collect(page, userText = USER_TEXT, { includeFrames = true } = {}) {
  const rows = await page.evaluate(HANGUL_FN, userText);
  const out = rows.map((row) => 'shell ' + row);
  if (!includeFrames) return out;
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    try {
      const name = frame.url().split('/').pop().split('?')[0];
      for (const row of await frame.evaluate(HANGUL_FN, userText)) out.push(name + ' ' + row);
    } catch { /* 닫히는 프레임 */ }
  }
  return out;
}

test('#790 일본어 화면: ?lang=ja로 연 주요 화면에 한글이 남지 않는다 (390·1440)', { skip, timeout: 420000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  const expectClean = async (page, label, opts) => {
    for (const row of await collect(page, USER_TEXT, opts)) failures.push(`${label}: ${row}`);
  };
  try {
    for (const width of [390, 1440]) {
      const height = width === 390 ? 844 : 900;
      const tree = romanTree();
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
          const title = await h.page.locator('#account-settings .panel-heading h2, #account-settings h2').first().innerText().catch(() => '');
          assert.doesNotMatch(title, HANGUL, `${width}: 설정 제목에 한글이 없다`);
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
        const h = await openShellState(browser, base, { kind: 'share', screen, lang: 'ja', width, height, tree: romanTree() });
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
  const { openAssist, assistWorkspace, askReply } = await import('./helpers/assist-panel.mjs');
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
      for (const row of await page.evaluate(HANGUL_FN, ['LE', 'Made My Night stage', 'a note'])) failures.push('assist-panel: ' + row);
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
const HOME_BUILT = existsSync(new URL('../dist/v41/home.html', import.meta.url));

test('#790 일본어 첫 화면: 단추·읽기 이름·예시 카드 제목이 일본어이고 한글이 없다 (1280·390)', { skip: skip || !HOME_BUILT ? (skip || '빌드 결과가 없어 첫 화면 일본어 시험을 건너뜀') : false, timeout: 300000 }, async () => {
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
          for (const row of await frame.evaluate(HANGUL_FN, USER_TEXT)) failures.push(`${tag} ${state}: ${row}`);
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
          assert.equal(labels.book, '本で続きを読む', `${tag}: 본에서 이어 보기`);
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
