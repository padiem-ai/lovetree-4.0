// #1918 [나] 시험(화면): 5번 트리 0개 회원의 바로 열기(셸이 '문제가 있었어요'로 열리던 것), 15번 트리 고르기 이어 받기.
// 5번은 실제 브라우저 시험이라 LT_1918_REQUIRE=1 일 때 돈다(npm test 는 건너뜀). 15번은 순수 도우미 시험이라 항상 돈다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { collectPages } from '../public/v41/community-paging.mjs';
import { clickCommunityTab } from './helpers/community-tab.mjs';

test('#1918 15번: 트리 고르기 목록은 다음 쪽 커서로 끝까지 이어 받는다(24개 상한에 막히지 않는다)', async () => {
  const pages = [
    { ok: true, items: Array.from({ length: 24 }, (_, i) => ({ shareId: 'a' + i })), nextCursor: 'c1' },
    { ok: true, items: Array.from({ length: 24 }, (_, i) => ({ shareId: 'b' + i })), nextCursor: 'c2' },
    { ok: true, items: [{ shareId: 'tail' }], nextCursor: null },
  ];
  const asked = [];
  const got = await collectPages(async cursor => { asked.push(cursor); return pages[asked.length - 1]; });
  assert.equal(got.ok, true);
  assert.equal(got.items.length, 49, '24 + 24 + 1 — 첫 쪽 24개 밖의 트리도 보인다');
  assert.deepEqual(asked, ['', 'c1', 'c2'], '처음에는 빈 커서, 그다음부터 받은 커서');
  assert.ok(got.items.some(item => item.shareId === 'tail'));
});

test('#1918 15번: 같은 커서가 되풀이되거나 빈 쪽이 오면 멈춘다', async () => {
  let calls = 0;
  const loop = await collectPages(async () => { calls += 1; return { ok: true, items: [{ shareId: 'x' + calls }], nextCursor: 'same' }; });
  assert.equal(loop.ok, true);
  assert.equal(calls, 2, '같은 커서를 두 번째 받으면 거기서 멈춘다');
  const empty = await collectPages(async () => ({ ok: true, items: [], nextCursor: 'more' }));
  assert.deepEqual(empty, { ok: true, items: [] });
});

test('#1918 15번: 쪽 하나라도 실패하면 실패로 돌려준다(일부만 보이고 성공처럼 보이지 않게)', async () => {
  let n = 0;
  const failed = await collectPages(async () => { n += 1; return n === 1 ? { ok: true, items: [{ shareId: 'a' }], nextCursor: 'c' } : { ok: false, status: 503, items: [] }; });
  assert.equal(failed.ok, false);
  assert.equal(failed.status, 503);
});

const REQUIRE = process.env.LT_1918_REQUIRE === '1';
const here = path.dirname(fileURLToPath(import.meta.url));
const distReady = existsSync(path.join(here, '..', 'dist', 'v41', 'home.html'));
const browserSkip = REQUIRE && !distReady ? '빌드 결과(dist)가 없어 건너뜀' : (REQUIRE ? false : '브라우저 시험은 LT_1918_REQUIRE=1 일 때 돈다');

test('#1918 5번: 트리 0개 회원이 #explore/moments 로 바로 들어와도 셸이 문제 없이 열린다', { skip: browserSkip, timeout: 180000 }, async () => {
  const { startVisitWorld } = await import(pathToFileURL(path.join(here, 'helpers', 'visit-world-1929.mjs')).href);
  const { chromium } = await import('playwright');
  const world = await startVisitWorld();
  const browser = await chromium.launch({ headless: true });
  try {
    // newbie 계정은 트리가 없다(가입 당일). ?account=1 로 들어와 주소를 바로 연다 — 예전에는 셸 세우기가 예외로 멈췄다.
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 } });
    try {
      await ctx.addCookies([{ name: 'lt_fake', value: 'newbie', url: world.origin }]);
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      const page = await ctx.newPage();
      const warnings = [];
      page.on('console', message => { if (message.type() === 'warning' && /셸을 여는 중/.test(message.text())) warnings.push(message.text().slice(0, 200)); });
      const errors = [];
      page.on('pageerror', error => errors.push(String(error.message)));
      await page.goto(world.origin + '/v41/?account=1#explore/moments', { waitUntil: 'load' });
      await page.waitForTimeout(3000);
      const state = await page.evaluate(() => ({
        text: document.body?.innerText || '',
        hash: location.hash,
      }));
      assert.deepEqual(warnings, [], '셸 세우기 예외가 없다');
      assert.deepEqual(errors, [], '화면 스크립트 오류가 없다');
      assert.equal(/기록을 불러오지 못했어요/.test(state.text), false, '가짜 오류 안내가 뜨지 않는다');
      assert.equal(state.hash, '#explore/moments');
      assert.match(state.text, /아직 공개 세로 순간이 없어요|순간/, '둘러보기 순간 화면이 보인다');
    } finally { await ctx.close(); }
  } finally {
    await browser.close();
    await world.close();
  }
});

