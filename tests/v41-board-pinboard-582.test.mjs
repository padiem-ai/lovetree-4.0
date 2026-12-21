import { listenOnSafePort } from './helpers/safe-port.mjs';
// #582: 보드를 핀보드로 — 실행 계약.
// 1) 배치: 관계(treeSpread) 대신 날짜 최신순 바둑판. 26순간 평평한 트리에서 겹침 0·빈 칸 비율,
//    칸 수는 화면 폭이 정한다(1440 4칸, 390 1칸). 글자 기준선(#548)은 v41-font-floor-548가 검사한다.
// 2) 꽂기: 카드를 끌어 다른 빈 칸에 꽂고 기존 저장 방식(lt41-board-sync의 x·y) 그대로 저장,
//    '정렬 되돌리기'로 날짜순 바둑판 복귀.
// 3) 줄 없음: threads·핀 연결·'이어진 이유' 창이 보드에서 사라졌다.
// 4) 순간 상세: '지도에서 관계 보기' 단추가 셸 화면 이동 메시지를 보낸다. #583의 다음·이전 단추는 유지.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { createGzip } from 'node:zlib';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

globalThis.window = globalThis;
import '../public/v41/html-escape.mjs'; // A-15: 글자 막기 정본을 먼저 등록한다.
await import('../public/v41/views/board/board-model.js');
const LT58Model = globalThis.LT58Model;

const REQUIRE = process.env.LT_BOARD_582_REQUIRE === '1';
const ROOT = path.resolve(process.env.LT_BOARD_582_ROOT || fileURLToPath(new URL('../public', import.meta.url)));
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  const { existsSync } = await import('node:fs');
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 핀보드 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 핀보드 시험을 건너뜀'; }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

const read = (file) => fs.readFileSync(new URL(`../public/v41/${file}`, import.meta.url), 'utf8');

// 26순간 평평한 트리: 전부 한 뿌리의 자식(별 모양) — 관계 배치가 어려웠던 모양. 자리 저장 없음.
const starTree = (n) => {
  const moments = Array.from({ length: n }, (_, i) => ({
    id: 's' + i, title: '모은 순간 ' + (i + 1), date: '2026-0' + ((i % 9) + 1) + '-1' + (i % 9), emotion: '설렘', note: '메모 ' + (i + 1),
    parentId: i ? 's0' : null, relation: '', url: i ? 'https://youtu.be/dQw4w9WgXcQ' : '', x: null, y: null, rot: 0, color: 'violet', keywords: []
  }));
  const edges = [];
  for (let i = 1; i < n; i++) edges.push({ id: 'e' + i, kind: 'parent', from: 's0', to: 's' + i, reason: '' });
  return { id: 'star' + n, title: '모아둔 ' + n, moments, edges };
};

function serve(extra = {}) {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    if (extra[clean]) { res.writeHead(200, { 'content-type': MIME['.html'] }); res.end(extra[clean]); return; }
    for (const file of [path.join(ROOT, clean), path.join(ROOT, clean, 'index.html')]) {
      if (path.relative(ROOT, file).startsWith('..')) continue;
      try {
        if (!(await stat(file)).isFile()) continue;
        const type = MIME[path.extname(file)] || 'application/octet-stream';
        // Slow-network measurements use compressed static text, as on Pages.
        const gzip = process.env.LT_BOARD_582_SLOW === '1' && /^(text\/|application\/json)/.test(type);
        res.writeHead(200, { 'content-type': type, ...(gzip ? { 'content-encoding': 'gzip' } : {}) });
        const stream = createReadStream(file);
        (gzip ? stream.pipe(createGzip()) : stream).pipe(res); return;
      } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}

const hostHTML = (tree) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>보드 호스트</title><style>html,body{margin:0;overflow:hidden}iframe{display:block}</style></head><body data-member="in" data-record-source="server">
<script>window.LT41={source:'server',writable:true,owned:true,momentId:${JSON.stringify(tree.moments[0].id)},prefs:{},tree:${JSON.stringify(tree)}};window.LT41_MESSAGES=[];
addEventListener('message', (e) => {
  if (e.origin !== location.origin || !e.data?.type) return;
  const { type, momentId, treeId, moments, requestId } = e.data;
  window.LT41_MESSAGES.push({ type, momentId, treeId, n: moments?.length });
  if (type === 'lt41-board-sync' && requestId) {
    e.source?.postMessage({ type: 'lt41-board-saved', ok: true, requestId }, location.origin);
  }
});</script>
<iframe src="/v41/views/track58-pinboard.html" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe></body></html>`;

const YT_THUMB_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#8a7a92"/><path d="M700 350 L700 850 L1050 600 Z" fill="#fff"/></svg>';

async function openHost(browser, url, { width, height } = {}) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
  await context.route('**/i.ytimg.com/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: YT_THUMB_SVG }));
  const problems = [];
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push('pageerror: ' + String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text().slice(0, 300)); });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  let frame = null;
  for (let i = 0; i < 80 && !frame; i++) {
    frame = page.frames().find((f) => f !== page.mainFrame() && /views\/track58-pinboard/.test(f.url()));
    if (!frame) await page.waitForTimeout(250);
  }
  assert.ok(frame, '보드 프레임이 열린다');
  try {
    await frame.waitForSelector('#cardLayer .card', { timeout: 20000 });
    // 고정 대기 1500ms 대신 시작 자리 적용이 끝난 신호(ltBoardView ready)를 기다린다 — 판이 보인 뒤 자리 다시 쓰기가 없는 것은 #2047 시험이 보장한다.
    await frame.waitForFunction(() => document.documentElement.dataset.ltBoardView === 'ready', null, { timeout: 20000 });
  } catch (e) {
    throw new Error(`보드 화면이 열리지 않았다(${width}×${height}): ${String(e).slice(0, 200)} / 화면 문제: ${problems.join(' | ') || '없음'}`);
  }
  await frame.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return { context, page, frame, problems };
}

// 화면 좌표 기준 겹침·칸 수·빈 칸 비율.
const geometry = (frame) => frame.evaluate(() => {
  const cards = [...document.querySelectorAll('#cardLayer .card')].map((c) => ({ id: c.dataset.id, x: c.offsetLeft, y: c.offsetTop, w: c.offsetWidth, h: c.offsetHeight, featured: c.classList.contains('isFeatured') }));
  let pairs = 0;
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
    const a = cards[i], b = cards[j];
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox > 2 && oy > 2) pairs++;
  }
  const cols = [...new Set(cards.map((c) => c.x))].sort((a, b) => a - b);
  const slots = cards.length ? cols.length * ([...new Set(cards.map((c) => c.y))].length) : 0;
  const rest = cards.filter(card => !card.featured);
  const restCols = [...new Set(rest.map((c) => c.x))].length;
  const restRows = [...new Set(rest.map((c) => c.y))].length;
  const restFilledRatio = rest.length ? rest.length / (restCols * restRows) : 1;
  return { n: cards.length, pairs, cols: cols.length, filledRatio: cards.length ? cards.length / slots : 0, restFilledRatio, threads: document.querySelectorAll('svg.threads,.threadGroup').length };
});

// #952: 줄·핀 연결·이유 창·배치 전환·상세 지도 단추·시네마 비트를 소스 글자로 고정하던 30개 단정을 걷어냈다.
// 화면에서 남길 것(줄 요소 0·연결 창 0·배치 전환 단추·지도 메시지)은 아래 실브라우저 시험이 직접 잰다.
test('#582 화면: 모아둔 순간 26(평평한 트리) — 1440 4칸·390 featured+2칸, 겹침 0, 빈 칸 비율, 줄 요소 0', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(26);
  const server = await serve({ '/__host-582.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [w, h, cols] of [[1440, 900, 4], [390, 844, 3]]) {
      const { context, frame, problems } = await openHost(browser, `${base}/__host-582.html`, { width: w, height: h });
      const g = await geometry(frame);
      assert.equal(g.n, 26, `${w}: 순간 26장이 모두 꽂힌다`);
      assert.equal(g.pairs, 0, `${w}: 겹친 카드 쌍 0`);
      assert.equal(g.cols, cols, `${w}: 칸 수는 화면 폭이 정한다(${cols}칸)`);
      const filledRatio = w === 390 ? g.restFilledRatio : g.filledRatio;
      assert.ok(filledRatio >= 0.9, `${w}: 빈 칸 비율 ${(filledRatio * 100).toFixed(0)}% — 바둑판은 구멍 없이 채운다`);
      assert.equal(g.threads, 0, `${w}: 줄 요소 0개`);
      const gone = await frame.evaluate(() => ['threadSvg', 'whyModal', 'whyBubble', 'postAdd', 'pathModeBtn'].filter((id) => document.getElementById(id)).length);
      assert.equal(gone, 0, `${w}: #582에서 치운 연결 요소가 화면에 없다`);
      const modes = await frame.evaluate(() => [...document.querySelectorAll('[data-board-mode]')].map((b) => ({ mode: b.dataset.boardMode, text: b.textContent.trim(), shown: b.offsetParent !== null })));
      assert.deepEqual(modes.map((m) => m.mode), ['date', 'mine'], `${w}: 날짜순·내 배치 전환이 보인다`);
      assert.deepEqual(modes.map((m) => m.shown), [true, true], `${w}: 두 단추가 화면에 보인다`);
      assert.equal(problems.length, 0, `${w}: 화면 문제 없음 (${problems.join(' | ') || '없음'})`);
      await context.close();
    }
  } finally { await browser.close(); server.close(); }
});

