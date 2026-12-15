import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import { openShellState, SHARE_ID, CONTRAST_FN } from './helpers/shell-states.mjs';

// #2251 2단계: 책 더보기 메뉴 '릴로 보기'와 구간 릴 재생을 실제 화면에서 잰다.
// 재생기는 가짜로 받아 시작·끝 값을 확인한다(실제 유튜브 재생은 하지 않는다).
const REQUIRED = process.env.LT_BOOK_REEL_2251_REQUIRE === '1';
const QA_DIR = process.env.LT_BOOK_REEL_QA_DIR || '';
let chromium, unavailable = '';
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) unavailable = '화면 시험용 브라우저가 없습니다.';
} catch { unavailable = '화면 시험용 브라우저가 없습니다.'; }
if (!existsSync(new URL('../dist/v41/home.html', import.meta.url))) unavailable = '화면 빌드가 없습니다.';

const at = (day) => '2026-11-' + String(day).padStart(2, '0') + 'T00:00:00.000Z';
const IDS = ['dQw4w9WgXcQ', '9bZkp7q19f0', 'kJQP7kiw5Fk', 'JGwWNGJdvx8'];

function reelTree() {
  let tree = createTree({ subject: '시험 트리', title: '첫 순간', note: '첫 한마디', emotion: '설렘', date: '2026-11-01', url: 'https://www.youtube.com/watch?v=' + IDS[0], startSeconds: 90, endSeconds: 100 }, at(1));
  let parent = tree.moments[0].id;
  tree = addMoment(tree, { title: '둘째 순간', note: '둘째 한마디', emotion: '설렘', date: '2026-11-02', url: 'https://www.youtube.com/watch?v=' + IDS[1] }, parent, at(2));
  parent = tree.moments.at(-1).id;
  tree = addMoment(tree, { title: '사진 순간', note: '사진 한마디', emotion: '설렘', date: '2026-11-03', url: 'https://example.com/photo.jpg' }, parent, at(3));
  parent = tree.moments.at(-1).id;
  tree = addMoment(tree, { title: '비공개 순간', note: '비공개 한마디', emotion: '설렘', date: '2026-11-04', url: 'https://youtu.be/' + IDS[2], startSeconds: 5, endSeconds: 15 }, parent, at(4));
  parent = tree.moments.at(-1).id;
  tree = addMoment(tree, { title: '다섯째 순간', note: '다섯째 한마디', emotion: '설렘', date: '2026-11-05', url: 'https://www.youtube.com/watch?v=' + IDS[3], startSeconds: 42 }, parent, at(5));
  const moments = tree.moments.map((m, i) => (i === 3 ? { ...m, visibility: 'private' } : { ...m, links: m.links || [] }));
  return { ...tree, inbox: false, createdAt: at(1), updatedAt: at(5), moments };
}

function noVideoTree() {
  let tree = createTree({ subject: '시험 트리', title: '사진 순간 하나로', note: '', emotion: '설렘', date: '2026-11-01', url: 'https://example.com/photo.jpg' }, at(1));
  return { ...tree, inbox: false, createdAt: at(1), updatedAt: at(1), moments: tree.moments.map((m) => ({ ...m, links: m.links || [] })) };
}

function emptyTree() {
  let tree = createTree({ subject: '빈 시험 트리', title: '순간', note: '', emotion: '설렘', date: '2026-11-01', url: 'https://example.com/photo.jpg' }, at(1));
  return { ...tree, inbox: false, createdAt: at(1), updatedAt: at(1), moments: [] };
}