test('#1918 1967: 댓글·반응 단추를 창 모듈이 붙기 전에 눌러도 댓글 창이 한 번은 열린다', { skip: browserSkip, timeout: 180000 }, async () => {
  const { startVisitWorld } = await import(pathToFileURL(path.join(here, 'helpers', 'visit-world-1929.mjs')).href);
  const { chromium } = await import('playwright');
  const world = await startVisitWorld();
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    try {
      await ctx.addCookies([{ name: 'lt_fake', value: 'visitor', url: world.origin }]);
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.headerAuthHint.v1', 'in'); } catch {} });
      // 창 모듈(community-panel)을 늦춘다 — 책은 먼저 그려지고 단추는 누를 수 있다.
      await ctx.route(/\/assets\/community-panel-[^/]+\.js$/, async route => { await new Promise(resolve => setTimeout(resolve, 4000)); await route.continue(); });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(String(error.message)));
      await page.goto(world.origin + '/t/' + world.shareId, { waitUntil: 'domcontentloaded' });
      const social = page.locator('#lt-visitor-social');
      await social.waitFor({ state: 'visible', timeout: 20000 });
      await social.click();
      await page.waitForSelector('#community-preview[open]', { timeout: 20000 });
      assert.deepEqual(errors, [], '화면 스크립트 오류가 없다');
    } finally { await ctx.close(); }
  } finally {
    await browser.close();
    await world.close();
  }
});

test('#1918 15번(댓글): 댓글 55개는 첫 쪽 50개 뒤에 이전 댓글 더 보기로 끝까지 보이고, 제목 수도 55다', { skip: browserSkip, timeout: 240000 }, async () => {
  const { startVisitWorld } = await import(pathToFileURL(path.join(here, 'helpers', 'visit-world-1929.mjs')).href);
  const { chromium } = await import('playwright');
  const world = await startVisitWorld();
  const browser = await chromium.launch({ headless: true });
  try {
    // 한 사람이 분당 20개까지라 세 사람이 나눠 쓴다(주인 포함)
    const writers = ['visitor', 'third', 'owner'];
    for (let i = 0; i < 55; i++) {
      // 작성 속도 제한(분당)을 넘지 않도록 20개마다 1분 넘게 기다린 척 시계를 민다
      if (i > 0 && i % 20 === 0) world.ctl.advance(61 * 1000);
      const made = await world.ctl.call('POST', '/api/community/shares/' + world.shareId + '/comments', { account: writers[i % 3], body: { body: '댓글 ' + i } });
      assert.equal(made.status, 201, '댓글 ' + i + ' ' + JSON.stringify(made.body).slice(0, 160));
    }
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    try {
      await ctx.addCookies([{ name: 'lt_fake', value: 'visitor', url: world.origin }]);
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.headerAuthHint.v1', 'in'); } catch {} });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(String(error.message)));
      await page.goto(world.origin + '/t/' + world.shareId, { waitUntil: 'domcontentloaded' });
      await page.locator('#lt-visitor-social').waitFor({ state: 'visible', timeout: 30000 });
      await page.locator('#lt-visitor-social').click();
      await page.waitForSelector('#community-preview[open]', { timeout: 20000 });
      const preview = page.locator('#community-preview');
      await preview.locator('button', { hasText: '댓글 모두 보기' }).click({ timeout: 20000 });
      await preview.locator('button', { hasText: '이전 댓글 더 보기' }).click({ timeout: 20000 });
      await page.waitForTimeout(2500);
      const dbgButtons = await preview.locator('button').allTextContents();
      const dbgNet = [];
      void dbgNet;
      const shownCount = await page.locator('#community-preview .community-comment').count();
      const olderLeft = await preview.locator('button', { hasText: '이전 댓글 더 보기' }).count();
      assert.equal(shownCount, 55, '화면에 보이는 댓글 수 — 더 보기 뒤 ' + shownCount + '개, 단추 ' + olderLeft + '개, 화면 오류 ' + JSON.stringify(errors).slice(0, 300) + ' 단추글 ' + JSON.stringify(dbgButtons.filter(t => !/^(답글|수정|삭제|즐겨찾기|×)$/.test(t))).slice(0, 500));
      const heading = await preview.locator('.community-comment-head, h3, h4, .community-section-title').allTextContents().catch(() => []);
      const text = await preview.innerText();
      assert.match(text, /댓글 55/, '제목 수는 전체 55');
      assert.equal(await preview.locator('button', { hasText: '이전 댓글 더 보기' }).count(), 0, '끝까지 본 뒤에는 단추가 없다');
      assert.deepEqual(errors, [], '화면 스크립트 오류가 없다');
      void heading;
    } finally { await ctx.close(); }
  } finally {
    await browser.close();
    await world.close();
  }
});