test('#2238 화면: 판은 화면 끝까지, 첫 내 배치 안내는 닫으면 한 번만', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(26);
  const server = await serve({ '/__host-2238.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const { context, page, frame } = await openHost(browser, `${base}/__host-2238.html`, { width, height });
      const closed = await frame.evaluate(() => {
        const r = document.getElementById('viewport').getBoundingClientRect();
        const cards = [...document.querySelectorAll('#cardLayer .card')].map(card => card.getBoundingClientRect());
        return {
          right: r.right,
          width: r.width,
          controls: document.getElementById('boardControls').getBoundingClientRect().right,
          cardRight: cards.length ? Math.max(...cards.map(card => card.right)) : 0,
          reserve: innerWidth >= 1200 ? (document.querySelector('.detail').getBoundingClientRect().width || 0) + 32 : 0
        };
      });
      // #2238(CTO 2차): 판(#viewport)은 상세 여닫음과 무관하게 언제나 화면 전체 폭이다.
      assert.ok(Math.abs(closed.right - width) <= 1, `${width}: 판은 화면 끝까지 이어진다(${closed.right})`);
      // #2238(대표 결정 12-06 23:06): 상세가 닫혀 있으면 카드 자리도 판 전체 폭이다 — 오른쪽에 빈 바탕을 두지 않는다.
      assert.ok(Math.abs(closed.controls - width) <= 1, `${width}: 닫힘의 카드 자리는 판 전체 폭이다(${closed.controls})`);
      assert.ok(width < 1200 || closed.cardRight <= width - 8, `${width}: 카드 묶음 오른쪽 끝이 판 안쪽 여백 안이다(${closed.cardRight})`);
      // 화면 폭을 바꿔도 저장 자리(lt41-board-sync)를 다시 쓰지 않는다.
      await page.evaluate(() => { window.LT41_MESSAGES.length = 0; });
      await page.setViewportSize({ width: width === 390 ? 360 : 1280, height });
      await page.waitForTimeout(1200);
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(1200);
      assert.equal(await page.evaluate(() => window.LT41_MESSAGES.filter(m => m.type === 'lt41-board-sync').length), 0, `${width}: 폭이 변해도 카드 저장 자리를 다시 쓰지 않는다`);
      // #2238(대표 결정 12-06 23:06): 상세를 열고 닫아 보이는 배치만 바뀌고, 저장된 카드 자리(내 배치 값)는 그대로다.
      const savedBefore = await page.evaluate(() => JSON.stringify(window.LT41.tree.moments.map(m => [m.id, m.x, m.y])));
      await page.evaluate(() => { window.LT41_MESSAGES.length = 0; });
      await frame.evaluate(() => { selectMoment('s1', true); });
      await frame.waitForFunction(() => document.querySelector('#detail')?.classList.contains('open'));
      await page.waitForTimeout(600);
      const opened = await frame.evaluate(() => {
        const detail = document.querySelector('#detail').getBoundingClientRect();
        const area = document.querySelector('#viewport').getBoundingClientRect();
        const cards = [...document.querySelectorAll('.card')].map(c => c.getBoundingClientRect());
        const visible = cards.filter(r => r.right > area.left && r.left < area.right && r.bottom > area.top && r.top < area.bottom);
        return {
          overlap: visible.filter(r => r.left < detail.right && r.right > detail.left && r.top < detail.bottom && r.bottom > detail.top).length,
          minWidth: Math.min(9999, ...visible.map(r => r.width)),
          controls: document.getElementById('boardControls').getBoundingClientRect().right
        };
      });
      assert.ok(width < 1200 || opened.overlap === 0, `${width}: 상세 판이 열리면 카드가 판 밑에 숨지 않는다(겹침 ${opened.overlap})`);
      assert.ok(width < 1200 || opened.minWidth >= 120, `${width}: 카드는 읽을 수 있는 폭(${Math.round(opened.minWidth)}px)`);
      assert.ok(width < 1200 || Math.abs(opened.controls - (width - closed.reserve)) <= 1, `${width}: 상세가 열리면 카드 자리가 상세 판만큼 좁아진다(${opened.controls})`);
      await frame.evaluate(() => document.querySelector('#detailClose').click());
      await frame.waitForFunction(() => !document.querySelector('#detail').classList.contains('open'));
      await page.waitForTimeout(600);
      assert.equal(await page.evaluate(() => JSON.stringify(window.LT41.tree.moments.map(m => [m.id, m.x, m.y]))), savedBefore,
        `${width}: 상세를 여닫아도 저장된 카드 자리는 그대로다`);
      assert.equal(await page.evaluate(() => window.LT41_MESSAGES.filter(m => m.type === 'lt41-board-sync').length), 0,
        `${width}: 상세를 여닫아도 카드 자리를 다시 저장하지 않는다`);
      const reopened = await frame.evaluate(() => document.getElementById('viewport').getBoundingClientRect().right);
      assert.ok(Math.abs(reopened - width) <= 1, `${width}: 상세를 닫으면 판이 다시 화면 끝까지(${reopened})`);
      await frame.locator('[data-board-mode="mine"]').click();
      await frame.waitForSelector('#toast.boardModeGuide.show');
      // .show 전환(변형 아래 20px → 0)이 끝난 뒤 자리를 잰다 — 도는 중에 재면 안내가 화면 밖으로 나온 것처럼 보인다.
      // 휴대폰(700px 미만)은 가로 -50% 오프셋이 남으니 아래 성분(끝)이 0이 된 때를 기다린다.
      await frame.waitForFunction(() => { const m = getComputedStyle(document.getElementById('toast')).transform; return m === 'none' || /,\s*0\)$/.test(m); }, null, { timeout: 5000 });
      await page.waitForTimeout(200);
      // #2238(CTO 2차 3번): 안내가 떠 있는 동안에는 단추 설명 말풍선을 겹쳐 띄우지 않는다.
      assert.ok(await frame.evaluate(() => { const b = document.getElementById('lt-tip-bubble'); return !b || b.hidden; }),
        `${width}: 안내가 떠 있는 동안 단추 설명을 띄우지 않는다`);
      const guide = await frame.evaluate(() => {
        const el = document.getElementById('toast'), g = el.getBoundingClientRect();
        const obstacles = [...document.querySelectorAll('.lt-screen-toolbar, #boardControls .toolbar, #boardControls .cinemaBtn, #detail.open')]
          .filter(node => node.getClientRects().length).map(node => node.getBoundingClientRect());
        return {
          text: el.querySelector('span')?.textContent,
          closeButtons: el.querySelectorAll('button').length,
          inside: g.left >= 0 && g.top >= 0 && g.right <= innerWidth && g.bottom <= innerHeight,
          overlaps: obstacles.some(r => g.left < r.right && g.right > r.left && g.top < r.bottom && g.bottom > r.top)
        };
      });
      assert.equal(guide.text, '카드를 끌어서 내 마음대로 놓아 보세요. 되돌리기로 한 단계씩 되돌릴 수 있어요.', `${width}: 이슈에 적힌 안내 문구`);
      assert.equal(guide.closeButtons, 1, `${width}: 닫기 단추 하나`);
      assert.equal(guide.inside, true, `${width}: 안내가 화면 안에 있다`);
      assert.equal(guide.overlaps, false, `${width}: 안내가 도구 줄·상세 판을 가리지 않는다`);
      await frame.getByRole('button', { name: '안내 닫기' }).click();
      await frame.waitForFunction(() => !document.getElementById('toast').classList.contains('boardModeGuide'));
      await page.reload({ waitUntil: 'domcontentloaded' });
      const returned = await openFrameAfter(page);
      await returned.waitForSelector('#cardLayer .card', { timeout: 20000 });
      await returned.locator('[data-board-mode="date"]').click();
      await returned.waitForTimeout(300);
      await returned.locator('[data-board-mode="mine"]').click();
      await returned.waitForTimeout(500);
      assert.equal(await returned.locator('#toast.boardModeGuide.show').count(), 0, `${width}: 닫은 안내는 다시 나타나지 않는다`);
      // '내 배치'에서 상세를 여닫아도 사람이 놓은 자리(저장값)는 그대로다.
      const mineSaved = await page.evaluate(() => JSON.stringify(window.LT41.tree.moments.map(m => [m.id, m.x, m.y])));
      await page.evaluate(() => { window.LT41_MESSAGES.length = 0; });
      await returned.evaluate(() => { const id = document.querySelector('#cardLayer .card')?.dataset.id; if (id) selectMoment(id, true); });
      assert.equal(await returned.locator('#detail.open').count(), 1, `${width}: 내 배치에서도 순간을 고르면 상세가 열린다`);
      await returned.locator('#detailClose').click();
      await returned.waitForTimeout(600);
      assert.equal(await page.evaluate(() => JSON.stringify(window.LT41.tree.moments.map(m => [m.id, m.x, m.y]))), mineSaved,
        `${width}: 내 배치에서 상세를 여닫아도 저장된 카드 자리는 그대로다`);
      assert.equal(await page.evaluate(() => window.LT41_MESSAGES.filter(m => m.type === 'lt41-board-sync').length), 0,
        `${width}: 내 배치에서 상세를 여닫아도 카드 자리를 다시 저장하지 않는다`);
      await context.close();
    }
  } finally { await browser.close(); server.close(); }
});

async function openFrameAfter(page) {
  let frame = null;
  for (let i = 0; i < 120 && !frame; i++) {
    frame = page.frames().find(f => f !== page.mainFrame() && /views\/track58-pinboard/.test(f.url()));
    if (!frame) await page.waitForTimeout(250);
  }
  assert.ok(frame, '다시 보드가 열린다');
  return frame;
}

test('#582 화면: 끌어 꽂기 — 빈 칸에 스냅되고 저장 방식은 그대로다(x·y를 lt41-board-sync로)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(26);
  const server = await serve({ '/__host-582b.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame, problems } = await openHost(browser, `${base}/__host-582b.html`, { width: 1440, height: 900 });
    // 보이는 카드를 골라 다른 칸의 중심으로 끌어 꽂는다.
    const from = await frame.evaluate(() => {
      for (const c of document.querySelectorAll('#cardLayer .card')) {
        const r = c.getBoundingClientRect();
        if (r.top > 80 && r.bottom < 880 && r.left > 0 && r.right < 1430) return { id: c.dataset.id, x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
      }
      return null;
    });
    assert.ok(from, '끌 카드가 보인다');
    const to = await frame.evaluate(() => {
      // 같은 줄의 오른쪽 빈 칸(마지막 칸 오른쪽) 자리를 화면 좌표로 계산해 넘긴다.
      const c = document.querySelector('#cardLayer .card');
      const r = c.getBoundingClientRect(), z = r.width / c.offsetWidth;
      return { x: r.right + 242 * z * 0.6, y: (r.top + r.bottom) / 2 };
    });
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(1200);
    const after = await frame.evaluate((id) => {
      const el = document.querySelector(`[data-id="${id}"]`);
      const m = el ? { x: el.offsetLeft, y: el.offsetTop } : null;
      const xs = [...new Set([...document.querySelectorAll('#cardLayer .card')].map((c) => c.offsetLeft))].sort((a, b) => a - b);
      return { m, xs, pairs: (() => { const cards = [...document.querySelectorAll('#cardLayer .card')].map((c) => ({ x: c.offsetLeft, y: c.offsetTop, w: c.offsetWidth, h: c.offsetHeight })); let p = 0; for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) { const a = cards[i], b = cards[j]; if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2) p++; } return p; })() };
    }, from.id);
    if (after.pairs) console.log('OVERLAP DETAIL', JSON.stringify(await frame.evaluate(() => { const cards = [...document.querySelectorAll('#cardLayer .card')].map((c) => ({ id: c.dataset.id, x: c.offsetLeft, y: c.offsetTop, w: c.offsetWidth, h: c.offsetHeight })); const out = []; for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) { const a = cards[i], b = cards[j]; if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2) out.push([a, b]); } return out; })));
    assert.equal(after.pairs, 0, '꽂은 뒤에도 겹침 0');
    // #601: 카드를 옮기면 '내 배치'로 자동 전환된다.
    assert.equal(await frame.evaluate(() => document.querySelector('[data-board-mode="mine"]').getAttribute('aria-pressed')), 'true', '끌면 내 배치로 자동 전환');
    // 저장: 부모 프레임에 lt41-board-sync가 도착하고, 그 순간의 x·y가 칸 자리(300의 배수 오프셋)다.
    const sync = await page.evaluate(() => window.LT41_MESSAGES.filter((m) => m.type === 'lt41-board-sync'));
    assert.ok(sync.length > 0, '보드 저장 메시지가 간다');
    // #601: '날짜순' 전환 — 저장 자리를 지우지 않고 날짜 최신순 바둑판으로 돌아간다.
    await frame.evaluate(() => document.querySelector('[data-board-mode="date"]').click());
    await page.waitForTimeout(1200);
    const reset = await frame.evaluate(() => {
      const cards = [...document.querySelectorAll('#cardLayer .card')].map((c) => ({ x: c.offsetLeft, y: c.offsetTop, w: c.offsetWidth, h: c.offsetHeight }));
      let p = 0;
      for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) { const a = cards[i], b = cards[j]; if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2) p++; }
      return { pairs: p, cols: [...new Set(cards.map((c) => c.x))].length };
    });
    assert.equal(reset.pairs, 0, '되돌린 뒤에도 겹침 0');
    assert.equal(reset.cols, 4, '되돌린 뒤 4칸 바둑판');
    assert.equal(problems.length, 0, `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
    await context.close();
  } finally { await browser.close(); server.close(); }
});

test('#582 화면: 상세의 지도 단추가 셸 메시지를 보내고, 다음 순간 단추가 판을 옮긴다(#583 유지)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(26);
  const server = await serve({ '/__host-582c.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame } = await openHost(browser, `${base}/__host-582c.html`, { width: 1440, height: 900 });
    // #987: 날짜순 첫 줄이 먼저 보여도 다음 순간이 있는 뿌리 카드로 이동해 상세 동작을 시험한다.
    await frame.evaluate(id => focusBoardMoment(id, false), tree.moments[0].id);
    await page.waitForTimeout(400);
    const vis = await frame.evaluate(id => {
      const c = document.querySelector('#cardLayer .card[data-id="' + id + '"]');
      const r = c.getBoundingClientRect();
      return { id, x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
    }, tree.moments[0].id);
    await page.mouse.click(vis.x, vis.y);
    await page.waitForTimeout(700);
    // 지도 단추 → lt41-open-network
    await frame.evaluate(() => document.getElementById('detailMapBtn').click());
    await page.waitForTimeout(400);
    const msgs = await page.evaluate(() => window.LT41_MESSAGES.filter((m) => m.type === 'lt41-open-network'));
    assert.ok(msgs.length > 0, 'lt41-open-network 메시지가 간다');
    assert.equal(msgs.at(-1).momentId, vis.id, '그 순간으로 열린다');
    assert.equal(msgs.at(-1).treeId, tree.id, '그 나무로 열린다');
    // 다음 순간 단추(#583): 판이 움직이고 상세가 바뀐다.
    const before = await frame.evaluate(() => ({ t: document.getElementById('world').style.transform, title: document.getElementById('dTitle')?.textContent }));
    await frame.evaluate(() => document.querySelector('#dConn .connCard[data-dir="next"]')?.click());
    await page.waitForTimeout(1400);
    const after = await frame.evaluate(() => ({ t: document.getElementById('world').style.transform, title: document.getElementById('dTitle')?.textContent }));
    assert.notEqual(after.t, before.t, '다음 순간 단추가 판을 옮긴다');
    assert.notEqual(after.title, before.title, '상세가 다음 순간으로 바뀐다');
    await context.close();
  } finally { await browser.close(); server.close(); }
});
// #886 항목3: 터치 타깃 CSS가 track58-pinboard.html 인라인 <style id="lt-touch-targets">에서 board-extra.css로 이동했다.
// 소스 글자 단정(v41-touch-targets의 lt-touch-targets 블록 파싱·하드코딩 크기)은 리팩터링에 깨지고 실제 크기와도 어긋나
// (예: #detailYtLink 실제 높이 24px를 34px로 잘못 가정) 거짓 통과를 냈다. 그 단정은 지우고 실제 렌더링 히트박스를 잰다.
// 보이는 버튼 rect + ::after inset(음수만큼 확장)으로 실효 누름 영역을 계산한다.
test('조작 버튼 히트박스는 44x44 이상이다(렌더링 ::after 터치 영역)', { skip: REQUIRE ? false : skip }, async (t) => {
  // 별 모양 8순간(카드가 고르게 퍼져 클릭 가능). note를 비워 memo가 없게 하면 #dHeartSave(마음 입력)가 보이고,
  // s1은 YouTube 주소가 있어 #detailYtLink도 보인다.
  const tree = starTree(8);
  tree.moments.forEach((m) => { m.note = ''; });
  const browser = await chromium.launch();
  const server = await serve({ '/host.html': hostHTML(tree) });
  t.after(async () => { await browser.close(); server.close(); });
  const { context, page, frame, problems } = await openHost(browser, `http://127.0.0.1:${server.address().port}/host.html`, { width: 1440, height: 900 });
  assert.deepEqual(problems, [], '화면 오류 없음: ' + problems.join(' | '));
  await frame.evaluate(() => document.body.classList.add('lt-advanced'));
  await frame.click('.card[data-id="s1"]');
  await frame.waitForFunction(() => document.querySelector('.card.selected')?.dataset.id === 's1', null, { timeout: 5000 });
  await page.waitForTimeout(500);
  // #1249: 이어 보기는 공통 도구 줄로 이동했다 — 같은 44×44 터치 기준으로 그 단추를 잰다.
  const TARGETS = ['#minusBtn', '#plusBtn', '#resetBtn', '#openMoment', '#detailYtLink', '#cinemaFromMoment', '#dHeartSave', '#cinemaBtn', '#toolFit', '#detailClose'];
  const hits = await frame.evaluate((sels) => sels.map((sel) => {
    const el = document.querySelector(sel); if (!el) return { sel, missing: true };
    const r = el.getBoundingClientRect(); const af = getComputedStyle(el, '::after');
    const parts = (af.inset || '').trim().split(/\s+/).map(parseFloat);
    let tt = 0, rr = 0, bb = 0, ll = 0;
    if (parts.length === 1) { tt = rr = bb = ll = parts[0]; }
    else if (parts.length === 2) { tt = bb = parts[0]; rr = ll = parts[1]; }
    else if (parts.length === 3) { tt = parts[0]; rr = ll = parts[1]; bb = parts[2]; }
    else if (parts.length >= 4) { tt = parts[0]; rr = parts[1]; bb = parts[2]; ll = parts[3]; }
    const expand = af.content && af.content !== 'none' && af.position === 'absolute';
    const w = r.width - (expand ? ll + rr : 0); const h = r.height - (expand ? tt + bb : 0);
    return { sel, w: Math.round(w), h: Math.round(h), rw: Math.round(r.width), rh: Math.round(r.height), inset: af.inset, content: af.content, pos: af.position, expand };
  }), TARGETS);
  for (const hit of hits) {
    assert.ok(!hit.missing, `${hit.sel} 버튼이 있다`);
    assert.ok(hit.rw > 0 && hit.rh > 0, `${hit.sel} 버튼이 보인다(${hit.rw}x${hit.rh})`);
    // 터치 타깃 ::after 메커니즘이 살아있다(이동이 규칙을 잃지 않았다).
    assert.ok(hit.expand && hit.inset && hit.inset !== 'auto', `${hit.sel}에 ::after inset 터치 규칙이 있다(content ${hit.content}, inset ${hit.inset})`);
    assert.ok(hit.w >= 44 && hit.h >= 44, `\${hit.sel} 히트박스 \${hit.w}x\${hit.h}가 44 미만이다(inset \${hit.inset})`);
  }
   await context.close();
 });

