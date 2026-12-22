// #2940 영어 화면에 남은 한국어 3곳 — 순간 옮기기 창 · What's new/연혁 · 도우미 트리 태그 분류 이름.
// ?lang=en 으로 열어 보이는 글자·읽기 이름에 한글(가-힣)이 남지 않는지 숫자로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { openShellState, openHeaderSettings, fixtureTree, SHARE_ID } from './helpers/shell-states.mjs';
import { workspaceContract } from './helpers/v41-trash-client.mjs';
import { assistWorkspace, openAssist, askReply } from './helpers/assist-panel.mjs';
import koDict from '../public/v41/i18n/ko.mjs';
import enDict from '../public/v41/i18n/en.mjs';
import jaDict from '../public/v41/i18n/ja.mjs';

const REQUIRE = process.env.LT_I18N_EN_2940_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2940 영어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2940 영어 화면 시험을 건너뜀'; }
if (skip && REQUIRE) throw new Error(skip);

const HANGUL = /[\uAC00-\uD7A3]/;

// 한 요소(또는 문서 전체) 안에서 보이는 한글 글자와 접근 이름을 모은다.
// #790(12-20 규칙): 화면의 한글을 둘로 가른다 — 사전 열쇠로 찾았지만 고른 말·en 에 없어 ko 로 대신 보인 글(LT41_I18N_FALLBACK_USED)은
// 번역 대기(pending)로 보고만 하고, 열쇠 없이 코드에 박혀 나온 한글(left)만 실패로 본다.
const HANGUL_FN = (selector = '') => {
  const host = selector ? document.querySelector(selector) : document;
  if (!host) return { left: ['missing ' + selector], pending: [] };
  const out = [], pending = [], seen = new Set();
  const norm = (x) => String(x || '').replace(/s+/g, ' ').trim();
  const used = new Set((globalThis.LT41_I18N_FALLBACK_USED || []).map(norm));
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
    (used.has(value) ? pending : out).push(`${kind} ${path} :: ${value.slice(0, 100)}`);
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
  return { left: out, pending };
};

async function hangulIn(page, selector = '') {
  return page.evaluate(HANGUL_FN, selector);
}

// 번역 대기(ko 대체) 행은 보고만 하고, 실패 목록에는 코드에 박힌 한글(left)만 돌려준다.
const fallbackSeen = new Set();
function leftRows(label, g) {
  for (const row of (g?.pending || [])) fallbackSeen.add(`${label}: ${row}`);
  return g?.left || [];
}
function reportFallback() {
  if (!fallbackSeen.size) return;
  const rows = [...fallbackSeen];
  console.log(`[i18n] 번역 대기(사전 대체 ko 표시) ${rows.length}개: ` + rows.slice(0, 8).join(' | '));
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
        for (const row of leftRows(`${width} move-picker`, await hangulIn(page, '#move-picker'))) failures.push(`${width} move-picker: ${row}`);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  reportFallback();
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
        for (const row of leftRows(`${width} updates-panel`, await hangulIn(page, '#updates-panel'))) failures.push(`${width} updates-panel: ${row}`);
        // 최신 버전 전체 펼침(6줄 제한 뒤 더 보기 포함)
        const more = page.locator('#updates-list .updates-more-btn').first();
        if (await more.count() && await more.isVisible()) {
          await more.click();
          await page.waitForTimeout(200);
          for (const row of leftRows(`${width} updates-more`, await hangulIn(page, '#updates-panel'))) failures.push(`${width} updates-more: ${row}`);
        }
        const summary = page.locator('#eras .eras-summary');
        await summary.click();
        await page.waitForFunction(() => document.getElementById('eras')?.open === true, null, { timeout: 5000 });
        await page.waitForTimeout(300);
        const eras = await page.locator('#eras-list').innerText();
        assert.doesNotMatch(eras, HANGUL, `${width}: 영어 연혁 글자`);
        assert.match(eras, /First seed/);
        assert.match(eras, /LoveTree 4\.1/);
        for (const row of leftRows(`${width} eras`, await hangulIn(page, '#eras'))) failures.push(`${width} eras: ${row}`);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  reportFallback();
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
      { const g = await hangulIn(page, '#assist-panel'); leftRows('assist-panel', g); assert.deepEqual(g.left, [], '영어 도우미 패널에 코드에 박힌 한글이 남았다'); }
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
        const g = await frame.evaluate(HANGUL_FN, '');
        const label = frame === page.mainFrame() ? 'shell ' : (frame.url().split('/').pop() || 'frame') + ' ';
        // #790: 화면 언어 고르기 단추의 '한국어' 는 언어 이름을 그 나라 글자로 둔 것이라 한글로 세지 않는다.
        for (const row of leftRows(label, g)) { if (/ :: 한국어$/.test(row)) continue; out.push(label + row); }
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
  reportFallback();
  assert.deepEqual(failures, [], '영어 화면에 남은 한글:\n' + failures.join('\n'));
});

// #790 日本語(ja) 화면 — ?lang=ja로 열었을 때 사용자 자료 밖에 한글(가-힣)이 남지 않는지 본다.
// 화면: 첫 화면·서재·책·보드·지도·트리·공유 창·쉬운/자세한 추가·도우미·설정·둘러보기·방문.
// #790: 화면 언어 고르기 단추는 각 나라 이름을 그 나라 글자로 보여 준다(사전의 translation.langKo 처럼 언어 이름은 원래 글자를 지킨다).
// 그래서 사용자 자료가 아닌 이 이름 하나만 한글 검사에서 뺀다.
const JA_USER_TEXT = ['Spring Day', 'Notes', 'First moment', 'Second moment', 'Third moment', 'Fourth moment', 'a note', 'another note', 'tester', '한국어'];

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
  const out = [], pending = [];
  const seen = new Set();
  const used = new Set((globalThis.LT41_I18N_FALLBACK_USED || []).map((x) => String(x || '').replace(/s+/g, ' ').trim()));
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
    (used.has(value) ? pending : out).push(`${kind} ${path} :: ${value.slice(0, 120)}`);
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
  return { left: out, pending };
};

