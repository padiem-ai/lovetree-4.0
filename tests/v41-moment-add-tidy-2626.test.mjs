// #2626 순간 추가 정리(2~13): 모아둔 순간 기본·★ 늘 열릴 트리·우리 모양 목록, 칸 안쪽 테두리,
// 'OO에 담겨요' 강조, 스크롤 막대, 담기 단추 이름, 쉬운 추가→확인 창 트리 넘김, 단추 아래 여백,
// 자세한 추가 한 줄 안내·영상 바꾸기 자리, (선택) 표기, 감정 드롭메뉴+사용자 감정 저장, 미리보기 카드 한 줄.
// LT_2626_REQUIRE=1 일 때 실행(CI 화면 잡 — 건너뜀=실패).
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment, EMOTIONS } from '../public/v41/domain.mjs';
import { openShellState } from './helpers/shell-states.mjs';

const REQUIRE = process.env.LT_2626_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_2626_REQUIRE=1 일 때 실행';
const IMG = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#3a3a4a"/></svg>';
const LONG_TITLE = '아주 긴 노래 제목이 길게 이어지는 무대 영상의 첫 소절이 시작되던 순간';
const URL_OK = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

function inboxTree() {
  const tree = createTree({ subject: '모아둔 순간', title: '모아둔 순간', note: '', emotion: '설렘', date: '2026-12-01', url: 'https://youtu.be/inbox000001' }, '2026-12-01T00:00:00Z');
  return { ...tree, inbox: true };
}
function secondTree() {
  let tree = createTree({ subject: '두 번째 트리', title: '첫 순간', note: '', emotion: '설렘', date: '2026-12-02', url: URL_OK }, '2026-12-02T00:00:00Z');
  tree = addMoment(tree, { title: '둘 순간', note: '', emotion: '위로', date: '2026-12-03', url: 'https://youtu.be/second00002' }, tree.moments[0].id, '2026-12-03T00:00:00Z');
  // 마지막 순간이 긴 제목 — 책 마지막 쪽의 '다음 순간 추가'가 이 순간을 부모로 넘긴다.
  tree = addMoment(tree, { title: LONG_TITLE, note: '', emotion: '설렘', date: '2026-12-04', url: 'https://youtu.be/second00003' }, tree.moments.at(-1).id, '2026-12-04T00:00:00Z');
  return tree;
}

async function openApp(browser, base, { width = 1440, height = 900, theme = 'night' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: theme === 'garden' ? 'light' : 'dark', reducedMotion: 'reduce' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
  const state = { revision: 1, stored: { version: 1, trees: [inboxTree(), secondTree()], prefs: {} }, puts: [] };
  await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMG }));
  await ctx.route('**/api/youtube/oembed**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '미리보기에서 길게 보이는 아주 긴 영상 제목이 두 줄을 넘어서 잘려야 하는 테스트 제목입니다 무대 영상', authorName: '시험 채널' }) }));
  await ctx.route('**/api/workspace**', (r) => {
    const req = r.request();
    if (req.method() === 'PUT') {
      const body = req.postDataJSON();
      state.puts.push(body);
      if (body.state) state.stored = body.state;
      state.revision += 1;
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: state.revision, state: state.stored, subject: 'tidy2626', writeSubjectBound: true, savedAt: '2026-12-12T00:00:00.000Z' }) });
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: state.revision, state: state.stored, subject: 'tidy2626', writeSubjectBound: true, savedAt: '2026-12-12T00:00:00.000Z' }) });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.LT41?.trees?.length === 2, null, { timeout: 20000 });
  return { ctx, page, state, errors };
}

async function openWritePanel(page) {
  const opened = await page.evaluate(() => {
    for (const id of ['write-menu', 'mobile-add']) {
      const el = document.getElementById(id);
      if (el && el.offsetParent !== null) { el.click(); return true; }
    }
    document.getElementById('write-menu')?.click();
    return false;
  });
  void opened;
  await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
}

async function closeWritePanel(page) {
  await page.click('[data-close="write-panel"]');
  const yes = page.locator('#lt-close-confirm-yes');
  if (await yes.isVisible().catch(() => false)) await yes.click();
  await page.waitForFunction(() => document.getElementById('write-panel')?.open !== true, null, { timeout: 10000 }).catch(() => {});
}

async function withApp(t, options, run) {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await new Promise((ok) => server.close(ok)); });
  const app = await openApp(browser, base, options);
  try { await run(app); }
  finally { await app.ctx.close().catch(() => {}); }
}