test('#1918 3번(화면): 가입 7일 미만 회원이 담으면 담았다는 안내와 순위 안내가 뜬다', { skip: browserSkip, timeout: 180000 }, async () => {
  const { startVisitWorld } = await import(pathToFileURL(path.join(here, 'helpers', 'visit-world-1929.mjs')).href);
  const { chromium } = await import('playwright');
  const world = await startVisitWorld();
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    try {
      // newbie 계정은 가입 당일이다 — 담기는 저장되고, 순위에는 던진 때 기준으로 세지 않는다는 안내가 뜬다.
      await ctx.addCookies([{ name: 'lt_fake', value: 'newbie', url: world.origin }]);
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.headerAuthHint.v1', 'in'); } catch {} });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(String(error.message)));
      await page.goto(world.origin + '/t/' + world.shareId, { waitUntil: 'domcontentloaded' });
      await page.locator('#lt-visitor-social').waitFor({ state: 'visible', timeout: 30000 });
      await page.locator('#lt-visitor-social').click();
      await page.waitForSelector('#community-preview[open]', { timeout: 20000 });
      // #1443 3단계(11-27 결정 7): 즐겨찾기는 ♡ 줄의 ⋯ 안 맨 위다.
      await page.locator('#community-preview .community-more-button').click();
      await page.locator('#community-preview [data-community-action="favorite"]').first().click();
      await page.waitForFunction(() => /담았어요\. 가입 7일이 지나면 순위에도 들어가요\./.test(document.body?.innerText || ''), null, { timeout: 15000 });
      assert.deepEqual(errors, [], '화면 스크립트 오류가 없다');
    } finally { await ctx.close(); }
  } finally {
    await browser.close();
    await world.close();
  }
});