const FAKE_INIT = [
  "window.__reelCalls = [];",
  "window.__reelState = 1;",
  "window.__reelTime = 0;",
  "window.__reelPlayer = null;",
  "class ReelFakePlayer {",
  "  constructor(host, config) {",
  "    this.config = config;",
  "    this.events = config.events || {};",
  "    const vars = config.playerVars || {};",
  "    this.host = config.host || 'https://www.youtube.com';",
  "    const iframe = document.createElement('iframe');",
  "    iframe.id = host.id || 'pbPlayer';",
  "    iframe.className = 'yt-frame';",
  "    this.iframe = iframe;",
  "  iframe.src = this.host + '/embed/' + config.videoId + '?start=' + (vars.start || 0) + '&end=' + (vars.end || 0) + '&autoplay=' + (vars.autoplay ? 1 : 0);",
  "    host.replaceWith(iframe);",
  "    window.__reelTime = vars.start || 0;",
  "    window.__reelCalls.push({type:'construct', videoId:config.videoId, start:vars.start||0, end:vars.end||0, host:config.host||''});",
  "    window.__reelPlayer = this;",
  "  }",
  "  playVideo(){ window.__reelCalls.push({type:'play'}); window.__reelState = 1; }",
  "  pauseVideo(){ window.__reelCalls.push({type:'pause'}); window.__reelState = 2; }",
  "  seekTo(s){ window.__reelCalls.push({type:'seek', value:s}); window.__reelTime = s; }",
  "  getPlayerState(){ return window.__reelState; }",
  "  getCurrentTime(){ return window.__reelTime; }",
  "  getIframe(){ return this.iframe; }",
  "  destroy(){ window.__reelCalls.push({type:'destroy'}); try { this.iframe.remove(); } catch(e) {} }",
  "  loadVideoById(args){ window.__reelCalls.push({type:'load', videoId:args.videoId, start:args.startSeconds||0, end:args.endSeconds||0}); window.__reelTime = args.startSeconds || 0; this.iframe.src = this.host + '/embed/' + args.videoId + '?start=' + (args.startSeconds||0) + '&end=' + (args.endSeconds||0) + '&autoplay=1'; }",
  "}",
  "window.YT = { Player: ReelFakePlayer };",
  "window.__reelFireState = (code) => { window.__reelState = code; const p = window.__reelPlayer; if (p && p.events.onStateChange) p.events.onStateChange({data:code}); };",
  "window.__reelFireError = (code) => { const p = window.__reelPlayer; if (p && p.events.onError) p.events.onError({data:code}); };",
].join('\n');

async function withBrowser(run) {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    return await run(browser, base);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

function bookFrameOf(page) {
  return page.frames().find((f) => /track59-sketchbook/.test(f.url()));
}

async function installFakePlayer(ctx, page) {
  await ctx.addInitScript(FAKE_INIT);
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.LT41?.source === 'server' || window.LT41?.source === 'share', null, { timeout: 30000 });
  await page.waitForTimeout(900);
}

async function openMenu(frameLocator) {
  await frameLocator.locator('.lt-toolbar-more').waitFor({ state: 'visible', timeout: 15000 });
  await frameLocator.locator('.lt-toolbar-more').click();
  const menu = frameLocator.locator('.lt-toolbar-menu');
  await menu.waitFor({ state: 'visible', timeout: 10000 });
  return menu;
}

async function reelCalls(frame) {
  return frame.evaluate(() => window.__reelCalls || []);
}

async function screenshot(page, name) {
  if (!QA_DIR) return;
  mkdirSync(QA_DIR, { recursive: true });
  await page.screenshot({ path: QA_DIR + '/' + name + '.png' });
}