test('#2626 기본 선택은 모아둔 순간이고 ★ 트리가 다음 열림에 골라진다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withApp(t, {}, async ({ page, errors }) => {
    await openWritePanel(page);
    assert.equal(await page.locator('#quick-tree-button').textContent(), '모아둔 순간', '처음 열면 모아둔 순간이 골라져 있다');
    const line = await page.evaluate(() => {
      const span = document.querySelector('.quick-tree-name');
      const css = getComputedStyle(span);
      return { text: span?.textContent, weight: css.fontWeight, color: css.color, lineColor: getComputedStyle(document.getElementById('quick-tree-line')).color };
    });
    assert.equal(line.text, '모아둔 순간');
    assert.ok(['700', '800', 'bold'].includes(line.weight), '트리 이름은 굵게: ' + line.weight);
    assert.notEqual(line.color, line.lineColor, '트리 이름만 금색이다');
    await page.locator('#quick-tree-button').click();
    const names = await page.locator('#quick-tree-list .quick-tree-option-name').allTextContents();
    assert.deepEqual(names, ['모아둔 순간', '두 번째 트리'], '모아둔 순간이 목록 맨 위');
    // 두 번째 트리 ★를 켠다.
    await page.locator('#quick-tree-list .quick-tree-option').nth(1).locator('.quick-tree-star').click();
    assert.equal(await page.locator('#quick-tree-list .quick-tree-option').nth(1).locator('.quick-tree-star').getAttribute('aria-pressed'), 'true', '★ 켜짐');
    assert.equal(await page.locator('#quick-tree-button').textContent(), '모아둔 순간', '켜는 것만으로는 지금 고른 트리가 바뀌지 않는다');
    await page.keyboard.press('Escape');
    await closeWritePanel(page);
    await openWritePanel(page);
    assert.equal(await page.locator('#quick-tree-button').textContent(), '두 번째 트리', '다음 열림에는 ★ 트리가 골라져 있다');
    assert.deepEqual(errors, []);
  });
});

test('#2626 쉬운 추가에서 고른 트리가 확인 창(고쳐서 담기)으로 넘어간다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withApp(t, {}, async ({ page, errors }) => {
    await openWritePanel(page);
    assert.equal(await page.locator('#quick-submit').textContent(), '바로 담기', '바로 저장 단추 이름');
    assert.equal(await page.locator('#quick-scout').textContent(), '고쳐서 담기', '확인 창 단추 이름');
    await page.locator('#quick-tree-button').click();
    await page.locator('#quick-tree-list .quick-tree-option').nth(1).locator('.quick-tree-option-name').click();
    await page.fill('#quick-url', URL_OK);
    await page.waitForFunction(() => document.querySelector('#quick-preview-title')?.textContent || document.querySelector('.quick-preview-title')?.textContent, null, { timeout: 10000 }).catch(() => {});
    await page.locator('#quick-scout').click();
    await page.waitForFunction(() => document.getElementById('scout-panel')?.open === true, null, { timeout: 10000 });
    const picked = await page.evaluate(() => {
      const tree = window.LT41.trees.find((entry) => entry.id !== window.LT41.trees.find((t) => t.inbox)?.id);
      return { wanted: tree?.id, shown: document.getElementById('scout-tree')?.value };
    });
    assert.ok(picked.wanted, '두 번째 트리가 있다');
    assert.equal(picked.shown, picked.wanted, '확인 창의 담을 트리는 쉬운 추가에서 고른 트리다');
    assert.deepEqual(errors, []);
  });
});

test('#2626 칸 포커스 표시는 칸 안쪽으로만 그려진다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withApp(t, { width: 390, height: 844 }, async ({ page, errors }) => {
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    // 키보드로 제목 칸까지 이동해 실제 :focus-visible 상태를 만든다.
    let focused = '';
    for (let i = 0; i < 40 && focused !== 'title'; i++) {
      await page.keyboard.press('Tab');
      focused = await page.evaluate(() => document.activeElement?.name || '');
    }
    assert.equal(focused, 'title', '제목 칸에 키보드 초점이 가야 한다');
    const style = await page.evaluate(() => {
      const el = document.querySelector('#moment-form input[name="title"]');
      const css = getComputedStyle(el);
      return { offset: css.outlineOffset, width: css.outlineWidth, visible: el.matches(':focus-visible') };
    });
    assert.equal(style.visible, true);
    assert.equal(style.width, '2px');
    assert.equal(style.offset, '-2px', '금색 선은 칸 안쪽에 그려진다');
    // 확인 창의 칸도 같은 규칙이다(적용된 규칙을 브라우저에서 직접 읽는다).
    const scoutRule = await page.evaluate(() => {
      for (const sheet of document.styleSheets) {
        let rules;
        try { rules = sheet.cssRules; } catch { continue; }
        for (const rule of rules || []) {
          if (rule.selectorText && rule.selectorText.includes('#scout-panel') && rule.selectorText.includes(':focus-visible')) return rule.style.outlineOffset;
        }
      }
      return '';
    });
    assert.equal(scoutRule, '-2px');
    assert.deepEqual(errors, []);
  });
});

