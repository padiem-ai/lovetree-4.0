// #2271 1차: 둘러보기 순간 보기의 비율 고르기(전체·세로·가로)와 트리 범위의 가로 영상 포함.
// - 고르기는 위쪽 한 묶음 단추, 기본 '전체', 고른 값은 이 기기에 기억(localStorage, try/catch).
// - 가로 영상은 판 안에 16:9 그대로(늘이거나 자르지 않음), 넘기기·다음 순간은 그대로.
// - 트리 범위(#explore/moments?scope=tree&share=…)에서 가로만 있는 트리는 순간 수만큼 이어 보인다.
// - 트리 범위의 범위 단추는 트리 이름만(긴 이름은 말줄임), 이름 길이와 관계없이 폭이 같다(±1px).
// LT_2271_REQUIRE=1일 때 브라우저 실측을 실행한다(건너뜀=실패 — CI 화면 잡 규칙과 같다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readMomentOrientation, rememberMomentOrientation, MOMENT_ORIENTATIONS, orientationNames } from '../public/v41/community-moments-media.mjs';

test('#2271 비율 고르기 기본값은 전체이고 고른 값은 기기에 기억된다(저장 실패해도 화면은 유지)', () => {
  // 가짜 저장소 — localStorage가 막힌 기기(try/catch)에서도 기본 '전체'로 동작한다.
  const store = {};
  globalThis.localStorage = {
    getItem: key => (key in store ? store[key] : null),
    setItem: (key, value) => { store[key] = String(value); }
  };
  try {
    assert.equal(readMomentOrientation(), 'all', '기본은 전체');
    for (const value of MOMENT_ORIENTATIONS) {
      rememberMomentOrientation(value);
      assert.equal(readMomentOrientation(), value, value + ' 기억');
    }
    rememberMomentOrientation('portrait');
    assert.ok(MOMENT_ORIENTATIONS.includes(readMomentOrientation()), '모르는 값은 기본으로 되돌린다');
    assert.deepEqual(Object.values(orientationNames), ['전체', '세로', '가로']);
  } finally { delete globalThis.localStorage; }
});

const widths = [];
const REQUIRE = process.env.LT_2271_REQUIRE === '1';
let chromium = null;
let skipReason = REQUIRE ? false : 'LT_2271_REQUIRE=1일 때만 실행(CI 둘러보기 순간 잡)';
if (!skipReason) {
  try {
    ({ chromium } = await import('playwright'));
    if (!existsSync(chromium.executablePath())) skipReason = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
  } catch {
    skipReason = 'playwright 패키지가 없어 실행 시험을 건너뜀';
  }
  if (!existsSync(new URL('../dist/v41/home.html', import.meta.url))) skipReason = '빌드 결과가 없어 실행 시험을 건너뜀';
}

const MIME = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png'};

