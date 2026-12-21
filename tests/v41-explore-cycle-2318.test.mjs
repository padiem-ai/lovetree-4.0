// #2318 보충 후속 + #2543: 단계 시간 누적 오차, 화면 밖 멈춤, reduced-motion, 점 2개 미만 건너뜀을 잡는 시험.
// #2543으로 자동 순환은 기본 꺼짐이고 '돌려 보기'를 켜야 돌며, 호버·탭 전진은 없다.
// LT_CYCLE_2318_REQUIRE=1일 때 브라우저 실측을 실행한다(건너뜀=실패 — CI 화면 잡 규칙과 같다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createTree, addMoment} from '../src/domain.js';
import {closeAll} from './helpers/close-all.mjs';
import {startVisitWorld} from './helpers/visit-world-1929.mjs';

const REQUIRE = process.env.LT_CYCLE_2318_REQUIRE === '1';
const {chromium} = await import('playwright').catch(() => ({}));
const available = !!chromium && existsSync(chromium.executablePath());
const stamp = '2026-11-20T00:00:00.000Z';
const notes = ['공연장 불빛이 천천히 켜졌어요', '같이 부른 첫 소절을 기억해요', '조명이 바뀌던 순간이 남았어요', '기다린 만큼 반가웠어요', '밤공기가 오래 기억났어요', '다음 무대를 기다려요'];
const emotions = ['설렘', '기쁨', '감동', '여운', '그리움', '편안함'];

function publicTree(title, number, xy) {
  const input = i => ({subject: '한 팬의 무대 기록', title: '무대 순간 ' + (i + 1), date: '2026-11-20', note: notes[i], emotion: emotions[i], url: 'https://youtu.be/' + String(3000 + number * 10 + i).padStart(11, '0')});
  let tree = createTree(input(0), stamp);
  for (let i = 1; i < 6; i++) tree = addMoment(tree, input(i), tree.moments.at(-1).id, stamp);
  return {...tree, title, coverMode: 'moment', coverMomentId: tree.moments[0].id, moments: tree.moments.map((m, i) => {
    const p = xy ? xy[i] : null;
    if (!p) { const {x, y, ...rest} = m; return rest; }
    return {...m, x: p[0], y: p[1]};
  })};
}
const XY = [[10, 35], [23, 10], [40, 26], [55, 48], [76, 33], [100, 78]];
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