// #2978: 방문 책에서 댓글을 남기면 머리줄 '💬 댓글 n' 숫자도 바로 늘어난다 — 댓글이 50개를 넘어 목록이 최신 50개만 와도 총수가 낡지 않는다.
test('#2978 방문 책 댓글 50개 뒤 하나 더 남기면 머리줄 댓글 수가 51로 는다', { skip: browserSkip, timeout: 240000 }, async () => {
  const { startVisitWorld } = await import(pathToFileURL(path.join(here, 'helpers', 'visit-world-1929.mjs')).href);
  const { chromium } = await import('playwright');
  const world = await startVisitWorld();
  const browser = await chromium.launch({ headless: true });
  try {
    const writers = ['visitor', 'third', 'owner'];
    for (let i = 0; i < 50; i++) {
      if (i > 0 && i % 20 === 0) world.ctl.advance(61 * 1000);
      const made = await world.ctl.call('POST', '/api/community/shares/' + world.shareId + '/comments', { account: writers[i % 3], body: { body: '댓글 ' + i } });
      assert.equal(made.status, 201, '댓글 ' + i + ' ' + JSON.stringify(made.body).slice(0, 160));
    }
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    try {
      await ctx.addCookies([world.cookie('visitor')]);
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.headerAuthHint.v1', 'in'); } catch {} });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(String(error.message)));
      await page.goto(world.origin + '/v41/#visit/' + world.shareId + '/book', { waitUntil: 'load' });
      await page.locator('#lt-visitor-social').waitFor({ state: 'visible', timeout: 30000 });
      await page.waitForFunction(() => /댓글 50/.test(document.querySelector('#lt-visitor-social')?.textContent || ''), null, { timeout: 20000 });
      await page.locator('#lt-visitor-social').click();
      await page.waitForSelector('#community-preview[open]', { timeout: 20000 });
      const form = page.locator('#community-preview .community-preview-comments .community-comment-form');
      await form.locator('textarea').fill('쉰한 번째 댓글');
      await form.locator('button[type="submit"]').click();
      await page.waitForFunction(() => (document.querySelector('#community-preview .community-preview-comments')?.innerText || '').includes('쉰한 번째 댓글'), null, { timeout: 20000 });
      await page.waitForFunction(() => /댓글 51/.test(document.querySelector('#lt-visitor-social')?.textContent || ''), null, { timeout: 15000 });
      assert.equal((await page.locator('#lt-visitor-social').textContent()).trim(), '💬 댓글 51', '남긴 뒤 머리줄 댓글 수가 51이다');
      assert.deepEqual(errors, [], '화면 스크립트 오류가 없다');
    } finally { await ctx.close(); }
  } finally {
    await browser.close();
    await world.close();
  }
});