// 화면(셸 + 프레임들)의 한글을 모아 { left(코드에 박힌 글), pending(사전 대체 ko 글) } 로 돌려준다.
async function jaCollect(page, userText = JA_USER_TEXT, { includeFrames = true } = {}) {
  const g = await page.evaluate(JA_HANGUL_FN, userText);
  const left = (g.left || []).map((row) => 'shell ' + row), pending = (g.pending || []).map((row) => 'shell ' + row);
  if (includeFrames) {
    for (const frame of page.frames()) {
      if (frame === page.mainFrame()) continue;
      try {
        const name = frame.url().split('/').pop().split('?')[0];
        const one = await frame.evaluate(JA_HANGUL_FN, userText);
        for (const row of (one.left || [])) left.push(name + ' ' + row);
        for (const row of (one.pending || [])) pending.push(name + ' ' + row);
      } catch { /* 닫히는 프레임 */ }
    }
  }
  return { left, pending };
}

test('#790 일본어 화면: ?lang=ja로 연 주요 화면에 한글이 남지 않는다 (390·1440)', { skip, timeout: 480000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  const expectClean = async (page, label, opts) => {
    for (const row of leftRows(label, await jaCollect(page, JA_USER_TEXT, opts))) failures.push(`${label}: ${row}`);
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
  reportFallback();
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
      for (const row of leftRows('assist-panel', await page.evaluate(JA_HANGUL_FN, ['LE', 'Made My Night stage', 'a note']))) failures.push('assist-panel: ' + row);
      const greeting = await page.locator('#assist-panel').innerText();
      assert.doesNotMatch(greeting, HANGUL, '일본어 도우미 패널 글자');
    } finally {
      await run.context.close();
    }
  } finally {
    await browser.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }
  reportFallback();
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
          for (const row of leftRows(`${tag} ${state}`, await frame.evaluate(JA_HANGUL_FN, JA_USER_TEXT))) failures.push(`${tag} ${state}: ${row}`);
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
  reportFallback();
  assert.deepEqual(failures, [], '일본어 첫 화면에 남은 한글:\n' + failures.join('\n'));
});

// ---------- #790 스페인어·포르투갈어·태국어(es·pt·th) 화면 ----------
// 사전에서 화면 제목·읽기 이름을 가져와 비교한다(번역이 바뀌어도 시험이 따라간다).
import esDict from '../public/v41/i18n/es.mjs';
import ptDict from '../public/v41/i18n/pt.mjs';
import thDict from '../public/v41/i18n/th.mjs';
const OTHER_DICTS = { es: esDict, pt: ptDict, th: thDict };