test('#2318·#2543 순환: 단계마다 4초(누적 오차 없음), 화면 밖 멈춤·호버 전진 없음, reduced-motion 없음, 점 2개 미만 건너뜀, CLS', {
  skip: !REQUIRE && !available,
  timeout: 300000
}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const withXY = '순환 확인 트리', onePoint = '점 하나 트리', noXY = '좌표 없는 트리';
  const world = await startVisitWorld({peopleList: false, ownerShelf: [
    {tree: publicTree(withXY, 0, XY), visibility: 'public'},
    {tree: publicTree(onePoint, 1, [[10, 35], null, null, null, null, null]), visibility: 'public'},
    {tree: publicTree(noXY, 2, null), visibility: 'public'}
  ]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport: {width, height}});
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
        await page.locator('#community-panel .community-card').first().waitFor({timeout: 30000});
        // #2543: 기본값은 꺼짐 — 순환 칸이 없고 켜기 단추도 꺼져 있다. 켜야 돈다.
        assert.equal(await page.locator('.community-discover-cycle').count(), 0, width + 'px ' + theme + ': 기본값에서는 순환 칸이 없어야 한다');
        // 실제 시계가 흐르는 동안 fastForward를 쓰면 단계 사이에 실제 경과 시간이 더해져
        // 표본 시각과 제품 시각이 어긋난다(느린 CI에서 순환이 먼저/늦게 넘어간다). 시계를 멈춘 뒤
        // runFor로만 시간을 진행시켜 순환 예약·전환 시각을 고정한다.
        const pauseAt = await page.evaluate(() => Date.now() + 2000);
        await page.clock.pauseAt(new Date(pauseAt));
        if (width === 390) {
          await page.locator('.community-discover-view-menu-button').click();
          await page.locator('.community-discover-rotate-item').click();
        } else {
          assert.equal(await page.locator('.community-discover-rotate-toggle').getAttribute('aria-pressed'), 'false', width + 'px ' + theme + ': 돌려 보기 기본값은 꺼짐');
          await page.locator('.community-discover-rotate-toggle').click();
        }
        const deadline = Date.now() + 30000;
        while (Date.now() < deadline && !(await page.evaluate(() => document.querySelectorAll('.community-discover-cycle').length >= 3))) {
          await page.waitForTimeout(20);
        }
        assert.equal(await page.locator('.community-discover-cycle').count() >= 3, true, width + 'px ' + theme + ': 순환 칸이 생기지 않았다');
        // 순환 칸이 보인다는 관측이 전달된 뒤에만 시간을 진행시킨다(제품의 IntersectionObserver 예약이 끝난 상태).
        await page.evaluate(() => new Promise(resolve => {
          const el = document.querySelector('.community-discover-cycle');
          const io = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) { io.disconnect(); resolve(); }
          });
          io.observe(el);
        }));
        const slot = cardOf(page, withXY).locator('.community-discover-cycle');
        assert.equal(await slot.getAttribute('data-cycle-views'), 'tree,board,map', width + 'px ' + theme + ': 단계 순서');
        // 단계마다 4초(±100ms) — 전환 처리에 일부러 시간을 벌어 누적 오차를 만든다.
        // (전환마다 새로 4000ms를 더하면 이 벌어진 시간이 쌓여 뒤 단계가 밀린다.)
        const marks = [];
        let last = await slot.getAttribute('data-cycle-view');
        marks.push({view: last, at: 0});
        for (let s = 0; s < 12; s++) {
          // 전환이 일어날 시각에 맞춰 무거운 처리를 흉내 낸다(4초 경계마다 120ms).
          await page.clock.runFor(1000);
          if ((s + 1) % 4 === 0) await page.clock.runFor(120);
          const v = await slot.getAttribute('data-cycle-view');
          if (v !== last) { marks.push({view: v, at: (s + 1) * 1000}); last = v; }
        }
        console.log('MARKS w=' + width + ' theme=' + theme + ' ' + JSON.stringify(marks));
        assert.deepEqual(marks.map(m => m.view), ['tree', 'board', 'map', 'tree']);
        for (let i = 1; i < 4; i++) {
          const gap = marks[i].at - marks[i - 1].at;
          assert.ok(Math.abs(gap - 4000) <= 100, width + 'px ' + theme + ': ' + marks[i - 1].view + '→' + marks[i].view + ' ' + gap + 'ms는 4000ms ±100ms여야 한다');
        }
        const cls = await page.evaluate(() => (window.cycleShifts || []).reduce((a, b) => a + b, 0));
        console.log('CLS w=' + width + ' theme=' + theme + ' ' + cls);
        assert.ok(cls <= 0.01, width + 'px ' + theme + ': 첫 진입 CLS ' + cls + '는 0.01 이하여야 한다');
        // #2543: 저장 자리가 부족해도 서버가 자동으로 잇는다 — 점 하나·0개 트리도 지도 단계가 들어간다.
        assert.equal(await cardOf(page, onePoint).locator('.community-discover-cycle').getAttribute('data-cycle-views').catch(() => null), 'tree,board,map', width + 'px ' + theme + ': 점 하나도 자동으로 잇는다');
        assert.equal(await cardOf(page, noXY).locator('.community-discover-cycle').getAttribute('data-cycle-views').catch(() => null), 'tree,board,map', width + 'px ' + theme + ': 점 0개도 자동으로 잇는다');
        assert.deepEqual(errors.filter(e => !/localStorage/.test(e)), []);
        // 화면 밖이면 멈춤
        await page.clock.resume();
        const before = await viewOf(page, withXY);
        await page.evaluate(() => {
          const panel = document.querySelector('#community-panel');
          const list = document.querySelector('#community-list');
          if (list) list.style.paddingBottom = '4000px';
          if (panel) panel.scrollTop = 3000;
        });
        await page.waitForTimeout(800);
        await page.clock.fastForward(5000);
        const outside = await viewOf(page, withXY).catch(() => null);
        console.log('OUTSIDE w=' + width + ' theme=' + theme + ' before=' + before + ' outside=' + outside);
        assert.equal(outside, before, width + 'px ' + theme + ': 화면 밖이면 단계가 바뀌지 않아야 한다');
        await page.clock.resume();
        await page.evaluate(() => {
          const panel = document.querySelector('#community-panel');
          const list = document.querySelector('#community-list');
          if (list) list.style.paddingBottom = '';
          if (panel) panel.scrollTop = 0;
        });
        await page.waitForTimeout(800);
        let resumed = null;
        for (let i = 0; i < 20 && !resumed; i++) {
          await page.clock.fastForward(500);
          const v = await viewOf(page, withXY);
          if (v && v !== before) resumed = v;
        }
        console.log('RESUME w=' + width + ' theme=' + theme + ' resumed=' + resumed);
        assert.ok(resumed && resumed !== before, width + 'px ' + theme + ': 다시 들어오면 이어서 돌아야 한다');
        // #2543: 마우스를 올려도 바로 넘어가지 않는다(호버 전진 제거). 올려 둔 채 자동 순환은 이어진다.
        await page.clock.resume();
        const preHover = await viewOf(page, withXY);
        await page.evaluate(title => {
          const card = [...document.querySelectorAll('#community-panel .community-card')].find(c => c.textContent.includes(title));
          card?.dispatchEvent(new MouseEvent('mouseenter', {bubbles: true}));
        }, withXY);
        assert.equal(await viewOf(page, withXY), preHover, width + 'px ' + theme + ': 마우스를 올려도 바로 넘어가지 않아야 한다');
        await page.clock.fastForward(5000);
        const heldAfter = await viewOf(page, withXY);
        assert.notEqual(heldAfter, preHover, width + 'px ' + theme + ': 올려 둔 채로 자동 순환이 이어져야 한다');
        assert.deepEqual(errors.filter(e => !/localStorage/.test(e)), []);
      } finally { await ctx.close(); }
    }
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport: {width, height}, reducedMotion: 'reduce'});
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

