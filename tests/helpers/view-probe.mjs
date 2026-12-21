// #1375 1단계: '가짜 보기' — 그리는 부분만 갈아 끼워도 공용 동작이 그대로 도는지 보는 시험용 보기.
// 화면 코드는 건드리지 않는다. 문서가 뜨기 전에 공용 등록(view-registry.js)을 먼저 읽히고 가짜 보기를 등록·선택하면,
// 화면은 평소처럼 공용 한 곳에서 보기를 골라 붙인다(기본 보기 대신 가짜 보기가 붙는다).
import { readFileSync } from 'node:fs';

export const REGISTRY_SOURCE = readFileSync(new URL('../../public/v41/views/view-registry.js', import.meta.url), 'utf8');
export const PROBE_VIEW = 'probe';

// 화면 문서 안에서 도는 함수(직렬화해 넣는다). 단추 넷은 ctx의 공용 동작만 부른다.
export function installProbeView(screen, name) {
  const log = { screen, mounted: 0, destroyed: 0, layouts: 0, moves: [], moments: 0, dataKeys: [], actions: [] };
  window.__ltViewProbe = log;
  window.LT41Views.register(screen, name, function createProbe() {
    let box = null;
    let first = null;
    // 입력(순간·트리 데이터)을 받아 적는다. 붙을 때와, 데이터가 바뀌어 layout이 새 ctx로 불릴 때 같은 길이다.
    const take = (ctx) => {
      const moments = Array.isArray(ctx?.data?.moments) ? ctx.data.moments : [];
      // 첫 화면은 둘레 카드(moments)가 비어도 가운데 순간(recent)이 있다.
      first = moments[0] || ctx?.data?.recent || null;
      log.moments = moments.length;
      log.dataKeys = Object.keys(ctx?.data || {});
      log.first = first ? { id: first.id, treeId: first.treeId || '' } : null;
    };
    return {
      mount(ctx, scope) {
        log.mounted += 1;
        take(ctx);
        log.actions = ['open', 'collect', 'add', 'back'].filter((key) => typeof ctx.actions?.[key] === 'function');
        box = document.createElement('div');
        box.setAttribute('data-view-probe', screen);
        box.style.cssText = 'position:fixed;left:8px;top:8px;z-index:2147483000;display:flex;gap:8px;flex-wrap:wrap;max-width:calc(100% - 16px)';
        const run = { open: () => ctx.actions.open(first), collect: () => ctx.actions.collect(), add: () => ctx.actions.add(first), back: () => ctx.actions.back() };
        for (const key of Object.keys(run)) {
          const button = document.createElement('button');
          button.type = 'button';
          button.setAttribute('data-probe', key);
          button.textContent = key;
          button.style.cssText = 'min-width:64px;min-height:44px;font-size:16px';
          scope.on(button, 'click', run[key]);
          box.append(button);
        }
        (ctx.host?.ownerDocument?.body || document.body).append(box);
        scope.track(() => box?.remove());
        // 보기는 첫 그림을 마치면 셸에 알린다(기본 보기들이 하는 것과 같은 길).
        globalThis.LT41_viewPainted?.(ctx.screen, (visible) => visible('[data-view-probe] [data-probe]'));
      },
      layout(ctx) { log.layouts += 1; take(ctx); },
      move(ctx, direction) { log.moves.push(direction); },
      destroy() { log.destroyed += 1; box = null; }
    };
  });
  window.LT41Views.select(screen, name);
}

// page.addInitScript({content}) 로 넣을 글. 화면 프레임에서만 가짜 보기를 고른다(다른 프레임에는 그 화면의 보기를 붙이는 코드가 없다).
export const probeInitScript = (screen, name = PROBE_VIEW) =>
  `${REGISTRY_SOURCE}\n;(${installProbeView})(${JSON.stringify(screen)},${JSON.stringify(name)});`;

// 가짜 보기 단추가 서로·화면 밖과 겹치지 않는지(겹침 0) 화면 문서 안에서 잰다.
export function probeOverlap() {
  const buttons = [...document.querySelectorAll('[data-view-probe] [data-probe]')].map((el) => el.getBoundingClientRect());
  let overlaps = 0;
  for (let i = 0; i < buttons.length; i += 1) {
    const a = buttons[i];
    if (a.left < 0 || a.top < 0 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5) overlaps += 1;
    for (let j = i + 1; j < buttons.length; j += 1) {
      const b = buttons[j];
      if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) overlaps += 1;
    }
  }
  return { count: buttons.length, overlaps };
}