// #1939 27: 좁은 보드(520px 이하)의 이어 보기 단추는 36px 원이고 ▶ 는 ::after 가 그린다. 누름 영역을 넓히는 ::after(inset -4px)가 글자를 상자 왼쪽 위에 붙여 ▶ 가 원 밖으로 나갔다.
// ▶ 자리를 '글자를 지운 그림과 지우지 않은 그림의 차이'로 재어, 원 안(가운데 ±2px)인지 본다.
test('#1939 27 휴대폰(390·430) 보드 이어 보기 단추: ▶ 가 36px 원 안 가운데에 있다(밤·정원)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const browser = await chromium.launch();
  const server = await serve({ '/host.html': hostHTML(starTree(8)) });
  t.after(async () => { await browser.close(); server.close(); });
  // 360 에서는 도구 줄이 '더 보기' 메뉴로 접혀 이 원 단추가 줄에 나오지 않는다(상자 0×0) — 원이 보이는 폭만 잰다.
  for (const width of [390, 430]) for (const theme of ['night', 'garden']) {
    const { context, page, frame, problems } = await openHost(browser, `http://127.0.0.1:${server.address().port}/host.html`, { width, height: 844 });
    try {
      await frame.evaluate((th) => { if (th === 'garden') document.documentElement.setAttribute('data-lt-theme', 'garden'); else document.documentElement.removeAttribute('data-lt-theme'); }, theme);
      await page.waitForTimeout(300);
      const tag = `${width}·${theme}`;
      const box = await frame.evaluate(() => { const el = document.querySelector('#cinemaBtn'); const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
      assert.ok(box.w >= 30 && box.w <= 44 && Math.abs(box.w - box.h) <= 1, tag + ' 이어 보기는 작은 원 단추다 ' + JSON.stringify(box));
      const margin = 10, clip = { x: box.x - margin, y: box.y - margin, width: box.w + 2 * margin, height: box.h + 2 * margin };
      const withGlyph = await page.screenshot({ clip });
      await frame.addStyleTag({ content: '#cinemaBtn::after{color:transparent !important}' });
      const withoutGlyph = await page.screenshot({ clip });
      const diff = await page.evaluate(async ([a, b]) => {
        const load = async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0); return x.getImageData(0, 0, c.width, c.height); };
        const p = await load(a), q = await load(b);
        let n = 0, sx = 0, sy = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
        for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
          const i = (y * p.width + x) * 4;
          if (Math.abs(p.data[i] - q.data[i]) + Math.abs(p.data[i + 1] - q.data[i + 1]) + Math.abs(p.data[i + 2] - q.data[i + 2]) > 60) { n++; sx += x; sy += y; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
        }
        return { n, cx: n ? sx / n : null, cy: n ? sy / n : null, minX, maxX, minY, maxY, w: p.width, h: p.height };
      }, [withGlyph.toString('base64'), withoutGlyph.toString('base64')]);
      assert.ok(diff.n >= 20, tag + ' ▶ 글자가 그려져 있다(바뀐 픽셀 ' + diff.n + ')');
      // ▶ 는 오른쪽을 가리키는 삼각형이라 무게중심이 상자 가운데보다 왼쪽에 놓인다 — 글자 상자(경계) 가운데로 비교한다.
      const dx = (diff.minX + diff.maxX) / 2 - diff.w / 2, dy = (diff.minY + diff.maxY) / 2 - diff.h / 2;
      assert.ok(Math.abs(dx) <= 2 && Math.abs(dy) <= 2, tag + ' ▶ 가 원 가운데에서 어긋남 dx ' + dx.toFixed(1) + ' dy ' + dy.toFixed(1) + ' ' + JSON.stringify(diff));
      assert.ok(diff.minX >= margin && diff.maxX <= margin + box.w && diff.minY >= margin && diff.maxY <= margin + box.h, tag + ' ▶ 가 원 밖으로 나간다 ' + JSON.stringify(diff));
      assert.deepEqual(problems, [], tag + ' 화면 오류 없음');
    } finally { await context.close(); }
  }
});

