// #791: 순간 상세에서 틱톡 Embed Player 재생(시작·끝 구간 포함).
// 실제 틱톡에는 붙지 않고 가짜 재생기 페이지가 postMessage 신호를 흉내 낸다.
// 제품 코드는 https://www.tiktok.com 출처만 받으므로, 가짜 페이지는 같은 호스트로 라우팅해
// 출처 검사를 그대로 통과시킨다. 명령 기록은 가짜 페이지가 부모 로그로 돌려준다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';

const REQUIRE = process.env.LT_791_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #791 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #791 화면 시험을 건너뜀'; }

const VIDEO_ID = '7300000000000000001';
const LONG_URL = 'https://www.tiktok.com/@artist/video/' + VIDEO_ID;
const SHORT_URL = 'https://vm.tiktok.com/ZM8abc/';

// 가짜 틱톡 재생기: 부모가 보낸 명령을 부모 로그로 돌려주고, 준비·시간·오류 신호를 쏠 수 있게 한다.
const FAKE_PLAYER = '<!doctype html><html><head><meta charset="utf-8"><title>가짜 틱톡 재생기</title></head><body><p>가짜 재생기</p><script>' +
  "window.__cmds = [];" +
  "window.addEventListener('message', e => { window.__cmds.push(e.data); parent.postMessage({ 'x-tt-log': true, data: e.data }, '*'); });" +
  "function send(t, v) { parent.postMessage({ 'x-tiktok-player': true, type: t, value: v }, '*'); }" +
  "window.__tt = { send };" +
  '</script></body></html>';

const HOST = '<!doctype html><html><head><script>window.__ttLog=[];addEventListener("message",e=>{if(e.data&&e.data["x-tt-log"])window.__ttLog.push(e.data.data);});</script><meta charset="utf-8"><link rel="stylesheet" href="/v41/identity.css"></head>' +
  '<body data-record-source="server" data-member="in"><script src="/v41/html-escape.js"></script><script type="module" src="/v41/youtube-id.mjs"></script><script src="/v41/media-rules.js"></script><script src="/v41/media-preview.js"></script><div id="host"></div></body></html>';

let server, base;
test.before(async () => { server = await serve({ '/host-tiktok-791': HOST, '/fake-tiktok-player': FAKE_PLAYER }); base = 'http://127.0.0.1:' + server.address().port; });
test.after(() => new Promise((ok) => server.close(ok)));

// iframe 요소가 보여도 Playwright의 프레임 목록에는 탐색이 시작된 뒤에야 들어간다.
// 요소만 보고 바로 찾으면 undefined가 될 수 있어 프레임 등록을 기다린다.
async function waitForPlayerFrame(page, timeout = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const frame = page.frames().find(f => f.url().includes('/player/v1/'));
    if (frame) return frame;
    await page.waitForTimeout(100);
  }
  assert.fail('틱톡 재생기 프레임을 찾지 못했다: ' + page.frames().map(f => f.url()).join(' | '));
}

async function openPage(browser, width) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.route('**/api/tiktok/oembed*', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videoId: VIDEO_ID, title: '영상', authorName: '올린 사람', thumbnailUrl: '' }) }));
  await page.route('https://www.tiktok.com/player/v1/**', route => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: FAKE_PLAYER }));
  await page.goto(base + '/host-tiktok-791', { waitUntil: 'load' });
  return { ctx, page };
}

