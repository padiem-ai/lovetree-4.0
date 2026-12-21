import { listenOnSafePort } from './helpers/safe-port.mjs';
// #467: 보드·지도 판 테마(종이/밤) 배선 및 대비(contrast) 검증 시험
// #952: 마크업·카피·셸 정규식 단정 31개를 걷어냈다. 화면 배선에서 남길 것은 하나다 —
// 배경 드롭이 실제로 열리고, 고른 값이 셸로 가며, 열린 판이 그 자리에서 바뀌는가.
// (설정 창의 '보드·지도 판' 행은 카피 고정, 밤 판 카드 대비는 v41-board-card-contrast가 실브라우저로 잰다.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FRAME_MESSAGE_TYPES, frameMessage, shouldReloadOnFrameMessage
} from '../public/v41/frame-wiring.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const PUB = path.join(ROOT, 'public');
let chromium, skip = false;
// CI(미리보기 검사)에서는 LT_BOARD_467_REQUIRE=1 — 크롬이 준비된 잡에서 건너뜀을 실패로 본다.
const REQUIRE = process.env.LT_BOARD_467_REQUIRE === '1';
try {
  ({ chromium } = await import('playwright'));
  const { existsSync } = await import('node:fs');
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 판 테마 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 판 테마 화면 시험을 건너뜀'; }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

function serve(extra = {}) {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    if (extra[clean]) { res.writeHead(200, { 'content-type': MIME['.html'] }); res.end(extra[clean]); return; }
    for (const file of [path.join(PUB, clean), path.join(PUB, clean, 'index.html')]) {
      if (path.relative(PUB, file).startsWith('..')) continue;
      try {
        if (!(await stat(file)).isFile()) continue;
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        createReadStream(file).pipe(res); return;
      } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}

const moment = (id, title) => ({ id, title, date: '2026-01-01', emotion: '설렘', note: '메모', parentId: null, url: '', x: 120, y: 120, rot: 0, color: 'rose', keywords: [] });
// 셸 흉내: 프레임이 보내는 판 테마 요청을 모은다(셸은 이 값을 저장하고 열린 프레임에 되돌려 준다).
const HOST = (view, theme = 'garden') => `<!doctype html><html lang="ko" data-lt-theme="${theme}"><head><meta charset="utf-8"><title>판 테마 호스트</title></head><body>
<script>
window.__choices=[];
const tree={id:'t1',title:'판 테마 트리',moments:[${JSON.stringify(moment('m1', '첫 순간'))},${JSON.stringify(moment('m2', '둘째 순간'))}],edges:[]};
window.LT41={source:'server',writable:true,owned:true,momentId:'m1',prefs:{},tree};
addEventListener('message',e=>{if(e.data&&e.data.type==='lt41-board-theme-choice')window.__choices.push(e.data.value)});
</script>
<iframe src="/v41/views/${view}" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>`;

async function openFrame(browser, url, re, initScript = null) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  if (initScript) await context.addInitScript(initScript);
  const problems = [];
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push('pageerror: ' + String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text().slice(0, 300)); });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  let frame = null;
  for (let i = 0; i < 80 && !frame; i++) {
    frame = page.frames().find((f) => f !== page.mainFrame() && re.test(f.url()));
    if (!frame) await page.waitForTimeout(250);
  }
  assert.ok(frame, `프레임이 열린다(${re})`);
  await page.waitForTimeout(800);
  return { context, page, frame, problems };
}

test('보드·지도 판 테마 메시지: night/paper 정규화 및 모르는 값은 paper 기본', () => {
  assert.equal(FRAME_MESSAGE_TYPES.boardTheme, 'lt41-board-theme');
  assert.deepEqual(frameMessage('boardTheme', 'night'), { type: 'lt41-board-theme', value: 'night' });
  assert.deepEqual(frameMessage('boardTheme', 'paper'), { type: 'lt41-board-theme', value: 'paper' });
  assert.deepEqual(frameMessage('boardTheme', 'invalid'), { type: 'lt41-board-theme', value: 'paper' }, '모르는 값은 기본 종이 판');
  assert.deepEqual(frameMessage('boardTheme', undefined), { type: 'lt41-board-theme', value: 'paper' });
});