test('#2251 릴: 더보기 메뉴에 릴로 보기가 있고 첫 구간을 재생한다(390·1440 × 밤·정원)', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 600000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    for (const width of [390, 1440]) {
      for (const theme of ['night', 'garden']) {
        const height = width === 390 ? 740 : 900;
        const { ctx, page } = await openShellState(browser, base, { kind: 'member', screen: 'book', width, height, theme, tree: reelTree() });
        try {
          await installFakePlayer(ctx, page);
          const frame = bookFrameOf(page);
          assert.ok(frame, `${width}/${theme}: 책 프레임이 열린다`);
          const fl = page.frameLocator('#view');
          const menu = await openMenu(fl);
          // #2374: 크기 변화 뒤에도 메뉴와 두 항목이 보이는지 본다(reflow가 메뉴를 닫지 않아야 한다).
          const curSize = page.viewportSize();
          if (curSize) await page.setViewportSize({ width: curSize.width - 10, height: curSize.height });
          await menu.waitFor({ state: 'visible', timeout: 10000 });
          const reel = menu.locator('#bookReelOpen');
          assert.equal(await reel.count(), 1, `${width}/${theme}: 릴로 보기 항목이 있다`);
          const reelBox = await reel.boundingBox();
          assert.ok(reelBox && reelBox.width > 0 && reelBox.height > 0, `${width}/${theme}: 릴 항목 상자가 0이 아니어야 합니다 — ${JSON.stringify(reelBox)}`);
          const ytBox = await menu.locator('#bookYoutubeContinue').boundingBox();
          assert.ok(ytBox && ytBox.width > 0 && ytBox.height > 0, `${width}/${theme}: 유튜브 이어 보기 항목 상자가 0이 아니어야 합니다 — ${JSON.stringify(ytBox)}`);
          assert.equal((await reel.innerText()).trim(), '릴로 보기', `${width}/${theme}: 항목 글자`);
          const order = await frame.evaluate(() => [...document.querySelector('.lt-toolbar-menu').children].map((el) => el.id));
          assert.ok(order.indexOf('bookReelOpen') >= 0 && order.indexOf('bookReelOpen') < order.indexOf('bookYoutubeContinue'),
            `${width}/${theme}: 릴 항목이 유튜브 이어 보기 위쪽이다 (${order.join(',')})`);
          await reel.click();
          await frame.waitForFunction(() => document.getElementById('playback')?.classList.contains('open'), null, { timeout: 15000 });
          await frame.waitForFunction(() => (window.__reelCalls || []).some((c) => c.type === 'construct'), null, { timeout: 15000 });
          const calls = await reelCalls(frame);
          const first = calls.find((c) => c.type === 'construct');
          assert.deepEqual({ videoId: first.videoId, start: first.start, end: first.end }, { videoId: IDS[0], start: 90, end: 100 },
            `${width}/${theme}: 첫 순간이 그 구간 시작·끝으로 재생 요청됨`);
          assert.equal(first.host, 'https://www.youtube-nocookie.com', `${width}/${theme}: youtube-nocookie 퍼가기만 쓴다`);
          const src = await frame.locator('#pbPlayer').getAttribute('src');
          assert.match(src || '', /^https:\/\/www\.youtube-nocookie\.com\/embed\//, `${width}/${theme}: 재생기 틀 주소는 nocookie`);
          assert.match(src || '', /start=90/, `${width}/${theme}: 재생기 주소 start=90`);
          assert.match(src || '', /end=100/, `${width}/${theme}: 재생기 주소 end=100`);
          const measured = await frame.evaluate(() => {
            const player = document.querySelector('#pbPlayer');
            const note = document.querySelector('#pbReelNote');
            const stage = document.querySelector('.playback-stage');
            const box = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }; };
            const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
            const p = box(player), n = box(note);
            const buttons = ['#pbPrev', '#pbToggle', '#pbNext', '#pbCloseBottom'].map((sel) => ({ sel, ...box(document.querySelector(sel)) }));
            return {
              noteText: note.textContent,
              noteHidden: note.hidden,
              noteBelowPlayer: n.top >= p.bottom - 0.5,
              noteOverlap: overlap(p, n),
              stageOverlapButtons: buttons.map((b) => overlap(box(stage), b)),
              buttons,
            };
          });
          assert.equal(measured.noteHidden, false, `${width}/${theme}: 릴 설명이 보인다`);
          assert.match(measured.noteText, /첫 순간/, `${width}/${theme}: 지금 순간 제목이 재생기 아래에 있다`);
          assert.match(measured.noteText, /첫 한마디/, `${width}/${theme}: 지금 순간 한마디가 재생기 아래에 있다`);
          assert.equal(measured.noteBelowPlayer, true, `${width}/${theme}: 설명이 재생기 아래쪽이다`);
          assert.equal(measured.noteOverlap, 0, `${width}/${theme}: 설명과 재생기가 겹치지 않는다`);
          assert.deepEqual(measured.stageOverlapButtons, [0, 0, 0, 0], `${width}/${theme}: 단추가 영상 위에 있지 않다`);
          for (const b of measured.buttons) assert.ok(b.height >= 44, `${width}/${theme}: ${b.sel} 누름 영역 44px 이상 (${b.height})`);
          for (const sel of ['#pbReelNote', '#pbPrev', '#pbToggle', '#pbNext', '#pbCloseBottom']) {
            const contrast = await frame.evaluate(CONTRAST_FN, sel);
            assert.ok(contrast && contrast.ratio >= 4.5, `${width}/${theme}: ${sel} 대비 4.5 이상 (${contrast && contrast.ratio})`);
          }
          await screenshot(page, `reel-${width}-${theme}`);
        } finally {
          await ctx.close();
        }
      }
    }
  });
});