test('#791 상세 재생: 준비 신호에 seekTo, 끝 시각 넘으면 pause, 다른 출처 신호는 무시한다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1280]) {
      const { ctx, page } = await openPage(browser, width);
      try {
        await page.evaluate((url) => {
          document.getElementById('host').innerHTML = LTMedia.markup(url, '틱톡 순간', null, 'm1', { source: 'server', owned: true }, { startSeconds: 5, endSeconds: 12 });
        }, LONG_URL);
        assert.equal(await page.locator('[data-lt-tiktok="1"]').count(), 1, width + ' 틱톡 칸');
        await page.locator('[data-lt-play]').click();
        const frameEl = page.locator('.lt-media-body iframe');
        await frameEl.waitFor({ state: 'visible', timeout: 15000 });
        const frame = await waitForPlayerFrame(page);
        await frame.waitForLoadState('load');
        await frame.waitForFunction(() => !!window.__tt, null, { timeout: 15000 });
        await frame.evaluate(() => window.__tt.send('onPlayerReady', undefined));
        await page.waitForFunction(() => document.querySelector('.lt-media-body iframe'), null, { timeout: 15000 });
        await page.evaluate(() => {
          const f = [...document.querySelectorAll('iframe')].find(x => x.src.includes('/player/v1/'));
          f.contentWindow.postMessage({ 'x-tiktok-player': true, type: 'onCurrentTime', value: { currentTime: 99, duration: 100 } }, 'https://evil.example');
        });
        await page.waitForTimeout(600);
        let cmds = await frame.evaluate(() => window.__cmds || []);
        assert.ok(!cmds.some(c => c && c.type === 'pause'), width + ' 다른 출처 신호는 무시한다');
        await frame.evaluate(() => window.__tt.send('onCurrentTime', { currentTime: 13, duration: 60 }));
        await frame.waitForFunction(() => (window.__cmds || []).some(c => c && c.type === 'pause'), null, { timeout: 15000 });
        cmds = await frame.evaluate(() => window.__cmds || []);
        assert.ok(cmds.some(c => c && c.type === 'seekTo' && c.value === 5), width + ' seekTo(5)');
        assert.ok(cmds.some(c => c && c.type === 'pause'), width + ' 끝에서 pause');
        const box = await frameEl.boundingBox();
        assert.ok(box && box.width > 0 && box.height > 0, width + ' 재생 칸 크기');
        const ratio = box.width / box.height;
        assert.ok(Math.abs(ratio - 9 / 16) < 0.05, width + ' 세로 비율 ' + ratio.toFixed(3));
        assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1, width + ' 화면 안에 든다');
        // #791 칸 크기: 넓은 화면은 화면 높이의 70% 정도(최대 약 560px), 좁은 화면은 화면 폭의 70~80%. 상세 틀 안쪽 여백(좌우 13px씩) 때문에 폭은 화면 폭에서 약 26px 빠진 값으로 잰다.
        const viewportHeight = width === 390 ? 844 : 900;
        if (width === 390) {
          const inner = width - 26;
          assert.ok(box.width >= inner * 0.7 && box.width <= inner * 0.8 + 1, width + ' 칸 폭 상세 틀 안쪽의 70~80% ' + Math.round(box.width));
        } else {
          assert.ok(box.height >= viewportHeight * 0.6 && box.height <= 575, width + ' 칸 높이 화면 높이의 70% 정도 최대 약 560px ' + Math.round(box.height));
        }
        // #791 단추 한 벌: 재생 뒤에는 재생 단추가 없고 크게 보기 단추는 재생 아래 줄 한 벌만 보인다.
        const buttons = await page.$$eval('.lt-media button', (els) => els.map((el) => {
          const r = el.getBoundingClientRect();
          const st = getComputedStyle(el);
          return { text: (el.textContent || '').trim(), play: el.hasAttribute('data-lt-play'), expand: el.hasAttribute('data-lt-expand'), ytExpand: el.classList.contains('yt-video-expand'), w: r.width, h: r.height, visible: st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0 };
        }));
        const visiblePlay = buttons.filter(b => b.play && b.visible);
        const visibleExpand = buttons.filter(b => (b.expand || b.ytExpand) && b.visible);
        assert.equal(visiblePlay.length, 0, width + ' 재생 뒤 재생 단추 없음 ' + JSON.stringify(buttons));
        assert.equal(visibleExpand.length, 1, width + ' 크게 보기 단추 한 벌 ' + JSON.stringify(buttons));
        assert.ok(visibleExpand[0].h >= 44 && visibleExpand[0].w >= 44, width + ' 크게 보기 누름 영역 44px 이상 ' + JSON.stringify(visibleExpand[0]));
        const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth, document.body.scrollWidth - window.innerWidth));
        assert.equal(overflow, 0, width + ' 가로 넘침 0');
        // #791 재생 아래 줄: 틱톡에는 YouTube 단추가 없고 원본 링크는 TikTok에서 열기 하나만 남는다.
        const ytOpenCount = await page.$$eval('.lt-media .yt-video-row a, .lt-media .yt-video-row button, .lt-media .yt-video-open', (els) => els.filter((el) => (el.textContent || '').includes('YouTube')).length);
        assert.equal(ytOpenCount, 0, width + ' 틱톡 아래 줄에 YouTube 단추 없음');
        const tiktokOpenCount = await page.$$eval('.lt-media a', (els) => els.filter((el) => (el.textContent || '').includes('TikTok에서 열기')).length);
        assert.equal(tiktokOpenCount, 1, width + ' TikTok에서 열기 링크 한 개');
        // #791 아래 줄 여백: 390에서는 아래 줄 단추가 회색 판 안쪽 여백 안에 든다.
        if (width === 390) {
          const margins = await page.evaluate(() => {
            const bodyEl = document.querySelector('.lt-media-body');
            const rowEl = document.querySelector('.yt-video-row');
            if (!bodyEl || !rowEl) return null;
            const b = bodyEl.getBoundingClientRect();
            const fromStart = document.querySelector('.lt-from-start');
            const first = rowEl.firstElementChild;
            const last = fromStart || rowEl.lastElementChild;
            return {
              bodyLeft: b.left, bodyRight: b.right,
              leftGap: first ? Math.round(first.getBoundingClientRect().left - b.left) : null,
              rightGap: last ? Math.round(b.right - last.getBoundingClientRect().right) : null,
              fromStartText: fromStart ? fromStart.textContent.trim() : '',
            };
          });
          assert.ok(margins && margins.leftGap >= 10, width + ' 아래 줄 왼쪽 여백 판 안쪽 ' + JSON.stringify(margins));
          assert.ok(margins && margins.rightGap >= 10, width + ' 아래 줄 오른쪽 여백 판 안쪽 ' + JSON.stringify(margins));
        }
        console.log('#791 tiktok detail', width, 'PASSED', JSON.stringify({ box, cmds: cmds.map(c => c && c.type) }));
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
});