test('#2626 감정 드롭메뉴와 사용자 감정 추가·저장', { skip: SKIP, timeout: 240000 }, async (t) => {
  await withApp(t, {}, async ({ page, state, errors }) => {
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    const before = await page.locator('#emotion-select option').allTextContents();
    assert.equal(before.at(-1), '＋ 감정 추가', '맨 아래 감정 추가 줄');
    assert.deepEqual(before.slice(0, 6), [...EMOTIONS], '기본 감정 6개');
    await page.locator('#emotion-select').selectOption('__custom__');
    await page.locator('.emotion-add-input').fill('뭉클');
    await page.locator('.emotion-add-button').click();
    // 계정 설정(prefs.customEmotions)으로 저장됐는지 서버 본문에서 확인한다.
    await page.waitForFunction(() => (window.__puts || []).length >= 0, null, { timeout: 1000 }).catch(() => {});
    const deadline = Date.now() + 15000;
    let saved = false;
    while (Date.now() < deadline && !saved) {
      saved = state.puts.some((body) => (body.state?.prefs?.customEmotions || []).includes('뭉클'));
      if (!saved) await page.waitForTimeout(250);
    }
    assert.ok(saved, '사용자 감정이 계정 설정에 저장된다: ' + JSON.stringify(state.puts.map((b) => b.state?.prefs)));
    assert.equal(await page.locator('#moment-form input[name="emotion"]').inputValue(), '뭉클', '새 감정이 골라진다');
    // 다시 열어도(새로고침) 함께 보인다 — 저장본에서 읽는다.
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.LT41?.trees?.length === 2, null, { timeout: 20000 });
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    const after = await page.locator('#emotion-select option').allTextContents();
    assert.ok(after.includes('뭉클'), '다시 열어도 사용자 감정이 보인다');
    // 확인 창도 같은 목록이다.
    await page.locator('#write-tab-easy').click();
    await page.fill('#quick-url', URL_OK);
    await page.locator('#quick-scout').click();
    await page.waitForFunction(() => document.getElementById('scout-panel')?.open === true, null, { timeout: 10000 });
    const scoutOptions = await page.locator('#scout-emotion option').allTextContents();
    assert.ok(scoutOptions.includes('뭉클'), '확인 창에도 사용자 감정이 보인다');
    assert.equal(scoutOptions.at(-1), '＋ 감정 추가');
    assert.deepEqual(errors, []);
  });
});

