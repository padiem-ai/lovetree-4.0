import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { flightTree, openFlightMap, revealFlyButton, serveFlightMap, videoId } from './helpers/map-flight-fixture.mjs';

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
