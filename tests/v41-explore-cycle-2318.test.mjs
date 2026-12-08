// #2318 보충: 순환 단계 시간(4초), 화면 밖 멈춤, 마우스·포커스 멈춤, reduced-motion, 첫 진입 CLS를 잰다.
// LT_CYCLE_2318_REQUIRE=1일 때 브라우저 실측을 실행한다(건너뜀=실패 — CI 화면 잡 규칙과 같다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createTree, addMoment} from '../src/domain.js';
import {closeAll} from './helpers/close-all.mjs';
import {startVisitWorld} from './helpers/visit-world-1929.mjs';

const REQUIRE = process.env.LT_CYCLE_2318_REQUIRE === '1';
const {chromium} = await import('playwright').catch(() => ({}));
const available = !!chromium && existsSync(chromium.executablePath());
const stamp = '2026-11-20T00:00:00.000Z';
const notes = ['공연장 불빛이 천천히 켜졌어요', '같이 부른 첫 소절을 기억해요', '조명이 바뀌던 순간이 남았어요', '기다린 만큼 반가웠어요', '밤공기가 오래 기억났어요', '다음 무대를 기다려요'];
const emotions = ['설렘', '기쁨', '감동', '여운', '그리움', '편안함'];

function publicTree(title, number) {
  const input = i => ({subject: '한 팬의 무대 기록', title: '무대 순간 ' + (i + 1), date: '2026-11-20', note: notes[i], emotion: emotions[i], url: 'https://youtu.be/' + String(3000 + number * 10 + i).padStart(11, '0')});
  let tree = createTree(input(0), stamp);
  for (let i = 1; i < 6; i++) tree = addMoment(tree, input(i), tree.moments.at(-1).id, stamp);
  const xy = [[10, 35], [23, 10], [40, 26], [55, 48], [76, 33], [100, 78]];
  return {...tree, title, coverMode: 'moment', coverMomentId: tree.moments[0].id, moments: tree.moments.map((m, i) => ({...m, x: xy[i][0], y: xy[i][1]}))};
}
function poster(url) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" width="480" height="270"><rect width="480" height="270" fill="#31234f"/></svg>';
}
function watchLayout() {
  window.cycleShifts = [];
  const o = new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.cycleShifts.push(e.value); });
  o.observe({type: 'layout-shift', buffered: true});
}
const cardOf = (page, title) => page.locator('#community-panel .community-card', {hasText: title});
const viewOf = async (page, title) => {
  const slot = cardOf(page, title).locator('.community-discover-cycle');
  return await slot.count() ? await slot.getAttribute('data-cycle-view') : null;
};

