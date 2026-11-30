// #458 계약: 모바일에 늘 떠 있는 ＋ 순간 추가 단추와 ☰ 메뉴의 지금 화면 표시.
// 1) 떠 있는 단추(#mobile-add)는 모바일 폭에서 아래 오른쪽 56px 원 — 쓰기 가능한 내 기록(body.lt-fab-ok)에서만 뜬다.
//    공유·예시 화면·로그아웃·읽기 전용·창(dialog) 열림·화상 키보드(lt-kbd)에서는 숨긴다. 781px 이상에는 영향이 없다.
// 2) #987: ☰ 접기 메뉴의 지금 화면 항목에 aria-current="true"를 남기고 글자 밑줄로 표시한다.
// 3) 알림 줄(#toast)은 단추 왼쪽에 닿게 오른쪽 76px을 비워 둔다. 첫 화면 안내 줄(.hint)은 단추 자리만큼 왼쪽을 비운다.
// 4) 화면마다 아래쪽에 이미 있는 단추·탭 위로 단추를 올린다(data-fab-lift 값을 transform으로 반영).
//    지도 상세(#detail)·책 링크 창(#linkModal)이 열려 있으면 화면 아래를 덮으므로 단추도 숨긴다(lt-sheet-open).
//    첫 화면 궤도는 data-lt-fab 표시를 받아 오른쪽 아래 단추 자리를 비낀다(가로 당김 bound).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const shell = readFileSync(new URL('../public/v41/shell.mjs', import.meta.url), 'utf8');
const shellCSS = readFileSync(new URL('../public/v41/shell.css', import.meta.url), 'utf8');
const header = readFileSync(new URL('../public/v41/shell/header.mjs', import.meta.url), 'utf8');
const indexHTML = readFileSync(new URL('../public/v41/index.html', import.meta.url), 'utf8');
const orbitJS = readFileSync(new URL('../src/views/orbit.js', import.meta.url), 'utf8');

test('#458: 떠 있는 ＋ 단추가 있고, 모바일에서 아래 오른쪽 56px 원이다', () => {
  const block = shellCSS.slice(shellCSS.indexOf('이슈 458: 모바일에서 늘 떠 있는'));
  assert.match(block, /#mobile-add\{position:fixed;right:14px;bottom:calc\(12px \+ env\(safe-area-inset-bottom\)\)/, '아래 오른쪽 고정');
  assert.match(block, /width:56px;height:56px;/, '누르는 영역 56px(44px 이상)');
  assert.match(block, /@media\(max-width:780px\)/, '모바일 폭에서만');
});

test('#458: 화면별로 이미 있는 아래쪽 단추 위로 올린다', () => {
  const shelf = shellCSS.slice(shellCSS.indexOf('책장의 넘김 화살표'));
  assert.match(shelf, /@media\(max-width:780px\) and \(max-height:749px\)\{\n  body\.lt-fab-ok\[data-fab-lift="shelf"\] #mobile-add\{--fab-lift:-12px\}\n \}/, '책장은 화면이 낮을 때만 올린다(390×844는 그대로)');
});

// #987: 지금 화면 표시는 v41-screen-audit.test.mjs에서 밤·정원 두 테마의 실제 계산된 글자 밑줄과 테두리 및 나머지 항목을 검사한다.

test('#458: 알림 줄과 첫 화면 안내 줄이 단추와 겹치지 않게 자리를 피한다', () => {
  const block = shellCSS.slice(shellCSS.indexOf('이슈 458: 모바일에서 늘 떠 있는'));
  // #666: 예전에는 알림 줄이 오른쪽 76px을 비켜 섰다. 이제는 아래에 붙은 것들(링크 줄·＋ 단추·새 소식 카드)
  // 위로 통째로 올라가므로 비켜 설 필요가 없다 — 자리는 셸이 재서 --lt-toast-bottom에 넣는다.
  assert.doesNotMatch(block, /body\.lt-fab-ok #toast\{max-width/, '알림 줄이 단추를 피해 옆으로 비켜 서지 않는다');
});

import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTree, addMoment } from '../public/v41/domain.mjs';

let chromium = null;
let browserSkip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) browserSkip = 'Playwright chromium이 설치되어 있지 않아 떠 있는 단추 시험을 건너뜀';
} catch {
  browserSkip = 'playwright 패키지가 없어 떠 있는 단추 시험을 건너뜀';
}
const FAB_ROOT = fileURLToPath(new URL('../public', import.meta.url));
const FAB_TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
function fabServe() {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    for (const file of [path.join(FAB_ROOT, clean), path.join(FAB_ROOT, clean, 'index.html')]) {
      if (!file.startsWith(FAB_ROOT)) continue;
      try { if ((await stat(file)).isFile()) { res.writeHead(200, { 'content-type': FAB_TYPES[path.extname(file)] || 'application/octet-stream' }); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// 책 재생 창이나 크게 보기 창이 열려 있는 동안 떠 있는 ＋ 단추가 창 위에 보이면 안 된다.
// 창은 장(iframe) 안에 있어 셸의 dialog[open] 규칙이 닿지 않는다. 장의 대화창 상태(view-a11y의 DIALOGS)를 셸 body에 옮겨 숨긴다.
// 재생기는 바깥망 없이 실패하는 것으로 두고(재생 창은 연다), 실제 사용 경로로 연다.
async function fabSession(browser, base, { hash, frameMatch, theme = 'night' }) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
  let tree = createTree({ subject: '＋ 시험', title: '첫 장', date: '2026-11-25', emotion: '설렘', note: '시험 기록', url: 'https://www.youtube.com/watch?v=v0000000001' }, '2026-11-25T00:00:00Z');
  tree.title = '＋ 시험 책';
  for (let j = 1; j < 3; j++) tree = addMoment(tree, { subject: '＋ 시험', title: `두 번째 ${j}`, date: '2026-11-26', emotion: '설렘', note: '시험 기록', url: 'https://www.youtube.com/watch?v=v0000000001' }, tree.moments[0].id, `2026-11-26T00:00:0${j}Z`);
  await ctx.route('**/i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"></svg>' }));
  await ctx.route('**/api/youtube/oembed*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videoId: 'v0000000001', title: '영상', authorName: '채널', thumbnailUrl: '' }) }));
  await ctx.route('https://www.youtube.com/**', (r) => r.abort());
  await ctx.route('**/api/**', (r) => {
    if (/\/api\/workspace/.test(r.request().url())) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree], prefs: { theme } }, subject: 'fab-458', writeSubjectBound: true }) });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.goto(`${base}/v41/?account=1#${hash}`, { waitUntil: 'load' });
  let frame = null;
  for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find((f) => frameMatch.test(f.url())); if (!frame) await page.waitForTimeout(250); }
  assert.ok(frame, `${hash}: 화면 프레임이 열리지 않음`);
  await page.waitForTimeout(1800);
  const plusDisplay = () => page.evaluate(() => getComputedStyle(document.getElementById('mobile-add')).display);
  return { ctx, page, frame, errors, plusDisplay };
}

