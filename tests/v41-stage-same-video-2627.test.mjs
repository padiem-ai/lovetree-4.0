// #2627: 한 트리에서 같은 영상의 다른 구간 순간 셋이 무대에서 각각 넘어가고(1/3·2/3·3/3),
// 순간마다 단 댓글이 그 순간에만 보인다.
// LT_STAGE_SAME_VIDEO_2627_REQUIRE=1일 때 브라우저 실측을 실행한다(건너뜀=실패 — CI 화면 잡 규칙과 같다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createTree, addMoment} from '../src/domain.js';
import {closeAll} from './helpers/close-all.mjs';
import {startVisitWorld} from './helpers/visit-world-1929.mjs';

const REQUIRE = process.env.LT_STAGE_SAME_VIDEO_2627_REQUIRE === '1';
const {chromium} = await import('playwright').catch(() => ({}));
const available = !!chromium && existsSync(chromium.executablePath());
const stamp = '2026-11-20T00:00:00.000Z';
const VIDEO_URL = 'https://www.youtube.com/shorts/samevid2627';

function poster() {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" width="480" height="270"><rect width="480" height="270" fill="#31234f"/><circle cx="240" cy="120" r="40" fill="#ffc9a1"/></svg>';
}

// 같은 영상에서 구간만 다른 순간 셋 — 트리 범위 무대에서 따로 넘어가야 한다.
function sameVideoTree() {
  const clip = i => ({
    title: '구간 장면 ' + (i + 1) + '',
    date: '2026-11-20',
    note: '공연장 불빛이 천천히 켜졌어요',
    emotion: '설렘',
    url: VIDEO_URL,
    startSeconds: 5 + i * 20,
    endSeconds: 15 + i * 20
  });
  let tree = createTree({subject: '한 팬의 무대 기록', ...clip(0)}, stamp);
  for (let i = 1; i < 3; i++) tree = addMoment(tree, clip(i), tree.moments.at(-1).id, stamp);
  return {...tree, title: '한 영상 세 구간 트리', coverMode: 'moment', coverMomentId: tree.moments[0].id};
}

async function openPlayer(page, world) {
  await page.goto(world.origin + '/v41/#visit/' + world.shareId + '/shelf');
  const entry = page.locator('.lt-visitor-moments');
  await entry.waitFor({timeout: 15000});
  await entry.click();
  await page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-stage')?.dataset?.ltMomentsId, null, {timeout: 20000});
}

const positionOf = page => page.evaluate(() => document.querySelector('#community-moments-panel .moments-card-position')?.textContent || '');
const titleOf = page => page.evaluate(() => document.querySelector('#community-moments-panel .moments-title')?.textContent?.trim() || '');