// 프레임 화면(트리·보드·책)의 공용 기능 시험. 화면마다 같은 시험이 돈다: 기본 보기가 공용 등록으로 붙는지 보고,
// 가짜 보기를 끼워 열기·담기·순간 추가·뒤로 가기와 겹침 0을 390·1440 × 밤·정원에서 확인한다.
// defaultDrawn: 화면 문서 안에서 도는 함수. 기본 보기가 그린 것의 개수를 돌려준다(가짜 보기일 때는 0이어야 한다).
export async function checkFrameViews({ browser, origin, assert, screen, hash, frameUrl, tree, defaultDrawn, shotDir = '' }) {
  const workspace = { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' };
  const shown = (source) => [...document.querySelectorAll('iframe')].some((frame) => { try { return !frame.hidden && new RegExp(source).test(frame.contentWindow.location.href); } catch { return false; } });
  for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) for (const probe of [false, true]) {
    const label = `${screen} ${width} ${theme} ${probe ? '가짜 보기' : '기본 보기'}`;
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
    try {
      await ctx.addInitScript((value) => { try { localStorage.setItem('lt41.theme', value); } catch { /* 저장소 없는 문서 */ } }, theme);
      if (probe) await ctx.addInitScript({ content: probeInitScript(screen) });
      await ctx.route('**://i.ytimg.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#333"/></svg>' }));
      await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctx.route('**/api/workspace**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }));
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error.message || error)));
      await page.goto(`${origin}/v41/?account=1${hash}`, { waitUntil: 'load' });
      await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
      await page.waitForFunction(shown, frameUrl.source, { timeout: 20000 });
      const frame = page.frames().find((item) => frameUrl.test(item.url()));
      assert.ok(frame, label + ' 화면 프레임');
      await page.waitForFunction(() => document.body.dataset.member === 'in' && window.LT41?.writable === true && document.getElementById('stage-loading')?.hidden === true, null, { timeout: 20000 });
      // 화면 문서가 다 뜬 뒤(보기는 문서가 뜰 때 붙는다)에 본다. 기본 보기는 그릴 때까지 기다린다.
      await frame.waitForFunction((name) => document.readyState === 'complete' && !!window.LT41Views && window.LT41Views.names(name).length > 0, screen, { timeout: 20000 });
      if (!probe) await frame.waitForFunction(defaultDrawn, null, { timeout: 20000 });
      const state = await frame.evaluate((name) => ({
        names: window.LT41Views.names(name), fallback: window.LT41Views.defaultName(name), chosen: window.LT41Views.choose(name), probe: window.__ltViewProbe || null
      }), screen);
      state.drawn = Number(await frame.evaluate(defaultDrawn)) || 0;
      assert.ok(state.names.includes(state.fallback), label + ' 기본 보기가 공용 등록에 있다');
      if (!probe) {
        assert.equal(state.chosen, state.fallback, label + ' 고르지 않으면 기본 보기');
        assert.ok(state.drawn > 0, label + ' 기본 보기가 그린다');
        assert.deepEqual(errors, [], label + ' 화면 오류 0');
        continue;
      }
      assert.equal(state.chosen, PROBE_VIEW, label + ' 고른 보기');
      assert.equal(state.probe?.mounted, 1, label + ' 가짜 보기가 한 번 붙는다');
      assert.equal(state.drawn, 0, label + ' 기본 보기는 화면에 없다');
      assert.deepEqual(state.probe.actions, ['open', 'collect', 'add', 'back'], label + ' 공용 동작 넷');
      assert.ok(state.probe.moments >= 1 && state.probe.first?.id, label + ' 순간 데이터를 받는다');
      assert.ok(state.probe.dataKeys.includes('trees') && state.probe.dataKeys.includes('moments'), label + ' 입력은 순간·트리 데이터');
      assert.deepEqual(await frame.evaluate(probeOverlap), { count: 4, overlaps: 0 }, label + ' 겹침 0');
      if (shotDir) await page.screenshot({ path: `${shotDir}/probe-${screen}-${width}-${theme}.png` }).catch(() => {});
      // 뒤로 가기: 방문 기록 한 칸을 만들고 보기의 뒤로 가기로 되돌아온다(화면은 그대로).
      const before = page.url();
      await frame.evaluate(() => { window.__probePop = 0; addEventListener('popstate', () => { window.__probePop += 1; }); history.pushState({ ltProbe: true }, ''); });
      await frame.locator('[data-probe="back"]').evaluate((button) => button.click());
      await frame.waitForFunction(() => window.__probePop === 1, null, { timeout: 5000 });
      assert.equal(page.url(), before, label + ' 뒤로 가도 주소는 그대로');
      assert.ok(await page.evaluate(shown, frameUrl.source), label + ' 뒤로 가도 같은 화면');
      // 담기·순간 추가: 셸의 쓰기 창이 열린다.
      for (const action of ['collect', 'add']) {
        await frame.locator(`[data-probe="${action}"]`).evaluate((button) => button.click());
        await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 5000 });
        await page.evaluate(() => document.getElementById('write-panel')?.close());
        await page.waitForFunction(() => document.getElementById('write-panel')?.open !== true, null, { timeout: 3000 });
      }
      // 열기: 고른 순간이 책으로 열린다.
      await frame.locator('[data-probe="open"]').evaluate((button) => button.click());
      await page.waitForFunction((id) => window.LT41?.momentId === id, state.probe.first.id, { timeout: 15000 });
      await page.waitForFunction(shown, 'track59-sketchbook\\.html', { timeout: 15000 });
      assert.deepEqual(errors, [], label + ' 화면 오류 0');
    } finally { await ctx.close(); }
  }
}