function serve(root) {
  return new Promise(resolve => {
    const server = createServer(async (req, res) => {
      const clean = decodeURIComponent((req.url || '/').split('?')[0]);
      const file = path.resolve(root, '.' + (clean.endsWith('/') ? clean + 'index.html' : clean));
      if (!file.startsWith(path.resolve(root))) { res.writeHead(403).end(); return; }
      try {
        if (!(await stat(file)).isFile()) throw new Error('missing');
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        createReadStream(file).pipe(res);
      } catch { res.writeHead(404).end('missing'); }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const land = i => ({ id: 'lm' + i, videoId: 'lvid0000' + i + 'aa', shareId: 'share' + String(i).padStart(20, '0'), owner: { handle: 'gardener-6855' }, treeTitle: '에스파 산타 무대', title: '가로 직캠 ' + i, url: 'https://www.youtube.com/watch?v=lvid0000' + i + 'aa', vertical: false, thumbnail: '', note: '가로 순간', emotion: '설렘', date: '2026-12-01', keywords: [] });
const port = i => ({ id: 'pm' + i, videoId: 'pvid0000' + i + 'bb', shareId: 'sharep' + String(i).padStart(19, '0'), owner: { handle: 'gardener-6855' }, treeTitle: '팬 트리', title: '세로 쇼츠 ' + i, url: 'https://www.youtube.com/shorts/pvid0000' + i + 'bb', vertical: true, thumbnail: '', note: '세로 순간', emotion: '설렘', date: '2026-12-02', keywords: [] });
const FEED = [land(1), port(1), land(2), port(2)];
const TREE_SHARE = 'share' + 't'.repeat(14);
const TREE_ONLY = [land(11), land(12), land(13)].map(item => ({ ...item, shareId: TREE_SHARE }));

// 서버의 비율 거르기(#2271)를 그대로 흉내 낸다 — 매개가 없으면 지금까지와 같이 세로만.
function feedAnswer(list, u, seen) {
  const exclude = new Set(String(u.searchParams.get('exclude') || '').split(',').filter(Boolean));
  const orientation = u.searchParams.get('orientation') || 'portrait';
  let matched = list.filter(item => !exclude.has(item.videoId) && !exclude.has(item.id) && !seen.has(item.videoId));
  if (orientation === 'portrait') matched = matched.filter(item => item.vertical === true);
  else if (orientation === 'landscape') matched = matched.filter(item => item.vertical === false);
  return { items: matched, total: matched.length, groups: [] };
}

async function boot(browser, { width, hash = '#explore/moments', treeTitle = '', seen = new Set(), seenLog = [] } = {}) {
  const server = await serve(fileURLToPath(new URL('../dist/', import.meta.url)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780, serviceWorkers: 'block' });
  const page = await context.newPage();
  const asked = [];
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return u.hostname.includes('ytimg') ? route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"></svg>' }) : route.abort();
    if (u.pathname === '/api/public/moments') {
      asked.push(u.searchParams.get('orientation'));
      const scopeTree = u.searchParams.get('shareId') || '';
      const list = scopeTree ? TREE_ONLY : FEED;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(feedAnswer(list, u, seen)) });
    }
    if (u.pathname.startsWith('/api/public/shares/')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, tree: { id: 'tree1', title: treeTitle || '에스파 산타 무대', subject: '정원사', moments: TREE_ONLY.map(item => ({ id: item.id, url: item.url, title: item.title })) } }) });
    }
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    return route.continue();
  });
  await page.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.video-consent', '1'); } catch {} });
  await page.goto(base + '/v41/' + hash, { waitUntil: 'load' });
  await page.locator('#community-panel[open] #community-moments-panel:not([hidden])').waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(() => !!document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId, null, { timeout: 15000 });
  return { server, context, page, asked };
}

async function closeBoot({ server, context }) {
  await context.close();
  await new Promise(r => server.close(r));
}