test('책의 재생 창이 열린 동안 ＋ 단추는 숨고, 닫으면 돌아온다 (390×844)', { skip: browserSkip || false, timeout: 180000 }, async () => {
  if (browserSkip) return;
  const server = await fabServe();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const s = await fabSession(browser, base, { hash: 'my/book', frameMatch: /track59-sketchbook/ });
    const { page, frame, plusDisplay } = s;
    assert.equal(await plusDisplay(), 'flex', '책 화면에서는 ＋ 단추가 보인다(전제)');
    await frame.locator('#playAllBtn').focus();
    await page.keyboard.press('Enter');
    await frame.waitForFunction(() => document.getElementById('playback').classList.contains('open'), null, { timeout: 8000 });
    await page.waitForTimeout(250);
    assert.equal(await plusDisplay(), 'none', '재생 창이 열려 있는 동안 ＋ 단추는 숨는다');
    await page.keyboard.press('Escape');
    await frame.waitForFunction(() => !document.getElementById('playback').classList.contains('open'), null, { timeout: 5000 });
    await page.waitForTimeout(250);
    assert.equal(await plusDisplay(), 'flex', '재생 창을 닫으면 ＋ 단추가 다시 보인다');
    // 다른 대화창(DIALOGS의 책 창들): 열린 상태(open 표식)가 되면 ＋ 단추는 숨고, 닫히면 돌아온다.
    for (const id of ['viewer', 'overview', 'branchModal']) {
      await frame.evaluate((box) => document.getElementById(box).classList.add('open'), id);
      await page.waitForTimeout(250);
      assert.equal(await plusDisplay(), 'none', `#${id}가 열려 있는 동안 ＋ 단추는 숨는다`);
      await frame.evaluate((box) => document.getElementById(box).classList.remove('open'), id);
      await page.waitForTimeout(250);
      assert.equal(await plusDisplay(), 'flex', `#${id}를 닫으면 ＋ 단추가 다시 보인다`);
    }
    assert.deepEqual(s.errors, [], `화면 오류 ${s.errors.join(' | ')}`);
    await s.ctx.close();
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

test('크게 보기 창이 열린 동안 ＋ 단추는 숨고, 책·트리·보드 화면에서 같은 규칙이다 (390×844)', { skip: browserSkip || false, timeout: 240000 }, async () => {
  if (browserSkip) return;
  const server = await fabServe();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [hash, frameMatch] of [['my/book', /track59-sketchbook/], ['my/tree', /track61-tree/], ['my/board', /track58-pinboard/]]) {
      const s = await fabSession(browser, base, { hash, frameMatch });
      const { page, frame, plusDisplay } = s;
      assert.equal(await plusDisplay(), 'flex', `${hash}: ＋ 단추가 보인다(전제)`);
      const opened = await frame.evaluate(() => { if (!window.LTMedia?.openLightbox) return false; window.LTMedia.openLightbox('https://www.youtube.com/watch?v=v0000000001', '시험 영상'); return true; });
      assert.ok(opened, `${hash}: 크게 보기 창을 열 수 있다`);
      await frame.waitForFunction(() => !!document.querySelector('.lt-lightbox'), null, { timeout: 8000 });
      await page.waitForTimeout(250);
      assert.equal(await plusDisplay(), 'none', `${hash}: 크게 보기 창이 열려 있는 동안 ＋ 단추는 숨는다`);
      await frame.evaluate(() => document.querySelector('.lt-lightbox-close')?.click());
      await frame.waitForFunction(() => !document.querySelector('.lt-lightbox'), null, { timeout: 5000 });
      await page.waitForTimeout(250);
      assert.equal(await plusDisplay(), 'flex', `${hash}: 크게 보기 창을 닫으면 ＋ 단추가 다시 보인다`);
      await s.ctx.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});