// #1026 묶음 C: 썸네일이 늦게 도착해도 카드 자리를 다시 잡지 않는다(보통 조건 CLS 0.01 이하).
test('#1026 동작: 그림 지연 도착에도 카드 top 변화 0, 보드 CLS 0.01 이하', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { chromium: browserChromium } = await import('playwright');
  const tree = starTree(8);
  const server = await serve({ '/__host-1026.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await browserChromium.launch();
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await context.addInitScript(() => {
    window.__shift1026 = [];
    try {
      const rect = (r) => ({ x: r.x, y: r.y, width: r.width, height: r.height });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (!e.hadRecentInput) {
          window.__shift1026.push({
            v: +e.value.toFixed(6), t: Math.round(e.startTime),
            src: (e.sources || []).map(s => ({
              node: s.node ? (s.node.nodeName + (s.node.id ? '#' + s.node.id : '') + (typeof s.node.className === 'string' ? '.' + s.node.className.trim().split(/\s+/).slice(0, 2).join('.') : '')) : '?',
              previousRect: rect(s.previousRect), currentRect: rect(s.currentRect)
            }))
          });
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {}
  });
  await context.route('**/i.ytimg.com/**', async (route) => {
    await new Promise((ok) => setTimeout(ok, 500));
    await route.fulfill({ contentType: 'image/svg+xml', body: YT_THUMB_SVG });
  });
  try {
    const page = await context.newPage();
    if (process.env.LT_BOARD_582_SLOW === '1') {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false, latency: 400, downloadThroughput: 50000, uploadThroughput: 50000, connectionType: 'cellular3g'
      });
    }
    await page.goto(`${base}/__host-1026.html`, { waitUntil: 'domcontentloaded' });
    let frame = null;
    for (let i = 0; i < 80 && !frame; i++) {
      frame = page.frames().find((f) => f !== page.mainFrame() && /views\/track58-pinboard/.test(f.url()));
      if (!frame) await page.waitForTimeout(100);
    }
    assert.ok(frame, '보드 프레임이 열린다');
    await frame.waitForSelector('#cardLayer .card', { timeout: 20000 });
    const topsBefore = await frame.evaluate(() => [...document.querySelectorAll('#cardLayer .card')].map((el) => el.offsetTop));
    await page.waitForTimeout(1600);
    const result = await frame.evaluate(() => ({
      tops: [...document.querySelectorAll('#cardLayer .card')].map((el) => el.offsetTop),
      shifts: window.__shift1026 || []
    }));
    const cls = result.shifts.reduce((sum, item) => sum + item.v, 0);
    t.diagnostic(JSON.stringify({ cls: +cls.toFixed(6), entries: result.shifts }));
    const moved = result.tops.filter((top, i) => top !== topsBefore[i]).length;
    assert.equal(moved, 0, `그림 도착 뒤 옮겨진 카드 ${moved}개 — 처음 자리가 최종 자리여야 한다`);
    assert.ok(cls <= 0.01, `보드 CLS ${cls.toFixed(6)}가 0.01을 넘었다`);
  } finally { await browser.close(); server.close(); }
});

// #1026 느린 조건: CI 실행기에서는 첫 그림이 board.css만 붙은 채 나갈 때가 있었다(#1938·#1926 실패 기록).
// 그때 도구 줄이 137px 덩어리로, 이어 보기가 오른쪽 아래(board.css의 떠 있는 단추 자리)에 그려졌다가
// 뒤 스타일시트가 붙으며 줄 안으로 들어가 보드 CLS가 0.15였다. 이 시험은 그 첫 그림을 그대로 만든다:
// CPU를 4배 느리게 하고, board.css 뒤의 스타일시트를 모두 첫 그림을 막지 않는 늦은 스타일시트로 바꾼다.
test('#1026 느린 조건: 뒤 스타일시트가 첫 그림 뒤에 붙어도 보드 CLS 0.01 이하(1440·390, 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { chromium: browserChromium } = await import('playwright');
  const tree = starTree(8);
  const pageHtml = read('views/track58-pinboard.html');
  const late = [];
  const lateHtml = pageHtml.replace(/<link rel="stylesheet" href="([^"]+)">/g, (link, href) => {
    if (href.endsWith('/views/board/board.css')) return link;
    late.push(href);
    return `<link rel="stylesheet" href="${href}?late" media="print" onload="this.media='all'">`;
  });
  assert.ok(late.includes('/v41/screen-toolbar.css'), '도구 줄 스타일시트를 늦게 붙이는 조건이 만들어진다');
  assert.ok(lateHtml.includes('href="/v41/views/board/board.css"'), '첫 스타일시트(board.css)는 그대로 첫 그림을 막는다');
  const server = await serve({ '/__host-1026s.html': hostHTML(tree), '/v41/views/track58-pinboard.html': lateHtml });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await browserChromium.launch();
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      for (const theme of ['night', 'garden']) {
        const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
        try {
          await context.addInitScript((themeId) => {
            try { localStorage.setItem('lt41.theme', themeId); } catch {}
            window.__shift1026s = [];
            try {
              const rect = (r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
              new PerformanceObserver((list) => {
                for (const e of list.getEntries()) if (!e.hadRecentInput) {
                  window.__shift1026s.push({ v: +e.value.toFixed(6), t: Math.round(e.startTime), src: (e.sources || []).map((s) => ({
                    node: s.node ? (s.node.nodeName + (s.node.id ? '#' + s.node.id : '') + (typeof s.node.className === 'string' && s.node.className.trim() ? '.' + s.node.className.trim().split(/\s+/)[0] : '')) : '?',
                    from: rect(s.previousRect), to: rect(s.currentRect)
                  })) });
                }
              }).observe({ type: 'layout-shift', buffered: true });
            } catch {}
          }, theme);
          await context.route('**/*?late', async (route) => { await new Promise((ok) => setTimeout(ok, 150)); await route.continue(); });
          await context.route('**/i.ytimg.com/**', async (route) => {
            await new Promise((ok) => setTimeout(ok, 500));
            await route.fulfill({ contentType: 'image/svg+xml', body: YT_THUMB_SVG });
          });
          const page = await context.newPage();
          const cdp = await context.newCDPSession(page);
          await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
          await page.goto(`${base}/__host-1026s.html`, { waitUntil: 'domcontentloaded' });
          let frame = null;
          for (let i = 0; i < 160 && !frame; i++) {
            frame = page.frames().find((f) => f !== page.mainFrame() && /views\/track58-pinboard/.test(f.url()));
            if (!frame) await page.waitForTimeout(100);
          }
          assert.ok(frame, `${width} ${theme}: 보드 프레임이 열린다`);
          await frame.waitForSelector('#cardLayer .card', { timeout: 30000 });
          await frame.waitForFunction(() => [...document.styleSheets].every((sheet) => sheet.media.mediaText !== 'print'), null, { timeout: 30000 });
          await page.waitForTimeout(1600);
          const shifts = await frame.evaluate(() => window.__shift1026s || []);
          const cls = shifts.reduce((sum, item) => sum + item.v, 0);
          t.diagnostic(JSON.stringify({ width, theme, cls: +cls.toFixed(6), entries: shifts.filter((e) => e.v >= 0.001) }));
          assert.ok(cls <= 0.01, `${width} ${theme}: 느린 조건 보드 CLS ${cls.toFixed(6)}가 0.01을 넘었다 — ${JSON.stringify(shifts.filter((e) => e.v >= 0.001).slice(0, 2))}`);
        } finally { await context.close(); }
      }
    }
  } finally { await browser.close(); server.close(); }
});

// #2047: 글꼴과 예약된 다시 계산이 늦게 와도 머리줄과 판이 그대로다(위 #1026 느린 조건의 기준값·기다림은 그대로 둔다).
//  (1) UI 글꼴(Pretendard Variable)은 뒤 스타일시트(identity.css)가 @import로 불러 첫 그림 뒤에 도착할 수 있다. 그 전에는 대체 글꼴로 그려져
//      글자가 넓다(리눅스에서 한글 네 자에 9px). 글자 폭으로 크기가 정해지던 줄 안 단추(전체 보기·이어 보기)가 글꼴이 바뀌는 순간 좁아져
//      판 전환 단추가 18px 밀렸다. 글꼴 파일을 늦춰 그 순간을 만들고, 대체 글꼴일 때와 글꼴이 다 온 뒤의 폭·자리가 같은지 본다.
//  (2) 판(.boardWorld)은 시작 자리 계산이 모두 끝난 뒤에 보인다. 보인 뒤에 다시 계산하면 카드가 움직이고 넓은 화면의 판 여백(left)이 다시 써져
//      판 전체가 밀린 것으로 잡혔다(자체 실행기 1440 정원 CLS 0.0116). 시작 자리 적용은 배율 표시(#zoomLabel)를 다시 쓰므로 그 횟수로 센다.
test('#2047 글꼴이 늦게 와도 보드 머리줄 단추 폭·자리가 그대로이고, 판은 시작 자리 계산이 끝난 뒤에만 보인다(1440, 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { chromium: browserChromium } = await import('playwright');
  const tree = starTree(8);
  const lateHtml = read('views/track58-pinboard.html').replace(/<link rel="stylesheet" href="([^"]+)">/g, (link, href) =>
    href.endsWith('/views/board/board.css') ? link : `<link rel="stylesheet" href="${href}?late" media="print" onload="this.media='all'">`);
  const server = await serve({ '/__host-2047.html': hostHTML(tree), '/v41/views/track58-pinboard.html': lateHtml });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await browserChromium.launch();
  try {
    for (const theme of ['night', 'garden']) {
      const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      let releaseFonts = () => {};
      const fontsHeld = new Promise((ok) => { releaseFonts = ok; });
      try {
        await context.addInitScript((themeId) => {
          try { localStorage.setItem('lt41.theme', themeId); } catch {}
          if (!/track58-pinboard/.test(location.pathname)) return;
          const log = window.__lt2047 = { readyAt: null, readySeq: null, applied: [], appliedSeq: [], seq: 0 };
          let observer = null, labelWatched = false;
          // 독립 감시자 둘의 콜백 시각(1~2ms)은 실제 DOM 변경 순서가 아니다. 한 감시자의 ordered records에
          // 순번을 매겨 시작 자리 적용 → 판 보임이라는 제품 계약을 그대로 판정한다.
          const watch = setInterval(() => {
            const root = document.documentElement, label = document.getElementById('zoomLabel');
            if (root && !observer) {
              observer = new MutationObserver((records) => {
                // 감시자를 처음 만들 때는 #zoomLabel이 아직 없을 수 있다. 그때의 null을 callback에 닫아 두지 않고
                // 실제 변경을 처리할 때 현재 요소를 읽는다.
                const currentLabel = document.getElementById('zoomLabel');
                for (const record of records) {
                  if (record.type === 'attributes' && record.target === root && log.readyAt === null && root.dataset.ltBoardView === 'ready') {
                    log.readyAt = performance.now();
                    log.readySeq = ++log.seq;
                  }
                  if (currentLabel && (record.target === currentLabel || currentLabel.contains(record.target))) {
                    log.applied.push(performance.now());
                    log.appliedSeq.push(++log.seq);
                  }
                }
              });
              // 요소가 생기기 전부터 뿌리의 하위 변경도 본다. 그래야 첫 자리 적용 → ready 의 실제 레코드가 빠지지 않는다.
              observer.observe(root, { attributes: true, attributeFilter: ['data-lt-board-view'], childList: true, characterData: true, subtree: true });
            }
            if (!label || !observer || labelWatched) return;
            labelWatched = true;
            observer.observe(label, { childList: true, characterData: true, subtree: true });
            clearInterval(watch);
          }, 0);
        }, theme);
        await context.route('**/*?late', async (route) => { await new Promise((ok) => setTimeout(ok, 150)); await route.continue(); });
        // 글꼴 파일은 첫 측정이 끝날 때까지 붙잡아 둔다(느린 실행기에서도 '대체 글꼴로 그려진 때'가 반드시 생긴다).
        await context.route('**/*.woff2', async (route) => { await fontsHeld; await route.continue().catch(() => {}); });
        await context.route('**/i.ytimg.com/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: YT_THUMB_SVG }));
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await page.goto(`${base}/__host-2047.html`, { waitUntil: 'domcontentloaded' });
        let frame = null;
        for (let i = 0; i < 160 && !frame; i++) {
          frame = page.frames().find((f) => f !== page.mainFrame() && /views\/track58-pinboard/.test(f.url()));
          if (!frame) await page.waitForTimeout(100);
        }
        assert.ok(frame, `${theme}: 보드 프레임이 열린다`);
        await frame.waitForSelector('#cardLayer .card', { timeout: 30000 });
        await frame.waitForFunction(() => [...document.styleSheets].every((sheet) => sheet.media.mediaText !== 'print') && document.documentElement.dataset.ltBoardView === 'ready', null, { timeout: 30000 });
        const header = () => frame.evaluate(() => {
          const box = (selector) => { const r = document.querySelector(selector).getBoundingClientRect(); return { x: Math.round(r.x * 10) / 10, w: Math.round(r.width * 10) / 10 }; };
          return {
            uiFont: [...document.fonts].some((face) => /Pretendard/.test(face.family) && face.status === 'loaded'),
            fit: box('#fitBtn'), cinema: box('#cinemaBtn'), mode: box('.boardModeSwitch'), background: box('#boardBgBtn')
          };
        });
        const first = await header();
        assert.equal(first.uiFont, false, `${theme}: 시험 조건 — 이때는 UI 글꼴이 아직 오지 않아 대체 글꼴로 그려져 있다`);
        releaseFonts();
        await frame.waitForFunction(() => [...document.fonts].some((face) => /Pretendard/.test(face.family) && face.status === 'loaded'), null, { timeout: 30000 });
        await frame.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(400);
        const last = await header();
        assert.equal(last.uiFont, true, `${theme}: 시험 조건 — 글꼴이 다 왔다`);
        for (const name of ['fit', 'cinema', 'mode', 'background']) {
          assert.ok(Math.abs(first[name].w - last[name].w) <= 0.5 && Math.abs(first[name].x - last[name].x) <= 0.5,
            `${theme}: 머리줄 ${name} 단추는 글꼴이 오기 전과 뒤의 폭·자리가 같다 — ${JSON.stringify(first[name])} → ${JSON.stringify(last[name])}`);
        }
        const plate = await frame.evaluate(() => ({ readyAt: window.__lt2047.readyAt, readySeq: window.__lt2047.readySeq, applied: window.__lt2047.applied, appliedSeq: window.__lt2047.appliedSeq }));
        assert.ok(plate.readyAt !== null && plate.readySeq !== null && plate.applied.length > 0, `${theme}: 시작 자리가 적용되고 판이 보였다 — ${JSON.stringify(plate)}`);
        const afterShown = plate.applied.filter((_at, index) => plate.appliedSeq[index] > plate.readySeq);
        assert.equal(afterShown.length, 0, `${theme}: 판이 보인 뒤에는 시작 자리를 다시 쓰지 않는다 — 보임 순번 ${plate.readySeq}, 적용 순번 ${plate.appliedSeq.join(', ')}, 그 뒤 적용 ${afterShown.map((at) => Math.round(at)).join(', ')}ms`);
        // 판별 도구가 실제로 뒤늦은 쓰기를 잡는지도 확인한다(고치기 전 시각 비교의 빈틈을 없앤다).
        const lateWriteDetected = await frame.evaluate(async () => {
          const log = window.__lt2047, label = document.getElementById('zoomLabel');
          label.textContent = label.textContent;
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return log.appliedSeq.some(seq => seq > log.readySeq);
        });
        assert.equal(lateWriteDetected, true, `${theme}: 시험 조건 — 판이 보인 뒤의 쓰기를 주입하면 순번 판정이 잡는다`);
      } finally { releaseFonts(); await context.close(); }
    }
  } finally { await browser.close(); server.close(); }
});


