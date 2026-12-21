import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { flightTree, forkOrder, forkTree, openFlightMap, revealFlyButton, serveFlightMap, sixtyTree, videoId } from './helpers/map-flight-fixture.mjs';
import { neededRatio, scanText } from './helpers/contrast-scan.mjs';

const REQUIRE = process.env.LT_MAP_FLY_REQUIRE === '1';
const noBrowser = !REQUIRE && !chromium.executablePath();
const pose = page => page.evaluate(() => {
  const { scale, tx, ty } = window.__lt.state;
  return { scale, tx, ty };
});

async function assertScene(page, id, title, baseline) {
  await page.locator('#mapFlight[data-phase="scene"]').waitFor();
  assert.equal(await page.locator('#mapFlyTitle').textContent(), title);
  const geometry = await page.evaluate(id => {
    const map = window.__lt;
    const panel = document.querySelector('#mapFlight');
    const bounds = map.box();
    const rightDock = panel.classList.contains('map-flight-side');
    const right = rightDock ? panel.getBoundingClientRect().left - 16 : bounds.x + bounds.w;
    const bottom = bounds.y + bounds.h - (rightDock ? 0 : Math.min(172, bounds.h / 2));
    const target = { x: (bounds.x + right) / 2, y: (bounds.y + bottom) / 2 };
    // 아래 판에서는 도착 원이 위 안내 줄(알약) 아래에서 시작한다 — 중심이 그 아래로 밀려도 같은 자리로 본다.
    if (!rightDock) {
      const heroBottom = document.querySelector('.hero p')?.getBoundingClientRect().bottom;
      const dotTr = map.dots().find(d => d.id === id)?.tr || 0;
      if (heroBottom) target.y = Math.max(target.y, heroBottom + 8 + dotTr);
    }
    const ratio = Math.max(0, ...map.dots().map(dot => dot.tr || 0)) * 2 / window.innerWidth;
    return { dot: map.dots().find(dot => dot.id === id), target, scale: map.state.scale, ratio };
  }, id);
  assert.ok(geometry.dot, id + ' 순간이 그려진다');
  assert.ok(Math.abs(geometry.dot.x - geometry.target.x) <= 2, id + ' 가로 도착 오차 2px 이내');
  assert.ok(Math.abs(geometry.dot.y - geometry.target.y) <= 2, id + ' 세로 도착 오차 2px 이내');
  const want = page.viewportSize().width <= 600 ? 0.7 : 0.4;
  assert.ok(Math.abs(geometry.ratio / want - 1) <= 0.03, '도착 썸네일이 화면 폭의 ' + want * 100 + '% (오차 3% 이내), 실제 ' + (geometry.ratio * 100).toFixed(1) + '%');
}

async function assertNoMediaOverlap(page, selector, overlaySelectors) {
  const overlaps = await page.evaluate(({ selector, overlaySelectors }) => {
    const media = document.querySelector(selector);
    const image = media.getBoundingClientRect();
    return [...document.querySelectorAll(overlaySelectors)].filter(el => {
      const box = el.getBoundingClientRect();
      return box.width && box.height && box.right > image.left && box.left < image.right &&
        box.bottom > image.top && box.top < image.bottom;
    }).map(el => el.id || el.className);
  }, { selector, overlaySelectors });
  assert.deepEqual(overlaps, [], selector + ' 위에 겹친 글과 단추 0개');
}

async function assertFit(page, baseline) {
  await page.locator('#mapFlight').waitFor({ state: 'hidden' });
  const fit = await pose(page);
  assert.ok(Math.abs(fit.tx - baseline.tx) <= 2 && Math.abs(fit.ty - baseline.ty) <= 2, '전체 맞춤 위치로 복귀');
  assert.ok(Math.abs(fit.scale / baseline.scale - 1) <= 0.02, '전체 맞춤 배율로 복귀');
}