test('#2251 릴: 끝나면 다음으로, 이전·멈춤·Esc, 재생 불가 건너뜀과 끝 화면(390 밤)', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    const { ctx, page } = await openShellState(browser, base, { kind: 'member', screen: 'book', width: 390, height: 740, theme: 'night', tree: reelTree() });
    try {
      await installFakePlayer(ctx, page);
      const frame = bookFrameOf(page);
      assert.ok(frame, '책 프레임이 열린다');
      const fl = page.frameLocator('#view');
      // 첫 진입 CLS: 레이아웃 이동 합이 0.01 이하여야 한다.
      await frame.evaluate(() => {
        window.__reelCls = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) if (!e.hadRecentInput) window.__reelCls += e.value;
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await frame.waitForTimeout(300);
      await frame.evaluate(() => { window.__reelCls = 0; });
      const menu = await openMenu(fl);
      await menu.locator('#bookReelOpen').click();
      await frame.waitForFunction(() => (window.__reelCalls || []).some((c) => c.type === 'construct'), null, { timeout: 15000 });
      await frame.waitForTimeout(1200);
      const cls = await frame.evaluate(() => window.__reelCls);
      assert.ok(cls <= 0.01, `첫 진입 CLS 0.01 이하 (실제 ${cls})`);
      const items = await frame.evaluate(() => window.__TRACK59__?.playbackItems?.().map((i) => [i.videoId, i.start, i.end]));
      assert.deepEqual(items, [[IDS[0], 90, 100], [IDS[1], 0, 30], [IDS[3], 42, 72]],
        '릴 목록은 책 순서로 구간만 담고 비공개·사진 순간을 뺀다');
      assert.match(await frame.locator('#pbMeta').innerText(), /1 \/ 3/, '첫 순간 표시');
      // 끝나면 다음 순간으로
      await frame.evaluate(() => window.__reelFireState(0));
      await frame.waitForFunction(() => (window.__reelCalls || []).some((c) => c.type === 'load' && c.videoId === '9bZkp7q19f0' && c.start === 0 && c.end === 30), null, { timeout: 10000 });
      assert.match(await frame.locator('#pbMeta').innerText(), /2 \/ 3/, '끝나면 둘째 순간으로 간다');
      // 멈춤·재생
      await frame.locator('#pbToggle').click();
      await frame.waitForFunction(() => (window.__reelCalls || []).some((c) => c.type === 'pause'), null, { timeout: 10000 });
      await frame.locator('#pbToggle').click();
      await frame.waitForFunction(() => (window.__reelCalls || []).filter((c) => c.type === 'play').length >= 2, null, { timeout: 10000 });
      await frame.waitForTimeout(650);
      // 다음·이전
      await frame.locator('#pbNext').click();
      await frame.waitForFunction(() => (window.__reelCalls || []).some((c) => c.type === 'load' && c.videoId === 'JGwWNGJdvx8' && c.start === 42 && c.end === 72), null, { timeout: 10000 });
      await frame.waitForTimeout(650);
      await frame.locator('#pbPrev').click();
      await frame.waitForFunction(() => (window.__reelCalls || []).filter((c) => c.type === 'load' && c.videoId === '9bZkp7q19f0').length >= 2, null, { timeout: 10000 });
      // 재생 불가 흉내 → 건너뜀
      await frame.evaluate(() => window.__reelFireError(150));
      await frame.waitForFunction(() => (window.__reelCalls || []).filter((c) => c.type === 'load' && c.videoId === 'JGwWNGJdvx8').length >= 2, null, { timeout: 10000 });
      const skipText = await frame.evaluate(() => {
        const el = document.querySelector('#pbSkipCount');
        return { hidden: el.hidden, text: el.textContent };
      });
      assert.equal(skipText.hidden, false, '건너뜀 수를 보인다');
      assert.match(skipText.text, /1개/, `건너뜀 수가 끝 화면에 남는다 (${skipText.text})`);
      await screenshot(page, 'reel-skip-390-night');
      await frame.waitForTimeout(650);
      // 마지막 순간이 끝나면 끝 화면 + 건너뜀 수 유지
      await frame.evaluate(() => window.__reelFireState(0));
      await frame.waitForFunction(() => !document.querySelector('#pbDone').hidden, null, { timeout: 10000 });
      const doneSkip = await frame.evaluate(() => document.querySelector('#pbSkipCount').textContent);
      assert.match(doneSkip, /1개/, '끝 화면에서도 건너뜀 수가 남는다');
      const doneStatus = await frame.locator('#pbStatus').innerText();
      assert.match(doneStatus, /마지막 순간까지 봤어요/, '마지막 순간 뒤 끝 안내를 보여 준다');
      await screenshot(page, 'reel-done-390-night');
      // Esc로 끝내기
      await frame.locator('#pbClose').focus();
      await frame.locator('#pbClose').press('Escape');
      await frame.waitForFunction(() => !document.querySelector('#playback').classList.contains('open'), null, { timeout: 10000 });
    } finally {
      await ctx.close();
    }
  });
});

