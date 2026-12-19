// #2940 영어 화면에 남은 한국어 3곳 — 순간 옮기기 창 · What's new/연혁 · 도우미 트리 태그 분류 이름.
// ?lang=en 으로 열어 보이는 글자·읽기 이름에 한글(가-힣)이 남지 않는지 숫자로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { openShellState, fixtureTree } from './helpers/shell-states.mjs';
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