test('#791 짧은 주소는 서버 조회로 번호를 얻어 재생한다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page } = await openPage(browser, 390);
    try {
      await page.evaluate((url) => {
        document.getElementById('host').innerHTML = LTMedia.markup(url, '틱톡 순간', null, 'm1', { source: 'server', owned: true }, { startSeconds: 3 });
      }, SHORT_URL);
      await page.locator('[data-lt-play]').waitFor({ state: 'visible', timeout: 15000 });
      await page.locator('[data-lt-play]').click();
      await page.waitForFunction(() => [...document.querySelectorAll('iframe')].some(x => x.src.includes('/player/v1/7300000000000000001')), null, { timeout: 15000 });
      console.log('#791 tiktok short PASSED');
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

test('#791 유튜브 상세 재생 아래 줄에는 YouTube 단추가 한 개 있다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 900, height: 700 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.route(/ytimg\.com|youtube\.com|youtube-nocookie\.com|googlevideo\.com/, (route) => route.abort());
    await page.goto(base + '/host-tiktok-791', { waitUntil: 'load' });
    await page.evaluate(() => {
      document.getElementById('host').innerHTML = LTMedia.markup('https://www.youtube.com/watch?v=h0000000001', '영상', null, 'm1', { source: 'server', owned: true });
    });
    await page.locator('[data-lt-play]').click();
    await page.locator('.lt-media-body iframe').waitFor({ state: 'attached', timeout: 15000 });
    const count = await page.$$eval('.lt-media .yt-video-row a, .lt-media .yt-video-row button, .lt-media .yt-video-open', (els) => els.filter((el) => (el.textContent || '').includes('YouTube')).length);
    assert.equal(count, 1, '유튜브 아래 줄에 YouTube 단추 한 개');
    console.log('#791 youtube open link PASSED');
    await ctx.close();
  } finally { await browser.close(); }
});

test('#791 재생기 오류가 오면 틱톡에서 열기 링크로 물러난다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page } = await openPage(browser, 390);
    try {
      await page.evaluate((url) => {
        document.getElementById('host').innerHTML = LTMedia.markup(url, '틱톡 순간', null, 'm1', { source: 'server', owned: true });
      }, LONG_URL);
      await page.locator('[data-lt-play]').click();
      const frameEl = page.locator('.lt-media-body iframe');
      await frameEl.waitFor({ state: 'visible', timeout: 15000 });
      const frame = await waitForPlayerFrame(page);
      await frame.waitForLoadState('load');
      await frame.waitForFunction(() => !!window.__tt, null, { timeout: 15000 });
      await frame.evaluate(() => window.__tt.send('onPlayerError', { errorCode: 1001, errorType: 'INVALID_VIDEO' }));
      await page.waitForFunction(() => !document.querySelector('.lt-media-body iframe') && document.body.innerText.includes('TikTok에서 열기'), null, { timeout: 15000 });
      console.log('#791 tiktok error fallback PASSED');
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});