test('#2627 같은 영상 구간 순간 셋이 무대에서 1/3·2/3·3/3으로 따로 넘어가고 구간마다 재생된다', {
  skip: !REQUIRE && !available,
  timeout: 180000
}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const tree = sameVideoTree();
  const world = await startVisitWorld({ownerShelf: [{tree, visibility: 'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport: {width, height}, isMobile: width <= 780, hasTouch: width <= 780, reducedMotion: 'reduce'});
      try {
        await ctx.addCookies([world.cookie('visitor')]);
        await ctx.addInitScript(() => { try { localStorage.setItem('lt41.momentAutoNext', '0'); } catch {} });
        const embedStarts = [];
        await ctx.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType: 'image/svg+xml', body: poster()});
          if (url.hostname.includes('youtube-nocookie')) {
            embedStarts.push(url.searchParams.get('start'));
            return route.fulfill({contentType: 'text/html', body: '<html><body></body></html>'});
          }
          return url.origin === world.origin ? route.continue() : route.abort();
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await openPlayer(page, world);
        assert.equal(await positionOf(page), '1/3', width + 'px: 첫 구간 자리 표시');
        assert.match(await titleOf(page), /구간 장면 1/, width + 'px: 첫 구간 제목');
        await page.locator('#community-moments-panel button[aria-label="다음 순간"]').click({force: true});
        await page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-card-position')?.textContent === '2/3', null, {timeout: 15000});
        assert.match(await titleOf(page), /구간 장면 2/, width + 'px: 둘째 구간 제목');
        await page.locator('#community-moments-panel button[aria-label="다음 순간"]').click({force: true});
        await page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-card-position')?.textContent === '3/3', null, {timeout: 15000});
        assert.match(await titleOf(page), /구간 장면 3/, width + 'px: 셋째 구간 제목');
        assert.ok(embedStarts.includes('5') && embedStarts.includes('25') && embedStarts.includes('45'), width + 'px: 구간마다 시작 초로 재생된다 ' + JSON.stringify(embedStarts));
        assert.deepEqual(errors.filter(e2 => !/localStorage/.test(e2)), []);
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});

test('#2627 같은 영상 구간 순간에 단 댓글은 그 순간에서만 보인다', {
  skip: !REQUIRE && !available,
  timeout: 180000
}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const tree = sameVideoTree();
  const world = await startVisitWorld({ownerShelf: [{tree, visibility: 'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    const ctx = await browser.newContext({ locale: 'ko-KR',viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
    try {
      await ctx.addCookies([world.cookie('visitor')]);
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.momentAutoNext', '0'); } catch {} });
      await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType: 'image/svg+xml', body: poster()});
        if (url.hostname.includes('youtube')) return route.fulfill({contentType: 'text/html', body: '<html><body></body></html>'});
        return url.origin === world.origin ? route.continue() : route.abort();
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await openPlayer(page, world);
      await page.locator('#community-moments-panel button[aria-label="다음 순간"]').click({force: true});
      await page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-card-position')?.textContent === '2/3', null, {timeout: 15000});
      const openComments = async () => {
        await page.locator('#community-moments-panel button[aria-label="댓글"]').click({force: true});
        await page.waitForFunction(() => !document.querySelector('#community-moments-panel .moments-comments-dialog')?.hidden, null, {timeout: 15000});
      };
      const dialogText = () => page.evaluate(() => document.querySelector('#community-moments-panel .moments-comments-list')?.innerText || '');
      // 둘째 구간에 댓글을 남긴다.
      await openComments();
      await page.locator('#community-moments-panel .moments-comments-dialog form textarea').fill('둘째 구간 댓글');
      await page.locator('#community-moments-panel .moments-comments-dialog form button[type="submit"]').click({force: true});
      await page.waitForFunction(() => (document.querySelector('#community-moments-panel .moments-comments-list')?.innerText || '').includes('둘째 구간 댓글'), null, {timeout: 20000});
      await page.locator('#community-moments-panel .moments-comments-dialog .moments-add-close').click({force: true});
      // 셋째 구간에서는 그 댓글이 보이지 않는다.
      await page.locator('#community-moments-panel button[aria-label="다음 순간"]').click({force: true});
      await page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-card-position')?.textContent === '3/3', null, {timeout: 15000});
      await openComments();
      await page.waitForTimeout(800);
      assert.equal((await dialogText()).includes('둘째 구간 댓글'), false, '셋째 구간 댓글 창에 둘째 구간 댓글이 없어야 한다: ' + (await dialogText()).slice(0, 120));
      await page.locator('#community-moments-panel .moments-comments-dialog .moments-add-close').click({force: true});
      // 둘째 구간으로 돌아오면 다시 보인다.
      await page.locator('#community-moments-panel button[aria-label="이전 순간"]').click({force: true});
      await page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-card-position')?.textContent === '2/3', null, {timeout: 15000});
      await openComments();
      await page.waitForFunction(() => (document.querySelector('#community-moments-panel .moments-comments-list')?.innerText || '').includes('둘째 구간 댓글'), null, {timeout: 20000});
      assert.deepEqual(errors.filter(e2 => !/localStorage/.test(e2)), []);
    } finally { await ctx.close(); }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});
