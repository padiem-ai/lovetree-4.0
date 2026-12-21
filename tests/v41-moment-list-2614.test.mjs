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

// 영상 순간 셋(#2271 시험과 같은 결) — 판·재생기 진입을 잰다.
function videoTree() {
  const input = i => ({
    subject: '한 팬의 무대 기록', title: '무대 영상 ' + (i + 1), date: '2026-11-20',
    note: '공연장 불빛이 천천히 켜졌어요', emotion: '설렘',
    url: 'https://youtu.be/' + String(4000 + i).padStart(11, '0')
  });
  let tree = createTree(input(0), stamp);
  for (let i = 1; i < 3; i++) tree = addMoment(tree, input(i), tree.moments.at(-1).id, stamp);
  return {...tree, title: '무대 영상 트리', coverMode: 'moment', coverMomentId: tree.moments[0].id};
}

async function openPlayer(page, world, {lang = ''} = {}) {
  await page.goto(world.origin + '/v41/' + (lang ? '?lang=' + lang : '') + '#visit/' + world.shareId + '/shelf');
  const entry = page.locator('.lt-visitor-moments');
  await entry.waitFor({timeout: 15000});
  await entry.click();
  await page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-stage')?.dataset?.ltMomentsId, null, {timeout: 20000});
  return page.evaluate(() => document.querySelector('#community-moments-panel .moments-stage').dataset.ltMomentsId);
}

const stageId = page => page.evaluate(() => document.querySelector('#community-moments-panel .moments-stage')?.dataset?.ltMomentsId || '');
// 무대 판의 자리 표시는 영상 순간이면 영상 아이디, 글 순간이면 순간 아이디다(render의 ltMomentsId 규칙).
const sidOf = moment => {
  const match = String(moment.url || '').match(/youtu\.be\/([\w-]{6,})/) || String(moment.url || '').match(/[?&]v=([\w-]{6,})/);
  return match ? match[1] : moment.id;
};

test('#2614 댓글 판 순간 목록은 트리의 모든 순간을 보여 주고 누른 순간이 열린다(둘째 순간)', {
  skip: !REQUIRE && !available,
  timeout: 120000
}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const tree = videoTree();
  const world = await startVisitWorld({ownerShelf: [{tree, visibility: 'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    const ctx = await browser.newContext({ locale: 'ko-KR',viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
    try {
      await ctx.addCookies([world.cookie('visitor')]);
      // 자동 넘김 끔 — 재생 실패·끝 신호가 순서를 흔들지 않게 한다.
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
      // 방문 화면에서 둘째 순간을 보고 있는 상태로 만든 뒤 댓글·반응 판을 연다(시연에서 나온 길).
      // 임베드가 순간을 고르면 셸이 이 이벤트로 판을 여는 순간 번호를 넘긴다 — 그 신호를 그대로 흉내 낸다.
      await page.goto(world.origin + '/v41/#visit/' + world.shareId + '/tree');
      await page.locator('.lt-visitor-social').waitFor({timeout: 20000});
      await page.evaluate(id => document.dispatchEvent(new CustomEvent('lt41-visit-community', {detail: {momentId: id}})), tree.moments[1].id);
      await page.waitForFunction(() => document.querySelectorAll('.community-moment').length > 0, null, {timeout: 20000});
      // 누른 순간의 댓글 묶음이 자동으로 펼쳐질 때까지 기다린다(댓글을 먼저 읽는다).
      await page.waitForFunction(id => {
        const row = [...document.querySelectorAll('.community-moment')].find(node => node.dataset.momentId === id);
        return row?.querySelector('.community-moment-comments-toggle')?.getAttribute('aria-expanded') === 'true';
      }, tree.moments[1].id, {timeout: 15000});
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
  const tree = videoTree();
  const world = await startVisitWorld({ownerShelf: [{tree, visibility: 'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    const ctx = await browser.newContext({ locale: 'ko-KR',viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, reducedMotion: 'reduce'});
    try {
      // 주인 본인이 휴대폰으로 자기 트리를 여는 길(시연에서 빈 범위가 나온 조건).
      await ctx.addCookies([world.cookie('owner')]);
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
      const firstId = await openPlayer(page, world);
      assert.equal(firstId, sidOf(tree.moments[0]), '휴대폰에서도 트리 범위의 첫 순간이 열려야 한다');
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
  const tree = videoTree();
  const world = await startVisitWorld({ownerShelf: [{tree, visibility: 'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    const ctx = await browser.newContext({ locale: 'ko-KR',viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'});
    try {
      await ctx.addCookies([world.cookie('visitor')]);
      await ctx.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType: 'image/svg+xml', body: poster()});
        if (url.hostname.includes('youtube')) return route.fulfill({contentType: 'text/html', body: '<html><body></body></html>'});
        if (url.origin === world.origin && url.pathname === '/api/text-translations/status') {
          return route.fulfill({contentType: 'application/json', body: JSON.stringify({ok: true, enabled: true})});
        }
        if (url.origin === world.origin && url.pathname === '/api/text-translations' && route.request().method() === 'POST') {
          await new Promise(r => setTimeout(r, 9000));
          return route.fulfill({contentType: 'application/json', body: JSON.stringify({ok: true, translated_text: 'Translated first video moment', source_language: 'ko', target_lang: 'en'})});
        }
        return url.origin === world.origin ? route.continue() : route.abort();
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const firstId = await openPlayer(page, world, {lang: 'en'});
      assert.equal(firstId, sidOf(tree.moments[0]));
      // 첫 순간의 제목 번역을 시작한다(응답은 9초 늦게 온다).
      const toggle = page.locator('#community-moments-panel').getByRole('button', {name: /Translate|번역 보기/}).first();
      await toggle.waitFor({timeout: 15000});
      await toggle.click();
      await page.waitForTimeout(600);
      // 재생이 끝난 신호를 흉내 낸다 — 번역이 진행 중이므로 넘어가면 안 된다.
      await page.evaluate(() => {
        const frame = document.querySelector('#community-moments-panel .moments-frame');
        if (!frame?.contentWindow) return;
        window.dispatchEvent(new MessageEvent('message', {
          data: JSON.stringify({event: 'onStateChange', info: 0}),
          origin: location.origin,
          source: frame.contentWindow
        }));
      });
      await page.waitForTimeout(2500);
      assert.equal(await stageId(page), sidOf(tree.moments[0]), '번역이 진행되는 동안 자동 넘김으로 넘어가면 안 된다');
      // 번역이 끝나면 멈춰 둔 자동 넘김이 이어져야 한다.
      await page.waitForFunction(id => document.querySelector('#community-moments-panel .moments-stage')?.dataset?.ltMomentsId === id, sidOf(tree.moments[1]), {timeout: 25000});
      assert.deepEqual(errors.filter(e2 => !/localStorage/.test(e2)), []);
    } finally { await ctx.close(); }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});
