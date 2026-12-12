// #2614 남은 6번 + 자동 넘김: 댓글 판 순간 목록이 트리 전체를 보여 주고 누른 순간이 열려야 하고,
// 휴대폰 재생기가 트리 범위를 불러오며, 번역 중에는 자동 넘김이 멈췄다가 번역 뒤에 이어져야 한다.
// LT_MOMENT_LIST_2614_REQUIRE=1일 때 브라우저 실측을 실행한다(건너뜀=실패 — CI 화면 잡 규칙과 같다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createTree, addMoment} from '../src/domain.js';
import {closeAll} from './helpers/close-all.mjs';
import {startVisitWorld} from './helpers/visit-world-1929.mjs';

const REQUIRE = process.env.LT_MOMENT_LIST_2614_REQUIRE === '1';
const {chromium} = await import('playwright').catch(() => ({}));
const available = !!chromium && existsSync(chromium.executablePath());
const stamp = '2026-11-20T00:00:00.000Z';

function poster() {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" width="480" height="270"><rect width="480" height="270" fill="#31234f"/><circle cx="240" cy="120" r="40" fill="#ffc9a1"/></svg>';
}

// 영상 없는(사진·글) 순간 셋 — 재생 실패로 인한 자동 넘김 없이 판·넘김을 직접 잰다.
function stillTree() {
  let tree = createTree({
    subject: '한 팬의 무대 기록', title: '첫 장면 순간', date: '2026-11-20',
    note: '공연장 불빛이 천천히 켜졌어요', emotion: '설렘'
  }, stamp);
  tree = addMoment(tree, {
    title: '둘째 무대 순간', date: '2026-11-21', note: '응원봉 불빛이 흔들렸어요', emotion: '설렘'
  }, tree.moments[0].id, stamp);
  tree = addMoment(tree, {
    title: '셋째 앵콜 순간', date: '2026-11-22', note: '앵콜을 기다렸어요', emotion: '감동'
  }, tree.moments[1].id, stamp);
  return {...tree, title: '무대 사진 트리', coverMode: 'moment', coverMomentId: tree.moments[0].id};
}

async function openPlayer(page, world) {
  await page.goto(world.origin + '/v41/#visit/' + world.shareId + '/shelf');
  const entry = page.locator('.lt-visitor-moments');
  await entry.waitFor({timeout: 15000});
  await entry.click();
  await page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-stage')?.dataset?.ltMomentsId, null, {timeout: 20000});
  return page.evaluate(() => document.querySelector('#community-moments-panel .moments-stage').dataset.ltMomentsId);
}

const stageId = page => page.evaluate(() => document.querySelector('#community-moments-panel .moments-stage')?.dataset?.ltMomentsId || '');

