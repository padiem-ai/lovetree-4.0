// #2940 영어 화면에 남은 한국어 3곳 — 순간 옮기기 창 · What's new/연혁 · 도우미 트리 태그 분류 이름.
// ?lang=en 으로 열어 보이는 글자·읽기 이름에 한글(가-힣)이 남지 않는지 숫자로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { openShellState, openHeaderSettings, fixtureTree } from './helpers/shell-states.mjs';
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

// #2985: ?lang=en 주요 화면 — 공유 창·제목 달기·태그 요약줄·자세한 추가/고치기·도우미 확인 카드·설정·둘러보기·방문까지 한글이 0인지 본다.
// 사용자 자료(트리/순간 제목·메모·태그 값)는 모두 로마자다. 저장 값(감정·태그 종류)은 기존처럼 한국어지만 화면에는 영어로만 보여야 한다.
test('#2985 영어 화면 주요 곳: 공유 창·태그 요약줄·추가·도우미·설정·둘러보기·방문에 한글 0', { skip, timeout: 300000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  const STAMP = '2026-11-20T09:00:00.000Z';
  const latinTree = () => {
    const source = fixtureTree();
    const titles = ['First moment', 'Second moment', 'Third moment', 'Fourth moment'];
    return { ...source, id: 'tree-en', title: 'Spring Day', subject: 'Notes', moments: source.moments.map((moment, i) => ({
      ...moment, title: titles[i] || ('Moment ' + (i + 1)), note: 'a note ' + (i + 1), memo: '', emotion: '설렘',
      keywords: i === 0 ? ['가수:Example Band', '노래:Spring Day'] : []
    })) };
  };
  const allHangul = async (page) => {
    const out = [];
    for (const frame of page.frames()) {
      try {
        const rows = await frame.evaluate(HANGUL_FN, '');
        const label = frame === page.mainFrame() ? 'shell ' : (frame.url().split('/').pop() || 'frame') + ' ';
        for (const row of rows) out.push(label + row);
      } catch { /* 닫히는 프레임 */ }
    }
    return out;
  };
  const check = async (page, label) => { for (const row of await allHangul(page)) failures.push(`${label}: ${row}`); };
  const oembed = { title: 'Test video', author_name: 'Test channel', thumbnail_url: 'https://i.ytimg.com/vi/x/hqdefault.jpg', width: 480, height: 270 };
  try {
    for (const screen of ['home', 'shelf', 'book', 'board', 'map', 'tree']) {
      const tree = latinTree();
      const taggedId = tree.moments[0].id;
      const { ctx, page } = await openShellState(browser, base, {
        kind: 'member', screen, lang: 'en', width: 1280, height: 900, tree, workspaceWrites: workspaceContract, returning: true
      });
      try {
        if (screen === 'board') {
          const frame = page.frames().find(f => /track58/.test(f.url()));
          if (frame) {
            await frame.waitForFunction(() => !!window.LT58Board?.selection?.selectMoment, null, { timeout: 15000 }).catch(() => {});
            await frame.evaluate((id) => { const card = document.querySelector('.card[data-id="' + id + '"]') || document.querySelector('.card[data-id]'); if (card) window.LT58Board.selection.selectMoment(card.dataset.id, true); }, taggedId).catch(() => {});
            await frame.waitForFunction(() => !!document.querySelector('#dTags .lt-tag-chip'), null, { timeout: 8000 }).catch(() => {});
            await page.waitForTimeout(400);
          }
        }
        if (screen === 'map') {
          const frame = page.frames().find(f => /track56/.test(f.url()));
          if (frame) {
            await frame.waitForFunction(() => !!window.__lt?.selectMoment, null, { timeout: 15000 }).catch(() => {});
            await frame.evaluate((id) => { const node = window.__lt.nodes?.find((n) => n.id === id) || window.__lt.FIRST; window.__lt.selectMoment(node, true); }, taggedId).catch(() => {});
            await frame.waitForFunction(() => !!document.querySelector('#detailTags .lt-tag-chip'), null, { timeout: 8000 }).catch(() => {});
            await page.waitForTimeout(500);
          }
        }
        if (screen === 'book') {
          const frame = page.frames().find(f => /track59/.test(f.url()));
          if (frame) {
            await frame.locator('.moment-title-button').first().click({ timeout: 5000 }).catch(() => {});
            await page.waitForTimeout(700);
          }
        }
        if (screen === 'tree') {
          const frame = page.frames().find(f => /track61/.test(f.url()));
          if (frame) {
            await frame.locator('#cards [data-kind="moment"][data-id="' + taggedId + '"]').first().click({ timeout: 5000 }).catch(() => {});
            await frame.waitForFunction(() => !!document.querySelector('#treeDetailTags .ts-tag'), null, { timeout: 8000 }).catch(() => {});
            await page.waitForTimeout(500);
          }
        }
        if (screen === 'board' || screen === 'map' || screen === 'tree') {
          const tags = await page.evaluate((which) => {
            const doc = document.querySelector('#view')?.contentDocument;
            if (!doc) return '';
            const sel = which === 'board' ? '#dTags .lt-tag-chip' : which === 'map' ? '#detailTags .lt-tag-chip' : '#treeDetailTags .ts-tag';
            return [...doc.querySelectorAll(sel)].map((el) => el.textContent.trim()).join(' | ');
          }, screen);
          assert.ok(tags.includes('Artist · Example Band'), `${screen}: 태그 요약줄이 영어 Artist다: ${tags}`);
          assert.ok(tags.includes('Song · Spring Day'), `${screen}: 태그 요약줄이 영어 Song이다: ${tags}`);
        }
        await check(page, `screen ${screen}`);
      } finally { await ctx.close(); }
    }

    // 공유 창: 주소 있음·새 주소 폼·미리보기·만든 주소까지 모두 영어.
    {
      const { ctx, page } = await openShellState(browser, base, {
        kind: 'member', screen: 'book', lang: 'en', width: 1280, height: 900, tree: latinTree(), workspaceWrites: workspaceContract, returning: true
      });
      try {
        const shares = [
          { id: 'share-en-00000000000001', treeId: 'tree-en', status: 'active', view: 'board', createdAt: STAMP, saveCount: 2 },
          { id: 'share-en-00000000000002', treeId: 'tree-en', status: 'revoked', view: 'network', createdAt: STAMP, saveCount: 0 }
        ];
        await page.route('**/api/shares**', (route) => {
          const request = route.request(), path = new URL(request.url()).pathname;
          if (path === '/api/shares/preview' && request.method() === 'POST') return route.fulfill({ json: { ok: true, preview: { previewToken: 'tok', tree: { id: 'tree-en', title: 'Spring Day', moments: [{ id: 'm1', title: 'First moment', emotion: '설렘', date: '2026-11-20' }] } } } });
          if (path === '/api/shares' && request.method() === 'POST') return route.fulfill({ json: { ok: true, share: { id: 'share-en-new-0000000003', view: 'book' }, visibility: 'public', discover: false } });
          if (path === '/api/shares' && request.method() === 'GET') return route.fulfill({ json: { ok: true, shares, nextCursor: null } });
          return route.fallback();
        });
        await page.evaluate(() => document.getElementById('share-menu').click());
        await page.waitForFunction(() => document.getElementById('share-panel')?.open === true, null, { timeout: 10000 });
        await page.waitForTimeout(500);
        await check(page, 'share open');
        await page.locator('#share-start-new').click();
        await page.waitForFunction(() => !document.getElementById('share-steps').hidden, null, { timeout: 5000 }).catch(() => {});
        await check(page, 'share new form');
        await page.locator('#share-preview').click();
        await page.waitForFunction(() => !document.getElementById('share-preview-result').hidden, null, { timeout: 8000 }).catch(() => {});
        await check(page, 'share preview');
        await page.locator('#share-create').click();
        await page.waitForFunction(() => !document.getElementById('share-created').hidden, null, { timeout: 8000 }).catch(() => {});
        await check(page, 'share created');
      } finally { await ctx.close(); }
    }

    // 쉬운 추가·자세한 추가(고치기와 같은 폼) — 자세한 추가에 YouTube 주소를 넣은 안내 줄까지.
    {
      const { ctx, page } = await openShellState(browser, base, {
        kind: 'member', screen: 'book', lang: 'en', width: 1280, height: 900, tree: latinTree(), workspaceWrites: workspaceContract, returning: true
      });
      try {
        await page.route('**/api/youtube/oembed**', (route) => route.fulfill({ json: oembed }));
        await page.evaluate(() => document.getElementById('write-menu').click());
        await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
        await page.waitForTimeout(400);
        await check(page, 'easy add');
        await page.locator('#write-tab-detailed').click();
        await page.waitForFunction(() => document.getElementById('write-detailed')?.hidden === false, null, { timeout: 8000 });
        await page.locator('#moment-form input[name=url]').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
        await page.waitForFunction(() => /YouTube link/.test(document.getElementById('url-media-hint')?.textContent || ''), null, { timeout: 8000 });
        await page.waitForTimeout(500);
        await check(page, 'detailed add');
        // 낱말 검색 결과에도 설명 찾기와 같은 종류 이름표가 붙는다 — FOCUSED CAMERA 제목은 직캠.
        await page.route('**/api/youtube/search**', (route) => route.fulfill({ json: { query: 'Example Band', items: [
          { videoId: 'focuscam001', title: 'FOCUSED CAMERA', channelTitle: 'Test channel', thumbnailUrl: 'https://i.ytimg.com/vi/focuscam001/hqdefault.jpg', durationSeconds: 190, url: 'https://www.youtube.com/watch?v=focuscam001' }
        ] } }));
        await page.locator('#write-tab-find').click();
        await page.locator('#quick-search-input').fill('Example Band');
        await page.locator('#quick-search-button').click();
        const wordSub = page.locator('#quick-search-results .quick-search-card .quick-search-sub').first();
        await wordSub.waitFor({ timeout: 8000 });
        assert.equal((await wordSub.innerText()).trim(), 'Fancam · 3:10 · Test channel', '낱말 검색 결과 이름표·길이·채널(영어)');
        await check(page, 'word search');
      } finally { await ctx.close(); }
    }

    // 제목을 못 불러온 영상의 기본 저장 제목 — 영어 화면에서는 영어로 저장하고, 기존 저장분은 바꾸지 않는다.
    {
      let contract = null;
      const captureWorkspace = async (state, options) => { contract = await workspaceContract(state, options); return contract; };
      const { ctx, page } = await openShellState(browser, base, {
        kind: 'member', screen: 'book', lang: 'en', width: 1280, height: 900, tree: latinTree(), workspaceWrites: captureWorkspace, returning: true
      });
      try {
        await page.route('**/api/youtube/oembed**', (route) => route.fulfill({ status: 404, json: { error: { code: 'not_found' } } }));
        await page.evaluate(() => document.getElementById('write-menu').click());
        await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
        await page.locator('#write-tab-detailed').click();
        await page.waitForFunction(() => document.getElementById('write-detailed')?.hidden === false, null, { timeout: 8000 });
        await page.locator('#moment-form input[name=url]').fill('https://www.youtube.com/watch?v=uniqueVid01');
        await page.waitForTimeout(300);
        await page.locator('#moment-form button[type=submit]').click();
        let savedMoment = null;
        for (let i = 0; i < 80 && !savedMoment; i++) {
          await page.waitForTimeout(100);
          const row = await contract?.read();
          savedMoment = (row?.doc?.trees || []).flatMap((item) => item.moments || []).find((moment) => String(moment.url || '').includes('uniqueVid01'));
        }
        assert.equal(savedMoment?.title, 'YouTube video', '제목 못 불러온 영상의 기본 저장 제목이 화면 언어다');
      } finally { await ctx.close(); }
    }

    // 도우미: 새 트리 확인 카드 설명이 도구 설명문(한국어)이 아니라 화면 언어다.
    {
      const ws = {
        revision: 1, subject: 'assist-en-member', writeSubjectBound: true,
        state: { version: 1, prefs: {}, trees: [{ id: 't1', subject: 'Notes', title: 'Spring Day', coverMomentId: '', inbox: false, createdAt: STAMP, updatedAt: STAMP, moments: [
          { id: 'm1', parentId: null, relation: '', title: 'First moment', date: '2026-11-20', emotion: '설렘', note: 'a note', type: 'memo', url: '', keywords: ['가수:Example Band'], createdOrder: 1, links: [], createdAt: STAMP }
        ] }] }
      };
      const run = await openAssist(browser, base, {
        width: 1280, height: 900, workspace: ws, answers: {},
        init: () => { try { sessionStorage.setItem('lt41.lang.query', 'en'); } catch {} }
      });
      try {
        const { page, record } = run;
        assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
        await page.route('**/api/community/me/public-trees', (route) => route.fulfill({ json: { ok: true, trees: [] } }));
        await page.route('**/api/ai-assist/status', (route) => route.fulfill({ json: { ok: true, enabled: true, findEnabled: false, reviewEnabled: false, screenContextEnabled: true, toolExecutionEnabled: true } }));
        await page.route('**/api/ai-assist/ask', (route) => {
          const body = route.request().postDataJSON();
          record.assistCalls.push({ lane: 'ask', body, at: Date.now() });
          const sse = 'event: progress\ndata: {"stage":"accepted"}\n\n' +
            'event: progress\ndata: {"stage":"tool_selected","tool":"create_tree"}\n\n' +
            'event: complete\ndata: ' + JSON.stringify({ status: 'ok', profile_version: 'lovetree.assist.v1', tools_supported: true, tool_call: { name: 'create_tree', arguments: {} } }) + '\n\n';
          return route.fulfill({ contentType: 'text/event-stream', headers: { 'x-lt-assist-tools': '1' }, body: sse });
        });
        await page.locator('#assist-toggle').click();
        await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
        await page.locator('#assist-panel .lt-assist-compose textarea').fill('I want to create a new tree');
        await page.locator('#assist-panel .lt-assist-send').click();
        const card = page.locator('#assist-panel .lt-assist-tool[data-tool="create_tree"]');
        await card.waitFor({ timeout: 10000 });
        assert.match(await card.locator('strong').innerText(), /Creates a new tree/, '새 트리 확인 카드 설명이 화면 언어다');
        await page.waitForTimeout(200);
        await check(page, 'assistant');
      } finally { await run.context.close(); }
    }

    // 설정 창
    {
      const { ctx, page } = await openShellState(browser, base, {
        kind: 'member', screen: 'book', lang: 'en', width: 1280, height: 900, tree: latinTree(), workspaceWrites: workspaceContract, returning: true
      });
      try {
        await openHeaderSettings(page);
        await page.locator('#account-settings[open]').waitFor({ timeout: 15000 });
        await page.waitForTimeout(500);
        await check(page, 'settings');
      } finally { await ctx.close(); }
    }

    // 둘러보기 패널
    {
      const { ctx, page } = await openShellState(browser, base, {
        kind: 'member', screen: 'home', lang: 'en', width: 1280, height: 900, tree: latinTree(), workspaceWrites: workspaceContract, returning: true
      });
      try {
        await page.route('**/api/community/shares**', (route) => route.fulfill({ json: { ok: true, items: [{ shareId: 'public-en-0000000000001', title: 'Spring Day', owner: { handle: 'fan' }, momentCount: 2, cover: { title: 'First moment', type: 'note', emotion: '설렘' }, emotions: ['설렘'], createdAt: STAMP, stats: { hearts: 1, comments: 0 } }], totalVisible: 1, nextCursor: null, groups: [], groupsAll: [] } }));
        await page.locator('#community-menu').click();
        await page.waitForFunction(() => document.getElementById('community-panel')?.open === true, null, { timeout: 10000 });
        await page.waitForTimeout(700);
        await check(page, 'explore');
      } finally { await ctx.close(); }
    }

    // 방문(공유 손님) 책 화면
    {
      const { ctx, page } = await openShellState(browser, base, {
        kind: 'share', screen: 'book', lang: 'en', width: 1280, height: 900, tree: latinTree(), returning: true
      });
      try {
        await page.waitForTimeout(900);
        await check(page, 'visit book');
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  assert.deepEqual(failures, [], '영어 화면에 남은 한글:\n' + failures.join('\n'));
});