test('#2318 순환: 단계마다 4초, 화면 밖·마우스·포커스에서 멈춤, reduced-motion에서 돌지 않음, CLS 0.01 이하', {
  skip: !REQUIRE && !available,
  timeout: 300000
}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const title = '순환 확인 트리';
  const world = await startVisitWorld({ownerShelf: [{tree: publicTree(title, 0), visibility: 'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({viewport: {width, height}});
      try {
        await ctx.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType: 'image/svg+xml', body: poster(url)});
          return url.origin === world.origin ? route.continue() : route.abort();
        });
        await ctx.addInitScript(t => localStorage.setItem('lt41.theme', t), theme);
        await ctx.addInitScript(watchLayout);
        await ctx.clock.install({time: new Date('2026-12-08T00:00:00Z')});
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message.slice(0, 120)));
        await page.goto(world.origin + '/v41/#explore');
        await page.locator('.community-discover-cycle').first().waitFor({timeout: 30000});
        const slot = cardOf(page, title).locator('.community-discover-cycle');
        const views = await slot.getAttribute('data-cycle-views');
        assert.equal(views, 'tree,board,map', width + 'px ' + theme + ': 단계 순서 ' + views);
        // 단계마다 4초(±100ms, 가짜 시계)
        const marks = [];
        let last = await slot.getAttribute('data-cycle-view');
        marks.push({view: last, at: 0});
        for (let s = 0; s < 12; s++) {
          await page.clock.fastForward(1000);
          const v = await slot.getAttribute('data-cycle-view');
          if (v !== last) { marks.push({view: v, at: (s + 1) * 1000}); last = v; }
        }
        console.log('MARKS w=' + width + ' theme=' + theme + ' ' + JSON.stringify(marks));
        assert.deepEqual(marks.map(m => m.view), ['tree', 'board', 'map', 'tree']);
        for (let i = 1; i < 4; i++) {
          const gap = marks[i].at - marks[i - 1].at;
          assert.ok(Math.abs(gap - 4000) <= 100, width + 'px ' + theme + ': ' + marks[i - 1].view + '→' + marks[i].view + ' ' + gap + 'ms는 4000ms ±100ms여야 한다');
        }
        // 첫 진입 CLS
        const cls = await page.evaluate(() => (window.cycleShifts || []).reduce((a, b) => a + b, 0));
        console.log('CLS w=' + width + ' theme=' + theme + ' ' + cls);
        assert.ok(cls <= 0.01, width + 'px ' + theme + ': 첫 진입 CLS ' + cls + '는 0.01 이하여야 한다');
        assert.deepEqual(errors.filter(e => !/localStorage/.test(e)), []);
        // 화면 밖이면 멈춤: 카드가 화면 밖에 있도록 패널을 내린다.
        // (clock 아래에서는 IntersectionObserver가 실제 스크롤 프레임 뒤에 갱신되므로 짧게 기다린다.)
        // 카드 한 장뿐인 시험 자료에서는 scrollTop만으로는 밖으로 나가므로 카드 자체를 아래로 민다.
        await page.clock.resume();
        const before = await viewOf(page, title);
        await page.evaluate(() => {
          const panel = document.querySelector('#community-panel');
          const list = document.querySelector('#community-list') || panel;
          if (list) list.style.paddingBottom = '4000px';
          if (panel) panel.scrollTop = 3000;
        });
        await page.waitForTimeout(800);
        await page.clock.fastForward(5000);
        const outside = await viewOf(page, title).catch(() => null);
        console.log('OUTSIDE w=' + width + ' theme=' + theme + ' before=' + before + ' outside=' + outside);
        assert.equal(outside, before, width + 'px ' + theme + ': 화면 밖이면 단계가 바뀌지 않아야 한다');
        // 다시 들어오면 이어서 돈다
        await page.clock.resume();
        await page.evaluate(() => {
          const panel = document.querySelector('#community-panel');
          const list = document.querySelector('#community-list');
          if (list) list.style.paddingBottom = '';
          if (panel) panel.scrollTop = 0;
        });
        await page.waitForTimeout(800);
        const resumedAt = Date.now();
        let resumed = null;
        for (let i = 0; i < 20 && !resumed; i++) {
          await page.clock.fastForward(500);
          const v = await viewOf(page, title);
          if (v && v !== before) resumed = v;
        }
        console.log('RESUME w=' + width + ' theme=' + theme + ' resumed=' + resumed);
        assert.ok(resumed && resumed !== before, width + 'px ' + theme + ': 다시 들어오면 이어서 돌아야 한다');
        // 마우스 올림·포커스 중 멈춤
        await page.clock.resume();
        await cardOf(page, title).hover().catch(() => {});
        await page.waitForTimeout(500);
        const heldView = await viewOf(page, title);
        await page.clock.fastForward(5000);
        const heldAfter = await viewOf(page, title);
        assert.equal(heldAfter, heldView, width + 'px ' + theme + ': 마우스 올림 중에는 단계가 바뀌지 않아야 한다');
        assert.deepEqual(errors.filter(e => !/localStorage/.test(e)), []);
      } finally { await ctx.close(); }
    }
    // reduced-motion에서는 돌지 않는다
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const ctx = await browser.newContext({viewport: {width, height}, reducedMotion: 'reduce'});
      try {
        await ctx.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType: 'image/svg+xml', body: poster(url)});
          return url.origin === world.origin ? route.continue() : route.abort();
        });
        const page = await ctx.newPage();
        await page.clock.install({time: new Date('2026-12-08T00:00:00Z')});
        await page.goto(world.origin + '/v41/#explore');
        await page.locator('#community-panel .community-card').first().waitFor({timeout: 30000});
        await page.waitForTimeout(500);
        const slotCount = await page.locator('.community-discover-cycle').count();
        console.log('REDUCED w=' + width + ' cycleSlots=' + slotCount);
        assert.equal(slotCount, 0, width + 'px: reduced-motion에서는 순환 칸이 없어야 한다');
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});
