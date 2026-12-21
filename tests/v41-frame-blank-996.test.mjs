// #996: 화면을 600ms 안에 다시 바꾸면 가운데 무대가 about:blank로 비어 굳던 것.
// 화면 교대 뒤 600ms 지연 비우기 타이머가, 그 사이 다시 보이는 장이 된 프레임까지 비우던 자리다
// (shell/screens.mjs). 전환이 보이자마자 0·100·300·500ms 뒤에 다시 전환해도, 다시 전환한 화면이
// 실제로 보이고 1초 뒤에도 보이는 프레임은 빈 화면이 아니어야 하며 본문에 내용이 있어야 한다.
// 로고(서재→첫 화면)와 보기 이동(서재→책) 두 흐름, 1440·390 두 폭에서 잰다.
// 첫 화면은 vite 번들이라 dist가 있어야 돈다 — 없으면 이유를 적고 건너뛴다.
// LT_FRAME_BLANK_REQUIRE=1(CI 화면 잡)에서는 건너뜀=실패.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { waitForShownScreen } from './helpers/visible-frame.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const REQUIRE = process.env.LT_FRAME_BLANK_REQUIRE === '1';
const DIST_HOME = new URL('../dist/v41/home.html', import.meta.url);
let chromium, skip = '';
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 빠른 재전환 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 빠른 재전환 시험을 건너뜀'; }
if (!REQUIRE && !skip && !existsSync(DIST_HOME)) skip = '빌드 결과가 없어 빠른 재전환 시험을 건너뜀(npm run build 뒤 실행)';

// #1365 흔들림: 첫 그림이 오기 전(문서는 있으나 본문 요소 0)에 재기를 시작하면, 화면 전환이 아니라
// 시작 화면이 아직 그려지는 중인 표본이 '빈 프레임'으로 세어졌다(CI 부하에서 1건). 재기 전에 보이는
// 화면의 본문이 실제로 채워졌는지 확인한다 — 기대값(빈 프레임 0)은 그대로 둔다.
const awaitShownContent = (page, timeout = 20000) => page.waitForFunction(() => {
  const frame = [...document.querySelectorAll('#view, #view-next')].find(f => !f.hidden && f.getClientRects().length > 0);
  try {
    const doc = frame?.contentDocument;
    return !!doc && !!doc.body && doc.body.children.length > 0 &&
      ((doc.body.innerText || '').trim().length > 0 || !!doc.body.querySelector('canvas, img, svg'));
  } catch { return false; }
}, null, { timeout });

// 지금 보이는 프레임의 주소·본문 내용. 빈 장(about:blank)이면 본문이 비어 있다.
// 첫 화면처럼 그림자 DOM·canvas로 그리는 화면은 innerText가 비어 있을 수 있어 그림자 속 내용도 함께 센다.
const shownState = page => page.evaluate(() => {
  const frame = [...document.querySelectorAll('#view, #view-next')].find(f => !f.hidden && f.getClientRects().length > 0);
  let href = '', path = '', kids = -1, text = -1, shadowKids = 0, media = 0;
  try {
    href = frame?.contentWindow?.location?.href || '';
    path = frame?.contentWindow?.location?.pathname || '';
    const d = frame?.contentDocument;
    kids = d?.body?.children?.length ?? -1;
    text = (d?.body?.innerText || '').trim().length;
    const walk = root => {
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) { shadowKids += el.shadowRoot.children.length; walk(el.shadowRoot); }
        if (['CANVAS', 'IMG', 'SVG'].includes(el.tagName)) media++;
      }
    };
    if (d?.body) walk(d.body);
  } catch {}
  return { href, path, kids, text, shadowKids, media, hash: location.hash };
});