test('#2290 날아가며 보기: 연결 순서와 카메라, 조작, 영상, 움직임 줄이기와 도구 줄', {
  skip: noBrowser, timeout: 90000
}, async () => {
  const server = await serveFlightMap(process.env.LT_MAP_FLY_ROOT);
  try {
    const browser = await chromium.launch({ headless: true });
    try {
      const desktop = await openFlightMap(browser, server);
      try {
        const { page, requests } = desktop;
        const fit = await pose(page);
        const launch = await revealFlyButton(page);
        assert.equal(await launch.count(), 1, '지도 도구 줄에 날아가며 보기 단추가 있다');
        assert.match(await launch.textContent(), /✦\s*날아가며 보기/);
        const rowTap = await launch.evaluate(el => {
          const box = el.getBoundingClientRect();
          const upper = Math.max(0, -(parseFloat(getComputedStyle(el, '::before').top) || 0));
          const x = box.left + box.width / 2;
          return box.width >= 44 && box.height + upper >= 44 &&
            el.contains(document.elementFromPoint(x, box.top - 7));
        });
        assert.equal(rowTap, true, '넓은 도구 줄에서도 시작 단추 누름 영역이 44×44 이상');
        await launch.click();
        assert.equal(await page.locator('#mapFlight').getAttribute('data-phase'), 'moving');
        await assertScene(page, 'm1', '첫 공연의 불빛', fit);
        await page.locator('#mapFlyThumb img').waitFor();
        const naturalWidth = await page.locator('#mapFlyThumb img').evaluate(async img => {
          await img.decode().catch(() => {});
          return img.naturalWidth;
        });
        assert.ok(naturalWidth > 0, '도착 원 안 썸네일이 실제로 그려짐');
        assert.match(await page.locator('#mapFlyNote').textContent(), /첫 소절/);
        assert.equal(await page.locator('#mapFlyPrevious').isDisabled(), true, '첫 순간에 이전 없음');
        assert.equal(await page.locator('video, iframe').count(), 0, '지도 날아가며 보기에서 재생기 0개');
        assert.equal(requests.length, 0, '순간 보기 전 영상 요청 0건');
        await assertNoMediaOverlap(page, '#mapFlyThumb img', '#mapFlight h2, #mapFlight p, #mapFlyStep, #mapFlight button');
        const deckOverlap = await page.evaluate(() => {
          const deck = document.querySelector('.lt1359-info');
          const panel = document.querySelector('#mapFlight');
          if (!deck || !panel) return -1;
          const style = getComputedStyle(deck);
          if (style.visibility === 'hidden' || style.display === 'none') return 0;
          const d = deck.getBoundingClientRect();
          const p = panel.getBoundingClientRect();
          const w = Math.max(0, Math.min(d.right, p.right) - Math.max(d.left, p.left));
          const h = Math.max(0, Math.min(d.bottom, p.bottom) - Math.max(d.top, p.top));
          return w * h;
        });
        assert.equal(deckOverlap, 0, '날아가는 동안 한눈에 판과 비행 판 겹침 0');

        await page.locator('#mapFlyPause').click();
        await page.waitForTimeout(5200);
        assert.equal(await page.locator('#mapFlyPause').textContent(), '계속');
        await assertScene(page, 'm1', '첫 공연의 불빛', fit);
        await page.locator('#mapFlyNext').click();
        await page.waitForFunction(() => {
          const flight = window.__lt.state.flight;
          return flight?.leg?.edge && flight.leg.elapsed > 200;
        });
        const distance = await page.evaluate(() => {
          const map = window.__lt;
          const focus = map.state.flight.focus;
          return Math.min(...map.edgeSegments().map(({ a, b }) => {
            const dx = b.x - a.x, dy = b.y - a.y;
            const t = Math.max(0, Math.min(1, ((focus.x - a.x) * dx + (focus.y - a.y) * dy) / (dx * dx + dy * dy)));
            return Math.hypot(focus.x - a.x - t * dx, focus.y - a.y - t * dy);
          }));
        });
        assert.ok(distance <= 2, '카메라가 화면에 그려진 연결선 위를 지난다');
        await assertScene(page, 'm2', '곡이 끝나고 나눈 인사', fit);
        await page.locator('#mapFlyNext').click();
        const straight = await page.evaluate(async () => {
          const state = window.__lt.state;
          const leg = state.flight.leg;
          await new Promise(resolve => requestAnimationFrame(resolve));
          const { focus } = state.flight;
          const x = (focus.x - state.tx) / state.scale;
          const y = (focus.y - state.ty) / state.scale;
          const dx = leg.to.x - leg.from.x;
          const dy = leg.to.y - leg.from.y;
          return Math.abs((x - leg.from.x) * dy - (y - leg.from.y) * dx) / Math.hypot(dx, dy);
        });
        assert.ok(straight <= 2, '이어진 선이 없으면 직선 이동');
        await assertScene(page, 'm3', '다시 만난 날', fit);
        await page.keyboard.press('ArrowLeft');
        await assertScene(page, 'm2', '곡이 끝나고 나눈 인사', fit);
        await page.keyboard.press('ArrowLeft');
        await assertScene(page, 'm1', '첫 공연의 불빛', fit);
        await page.locator('#mapFlyOpen').click();
        await page.locator('#ltViewer.open iframe').waitFor();
        assert.equal(requests.length, 1, '기존 순간 보기 창에서만 재생기를 연다');
        assert.equal(requests[0].pathname, '/embed/' + videoId);
        assert.equal(requests[0].searchParams.get('autoplay'), '0', '순간 보기 창에서도 자동 재생을 끈다');
        await assertNoMediaOverlap(page, '#viewerMedia iframe', '#ltViewer h2, #ltViewer button, #vMeta');
        await page.keyboard.press('Escape');
        await page.locator('#ltViewer').waitFor({ state: 'hidden' });
        assert.equal(await page.locator('#mapFlight').isVisible(), true, '순간 보기 창만 닫힌다');
        await page.keyboard.press('Escape');
        await assertFit(page, fit);
        assert.equal(await launch.evaluate(el => document.activeElement === el), true, '시작 단추로 초점 복귀');
        const deckBack = await page.evaluate(() => {
          const deck = document.querySelector('.lt1359-info');
          if (!deck) return false;
          const style = getComputedStyle(deck);
          const rect = deck.getBoundingClientRect();
          return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 0 && rect.height > 0;
        });
        assert.equal(deckBack, true, '끝나면 한눈에 판이 다시 보인다');
        assert.deepEqual(desktop.errors, []);
      } finally {
        await desktop.context.close();
      }

      const mobile = await openFlightMap(browser, server, {
        width: 390, theme: 'garden', reducedMotion: 'reduce', tree: flightTree({ linked: false })
      });
      try {
        const { page } = mobile;
        const fit = await pose(page);
        const launch = await revealFlyButton(page);
        const immediate = locator => locator.evaluate(el => {
          el.click();
          const map = window.__lt;
          const ratio = Math.max(0, ...map.dots().map(dot => dot.tr || 0)) * 2 / window.innerWidth;
          return { phase: document.querySelector('#mapFlight').dataset.phase, ratio };
        });
        const now = await immediate(launch);
        assert.equal(now.phase, 'scene', '움직임 줄이기는 시작 즉시 장면');
        assert.ok(Math.abs(now.ratio / 0.7 - 1) <= 0.03, '움직임 줄이기도 도착 썸네일 70%');
        await assertScene(page, 'm2', '곡이 끝나고 나눈 인사', fit);
        const clearance = await page.evaluate(() => {
          const lt = window.__lt;
          const panel = document.querySelector('#mapFlight').getBoundingClientRect();
          const dots = lt.dots();
          const top = dots.reduce((a, b) => ((b.tr || 0) > (a.tr || 0) ? b : a), dots[0]);
          const lineBottom = Math.max(...lt.edgeSegments().flatMap(s => [s.a.y, s.b.y]));
          const heroBottom = document.querySelector('.hero p')?.getBoundingClientRect().bottom;
          return { panelTop: panel.top, panelBottom: panel.bottom, thumbBottom: top.y + top.tr, thumbTop: top.y - top.tr,
            heroBottom, lineBottom, twoThirds: (window.innerHeight * 2) / 3, vh: window.innerHeight };
        });
        assert.ok(clearance.panelTop >= clearance.twoThirds, '390 판이 화면 아래 1/3 안에 든다');
        assert.ok(clearance.panelBottom <= clearance.vh, '390 판이 화면 안에 든다');
        assert.ok(clearance.thumbTop >= clearance.heroBottom + 7.5, '390 도착 원이 안내 줄 아래에서 시작한다 (원 윗부분 ' + clearance.thumbTop.toFixed(1) + ' ≥ 안내 줄 아래 ' + clearance.heroBottom.toFixed(1) + ' + 8)');
        const labelClear = await page.evaluate(() => {
          const lt = window.__lt;
          const dots = lt.dots();
          const dot = dots.reduce((a, b) => ((b.tr || 0) > (a.tr || 0) ? b : a), dots[0]);
          const label = lt.labels().find(l => l.id === dot.id);
          if (!label?.rect) return { found: false };
          const { l, t, r, b } = label.rect;
          const overlapW = Math.max(0, Math.min(r, dot.x + dot.tr) - Math.max(l, dot.x - dot.tr));
          const overlapH = Math.max(0, Math.min(b, dot.y + dot.tr) - Math.max(t, dot.y - dot.tr));
          return { found: true, overlap: overlapW * overlapH, rect: label.rect, circle: { x: dot.x, y: dot.y, tr: dot.tr } };
        });
        assert.ok(labelClear.found, '390 도착 순간 이름표가 있다');
        assert.equal(labelClear.overlap, 0, '390 이름표 상자가 도착 원과 겹치지 않는다 ' + JSON.stringify(labelClear));
        assert.ok(clearance.thumbBottom <= clearance.panelTop, '390 판이 도착 썸네일을 가리지 않는다');
        assert.ok(clearance.lineBottom <= clearance.panelTop, '390 판이 이어진 선을 가리지 않는다');
        const next = await immediate(page.locator('#mapFlyNext'));
        assert.equal(next.phase, 'scene');
        assert.ok(Math.abs(next.ratio / 0.7 - 1) <= 0.03, '다음 순간도 도착 썸네일 70%');
        await assertScene(page, 'm3', '다시 만난 날', fit);
        await page.locator('#mapFlyPrevious').click();
        await assertScene(page, 'm2', '곡이 끝나고 나눈 인사', fit);
        await page.locator('#mapFlyNext').click();
        await page.locator('#mapFlyNext').click();
        await assertScene(page, 'm1', '첫 공연의 불빛', fit);
        await assertFit(page, fit);
        assert.equal(await page.locator('.lt-toolbar-more').evaluate(el => document.activeElement === el), true, '접힌 단추는 더 보기로 초점 복귀');
        assert.deepEqual(mobile.errors, []);
      } finally {
        await mobile.context.close();
      }

      const landscape = await openFlightMap(browser, server, { width: 844, height: 390, hasTouch: true });
      try {
        const { page } = landscape;
        const targets = await page.evaluate(() => (
          ['viewNet', 'viewConc', 'viewGraph', 'overviewBtn', 'netBgBtn', 'mapPlayBtn'].map(id => {
            const el = document.getElementById(id);
            const { left, top, right, bottom, width, height } = el.getBoundingClientRect();
            const after = getComputedStyle(el, '::after');
            const extensionTop = Math.max(0, -(parseFloat(after.top) || 0));
            const extensionBottom = Math.max(0, -(parseFloat(after.bottom) || 0));
            const x = (left + right) / 2;
            return {
              id, left, top: top - extensionTop, right, bottom: bottom + extensionBottom, width,
              height: height > 0 ? height + extensionTop + extensionBottom : 0,
              hits: [top - 2, (top + bottom) / 2, bottom + 2]
                .every(y => el.contains(document.elementFromPoint(x, y)))
            };
          })
        ));
        assert.equal(targets.filter(b => b.height > 0).length, 6, '844×390 기존 조작 여섯 개 보임');
        for (const b of targets) {
          assert.ok(b.width >= 44 && b.height >= 44 && b.hits, b.id + ' 누름 영역 44×44 이상');
        }
        const overlap = (a, b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
        assert.equal(targets.flatMap((a, i) => targets.slice(i + 1).filter(b => overlap(a, b))).length, 0, '844×390 기존 조작 겹침 0');
        const launch = await revealFlyButton(page);
        assert.equal(await launch.isVisible(), true);
        const entry = await launch.boundingBox();
        assert.ok(entry.width >= 44 && entry.height >= 44, '시작 단추 누름 영역 44×44 이상');
        await launch.click();
        await page.locator('#mapFlyEnd').click();
        await page.locator('#mapFlight').waitFor({ state: 'hidden' });
        assert.deepEqual(landscape.errors, []);
      } finally {
        await landscape.context.close();
      }
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
});

// ---- #2240 날아가며 보기: 갈림길 순서·조작·맞춤 복귀·움직임 줄이기·누름 영역·대비 (1440·390 × 밤·정원) ----
const MATRIX = [[1440, 'night'], [1440, 'garden'], [390, 'night'], [390, 'garden']];
const fork = Object.fromEntries(forkTree().moments.map(m => [m.id, m]));
const dotsOf = page => page.evaluate(() => Object.fromEntries(window.__lt.dots().map(d => [d.id, { x: d.x, y: d.y }])));
const phaseOf = page => page.locator('#mapFlight').getAttribute('data-phase');
const toScene = (page, id) => page.waitForFunction(title =>
  document.querySelector('#mapFlight')?.dataset.phase === 'scene' && document.querySelector('#mapFlyTitle')?.textContent === title,
fork[id].title, { timeout: 8000 });
const tapSize = locator => locator.evaluate(el => {
  const box = el.getBoundingClientRect();
  const extra = side => Math.max(0, -(parseFloat(getComputedStyle(el, '::after')[side]) || 0));
  return { w: box.width, h: box.height + extra('top') + extra('bottom') };
});
const dateRe = iso => { const [y, m, d] = iso.split('-').map(Number); return new RegExp(y + '\\D+0?' + m + '\\D+0?' + d); };
function assertSameDots(before, after, label) {
  assert.deepEqual(Object.keys(after).sort(), Object.keys(before).sort(), label + ' 같은 점들');
  for (const [id, p] of Object.entries(before)) {
    assert.ok(Math.abs(after[id].x - p.x) <= 1 && Math.abs(after[id].y - p.y) <= 1,
      label + ' ' + id + ' 맞춤 자리 ±1px (전 ' + p.x.toFixed(1) + ',' + p.y.toFixed(1) + ' → 후 ' + after[id].x.toFixed(1) + ',' + after[id].y.toFixed(1) + ')');
  }
}
const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

test('#2240 날아가며 보기: 첫 순간에서 시작해 갈림길을 이어짐 순서로 돈다 — 날짜·조작·스페이스·맞춤 복귀·누름 영역·대비 (1440·390 × 밤·정원)', {
  skip: noBrowser, timeout: 240000
}, async () => {
  const server = await serveFlightMap(process.env.LT_MAP_FLY_ROOT);
  try {
    const browser = await chromium.launch({ headless: true });
    try {
      for (const [width, theme] of MATRIX) {
        const label = width + ' ' + theme;
        const run = await openFlightMap(browser, server, { width, theme, tree: forkTree() });
        try {
          const { page, requests } = run;
          const fit = await dotsOf(page);
          const launch = await revealFlyButton(page);
          assert.equal(await launch.count(), 1, label + ' 도구 줄에 날아가며 보기 단추 하나');
          assert.match(await launch.textContent(), /날아가며 보기/);
          assert.equal(await page.locator('#mapPlayBtn').count(), 1, label + ' 기존 이어 보기 단추는 그대로');
          const entry = await tapSize(launch);
          assert.ok(entry.w >= 44 && entry.h >= 44, label + ' 시작 단추 누름 영역 44×44 이상 ' + JSON.stringify(entry));

          // 시작: 뿌리(첫 순간)로 날아가 카드 제목과 날짜가 보인다. 이동 시간은 한 곳의 상수에서 온다.
          await launch.evaluate(el => el.click());
          const timing = await page.evaluate(() => ({
            duration: window.__lt.state.flight.leg.duration, moveMs: LT56_FLIGHT_TIMING.moveMs, frozen: Object.isFrozen(LT56_FLIGHT_TIMING)
          }));
          assert.equal(timing.duration, timing.moveMs, label + ' 이동 시간은 상수 한 곳(moveMs)에서 온다');
          assert.ok(timing.frozen, label + ' 시간 상수는 고정');
          await toScene(page, 'm1');
          assert.equal(await page.evaluate(() => window.__lt.state.flight.wait), await page.evaluate(() => LT56_FLIGHT_TIMING.dwellMs), label + ' 머무는 시간은 상수 한 곳(dwellMs)에서 온다');
          assert.equal(await page.locator('#mapFlyStep').textContent(), '1 / 6');
          assert.equal(await page.locator('#mapFlyDate').isVisible(), true, label + ' 카드에 날짜가 보인다');
          assert.match(await page.locator('#mapFlyDate').textContent(), dateRe(fork.m1.date));
          assert.equal(await page.locator('#mapFlyDate').getAttribute('datetime'), fork.m1.date);

          // 영상 위에 아무것도 없고, 흐림 효과가 없다.
          assert.equal(await page.locator('video, iframe').count(), 0, label + ' 재생기 0개');
          assert.equal(requests.length, 0, label + ' 영상 요청 0건');
          await assertNoMediaOverlap(page, '#mapFlyThumb img', '#mapFlight h2, #mapFlight time, #mapFlight p, #mapFlyStep, #mapFlight button');
          const blurred = await page.evaluate(() => [...document.querySelectorAll('#mapFlight, #mapFlight *')].filter(el => {
            const style = getComputedStyle(el);
            return (style.filter && style.filter !== 'none') || (style.backdropFilter && style.backdropFilter !== 'none');
          }).map(el => el.id || el.tagName));
          assert.deepEqual(blurred, [], label + ' 흐림 효과 없음');

          // 스페이스: 멈춤·계속. 초점이 어느 단추에 있어도 그 단추가 눌리지 않고 한 번만 바뀐다.
          assert.equal(await page.locator('#mapFlyPause').evaluate(el => document.activeElement === el), true, label + ' 시작하면 멈춤 단추에 초점');
          await page.keyboard.press('Space');
          assert.equal(await page.locator('#mapFlyPause').textContent(), '계속', label + ' 스페이스로 멈춤(한 번만 바뀜)');
          await page.locator('#mapFlyNext').focus();
          await page.keyboard.press('Space');
          assert.equal(await page.locator('#mapFlyPause').textContent(), '멈춤', label + ' 스페이스로 계속');
          await page.keyboard.press('Space');
          assert.equal(await page.locator('#mapFlyPause').textContent(), '계속');
          assert.equal(await page.locator('#mapFlyTitle').textContent(), fork.m1.title, label + ' 다음 단추에 초점이 있어도 스페이스는 넘기지 않는다');
          assert.equal(await phaseOf(page), 'scene');

          // 누름 영역 44px와 대비 4.5:1·글자 12px (멈춘 장면에서 실제로 그려진 모습으로 잰다).
          for (const id of ['mapFlyPrevious', 'mapFlyNext', 'mapFlyPause', 'mapFlyEnd', 'mapFlyOpen']) {
            const size = await tapSize(page.locator('#' + id));
            assert.ok(size.w >= 44 && size.h >= 44, label + ' #' + id + ' 누름 영역 44×44 이상 ' + JSON.stringify(size));
          }
          // (꺼진 단추는 대비 기준 밖이다. 첫 순간의 '이전'은 꺼져 있어, 단추가 모두 켜진 가운데 장면에서 한 번 더 잰다.)
          const assertReadable = async (need, where) => {
            const rows = await scanText(page, { selectors: ['#mapFlight h2', '#mapFlight time', '#mapFlight p', '#mapFlyStep', '#mapFlight button:enabled'] });
            assert.ok(rows.some(row => row.sel.startsWith('time')), label + ' ' + where + ' 날짜 글자도 잰다');
            assert.ok(rows.length >= need, label + ' ' + where + ' 장면 글자 ' + need + '줄 이상 ' + rows.length);
            for (const row of rows) {
              assert.equal(row.covered, false, label + ' ' + where + ' ' + row.sel + ' 가려지지 않음');
              assert.ok(row.fs >= 12, label + ' ' + where + ' ' + row.sel + ' 글자 12px 이상 ' + row.fs);
              assert.ok(row.ratio >= neededRatio(row), label + ' ' + where + ' ' + row.sel + ' 대비 ' + row.ratio + ' (' + row.fg + ' / ' + row.bg + ')');
            }
          };
          await assertReadable(8, '첫 장면');

          // 다음(→·단추), 이전(←·단추): 이어짐 순서 m1 → m3 → m5 → m6 → m2 → m4. 갈림길은 날짜가 빠른 가지부터, 끝에 닿으면 다음 가지.
          await page.keyboard.press('ArrowRight');
          await toScene(page, forkOrder[1]);
          await page.locator('#mapFlyNext').click();
          await toScene(page, forkOrder[2]);
          await page.keyboard.press('ArrowRight');
          await toScene(page, forkOrder[3]);
          await page.locator('#mapFlyNext').click();
          await toScene(page, forkOrder[4]);
          assert.match(await page.locator('#mapFlyDate').textContent(), dateRe(fork[forkOrder[4]].date), label + ' 도착한 순간의 날짜');
          assert.equal(await page.locator('#mapFlyStep').textContent(), '5 / 6');
          assert.equal(await page.locator('#mapFlyPause').textContent(), '계속', label + ' 멈춘 채로도 직접 넘긴 장면에 간다');
          await page.keyboard.press('ArrowLeft');
          await toScene(page, forkOrder[3]);
          await page.locator('#mapFlyPrevious').click();
          await toScene(page, forkOrder[2]);
          await page.keyboard.press('ArrowRight');
          await toScene(page, forkOrder[3]);
          assert.equal(await page.locator('#mapFlight button:disabled').count(), 0, label + ' 가운데 장면은 단추가 모두 켜져 있다');
          await assertReadable(9, '가운데 장면');

          // Esc: 맞춤 자리로 돌아온다(±1px). 초점은 시작 단추(접힌 단추는 더 보기)로.
          await page.keyboard.press('Escape');
          await page.locator('#mapFlight').waitFor({ state: 'hidden', timeout: 5000 });
          await settle(page);
          assertSameDots(fit, await dotsOf(page), label + ' Esc 뒤');
          assert.equal(await page.evaluate(() => {
            const active = document.activeElement;
            return active === document.querySelector('#mapFlyBtn') || active === document.querySelector('.lt-toolbar-more');
          }), true, label + ' 초점 복귀');
          assert.deepEqual(run.errors, []);
        } finally {
          await run.context.close();
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
});

test('#2240 날아가며 보기: 움직임 줄이기가 켜져 있으면 애니메이션 없이 바로 넘어가고, 끝까지 가면 맞춤 자리로 돌아온다 (1440·390 × 밤·정원)', {
  skip: noBrowser, timeout: 180000
}, async () => {
  const server = await serveFlightMap(process.env.LT_MAP_FLY_ROOT);
  try {
    const browser = await chromium.launch({ headless: true });
    try {
      for (const [width, theme] of MATRIX) {
        const label = width + ' ' + theme + ' 움직임 줄이기';
        const run = await openFlightMap(browser, server, { width, theme, tree: forkTree(), reducedMotion: 'reduce' });
        try {
          const { page } = run;
          const fit = await dotsOf(page);
          const launch = await revealFlyButton(page);
          const now = await launch.evaluate(el => {
            el.click();
            return { phase: document.querySelector('#mapFlight').dataset.phase, moving: !!window.__lt.state.flight.leg, title: document.querySelector('#mapFlyTitle').textContent };
          });
          assert.equal(now.phase, 'scene', label + ' 시작하면 바로 첫 장면');
          assert.equal(now.moving, false, label + ' 이동 애니메이션 없음');
          assert.equal(now.title, fork.m1.title);
          for (const id of forkOrder.slice(1)) {
            await page.keyboard.press('ArrowRight');
            const after = await page.evaluate(() => ({
              phase: document.querySelector('#mapFlight').dataset.phase, moving: !!window.__lt.state.flight.leg,
              title: document.querySelector('#mapFlyTitle').textContent
            }));
            assert.deepEqual(after, { phase: 'scene', moving: false, title: fork[id].title }, label + ' ' + id + '로 바로 넘어감');
          }
          await page.keyboard.press('ArrowRight');
          await page.locator('#mapFlight').waitFor({ state: 'hidden', timeout: 3000 });
          await settle(page);
          assertSameDots(fit, await dotsOf(page), label + ' 끝까지 간 뒤');
          assert.deepEqual(run.errors, []);
        } finally {
          await run.context.close();
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
});

test('#2240 날아가며 보기: 60순간에서 시작과 이동 한 번이 100ms 넘게 화면을 막지 않는다', { skip: noBrowser, timeout: 120000 }, async () => {
  const server = await serveFlightMap(process.env.LT_MAP_FLY_ROOT);
  try {
    const browser = await chromium.launch({ headless: true });
    try {
      for (const [width, theme] of [[1440, 'night'], [390, 'garden']]) {
        const label = width + ' ' + theme + ' 60순간';
        const run = await openFlightMap(browser, server, { width, theme, tree: sixtyTree() });
        try {
          const { page } = run;
          await page.evaluate(() => {
            window.__blocked = [];
            new PerformanceObserver(list => { for (const entry of list.getEntries()) window.__blocked.push(entry.duration); }).observe({ type: 'longtask' });
          });
          const click = locator => locator.evaluate(el => { const t = performance.now(); el.click(); return performance.now() - t; });
          const handler = [await click(await revealFlyButton(page))];
          for (let i = 0; i < 6; i += 1) {
            await page.waitForFunction(() => document.querySelector('#mapFlight')?.dataset.phase === 'scene', null, { timeout: 8000 });
            handler.push(await click(page.locator('#mapFlyNext')));
          }
          await page.waitForFunction(() => document.querySelector('#mapFlight')?.dataset.phase === 'scene', null, { timeout: 8000 });
          const blocked = await page.evaluate(() => window.__blocked);
          assert.ok(Math.max(...handler) < 100, label + ' 시작·다음 누름 처리 최대 ' + Math.max(...handler).toFixed(1) + 'ms');
          assert.deepEqual(blocked.filter(ms => ms >= 100), [], label + ' 100ms 넘게 막힌 작업 0 (' + blocked.length + '개 중)');
          assert.deepEqual(run.errors, []);
        } finally {
          await run.context.close();
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
});

// ---- #2240 2단계: 줌아웃→줌인 곡선·이동 시간·금색 길·연결 이유·보기별 순서·390 좌우 밀기 ----
const REASON = '같은 무대에서 이어진 날';
function reasonFork() {
  const tree = forkTree();
  tree.edges = tree.edges.map(e => (e.from === 'm1' && e.to === 'm3' ? { ...e, reason: REASON } : e));
  return tree;
}
const trailOf = page => page.evaluate(() => ({
  kept: [...window.__lt.state.flightTrail],
  drawn: window.__lt.flightTrail().filter(t => t.from === 0 && t.to === 1).map(t => ({ id: t.id, color: t.color })),
  token: getComputedStyle(document.documentElement).getPropertyValue('--lt-map-flight-trail').trim().toLowerCase()
}));
// 다음으로 넘기고 도착할 때까지 매 그림마다 배율·연결 이유·켜지는 선을 적는다.
const recordLeg = (page, how) => page.evaluate(how => new Promise(resolve => {
  const lt = window.__lt;
  const clicked = performance.now();
  if (how === 'key') dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  else document.querySelector('#mapFlyNext').click();
  const leg = lt.state.flight.leg;
  const from = leg.from.scale;
  const rows = [];
  const frame = () => {
    const flight = lt.state.flight;
    const tip = document.querySelector('#mapFlyReason');
    rows.push({ scale: lt.state.scale, reason: tip.hidden ? '' : tip.textContent, lit: lt.flightTrail().some(t => t.to - t.from < 0.999) });
    if (flight && !flight.leg) {
      const node = flight.arrived;
      const dot = lt.dots().find(d => d.id === node.id);
      resolve({
        from, to: leg.to.scale, duration: leg.duration, wall: performance.now() - clicked, rows,
        center: { dx: dot.x - flight.focus.x, dy: dot.y - flight.focus.y },
        reasonAfter: !tip.hidden
      });
      return;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}), how);

test('#2240 2단계: 줌아웃→줌인 곡선(0.6배)·이동 시간·지나온 선 금색·연결 이유·Esc 뒤 금색 길 남음 (1440 밤·390 정원)', {
  skip: noBrowser, timeout: 120000
}, async () => {
  const server = await serveFlightMap(process.env.LT_MAP_FLY_ROOT);
  try {
    const browser = await chromium.launch({ headless: true });
    try {
      for (const [width, theme] of [[1440, 'night'], [390, 'garden']]) {
        const label = width + ' ' + theme;
        const run = await openFlightMap(browser, server, { width, theme, tree: reasonFork() });
        try {
          const { page } = run;
          const fit = await dotsOf(page);
          const launch = await revealFlyButton(page);
          await launch.evaluate(el => el.click());
          await toScene(page, 'm1');
          assert.deepEqual((await trailOf(page)).kept, [], label + ' 시작할 때 금색 길 없음');
          // 다음 3번: m1 → m3(연결 이유 있음) → m5(이어진 선) → m6(선 없음, 직선 이동).
          const legs = [];
          for (let i = 1; i <= 3; i++) {
            const leg = await recordLeg(page, i === 2 ? 'key' : 'button');
            await toScene(page, forkOrder[i]);
            legs.push(leg);
            assert.ok(Math.abs(leg.center.dx) <= 2 && Math.abs(leg.center.dy) <= 2, label + ' ' + forkOrder[i] + ' 화면 중심이 순간 위치 ' + JSON.stringify(leg.center));
            assert.ok(leg.duration >= 720 && leg.duration <= 900, label + ' 전환 시간 720~900ms, 실제 ' + leg.duration);
            assert.ok(leg.wall <= 900 + 150, label + ' 실제 걸린 시간 ' + Math.round(leg.wall) + 'ms');
            const low = Math.min(...leg.rows.map(r => r.scale)) / leg.from;
            // 기준: 중간 배율 ≤ 출발의 0.6배(±0.05). 도착 배율이 그보다 크면 한가운데에서 정확히 0.6배까지 멀어졌다가 다가간다.
            // (390에서 이어진 순간을 판 위에 두려고 도착 배율이 그보다 작아지면 도착 배율까지 곧장 멀어진다.)
            assert.ok(low <= 0.6 + 0.05, label + ' ' + forkOrder[i] + ' 가장 멀어진 배율이 출발의 0.6배 이하, 실제 ' + low.toFixed(3));
            if (leg.to / leg.from >= 0.6 + 0.05) assert.ok(Math.abs(low - 0.6) <= 0.05, label + ' ' + forkOrder[i] + ' 가장 멀어진 배율이 출발의 0.6배±0.05, 실제 ' + low.toFixed(3));
            assert.equal(leg.reasonAfter, false, label + ' 도착하면 연결 이유가 사라진다');
          }
          assert.ok(legs[0].rows.some(r => r.reason === REASON), label + ' 연결 이유가 이동 중간 선 위에 뜬다');
          assert.ok(legs[0].rows.some(r => !r.reason), label + ' 연결 이유는 잠깐만 뜬다');
          assert.ok(legs[1].rows.every(r => !r.reason), label + ' 이유 없는 선에는 아무것도 뜨지 않는다');
          assert.ok(legs[0].rows.some(r => r.lit) && legs[1].rows.some(r => r.lit), label + ' 지나는 선이 금색으로 켜진다');
          const trail = await trailOf(page);
          assert.equal(trail.kept.length, 2, label + ' 지나온 선 2개(m1→m3, m3→m5)가 금색, m5→m6은 선이 없다');
          // 화면 밖으로 나간 선은 그리지 않으니, 그려진 금색 선은 모두 지나온 선이어야 한다(전체는 Esc 뒤 맞춤 자리에서 본다).
          assert.ok(trail.drawn.length > 0 && trail.drawn.every(t => trail.kept.includes(t.id)), label + ' 지나온 선이 금색으로 그려진다 ' + JSON.stringify(trail));
          assert.ok(trail.drawn.every(t => t.color === trail.token), label + ' 금색 길 색은 토큰 --lt-map-flight-trail ' + JSON.stringify(trail));
          // Esc: 처음 배율로 돌아오고 본 곳까지 금색 길이 남는다.
          await page.keyboard.press('Escape');
          await page.locator('#mapFlight').waitFor({ state: 'hidden', timeout: 5000 });
          await settle(page);
          assertSameDots(fit, await dotsOf(page), label + ' Esc 뒤');
          const after = await trailOf(page);
          assert.equal(after.drawn.length, 2, label + ' 끝낸 뒤에도 금색 길 2개가 남는다');
          assert.equal(await page.locator('#mapFlyReason').isHidden(), true);
          // 다시 시작하면 지난 금색 길을 지우고 새로 그린다.
          await launch.evaluate(el => el.click());
          await toScene(page, 'm1');
          assert.equal((await trailOf(page)).drawn.length, 0, label + ' 다시 시작하면 지난 금색 길을 지운다');
          await page.keyboard.press('Escape');
          await page.locator('#mapFlight').waitFor({ state: 'hidden', timeout: 5000 });
          assert.deepEqual(run.errors, []);
        } finally {
          await run.context.close();
        }
      }
      // 움직임 줄이기: 이동 시간 0ms, 연결 이유를 띄우지 않고, 금색 길은 그대로 남는다.
      const still = await openFlightMap(browser, server, { width: 1440, theme: 'night', tree: reasonFork(), reducedMotion: 'reduce' });
      try {
        const { page } = still;
        const launch = await revealFlyButton(page);
        const jump = await launch.evaluate(el => {
          el.click();
          const t0 = performance.now();
          document.querySelector('#mapFlyNext').click();
          const lt = window.__lt;
          return { spent: performance.now() - t0, moving: !!lt.state.flight.leg, phase: document.querySelector('#mapFlight').dataset.phase,
            reason: !document.querySelector('#mapFlyReason').hidden, kept: lt.state.flightTrail.size };
        });
        assert.equal(jump.moving, false, '움직임 줄이기: 이동 애니메이션 0ms');
        assert.equal(jump.phase, 'scene');
        assert.equal(jump.reason, false, '움직임 줄이기: 연결 이유를 띄우지 않는다');
        assert.equal(jump.kept, 1, '움직임 줄이기도 지나온 선은 금색');
        assert.deepEqual(still.errors, []);
      } finally {
        await still.context.close();
      }
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
});

test('#2240 2단계: 보기마다 순서 — 이어진 길은 길 순서, 시간 순은 날짜, 묶음은 묶음마다 차례로', {
  skip: noBrowser, timeout: 90000
}, async () => {
  const server = await serveFlightMap(process.env.LT_MAP_FLY_ROOT);
  try {
    const browser = await chromium.launch({ headless: true });
    try {
      // flightTree: 길 순서 m1 → m2 → m3, 날짜 순서 m2(1일) → m3(2일) → m1(3일).
      const tagged = forkTree();
      const stage = new Set(['m1', 'm2', 'm4']);
      tagged.moments = tagged.moments.map(m => ({ ...m, keywords: [stage.has(m.id) ? '무대:첫 무대' : '노래:둘째 노래'] }));
      const cases = [
        { view: null, tree: flightTree(), want: ['m1', 'm2', 'm3'] },
        { view: 'viewGraph', tree: flightTree(), want: ['m2', 'm3', 'm1'] },
        { view: 'viewConc', tree: tagged, want: null }
      ];
      for (const { view, tree, want } of cases) {
        const run = await openFlightMap(browser, server, { tree });
        try {
          const { page } = run;
          if (view) {
            await page.evaluate(id => document.getElementById(id).click(), view);
            await settle(page);
          }
          const launch = await revealFlyButton(page);
          await launch.evaluate(el => el.click());
          const got = await page.evaluate(() => ({ order: window.__lt.state.flight.order, groups: window.__lt.placementGroups().map(g => g.ids) }));
          if (want) assert.deepEqual(got.order, want, (view || '이어진 길') + ' 순서');
          else {
            assert.equal(got.groups.length, 2, '묶음 두 개 ' + JSON.stringify(got.groups));
            // 묶음마다 차례로: 한 묶음의 순간을 다 본 뒤 다음 묶음. 묶음 안은 길 순서(m1 m3 m5 m6 m2 m4).
            const rank = new Map(forkOrder.map((id, i) => [id, i]));
            const expected = got.groups.flatMap(ids => [...ids].sort((a, b) => rank.get(a) - rank.get(b)));
            assert.deepEqual(got.order, expected, '묶음 순서');
            assert.notDeepEqual(got.order, forkOrder, '묶음 보기는 길 순서와 다르다');
          }
          await page.keyboard.press('Escape');
          assert.deepEqual(run.errors, []);
        } finally {
          await run.context.close();
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
});

test('#2240 2단계: 390에서 판이 도착 썸네일·이어진 선과 겹치지 않고, 좌우로 밀어 넘긴다', {
  skip: noBrowser, timeout: 90000
}, async () => {
  const server = await serveFlightMap(process.env.LT_MAP_FLY_ROOT);
  try {
    const browser = await chromium.launch({ headless: true });
    try {
      for (const theme of ['night', 'garden']) {
        const label = '390 ' + theme;
        const run = await openFlightMap(browser, server, { width: 390, theme, tree: forkTree(), hasTouch: true });
        try {
          const { page } = run;
          const launch = await revealFlyButton(page);
          await launch.evaluate(el => el.click());
          await toScene(page, 'm1');
          await page.locator('#mapFlyPause').click();
          const swipe = (selector, dx) => page.evaluate(({ selector, dx }) => {
            const target = document.querySelector(selector);
            const box = target.getBoundingClientRect();
            const x = box.left + box.width / 2, y = selector === '#stage' ? box.top + box.height * 0.3 : box.top + 8;
            const init = (cx, cy) => ({ pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: cy, bubbles: true, cancelable: true });
            target.dispatchEvent(new PointerEvent('pointerdown', init(x, y)));
            target.dispatchEvent(new PointerEvent('pointerup', init(x + dx, y + 6)));
          }, { selector, dx });
          const clear = async where => {
            const box = await page.evaluate(() => {
              const lt = window.__lt;
              const flight = lt.state.flight;
              const panel = document.querySelector('#mapFlight').getBoundingClientRect();
              const dot = lt.dots().find(d => d.id === flight.arrived.id);
              const hit = (l, t, r, b) => r > panel.left && l < panel.right && b > panel.top && t < panel.bottom;
              const lines = lt.edgeSegments().filter(({ ends }) => ends?.includes(flight.arrived.id)).filter(({ a, b }) => hit(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)));
              return {
                thumb: hit(dot.x - dot.tr, dot.y - dot.tr, dot.x + dot.tr, dot.y + dot.tr), lines: lines.length,
                inThird: panel.top >= innerHeight * 2 / 3 - 0.5 && panel.bottom <= innerHeight + 0.5, ratio: dot.tr * 2 / innerWidth
              };
            });
            assert.equal(box.thumb, false, label + ' ' + where + ' 판이 도착 썸네일과 겹침 0');
            assert.equal(box.lines, 0, label + ' ' + where + ' 판이 이어진 선과 겹침 0');
            assert.equal(box.inThird, true, label + ' ' + where + ' 판이 화면 아래 1/3 안');
            assert.ok(Math.abs(box.ratio / 0.7 - 1) <= 0.03, label + ' ' + where + ' 도착 썸네일 70%±3%, 실제 ' + (box.ratio * 100).toFixed(1) + '%');
          };
          await clear('첫 장면');
          await swipe('#stage', -140);
          await toScene(page, forkOrder[1]);
          await clear('왼쪽으로 민 뒤');
          await swipe('#mapFlight', -140);
          await toScene(page, forkOrder[2]);
          await swipe('#stage', 140);
          await toScene(page, forkOrder[1]);
          await swipe('#stage', 20);
          await page.waitForTimeout(300);
          assert.equal(await page.locator('#mapFlyTitle').textContent(), fork[forkOrder[1]].title, label + ' 짧게 밀면 넘기지 않는다');
          assert.equal(await page.locator('#mapFlight').isVisible(), true);
          await page.keyboard.press('Escape');
          await page.locator('#mapFlight').waitFor({ state: 'hidden', timeout: 5000 });
          assert.deepEqual(run.errors, []);
        } finally {
          await run.context.close();
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
});

// ---- #3016: 날아가며 보기 스타일 고르기(지도 날기·시간 줄)와 새 "시간 줄" 스타일 ----
// 날짜 순서(Jan 1 → Jan 2 → Jan 3)와 저장 순서(m1 → m2 → m3)가 다르고,
// 날짜 없는 순간 둘·숨긴 순간·비공개 마음 한마디가 섞인 나무.
const TIMELINE_ORDER = ['u1', 'u2', 'm2', 'm3', 'm1', 'p1'];
function timelineTree() {
  const tree = flightTree({ count: 3 });
  const extra = [
    { id: 'u1', title: '날짜 없는 첫 순간', date: '', emotion: '', note: '날짜 없는 메모', parentId: 'm1', url: 'https://www.youtube.com/watch?v=padiem00011' },
    { id: 'u2', title: '날짜 없는 둘째 순간', date: '', emotion: '', note: '', parentId: null, url: 'https://www.youtube.com/watch?v=padiem00012' },
    { id: 'h1', title: '숨긴 순간', date: '2025-01-01', emotion: '', note: '숨긴 글', hidden: true, parentId: 'm1', url: 'https://www.youtube.com/watch?v=padiem00013' },
    { id: 'p1', title: '비공개 글 순간', date: '2026-02-01', emotion: '', note: '비공개 마음', notePublic: false, parentId: 'm1', url: 'https://www.youtube.com/watch?v=padiem00014' }
  ];
  tree.moments.push(...extra);
  tree.edges = tree.moments.filter(m => m.parentId).map(m => ({ from: m.parentId, to: m.id, kind: 'parent' }));
  return tree;
}
async function pickTimeline(page) {
  const styleBtn = page.locator('#mapFlyStyleBtn');
  if (!(await styleBtn.isVisible())) await page.locator('.lt-toolbar-more').click();
  await styleBtn.click();
  await page.locator('#mapFlyStyleMenu').waitFor({ state: 'visible' });
  await page.locator('#mapFlyStyleMenu [data-fly-style="timeline"]').click();
  await page.locator('#mapTimeline').waitFor({ state: 'visible', timeout: 5000 });
  await page.waitForTimeout(120);
}
const auditTimeline = page => page.evaluate(() => {
  const tl = document.getElementById('mapTimeline'), items = [...document.querySelectorAll('#mapTlLine .map-tl-item')];
  const vis = el => !el.hidden && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden]');
  const rects = [...tl.querySelectorAll('button')].filter(vis).map(el => ({ el, r: el.getBoundingClientRect() }));
  const small = rects.filter(x => x.r.width < 43.5 || x.r.height < 43.5).map(x => (x.el.id || x.el.className) + ' ' + Math.round(x.r.width) + 'x' + Math.round(x.r.height));
  const overlaps = [];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    if (a.el.closest('.map-tl-item') && a.el.closest('.map-tl-item') === b.el.closest('.map-tl-item')) continue;
    const w = Math.max(0, Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)), h = Math.max(0, Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top));
    if (w * h > 1) overlaps.push((a.el.id || a.el.className) + ' / ' + (b.el.id || b.el.className));
  }
  const stage = document.getElementById('mapTlStage').getBoundingClientRect(), now = tl.querySelector('.map-tl-item.now'), nowCard = now?.querySelector('.map-tl-card')?.getBoundingClientRect();
  const part = sel => items.map(li => { const e = li.querySelector(sel); return { text: e.textContent, hidden: e.hidden }; });
  return {
    visible: !tl.hidden, order: items.map(li => li.dataset.id), years: part('.map-tl-year'), dates: part('.map-tl-date'), notes: part('.map-tl-note'),
    names: items.map(li => li.querySelector('.map-tl-name').textContent), nowIndex: items.indexOf(now),
    nowYear: { text: document.getElementById('mapTlYear').textContent, hidden: document.getElementById('mapTlYear').hidden },
    nowTitle: document.getElementById('mapTlTitle').textContent, small, overlaps,
    overflow: document.documentElement.scrollWidth - innerWidth, bad: /undefined|null|NaN/.test(tl.textContent || ''),
    centered: !!nowCard && Math.abs(nowCard.left + nowCard.width / 2 - (stage.left + stage.width / 2)) <= 2,
    transition: getComputedStyle(document.getElementById('mapTlLine')).transitionDuration
  };
});
test('#3016 시간 줄: 날짜 순 카드 줄·날짜 없음 처리·키/밀기/줄 전체/▶ 감상, 스타일 기억과 공개 트리 숨김(1280·390 × 밤·정원)', {
  skip: noBrowser, timeout: 180000
}, async () => {
  const server = await serveFlightMap(process.env.LT_MAP_FLY_ROOT);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, theme] of [[1280, 'night'], [1280, 'garden'], [390, 'night'], [390, 'garden']]) {
      const label = width + ' ' + theme;
      const run = await openFlightMap(browser, server, { width, theme, tree: timelineTree(), reducedMotion: 'reduce', hasTouch: width === 390 });
      try {
        const { page } = run;
        await revealFlyButton(page);
        await pickTimeline(page);
        const a = await auditTimeline(page);
        assert.equal(a.visible, true, label + ': 시간 줄 판이 뜬다');
        assert.deepEqual(a.order, TIMELINE_ORDER, label + ': 날짜 순, 날짜 없음·같은 날짜는 저장된 순서, 숨긴 순간은 빠진다');
        assert.deepEqual(a.years.slice(0, 2).map(y => [y.text, y.hidden]), [['', true], ['', true]], label + ': 날짜 없는 순간은 연도를 지어내지 않는다');
        assert.deepEqual(a.years.slice(2).map(y => y.text), ['2026', '2026', '2026', '2026'], label + ': 저장된 해를 크게 보여 준다');
        assert.deepEqual(a.dates.slice(0, 2).map(d => [d.text, d.hidden]), [['', true], ['', true]], label + ': 날짜 없는 순간은 날짜 글자를 비운다');
        assert.ok(a.dates.slice(2).every(d => !d.hidden && /\d/.test(d.text)), label + ': 날짜가 있는 순간은 날짜 글자가 보인다');
        assert.deepEqual([a.notes[5].text, a.notes[5].hidden], ['', true], label + ': 비공개 마음 한마디는 안 나온다');
        assert.equal(a.notes[0].text, '날짜 없는 메모', label + ': 마음 한마디가 있으면 첫 줄 설명으로 보인다');
        assert.equal(a.nowIndex, 0, label + ': 첫 카드가 지금 카드');
        assert.deepEqual([a.nowYear.text, a.nowYear.hidden], ['', true], label + ': 날짜 없는 카드는 왼쪽 위 연도도 비운다');
        assert.equal(a.nowTitle, '날짜 없는 첫 순간');
        assert.equal(a.centered, true, label + ': 지금 카드가 줄 가운데로 온다');
        assert.deepEqual(a.small, [], label + ': 누름 칸 44px 미만 0');
        assert.deepEqual(a.overlaps, [], label + ': 단추끼리 겹침 0');
        assert.ok(a.overflow <= 1, label + ': 가로 넘침 0 (' + a.overflow + ')');
        assert.equal(a.bad, false, label + ': 화면 글자에 undefined·null·NaN 0');
        assert.ok(parseFloat(a.transition) < 0.01, label + ': 움직임 줄이기면 미끄러짐 없이 바로 이동 (' + a.transition + ')');
        // → 키: 다음 카드(날짜 없는 둘째) → 다음: 2026 첫 카드(연도가 뜬다)
        await page.locator('#mapTlPause').click();
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(80);
        assert.equal((await auditTimeline(page)).nowTitle, '날짜 없는 둘째 순간', label + ': → 키로 다음 카드');
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(80);
        const third = await auditTimeline(page);
        assert.deepEqual([third.nowYear.text, third.nowYear.hidden], ['2026', false], label + ': 연도가 있는 카드에서는 왼쪽 위에 연도가 뜬다');
        assert.equal(third.nowTitle, '곡이 끝나고 나눈 인사', label + ': 왼쪽 위 지금 위치(연도 · 제목)');
        await page.keyboard.press('ArrowLeft');
        await page.waitForTimeout(80);
        assert.equal((await auditTimeline(page)).nowTitle, '날짜 없는 둘째 순간', label + ': ← 키로 이전 카드');
        // 줄 전체로 줄어들어 보기
        await page.locator('#mapTlWhole').click();
        await page.waitForTimeout(100);
        const whole = await page.evaluate(() => ({
          cls: document.getElementById('mapTimeline').classList.contains('whole'),
          pressed: document.getElementById('mapTlWhole').getAttribute('aria-pressed'),
          transform: document.getElementById('mapTlLine').style.transform,
          overflow: document.documentElement.scrollWidth - innerWidth,
          playHidden: [...document.querySelectorAll('#mapTlLine .map-tl-play')].every(b => b.hidden)
        }));
        assert.equal(whole.cls, true, label + ': 줄 전체로 줄어든다');
        assert.equal(whole.pressed, 'true');
        assert.match(whole.transform, /scale\(0\.\d+\)/, label + ': 줄 전체가 판 안에 들어오게 줄어든다');
        assert.ok(whole.overflow <= 1, label + ': 줄 전체에서도 가로 넘침 0');
        assert.equal(whole.playHidden, true, label + ': 줄 전체에서는 카드 ▶ 를 숨긴다');
        await page.locator('#mapTlWhole').click();
        await page.waitForTimeout(100);
        // 카드 ▶ → 감상 열림(저절로 재생하지 않음)
        const playBtn = page.locator('#mapTlLine .map-tl-play:not([hidden])');
        assert.equal(await playBtn.count(), 1, label + ': 지금 카드에만 ▶ 가 보인다');
        await playBtn.click();
        await page.locator('#ltViewer.open').waitFor({ state: 'visible', timeout: 5000 });
        assert.equal(await page.locator('#mapTlPause').textContent(), '계속', label + ': 감상을 열면 멈춘 상태');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(150);
        // Esc로 전체 보기 끝내기
        await page.locator('#mapTlEnd').click();
        await page.locator('#mapTimeline').waitFor({ state: 'hidden', timeout: 5000 });
        assert.deepEqual(run.errors, [], label + ': 화면 오류 0');
      } finally {
        await run.context.close();
      }
    }
    // 390 손가락: 좌우로 밀어 넘긴다.
    {
      const run = await openFlightMap(browser, server, { width: 390, theme: 'night', tree: timelineTree(), reducedMotion: 'reduce', hasTouch: true });
      try {
        const { page } = run;
        await revealFlyButton(page);
        await pickTimeline(page);
        await page.locator('#mapTlPause').click();
        const swipe = dx => page.evaluate(dx => {
          const target = document.getElementById('mapTimeline');
          const init = (cx, cy) => ({ pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: cy, bubbles: true, cancelable: true });
          target.dispatchEvent(new PointerEvent('pointerdown', init(300, 400)));
          target.dispatchEvent(new PointerEvent('pointerup', init(300 + dx, 406)));
        }, dx);
        await swipe(-140);
        await page.waitForTimeout(80);
        assert.equal((await auditTimeline(page)).nowTitle, '날짜 없는 둘째 순간', '390: 왼쪽으로 밀면 다음 카드');
        await swipe(140);
        await page.waitForTimeout(80);
        assert.equal((await auditTimeline(page)).nowTitle, '날짜 없는 첫 순간', '390: 오른쪽으로 밀면 이전 카드');
        await swipe(20);
        await page.waitForTimeout(80);
        assert.equal((await auditTimeline(page)).nowIndex, 0, '390: 짧게 밀면 넘기지 않는다');
        await page.keyboard.press('Escape');
        await page.locator('#mapTimeline').waitFor({ state: 'hidden', timeout: 5000 });
        assert.deepEqual(run.errors, []);
      } finally {
        await run.context.close();
      }
    }
    // 기본값은 지금의 지도 날기 그대로 — 스타일을 고르지 않은 트리에서 날아가며 보기를 누르면 지도가 날아간다.
    {
      const run = await openFlightMap(browser, server, { width: 1280, theme: 'night', tree: timelineTree() });
      try {
        const { page } = run;
        const launch = await revealFlyButton(page);
        assert.match(await launch.textContent(), /날아가며 보기/);
        await launch.click();
        await page.waitForFunction(() => document.getElementById('mapFlight').dataset.phase === 'scene' || document.getElementById('mapFlight').dataset.phase === 'moving');
        assert.equal(await page.locator('#mapTimeline').isVisible(), false, '고르지 않았으면 시간 줄 판은 안 뜬다');
        assert.equal(await page.locator('#mapFlight').isVisible(), true, '기본값은 지금의 지도 날기');
        await page.locator('#mapFlyEnd').click();
        await page.locator('#mapFlight').waitFor({ state: 'hidden', timeout: 10000 });
        assert.deepEqual(run.errors, []);
      } finally {
        await run.context.close();
      }
    }
    // 스타일 기억(새로고침 뒤) + 셸 저장 메시지(트리 문서 flyStyle)
    {
      const run = await openFlightMap(browser, server, {
        width: 1280, theme: 'night', tree: timelineTree(),
        beforeOpen: () => {
          window.__sent = [];
          window.addEventListener('message', event => {
            if (event.data && event.data.type === 'lt41-map-fly-style') window.__sent.push(event.data);
          });
        }
      });
      try {
        const { page } = run;
        await revealFlyButton(page);
        await pickTimeline(page);
        await page.waitForTimeout(80);
        const sent = await page.evaluate(() => window.__sent.filter(m => m.type === 'lt41-map-fly-style').map(m => ({ treeId: m.treeId, style: m.style })));
        assert.deepEqual(sent.at(-1), { treeId: 'flight-test', style: 'timeline' }, '고른 스타일을 셸에 보내 트리 문서에 담는다');
        // 셸이 저장을 확인하면 화면 상태에도 남는다.
        await page.evaluate(() => window.postMessage({ type: 'lt41-map-fly-style-saved', requestId: 1, ok: true, style: 'timeline' }, location.origin));
        await page.waitForTimeout(80);
        assert.equal(await page.evaluate(() => window.LTDEMO.flyStyle), 'timeline');
        await page.locator('#mapTlEnd').click();
        await page.locator('#mapTimeline').waitFor({ state: 'hidden', timeout: 5000 });
        await page.reload();
        await page.waitForFunction(() => window.__lt?.dots().length > 0);
        await revealFlyButton(page);
        await page.locator('#mapFlyBtn').click();
        await page.locator('#mapTimeline').waitFor({ state: 'visible', timeout: 5000 });
        assert.equal(await page.locator('#mapTimeline').isVisible(), true, '새로고침 뒤에도 고른 스타일(시간 줄)로 연다');
        const checked = await page.evaluate(async () => { const b = document.getElementById('mapFlyStyleBtn'); if (!b.offsetParent) document.querySelector('.lt-toolbar-more').click(); b.click(); return document.querySelector('#mapFlyStyleMenu [data-fly-style="timeline"]').getAttribute('aria-checked'); });
        assert.equal(checked, 'true', '스타일 메뉴에도 고른 스타일이 표시된다');
        assert.deepEqual(run.errors, []);
      } finally {
        await run.context.close();
      }
    }
    // 남의 공개 트리(방문·공유): 숨긴 순간·비공개 글은 안 나오고, 스타일은 이 기기에만 기억한다.
    {
      const run = await openFlightMap(browser, server, {
        width: 1280, theme: 'garden', tree: timelineTree(),
        beforeOpen: () => {
          window.LT41 = { ...window.LT41, source: 'share', writable: false, readOnly: true, visitReadOnly: true };
        }
      });
      try {
        const { page } = run;
        await revealFlyButton(page);
        await pickTimeline(page);
        const a = await auditTimeline(page);
        assert.equal(a.order.includes('h1'), false, '남의 공개 트리: 숨긴 순간은 안 나온다');
        assert.equal(a.order.includes('p1'), true, '남의 공개 트리: 보이는 순간은 나온다');
        assert.deepEqual([a.names.some(n => n.includes('숨긴 순간')), a.notes.some(n => n.text.includes('비공개 마음'))], [false, false], '숨긴 순간·비공개 글은 화면에 없다');
        assert.equal(await page.evaluate(() => window.__sent === undefined), true);
        await page.locator('#mapTlEnd').click();
        await page.locator('#mapTimeline').waitFor({ state: 'hidden', timeout: 5000 });
        await page.reload();
        await page.waitForFunction(() => window.__lt?.dots().length > 0);
        await revealFlyButton(page);
        await page.locator('#mapFlyBtn').click();
        await page.locator('#mapTimeline').waitFor({ state: 'visible', timeout: 5000 });
        assert.equal(await page.locator('#mapTimeline').isVisible(), true, '남의 트리에서도 고른 스타일을 이 기기에 기억한다');
        assert.deepEqual(run.errors, []);
      } finally {
        await run.context.close();
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
});

// ---- #3039: 지도 시간 줄 카드 배치·스타일 저장 뒤 비행 유지·도구 줄 누름 칸 ----
const railAudit = page => page.evaluate(() => {
  const rail = document.querySelector('.map-tl-rail').getBoundingClientRect();
  const items = [...document.querySelectorAll('#mapTlLine .map-tl-item')].map(li => {
    const card = li.querySelector('.map-tl-card').getBoundingClientRect();
    const after = getComputedStyle(li, '::after');
    const box = li.getBoundingClientRect();
    return { up: li.classList.contains('up'), down: li.classList.contains('down'), top: card.top, bottom: card.bottom, liTop: box.top, liBottom: box.bottom, afterH: parseFloat(after.height) || 0, afterTop: after.top, afterBottom: after.bottom };
  });
  return { rail: { top: rail.top, bottom: rail.bottom }, items };
});
test('#3039 시간 줄 카드 배치: 위 카드는 선 위, 아래 카드는 선 아래로 완전히 떨어지고 기둥이 카드와 선을 잇는다(1366·390)', {
  skip: noBrowser, timeout: 90000
}, async () => {
  const server = await serveFlightMap(process.env.LT_MAP_FLY_ROOT);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [1366, 390]) {
      const run = await openFlightMap(browser, server, { width, theme: 'night', tree: timelineTree(), reducedMotion: 'reduce', hasTouch: width === 390 });
      try {
        const { page } = run;
        await revealFlyButton(page);
        await pickTimeline(page);
        const geo = await railAudit(page);
        assert.ok(geo.items.length >= 4, width + ': 카드가 여럿 그려진다');
        assert.ok(geo.items.some(i => i.up) && geo.items.some(i => i.down), width + ': 위·아래 카드가 번갈아 있다');
        for (const [i, item] of geo.items.entries()) {
          const tag = width + ' 카드 ' + (i + 1) + (item.up ? ' (위)' : ' (아래)');
          const crosses = item.bottom > geo.rail.top + 0.5 && item.top < geo.rail.bottom - 0.5;
          assert.equal(crosses, false, tag + ': 선을 가로지르지 않는다 (카드 ' + Math.round(item.top) + '~' + Math.round(item.bottom) + ', 선 ' + Math.round(geo.rail.top) + '~' + Math.round(geo.rail.bottom) + ')');
          if (item.up) {
            const gap = geo.rail.top - item.bottom;
            assert.ok(item.bottom <= geo.rail.top, tag + ': 위 카드가 선 위에 완전히 있다');
            assert.ok(gap >= 0 && gap <= item.afterH + 2, tag + ': 기둥(::after)이 카드와 선 사이를 잇는다 (틈 ' + gap.toFixed(1) + ', 기둥 ' + item.afterH + ')');
          } else {
            const gap = item.top - geo.rail.bottom;
            assert.ok(item.top >= geo.rail.bottom, tag + ': 아래 카드가 선 아래에 완전히 있다');
            assert.ok(gap >= 0 && gap <= item.afterH + 2, tag + ': 기둥(::after)이 선과 카드를 잇는다 (틈 ' + gap.toFixed(1) + ', 기둥 ' + item.afterH + ')');
          }
        }
        assert.deepEqual(run.errors, [], width + ': 화면 오류 0');
        await page.locator('#mapTlEnd').click();
        await page.locator('#mapTimeline').waitFor({ state: 'hidden', timeout: 5000 });
      } finally {
        await run.context.close();
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
});

test('#3039 스타일 고른 뒤 저장 응답(treesSaved)이 와도 보던 비행이 3초 뒤에도 열려 있다(지도 날기·시간 줄, 1366)', {
  skip: noBrowser, timeout: 90000
}, async () => {
  const server = await serveFlightMap(process.env.LT_MAP_FLY_ROOT);
  const browser = await chromium.launch({ headless: true });
  try {
    const run = await openFlightMap(browser, server, { width: 1366, theme: 'night', tree: timelineTree() });
    try {
      const { page } = run;
      await revealFlyButton(page);
      const postSaved = style => page.evaluate(style => {
        window.LT41.tree = { ...window.LT41.tree, flyStyle: style };
        window.postMessage({ type: 'lt41-trees-saved' }, location.origin);
      }, style);
      // 시간 줄: ▾ 에서 고르고 저장 응답이 온 뒤에도 3초 넘게 열려 있다.
      await pickTimeline(page);
      await page.waitForTimeout(300);
      await postSaved('timeline');
      await page.waitForTimeout(3000);
      assert.equal(await page.locator('#mapTimeline').isVisible(), true, '시간 줄: 저장 응답 뒤 3초에도 비행이 열려 있다');
      assert.equal(await page.locator('#mapTlPause').textContent(), '멈춤', '시간 줄: 멈춤 상태 그대로');
      await page.locator('#mapTlEnd').click();
      await page.locator('#mapTimeline').waitFor({ state: 'hidden', timeout: 5000 });
      // 지도 날기: ▾ 에서 고르고 저장 응답이 온 뒤에도 3초 넘게 열려 있다.
      await page.locator('#mapFlyStyleBtn').click();
      await page.locator('#mapFlyStyleMenu [data-fly-style="map"]').click();
      await page.waitForFunction(() => !document.getElementById('mapFlight').hidden, null, { timeout: 5000 });
      await page.locator('#mapFlyPause').click();
      assert.equal(await page.locator('#mapFlyPause').textContent(), '계속', '지도 날기: 잠시 멈춤');
      await page.waitForTimeout(300);
      await postSaved('map');
      await page.waitForTimeout(3000);
      assert.equal(await page.locator('#mapFlight').isVisible(), true, '지도 날기: 저장 응답 뒤 3초에도 비행이 열려 있다');
      assert.equal(await page.locator('#mapFlyPause').textContent(), '계속', '지도 날기: 멈춘 상태 그대로');
      await page.locator('#mapFlyEnd').click();
      await page.locator('#mapFlight').waitFor({ state: 'hidden', timeout: 5000 });
      assert.deepEqual(run.errors, [], '화면 오류 0');
    } finally {
      await run.context.close();
    }
  } finally {
    await browser.close();
    await server.close();
  }
});

test('#3039 지도 도구 줄 단추: 보이는 높이 36 그대로 누름 칸은 44px 이상(1366·390·844×390)', {
  skip: noBrowser, timeout: 90000
}, async () => {
  const server = await serveFlightMap(process.env.LT_MAP_FLY_ROOT);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1366, 900], [390, 844], [844, 390]]) {
      const run = await openFlightMap(browser, server, { width, height, theme: 'night', tree: flightTree({ count: 4 }), reducedMotion: 'reduce', hasTouch: width !== 1366 });
      try {
        const { page } = run;
        await revealFlyButton(page);
        const rows = await page.evaluate(() => {
          const bar = document.querySelector('.lt-screen-toolbar');
          const vis = el => el.getClientRects().length && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden';
          const px = v => (/^-?\d/.test(String(v)) ? parseFloat(v) : 0);
          return [...bar.querySelectorAll('button')].filter(vis).filter(el => !el.closest('.lt-toolbar-menu')).map(el => {
            const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
            const bt = parseFloat(cs.borderTopWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0;
            const bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
            let topEdge = 0, bottomEdge = r.height, leftEdge = 0, rightEdge = r.width;
            for (const k of ['::before', '::after']) {
              const a = getComputedStyle(el, k);
              if (a.content === 'none' || a.content === 'normal' || a.position !== 'absolute' || a.pointerEvents === 'none') continue;
              topEdge = Math.min(topEdge, bt + px(a.top));
              bottomEdge = Math.max(bottomEdge, r.height - bb - px(a.bottom));
              leftEdge = Math.min(leftEdge, bl + px(a.left));
              rightEdge = Math.max(rightEdge, r.width - br - px(a.right));
            }
            const x = r.left + r.width / 2;
            const probeY = r.top - 3;
            const hitTop = el.contains(document.elementFromPoint(x, probeY));
            const extended = topEdge < 0 || bottomEdge > r.height;
            return { id: el.id || String(el.className).slice(0, 18), visualH: Math.round(r.height), hitW: Math.round((rightEdge - leftEdge) * 10) / 10, hitH: Math.round((bottomEdge - topEdge) * 10) / 10, extended, hitTop };
          });
        });
        assert.ok(rows.length >= 4, width + ': 도구 줄 단추가 보인다');
        for (const row of rows) {
          const label = width + '×' + height + ' ' + row.id + ' (보임 ' + row.visualH + ', 누름 ' + row.hitW + '×' + row.hitH + ')';
          assert.ok(row.hitW >= 44, label + ': 누름 너비 44px 이상');
          assert.ok(row.hitH >= 44, label + ': 누름 높이 44px 이상');
          if (row.extended) assert.equal(row.hitTop, true, label + ': 보이는 위쪽 바깥 3px도 그 단추가 잡힌다');
          if (!row.id.startsWith('lt-toolbar-tree')) assert.ok(row.visualH <= 38, label + ': 보이는 높이는 36 그대로');
        }
        assert.deepEqual(run.errors, [], width + '×' + height + ': 화면 오류 0');
      } finally {
        await run.context.close();
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
});