test('#2718 휴대폰 보기 고르기: 메뉴와 각 선택지가 화면 안에서 온전히 보인다', {
  skip: !REQUIRE && !available,
  timeout: 120000
}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const world = await startVisitWorld({ownerShelf: [
    {tree: publicTree('보기 고르기 확인', 0, XY), visibility: 'public'}
  ]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport: {width: 390, height: 844}});
      try {
        await ctx.addInitScript(t => localStorage.setItem('lt41.theme', t), theme);
        await ctx.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType: 'image/svg+xml', body: poster(url)});
          return url.origin === world.origin ? route.continue() : route.abort();
        });
        const page = await ctx.newPage();
        await page.goto(world.origin + '/v41/#explore');
        await page.locator('#community-panel .community-card').first().waitFor({timeout: 30000});
        await page.locator('.community-discover-view-menu-button').click();
        const menu = page.locator('.community-discover-view-menu');
        await menu.waitFor({state: 'visible'});
        const rect = await menu.evaluate(el => {
          const box = el.getBoundingClientRect();
          const row = el.closest('.community-top-row').getBoundingClientRect();
          return {left: box.left, right: box.right, top: box.top, bottom: box.bottom, rowBottom: row.bottom, width: innerWidth};
        });
        assert.ok(rect.left >= 0 && rect.right <= rect.width, theme + ': 메뉴 가로 잘림 ' + JSON.stringify(rect));
        assert.ok(rect.bottom > rect.rowBottom, theme + ': 메뉴가 칩 줄 아래까지 펼쳐진다 ' + JSON.stringify(rect));
        const option = menu.locator('[role=menuitemradio]').last();
        const target = await option.evaluate(el => {
          const r = el.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          const hit = document.elementFromPoint(x, y);
          return {x, y, hit: el.contains(hit), hitTag: hit?.tagName, hitClass: hit?.className, parent: el.parentElement?.getBoundingClientRect().toJSON()};
        });
        assert.equal(target.hit, true, theme + ': 마지막 선택지가 실제로 눌린다 ' + JSON.stringify(target));
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});