test('#996 빠른 재전환(0·100·300·500ms) 뒤 보이는 무대는 빈 화면이 아니다 — 1440·390', { skip: REQUIRE ? false : (skip || 'LT_FRAME_BLANK_REQUIRE=1 일 때 실행'), timeout: 240000 }, async () => {
  assert.ok(chromium && !skip, '브라우저 준비 실패: ' + (skip || '알 수 없음') + ' (REQUIRE=1에서는 건너뜀=실패)');
  assert.ok(existsSync(DIST_HOME), '빌드 결과(dist/v41/home.html)가 없다 — npm run build 뒤 실행(REQUIRE=1에서는 건너뜀=실패)');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      for (const delay of [0, 100, 300, 500]) {
        for (const flow of ['logo', 'view']) {
          const page = await browser.newPage({ locale: 'ko-KR', viewport: { width, height } });
          page.on('pageerror', e => errors.push(String(e)));
          const label = `${width}px·${delay}ms·${flow === 'logo' ? '서재→로고→첫 화면' : '서재→책'}`;
          try {
            await page.goto(`${origin}/v41/`, { waitUntil: 'load' });
            await waitForShownScreen(page, { path: 'home\\.html' }, 20000);
            await page.evaluate(() => { location.hash = '#shelf'; });
            await waitForShownScreen(page, { path: 'track32-bookshelf', hash: '#shelf' }, 10000);
            // 서재가 보이자마자 delay ms 뒤에 다시 전환한다(600ms 비우기 창 안).
            if (delay) await page.waitForTimeout(delay);
            if (flow === 'logo') await page.click('.brand');
            else await page.evaluate(() => { location.hash = '#book'; });
            // 다시 전환한 화면이 실제로 보여야 한다 — 빈 장으로 굳으면 여기서 멈춘다.
            const want = flow === 'logo' ? { path: 'home\\.html', hash: '#home' } : { path: 'track59-sketchbook', hash: '#book' };
            try {
              await waitForShownScreen(page, want, 8000);
            } catch {
              throw new Error(label + ' — 다시 전환한 화면이 보이지 않는다(빈 무대 굳음): ' + JSON.stringify(await shownState(page)));
            }
            // 보인 뒤 1초가 지나도 빈 화면으로 굳지 않고 본문에 내용이 있어야 한다.
            await page.waitForTimeout(1000);
            const st = await shownState(page);
            assert.notEqual(st.href, 'about:blank', label + ' — 보이는 프레임이 빈 화면으로 굳었다');
            assert.ok(st.kids > 0 && (st.text > 0 || st.shadowKids > 0 || st.media > 0), label + ' — 본문에 내용이 없다: ' + JSON.stringify(st));
          } finally {
            await page.close();
          }
        }
      }
    }
    assert.deepEqual(errors, [], '페이지 오류 없음');
  } finally {
    await browser.close();
    server.close();
  }
});