test('보드·지도 판 테마 수신: 어떤 화면에서도 다시 띄우지 않는다(location.reload 없음, 인플레이스 반영)', () => {
  const msg = frameMessage('boardTheme', 'night');
  for (const screen of ['home', 'shelf', 'book', 'board', 'network']) {
    assert.equal(
      shouldReloadOnFrameMessage(screen, msg, { rendered: 'paper', mirror: 'night' }),
      false,
      `${screen}: 보드·지도 판 테마로 다시 띄우지 않고 열린 채로 그린다`
    );
  }
});

test('#2238 화면: 저장값이 없으면 배경은 테마를 따르고, 직접 고른 값은 그대로다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve({
    '/garden.html': HOST('track58-pinboard.html', 'garden'),
    '/night.html': HOST('track58-pinboard.html', 'night')
  });
  const browser = await chromium.launch();
  const contexts = [];
  try {
    for (const row of [
      { theme: 'garden', stored: null, expected: 'paper' },
      { theme: 'night', stored: null, expected: 'night' },
      { theme: 'garden', stored: 'night', expected: 'night' },
      { theme: 'night', stored: 'paper', expected: 'paper' }
    ]) {
      const init = row.stored ? `localStorage.setItem('lt41.boardTheme', ${JSON.stringify(row.stored)});` : null;
      const { context, page, frame, problems } = await openFrame(browser, `http://127.0.0.1:${server.address().port}/${row.theme}.html`, /views\/track58-pinboard/, init);
      contexts.push(context);
      const state = await frame.evaluate(() => ({ plate: document.documentElement.getAttribute('data-lt-board-theme'), saved: localStorage.getItem('lt41.boardTheme') }));
      assert.equal(state.plate, row.expected, `${row.theme} 테마, 저장값 ${row.stored ?? '없음'} → ${row.expected} 바탕`);
      assert.equal(state.saved, row.stored, '기존 저장값은 그대로 둔다');
      assert.deepEqual(problems, [], '화면 오류 없음: ' + problems.join(' | '));
      await context.close();
    }
  } finally {
    for (const context of contexts) await context.close().catch(() => {});
    await browser.close();
    server.close();
  }
});

test('#467 화면: 보드 배경 드롭에서 고른 값이 셸로 가고 판이 그 자리에서 바뀐다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const browser = await chromium.launch();
  const server = await serve({ '/host.html': HOST('track58-pinboard.html') });
  const { context, page, frame, problems } = await openFrame(browser, `http://127.0.0.1:${server.address().port}/host.html`, /views\/track58-pinboard/);
  t.after(async () => { await context.close().catch(() => {}); await browser.close(); server.close(); });
  assert.deepEqual(problems, [], '화면 오류 없음: ' + problems.join(' | '));
  assert.equal(await frame.evaluate(() => document.getElementById('boardBgBtn')?.hidden === false), true, '머리 줄에 배경 드롭이 보인다');
  await frame.click('#boardBgBtn');
  await frame.waitForSelector('#boardBgMenu:not([hidden])', { timeout: 5000 });
  const items = await frame.evaluate(() => [...document.querySelectorAll('#boardBgMenu .lt-bg-item')].map((b) => ({ bg: b.dataset.bg, label: b.textContent.trim(), checked: b.getAttribute('aria-checked') })));
  assert.deepEqual(items.map((i) => i.bg), ['auto', 'paper', 'night'], '테마 따라가기·종이·밤 세 항목');
  assert.deepEqual(items.map((i) => i.label), ['테마 따라가기', '종이', '밤']);
  assert.equal(items.filter((i) => i.checked === 'true').length, 1, '지금 고른 하나만 체크');
  // 밤을 고르면 판이 그 자리에서 바뀌고(다시 뜨지 않는다), 셸에 고른 값이 간다.
  await frame.click('#boardBgMenu .lt-bg-item[data-bg="night"]');
  await page.waitForTimeout(400);
  const night = await frame.evaluate(() => ({ attr: document.documentElement.getAttribute('data-lt-board-theme'), card: getComputedStyle(document.querySelector('#cardLayer .card')).backgroundImage.slice(0, 40) }));
  assert.equal(night.attr, 'night', '판이 밤으로 바뀐다');
  assert.match(night.card, /gradient/, '카드는 밝은 종이 카드로 남는다(밤 판 규칙)');
  assert.deepEqual(await page.evaluate(() => window.__choices), ['night'], '셸에 고른 값을 보낸다(보드가 저장소에 직접 쓰지 않는다)');
  // 종이를 고르면 다시 종이 판.
  await frame.click('#boardBgBtn');
  await frame.waitForSelector('#boardBgMenu:not([hidden])', { timeout: 5000 });
  await frame.click('#boardBgMenu .lt-bg-item[data-bg="paper"]');
  await page.waitForTimeout(400);
  assert.equal(await frame.evaluate(() => document.documentElement.getAttribute('data-lt-board-theme')), 'paper', '종이로 돌아온다');
  assert.deepEqual(await page.evaluate(() => window.__choices), ['night', 'paper']);
  assert.deepEqual(problems, [], '판을 바꾸는 동안 오류 없음');
});