test('#1249 390에서 모든 카드가 판 안에 있음: 밝은·밤, 스크롤로 5장 모두 접근', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  const tree = starTree(5);
  tree.moments = tree.moments.map((m,i)=>({...m,date:'2026-11-0'+(i+1),type:i<3?'photo':'memo',url:'',image:i<3?'https://audit.invalid/photo'+i+'.jpg':'',first:i===0}));
  const server = await serve({'/scroll-host.html':hostHTML(tree)});
  const base = 'http://127.0.0.1:'+server.address().port;
  const browser = await chromium.launch();
  try {
    for (const theme of ['garden','night']) {
      const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'});
      try {
        await ctx.addInitScript(t=>localStorage.setItem('lt41.theme',t),theme);
        await ctx.route('**/*',r=>{
          const u=new URL(r.request().url());
          if(u.origin===base && u.pathname.startsWith('/api/')) return r.fulfill({status:200,json:{ok:true,items:[]}});
          if(u.origin===base) return r.continue();
          if(u.hostname==='audit.invalid') return r.fulfill({contentType:'image/svg+xml',body:YT_THUMB_SVG});
          return r.abort();
        });
        const page=await ctx.newPage();
        await page.goto(base+'/scroll-host.html',{waitUntil:'load'});
        const frame=page.frames().find(f=>f!==page.mainFrame());
        await frame.waitForFunction(()=>document.querySelectorAll('#cardLayer .card').length===5 && document.getElementById('viewport').classList.contains('board-scroll'));
        const read=()=>frame.evaluate(()=>{
          const vp=document.getElementById('viewport'),vr=vp.getBoundingClientRect(),sr=document.querySelector('.surface').getBoundingClientRect();
          const picker=document.querySelector('.lt-moment-picker');
          const safeTop=Math.max(vr.top,picker?.getBoundingClientRect().bottom||0);
          return {height:vp.clientHeight,scrollHeight:vp.scrollHeight,scrollTop:vp.scrollTop,scrollWidth:vp.scrollWidth,width:vp.clientWidth,
            cards:[...document.querySelectorAll('#cardLayer .card')].map(e=>{
              const r=e.getBoundingClientRect();
              return {id:e.dataset.id,top:e.offsetTop,contentTop:r.top-vr.top+vp.scrollTop,contentBottom:r.bottom-vr.top+vp.scrollTop,
                inside:r.top>=sr.top-1&&r.bottom<=sr.bottom+1&&r.left>=sr.left-1&&r.right<=sr.right+1&&r.left>=vr.left-1&&r.right<=vr.right+1,
                visible:r.top>=safeTop-1&&r.bottom<=vr.bottom+1};
            })};
        });
        let first=await read();
        assert.equal(first.scrollTop,0,theme+' 첫 카드부터 표시');
        assert.ok(first.scrollHeight>first.height,theme+' 실제 세로 스크롤 길이');
        assert.ok(first.scrollWidth<=first.width,theme+' 가로 넘침 0');
        assert.equal(first.cards.filter(c=>c.visible).length,3,theme+' 첫 화면에 카드 세 장');
        assert.equal(first.cards.filter(c=>c.inside&&c.contentTop>=0&&c.contentBottom<=first.scrollHeight+1).length,5,theme+' 모든 카드가 판과 스크롤 범위 안');
        const reached=new Set(first.cards.filter(c=>c.visible).map(c=>c.id));
        await page.mouse.move(30,550);
        while (first.scrollTop<first.scrollHeight-first.height-1) {
          const before=first.scrollTop;
          await page.mouse.wheel(0,260);
          await frame.waitForFunction(y=>document.getElementById('viewport').scrollTop>y,before);
          first=await read();
          for(const c of first.cards) if(c.visible) reached.add(c.id);
        }
        assert.equal(reached.size,5,theme+' 실제 휠로 카드 5장 모두 접근');
        assert.ok(first.cards.find(c=>c.id===tree.moments[0].id).visible,theme+' 맨 아래 마지막 카드');
        // 휴대폰 손가락으로도 카드 위에서 스크롤할 수 있어야 한다.
        await frame.evaluate(()=>document.getElementById('viewport').scrollTop=0);
        const cdp=await ctx.newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:195,y:330}]});
        for(const y of [300,260,220,180]) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:195,y}]});
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await frame.waitForFunction(()=>document.getElementById('viewport').scrollTop>0);
        console.log('#1249',theme,JSON.stringify({판높이:first.height,스크롤높이:first.scrollHeight,카드top:first.cards.map(c=>c.top),도달:reached.size,끝:first.scrollTop}));
      } finally {await ctx.close();}
    }
  } finally {await browser.close();await new Promise(r=>server.close(r));}
});

test('#1529 844x390: 세로 스크롤로 마지막 카드 접근·끌기 두 방향 저장', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const tree = starTree(8);
  const server = await serve({ '/__host-1529.html': hostHTML(tree) });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const { context, page, frame, problems } = await openHost(browser,
    'http://127.0.0.1:' + server.address().port + '/__host-1529.html', { width: 844, height: 390 });
  t.after(async () => context.close());
  await frame.evaluate(() => document.body.classList.add('lt-advanced'));
  const touch = await frame.evaluate(() => [...document.querySelectorAll('#leftPanel .filterSelect,#leftPanel .wideTool,#leftPanel .themeBtn,#leftPanel .styleMini,#leftPanel .collapseBtn')]
    .filter(e => e.getClientRects().length).map(e => ({ id: e.id, height: e.getBoundingClientRect().height, width: e.getBoundingClientRect().width })));
  assert.ok(touch.length >= 8, '844 고급 도구의 선택·테마 단추 존재');
  for (const hit of touch) assert.ok(hit.height >= 44 && hit.width >= 44, '844 고급 도구 누름 영역 44px: ' + JSON.stringify(hit));
  const before = await frame.evaluate(() => {
    const viewport = document.querySelector('#viewport');
    return { scrollable: viewport.scrollHeight > viewport.clientHeight,
      height: viewport.clientHeight, total: viewport.scrollHeight };
  });
  assert.ok(before.scrollable, '844 가로 화면 카드 세로 스크롤 활성화');
  await frame.evaluate(() => { const v = document.querySelector('#viewport'); v.scrollTop = v.scrollHeight; });
  await page.waitForTimeout(250);
  const end = await frame.evaluate(() => {
    const cards = [...document.querySelectorAll('.card')];
    const bottom = Math.max(...cards.map(c => c.getBoundingClientRect().bottom));
    const v = document.querySelector('#viewport').getBoundingClientRect();
    return { bottom, viewportBottom: v.bottom };
  });
  assert.ok(end.bottom <= end.viewportBottom + 8, '끝까지 스크롤하면 모든 카드 아래끝에 접근');
  await frame.evaluate(() => { document.querySelector('#viewport').scrollTop = 0; });
  await page.waitForTimeout(250);
  const dragOnce = async (direction) => {
    const pair = await frame.evaluate(() => {
      const v = document.querySelector('#viewport').getBoundingClientRect();
      return [...document.querySelectorAll('.card')].map(c => {
        const r = c.getBoundingClientRect();
        return { id: c.dataset.id, x: r.x + r.width / 2, y: r.y + r.height / 2, visible: r.top >= v.top && r.bottom <= v.bottom };
      }).filter(c => c.visible).sort((a, b) => a.x - b.x).slice(0, 2);
    });
    assert.equal(pair.length, 2, '화면에 끌 카드 두 장 표시');
    const [a,b] = direction === 'forward' ? pair : pair.reverse();
    await page.mouse.move(a.x,a.y); await page.mouse.down();
    // 같은 카드 순서로 돌아오는 가운데 지점 대신 다음 카드 앞뒤에 놓는다.
    await page.mouse.move(b.x,b.y + (direction === 'forward' ? 24 : -24),{steps:12}); await page.mouse.up();
    await page.waitForTimeout(350);
  };
  await dragOnce('forward');
  assert.equal(await frame.locator('[data-board-mode="mine"]').getAttribute('aria-pressed'), 'true', '첫 끌기 뒤 내 배치');
  const first = await page.evaluate(() => window.LT41_MESSAGES.filter(m => m.type === 'lt41-board-sync').length);
  assert.ok(first > 0, '첫 끌기 저장 메시지');
  await dragOnce('back');
  const second = await page.evaluate(() => window.LT41_MESSAGES.filter(m => m.type === 'lt41-board-sync').length);
  assert.ok(second > first, '반대 방향 끌기 저장 메시지');
  assert.deepEqual(problems, [], '브라우저 오류 없음');
});

test('#1529 390: 접힌 도구 줄을 통해 두 종류의 거르기 사용', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const tree = starTree(8);
  tree.moments.forEach((m,i) => { m.keywords = [i%2 ? '여행' : '일상']; });
  const server = await serve({ '/__host-1529-filter.html': hostHTML(tree) });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const { context, page, frame, problems } = await openHost(browser,
    'http://127.0.0.1:' + server.address().port + '/__host-1529-filter.html', { width: 390, height: 844 });
  t.after(async () => context.close());
  await frame.evaluate(() => document.body.classList.add('lt-advanced'));
  if (!await frame.locator('#mobileTools').isVisible()) await frame.locator('.lt-toolbar-more').click();
  await frame.locator('#mobileTools').click();
  await frame.locator('#keywordFilter').selectOption('여행');
  assert.equal(await frame.locator('.card:not(.filteredOut)').count(), 4, '태그 조건 결과 4장');
  await frame.locator('#keywordFilter').selectOption('all');
  await frame.locator('#mediaFilter').selectOption('video');
  assert.equal(await frame.locator('.card:not(.filteredOut)').count(), 7, '영상 조건 결과 7장');
  assert.deepEqual(problems, [], '브라우저 오류 없음');
});

test('#1529 1440: 카드 40장 상세 판을 열어도 읽을 수 있는 크기 유지', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const tree = starTree(40);
  const server = await serve({ '/__host-1529-many.html': hostHTML(tree) });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const { context, frame, problems } = await openHost(browser,
    'http://127.0.0.1:' + server.address().port + '/__host-1529-many.html', { width: 1440, height: 900 });
  t.after(async () => context.close());
  await frame.evaluate(() => selectMoment('s1', true));
  await frame.waitForFunction(() => document.querySelector('#detail')?.classList.contains('open'));
  const result = await frame.evaluate(() => {
    const detail = document.querySelector('#detail').getBoundingClientRect();
    const area = document.querySelector('#viewport').getBoundingClientRect();
    const cards = [...document.querySelectorAll('.card')].map(c => c.getBoundingClientRect());
    const visible = cards.filter(r => r.right > area.left && r.left < area.right && r.bottom > area.top && r.top < area.bottom);
    return { maxWidth: Math.max(0, ...visible.map(r => r.width)), panel: detail.right,
      overlap: visible.filter(r => r.left < detail.right && r.right > detail.left && r.top < detail.bottom && r.bottom > detail.top).length };
  });
  assert.ok(result.maxWidth >= 180, '1440 40장 상세 판의 보이는 카드 너비는 180px 이상: ' + JSON.stringify(result));
  assert.equal(result.overlap, 0, '상세 판과 보이는 카드 겹침 0');
  assert.deepEqual(problems, [], '브라우저 오류 없음');
});


// #1595: 실제 로그인 셸과 세로 영상 자료로 작은 화면 선택 줄·판 이동·공통 로고를 검사한다.
test('#1595 로그인 보드: 선택 줄 겹침 0, 모든 마지막 카드 접근, 이동 안내와 안쪽 로고 68px', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail('필수 화면 시험 환경 누락: ' + skip);
  const { auditBoardLogin1595 } = await import('./helpers/board-login-1595.mjs');
  const { rows, logos, errors } = await auditBoardLogin1595(chromium);
  assert.deepEqual(errors, [], '실제 셸 시험 오류 없음');
  assert.equal(rows.length, 16);
  assert.equal(logos.length, 12);
  for (const row of rows) {
    const label = row.w + ' ' + row.theme + ' ' + row.n + '장';
    assert.equal(row.initial.cards, row.n, label);
    assert.equal(row.initial.vertical, row.n, label + ' 세로 영상');
    assert.equal(row.initial.overlap, 0, label + ' 첫 화면 선택 줄 겹침');
    assert.equal(row.result.reached, true, label + ' 실제 휠 또는 판 끌기로 마지막 카드 아래 접근');
    assert.equal(row.result.bottomRemaining, 0, label + ' 마지막 카드 아래 잘림 없음');
    if (row.w === 390) {
      assert.equal(row.overlapProbe.overlap, 0, label + ' 실제 스크롤 뒤에도 선택 줄 겹침 없음');
      assert.ok(row.initial.vp.t >= row.initial.picker.b, label + ' 선택 줄과 스크롤 영역 분리');
    } else {
      assert.equal(row.initial.hintVisible, row.initial.bottomClipped > 0, label + ' 아래 카드 안내');
      assert.equal(row.result.end.hintVisible, false, label + ' 끝에 닿으면 안내 숨김');
    }
  }
  for (const logo of logos) {
    assert.equal(logo.visibleLogoLeft, 68, logo.screen + ' ' + logo.theme + ' 실제 로고 글자 여백(#2542 휴대폰 머리줄 ☰ 자리 뒤)');
    assert.equal(logo.overflow, 0, logo.screen + ' 가로 넘침 없음');
  }
});