// #2235: 둘러보기 트리/순간 전환은 테두리 하나 안의 두 칸(고른 칸만 채움), 안내 문장 없음. 같은 실행 조건(LT_1918_REQUIRE)에서 돈다.
test('#2235: 트리/순간 전환은 두 칸 한 묶음이고 고른 칸만 채우며, 고르지 않은 칸 글자는 4.5:1 이상이다(밤·정원)', { skip: browserSkip, timeout: 180000 }, async () => {
  const { startVisitWorld } = await import(pathToFileURL(path.join(here, 'helpers', 'visit-world-1929.mjs')).href);
  const { chromium } = await import('playwright');
  const world = await startVisitWorld();
  const browser = await chromium.launch({ headless: true });
  try {
    for (const theme of ['night', 'garden']) {
      for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport });
        try {
          await ctx.addCookies([{ name: 'lt_fake', value: 'visitor', url: world.origin }]);
          await ctx.addInitScript(theme => { try { localStorage.setItem('lt41.theme', theme); } catch {} }, theme);
          const page = await ctx.newPage();
          await page.goto(world.origin + '/v41/?account=1#explore', { waitUntil: 'load' });
          // #2543 보충: 휴대폰에서는 접은 단추가 보인다.
          await page.waitForFunction(() => {
            const vis = sel => { const e = document.querySelector(sel); return !!e && e.getClientRects().length > 0; };
            return vis('.community-mobile-tabs-button') || vis('#community-tab-trees');
          }, null, { timeout: 15000 });
          const info = await page.evaluate(() => {
            const parse = value => (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
            const lum = ([r, g, b]) => {
              const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
              return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
            };
            const panel = document.querySelector('#community-panel');
            const bar = document.querySelector('#community-panel .community-tabs');
            const buttons = [...(bar?.querySelectorAll('button[role=tab]') || [])];
            const barStyle = bar ? getComputedStyle(bar) : null;
            const off = buttons.find(b => b.getAttribute('aria-selected') !== 'true');
            const on = buttons.find(b => b.getAttribute('aria-selected') === 'true');
            const bg = parse(getComputedStyle(document.body).backgroundColor);
            const fg = off ? parse(getComputedStyle(off).color) : [0, 0, 0];
            const L1 = lum(fg), L2 = lum(bg);
            return {
              eyebrow: /공개 러브트리 둘러보기/.test(panel?.textContent || ''),
              buttons: buttons.length,
              barBorder: barStyle ? parseFloat(barStyle.borderTopWidth) : 0,
              onFill: on ? getComputedStyle(on).backgroundColor : '',
              offFill: off ? getComputedStyle(off).backgroundColor : '',
              contrast: Math.round(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)) * 100) / 100,
            };
          });
          const measureBar = () => page.evaluate(() => {
            const bar = document.querySelector('#community-panel .community-tabs');
            const row = bar.closest('.community-top-row');
            // #2543 보충: 휴대폰에서는 접은 단추 하나가 탭 묶음 자리를 맡는다.
            const narrowBtn = document.querySelector('.community-mobile-tabs-button');
            const target = innerWidth <= 780 ? narrowBtn : bar;
            const r = target.getBoundingClientRect();
            const btns = innerWidth <= 780 ? [narrowBtn] : [...bar.querySelectorAll('button[role=tab]')];
            const hits = btns.map(btn => {
              const bb = btn.getBoundingClientRect();
              const hit = document.elementFromPoint(bb.left + bb.width / 2, bb.top + bb.height / 2);
              return !!hit && (hit === btn || btn.contains(hit));
            });
            const next = [...row.parentElement.children].slice([...row.parentElement.children].indexOf(row) + 1)
              .find(el => el.getBoundingClientRect().height > 0) || null;
            return {
              left: r.left, top: r.top, height: r.height,
              btnHeights: btns.map(btn => btn.getBoundingClientRect().height),
              hits,
              rowBottom: row.getBoundingClientRect().bottom,
              nextTop: next ? next.getBoundingClientRect().top : null,
            };
          });
          const treesBar = await measureBar();
          await clickCommunityTab(page,'moments');
          await page.waitForTimeout(500);
          const momentsBar = await measureBar();
          const label = `${theme} ${viewport.width}`;
          assert.equal(info.eyebrow, false, `${label}: 안내 문장이 없다`);
          assert.equal(info.buttons, 2, `${label}: 단추는 두 칸`);
          const narrow = viewport.width <= 780;
          // #2543 보충: 휴대폰에서는 묶음 테두리 대신 접은 단추 하나가 보인다.
          if (!narrow) assert.equal(info.barBorder, 1, `${label}: 두 칸을 감싸는 테두리 하나`);
          assert.notEqual(info.onFill, 'rgba(0, 0, 0, 0)', `${label}: 고른 칸은 채운다`);
          assert.equal(info.offFill, 'rgba(0, 0, 0, 0)', `${label}: 고르지 않은 칸은 채우지 않는다`);
          assert.ok(info.contrast >= 4.5, `${label}: 고르지 않은 칸 대비 ${info.contrast} (4.5 이상)`);
          assert.equal(treesBar.height, 48, `${label}: 트리 보기 전환 묶음 높이 48px`);
          assert.equal(momentsBar.height, 48, `${label}: 순간 보기 전환 묶음 높이 48px`);
          if (viewport.width >= 600) {
            assert.ok(Math.abs(treesBar.left - momentsBar.left) <= 1, `${label}: 두 보기 전환 묶음 x 고정(${treesBar.left} → ${momentsBar.left})`);
            // #2543 8번: 트리 화면에서는 제목·※ 표시 뒤에 위쪽 줄이 오므로 순간 화면보다 아래에 있다.
            assert.ok(treesBar.top >= momentsBar.top, `${label}: 트리 위쪽 줄은 제목·안내 뒤(${treesBar.top} → ${momentsBar.top})`);
          }
          for (const bar of [treesBar, momentsBar]) {
            assert.deepEqual(bar.hits, narrow ? [true] : [true, true], `${label}: 전환 단추가 가려지지 않는다`);
            assert.ok(bar.btnHeights.every(h => h >= 44), `${label}: 전환 단추 누름 높이 44px 이상`);
          }
          if (momentsBar.nextTop !== null) assert.ok(momentsBar.nextTop >= momentsBar.rowBottom - 1, `${label}: 순간 판이 전환 단추와 겹치지 않는다`);
        } finally { await ctx.close(); }
      }
    }
  } finally {
    await browser.close();
    await world.close();
  }
});