test('#467 화면: 지도 도구 줄에도 같은 배경 드롭이 있고, 고른 값이 셸로 간다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const browser = await chromium.launch();
  const server = await serve({ '/host.html': HOST('track56-network.html') });
  const { context, page, frame, problems } = await openFrame(browser, `http://127.0.0.1:${server.address().port}/host.html`, /views\/track56-network/);
  t.after(async () => { await context.close().catch(() => {}); await browser.close(); server.close(); });
  assert.deepEqual(problems, [], '화면 오류 없음: ' + problems.join(' | '));
  assert.equal(await frame.evaluate(() => document.getElementById('netBgBtn')?.hidden === false), true, '지도 도구 줄에 배경 드롭이 보인다');
  await frame.click('#netBgBtn');
  await frame.waitForSelector('#netBgMenu:not([hidden])', { timeout: 5000 });
  // #951 ①: 지도의 배경 드롭은 ⋯ 메뉴 안으로 들어갔다(같은 항목 + '사용법') — 배경 항목만 골라 센다.
  const bgs = await frame.evaluate(() => [...document.querySelectorAll('#netBgMenu .lt-bg-item[data-bg]')].map((b) => b.dataset.bg));
  assert.deepEqual(bgs, ['auto', 'paper', 'night']);
  await frame.click('#netBgMenu .lt-bg-item[data-bg="night"]');
  await page.waitForTimeout(400);
  assert.deepEqual(await page.evaluate(() => window.__choices), ['night'], '지도에서도 고른 값이 셸로 간다');
});

test('#2653 화면: 보드 날짜 표기를 두 번 받아도 카드를 다시 그리지 않고, 값이 바뀌면 새 표기로 그리고 초점을 돌려준다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  const host2653 = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>보드 날짜 표기 호스트</title></head><body>
<script>
const m2653 = (id, x, y, title) => ({ id, title, date: '2026-01-02', emotion: '설렘', note: '메모', parentId: null, url: '', x, y, rot: 0, color: 'rose', keywords: [] });
const tree2653 = { id: 't1', title: '날짜 표기 트리', moments: [m2653('m1', 120, 120, '첫 순간'), m2653('m2', 470, 160, '둘째 순간')], edges: [] };
window.LT41 = { source: 'server', writable: true, owned: true, momentId: 'm1', prefs: {}, tree: tree2653 };
</script>
<iframe src="/v41/views/track58-pinboard.html" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>`;
  const server = await serve({ '/2653-host.html': host2653 });
  const browser = await chromium.launch({ headless: true });
  const sendDateStyle = (page, value) => page.evaluate(v => {
    document.querySelector('iframe').contentWindow.postMessage({ type: 'lt41-date-style', value: v }, location.origin);
  }, value);
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const label = width + '×' + height;
      const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/2653-host.html`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => {
          const d = document.querySelector('iframe')?.contentDocument;
          return d?.documentElement?.dataset?.ltBoardView === 'ready' && d.querySelectorAll('#cardLayer .card[data-id]').length >= 2;
        }, null, { timeout: 20000 });
        const frame = page.frames().find(f => /track58-pinboard/.test(f.url()));
        assert.ok(frame, label + ' — 보드 프레임이 열린다');
        await frame.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        await frame.waitForTimeout(300);
        const card = frame.locator('#cardLayer .card[data-id="m2"]');
        await frame.evaluate(() => {
          window.__b2653Card = document.querySelector('#cardLayer .card[data-id="m2"]');
          window.__b2653Card.focus({ preventScroll: true });
        });
        assert.equal(await frame.evaluate(() => document.activeElement?.dataset?.id), 'm2', label + ' — 시험 시작: 둘째 카드 초점');
        assert.ok((await card.textContent()).includes('2026. 01. 02'), label + ' — 처음 표기는 점 표기');
        await sendDateStyle(page, 'dot');
        await sendDateStyle(page, 'dot');
        await frame.waitForTimeout(250);
        assert.equal(await frame.evaluate(() => document.querySelector('#cardLayer .card[data-id="m2"]') === window.__b2653Card), true, label + ' — 같은 표기를 두 번 받아도 카드 DOM이 바뀌지 않음');
        assert.equal(await frame.evaluate(() => document.activeElement === window.__b2653Card), true, label + ' — 같은 표기 뒤에도 카드 초점 유지');
        await sendDateStyle(page, 'dash');
        await frame.waitForTimeout(250);
        assert.ok((await card.textContent()).includes('2026-01-02'), label + ' — 값이 바뀌면 날짜가 새 표기로 바뀜');
        assert.equal(await frame.evaluate(() => document.activeElement?.dataset?.id === 'm2' && document.activeElement?.classList?.contains('card')), true, label + ' — 다시 그린 뒤 초점이 카드에 돌아옴');
        await frame.evaluate(() => { window.__b2653Card = document.querySelector('#cardLayer .card[data-id="m2"]'); });
        await sendDateStyle(page, 'dash');
        await frame.waitForTimeout(250);
        assert.equal(await frame.evaluate(() => document.querySelector('#cardLayer .card[data-id="m2"]') === window.__b2653Card), true, label + ' — 바뀐 표기를 또 받아도 카드 DOM이 바뀌지 않음');
        assert.equal(await frame.evaluate(() => document.activeElement === window.__b2653Card), true, label + ' — 바뀐 표기 뒤에도 카드 초점 유지');
      } finally { await context.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});