test('#1780 공개 보드: 휴대폰에서 카드 아래 빈 띠가 화면 끝까지 이어지지 않는다', { skip: REQUIRE ? false : skip || '빌드 결과가 필요하다', timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const { serve } = await import('./helpers/screen-audit.mjs');
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const server = await serve({}, { port: 0 });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [360, 740]]) for (const theme of ['night', 'garden']) {
      const { ctx, page } = await openShellState(browser, origin, { kind: 'share', screen: 'board', width, height, theme });
      await page.evaluate(() => {
        const doc = document.querySelector('#view')?.contentDocument;
        for (const sel of ['#detail', '#detailSide', '#viewer', '#branchModal']) doc?.querySelector(sel)?.classList.remove('open');
      });
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const view = document.querySelector('#view'), doc = view.contentDocument;
        const frame = doc.querySelector('.boardFrame').getBoundingClientRect();
        const links = document.querySelector('.home-links').getBoundingClientRect();
        const vb = view.getBoundingClientRect();
        const frameBottom=Math.round(vb.top+parseFloat(getComputedStyle(view).paddingTop)+frame.bottom);
        return {gap:innerHeight-frameBottom,frameBottom,linksVisible:links.height>0,
          scrollable:doc.getElementById('viewport').classList.contains('board-scroll'),vh:innerHeight};
      });
      const tag = `${width}x${height}/${theme}`;
      assert.ok(m.gap <= 32, `${tag}: 보드와 화면 끝 사이 빈 띠 32px 이하 ${JSON.stringify(m)}`);
      assert.equal(m.linksVisible,false,tag+' 바닥 링크가 접힌다');
      assert.ok(m.frameBottom <= m.vh, `${tag}: 보드가 화면을 벗어나지 않음 ${JSON.stringify(m)}`);
      assert.equal(m.scrollable, true, `${tag}: 남은 카드는 안에서 굴려서 볼 수 있음`);
      await ctx.close();
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});

// #1890: 순간이 많은 판(150 초과)은 화면 근처 카드만 그린다. 창 밖 순간으로 가면 그 카드를 먼저 그리고,
// 필터·선택·Tab·끌어 꽂기 저장이 창 밖에서 새로 그린 카드에도 그대로 적용된다.
test('#1890 큰 판(300순간): 처음엔 화면 근처만 그리고, 창 밖 순간으로 가면 그 카드를 그린다 — Tab·필터·선택·끌어 꽂기 저장', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(300);
  const server = await serve({ '/__host-1890.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame, problems } = await openHost(browser, `${base}/__host-1890.html`, { width: 1440, height: 900 });
    const initial = await frame.evaluate(() => document.querySelectorAll('#cardLayer .card').length);
    assert.ok(initial > 0 && initial < 150, `처음에는 화면 근처 카드만 그린다(${initial}장 / 300순간)`);
    const order = await frame.evaluate(() => window.__LT58.moments.map((m) => m.id));
    assert.equal(order.length, 300, '순간 300개는 모두 판 자료에 있다');

    // Tab: 그린 카드 중 마지막 것의 다음 순간은 아직 그리지 않은 창 밖 카드다. Tab이 가면 그 카드를 먼저 그린다.
    const lastDrawn = await frame.evaluate(() => {
      const cards = [...document.querySelectorAll('#cardLayer .card')];
      const last = cards[cards.length - 1];
      last.querySelector('[data-order-dir="next"]').focus();
      return last.dataset.id;
    });
    const nextId = order[order.indexOf(lastDrawn) + 1];
    assert.ok(nextId, '마지막으로 그린 카드 뒤에 순간이 더 있다');
    assert.equal(await frame.evaluate(id => !!document.querySelector(`#cardLayer .card[data-id="${id}"]`), nextId), false, '다음 순간은 아직 그리지 않았다');
    await page.keyboard.press('Tab');
    await page.waitForTimeout(150);
    assert.equal(await frame.evaluate(() => document.activeElement?.closest?.('.card')?.dataset.id || ''), nextId, 'Tab은 창 밖 다음 순간으로 간다');

    // 창 밖의 끝 순간으로 옮기면 그 카드가 그려진다.
    const far = order[order.length - 1];
    await frame.evaluate((id) => window.focusBoardMoment(id, false), far);
    await page.waitForTimeout(900);
    assert.ok(await frame.evaluate((id) => !!document.querySelector(`#cardLayer .card[data-id="${id}"]`), far), '창 밖 끝 순간이 그려진다');
    assert.ok((await frame.evaluate(() => document.querySelectorAll('#cardLayer .card').length)) < 150, '그린 카드는 여전히 150장 아래');

    // 필터: 창 밖에서 새로 그린 카드도 필터 판정을 받는다(최근 추가 = 생성 순번 끝 3장).
    await frame.evaluate(() => {
      const sel = document.getElementById('mediaFilter');
      sel.value = 'recent';
      sel.dispatchEvent(new Event('change'));
    });
    await frame.evaluate((id) => window.focusBoardMoment(id, false), order[10]);
    await page.waitForTimeout(900);
    const filterCheck = await frame.evaluate(() => {
      const all = window.__LT58.moments;
      const max = Math.max(...all.map((m) => m.createdOrder || 0));
      const cards = [...document.querySelectorAll('#cardLayer .card')];
      const wrong = cards.filter((el) => {
        const m = all.find((x) => x.id === el.dataset.id);
        return el.classList.contains('filteredOut') !== !((m.createdOrder || 0) >= max - 2);
      });
      return { drawn: cards.length, wrong: wrong.length, hidden: cards.filter((el) => el.classList.contains('filteredOut')).length };
    });
    assert.equal(filterCheck.wrong, 0, `그려진 카드 ${filterCheck.drawn}장 모두 필터 상태가 맞다(창 밖에서 새로 그린 카드 포함)`);
    assert.ok(filterCheck.hidden > 0 && filterCheck.hidden < filterCheck.drawn, '최근 추가 필터는 그린 카드 일부만 남긴다');
    await frame.evaluate(() => {
      const sel = document.getElementById('mediaFilter');
      sel.value = 'all';
      sel.dispatchEvent(new Event('change'));
    });

    // 선택: 보이는 카드를 누르면 상세가 그 순간으로 열린다.
    const pick = await frame.evaluate(() => {
      for (const c of document.querySelectorAll('#cardLayer .card')) {
        const r = c.getBoundingClientRect();
        if (r.top > 120 && r.bottom < 860 && r.left > 20 && r.right < 1400) return { id: c.dataset.id, x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
      }
      return null;
    });
    assert.ok(pick, '눌 카드가 보인다');
    const frameBox = await (await frame.frameElement()).boundingBox();
    await page.mouse.click(frameBox.x + pick.x, frameBox.y + pick.y);
    await page.waitForTimeout(500);
    assert.equal(await frame.evaluate(() => document.getElementById('detail').classList.contains('open')), true, '카드를 누르면 상세가 열린다');
    assert.equal(await frame.evaluate((id) => document.querySelector(`#cardLayer .card[data-id="${id}"]`)?.classList.contains('selected') ?? false, pick.id), true, '고른 카드가 선택 표시를 받는다');

    // 끌어 꽂기: 저장 메시지가 가고 300순간 전부를 보낸다.
    const from = await frame.evaluate(() => {
      for (const c of document.querySelectorAll('#cardLayer .card')) {
        const r = c.getBoundingClientRect();
        if (r.top > 120 && r.bottom < 860 && r.left > 20 && r.right < 1200) return { id: c.dataset.id, x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
      }
      return null;
    });
    assert.ok(from, '끌 카드가 보인다');
    const to = await frame.evaluate((id) => {
      const c = document.querySelector(`#cardLayer .card[data-id="${id}"]`) || document.querySelector('#cardLayer .card');
      const r = c.getBoundingClientRect();
      return { x: r.right + 60, y: (r.top + r.bottom) / 2 };
    }, from.id);
    await page.mouse.move(frameBox.x + from.x, frameBox.y + from.y);
    await page.mouse.down();
    await page.mouse.move(frameBox.x + to.x, frameBox.y + to.y, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(1200);
    assert.equal(await frame.evaluate(() => document.querySelector('[data-board-mode="mine"]').getAttribute('aria-pressed')), 'true', '끌면 내 배치로 바뀐다');
    assert.ok(await frame.evaluate((id) => !!document.querySelector(`#cardLayer .card[data-id="${id}"]`), from.id), '끌은 카드는 화면에 남는다');
    const sync = await page.evaluate(() => window.LT41_MESSAGES.filter((m) => m.type === 'lt41-board-sync'));
    assert.ok(sync.length > 0, '보드 저장 메시지가 간다');
    assert.equal(sync.at(-1).n, 300, '저장에는 순간 300개가 모두 실린다');
    assert.equal(problems.length, 0, `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
    await context.close();
  } finally { await browser.close(); server.close(); }
});

test('#1890 큰 판(300순간) 휴대폰: 아래로 스크롤하면 끝 순간이 그려지고 화면 밖은 그리지 않는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(300);
  const server = await serve({ '/__host-1890m.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame, problems } = await openHost(browser, `${base}/__host-1890m.html`, { width: 390, height: 844 });
    const first = await frame.evaluate(() => document.querySelectorAll('#cardLayer .card').length);
    assert.ok(first > 0 && first < 150, `휴대폰도 처음에는 화면 근처만 그린다(${first}장)`);
    const bottomId = await frame.evaluate(() => window.__LT58.moments.reduce((a, b) => (b.y > a.y ? b : a)).id);
    await frame.evaluate(() => {
      const vp = document.getElementById('viewport');
      vp.scrollTop = vp.scrollHeight;
    });
    await page.waitForTimeout(700);
    const scrolled = await frame.evaluate(() => document.getElementById('viewport').scrollTop);
    assert.ok(scrolled > 0, `아래로 스크롤했다(scrollTop ${scrolled})`);
    const bottomDrawn = await frame.evaluate(id => !!document.querySelector(`#cardLayer .card[data-id="${id}"]`), bottomId);
    assert.equal(bottomDrawn, true, '끝까지 내리면 판 맨 아래 순간이 그려진다');
    const count = await frame.evaluate(() => document.querySelectorAll('#cardLayer .card').length);
    assert.ok(count > 0 && count < 150, `끝까지 내린 뒤에도 그린 카드는 150장 아래(${count}장)`);
    assert.equal(problems.length, 0, `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
    await context.close();
  } finally { await browser.close(); server.close(); }
});

// #1890: 그리지 않은 카드의 계산 자리·크기는 그렸을 때와 같아야 한다(보드 배치는 전과 같다).
// 영상·쇼츠(세로)·사진·링크·짧은/긴 메모·긴 제목·꼬리표 줄이 섞인 300순간을 처음 화면에서 한 번 잰 값과,
// 판을 돌며 실제로 그린 카드의 자리·크기를 견준다.
const mixedTree = (n) => {
  const urls = ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/shorts/abcdefghijk', 'https://example.com/photo.jpg', 'https://example.com/page', '', ''];
  const moments = Array.from({ length: n }, (_, i) => {
    const kind = i % 6;
    return {
      id: 'x' + i, title: i % 5 === 0 ? '아주 긴 제목이 두 줄을 넘겨 카드 몸통을 넘치게 만든다 ' + (i + 1) : '순간 ' + (i + 1),
      date: '2026-0' + ((i % 9) + 1) + '-1' + (i % 9), emotion: '설렘', note: kind === 5 ? '긴 메모 '.repeat(24) : '메모 ' + (i + 1),
      parentId: i ? 'x0' : null, relation: '', url: urls[kind], x: null, y: null, rot: 0, color: 'violet',
      keywords: i % 7 === 0 ? ['가수:테스트', '무대:쇼', '노래:길고 긴 노래 이름이 칩 줄을 넘긴다'] : []
    };
  });
  const edges = [];
  for (let i = 1; i < n; i++) edges.push({ id: 'e' + i, kind: 'parent', from: 'x0', to: 'x' + i, reason: '' });
  return { id: 'mixed' + n, title: '섞은 ' + n, moments, edges };
};

test('#1890 큰 판(300순간·종류 섞음): 창 밖 순간의 계산 자리·크기가 그렸을 때와 1px 안에서 같다(1440·390)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = mixedTree(300);
  const server = await serve({ '/__host-1890x.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const { context, frame, problems } = await openHost(browser, `${base}/__host-1890x.html`, { width, height });
      const drawnAtFirst = await frame.evaluate(() => document.querySelectorAll('#cardLayer .card').length);
      assert.ok(drawnAtFirst > 0 && drawnAtFirst < 150, `${width}: 처음엔 화면 근처만 그린다(${drawnAtFirst}장)`);
      const r = await frame.evaluate(() => {
        const before = new Map(boardCards().map((c) => [c.id, c]));
        const boundsBottom = mobileBoardBounds()?.bottom ?? null;
        const ids = window.__LT58.moments.map((m) => m.id);
        // 모양이 높이를 정하는 카드(영상·쇼츠·사진, 꼬리표 없음)와 글자 길이가 높이를 정하는 카드(링크·메모·꼬리표)
        const fixedKind = (id) => { const i = Number(id.slice(1)); return i % 6 < 3 && i % 7 !== 0; };
        // 초점: 아직 그리지 않은 글자 길이형 카드로 가면 그 카드가 보이는 칸 가운데 온다(넓은 화면 — 실제 크기로 계산해야 맞는다).
        let focusBad = 0, focusMax = 0, focusTried = 0;
        if (innerWidth >= 700) {
          const targets = ids.filter((id) => !fixedKind(id)).filter((_, k) => k % 7 === 3);
          for (const id of targets) {
            if (document.querySelector(`#cardLayer .card[data-id="${id}"]`)) continue;
            focusBoardMoment(id, false);
            const el = document.querySelector(`#cardLayer .card[data-id="${id}"]`);
            const m = window.__LT58.moments.find((x) => x.id === id);
            // #2238: '보이는 칸'은 상세 자리를 뺀 카드 자리(#boardControls와 같은 오른쪽 끝)다 — 판(#viewport)은 화면 전체 폭이다.
            const areaW = document.getElementById('boardControls').getBoundingClientRect().width;
            const err = Math.abs((m.x + el.offsetWidth / 2) * view.z + view.x - areaW / 2) + Math.abs((m.y + el.offsetHeight / 2) * view.z + view.y - viewport.clientHeight / 2);
            focusTried++; focusMax = Math.max(focusMax, err); if (err > 1) focusBad++;
          }
        }
        const seen = new Map();
        const grab = () => { for (const el of document.querySelectorAll('#cardLayer .card')) if (!seen.has(el.dataset.id)) seen.set(el.dataset.id, { left: el.offsetLeft, top: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }); };
        grab();
        for (let i = 0; i < ids.length; i += 4) { focusBoardMoment(ids[i], false); grab(); }
        const max = { x: 0, y: 0, w: 0, fixedH: 0, variableH: 0 };
        let bad = 0, bottom = 0;
        const sizes = new Set();
        for (const [id, a] of seen) {
          const b = before.get(id);
          const d = { x: Math.abs(a.left - b.x), y: Math.abs(a.top - b.y), w: Math.abs(a.w - b.w), h: Math.abs(a.h - b.h) };
          max.x = Math.max(max.x, d.x); max.y = Math.max(max.y, d.y); max.w = Math.max(max.w, d.w);
          if (fixedKind(id)) max.fixedH = Math.max(max.fixedH, d.h); else max.variableH = Math.max(max.variableH, d.h);
          if (d.x > 1 || d.y > 1 || d.w > 1 || (fixedKind(id) && d.h > 1)) bad++;
          bottom = Math.max(bottom, a.top + a.h);
          sizes.add(a.w + 'x' + a.h);
        }
        return { seen: seen.size, max, bad, bottom, boundsBottom, sizes: [...sizes].sort(), focusBad, focusMax, focusTried };
      });
      assert.equal(r.seen, 300, `${width}: 판을 돌며 300장을 모두 그려 봤다(${r.seen}장)`);
      assert.ok(r.sizes.length >= 5, `${width}: 카드 크기 종류가 여러 가지다(${r.sizes.join(' ')})`);
      assert.equal(r.bad, 0, `${width}: 자리·폭·모양형 높이가 실제와 1px 넘게 다른 순간 ${r.bad}개 (최대 차이 ${JSON.stringify(r.max)})`);
      assert.ok(Math.abs(r.bottom - r.boundsBottom) <= 1, `${width}: 판 맨 아래 계산(${r.boundsBottom})과 실제(${r.bottom})가 1px 안이다`);
      if (width >= 700) {
        assert.ok(r.focusTried >= 5, `${width}: 그리지 않은 글자 길이형 카드로 초점을 옮겨 봤다(${r.focusTried}장)`);
        assert.equal(r.focusBad, 0, `${width}: 초점 카드가 보이는 칸 가운데 온다(최대 오차 ${r.focusMax}px)`);
      }
      assert.equal(problems.length, 0, `${width}: 화면 문제 없음 (${problems.join(' | ') || '없음'})`);
      await context.close();
      // 한가한 때 글자 길이형 카드까지 다 재어 두면, 그리지 않은 카드의 높이도 그렸을 때와 1px 안이다.
      const settled = await openHost(browser, `${base}/__host-1890x.html`, { width, height });
      await settled.frame.waitForFunction(() => boardSizesPending() === 0, null, { timeout: 120000 });
      const all = await settled.frame.evaluate(() => {
        const before = new Map(boardCards().map((c) => [c.id, c]));
        const ids = window.__LT58.moments.map((m) => m.id);
        const seen = new Map();
        const grab = () => { for (const el of document.querySelectorAll('#cardLayer .card')) if (!seen.has(el.dataset.id)) seen.set(el.dataset.id, { left: el.offsetLeft, top: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }); };
        grab();
        for (let i = 0; i < ids.length; i += 4) { focusBoardMoment(ids[i], false); grab(); }
        const max = { x: 0, y: 0, w: 0, h: 0 };
        let bad = 0;
        for (const [id, a] of seen) {
          const b = before.get(id);
          const d = { x: Math.abs(a.left - b.x), y: Math.abs(a.top - b.y), w: Math.abs(a.w - b.w), h: Math.abs(a.h - b.h) };
          for (const k of Object.keys(max)) max[k] = Math.max(max[k], d[k]);
          if (d.x > 1 || d.y > 1 || d.w > 1 || d.h > 1) bad++;
        }
        return { seen: seen.size, bad, max };
      });
      assert.equal(all.seen, 300, `${width}: 다 잰 뒤 판을 돌며 300장을 모두 그려 봤다(${all.seen}장)`);
      assert.equal(all.bad, 0, `${width}: 다 잰 뒤에도 자리·크기가 실제와 1px 넘게 다른 순간 ${all.bad}개 (최대 차이 ${JSON.stringify(all.max)})`);
      assert.equal(settled.problems.length, 0, `${width}: 화면 문제 없음 (${settled.problems.join(' | ') || '없음'})`);
      await settled.context.close();
    }
  } finally { await browser.close(); server.close(); }
});