test('#2626 미리보기 카드 한 줄·(선택) 표기·담기 단추 아래 여백·정원 대비', { skip: SKIP, timeout: 240000 }, async (t) => {
  await withApp(t, { width: 390, height: 844, theme: 'garden' }, async ({ page, errors }) => {
    await openWritePanel(page);
    const garden = await page.evaluate(() => {
      const span = document.querySelector('.quick-tree-name');
      const css = getComputedStyle(span);
      return { weight: css.fontWeight, color: css.color, lineColor: getComputedStyle(document.getElementById('quick-tree-line')).color };
    });
    assert.ok(['700', '800', 'bold'].includes(garden.weight), '정원에서도 트리 이름은 굵게');
    assert.notEqual(garden.color, garden.lineColor, '정원에서도 트리 이름만 금색');
    await page.fill('#quick-url', URL_OK);
    await page.waitForFunction(() => document.querySelector('.quick-preview-title')?.textContent?.includes('미리보기'), null, { timeout: 10000 });
    const card = await page.evaluate(() => {
      const tag = document.querySelector('.quick-preview-tag')?.getBoundingClientRect();
      const title = document.querySelector('.quick-preview-title');
      const rect = title?.getBoundingClientRect();
      return {
        tagTop: tag ? Math.round(tag.top) : null, titleTop: rect ? Math.round(rect.top) : null,
        tagRight: tag ? Math.round(tag.right) : null, titleLeft: rect ? Math.round(rect.left) : null,
        clamp: title ? getComputedStyle(title).webkitLineClamp : '',
      };
    });
    assert.ok(card.tagTop !== null && Math.abs(card.tagTop - card.titleTop) <= 8, '표시와 제목이 한 줄: ' + JSON.stringify(card));
    assert.ok(card.tagRight <= card.titleLeft + 2, '표시가 제목 앞: ' + JSON.stringify(card));
    assert.equal(card.clamp, '2', '제목은 두 줄까지만');
    const gaps = await page.evaluate(() => {
      const rect = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; };
      const submit = rect('#quick-submit');
      const playlist = rect('.playlist-entry');
      const bookmark = rect('.bookmark-entry');
      return {
        first: submit && playlist ? Math.round(playlist.top - submit.bottom) : null,
        second: playlist && bookmark ? Math.round(bookmark.top - playlist.bottom) : null,
      };
    });
    assert.ok(gaps.first !== null && gaps.second !== null, '입구 줄이 둘 다 보인다: ' + JSON.stringify(gaps));
    assert.ok(Math.abs(gaps.first - gaps.second) <= 1, '단추 아래 여백이 같다: ' + JSON.stringify(gaps));
    await page.locator('#write-tab-detailed').click();
    const detailedText = await page.locator('#moment-form').textContent();
    assert.ok(detailedText.includes('끝 시간 (선택)'), '자세한 추가 (선택) 표기');
    assert.ok(!detailedText.includes('· 선택 사항'), '옛 표기 없음');
    await page.locator('#write-tab-easy').click();
    await page.fill('#quick-url', URL_OK);
    await page.locator('#quick-scout').click();
    await page.waitForFunction(() => document.getElementById('scout-panel')?.open === true, null, { timeout: 10000 });
    const scoutText = await page.locator('#scout-panel').textContent();
    assert.ok(scoutText.includes('끝 시간 (선택)'), '확인 창 (선택) 표기');
    assert.ok(!scoutText.includes('· 선택'), '확인 창 옛 표기 없음');
    assert.deepEqual(errors, []);
  });
});

test('#2626 자세한 추가 안내 한 줄과 영상 바꾸기 자리', { skip: SKIP, timeout: 180000 }, async (t) => {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await new Promise((ok) => server.close(ok)); });
  const tree = secondTree();
  const { ctx, page } = await openShellState(browser, base, { kind: 'member', screen: 'book', width: 390, height: 844, tree, extraTrees: [inboxTree()] });
  try {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // 마지막 쪽까지 넘긴 뒤 '다음 순간 추가' 단추로 부모를 넘겨 연다(실제 길).
    await page.evaluate(() => document.getElementById('view')?.contentDocument?.querySelector('#nextBtn')?.click());
    await page.waitForTimeout(900);
    await page.evaluate(() => document.getElementById('view')?.contentDocument?.querySelector('#nextBtn')?.click());
    await page.waitForFunction(() => document.getElementById('view')?.contentDocument?.querySelector('[data-next-moment]'), null, { timeout: 20000 });
    await page.evaluate(() => document.getElementById('view').contentDocument.querySelector('[data-next-moment]').click());
    await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
    await page.locator('#write-tab-detailed').click();
    await page.waitForFunction(() => document.getElementById('editor-context')?.textContent?.includes('새 순간 추가'), null, { timeout: 10000 });
    const context = await page.evaluate(() => {
      const el = document.getElementById('editor-context');
      const css = getComputedStyle(el);
      return { text: el.textContent, title: el.title, whiteSpace: css.whiteSpace, overflow: css.textOverflow, clipped: el.scrollWidth > el.clientWidth };
    });
    assert.equal(context.text, `새 순간 추가 · ${LONG_TITLE}에서 이어집니다.`);
    assert.equal(context.title, context.text, '전체 제목은 title에 둔다');
    assert.equal(context.whiteSpace, 'nowrap');
    assert.equal(context.overflow, 'ellipsis');
    assert.ok(context.clipped, '긴 제목은 한 줄에서 잘린다');
    const toggle = await page.evaluate(() => {
      const el = document.querySelector('#editor-parent-summary #media-change-toggle');
      if (!el) return null;
      const b = el.getBoundingClientRect();
      const summary = document.getElementById('editor-parent-summary')?.getBoundingClientRect();
      return { inside: !!summary && b.left >= summary.left && b.right <= summary.right + 1, rightHalf: summary ? b.left >= summary.left + summary.width / 2 : false };
    });
    assert.ok(toggle?.inside, '영상 바꾸기가 이전 순간 줄 안에 있다: ' + JSON.stringify(toggle));
    assert.ok(toggle?.rightHalf, '영상 바꾸기는 줄 오른쪽에 붙는다');
    assert.deepEqual(errors, []);
  } finally { await ctx.close().catch(() => {}); }
});