test('#2614 댓글 판 순간 목록은 트리의 모든 순간을 보여 주고 누른 순간이 열린다(둘째 순간)', {
  skip: !REQUIRE && !available,
  timeout: 120000
}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const tree = stillTree();
  const world = await startVisitWorld({ownerShelf: [{tree, visibility: 'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
    try {
      await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType: 'image/svg+xml', body: poster()});
        return url.origin === world.origin ? route.continue() : route.abort();
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const firstId = await openPlayer(page, world);
      assert.equal(firstId, tree.moments[0].id, '첫 순간이 열린다');
      // 자동 넘김을 끈다(사진 순간 타이머가 목록을 흔들지 않게).
      await page.locator('#community-moments-panel button[aria-label="끝나면: 다음"]').click({force: true});
      // 둘째 순간으로 넘긴 뒤 그 순간의 댓글 판을 연다.
      await page.locator('#community-moments-panel button[aria-label="다음 순간"]').click({force: true});
      await page.waitForFunction(id => document.querySelector('#community-moments-panel .moments-stage')?.dataset?.ltMomentsId === id, tree.moments[1].id, {timeout: 10000});
      await page.locator('#community-moments-panel button[aria-label="댓글"]').click({force: true});
      await page.waitForFunction(() => document.querySelectorAll('.community-moment').length > 0, null, {timeout: 15000});
      const rows = await page.evaluate(() => [...document.querySelectorAll('.community-moment')].map(row => ({
        id: row.dataset.momentId,
        expanded: row.querySelector('.community-moment-comments-toggle')?.getAttribute('aria-expanded'),
        boxHidden: row.querySelector('.community-moment-comments')?.hidden
      })));
      assert.deepEqual(rows.map(r => r.id), tree.moments.map(m => m.id), '순간 목록은 트리의 모든 순간을 보여야 한다 ' + JSON.stringify(rows));
      const second = rows.find(r => r.id === tree.moments[1].id);
      assert.equal(second.expanded, 'true', '누른(둘째) 순간이 열려 있어야 한다 ' + JSON.stringify(rows));
      assert.equal(second.boxHidden, false, '둘째 순간의 댓글 묶음이 보여야 한다');
      assert.deepEqual(errors.filter(e2 => !/localStorage/.test(e2)), []);
    } finally { await ctx.close(); }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});

test('#2614 휴대폰 순간 재생기가 트리 범위를 비우지 않고 불러온다', {
  skip: !REQUIRE && !available,
  timeout: 120000
}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const tree = stillTree();
  const world = await startVisitWorld({ownerShelf: [{tree, visibility: 'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    const ctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, reducedMotion: 'reduce'});
    try {
      await ctx.addCookies([world.cookie('visitor')]);
      await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType: 'image/svg+xml', body: poster()});
        return url.origin === world.origin ? route.continue() : route.abort();
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const firstId = await openPlayer(page, world);
      assert.equal(firstId, tree.moments[0].id, '휴대폰에서도 트리 범위의 첫 순간이 열려야 한다');
      const emptyVisible = await page.evaluate(() => {
        const empty = document.querySelector('#community-moments-panel .moments-empty');
        return !!empty && !empty.hidden;
      });
      assert.equal(emptyVisible, false, '빈 범위 안내가 보여서는 안 된다');
      assert.deepEqual(errors.filter(e2 => !/localStorage/.test(e2)), []);
    } finally { await ctx.close(); }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});

test('#2614 번역이 진행되는 동안 자동 넘김은 멈추고 번역이 끝나면 이어진다', {
  skip: !REQUIRE && !available,
  timeout: 180000
}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const tree = stillTree();
  const world = await startVisitWorld({ownerShelf: [{tree, visibility: 'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    const ctx = await browser.newContext({viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
    try {
      await ctx.addInitScript(() => {
        try { localStorage.setItem('lt41.lang', 'en'); } catch {}
      });
      await ctx.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType: 'image/svg+xml', body: poster()});
        if (url.origin === world.origin && url.pathname === '/api/text-translations/status') {
          return route.fulfill({contentType: 'application/json', body: JSON.stringify({ok: true, enabled: true})});
        }
        if (url.origin === world.origin && url.pathname === '/api/text-translations' && route.request().method() === 'POST') {
          await new Promise(r => setTimeout(r, 9000));
          return route.fulfill({contentType: 'application/json', body: JSON.stringify({ok: true, translated_text: 'Translated first-scene moment', source_language: 'ko', target_lang: 'en'})});
        }
        return url.origin === world.origin ? route.continue() : route.abort();
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const firstId = await openPlayer(page, world);
      assert.equal(firstId, tree.moments[0].id);
      // 첫 순간의 제목 번역을 시작한다(응답은 9초 늦게 온다 — 사진 순간 자동 넘김 6초보다 오래).
      const toggle = page.locator('#community-moments-panel').getByRole('button', {name: /See translation|번역 보기/}).first();
      await toggle.waitFor({timeout: 15000});
      await toggle.click();
      await page.waitForTimeout(7500);
      assert.equal(await stageId(page), tree.moments[0].id, '번역이 진행되는 동안 자동 넘김으로 넘어가면 안 된다');
      await page.waitForFunction(id => document.querySelector('#community-moments-panel .moments-stage')?.dataset?.ltMomentsId === id, tree.moments[1].id, {timeout: 20000});
      assert.deepEqual(errors.filter(e2 => !/localStorage/.test(e2)), []);
    } finally { await ctx.close(); }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});