test('#2656 화면: 보드 카드의 첫 순간 이름표는 뿌리 순간 하나에만 붙는다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  const host2656 = moments => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>첫 순간 이름표 호스트</title></head><body>
<script>
window.LT41 = { source: 'server', writable: true, owned: true, momentId: 'm1', prefs: {}, tree: { id: 't1', title: '이름표 트리', moments: ${JSON.stringify(moments)}, edges: [] } };
</script>
<iframe src="/v41/views/track58-pinboard.html" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>`;
  const m2656 = (id, parentId, x, y) => ({ id, title: '순간 ' + id.slice(1), date: '2026-01-0' + id.slice(1), emotion: '설렘', note: '메모', parentId, url: '', x, y, rot: 0, color: 'rose', keywords: [] });
  const cases = [
    ['한 줄로 이어진 트리', [m2656('m1', null, 120, 150), m2656('m2', 'm1', 470, 190), m2656('m3', 'm2', 820, 140), m2656('m4', 'm3', 1170, 200)]],
    ['가지가 있는 트리', [m2656('m1', null, 120, 150), m2656('m2', 'm1', 470, 110), m2656('m3', 'm1', 470, 300), m2656('m4', 'm2', 820, 110)]],
    ['부모 없는 순간이 여럿인 트리', [m2656('m1', null, 120, 150), m2656('m2', null, 470, 190), m2656('m3', null, 820, 140), m2656('m4', null, 1170, 200)]]
  ];
  const server = await serve(Object.fromEntries(cases.map(([label, moments], i) => ['/2656-host-' + i + '.html', host2656(moments)])));
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [i, [label]] of cases.entries()) {
      const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      try {
        const page = await context.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/2656-host-${i}.html`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => {
          const d = document.querySelector('iframe')?.contentDocument;
          return d?.documentElement?.dataset?.ltBoardView === 'ready' && d.querySelectorAll('#cardLayer .card[data-id]').length >= 4;
        }, null, { timeout: 20000 });
        const frame = page.frames().find(f => /track58-pinboard/.test(f.url()));
        assert.ok(frame, label + ' — 보드 프레임이 열린다');
        await frame.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const tagged = await frame.evaluate(() => [...document.querySelectorAll('#cardLayer .card')].filter(c => c.querySelector('.firstTag')).map(c => c.dataset.id));
        assert.deepEqual(tagged, ['m1'], label + ' — 첫 순간 이름표는 뿌리 순간 하나에만 붙는다');
      } finally { await context.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});
