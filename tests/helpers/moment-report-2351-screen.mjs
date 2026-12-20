// #2351 2단계 화면 시험 — 남의 순간 상세 메뉴의 '이 순간 신고하기', 내 순간에는 없음,
// 신고 칸 열림·보내기, 운영센터 순간 신고 카드와 단추. 390·1440 × 밤·정원.
// 세션·API는 전부 가짜 응답이다(운영 API·운영 계정 금지). LT_2351B_REQUIRE=1일 때 실행한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './screen-audit.mjs';

const REQUIRE = process.env.LT_2351B_REQUIRE === '1';
const THUMB = (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><rect width="360" height="640" fill="#1b3a6b"/><text x="180" y="330" fill="#fff" font-size="28" text-anchor="middle">순간</text></svg>' });
const SHARE = 'share2351bathroom000001';
const MOMENT = 'moment2351b000001';

const sceneItems = [
  { id: MOMENT, videoId: 'dQw4w9WgXcQ', shareId: SHARE, owner: { handle: 'gardener-4821' },
    treeTitle: '팬 트리', title: '신고 대상 순간', url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    thumbnail: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/oardefault.jpg', note: '마음', emotion: '설렘', date: '2026-11-20',
    keywords: ['가수:아이유'], aiTester: false, startSeconds: null, endSeconds: null }
];

async function boot(browser, { width, height, theme, signedIn = true, scope = 'all' }) {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780 });
  await ctx.addInitScript(t => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
  const calls = { reported: [] };
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return u.hostname === 'i.ytimg.com' ? THUMB(route) : route.abort();
    if (u.pathname === '/api/workspace') {
      // 로그인한 시험 계정의 작업공간 — 기존 시험(bootScope)과 같은 모양.
      const workspace = { revision: 1, state: { version: 1, trees: [{ id: 'tree1', subject: '주인', title: '내 트리', moments: [], edges: [] }], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-25T00:00:00.000Z' };
      return signedIn
        ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) })
        : route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' });
    }
    if (u.pathname === '/api/account') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, email: 'qa@example.invalid', subject: '시험계정' }) });
    }
    if (u.pathname === '/api/public/moments') {
      const mine = scope === 'mine';
      const body = mine
        ? { items: sceneItems.map(i => ({ ...i, shareId: null })), total: 1, groups: [] }
        : { items: sceneItems, total: 1, groups: [] };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (u.pathname === '/api/community/me/moments') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: sceneItems.map(i => ({ ...i, shareId: null })), total: 1, groups: [] }) });
    }
    if (u.pathname.startsWith('/api/')) {
      const statsPath = u.pathname.match(new RegExp('^/api/community/shares/[^/]+/moments/[^/]+$'));
      if (statsPath) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ hearts: 0, aiHearts: 0, comments: 0, hearted: false }) });
      if (/\/moments\/[^/]+\/report$/.test(u.pathname)) {
        calls.reported.push({ path: u.pathname, method: route.request().method(), post: route.request().postData() });
        return signedIn
          ? route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ report: { id: 'rep-2351b', status: 'open' } }) })
          : route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unauthenticated', message: '로그인이 필요해요.' } }) });
      }
      if (/\/moments\/[^/]+\/comments$/.test(u.pathname)) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ comments: [] }) });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    }
    return route.continue();
  });
  // (로그인 흉내는 위 라우트 한 곳에서 맡는다.)
  const page = await ctx.newPage();
  try {
    await page.goto(`${base}/v41/${signedIn ? '?account=1' : ''}#explore/moments`, { waitUntil: 'load' });
    await page.locator('#community-panel[open] #community-moments-panel:not([hidden])').waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForFunction(() => !!document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId, null, { timeout: 15000 });
    if (signedIn) await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: 30000 });
    return { server, ctx, page, base, calls };
  } catch (error) {
    await ctx.close();
    await new Promise(r => server.close(r));
    throw error;
  }
}

async function openOwnerMenu(page) {
  // 390에서는 트리 주인 줄이 카드 아래 줄(.moments-card-tree)로 간다(기존 시험과 같은 규칙).
  const width = page.viewportSize()?.width || 1440;
  await page.locator(width <= 780 ? '.moments-card-tree' : '.moments-tree-owner').first().click();
  await page.waitForSelector('#moments-owner-menu:not([hidden])', { timeout: 10000 });
}