// #790: 가로 넘침이 나면 원인을 좁히는 진단. 화면 폭과 상관없이 같은 값만큼 넘치면 숨긴 요소·글자 노드·고정 요소·가상 요소를 본다.
// 다음 CI 실행에서 넘침 요소의 이름이 그대로 로그에 남는다(정상일 때는 아무것도 남기지 않는다).
async function overflowDetail(page, over) {
  const rows = [];
  const inFrame = async (target, prefix) => {
    const d = await target.evaluate(() => {
      const vw = innerWidth, de = document.documentElement, body = document.body;
      const base = `${de.scrollWidth}/${de.clientWidth} body ${body ? body.scrollWidth + '/' + body.clientWidth : '-'} vw ${vw}`;
      const wide = [], textHits = [], fixed = [], pseudo = [], scrollers = [];
      const seen = new Set();
      const name = (el, pre) => pre + el.tagName + (el.id ? '#' + el.id : '') + '.' + String(el.className || '').slice(0, 22);
      const why = (el, r) => { const cs = getComputedStyle(el); return `pos=${cs.position} vis=${cs.visibility} op=${cs.opacity} r=${Math.round(r.right)} l=${Math.round(r.left)} w=${Math.round(r.width)}`; };
      const scanRoot = (root, pre) => {
        for (const el of root.querySelectorAll('*')) {
          const cs = getComputedStyle(el);
          if (cs.display === 'none') continue;
          const r = el.getBoundingClientRect();
          if (r.right > vw + 0.5 || r.left < -0.5) wide.push(name(el, pre) + ' ' + why(el, r));
          if (cs.position === 'fixed') fixed.push(name(el, pre) + ' ' + why(el, r) + ` "${(el.textContent || '').trim().slice(0, 20)}"`);
          if (el.scrollWidth > el.clientWidth + 1) scrollers.push(name(el, pre) + ` sw=${el.scrollWidth} cw=${el.clientWidth} ovx=${cs.overflowX} ws=${cs.whiteSpace}`);
          // 가상 요소: 내용이 있고 절대/고정 배치인 ::before/::after
          if (r.right > vw - 80) for (const which of ['::before', '::after']) {
            const ps = getComputedStyle(el, which);
            if (!ps.content || ps.content === 'none') continue;
            if (ps.position !== 'absolute' && ps.position !== 'fixed') continue;
            pseudo.push(name(el, pre) + which + ` content=${String(ps.content).slice(0, 16)} pos=${ps.position} left=${ps.left} right=${ps.right} width=${ps.width}`);
          }
          if (el.shadowRoot) scanRoot(el.shadowRoot, pre + 'shadow:');
        }
        // 글자 노드: 감싼 요소가 보이든 안 보이든 Range 로 실제 글자 상자를 잰다
        const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = it.nextNode())) {
          const el = node.parentElement;
          if (!el || ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'].includes(el.tagName)) continue;
          if (getComputedStyle(el).display === 'none') continue;
          const range = document.createRange(); range.selectNodeContents(node);
          for (const r of range.getClientRects()) {
            if (r.width > 0 && (r.right > vw + 0.5 || r.left < -0.5)) { const k = name(el, pre); if (!seen.has(k)) { seen.add(k); textHits.push(k + ` text-right=${Math.round(r.right)} w=${Math.round(r.width)} "${String(node.nodeValue).trim().slice(0, 24)}"`); } break; }
          }
        }
      };
      scanRoot(document, '');
      return { base, wide: wide.slice(0, 10), textHits: textHits.slice(0, 10), fixed: fixed.slice(0, 8), pseudo: pseudo.slice(0, 8), scrollers: scrollers.slice(0, 10) };
    });
    const parts = [];
    for (const [k, v] of Object.entries(d)) if (k !== 'base' && v.length) parts.push(k + ': ' + v.join(' | '));
    rows.push(prefix + ' [' + d.base + '] ' + parts.join('  ;;  '));
  };
  await inFrame(page.mainFrame(), 'main');
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    try { await inFrame(frame, 'frame ' + (frame.url().split('/').pop().split('?')[0] || '?')); } catch { /* 닫히는 프레임 */ }
  }
  return `${over}px :: ${rows.join('  ;;  ')}`;
}
// #790 넓은 글자 흉내: 글꼴 없는 기기에서 대체 글자가 넓게 그려지는 조건(monospace + 자간 .26em + 낱말 간격 .3em)에서도
// 문서 가로 넘침 0 · 단추 글자 잘림 0 · 화면 밖으로 나간 칸 0을 본다. 머리줄·계정 메뉴는 이번 범위 밖이라 재는 동안 잠시 뺀다.
const WIDE_FONT_CSS = '*{font-family:monospace !important;letter-spacing:.26em !important;word-spacing:.3em !important}';
const WIDE_AUDIT_FN = function () {
  const vw = innerWidth, de = document.documentElement;
  const HIDE = 'header.app-header, #account-popover, #header-overflow';
  const hidden = [];
  for (const el of document.querySelectorAll(HIDE)) { hidden.push([el, el.style.display]); el.style.display = 'none'; }
  const over = de.scrollWidth - vw;
  for (const [el, d] of hidden) el.style.display = d;
  const vis = (el) => { const cs = getComputedStyle(el), r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05 && r.width > 1 && r.height > 1 && el.getClientRects().length > 0; };
  const out = (el) => el.closest(HIDE);
  const inScroller = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const cs = getComputedStyle(p); if (/(auto|scroll)/.test(cs.overflowX) && p.scrollWidth > p.clientWidth + 1) return true; if (cs.position === 'fixed') return false; } return false; };
  const name = (el) => el.id ? '#' + el.id : (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/s+/).slice(0, 2).join('.') : el.tagName.toLowerCase());
  const clip = [], wide = [];
  for (const el of document.querySelectorAll('button, a, [role=button], summary, .chip, .pill, label, select')) {
    if (!vis(el) || out(el)) continue;
    const cs = getComputedStyle(el);
    if (/(auto|scroll)/.test(cs.overflowX) || inScroller(el)) continue;
    if (cs.textOverflow === 'ellipsis') continue;
    let blockKid = false;
    for (const k of el.children) { const ds = getComputedStyle(k).display; if (ds !== 'inline' && ds !== 'inline-block' && k.tagName !== 'BR') { blockKid = true; break; } }
    if (blockKid) continue;
    const txt = (el.innerText || el.textContent || '').trim();
    if (!txt) continue;
    const r = el.getBoundingClientRect();
    const bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n, minL = Infinity, maxR = -Infinity;
    while ((n = walker.nextNode())) {
      if (!n.nodeValue.trim()) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      for (const tr of range.getClientRects()) { if (tr.width < 0.5) continue; if (tr.left < minL) minL = tr.left; if (tr.right > maxR) maxR = tr.right; }
    }
    if (Number.isFinite(minL) && (maxR > r.right - br + 4 || minL < r.left + bl - 4)) clip.push(name(el) + ' "' + txt.replace(/s+/g, ' ').slice(0, 24) + '" +' + Math.round(Math.max(maxR - (r.right - br), (r.left + bl) - minL)) + 'px');
  }
  for (const el of document.querySelectorAll('button, a, input, select, [role=button], label, .chip, .pill, dialog, .panel-heading, .settings-row, .settings-label, .card')) {
    if (!vis(el) || out(el)) continue;
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    const off = el.closest('#detail');
    if (off && off.getBoundingClientRect().left >= vw - 2) continue;
    if ((r.right > vw + 1.5 || r.left < -1.5) && cs.position !== 'fixed' && !inScroller(el)) wide.push(name(el) + ' r=' + Math.round(r.right) + ' l=' + Math.round(r.left));
  }
  return { over, clip: clip.slice(0, 8), wide: wide.slice(0, 6) };
};
async function wideAudit(page, tag, issues) {
  for (const frame of page.frames()) {
    try { await frame.evaluate((css) => { let s = document.getElementById('v41WideFont'); if (!s) { s = document.createElement('style'); s.id = 'v41WideFont'; s.textContent = css; (document.head || document.documentElement).append(s); } }, WIDE_FONT_CSS); } catch { }
  }
  await page.waitForTimeout(250);
  for (const frame of page.frames()) {
    let res; try { res = await frame.evaluate(WIDE_AUDIT_FN); } catch { continue; }
    const where = frame === page.mainFrame() ? 'main' : (frame.url().split('/').pop().split('?')[0] || 'frame');
    if (res.over > 1) issues.push(tag + ' [' + where + '] 넓은 글자 가로 넘침 ' + res.over + 'px');
    for (const row of res.clip) issues.push(tag + ' [' + where + '] 넓은 글자 단추 글자 잘림 ' + row);
    for (const row of res.wide) issues.push(tag + ' [' + where + '] 넓은 글자 화면 밖 칸 ' + row);
  }
  for (const frame of page.frames()) { try { await frame.evaluate(() => document.getElementById('v41WideFont')?.remove()); } catch { } }
}
test('#790 es·pt·th 화면: ?lang=es·pt·th로 연 서재·트리·공유 창·첫 화면에 한글이 없고 가로 넘침이 없다 (1280·390)', { skip, timeout: 480000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const failures = [], overflow = [], lineGaps = [], wideLogin = [], wideIssues = [];
  const scan = async (page, tag, extra = []) => {
    for (const row of leftRows(tag, await jaCollect(page, [...JA_USER_TEXT, ...extra]))) failures.push(`${tag}: ${row}`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 1) overflow.push(`${tag}: ${await overflowDetail(page, over)}`);
    // #3026: 태국어 글꼴이 없는 CI 처럼 로그인 낱말이 고정 폭(72·56px)보다 넓어져도(글자 하나가 글자 크기만 한 대체 글자) 문서가 가로로 밀리면 안 된다.
    // CI 기록: 390 에서 글자 폭 134px(13px×10.3), 1280 에서 150px(14px×10.7)일 때 문서가 +23px 넘쳤고 원인은 #account-entry 의 글자 상자였다.
    if (/^th [0-9]+ home$/.test(tag)) {
      const wide = await page.evaluate(() => {
        const a = document.getElementById('account-entry');
        if (!a) return null;
        const range = document.createRange(); range.selectNodeContents(a);
        const w0 = range.getBoundingClientRect().width;
        const target = parseFloat(getComputedStyle(a).fontSize) * 10.5;
        const gaps = Math.max(1, a.textContent.length - 1);
        const prev = a.style.letterSpacing;
        a.style.letterSpacing = Math.max(0, (target - w0) / gaps) + 'px';
        void a.offsetWidth;
        const after = document.documentElement.scrollWidth - window.innerWidth;
        a.style.letterSpacing = prev;
        return { after, w0: Math.round(w0), target: Math.round(target) };
      });
      if (wide && wide.after > 1) wideLogin.push(`${tag}: 로그인 글자 ${wide.target}px(기본 ${wide.w0}px)일 때 가로 넘침 ${wide.after}px`);
    }
    await wideAudit(page, tag, wideIssues);
  };
  try {
    for (const lang of ['es', 'pt', 'th']) {
      for (const width of [390, 1280]) {
        const height = width === 390 ? 844 : 900;
        const tree = jaRomanTree();
        for (const screen of ['shelf', 'tree']) {
          const h = await openShellState(browser, base, { kind: 'member', screen, lang, width, height, tree, returning: true });
          try {
            assert.equal(await h.page.evaluate(() => document.documentElement.lang), lang, `${lang} ${width} ${screen}: 문서 언어 ${lang}`);
            assert.equal(await h.page.title(), OTHER_DICTS[lang][screen + '.docTitle'], `${lang} ${width} ${screen}: 탭 제목이 ${lang} 사전 문구다`);
            await h.page.waitForTimeout(1200);
            await scan(h.page, `${lang} ${width} ${screen}`);
            // 태국어: 태국어 화면의 줄 높이가 글자 크기의 1.5배 이상이라 위아래 모음·성조가 자리한다.
            if (lang === 'th' && screen === 'shelf') {
              const ratio = await h.page.evaluate(() => {
                const cs = getComputedStyle(document.body);
                return parseFloat(cs.lineHeight) / parseFloat(cs.fontSize);
              });
              if (!(ratio >= 1.5)) lineGaps.push(`${lang} ${width} ${screen}: 줄 높이 비 ${ratio.toFixed(2)}`);
            }
          } finally { await h.ctx.close(); }
        }
        // 공유 창
        {
          const h = await openShellState(browser, base, { kind: 'member', screen: 'tree', lang, width, height, tree, returning: true });
          try {
            await h.page.locator('#share-menu').evaluate((b) => b.click());
            await h.page.locator('#share-panel[open]').waitFor({ timeout: 10000 });
            await h.page.waitForTimeout(700);
            await scan(h.page, `${lang} ${width} share panel`);
          } finally { await h.ctx.close(); }
        }
        // 첫 화면(손님)
        {
          const h = await openShellState(browser, base, { kind: 'guest', lang, width, height, returning: true });
          try {
            await h.page.waitForTimeout(1500);
            await scan(h.page, `${lang} ${width} home`, [OTHER_DICTS[lang]['home.docTitle']]);
          } finally { await h.ctx.close(); }
        }
      }
    }
  } finally {
    await browser?.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(lineGaps, [], '태국어 줄 높이:\n' + lineGaps.join('\n'));
  assert.deepEqual(wideLogin, [], '넓은 로그인 글자에서 가로 넘침:\n' + wideLogin.join('\n'));
  assert.deepEqual(wideIssues, [], '넓은 글자 조건 넘침·잘림:\n' + wideIssues.join('\n'));
  assert.deepEqual(overflow, [], '가로 넘침:\n' + overflow.join('\n'));
  reportFallback();
  assert.deepEqual(failures, [], 'es·pt·th 화면에 남은 한글:\n' + failures.join('\n'));
});
// #3115: 4.1 머리줄의 판 고르기를 열고 줄마다 글자·주소를 읽는다.
const openVersions = async (page) => {
  await page.waitForFunction(() => {
    const d = document.getElementById('version-panel');
    if (d && !d.hidden) return /[?&]lang=/.test(d.querySelector('a[data-ver="5"]')?.getAttribute('href') || '');
    document.getElementById('version-open')?.click(); return false;
  }, null, { timeout: 15000 });
  return page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#version-panel a[data-ver]')].map((a) => [a.dataset.ver, { text: a.textContent.trim(), href: a.getAttribute('href') }])));
};
// #3022: 4.1에서 러브트리 5로 가는 링크는 지금 화면 언어를 주소(?lang=)로 이어 간다. 주소로만 고른 말도 저장값 없이 이어진다.
test('#3022 4.1→v5 링크: 지금 화면 언어를 ?lang로 붙이고 주소로만 고른 말도 이어 간다', { skip, timeout: 180000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [lang, locale, expect] of [['ja', 'en-US', '/v5/?lang=ja'], ['ko', 'en-US', '/v5/?lang=ko'], ['en', 'ko-KR', '/v5/?lang=en']]) {
      const tree = { ...fixtureTree(), title: 'Lang tree', subject: 'Notes' };
      const { ctx, page } = await openShellState(browser, base, { kind: 'member', screen: 'home', lang, locale, width: 1280, height: 900, tree, returning: true });
      try {
        // openShellState 는 기본 말 ko 를 주소에 적지 않는다 — ?lang=ko 도 주소로 고른 말이 이어지는지 직접 연다(#3031).
        if (lang === 'ko') await page.goto(base + '/v41/?lang=ko#home', { waitUntil: 'load' });
        const picks = await openVersions(page);
        const got = await page.evaluate(() => ({
          all: [...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href') || '').filter(h => /^\/v5(\/|$|\?)/.test(h)),
          stored: (() => { try { return localStorage.getItem('lt41.lang'); } catch { return null; } })()
        }));
        assert.equal(picks['5'].href, expect, lang + '/' + locale + ' 판 고르기 5 링크에 화면 언어');
        assert.equal(picks['51'].href, expect.replace('/v5/', '/v51/'), lang + '/' + locale + ' 판 고르기 5.1 링크에 화면 언어');
        assert.ok(got.all.length > 0 && got.all.every(h => h === expect), lang + ' 모든 v5 링크에 같은 ?lang: ' + JSON.stringify(got.all));
        assert.equal(got.stored, null, lang + ' 주소로만 고른 말은 기기에 저장하지 않는다');
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

// #3022: 390 일본어 서재 프레임 가로 넘침 0, 지도 12px 미만 글자 0.
test('#3022 ja 390 서재 가로 넘침 0·지도 12px 미만 글자 0', { skip, timeout: 180000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const tree = { ...fixtureTree(), title: 'TWICEの瞬間', subject: 'TWICE' };
    const shelfRun = await openShellState(browser, base, { kind: 'member', screen: 'shelf', lang: 'ja', locale: 'ja-JP', width: 390, height: 844, touch: true, tree, returning: true });
    try {
      const { page } = shelfRun;
      const shelf = await page.locator('#view').evaluate((view) => {
        const d = view.contentDocument, w = view.contentWindow;
        const controls = d.querySelector('.shelf-controls'), count = controls.querySelector('.count');
        const cs = w.getComputedStyle(count);
        return {
          docOverflow: d.documentElement.scrollWidth - d.documentElement.clientWidth,
          controlsOverflow: controls.scrollWidth - controls.clientWidth,
          countOverflow: count.scrollWidth - count.clientWidth,
          count: count.textContent.trim(),
          countHeight: Math.round(count.getBoundingClientRect().height),
          countWhiteSpace: cs.whiteSpace,
          display: w.getComputedStyle(controls).display
        };
      });
      assert.equal(shelf.docOverflow, 0, '390 일본어 서재 프레임 가로 넘침 ' + JSON.stringify(shelf));
      assert.ok(shelf.controlsOverflow <= 0, '서재 도구 줄 안쪽 넘침 없음 ' + JSON.stringify(shelf));
      assert.ok(shelf.countOverflow <= 0, '일본어 트리 수 칸 안쪽 넘침 없음(줄바꿈) ' + JSON.stringify(shelf));
      assert.equal(shelf.countWhiteSpace, 'normal', '넘치는 트리 수는 칸 안에서 줄을 바꾼다');
      assert.match(shelf.count, /ツリー/, '일본어 트리 수 문구');
    } finally { await shelfRun.ctx.close(); }

    const mapRun = await openShellState(browser, base, { kind: 'member', screen: 'map', lang: 'ja', locale: 'ja-JP', width: 390, height: 844, touch: true, tree: { ...tree, moments: tree.moments.map((m, i) => ({ ...m, keywords: i === 0 ? ['가수:TWICE'] : [] })) }, returning: true });
    try {
      const { page } = mapRun;
      let frame = null;
      for (let i = 0; i < 100 && !frame; i++) { frame = page.frames().find(f => /track56-network/.test(f.url())); if (!frame) await page.waitForTimeout(150); }
      assert.ok(frame, '지도 프레임이 있다');
      await frame.waitForFunction(() => document.querySelectorAll('.detail-block span').length > 0, null, { timeout: 15000 }).catch(() => {});
      const small = await frame.evaluate(() => {
        const visible = (el) => {
          const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
          if (r.width <= 0 || r.height <= 0 || cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') return false;
          for (let p = el.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false; }
          return true;
        };
        return [...document.querySelectorAll('body *')].filter(el => visible(el) && [...el.childNodes].some(n => n.nodeType === 3 && (n.textContent || '').trim()))
          .map(el => ({ tag: el.tagName, cls: String(el.className).slice(0, 40), text: [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').slice(0, 40), fs: parseFloat(getComputedStyle(el).fontSize) }))
          .filter(item => item.fs < 12);
      });
      assert.deepEqual(small, [], '390 지도 12px 미만 글자');
    } finally { await mapRun.ctx.close(); }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

// #3031: 4.1 처음 방문 언어 기본값 — ko-KR 이면 ko, 그 밖(en-US·ja-JP·th-TH)은 en. ?lang=ja·저장 ja 는 일본어를 지킨다.
test('#3031 4.1 처음 방문 언어: ko-KR은 ko, en-US·ja-JP·th-TH는 en, ?lang=ja·저장 ja는 일본어', { skip, timeout: 240000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const DICT = { ko: koDict, en: enDict, ja: jaDict };
  const read41 = async (page) => ({ ...(await openVersions(page))['5'], ...await page.evaluate(() => ({
    lang: document.documentElement.lang,
    stored: (() => { try { return localStorage.getItem('lt41.lang'); } catch { return null; } })(),
    sess: (() => { try { return sessionStorage.getItem('lt41.lang.query'); } catch { return null; } })()
  })) });
  try {
    for (const [locale, want] of [['ko-KR', 'ko'], ['en-US', 'en'], ['ja-JP', 'en'], ['th-TH', 'en']]) {
      const { ctx, page } = await openShellState(browser, base, { kind: 'guest', screen: 'home', width: 1280, height: 900, lang: 'ko', locale, returning: true });
      try {
        const got = await read41(page);
        assert.equal(got.lang, want, locale + ' 처음 방문 문서 언어');
        assert.equal(got.text, DICT[want]['shell.v5Go'], locale + ' 4.1 5 단추 글자');
        assert.equal(got.href, '/v5/?lang=' + want, locale + ' 4.1 5 단추 주소');
        assert.equal(got.stored, null, locale + ' 브라우저 자동 선택은 기기에 저장하지 않는다');
        assert.equal(got.sess, null, locale + ' 브라우저 자동 선택은 세션에도 남기지 않는다');
      } finally { await ctx.close(); }
    }
    // 주소 ?lang=ja — 저장 없이 세션에만 남기고 일본어 화면·일본어 링크
    {
      const { ctx, page } = await openShellState(browser, base, { kind: 'guest', screen: 'home', width: 1280, height: 900, lang: 'ja', locale: 'en-US', returning: true });
      try {
        const got = await read41(page);
        assert.equal(got.lang, 'ja', '?lang=ja 는 en-US 브라우저에서도 일본어');
        assert.equal(got.text, DICT.ja['shell.v5Go'], '?lang=ja 4.1 5 단추 글자');
        assert.equal(got.href, '/v5/?lang=ja', '?lang=ja 4.1 5 단추 주소');
        assert.equal(got.stored, null, '?lang=ja 는 기기에 저장하지 않는다');
        assert.equal(got.sess, 'ja', '?lang=ja 는 세션에만 남는다');
      } finally { await ctx.close(); }
    }
    // 저장값 lt41.lang=ja — en-US 브라우저에서도 일본어 유지
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', reducedMotion: 'reduce' });
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.lang', 'ja'); } catch {} });
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      const page = await ctx.newPage();
      await page.goto(base + '/v41/#home', { waitUntil: 'load' });
      try {
        const got = await read41(page);
        assert.equal(got.lang, 'ja', '저장 ja 는 브라우저 언어보다 먼저다');
        assert.equal(got.text, DICT.ja['shell.v5Go'], '저장 ja 4.1 5 단추 글자');
        assert.equal(got.href, '/v5/?lang=ja', '저장 ja 4.1 5 단추 주소');
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

// #3031: 4.1 손님 첫 화면의 러브트리 5 단추 — 지금 언어 ?lang, 실제 누름 칸 44px, 머리줄 겹침 0·가로 넘침 0, 밤·정원 글자 대비 4.5:1 이상.
test('#3031 4.1 러브트리 5 단추: 지금 언어 주소·44px·390·1280·1366 겹침 0·밤·정원 대비', { skip, timeout: 300000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const DICT = { ko: koDict, en: enDict, ja: jaDict };
  try {
    for (const width of [390, 1280, 1366]) for (const theme of ['night', 'garden']) for (const lang of ['ko', 'en', 'ja']) {
      const locale = lang === 'ko' ? 'ko-KR' : lang === 'ja' ? 'ja-JP' : 'en-US';
      const tag = `${width}/${theme}/${lang}`;
      const { ctx, page } = await openShellState(browser, base, { kind: 'guest', screen: 'home', width, height: width === 390 ? 844 : 900, theme, lang, locale, touch: width === 390, returning: true });
      try {
        const got = await page.evaluate(() => {
          const vis = (el) => { if (!el) return false; const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && !el.hidden && Number(cs.opacity) > 0.05 && r.width > 0 && r.height > 0; };
          const R = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height }; };
          const v5 = document.querySelector('#version-open');
          const nodes = [];
          for (const sel of ['#mobile-more', '.brand', '#community-menu', '#version-open', '#assist-toggle', '#theme-toggle', '#write-menu', '#account-entry', '#account-avatar']) { const el = document.querySelector(sel); if (vis(el)) nodes.push({ id: sel, r: R(el) }); }
          for (const el of document.querySelectorAll('#tree-views button[data-view]')) if (vis(el)) nodes.push({ id: 'tab', r: R(el) });
          const overlaps = [];
          for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
            const a = nodes[i], b = nodes[j];
            if ((a.id === '#account-entry' && b.id === '#account-avatar') || (a.id === '#account-avatar' && b.id === '#account-entry')) continue;
            const ox = Math.min(a.r.r, b.r.r) - Math.max(a.r.l, b.r.l), oy = Math.min(a.r.b, b.r.b) - Math.max(a.r.t, b.r.t);
            if (ox > 0.6 && oy > 0.6) overlaps.push(a.id + '~' + b.id);
          }
          const cs = getComputedStyle(v5);
          const parse = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s || ''); if (!m) return null; const p = m[1].split(',').map(parseFloat); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
          const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
          const over = (t, b) => [t[0] * t[3] + b[0] * (1 - t[3]), t[1] * t[3] + b[1] * (1 - t[3]), t[2] * t[3] + b[2] * (1 - t[3]), 1];
          const layers = [];
          for (let n = v5; n; n = n.parentElement) { const bg = parse(getComputedStyle(n).backgroundColor); if (bg && (bg[3] > 0 || n === v5)) { layers.push(bg); if (bg[3] >= 1) break; } }
          if (!layers.some((bg) => bg[3] >= 1)) layers.push([0, 0, 0, 1]);
          let bg = layers[layers.length - 1]; for (let i = layers.length - 2; i >= 0; i--) bg = over(layers[i], bg);
          const fg = parse(cs.color); const fgEff = fg[3] < 1 ? over(fg, bg) : fg;
          const ratio = (Math.max(lum(fgEff), lum(bg)) + 0.05) / (Math.min(lum(fgEff), lum(bg)) + 0.05);
          return {
            text: v5.textContent.trim(), key: v5.querySelector('[data-i18n]')?.dataset.i18n, label: v5.getAttribute('aria-label'), box: R(v5),
            font: parseFloat(cs.fontSize), overlaps, ratio, overflow: document.documentElement.scrollWidth - innerWidth
          };
        });
        assert.equal(got.text, DICT[lang]['shell.verShort'] + ' 4.1', tag + ' 판 단추 글자(사전 shell.verShort + 지금 판)');
        assert.equal(got.key, 'shell.verShort', tag + ' 판 단추 문구 키');
        assert.equal(got.label, DICT[lang]['shell.verAria'], tag + ' 판 단추 읽기 이름');
        const picks = await openVersions(page);
        assert.deepEqual(picks, { 41: { text: DICT[lang]['shell.ver41Name'], href: '/v41/' }, 5: { text: DICT[lang]['shell.v5Go'], href: '/v5/?lang=' + lang }, 51: { text: DICT[lang]['shell.ver51Name'], href: '/v51/?lang=' + lang } }, tag + ' 판 줄 글자·주소');
        assert.ok(got.box.w >= 44 && got.box.h >= 44, tag + ' 5 단추 누름 칸 44px 이상 ' + JSON.stringify(got.box));
        assert.ok(got.font >= 13, tag + ' 5 단추 글자 13px 이상(누름 단추 기준) ' + got.font);
        assert.deepEqual(got.overlaps, [], tag + ' 머리줄 겹침 0');
        assert.ok(got.overflow <= 0, tag + ' 가로 넘침 ' + got.overflow);
        assert.ok(got.ratio >= 4.5, tag + ' 5 단추 글자 대비 ' + got.ratio.toFixed(2) + ':1');
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

// #3031: 4.1 서재·트리·보드·책·지도에서도 머리줄의 러브트리 5 단추가 보이고 지금 언어 주소·44px·겹침 0 이다(390·1280).
test('#3031 4.1 주요 화면 모두 러브트리 5 단추: 지금 언어 주소·44px·겹침 0(390·1280)', { skip, timeout: 300000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1280]) for (const screen of ['shelf', 'tree', 'board', 'book', 'map']) for (const lang of ['ko', 'ja']) {
      const locale = lang === 'ko' ? 'ko-KR' : 'ja-JP';
      const tree = { ...fixtureTree(), title: lang === 'ja' ? 'TWICE テスト' : '시험 트리', subject: lang === 'ja' ? 'TWICE' : '시험' };
      const { ctx, page } = await openShellState(browser, base, { kind: 'member', screen, width, height: width === 390 ? 844 : 900, theme: lang === 'ja' ? 'garden' : 'night', lang, locale, touch: width === 390, tree, returning: true });
      try {
        const got = await page.evaluate(() => {
          const v5 = document.querySelector('#version-open');
          const r = v5.getBoundingClientRect();
          const vis = (el) => { const cs = getComputedStyle(el); const b = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && !el.hidden && b.width > 0 && b.height > 0; };
          const others = ['#version-open', '.brand', '#assist-toggle', '#theme-toggle', '#account-entry', '#account-avatar', '#community-menu'].map((s) => document.querySelector(s)).filter((el) => el && vis(el)).map((el) => ({ id: el.id || el.className, r: el.getBoundingClientRect() }));
          for (const el of document.querySelectorAll('#tree-views button[data-view]')) if (vis(el)) others.push({ id: 'tab', r: el.getBoundingClientRect() });
          const overlaps = [];
          for (let i = 0; i < others.length; i++) for (let j = i + 1; j < others.length; j++) {
            const a = others[i], b = others[j];
            if ((a.id === 'account-entry' && b.id === 'account-avatar') || (a.id === 'account-avatar' && b.id === 'account-entry')) continue;
            if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 0.6 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 0.6) overlaps.push(a.id + '~' + b.id);
          }
          return { shown: vis(v5), w: r.width, h: r.height, overlaps, overflow: document.documentElement.scrollWidth - innerWidth };
        });
        const tag = `${width}/${screen}/${lang}`;
        assert.equal(got.shown, true, tag + ' 러브트리 5 단추 보임');
        const to = new URL((await openVersions(page))['5'].href, base);
        assert.deepEqual([to.pathname, to.searchParams.get('t'), to.searchParams.get('lang')], ['/v5/tree', tree.id, lang], tag + ' 보던 트리와 지금 화면 언어 주소');
        assert.ok(got.w >= 44 && got.h >= 44, tag + ' 누름 칸 44px 이상 ' + got.w + 'x' + got.h);
        assert.deepEqual(got.overlaps, [], tag + ' 머리줄 겹침 0');
        assert.ok(got.overflow <= 0, tag + ' 가로 넘침 ' + got.overflow);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});


// #3056: 4.1 머리줄 항목을 360·390 × 여섯 말(ko·en·ja·es·pt·th) × 로그인·손님으로 재어 화면 안·글자 잘림 0·44px·누름 칸 주인·겹침 0 을 본다.
// 글꼴이 없는 기기의 넓은 대체 글자(monospace + 자간 .18em)로도 같은 검사를 한 번 더 한다. 머리줄의 판 단추는 #3115 에서 'LoveTree 5' 단추를 대신한다.
const HEAD_MEASURE = function measureHeader() {
  const header = document.querySelector('.app-header');
  const vw = document.documentElement.clientWidth;
  const vis = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05 && r.width > 0 && r.height > 0;
  };
  // 글자 사각형(보이는 텍스트 노드의 Range)을 모아 단추 상자와 비교한다 — ::before 로 넓힌 누름 칸은 글자가 아니다.
  const textRect = (el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node, l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    while ((node = walker.nextNode())) {
      if (!node.nodeValue || !node.nodeValue.trim()) continue;
      const p = node.parentElement;
      if (!p || !vis(p) || p.closest('[hidden]')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (rect.width <= 0 || rect.height <= 0) continue;
        l = Math.min(l, rect.left); r = Math.max(r, rect.right); t = Math.min(t, rect.top); b = Math.max(b, rect.bottom);
      }
    }
    return Number.isFinite(l) ? { l, r, t, b } : null;
  };
  const items = [];
  for (const el of header.querySelectorAll('button, a, [role="button"], select, input')) {
    if (!vis(el) || el.closest('[hidden]')) continue;
    const rect = el.getBoundingClientRect(), cs = getComputedStyle(el), tr = textRect(el);
    const clippedByOverflow = ['hidden', 'clip'].includes(cs.overflowX) && el.scrollWidth > el.clientWidth + 1;
    const spill = tr ? (tr.l < rect.left - 1 || tr.r > rect.right + 1 || tr.t < rect.top - 2 || tr.b > rect.bottom + 2) : false;
    const cx = Math.min(Math.max(rect.left + rect.width / 2, 0), vw - 1), cy = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    const owns = hit === el || el.contains(hit) || (hit && hit.contains(el));
    items.push({
      id: el.id || (String(el.className).match(/[a-z0-9-]+/i) || [''])[0],
      text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 22) || el.getAttribute('aria-label') || '',
      l: Math.round(rect.left * 10) / 10, r: Math.round(rect.right * 10) / 10, t: Math.round(rect.top * 10) / 10, b: Math.round(rect.bottom * 10) / 10,
      w: Math.round(rect.width * 10) / 10, h: Math.round(rect.height * 10) / 10,
      out: rect.left < -0.5 || rect.right > vw + 0.5 || rect.top < -0.5,
      clip: clippedByOverflow || spill,
      small: rect.width < 44 - 0.5 || rect.height < 44 - 0.5,
      owner: owns,
      hit: owns ? '' : (hit ? (hit.id || String(hit.className).slice(0, 20) || hit.tagName) : 'none')
    });
  }
  const overlaps = [];
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if ((a.id === 'account-entry' && b.id === 'account-avatar') || (a.id === 'account-avatar' && b.id === 'account-entry')) continue;
    if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.6 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.6) overlaps.push(a.id + '~' + b.id);
  }
  return { vw, docOverflow: document.documentElement.scrollWidth - innerWidth, items, overlaps };
};

async function openHeadOnly(browser, base, { width, height, kind, lang, theme }) {
  const LOCALE = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', es: 'es-ES', pt: 'pt-BR', th: 'th-TH' };
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: LOCALE[lang], hasTouch: width <= 430, isMobile: width <= 430 });
  await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.homeFirstGuide.261213', '1'); } catch {} }, theme);
  await ctx.route('**/api/**', (r) => {
    const u = new URL(r.request().url());
    const json = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (u.pathname === '/api/account') return kind === 'member' ? json(200, { ok: true, subject: 'head-3056', email: 'head3056@example.test' }) : json(401, { ok: false, error: { code: 'not_logged_in' } });
    if (u.pathname === '/api/workspace') return kind === 'member' ? json(200, { ok: true, revision: 1, state: { version: 1, trees: [], prefs: { theme } }, subject: 'head-3056', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z' }) : json(401, { ok: false, error: { code: 'not_logged_in' } });
    if (u.pathname.startsWith('/api/youtube/oembed')) return json(200, { title: 'video', author_name: 'channel', thumbnail_url: 'https://i.ytimg.com/vi/x/hqdefault.jpg', width: 480, height: 270 });
    return json(200, { ok: true, items: [], shares: [], trees: [] });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const query = (kind === 'member' ? 'account=1&' : '') + 'lang=' + lang;
  await page.goto(base + '/v41/?' + query + '#home', { waitUntil: 'load' });
  await page.waitForFunction((kind) => {
    const v5 = document.querySelector('#version-open');
    if (!v5 || !document.documentElement.lang.startsWith(new URLSearchParams(location.search).get('lang'))) return false;
    if (kind === 'member') return document.body.dataset.member === 'in' && !!document.querySelector('#account-avatar');
    const entry = document.querySelector('#account-entry');
    return !!entry && getComputedStyle(entry).display !== 'none' && entry.getClientRects().length > 0;
  }, kind, { timeout: 20000 });
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  await page.waitForTimeout(100);
  return { ctx, page, errors };
}

test('#3056 4.1 머리줄 항목: 360·390 × 여섯 말 × 로그인·손님 — 화면 안·글자 잘림 0·44px·누름 칸 주인·겹침 0(넓은 글꼴 포함)', { skip, timeout: 150000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  const rows = [];
  try {
    for (const width of [360, 390]) for (const lang of ['ko', 'en', 'ja', 'es', 'pt', 'th']) for (const kind of ['guest', 'member']) {
      // 밤·정원 두 테마를 고루 본다: 가로 폭과 말에 따라 번갈아 고른다.
      const theme = (['ko', 'en', 'ja', 'es', 'pt', 'th'].indexOf(lang) + (width === 390 ? 1 : 0)) % 2 ? 'garden' : 'night';
      const tag = `${width}/${lang}/${kind}/${theme}`;
      const { ctx, page, errors } = await openHeadOnly(browser, base, { width, height: width === 390 ? 844 : 800, kind, lang, theme });
      try {
        for (const mode of ['normal', 'wide']) {
          if (mode === 'wide') {
            await page.evaluate(() => { const s = document.createElement('style'); s.id = 'headWide3056'; s.textContent = '.app-header, .app-header *{font-family:monospace !important;letter-spacing:.18em;word-spacing:.2em}'; document.head.append(s); });
            await page.waitForTimeout(60);
          }
          const got = await page.evaluate(HEAD_MEASURE);
          const mtag = mode === 'wide' ? tag + '/wide' : tag;
          rows.push({ mtag, items: got.items.length });
          if (!got.items.some((it) => it.id === 'version-open')) failures.push(`${mtag}: 판 단추가 안 보임`);
          if (got.docOverflow > 0) failures.push(`${mtag}: 문서 가로 넘침 ${got.docOverflow}`);
          if (got.overlaps.length) failures.push(`${mtag}: 겹침 ${got.overlaps.join(',')}`);
          for (const it of got.items) {
            if (it.out) failures.push(`${mtag}: ${it.id}(${it.text}) 화면 밖 l=${it.l} r=${it.r}`);
            if (it.clip) failures.push(`${mtag}: ${it.id}(${it.text}) 글자 잘림·넘침`);
            if (it.small) failures.push(`${mtag}: ${it.id}(${it.text}) 44px 미만 ${it.w}x${it.h}`);
            if (!it.owner) failures.push(`${mtag}: ${it.id}(${it.text}) 누름 칸 주인=${it.hit}`);
          }
          if (mode === 'wide') await page.evaluate(() => document.getElementById('headWide3056')?.remove());
        }
        if (errors.length) failures.push(`${tag}: 화면 오류 ${errors.join(' | ')}`);
      } finally { await ctx.close(); }
    }
    assert.deepEqual(failures, [], '4.1 머리줄 항목 문제:\n' + failures.join('\n'));
    assert.equal(rows.length, 48, '360·390 × 여섯 말 × 로그인·손님 × 보통·넓은 글꼴 48번을 쟀다');
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