// #1919 51번·#1912: 150순간을 넘는 판에서 '전체 보기'·이어 보기 끝내기가 창 방식을 풀어 카드를 전부 만들었다(2000순간에서 약 1970장).
// 창 안 순간이 150장을 넘으면 카드는 만들지 않고 같은 자리·크기의 가벼운 판(.boardDot)을 그린다. 150순간 이하 판은 그대로다.
const fitAndCount1919 = (frame, act) => frame.evaluate(async (act) => {
  const added = { cards: 0, dots: 0 };
  const mo = new MutationObserver((list) => {
    for (const r of list) for (const node of r.addedNodes) {
      if (node.nodeType !== 1) continue;
      if (node.matches('.card')) added.cards++;
      else if (node.matches('.boardDot')) added.dots++;
      else if (!node.matches('#boardDotLayer')) added.cards += node.querySelectorAll('.card').length;
    }
  });
  mo.observe(document.getElementById('world'), { childList: true, subtree: true });
  if (act === 'fit') document.getElementById('resetBtn').click();
  else { startCinemaV11(0); await new Promise((r) => setTimeout(r, 400)); endCinemaV11(true); }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  await new Promise((r) => setTimeout(r, 0));
  mo.disconnect();
  // 전체 보기는 판을 1초 동안 옮긴다(#world.lt-view-pan) — 다 옮긴 뒤 자리를 잰다.
  await new Promise((r) => setTimeout(r, 1300));
  const vr = document.getElementById('viewport').getBoundingClientRect();
  const ids = new Set();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const el of document.querySelectorAll('#cardLayer .card[data-id], .boardDot')) {
    ids.add(el.dataset.id);
    const r = el.getBoundingClientRect();
    x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom);
  }
  return {
    added, mode: viewMode, z: view.z,
    cards: document.querySelectorAll('#cardLayer .card').length,
    dots: document.querySelectorAll('.boardDot').length,
    shown: ids.size,
    inside: x0 >= vr.left - 1 && y0 >= vr.top - 1 && x1 <= vr.right + 1 && y1 <= vr.bottom + 1
  };
}, act);

test('#1919 51번 150/151 경계: 150순간은 전체 보기에서 지금처럼 카드를 다 그리고, 151순간은 카드를 만들지 않고 가벼운 판으로 판 전체를 보인다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve({ '/__host-1919-150.html': hostHTML(starTree(150)), '/__host-1919-151.html': hostHTML(starTree(151)) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const n of [150, 151]) {
      const { context, frame, problems } = await openHost(browser, `${base}/__host-1919-${n}.html`, { width: 1440, height: 900 });
      const fit = await fitAndCount1919(frame, 'fit');
      assert.equal(fit.mode, 'fit', `${n}: 전체 보기다`);
      assert.equal(fit.shown, n, `${n}: 순간 ${n}개가 모두 판에 보인다(${fit.shown})`);
      assert.equal(fit.inside, true, `${n}: 판 전체가 화면 안에 들어온다`);
      if (n === 150) {
        assert.equal(fit.cards, 150, '150순간: 카드를 모두 그린다(지금과 같다)');
        assert.equal(fit.dots, 0, '150순간: 가벼운 판은 쓰지 않는다');
      } else {
        assert.equal(fit.added.cards, 0, `151순간: 전체 보기에서 카드를 새로 만들지 않는다(${fit.added.cards}장)`);
        assert.ok(fit.cards <= 150, `151순간: 판에 남은 카드는 150장 이하다(${fit.cards}장)`);
        assert.equal(fit.dots, 151, '151순간: 순간마다 가벼운 판 하나');
      }
      assert.equal(problems.length, 0, `${n}: 화면 문제 없음 (${problems.join(' | ') || '없음'})`);
      await context.close();
    }
  } finally { await browser.close(); server.close(); }
});