test('2351b 순간 신고 화면 — 남의 순간 메뉴에 신고 항목·칸 열림·보내기(390·1440 밤·정원)', { skip: REQUIRE ? false : 'LT_2351B_REQUIRE=1 일 때 실행', timeout: 300000 }, async () => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const h = await boot(browser, { width, height, theme, signedIn: true });
      try {
        const panel = h.page.locator('#community-moments-panel');
        await openOwnerMenu(h.page);
        const menu = await panel.evaluate(() => {
          const btn = document.querySelector('#moments-owner-menu [class*="moments-owner-action"]');
          const items = [...document.querySelectorAll('#moments-owner-menu > *')].map(el => ({ text: (el.textContent || '').trim(), hidden: !!el.hidden }));
          const reportItem = [...document.querySelectorAll('#moments-owner-menu button')].find(el => el.textContent.trim() === '이 순간 신고하기');
          const form = document.querySelector('#moments-owner-menu form.community-report-form');
          const r = reportItem?.getBoundingClientRect();
          return { items, hasReport: !!reportItem, reportHidden: reportItem?.hidden ?? null,
            reportSize: r ? { w: Math.round(r.width), h: Math.round(r.height) } : null,
            formHidden: form?.hidden ?? null,
            overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
        });
        assert.equal(menu.hasReport, true, `폭 ${width} ${theme} 신고 항목`);
        assert.equal(menu.reportHidden, false, '남의 순간에는 신고 항목이 보인다');
        assert.ok(menu.reportSize && menu.reportSize.h >= 40, `신고 항목 누름 높이 ${menu.reportSize?.h}`);
        assert.equal(menu.formHidden, true, '처음에는 신고 칸이 접혀 있다');
        assert.equal(menu.overflow, false, `폭 ${width} 가로 넘침 없음`);

        await panel.locator('#moments-owner-menu button', { hasText: '이 순간 신고하기' }).click();
        // #2351 묶음 C: 이유 선택지 6개, 기타는 설명 필수.
        const choice = await panel.evaluate(() => {
          const select = document.querySelector('#moments-owner-menu form.community-report-form select');
          return { exists: !!select, options: select ? [...select.options].map(o => o.value) : [], required: select?.required ?? null };
        });
        assert.equal(choice.exists, true, `폭 ${width} ${theme} 이유 고르기 있음`);
        assert.deepEqual(choice.options.slice(1), ['copyright', 'hate', 'sexual', 'spam', 'privacy', 'other'], `폭 ${width} ${theme} 이유 선택지 6개`);
        await panel.locator('#moments-owner-menu form.community-report-form select').selectOption('other');
        await panel.locator('#moments-owner-menu form.community-report-form button[type="submit"]').click();
        await h.page.waitForTimeout(400);
        assert.equal(h.calls.reported.length, 0, '기타인데 설명이 없으면 보내지 않는다');
        await panel.locator('#moments-owner-menu form.community-report-form input').fill('이상한 영상입니다');
        await panel.locator('#moments-owner-menu form.community-report-form select').selectOption('spam');
        const formVisible = await panel.evaluate(() => {
          const form = document.querySelector('#moments-owner-menu form.community-report-form');
          const input = form?.querySelector('input');
          const button = form?.querySelector('button[type="submit"]');
          const ir = input?.getBoundingClientRect(), br = button?.getBoundingClientRect();
          return { hidden: form?.hidden ?? null, inputH: ir ? Math.round(ir.height) : 0, buttonH: br ? Math.round(br.height) : 0 };
        });
        assert.equal(formVisible.hidden, false, '신고 칸이 열린다');
        await panel.locator('#moments-owner-menu form.community-report-form button[type="submit"]').click();
        await h.page.waitForTimeout(800);
        assert.equal(h.calls.reported.length, 1, '신고 API 한 번');
        assert.ok(h.calls.reported[0].path.endsWith('/moments/' + MOMENT + '/report'), '순간 신고 경로');
        const posted = JSON.parse(h.calls.reported[0].post || '{}');
        assert.deepEqual(posted.reason, { code: 'spam', detail: '이상한 영상입니다' }, '선택지 코드+설명을 보낸다');
      } finally {
        await h.ctx.close();
        await new Promise(r => h.server.close(r));
      }
    }
    // 내 순간(scope=mine)에는 신고 항목이 없다.
    const mine = await boot(browser, { width: 390, height: 844, theme: 'night', signedIn: true, scope: 'mine' });
    try {
      await openOwnerMenu(mine.page);
      const view = await mine.page.evaluate(() => {
        const reportItem = [...document.querySelectorAll('#moments-owner-menu button')].find(el => el.textContent.trim() === '이 순간 신고하기');
        return { has: !!reportItem, hidden: reportItem?.hidden ?? null };
      });
      assert.equal(view.hidden, true, '내 순간에는 신고 항목이 없다');
    } finally {
      await mine.ctx.close();
      await new Promise(r => mine.server.close(r));
    }
  } finally {
    await browser.close();
  }
});