test('#1365 서재↔책 전환은 빈 프레임·가장자리 틈·머리줄 이동·CLS 가 없다', { skip: REQUIRE ? false : (skip || 'LT_FRAME_BLANK_REQUIRE=1 일 때 실행'), timeout: 240000 }, async () => {
  assert.ok(chromium && !skip, '브라우저 준비 실패: ' + (skip || '알 수 없음'));
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  let tree = createTree({ subject: '시험', title: '전환 시험 책', note: '첫 순간', emotion: '설렘', date: '2026-11-01', url: '' }, '2026-11-01T00:00:00.000Z');
  tree = addMoment(tree, { subject: '시험', title: '둘째 순간', note: '이어지는 기록', emotion: '위로', date: '2026-11-02', url: '' }, tree.moments[0].id, '2026-11-02T00:00:00.000Z');
  const workspace = { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: 'book-transition-test', writeSubjectBound: true, savedAt: '2026-11-29T00:00:00.000Z' };
  try {
    for (const [width, height] of [[390, 844], [844, 390], [1440, 900], [2560, 1440]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      await ctx.addInitScript(value => localStorage.setItem('lt41.theme', value), theme);
      await ctx.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.hostname !== '127.0.0.1') return route.abort();
        if (url.pathname === '/api/workspace') return route.fulfill({ json: workspace });
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [] } });
        return route.continue();
      });
      const page = await ctx.newPage();
      try {
        await page.goto(`${origin}/v41/?account=1#my/shelf`, { waitUntil: 'load', timeout: 30000 });
        await waitForShownScreen(page, { path: 'track32-bookshelf', hash: '#my/shelf' }, 20000);
        await awaitShownContent(page);
        const measure = target => page.evaluate(async target => {
          const record = { samples: [], cls: 0, start: performance.now() };
          try {
            new PerformanceObserver(list => {
              for (const entry of list.getEntries()) if (!entry.hadRecentInput) record.cls += entry.value;
            }).observe({ type: 'layout-shift', buffered: true });
          } catch {}
          const visibleFrame = () => [...document.querySelectorAll('#view,#view-next')].find(frame => !frame.hidden && frame.getClientRects().length > 0);
          const initialFrame = visibleFrame()?.getBoundingClientRect();
          const initialHeader = document.querySelector('.app-header')?.getBoundingClientRect();
          const initialStage = document.querySelector('#stage')?.getBoundingClientRect();
          const sample = () => {
            const t = performance.now() - record.start;
            const frame = visibleFrame();
            const rect = frame?.getBoundingClientRect();
            const stage = document.querySelector('#stage')?.getBoundingClientRect();
            const header = document.querySelector('.app-header')?.getBoundingClientRect();
            let href = '', text = 0, kids = -1;
            try {
              href = frame?.contentWindow?.location?.href || '';
              const doc = frame?.contentDocument;
              text = (doc?.body?.innerText || '').trim().length;
              kids = doc?.body?.children?.length ?? -1;
            } catch {}
            const edgeGap = rect && stage ? Math.max(0, rect.left - stage.left, stage.right - rect.right, rect.top - stage.top, stage.bottom - rect.bottom) : null;
            const shift = (a, b) => a && b ? Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.width - b.width), Math.abs(a.height - b.height)) : null;
            record.samples.push({ t, href, text, kids, edgeGap, headerShift: shift(initialHeader, header), stageShift: shift(initialStage, stage), frameShift: shift(initialFrame, rect) });
            if (t < 1400) requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
          location.hash = `#my/${target}`;
          await new Promise(resolve => setTimeout(resolve, 1500));
          return record;
        }, target);
        for (const target of ['book', 'shelf']) {
          const raw = await measure(target);
          const want = target === 'book' ? 'track59-sketchbook' : 'track32-bookshelf';
          const other = target === 'book' ? 'track32-bookshelf' : 'track59-sketchbook';
          const first = raw.samples.findIndex(row => row.href.includes(want) && row.text > 0 && row.kids > 0);
          const result = {
            blankSamples: raw.samples.filter(row => !row.href || row.href === 'about:blank' || row.kids === 0).length,
            maxEdgeGap: Math.max(...raw.samples.map(row => row.edgeGap || 0)),
            maxHeaderShift: Math.max(...raw.samples.map(row => row.headerShift || 0)),
            maxStageShift: Math.max(...raw.samples.map(row => row.stageShift || 0)),
            cls: raw.cls,
            targetRegressions: raw.samples.slice(first + 1).filter(row => row.href.includes(other)).length,
          };
          console.log('#1365 BOOK_TRANSITION', width, height, theme, target, JSON.stringify(result));
          assert.equal(result.blankSamples, 0, `${width}/${theme} ${target} 빈 프레임`);
          assert.equal(result.maxEdgeGap, 0, `${width}/${theme} ${target} 가장자리 틈`);
          assert.equal(result.maxHeaderShift, 0, `${width}/${theme} ${target} 머리줄 이동`);
          assert.equal(result.maxStageShift, 0, `${width}/${theme} ${target} 무대 이동`);
          assert.ok(result.cls <= 0.01, `${width}/${theme} ${target} CLS ${result.cls}`);
          assert.equal(result.targetRegressions, 0, `${width}/${theme} ${target} 이전 화면으로 되돌아감`);
          if (target === 'book') {
            await waitForShownScreen(page, { path: want, hash: '#my/book' }, 10000);
            await awaitShownContent(page);
            const style = await page.evaluate(() => {
              const frame = [...document.querySelectorAll('#view,#view-next')].find(item => !item.hidden && item.getClientRects().length > 0);
              const frameStyle = getComputedStyle(frame), stageStyle = getComputedStyle(document.querySelector('#stage'));
              return { border: frameStyle.borderTopWidth, radius: frameStyle.borderTopLeftRadius, shadow: frameStyle.boxShadow, padding: stageStyle.padding, background: frameStyle.backgroundColor };
            });
            assert.equal(style.border, '0px');
            assert.equal(style.radius, '0px');
            assert.equal(style.shadow, 'none');
            assert.equal(style.padding, '0px');
            assert.doesNotMatch(style.background, /rgba\([^)]*,\s*0(?:\.0+)?\)/);
          }
        }
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#1365 서재↔지도·책↔지도 전환은 빈 프레임·가장자리 틈·머리줄 이동·CLS 가 없다', { skip: REQUIRE ? false : (skip || 'LT_FRAME_BLANK_REQUIRE=1 일 때 실행'), timeout: 240000 }, async () => {
  assert.ok(chromium && !skip, '브라우저 준비 실패: ' + (skip || '알 수 없음'));
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  let tree = createTree({ subject: '시험', title: '전환 시험 지도', note: '첫 순간', emotion: '설렘', date: '2026-11-01', url: '' }, '2026-11-01T00:00:00.000Z');
  for (let i = 1; i < 4; i++) tree = addMoment(tree, { subject: '시험', title: `${i + 1}번째 순간`, note: '이어지는 기록', emotion: '위로', date: `2026-11-0${i + 1}`, url: '' }, tree.moments[0].id, `2026-11-0${i + 1}T00:00:00.000Z`);
  const workspace = { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: 'map-transition-test', writeSubjectBound: true, savedAt: '2026-11-29T00:00:00.000Z' };
  const errors = [];
  try {
    for (const [width, height] of [[390, 844], [844, 390], [1440, 900], [2560, 1440]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(value => localStorage.setItem('lt41.theme', value), theme);
        await ctx.route('**/*', async route => {
          const url = new URL(route.request().url());
          if (url.hostname !== '127.0.0.1') return route.abort();
          if (url.pathname === '/api/workspace') return route.fulfill({ json: workspace });
          if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [] } });
          return route.continue();
        });
        const page = await ctx.newPage();
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto(`${origin}/v41/?account=1#my/shelf`, { waitUntil: 'load', timeout: 30000 });
        await waitForShownScreen(page, { path: 'track32-bookshelf', hash: '#my/shelf' }, 20000);
        await awaitShownContent(page);
        const ready = async target => {
          const file = { shelf: 'track32-bookshelf', book: 'track59-sketchbook', network: 'track56-network' }[target];
          await waitForShownScreen(page, { path: file, hash: `#my/${target}` }, 20000);
          await awaitShownContent(page);
          if (target === 'network') await page.waitForFunction(() => {
            const frame = [...document.querySelectorAll('#view,#view-next')].find(item => !item.hidden && item.getClientRects().length);
            return frame?.contentWindow?.__lt?.dots?.().length > 0;
          }, null, { timeout: 20000 });
          await page.waitForTimeout(250);
        };
        const measure = target => page.evaluate(async target => {
          const record = { samples: [], cls: 0, start: performance.now() };
          try {
            new PerformanceObserver(list => {
              for (const entry of list.getEntries()) if (!entry.hadRecentInput) record.cls += entry.value;
            }).observe({ type: 'layout-shift', buffered: true });
          } catch {}
          const visibleFrame = () => [...document.querySelectorAll('#view,#view-next')].find(frame => !frame.hidden && frame.getClientRects().length > 0);
          const initialFrame = visibleFrame()?.getBoundingClientRect();
          const initialHeader = document.querySelector('.app-header')?.getBoundingClientRect();
          const initialStage = document.querySelector('#stage')?.getBoundingClientRect();
          const sample = () => {
            const t = performance.now() - record.start;
            const frame = visibleFrame();
            const rect = frame?.getBoundingClientRect();
            const stage = document.querySelector('#stage')?.getBoundingClientRect();
            const header = document.querySelector('.app-header')?.getBoundingClientRect();
            let href = '', text = 0, kids = -1;
            try {
              href = frame?.contentWindow?.location?.href || '';
              const doc = frame?.contentDocument;
              text = (doc?.body?.innerText || '').trim().length;
              kids = doc?.body?.children?.length ?? -1;
            } catch {}
            const edgeGap = rect && stage ? Math.max(0, rect.left - stage.left, stage.right - rect.right, rect.top - stage.top, stage.bottom - rect.bottom) : null;
            const shift = (a, b) => a && b ? Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.width - b.width), Math.abs(a.height - b.height)) : null;
            record.samples.push({ t, href, text, kids, edgeGap, headerShift: shift(initialHeader, header), stageShift: shift(initialStage, stage) });
            if (t < 1400) requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
          location.hash = `#my/${target}`;
          await new Promise(resolve => setTimeout(resolve, 1500));
          return record;
        }, target);
        let current = 'shelf';
        for (const [from, to] of [['shelf', 'network'], ['network', 'shelf'], ['book', 'network'], ['network', 'book']]) {
          if (current !== from) {
            await page.evaluate(target => { location.hash = `#my/${target}`; }, from);
            await ready(from);
          }
          const raw = await measure(to);
          const want = { shelf: 'track32-bookshelf', book: 'track59-sketchbook', network: 'track56-network' }[to];
          const other = { shelf: 'track32-bookshelf', book: 'track59-sketchbook', network: 'track56-network' }[from];
          const first = raw.samples.findIndex(row => row.href.includes(want) && row.text > 0 && row.kids > 0);
          const result = {
            blankSamples: raw.samples.filter(row => !row.href || row.href === 'about:blank' || row.kids === 0).length,
            maxEdgeGap: Math.max(...raw.samples.map(row => row.edgeGap || 0)),
            maxHeaderShift: Math.max(...raw.samples.map(row => row.headerShift || 0)),
            maxStageShift: Math.max(...raw.samples.map(row => row.stageShift || 0)),
            cls: raw.cls,
            targetRegressions: raw.samples.slice(first + 1).filter(row => row.href.includes(other)).length,
          };
          console.log('#1365 MAP_TRANSITION', width, height, theme, `${from}→${to}`, JSON.stringify(result));
          assert.equal(result.blankSamples, 0, `${width}/${theme} ${from}→${to} 빈 프레임`);
          assert.equal(result.maxEdgeGap, 0, `${width}/${theme} ${from}→${to} 가장자리 틈`);
          assert.equal(result.maxHeaderShift, 0, `${width}/${theme} ${from}→${to} 머리줄 이동`);
          assert.equal(result.maxStageShift, 0, `${width}/${theme} ${from}→${to} 무대 이동`);
          assert.ok(result.cls <= 0.01, `${width}/${theme} ${from}→${to} CLS ${result.cls}`);
          assert.equal(result.targetRegressions, 0, `${width}/${theme} ${from}→${to} 이전 화면으로 되돌아감`);
          await ready(to);
          current = to;
          if (to === 'network') {
            const style = await page.evaluate(() => {
              const frame = [...document.querySelectorAll('#view,#view-next')].find(item => !item.hidden && item.getClientRects().length > 0);
              const frameStyle = getComputedStyle(frame), stageStyle = getComputedStyle(document.querySelector('#stage'));
              return { border: frameStyle.borderTopWidth, radius: frameStyle.borderTopLeftRadius, shadow: frameStyle.boxShadow, padding: stageStyle.padding, background: frameStyle.backgroundColor, stageBackground: stageStyle.backgroundImage };
            });
            assert.equal(style.border, '0px');
            assert.equal(style.radius, '0px');
            assert.equal(style.shadow, 'none');
            assert.equal(style.padding, '0px');
            assert.equal(style.stageBackground, 'none');
            assert.doesNotMatch(style.background, /rgba\([^)]*,\s*0(?:\.0+)?\)/);
          }
        }
      } finally {
        await ctx.close();
      }
    }
    assert.deepEqual(errors, [], '페이지 오류 없음');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#1365 서재·책·지도↔트리 전환은 빈 프레임·가장자리 틈·머리줄 이동·CLS 가 없다', { skip: REQUIRE ? false : (skip || 'LT_FRAME_BLANK_REQUIRE=1 일 때 실행'), timeout: 240000 }, async () => {
  assert.ok(chromium && !skip, '브라우저 준비 실패: ' + (skip || '알 수 없음'));
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  let tree = createTree({ subject: '시험', title: '전환 시험 트리', note: '첫 순간', emotion: '설렘', date: '2026-11-01', url: '' }, '2026-11-01T00:00:00.000Z');
  for (let i = 1; i < 4; i++) tree = addMoment(tree, { subject: '시험', title: `${i + 1}번째 순간`, note: '이어지는 기록', emotion: '위로', date: `2026-11-0${i + 1}`, url: '' }, tree.moments[0].id, `2026-11-0${i + 1}T00:00:00.000Z`);
  const workspace = { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: 'tree-transition-test', writeSubjectBound: true, savedAt: '2026-11-29T00:00:00.000Z' };
  const files = { shelf: 'track32-bookshelf', book: 'track59-sketchbook', network: 'track56-network', tree: 'track61-tree' };
  const errors = [];
  try {
    for (const [width, height] of [[390, 844], [844, 390], [1440, 900], [2560, 1440]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(value => localStorage.setItem('lt41.theme', value), theme);
        await ctx.route('**/*', async route => {
          const url = new URL(route.request().url());
          if (url.hostname !== '127.0.0.1') return route.abort();
          if (url.pathname === '/api/workspace') return route.fulfill({ json: workspace });
          if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [] } });
          return route.continue();
        });
        const page = await ctx.newPage();
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto(`${origin}/v41/?account=1#my/shelf`, { waitUntil: 'load', timeout: 30000 });
        const ready = async target => {
          await waitForShownScreen(page, { path: files[target], hash: `#my/${target}` }, 20000);
          await page.waitForFunction(target => {
            const frame = [...document.querySelectorAll('#view,#view-next')].find(item => !item.hidden && item.getClientRects().length);
            if (target === 'network') return frame?.contentWindow?.__lt?.dots?.().length > 0;
            if (target === 'tree') return frame?.contentWindow?.__LT_TREE_VIEW__?.state?.root && frame?.contentDocument?.querySelectorAll('#cards [data-kind="moment"]').length > 0;
            return true;
          }, target, { timeout: 20000 });
          await page.waitForTimeout(300);
        };
        await ready('shelf');
        const measure = target => page.evaluate(async ({ target, want }) => {
          const record = { samples: [], cls: 0, start: performance.now(), done: false };
          try {
            new PerformanceObserver(list => {
              for (const entry of list.getEntries()) if (!entry.hadRecentInput) record.cls += entry.value;
            }).observe({ type: 'layout-shift', buffered: true });
          } catch {}
          const visibleFrame = () => [...document.querySelectorAll('#view,#view-next')].find(frame => !frame.hidden && frame.getClientRects().length > 0);
          const initialFrame = visibleFrame()?.getBoundingClientRect();
          const initialHeader = document.querySelector('.app-header')?.getBoundingClientRect();
          const initialStage = document.querySelector('#stage')?.getBoundingClientRect();
          const sample = () => {
            const t = performance.now() - record.start;
            const frame = visibleFrame();
            const rect = frame?.getBoundingClientRect();
            const stage = document.querySelector('#stage')?.getBoundingClientRect();
            const header = document.querySelector('.app-header')?.getBoundingClientRect();
            let href = '', text = 0, kids = -1;
            try {
              href = frame?.contentWindow?.location?.href || '';
              const doc = frame?.contentDocument;
              text = (doc?.body?.innerText || '').trim().length;
              kids = doc?.body?.children?.length ?? -1;
            } catch {}
            const edgeGap = rect && stage ? Math.max(0, rect.left - stage.left, stage.right - rect.right, rect.top - stage.top, stage.bottom - rect.bottom) : null;
            const shift = (a, b) => a && b ? Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.width - b.width), Math.abs(a.height - b.height)) : null;
            record.samples.push({ t, href, text, kids, edgeGap, headerShift: shift(initialHeader, header), stageShift: shift(initialStage, stage), frameShift: shift(initialFrame, rect) });
            if (!record.done) requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
          location.hash = `#my/${target}`;
          await new Promise(resolve => {
            const began = performance.now();
            let firstSeen = null;
            const tick = () => {
              const now = performance.now();
              if (firstSeen === null && record.samples.some(row => row.href.includes(want) && row.text > 0 && row.kids > 0)) firstSeen = now;
              if ((firstSeen !== null && now - firstSeen >= 1400) || now - began > 6000) {
                record.done = true;
                resolve();
              } else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          });
          return record;
        }, { target, want: files[target] });
        let current = 'shelf';
        for (const [from, to] of [['shelf', 'tree'], ['tree', 'shelf'], ['book', 'tree'], ['tree', 'book'], ['network', 'tree'], ['tree', 'network']]) {
          if (current !== from) {
            await page.evaluate(target => { location.hash = `#my/${target}`; }, from);
            await ready(from);
          }
          const raw = await measure(to);
          const first = raw.samples.findIndex(row => row.href.includes(files[to]) && row.text > 0 && row.kids > 0);
          const result = {
            blankSamples: raw.samples.filter(row => !row.href || row.href === 'about:blank' || row.kids === 0).length,
            maxEdgeGap: Math.max(...raw.samples.map(row => row.edgeGap || 0)),
            maxHeaderShift: Math.max(...raw.samples.map(row => row.headerShift || 0)),
            maxStageShift: Math.max(...raw.samples.map(row => row.stageShift || 0)),
            maxFrameShift: Math.max(...raw.samples.map(row => row.frameShift || 0)),
            cls: raw.cls,
            targetRegressions: raw.samples.slice(first + 1).filter(row => row.href.includes(files[from])).length,
          };
          console.log('#1365 TREE_TRANSITION', width, height, theme, `${from}→${to}`, JSON.stringify(result));
          assert.equal(result.blankSamples, 0, `${width}/${theme} ${from}→${to} 빈 프레임`);
          assert.equal(result.maxEdgeGap, 0, `${width}/${theme} ${from}→${to} 가장자리 틈`);
          assert.equal(result.maxHeaderShift, 0, `${width}/${theme} ${from}→${to} 머리줄 이동`);
          assert.equal(result.maxStageShift, 0, `${width}/${theme} ${from}→${to} 무대 이동`);
          assert.equal(result.maxFrameShift, 0, `${width}/${theme} ${from}→${to} 프레임 이동`);
          assert.ok(result.cls <= 0.01, `${width}/${theme} ${from}→${to} CLS ${result.cls}`);
          assert.equal(result.targetRegressions, 0, `${width}/${theme} ${from}→${to} 이전 화면으로 되돌아감`);
          await ready(to);
          current = to;
          if (to === 'tree') {
            const style = await page.evaluate(() => {
              const frame = [...document.querySelectorAll('#view,#view-next')].find(item => !item.hidden && item.getClientRects().length > 0);
              const frameStyle = getComputedStyle(frame), stageStyle = getComputedStyle(document.querySelector('#stage'));
              return { border: frameStyle.borderTopWidth, radius: frameStyle.borderTopLeftRadius, shadow: frameStyle.boxShadow, padding: stageStyle.padding, background: frameStyle.backgroundColor, stageBackground: stageStyle.backgroundImage };
            });
            assert.equal(style.border, '0px');
            assert.equal(style.radius, '0px');
            assert.equal(style.shadow, 'none');
            assert.equal(style.padding, '0px');
            assert.equal(style.stageBackground, 'none');
            assert.doesNotMatch(style.background, /rgba\([^)]*,\s*0(?:\.0+)?\)/);
          }
        }
      } finally {
        await ctx.close();
      }
    }
    assert.deepEqual(errors, [], '페이지 오류 없음');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#1365 서재·책·지도·트리↔보드 전환은 빈 프레임·가장자리 틈·머리줄 이동·CLS 가 없다', { skip: REQUIRE ? false : (skip || 'LT_FRAME_BLANK_REQUIRE=1 일 때 실행'), timeout: 240000 }, async () => {
  assert.ok(chromium && !skip, '브라우저 준비 실패: ' + (skip || '알 수 없음'));
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  let tree = createTree({ subject: '시험', title: '전환 시험 트리', note: '첫 순간', emotion: '설렘', date: '2026-11-01', url: '' }, '2026-11-01T00:00:00.000Z');
  for (let i = 1; i < 4; i++) tree = addMoment(tree, { subject: '시험', title: `${i + 1}번째 순간`, note: '이어지는 기록', emotion: '위로', date: `2026-11-0${i + 1}`, url: '' }, tree.moments[0].id, `2026-11-0${i + 1}T00:00:00.000Z`);
  const workspace = { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: 'board-transition-test', writeSubjectBound: true, savedAt: '2026-11-29T00:00:00.000Z' };
  const files = { shelf: 'track32-bookshelf', book: 'track59-sketchbook', network: 'track56-network', tree: 'track61-tree', board: 'track58-pinboard' };
  const errors = [];
  try {
    for (const [width, height] of [[390, 844], [844, 390], [1440, 900], [2560, 1440]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(value => localStorage.setItem('lt41.theme', value), theme);
        await ctx.route('**/*', async route => {
          const url = new URL(route.request().url());
          if (url.hostname !== '127.0.0.1') return route.abort();
          if (url.pathname === '/api/workspace') return route.fulfill({ json: workspace });
          if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [] } });
          return route.continue();
        });
        const page = await ctx.newPage();
        page.on('pageerror', error => errors.push(String(error)));
        await page.goto(`${origin}/v41/?account=1#my/board`, { waitUntil: 'load', timeout: 30000 });
        const ready = async target => {
          await waitForShownScreen(page, { path: files[target], hash: `#my/${target}` }, 20000);
          await page.waitForFunction(target => {
            const frame = [...document.querySelectorAll('#view,#view-next')].find(item => !item.hidden && item.getClientRects().length);
            if (!frame?.contentDocument) return false;
            if (target === 'board') return frame.contentDocument.querySelectorAll('#cardLayer .card').length > 0 && !!frame.contentDocument.querySelector('.lt-screen-toolbar[data-screen]');
            if (target === 'network') return frame?.contentWindow?.__lt?.dots?.().length > 0;
            if (target === 'tree') return frame?.contentWindow?.__LT_TREE_VIEW__?.state?.root && frame?.contentDocument?.querySelectorAll('#cards [data-kind="moment"]').length > 0;
            return true;
          }, target, { timeout: 20000 });
          await page.waitForTimeout(300);
        };
        await ready('board');
        const measure = target => page.evaluate(async ({ target, want }) => {
          const record = { samples: [], cls: 0, start: performance.now(), done: false };
          try {
            new PerformanceObserver(list => {
              for (const entry of list.getEntries()) if (!entry.hadRecentInput) record.cls += entry.value;
            }).observe({ type: 'layout-shift', buffered: true });
          } catch {}
          const visibleFrame = () => [...document.querySelectorAll('#view,#view-next')].find(frame => !frame.hidden && frame.getClientRects().length > 0);
          const initialFrame = visibleFrame()?.getBoundingClientRect();
          const initialHeader = document.querySelector('.app-header')?.getBoundingClientRect();
          const initialStage = document.querySelector('#stage')?.getBoundingClientRect();
          const sample = () => {
            const t = performance.now() - record.start;
            const frame = visibleFrame();
            const rect = frame?.getBoundingClientRect();
            const stage = document.querySelector('#stage')?.getBoundingClientRect();
            const header = document.querySelector('.app-header')?.getBoundingClientRect();
            let href = '', text = 0, kids = -1;
            try {
              href = frame?.contentWindow?.location?.href || '';
              const doc = frame?.contentDocument;
              text = (doc?.body?.innerText || '').trim().length;
              kids = doc?.body?.children?.length ?? -1;
            } catch {}
            const edgeGap = rect && stage ? Math.max(0, rect.left - stage.left, stage.right - rect.right, rect.top - stage.top, stage.bottom - rect.bottom) : null;
            const shift = (a, b) => a && b ? Math.max(Math.abs(a.left - b.left), Math.abs(a.top - b.top), Math.abs(a.width - b.width), Math.abs(a.height - b.height)) : null;
            record.samples.push({ t, href, text, kids, edgeGap, headerShift: shift(initialHeader, header), stageShift: shift(initialStage, stage), frameShift: shift(initialFrame, rect) });
            if (!record.done) requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
          location.hash = `#my/${target}`;
          await new Promise(resolve => {
            const began = performance.now();
            let firstSeen = null;
            const tick = () => {
              const now = performance.now();
              if (firstSeen === null && record.samples.some(row => row.href.includes(want) && row.text > 0 && row.kids > 0)) firstSeen = now;
              if ((firstSeen !== null && now - firstSeen >= 1400) || now - began > 6000) {
                record.done = true;
                resolve();
              } else requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          });
          return record;
        }, { target, want: files[target] });
        let current = 'board';
        for (const [from, to] of [['board', 'shelf'], ['shelf', 'board'], ['board', 'book'], ['book', 'board'], ['board', 'network'], ['network', 'board'], ['board', 'tree'], ['tree', 'board']]) {
          if (current !== from) {
            await page.evaluate(target => { location.hash = `#my/${target}`; }, from);
            await ready(from);
          }
          const raw = await measure(to);
          const first = raw.samples.findIndex(row => row.href.includes(files[to]) && row.text > 0 && row.kids > 0);
          const result = {
            blankSamples: raw.samples.filter(row => !row.href || row.href === 'about:blank' || row.kids === 0).length,
            maxEdgeGap: Math.max(...raw.samples.map(row => row.edgeGap || 0)),
            maxHeaderShift: Math.max(...raw.samples.map(row => row.headerShift || 0)),
            maxStageShift: Math.max(...raw.samples.map(row => row.stageShift || 0)),
            maxFrameShift: Math.max(...raw.samples.map(row => row.frameShift || 0)),
            cls: raw.cls,
            targetRegressions: raw.samples.slice(first + 1).filter(row => row.href.includes(files[from])).length,
          };
          console.log('#1365 BOARD_TRANSITION', width, height, theme, `${from}→${to}`, JSON.stringify(result));
          assert.equal(result.blankSamples, 0, `${width}/${theme} ${from}→${to} 빈 프레임`);
          assert.equal(result.maxEdgeGap, 0, `${width}/${theme} ${from}→${to} 가장자리 틈`);
          assert.equal(result.maxHeaderShift, 0, `${width}/${theme} ${from}→${to} 머리줄 이동`);
          assert.equal(result.maxStageShift, 0, `${width}/${theme} ${from}→${to} 무대 이동`);
          assert.equal(result.maxFrameShift, 0, `${width}/${theme} ${from}→${to} 프레임 이동`);
          assert.ok(result.cls <= 0.01, `${width}/${theme} ${from}→${to} CLS ${result.cls}`);
          assert.equal(result.targetRegressions, 0, `${width}/${theme} ${from}→${to} 이전 화면으로 되돌아감`);
          await ready(to);
          current = to;
          if (to === 'board') {
            const style = await page.evaluate(() => {
              const frame = [...document.querySelectorAll('#view,#view-next')].find(item => !item.hidden && item.getClientRects().length > 0);
              const frameStyle = getComputedStyle(frame), stageStyle = getComputedStyle(document.querySelector('#stage'));
              return { border: frameStyle.borderTopWidth, radius: frameStyle.borderTopLeftRadius, shadow: frameStyle.boxShadow, padding: stageStyle.padding, background: frameStyle.backgroundColor, stageBackground: stageStyle.backgroundImage };
            });
            assert.equal(style.border, '0px');
            assert.equal(style.radius, '0px');
            assert.equal(style.shadow, 'none');
            assert.equal(style.padding, '0px');
            assert.equal(style.stageBackground, 'none');
            assert.doesNotMatch(style.background, /rgba\([^)]*,\s*0(?:\.0+)?\)/);
          }
        }
      } finally {
        await ctx.close();
      }
    }
    assert.deepEqual(errors, [], '페이지 오류 없음');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#1365 여덟 화면의 첫 그림 신호는 문서마다 한 번만 기록된다', {skip: !REQUIRE, timeout: 300000}, async t => {
  const {verifyViewReady} = await import('./helpers/view-ready.mjs');
  await verifyViewReady(chromium, t);
});

test('#2718 정원 390 서재 첫 진입은 첫 그림까지 자리 표시를 보인다', {skip: !REQUIRE, timeout: 50000}, async () => {
  assert.ok(chromium && !skip && existsSync(DIST_HOME), '빌드와 브라우저가 필요하다');
  const {verifyFirstShelfLoading} = await import('./helpers/view-ready.mjs');
  await verifyFirstShelfLoading(chromium);
});

test('빠른 책↔보드 전환에서 이전 문서의 준비·선택은 현재 화면을 바꾸지 않는다', {skip: !REQUIRE, timeout: 180000}, async t => {
  assert.ok(chromium && !skip, '브라우저 준비 실패: ' + (skip || '알 수 없음'));
  assert.ok(existsSync(DIST_HOME), '빌드 결과가 없다');
  const {verifyBookBoardRace} = await import('./helpers/view-ready.mjs');
  await verifyBookBoardRace(chromium, t);
});