test('#2251 릴: 영상 순간이 없거나 순간이 0개인 트리에는 항목이 없다(390)', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 240000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    for (const [label, tree] of [['영상 없음', noVideoTree()], ['순간 0개', emptyTree()]]) {
      const { ctx, page } = await openShellState(browser, base, { kind: 'member', screen: 'book', width: 390, height: 740, theme: 'night', tree });
      try {
        if (label === '순간 0개') {
          const frame = bookFrameOf(page);
          if (frame) {
            const count = await frame.evaluate(() => document.querySelectorAll('#bookReelOpen').length);
            assert.equal(count, 0, '순간이 0개면 릴 항목이 없어야 한다');
            const items = await frame.evaluate(() => window.__TRACK59__?.playbackItems?.() || []);
            assert.deepEqual(items, [], '순간이 0개면 릴 목록이 비어 있다');
          }
          assert.equal(await page.locator('#playback.open').count(), 0, '순간이 0개면 릴 재생기가 열리지 않는다');
          continue;
        }
        const frame = bookFrameOf(page);
        assert.ok(frame, '책 프레임이 열린다');
        const count = await frame.evaluate(() => document.querySelectorAll('#bookReelOpen').length);
        assert.equal(count, 0, '영상 순간이 없으면 릴 항목이 없어야 한다');
      } finally {
        await ctx.close();
      }
    }
  });
});

test('#2251 릴: 남의 비공개 공유는 릴 주소로 들어와도 열리지 않는다(390)', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 240000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    const { ctx, page } = await openShellState(browser, base, { kind: 'member', screen: 'book', width: 390, height: 740, theme: 'night', tree: reelTree(), shareDenied: true });
    try {
      await page.goto(base + '/v41/#share/' + SHARE_ID + '/book?reel=1', { waitUntil: 'load' });
      await page.waitForFunction(() => {
        const empty = document.querySelector('#empty');
        return empty && !empty.hidden && /이 공유는 볼 수 없어요/.test(empty.textContent);
      }, null, { timeout: 30000 });
      const shown = await page.evaluate(() => ({
        title: document.querySelector('#empty h1')?.textContent || '',
        detail: document.querySelector('#empty p')?.textContent || '',
        playback: document.querySelectorAll('#playback.open').length,
      }));
      assert.match(shown.title, /이 공유는 볼 수 없어요/, '비공개 공유는 릴 주소로도 열리지 않는다');
      assert.match(shown.detail, /비공개/, '비공개라서 볼 수 없다고 알린다');
      assert.equal(shown.playback, 0, '재생기가 열리지 않는다');
    } finally {
      await ctx.close();
    }
  });
});

test('#2251 릴: 공유 릴 주소로 바로 들어가면 같은 순서로 열린다(390 밤)', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    const { ctx, page } = await openShellState(browser, base, { kind: 'share', screen: 'book', width: 390, height: 740, theme: 'night', tree: reelTree() });
    try {
      await ctx.addInitScript(FAKE_INIT);
      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction(() => window.LT41?.source === 'share', null, { timeout: 30000 });
      await page.goto(base + '/v41/#share/' + SHARE_ID + '/book?reel=1', { waitUntil: 'load' });
      await page.waitForFunction(() => window.LT41?.source === 'share', null, { timeout: 30000 });
      const frame = bookFrameOf(page);
      assert.ok(frame, '방문 책 프레임이 열린다');
      await frame.waitForFunction(() => document.getElementById('playback')?.classList.contains('open'), null, { timeout: 20000 });
      await frame.waitForFunction(() => (window.__reelCalls || []).some((c) => c.type === 'construct'), null, { timeout: 15000 });
      const calls = await reelCalls(frame);
      const first = calls.find((c) => c.type === 'construct');
      assert.deepEqual({ videoId: first.videoId, start: first.start, end: first.end }, { videoId: IDS[0], start: 90, end: 100 },
        '주소로 들어오면 첫 순간 구간으로 열린다');
      const items = await frame.evaluate(() => window.__TRACK59__?.playbackItems?.().map((i) => [i.videoId, i.start, i.end]));
      assert.deepEqual(items, [[IDS[0], 90, 100], [IDS[1], 0, 30], [IDS[3], 42, 72]],
        '주소로 들어오면 같은 순서다');
      assert.match(page.url(), /reel=1/, '릴 표시가 주소에 남는다');
      await screenshot(page, 'reel-visit-390-night');
    } finally {
      await ctx.close();
    }
  });
});