test('#1919 51번·#1912 전체 보기 때 만든 카드 수 상한: 2000순간 판에서 전체 보기·이어 보기 끝내기가 카드를 150장 넘게 만들지 않는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve({ '/__host-1919-2000.html': hostHTML(starTree(2000)) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    // 셸 안의 보드 높이(1440×900 창에서 약 690px)와 비슷하게 판 높이를 720px로 둔다 — 2000순간 전체 보기 배율이 약 0.005가 된다.
    const { context, frame, problems } = await openHost(browser, `${base}/__host-1919-2000.html`, { width: 1440, height: 720 });
    for (const act of ['fit', 'cinema']) {
      const r = await fitAndCount1919(frame, act);
      assert.equal(r.mode, 'fit', `${act}: 끝나면 전체 보기다`);
      assert.ok(r.added.cards <= 150, `${act}: 한 번에 만든 카드 ${r.added.cards}장 — 150장 이하`);
      assert.ok(r.cards <= 150, `${act}: 판에 있는 카드 ${r.cards}장 — 150장 이하`);
      assert.equal(r.shown, 2000, `${act}: 순간 2000개가 모두 판에 보인다(${r.shown})`);
      assert.equal(r.inside, true, `${act}: 판 전체가 화면 안에 들어온다`);
    }
    assert.equal(problems.length, 0, `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
    await context.close();
  } finally { await browser.close(); server.close(); }
});

test('#1919 51번 창 밖 카드 자리 보존: 300순간 판에서 전체 보기를 거쳐 돌아와도 모든 순간의 자리가 그대로이고, 가벼운 판은 카드 자리·크기에 놓인다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve({ '/__host-1919-300.html': hostHTML(starTree(300)) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame, problems } = await openHost(browser, `${base}/__host-1919-300.html`, { width: 1440, height: 900 });
    const places = () => frame.evaluate(() => Object.fromEntries(moments.map((m) => [m.id, [m.x, m.y]])));
    const before = await places();
    const drawnBefore = await frame.evaluate(() => Object.fromEntries([...document.querySelectorAll('#cardLayer .card')].map((el) => [el.dataset.id, [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight]])));
    const fit = await fitAndCount1919(frame, 'fit');
    assert.equal(fit.dots, 300, '전체 보기에서 300순간이 가벼운 판으로 보인다');
    assert.deepEqual(await places(), before, '전체 보기는 순간 자리를 바꾸지 않는다');
    // 가벼운 판은 화면에서 카드가 놓일 자리·크기(무대 좌표 × 배율)와 1.5px 안에서 같다(한 장은 적어도 1px).
    const dots = await frame.evaluate(() => {
      const boxes = new Map(boardCards().map((c) => [c.id, c]));
      const vr = viewport.getBoundingClientRect();
      return [...document.querySelectorAll('.boardDot')].map((el) => {
        const m = moments.find((x) => x.id === el.dataset.id), b = boxes.get(el.dataset.id), r = el.getBoundingClientRect();
        return { id: el.dataset.id, dx: r.left - (vr.left + view.x + m.x * view.z), dy: r.top - (vr.top + view.y + m.y * view.z), dw: r.width - Math.max(1, b.w * view.z), dh: r.height - Math.max(1, b.h * view.z) };
      });
    });
    const off = dots.filter((d) => Math.abs(d.dx) > 1.5 || Math.abs(d.dy) > 1.5 || Math.abs(d.dw) > 1.5 || Math.abs(d.dh) > 1.5);
    assert.equal(off.length, 0, `가벼운 판은 화면에서 카드 자리·크기와 1.5px 안에서 같다(어긋남 ${JSON.stringify(off.slice(0, 3))})`);
    for (const id of Object.keys(drawnBefore)) {
      const d = dots.find((v) => v.id === id);
      assert.ok(d, `처음 그렸던 ${id}도 가벼운 판으로 남는다`);
    }
    // 창 밖에 있던 끝 순간으로 가면 카드가 다시 그려지고, 그 자리는 처음 계산한 자리 그대로다.
    const far = Object.keys(before).at(-1);
    await frame.evaluate((id) => window.focusBoardMoment(id, false), far);
    await page.waitForTimeout(800);
    const back = await frame.evaluate((id) => { const el = document.querySelector(`#cardLayer .card[data-id="${id}"]`); return { drawn: !!el, x: el?.offsetLeft, y: el?.offsetTop, cards: document.querySelectorAll('#cardLayer .card').length, dots: document.querySelectorAll('.boardDot').length }; }, far);
    assert.equal(back.drawn, true, '창 밖 끝 순간으로 가면 카드를 그린다');
    assert.deepEqual([back.x, back.y], before[far], '그 카드는 처음 계산한 자리에 그려진다');
    assert.equal(back.dots, 0, '가까이 보면 가벼운 판은 걷힌다');
    assert.ok(back.cards < 150, `가까이 보면 화면 근처 카드만 그린다(${back.cards}장)`);
    assert.deepEqual(await places(), before, '돌아와도 모든 순간의 자리가 그대로다');
    assert.equal(problems.length, 0, `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
    await context.close();
  } finally { await browser.close(); server.close(); }
});

// #2047(2차): 휴대폰 보드의 도구 줄 — 도구 줄 모듈(screen-toolbar.mjs)이 판 스크립트보다 늦게 돌아도 머리줄이 접힌 모양으로 이미 그려져 있다.
// 예전에는 모듈이 돈 뒤에야 '처음대로'가 배치 묶음 안으로 들어가고(88→158px) 배경·전체 보기·되돌리기가 '…' 메뉴로 접히며 이어 보기가 44px 움직였다.
// 모듈 응답을 붙잡아 '모듈이 돌기 전'과 '돈 뒤'의 줄을 견준다(스타일시트·글꼴은 정상). 보이는 단추의 자리·폭, '…' 단추, 메뉴 안 단추가 같아야 하고, 단추가 사라지지 않는다.
test('#2047 휴대폰 보드: 도구 줄 모듈이 늦게 돌아도 머리줄이 처음부터 접힌 모양이다(360~700)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { chromium: browserChromium } = await import('playwright');
  const tree = starTree(8);
  const server = await serve({ '/__host-2047b.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await browserChromium.launch();
  const snapshot = () => {
    const bar = document.querySelector('.lt-screen-toolbar');
    const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const box = (selector) => {
      const el = bar.querySelector(selector);
      if (!el || !visible(el)) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x * 10) / 10, w: Math.round(r.width * 10) / 10 };
    };
    const menu = bar.querySelector('.lt-toolbar-menu');
    return {
      mounted: bar.dataset.ltMounted === '1',
      fontsLoaded: [...document.fonts].every((face) => face.status !== 'loading'),
      boxes: { mode: box('.boardModeSwitch'), background: box('#boardBgBtn'), fit: box('#fitBtn'), undo: box('#undoBtn'), cinema: box('#cinemaBtn'), more: box('.lt-toolbar-more') },
      modeButtons: bar.querySelector('.boardModeSwitch') ? bar.querySelector('.boardModeSwitch').children.length : 0,
      menu: [...menu.children].map((el) => el.id || el.className.split(' ')[0]).sort().join(','),
      kept: ['boardBgDrop', 'boardModeSwitch', 'fitBtn', 'undoBtn', 'cinemaBtn', 'mobileTools'].map((id) => id === 'boardModeSwitch' ? !!bar.querySelector('.boardModeSwitch') : !!document.getElementById(id))
    };
  };
  try {
    for (const width of [360, 390, 430, 480, 520, 600, 700]) {
      const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: 844 }, reducedMotion: 'reduce' });
      try {
        await context.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
        let released = false;
        await context.route('**/v41/screen-toolbar.mjs', async (route) => { await new Promise((ok) => setTimeout(ok, 2500)); released = true; await route.continue(); });
        await context.route('**/i.ytimg.com/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: YT_THUMB_SVG }));
        const page = await context.newPage();
        await page.goto(`${base}/__host-2047b.html`, { waitUntil: 'domcontentloaded' });
        let frame = null;
        for (let i = 0; i < 160 && !frame; i++) {
          frame = page.frames().find((f) => f !== page.mainFrame() && /views\/track58-pinboard/.test(f.url()));
          if (!frame) await page.waitForTimeout(100);
        }
        assert.ok(frame, `${width}: 보드 프레임이 열린다`);
        await frame.waitForSelector('#cardLayer .card', { timeout: 30000 });
        await frame.waitForFunction(() => [...document.fonts].every((face) => face.status !== 'loading'), null, { timeout: 30000 });
        await page.waitForTimeout(300);
        const before = await frame.evaluate(snapshot);
        assert.equal(released, false, `${width}: 시험 조건 — 이때는 도구 줄 모듈을 아직 받지 못했다`);
        for (let i = 0; i < 100 && !released; i++) await page.waitForTimeout(100);
        assert.equal(released, true, `${width}: 도구 줄 모듈이 풀렸다`);
        await page.waitForTimeout(1800);
        const after = await frame.evaluate(snapshot);
        assert.equal(after.mounted, true, `${width}: 도구 줄 모듈이 줄을 이어받았다(HTML의 미리 접기는 거기서 멈춘다)`);
        assert.deepEqual(after.kept, [true, true, true, true, true, true], `${width}: 모듈이 돈 뒤에도 도구 줄 단추가 하나도 사라지지 않는다 — ${JSON.stringify(after.kept)}`);
        assert.deepEqual(before.kept, after.kept, `${width}: 모듈이 돌기 전에도 단추가 그대로 있다`);
        assert.equal(before.menu, after.menu, `${width}: '…' 메뉴 안 단추가 모듈 전후로 같다 — [${before.menu}] → [${after.menu}]`);
        assert.equal(before.modeButtons, after.modeButtons, `${width}: 배치 묶음 단추 수가 같다(처음대로는 처음부터 묶음 안) — ${before.modeButtons} → ${after.modeButtons}`);
        for (const name of Object.keys(after.boxes)) {
          const a = before.boxes[name], b = after.boxes[name];
          assert.equal(!!a, !!b, `${width}: ${name} 단추가 모듈 전후로 똑같이 보인다(또는 똑같이 접혀 있다) — ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
          if (a) assert.ok(Math.abs(a.x - b.x) <= 0.5 && Math.abs(a.w - b.w) <= 0.5, `${width}: ${name} 단추의 자리·폭이 모듈 전후로 같다 — ${JSON.stringify(a)} → ${JSON.stringify(b)}`);
        }
      } finally { await context.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

test('#2346 보드 추가 칸: 링크 칸이 비어 있고, 비운 채 추가하면 순간이 생기지 않으며, 정상 링크는 담긴다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(3);
  const server = await serve({ '/__host-2346.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [w, h] of [[1440, 900], [390, 844]]) {
      for (const theme of ['night', 'garden']) {
        const { context, page, frame } = await openHost(browser, `${base}/__host-2346.html`, { width: w, height: h });
        try {
          await frame.evaluate((t) => { document.documentElement.dataset.ltTheme = t === 'garden' ? 'garden' : ''; document.body.dataset.ltTheme = t === 'garden' ? 'garden' : ''; }, theme);
          await frame.evaluate(() => { window.openAdd?.(); document.querySelector('[data-type="youtube"]')?.click(); });
          await frame.waitForSelector('#addModal.open #urlField', { timeout: 15000 });
          const emptyVal = await frame.evaluate(() => document.getElementById('urlField')?.value ?? null);
          assert.equal(emptyVal, '', `${w} ${theme}: 추가 칸 링크 값이 비어 있다`);
          const beforeCount = await frame.evaluate(() => document.querySelectorAll('#cardLayer .card').length);
          await frame.evaluate(() => { window.confirmAdd?.(); });
          await page.waitForTimeout(600);
          const afterEmpty = await frame.evaluate(() => ({
            cards: document.querySelectorAll('#cardLayer .card').length,
            open: document.getElementById('addModal')?.classList.contains('open'),
            note: document.getElementById('addLinkNote')?.textContent || '',
          }));
          assert.equal(afterEmpty.cards, beforeCount, `${w} ${theme}: 링크 없이 추가하면 순간이 생기지 않는다`);
          assert.equal(afterEmpty.open, true, `${w} ${theme}: 링크 없이 추가하면 칸이 열린 채로 남는다`);
          assert.match(afterEmpty.note, /링크를 넣어 주세요/, `${w} ${theme}: 링크 없이 추가하면 안내가 보인다`);
          await frame.evaluate(() => {
            const el = document.getElementById('urlField');
            el.value = 'https://www.youtube.com/watch?v=9bZkp7q19f0';
            el.dispatchEvent(new Event('input', { bubbles: true }));
          });
          await frame.evaluate(() => { window.confirmAdd?.(); });
          await page.waitForTimeout(1200);
          const afterOk = await frame.evaluate(() => ({
            cards: document.querySelectorAll('#cardLayer .card').length,
            open: document.getElementById('addModal')?.classList.contains('open'),
          }));
          assert.equal(afterOk.cards, beforeCount + 1, `${w} ${theme}: 정상 링크를 넣으면 순간이 담긴다`);
          assert.equal(afterOk.open, false, `${w} ${theme}: 정상 링크 뒤에는 칸이 닫힌다`);
        } finally { await context.close(); }
      }
    }
  } finally { await browser.close(); server.close(); }
});