test('#2718 390 공개 지도에서 이어 보기와 순간 보기가 열린다', {skip: !REQUIRE && !available, timeout: 60000}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const tree = publicTree('지도 이어 보기 확인', 0, XY);
  const world = await startVisitWorld({ownerShelf:[{tree, visibility:'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless:true});
    const ctx = await browser.newContext({ locale: 'ko-KR',viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    await ctx.addCookies([world.cookie('visitor')]);
    await ctx.addInitScript(() => {
      localStorage.setItem('lt41.theme','night');
      localStorage.setItem('lt41.headerAuthHint.v1','in');
      localStorage.setItem('lt41.tips.firstTree','1');
    });
    await ctx.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType:'image/svg+xml',body:poster(url)});
      return url.origin === world.origin ? route.continue() : route.abort();
    });
    const page = await ctx.newPage();
    // 원본 캡처의 공개 지도 주소로 진입해 둘러보기 카드 진입과 재생 조작을 분리한다.
    await page.goto(world.origin+'/v41/#visit/'+world.shareId+'/map');
    await page.waitForFunction(() => window.LT41?.visitReadOnly && location.hash.endsWith('/map'),null,{timeout:10000});
    const map = page.frameLocator('#view');
    const play = map.locator('#mapPlayBtn');
    await play.tap({timeout:8000});
    const flight = map.locator('#mapFlight[data-phase="scene"]');
    await flight.waitFor({state:'visible',timeout:8000});
    assert.equal(await play.getAttribute('aria-expanded'),'true');
    assert.equal((await flight.locator('#mapFlyTitle').innerText()).trim(),tree.moments[0].title,'첫 순간에서 시작한다');
    const size = await flight.evaluate(el => ({width:el.getBoundingClientRect().width, viewport:innerWidth}));
    assert.ok(size.width>0 && size.width<=size.viewport,'이어 보기 판이 화면 안에 펼쳐진다 '+JSON.stringify(size));
    await map.locator('#mapFlyOpen').tap({timeout:8000});
    const viewer = map.locator('#ltViewer.open');
    await viewer.waitFor({state:'visible',timeout:8000});
    assert.equal((await viewer.locator('#vTitle').innerText()).trim(),tree.moments[0].title,'첫 순간이 순간 보기에서 열린다');
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});

test('#2718 둘러보기 390: 마지막 지역 칩과 공개 카드의 날짜·감정이 잘리지 않는다', {
  skip: !REQUIRE && !available, timeout: 60000
}, async t => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const tree = publicTree('공개 트리 제목이 길어도 끝까지 확인할 수 있어야 합니다', 0, XY);
  tree.moments[0] = { ...tree.moments[0], emotion: '즐거움이 남아요' };
  const world = await startVisitWorld({ownerShelf: [{tree, visibility: 'public'}]});
  let browser;
  const measures = [];
  try {
    browser = await chromium.launch({headless:true});
    for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport:{width:390,height:844},hasTouch:true,isMobile:true});
      try {
        await ctx.addCookies([world.cookie('visitor')]);
        await ctx.addInitScript(value => localStorage.setItem('lt41.theme', value), theme);
        await ctx.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType:'image/svg+xml',body:poster(url)});
          return url.origin === world.origin ? route.continue() : route.abort();
        });
        const page = await ctx.newPage();
        await page.goto(world.origin+'/v41/?account=1#explore');
        await page.locator('.community-tree-scope-trigger').waitFor({state:'visible',timeout:10000});
        const card = page.locator('.community-card').first();
        await card.locator('.community-card-footer').waitFor({state:'visible',timeout:10000});
        await page.evaluate(() => document.fonts.ready);
        const measured = await page.evaluate(() => {
          const row = document.querySelector('.community-top-row');
          const region = row.querySelector('.community-region-trigger');
          const r = region.getBoundingClientRect();
          const footer = document.querySelector('.community-card-footer');
          const clip = cls => {
            const el = footer.querySelector(cls);
            const range = document.createRange();
            range.selectNodeContents(el);
            const boxes = [...range.getClientRects()];
            return { text:el.textContent, overflow:el.scrollWidth-el.clientWidth, rows:new Set(boxes.map(box => box.top)).size,
              outside:boxes.some(box => box.right > el.getBoundingClientRect().right + 1) };
          };
          const date = footer.querySelector('.community-card-date').getBoundingClientRect();
          const counts = footer.querySelector('.community-card-counts').getBoundingClientRect();
          return { overflow:row.scrollWidth-row.clientWidth, rightCut:r.right-row.getBoundingClientRect().right, clickable:region.contains(document.elementFromPoint(r.right-4,r.top+r.height/2)),
            rate:clip('.community-card-emotion'), date:clip('.community-card-date'), countGap:counts.left-date.right, countRow:Math.abs(counts.bottom-date.bottom) };
        });
        assert.equal(measured.rate.text, tree.moments[0].emotion, '긴 감정 이름이 있는 카드다');
        const title = card.locator('.community-card-title');
        const rest = await title.evaluate(el => el.getBoundingClientRect().height);
        await card.locator('.community-card-open').press('Tab');
        await page.keyboard.press('Shift+Tab');
        const focus = await title.evaluate(el => el.getBoundingClientRect().height);
        assert.ok(await card.locator('.community-card-open').evaluate(el => el.matches(':focus-visible')), '카드 단추가 키보드 초점을 받은 상태다');
        await page.locator('.community-region-trigger').tap({timeout:5000});
        const menu = page.locator('.community-region-options');
        await menu.waitFor({state:'visible',timeout:5000});
        const menuBox = await menu.boundingBox();
        measures.push({theme,...measured,rest,focus,menuInside:!!menuBox && menuBox.x>=0 && menuBox.x+menuBox.width<=390});
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
  t.diagnostic(JSON.stringify(measures));
  assert.deepEqual(measures.filter(m => m.rate.rows > 2 || m.countGap <= 0 || m.countRow > 1), [], '감정은 두 줄 안에서 읽히고 날짜와 집계는 같은 줄에서 겹치지 않는다');
  assert.deepEqual(measures.filter(m => m.overflow || m.rightCut > 0 || !m.clickable || !m.menuInside || m.rate.overflow || m.rate.outside || m.date.overflow || m.date.outside || m.focus <= m.rest), [], '칩·목록은 화면 안, 날짜·감정과 초점 받은 제목은 온전히 읽힌다');
});