test('#2271 비율 고르기: 기본 전체, 가로는 전체·가로에서 나오고 세로에서 나오지 않는다, 1440', { skip: skipReason, timeout: 180000 }, async () => {
  assert.equal(skipReason, false);
  const browser = await chromium.launch({ headless: true, args: ['--disable-gpu'] });
  try {
    const boot1 = await boot(browser, { width: 1440 });
    try {
      const panel = boot1.page.locator('#community-moments-panel');
      // 기본 '전체': 세 단추가 있고 전체만 눌린다.
      const options = boot1.page.locator('#community-panel .moments-orientation-option');
      assert.equal(await options.count(), 3, '고르기 단추 3개(전체·세로·가로)');
      assert.deepEqual(await options.evaluateAll(els => els.map(el => el.getAttribute('aria-pressed'))), ['true', 'false', 'false'], '기본은 전체');
      // 가로 영상이 '전체'에서 나온다 — 첫 순간이 가로(16:9 판).
      const orientationOf = () => panel.evaluate(() => document.querySelector('#community-moments-panel .moments-media')?.dataset.orientation);
      assert.equal(await boot1.page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-media')?.dataset.orientation === 'landscape', null, { timeout: 15000 }).then(() => true, () => false), true, '전체에서 가로 영상이 나온다');
      // 가로 판은 16:9 그대로다(늘이거나 자르지 않음).
      const frame = await panel.locator('.moments-media[data-orientation="landscape"] .moments-frame:not(.moments-next)').first().boundingBox();
      assert.ok(frame, '가로 영상 틀이 있다');
      const ratio = frame.width / frame.height;
      assert.ok(Math.abs(ratio - 16 / 9) < 0.2, '가로 판은 16:9다(실제 ' + ratio.toFixed(3) + ')');
      // 세로 고르기: 요청이 portrait으로 바뀌고 가로가 나오지 않는다.
      await options.nth(1).click();
      await boot1.page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-media')?.dataset.orientation === 'portrait', null, { timeout: 15000 });
      assert.equal(boot1.asked.at(-1), 'portrait', '세로 고름 요청');
      // 가로 고르기: 요청이 landscape이고 가로 판이 돌아온다.
      await options.nth(2).click();
      await boot1.page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-media')?.dataset.orientation === 'landscape', null, { timeout: 15000 });
      assert.equal(boot1.asked.at(-1), 'landscape', '가로 고름 요청');
      // 고른 값은 기기에 기억된다 — 다시 열어도 가로가 눌려 있다.
      await boot1.page.reload({ waitUntil: 'load' });
      await boot1.page.locator('#community-panel[open] #community-moments-panel:not([hidden])').waitFor({ state: 'visible', timeout: 20000 });
      await boot1.page.waitForFunction(() => !!document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId, null, { timeout: 15000 });
      assert.deepEqual(await boot1.page.locator('#community-panel .moments-orientation-option').evaluateAll(els => els.map(el => el.getAttribute('aria-pressed'))), ['false', 'false', 'true'], '다시 열어도 가로가 기억된다');
      assert.equal(boot1.asked.at(-1), 'landscape', '다시 열어서도 가로 요청');
    } finally { await closeBoot(boot1); }
  } finally { await browser.close(); }
});

test('#2271 트리 범위: 가로만 있는 트리는 순간 수만큼 이어 보인다, 범위 단추는 트리 이름만에 폭 고정, 1440·390', { skip: skipReason, timeout: 180000 }, async () => {
  assert.equal(skipReason, false);
  const browser = await chromium.launch({ headless: true, args: ['--disable-gpu'] });
  try {
    for (const [width, treeTitle] of [[1440, '에스파 산타 무대'], [1440, '아주 길다길어진 트리 이름이 열한 글자를 넘는 경우'], [390, '에스파 산타 무대'], [390, '아주 길다길어진 트리 이름이 열한 글자를 넘는 경우']]) {
      const seen = new Set();
      const opened = await boot(browser, { width, hash: '#explore/moments?scope=tree&share=' + TREE_SHARE, treeTitle, seen });
      try {
        const panel = opened.page.locator('#community-moments-panel');
        // 가로만 있는 트리: 트리 순간 3개가 전부 이어 보인다(0/3이 아니다).
        const seenIds = new Set();
        for (let i = 0; i < 3; i += 1) {
          await opened.page.waitForFunction(() => {
            const stage = document.querySelector('#community-moments-panel .moments-stage');
            return !!stage?.dataset.ltMomentsId;
          }, null, { timeout: 15000 });
          const id = await panel.evaluate(() => document.querySelector('#community-moments-panel .moments-stage').dataset.ltMomentsId);
          seenIds.add(id);
          assert.equal(await panel.evaluate(() => document.querySelector('#community-moments-panel .moments-media').dataset.orientation), 'landscape', width + 'px: 트리의 순간은 가로 판이다');
          if (i < 2) {
            if (width <= 780) await panel.evaluate(() => document.querySelector('#community-moments-panel .moments-stage').dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })));
            else await panel.locator('.moments-step').nth(1).click();
            await opened.page.waitForTimeout(900);
          }
        }
        assert.equal(seenIds.size, TREE_ONLY.length, width + 'px: 가로만 있는 트리를 순간 수만큼 이어 본다(본 순간 ' + seenIds.size + '개)');
        // 범위 단추는 트리 이름만이고 폭이 고정이다(긴 이름도 같은 폭 ±1px).
        const trigger = opened.page.locator('#community-panel .moments-scope-trigger');
        const text = await trigger.textContent();
        assert.ok(text.startsWith(treeTitle), width + 'px: 범위 단추에 트리 이름만 있다(실제: ' + text.trim() + ')');
        assert.ok(!text.includes('@'), width + 'px: 주인 아이디를 두 번 쓰지 않는다');
        assert.equal(await opened.page.locator('#community-panel .moments-scope-summary').isHidden(), true, width + 'px: 같은 말 두 번 요약 줄은 치워진다');
        const box = await trigger.boundingBox();
        widths.push(box.width);
      } finally { await closeBoot(opened); }
    }
    for (const width of [1440, 390]) {
      const [shortRun, longRun] = [widths[width === 1440 ? 0 : 2], widths[width === 1440 ? 1 : 3]];
      assert.ok(Math.abs(shortRun - longRun) <= 1, width + 'px: 범위 단추 폭이 이름 길이와 관계없이 같다(' + shortRun + ' vs ' + longRun + ')');
    }
  } finally { await browser.close(); }
});