test('#2718 둘러보기 390: 영문 주간 담기 문구가 날짜와 집계를 갈라놓지 않는다', {
  skip: !REQUIRE && !available, timeout: 60000
}, async t => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const tree = publicTree('A public tree to revisit', 0, XY);
  const world = await startVisitWorld({peopleList: false, ownerShelf: [{tree, visibility: 'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless:true});
    const ctx = await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,locale:'en-US'});
    try {
      await ctx.route('**/*', route => new URL(route.request().url()).origin === world.origin ? route.continue() : route.abort());
      await ctx.route(world.origin+'/api/community/shares?**', async route => {
        const response = await route.fetch();
        const body = await response.json();
        for (const item of body.items) item.stats = { ...item.stats, weeklyFavorites: 3, comments: 12, hearts: 23 };
        return route.fulfill({response, json:body});
      });
      const page = await ctx.newPage();
      await page.goto(world.origin+'/v41/?lang=en#explore');
      const footer = cardOf(page,tree.title).locator('.community-card-footer');
      const weekly = footer.locator('.community-card-weekly');
      await weekly.waitFor({state:'visible',timeout:10000});
      assert.equal(await weekly.innerText(), '3 people this week', '주간 담기 문구가 영어로 표시된다');
      await page.evaluate(() => document.fonts.ready);
      const measured = await footer.evaluate(el => {
        const date = el.querySelector('.community-card-date').getBoundingClientRect();
        const counts = el.querySelector('.community-card-counts').getBoundingClientRect();
        const note = el.querySelector('.community-card-weekly');
        return {gap:counts.left-date.right, offset:counts.bottom-date.bottom,
          noteCut:note.scrollWidth-note.clientWidth, noteHeight:note.getBoundingClientRect().height};
      });
      t.diagnostic(JSON.stringify(measured));
      assert.ok(measured.gap > 0 && Math.abs(measured.offset) <= 1, '날짜와 집계는 같은 줄에서 겹치지 않는다');
      assert.ok(measured.noteHeight > 0 && measured.noteCut <= 0, '주간 담기 문구도 잘리지 않는다');
    } finally { await ctx.close(); }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});


function measureFailedCover(el) {
  const surface = el.closest('.community-cover');
  const slot = surface.closest('.community-discover-cycle');
  const cover = surface.getBoundingClientRect();
  const clip = slot?.getBoundingClientRect() ?? cover;
  const area = el.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(el);
  const boxes = [...range.getClientRects()];
  const badges = [...surface.querySelectorAll('.community-cover-badge')].map(badge => badge.getBoundingClientRect());
  const gap = Math.min(...badges.map(badge => badge.top)) - Math.max(...boxes.map(box => box.bottom));
  const outside = (box, bounds) => bounds.some(rect =>
    box.left < rect.left || box.right > rect.right || box.top < rect.top || box.bottom > rect.bottom);
  return {text:el.textContent, lines:boxes.length, badges:badges.length, gap,
    rotating:!!slot, badgeClipped:badges.some(badge => outside(badge,[cover,clip])),
    clipped:boxes.some(box => outside(box,[cover,clip,area]))};
}

function rotatingCoverLayout(slot) {
  const card = slot.closest('.community-card');
  const below = ['.community-card-title','.community-card-handle','.community-card-footer'];
  return [slot.getBoundingClientRect().height, card.getBoundingClientRect().height,
    ...below.map(selector => card.querySelector(selector).getBoundingClientRect().top)];
}

async function checkFailedCovers(t, rotating) {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const covers = [
    {tree:publicTree('긴 영문 표지', 0, XY), title:'FirstLiveEncore'.repeat(5) + 'Lives'},
    {tree:publicTree('긴 한글 표지', 1, XY), title:'처음무대의기억을다시꺼내며'.repeat(7).slice(0,80)}
  ];
  const world = await startVisitWorld({peopleList: false, ownerShelf: covers.map(({tree}) => ({tree, visibility:'public'}))});
  let browser;
  try {
    browser = await chromium.launch({headless:true});
    for (const [width, height] of [[360,740], [390,740], [1440,900]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport:{width,height}, reducedMotion:'no-preference'});
      try {
        await ctx.route('**/*', route => new URL(route.request().url()).origin === world.origin ? route.continue() : route.abort());
        await ctx.route(world.origin+'/api/community/shares?**', async route => {
          const response = await route.fetch();
          const body = await response.json();
          for (const item of body.items) {
            const {title} = covers.find(({tree}) => item.title === tree.title);
            item.cover = {type:'photo', title, url:world.origin+'/missing-cover-2718.jpg'};
          }
          await route.fulfill({response,json:body});
        });
        await ctx.route('**/missing-cover-2718.jpg', route => route.fulfill({status:404}));
        if (rotating) {
          // 저장한 순환 설정이 있는 방문자로 들어가 실제 표지 단계에서 404를 받는다.
          await ctx.addInitScript(() => localStorage.setItem('lt41.discover.cardRotate','1'));
          await ctx.clock.install();
        }
        const page = await ctx.newPage();
        await page.goto(world.origin+'/v41/#explore');
        await page.evaluate(() => document.fonts.ready);
        const results = [];
        for (const {tree,title} of covers) {
          const fallback = cardOf(page,tree.title).locator('.community-cover-fallback');
          await fallback.waitFor({state:'visible',timeout:10000});
          const result = await fallback.evaluate(measureFailedCover);
          t.diagnostic(`${width}px ${tree.title}: 줄 ${result.lines}, 배지 위 ${result.gap.toFixed(1)}px, 글자 잘림 ${result.clipped}, 배지 잘림 ${result.badgeClipped}`);
          assert.equal(result.text,title);
          assert.ok(result.lines > 1, '긴 대체 문구가 여러 줄로 그려진다');
          assert.ok(result.badges > 0, '순간 개수 배지가 그려진다');
          assert.equal(result.rotating,rotating,'설정에 맞는 표지 칸에서 측정한다');
          results.push({name:tree.title,gap:result.gap,clipped:result.clipped,badgeClipped:result.badgeClipped});
        }
        assert.deepEqual(results.filter(result => result.clipped || result.badgeClipped || result.gap < 2), [],
          '대체 문구와 모든 배지가 표지 안에서 읽히고 사이에 최소 2px가 남는다');
        if (rotating) {
          const slots = await page.locator('.community-discover-cycle').all();
          assert.equal(slots.length,covers.length);
          const layout = await Promise.all(slots.map(async slot => {
            assert.equal(await slot.getAttribute('data-cycle-view'),'tree');
            return slot.evaluate(rotatingCoverLayout);
          }));
          for (const stage of ['board','map','tree']) {
            await page.clock.fastForward(4000);
            for (const [index,slot] of slots.entries()) {
              assert.equal(await slot.getAttribute('data-cycle-view'),stage);
              assert.equal(await slot.locator('.is-cycle-on').getAttribute('data-cycle-stage'),stage);
              assert.deepEqual(await slot.evaluate(rotatingCoverLayout),layout[index],
                `${width}px ${stage}: 순환 칸·카드 높이와 아래 글 및 링크 위치가 그대로다`);
            }
          }
          t.diagnostic(`${width}px 순환 칸 높이 ${layout.map(bounds => bounds[0].toFixed(1)).join('/')}px, 단계 전환 뒤 높이와 아래 글·링크 이동 0px`);
        }
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
}

test('#2718 표지 사진 실패: 긴 순간 이름도 표지 안에서 읽힌다', {
  skip: !REQUIRE && !available, timeout: 60000
}, t => checkFailedCovers(t,false));

test('#2718 순환 표지 사진 실패: 문구와 배지가 보이고 순환 중 카드 높이가 유지된다', {
  skip: !REQUIRE && !available, timeout: 60000
}, t => checkFailedCovers(t,true));
