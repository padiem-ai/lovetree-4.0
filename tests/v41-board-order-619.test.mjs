import { closeAll, closeServer } from './helpers/close-all.mjs';
import { listenOnSafePort } from './helpers/safe-port.mjs';
// #619-6 '내 배치' = 끌어서 끼워 넣고 순서로 저장한다.
// 저장 경로는 서버 문서 PUT 그대로 — 좌표 y 값에 순위(-10000+rank)를 실어 보내고, 서버 검증(boardLayoutOf)은 그대로 통과시킨다(서버·DB 변경 없음).
// 크롬 화면 시험은 LT_BOARD_ORDER_619_REQUIRE=1.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runInNewContext } from 'node:vm';

globalThis.window = globalThis;
import '../public/v41/html-escape.mjs'; // A-15: 글자 막기 정본을 먼저 등록한다.
await import('../public/v41/toast-timer.js');
await import('../public/v41/views/board/board-model.js');
const M = globalThis.LT58Model;
const orderScript = fs.readFileSync(new URL('../public/v41/views/board/board-order.js', import.meta.url), 'utf8');
const REQUIRE = process.env.LT_BOARD_ORDER_619_REQUIRE === '1';
const TEST_PORT = Number(process.env.LT_BOARD_ORDER_619_PORT || 0);

test('#619-6 모델: 순서 값(y)은 -10000+순위이며, 순서로 읽는 조건이 맞는다', () => {
  assert.equal(M.ORDER_Y_BASE, -10000);
  assert.equal(M.isOrderY(-10000), true, '순위 0');
  assert.equal(M.isOrderY(-9975), true, '순위 25');
  assert.equal(M.isOrderY(-3000), false, '상한 밖');
  assert.equal(M.isOrderY(150), false, '옛 좌표는 순서가 아니다');
  assert.equal(M.isOrderY(null), false);
  assert.equal(M.isOrderY(-9999.5), false, '정수가 아니라면 순서가 아니다');
});

test('#619-6 모델: 순서가 실린 트리는 그 순서대로 읽는다(폭·날짜와 무관하게)', () => {
  const ms = [
    { id: 'a', y: -10000 + 2 }, { id: 'b', y: -10000 + 0 }, { id: 'c', y: -10000 + 1 }
  ];
  assert.deepEqual(M.orderOfMoments(ms), ['b', 'c', 'a']);
  assert.equal(M.orderOfMoments([{ id: 'a', y: 150 }, { id: 'b', y: 300 }]), null, '옛 좌표 트리는 순서가 없다');
  // 순위가 0부터 끊김 없이 이어지지 않으면 순서가 아니라고 본다(옛 음수 좌표 오인 방지).
  assert.equal(M.orderOfMoments([{ id: 'a', y: -10000 + 3 }, { id: 'b', y: -10000 + 7 }]), null);
  // 일부만 실렸으면(새 순간 추가 직후) 실린 순서 + 나머지를 날짜순을 이어 붙인다.
  const partial = M.orderOfMoments([
    { id: 'new', y: 150, date: '2026-11-14', createdOrder: 3 },
    { id: 'b', y: -10000 + 0, date: '2026-11-10', createdOrder: 2 },
    { id: 'a', y: -10000 + 1, date: '2026-11-09', createdOrder: 1 }
  ]);
  assert.deepEqual(partial, ['b', 'a', 'new']);
  // 중복 순위 → 순서가 아니다.
  assert.equal(M.orderOfMoments([{ id: 'a', y: -10000 }, { id: 'b', y: -10000 }]), null);
});

test('#619-6 모델: 옛 x·y는 순서로 한 번 바꿔 읽는다 — 저장 자리는 줄→칸 순, 나머지는 날짜순', () => {
  const saved = new Map([
    ['a', { col: 2, row: 1 }],
    ['b', { col: 0, row: 0 }],
    ['c', { col: 1, row: 0 }],
    ['d', { col: 0, row: 2 }]
  ]);
  assert.deepEqual(M.orderFromSaved(saved, ['e', 'f']), ['b', 'c', 'a', 'd', 'e', 'f']);
  assert.deepEqual(M.orderFromSaved(new Map(), ['x']), ['x']);
  assert.deepEqual(M.orderFromSaved(null, []), []);
});

test('#619-6 서버 왕복: 순위 y는 검증(boardLayoutOf)을 그대로 통과한다 — 서버·DB 변경 없음', async () => {
  const { validateState } = await import('../src/domain.js');
  const state = {
    version: 1, prefs: {},
    trees: [{
      id: 't1', subject: '대상', title: '트리', createdAt: '2026-11-14T00:00:00Z', updatedAt: '2026-11-14T00:00:00Z',
      coverMomentId: '', coverDesign: '', inbox: false,
      moments: [
        { id: 'm0', parentId: null, links: [], createdAt: '2026-11-14T00:00:00Z', title: '첫', note: '메모', emotion: '설렘', date: '2026-11-14', y: -10000 + 1, x: 150 },
        { id: 'm1', parentId: 'm0', links: [], createdAt: '2026-11-14T00:00:00Z', title: '둘', note: '메모', emotion: '설렘', date: '2026-11-13', y: -10000 + 0, x: 150 }
      ]
    }]
  };
  const out = validateState(state);
  const byId = new Map(out.trees[0].moments.map((m) => [m.id, m]));
  assert.equal(byId.get('m0').y, -9999, '순위 y가 그대로 남는다');
  assert.equal(byId.get('m1').y, -10000);
  assert.deepEqual(M.orderOfMoments(out.trees[0].moments), ['m1', 'm0'], '저장 후에도 순서를 읽는다');
  assert.equal(byId.get('m0').x, 150, 'x(옛 칸 자리)는 지우지 않는다');
});

// === 화면: 순서 저장 트리 + 끼워 넣기 + 옛 x·y 트리 ===
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  const { existsSync } = await import('node:fs');
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 순서 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 순서 시험을 건너뜀'; }

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

function serve(extra = {}) {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    if (extra[clean]) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(extra[clean]); return; }
    const file = path.join(ROOT, clean);
    const body = file.startsWith(ROOT) ? await readFile(file).catch(() => null) : null;
    if (!body) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  });
  return listenOnSafePort(server, '127.0.0.1', { port: TEST_PORT }).then(() => server);
}

const starTree = (n, { old = false, mixed = false } = {}) => {
  const moments = Array.from({ length: n }, (_, i) => ({
    id: 's' + i, title: '모은 순간 ' + (i + 1), date: '2026-0' + ((i % 9) + 1) + '-1' + (i % 9), emotion: '설렘', note: '메모 ' + (i + 1),
    parentId: i ? 's0' : null, relation: '',
    url: i ? (mixed && i % 2 === 0 ? 'https://www.youtube.com/shorts/dQw4w9WgXcQ' : 'https://youtu.be/dQw4w9WgXcQ') : '',
    keywords: [], color: 'violet',
    ...(old ? { x: 173.5 + i * 37.13, y: 218.7 + (i % 7) * 53.9, rot: (i % 5) - 2 } : { x: null, y: null, rot: 0 })
  }));
  const edges = [];
  for (let i = 1; i < n; i++) edges.push({ id: 'e' + i, kind: 'parent', from: 's0', to: 's' + i, reason: '' });
  return { id: 'star' + n + (old ? 'old' : ''), title: '모아둔 ' + n, moments, edges };
};
const hostHTML = (tree) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>보드 호스트</title></head><body data-member="in" data-record-source="server">
<script>window.LT41={source:'server',writable:true,owned:true,momentId:${JSON.stringify(tree.moments[0].id)},prefs:{},tree:${JSON.stringify(tree)}};window.LT41_MESSAGES=[];addEventListener('message',(e)=>{if(e.data&&e.data.type)window.LT41_MESSAGES.push({type:e.data.type,momentId:e.data.momentId,treeId:e.data.treeId,moments:e.data.moments})});</script>
<iframe src="/v41/views/track58-pinboard.html" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>`;
const hostHTMLWithSaveReplies = (tree, { saveOk = true } = {}) =>
  hostHTML(tree).replace(
    '</script>\n<iframe',
    `window.LT41_SAVE_OK=${JSON.stringify(saveOk)};window.LT41_SAVES=[];addEventListener('message',(e)=>{if(e.data?.type!=='lt41-board-sync')return;const moments=Array.isArray(e.data.moments)?e.data.moments:[];window.LT41_SAVES.push(moments.map(m=>({...m})));if(window.LT41_SAVE_OK)window.LT41_REMOTE_ORDER=moments.map(m=>({id:m.id,x:m.x,y:m.y}));e.source?.postMessage({type:'lt41-board-saved',ok:window.LT41_SAVE_OK,error:window.LT41_SAVE_OK?undefined:'저장할 수 없어요.',requestId:e.data.requestId},location.origin);});</script>\n<iframe`
  );

const YT_THUMB_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#8a7a92"/><path d="M700 350 L700 850 L1050 600 Z" fill="#fff"/></svg>';

async function openHost(browser, url, { width, height, touch = false, theme = '' }) {
  const context = await browser.newContext({ locale: 'ko-KR',
    viewport: { width, height },
    reducedMotion: 'reduce',
    ...(touch ? { hasTouch: true, isMobile: true } : {})
  });
  if (theme) await context.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
  await context.route('**/i.ytimg.com/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: YT_THUMB_SVG }));
  const problems = [];
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push('pageerror: ' + String(e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text().slice(0, 300)); });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  let frame = null;
  for (let i = 0; i < 80 && !frame; i++) {
    frame = page.frames().find((f) => f !== page.mainFrame() && /views\/track58-pinboard/.test(f.url()));
    if (!frame) await new Promise((r) => setTimeout(r, 100));
  }
  try { await frame.waitForSelector('#cardLayer .card', { timeout: 20000 }); }
  catch (e) { throw new Error(`보드 화면이 열리지 않았다(${width}×${height}): ${String(e).slice(0, 200)}`); }
  await page.waitForTimeout(1200);
  return { context, page, frame, problems };
}

// #1245: compare restored positions only after card motion and the next paint settle.
const waitForBoardCardsToSettle = (frame) => frame.evaluate(async () => {
  const cards = [...document.querySelectorAll('#cardLayer .card')];
  const motions = cards.flatMap((card) => card.getAnimations({ subtree: true }))
    .filter((a) => Number.isFinite(a.effect?.getComputedTiming()?.endTime));
  // Replaced transitions reject their finished promise; the replacement is captured below.
  await Promise.all(motions.map((a) => a.finished.catch(() => {})));
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const replacements = cards.flatMap((card) => card.getAnimations({ subtree: true }))
    .filter((a) => Number.isFinite(a.effect?.getComputedTiming()?.endTime));
  await Promise.all(replacements.map((a) => a.finished.catch(() => {})));
  await new Promise((resolve) => requestAnimationFrame(resolve));
});

const geometry = (frame) => frame.evaluate(() => {
  const cards = [...document.querySelectorAll('#cardLayer .card')].map((c) => ({ id: c.dataset.id, x: c.offsetLeft, y: c.offsetTop, w: c.offsetWidth, h: c.offsetHeight }));
  let pairs = 0;
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
    const a = cards[i], b = cards[j];
    if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2) pairs++;
  }
  return { cards, pairs, cols: [...new Set(cards.map((c) => c.x))].length };
});

test('#619-6 화면: 순서로 저장된 트리는 그 순서대로 보이고, 끌면 그 자리에 끼어든다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  // 순서가 날짜순과 다르게 저장된 트리(rank = 뒤집힌 순서). 처음엔 '날짜순'이라 날짜순으로 보인다.
  const tree = starTree(8);
  tree.moments.forEach((m, i) => { m.y = -10000 + (8 - 1 - i); m.x = 150; });
  const server = await serve({ '/__host-order.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame, problems } = await openHost(browser, `${base}/__host-order.html`, { width: 1440, height: 900 });
    // '내 배치'를 열면 저장된 순서가 그대로 보인다 — 순서 맨 앞(s7)이 왼쪽 위.
    await frame.evaluate(() => document.querySelector('[data-board-mode="mine"]').click());
    await page.waitForTimeout(900);
    const g0 = await geometry(frame);
    const firstByPos = [...g0.cards].sort((a, b) => a.y - b.y || a.x - b.x)[0]?.id;
    assert.equal(firstByPos, 's7', '맨 위 왼쪽 카드는 저장 순서의 첫 장(날짜순이 아니다)');
    assert.equal(g0.pairs, 0, '겹침 없음');
    // 순서 5번(s2)을 순서 2번(s5) 뒤로 끌어 끼운다.
    const grab = await frame.evaluate(() => {
      const el = document.querySelector('[data-id="s2"]');
      const r = el.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, onButton: !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('button') };
    });
    assert.equal(grab.onButton, false, '카드 가운데는 끌 수 있다');
    const target = await frame.evaluate(() => {
      const el = document.querySelector('[data-id="s5"]');
      const r = el.getBoundingClientRect(), z = r.width / (el.offsetWidth || 1);
      // s5의 월드 중심에서 200px 오른쪽 — 끼워 넣기 판정의 '뒤'.
      return { x: r.left + r.width / 2 + 200 * z, y: r.top + r.height / 2 };
    });
    await page.mouse.move(grab.cx, grab.cy);
    await page.mouse.down();
    await page.mouse.move(target.x, target.y, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(1000);
    const sync = await page.evaluate(() => window.LT41_MESSAGES.filter((m) => m.type === 'lt41-board-sync').at(-1));
    assert.ok(sync?.moments, '저장 메시지가 간다');
    const sent = new Map(sync.moments.map((m) => [m.id, m.y]));
    for (const [id, y] of sent) assert.ok(M.isOrderY(y), `보내는 y가 순서 값이다(${id}=${y})`);
    const ranks = [...new Set(sync.moments.map((m) => m.y))].sort((a, b) => a - b);
    assert.deepEqual(ranks, Array.from({ length: 8 }, (_, i) => -10000 + i), '순위가 0부터 끊김 없이 간다');
    assert.equal(sent.get('s2'), -10000 + 3, '끈 카드는 s5 바로 뒤(순위 3)로 끼어든다');
    // 삽입점 앞사용자(s6, 순위1)는 그대로, بین(insert) 뒤(s4)는 한 칸 밀린다.
    assert.equal(sent.get('s6'), -10000 + 1, '삽입점 앞 사용자는 그대로');
    assert.equal(sent.get('s4'), -10000 + 4, '삽입점 뒤 사용자는 한 칸 밀린다');
    const g1 = await geometry(frame);
    assert.equal(g1.pairs, 0, '끼운 뒤에도 겹침 0');
    // 폭을 바꾸면 순서도 그대로다(390에서 다시 열면 순서 첫 장이 맨 위).
    await context.close();
    const narrow = await openHost(browser, `${base}/__host-order.html`, { width: 390, height: 844 });
    const n1 = await geometry(narrow.frame);
    const topAt390 = [...n1.cards].sort((a, b) => a.y - b.y)[0]?.id;
    assert.equal(topAt390, 's7', '390에서도 맨 위는 저장 순서의 첫 장(폭이 바뀌어도 순서는 같다)');
    await narrow.context.close();
    assert.equal(problems.length, 0, `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
  } finally { await browser.close(); server.close(); }
});

test('#619-6 화면: 옛 x·y만 있는 트리도 내 배치에서 세로 한 줄이 되지 않는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(26, { old: true, mixed: true });
  const server = await serve({ '/__host-legacy.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame, problems } = await openHost(browser, `${base}/__host-legacy.html`, { width: 1440, height: 900 });
    await frame.evaluate(() => document.querySelector('[data-board-mode="mine"]').click());
    await page.waitForTimeout(900);
    const g = await geometry(frame);
    assert.ok(g.cols >= 3, `열이 여러 개다(${g.cols}열) — 세로 한 줄이 아니다`);
    assert.equal(g.pairs, 0, '겹침 없음');
    assert.equal(problems.length, 0, `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
    await context.close();
  } finally { await browser.close(); server.close(); }
});

test('#619-6 문서: updates.json 다음 버전(4.1.4)에 끼워 넣기 한 줄이 team 출처로 있다', () => {
  const updates = JSON.parse(fs.readFileSync(new URL('../public/v41/updates.json', import.meta.url), 'utf8'));
  const next = updates.find((e) => e.version === '4.1.4');
  assert.ok(next, '다음 버전 항목이 있다');
  assert.ok(next.items.some((i) => /끼워|사이/.test(i.text) && i.source === 'team'), '끼워 넣기 한 줄이 team 출처로 있다');
});

test('#1072 A-17 화면: 카드 앞으로·뒤로 단추로 순서를 바꾸고 초점이 단추에 남는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  // 날짜순(초기 순서): s7→s0. s5(순위 2)의 '앞으로'를 누르면 s6(순위 1)과 자리를 바꾼다.
  const tree = starTree(8);
  const server = await serve({ '/__host-order-btn.html': hostHTMLWithSaveReplies(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame, problems } = await openHost(browser, `${base}/__host-order-btn.html`, { width: 1440, height: 900 });
    await frame.evaluate(() => document.querySelector('[data-board-mode="mine"]').click());
    await page.waitForTimeout(900);
    // 단추가 카드마다 있고, 이름은 카드 제목과 함께 '한 장 앞으로/뒤로'를 말한다.
    const btns = await frame.evaluate(() => [...document.querySelectorAll('.orderBtn')].map((b) => ({ id: b.dataset.orderId, dir: b.dataset.orderDir, label: b.getAttribute('aria-label') })));
    assert.equal(btns.length, 16, '카드 8장에 앞으로·뒤로 단추가 하나씩 있다');
    const s5prev = btns.find((b) => b.id === 's5' && b.dir === 'prev');
    assert.equal(s5prev.label, '모은 순간 6 카드를 한 장 앞으로', `단추 이름에 카드 제목이 들어간다: ${s5prev.label}`);
    // '앞으로'를 누른다 — s5는 한 자리 앞으로(s6와 자리를 바꾼다), 나머지는 그대로다.
    await frame.evaluate(() => document.querySelector('.orderBtn[data-order-id="s5"][data-order-dir="prev"]').click());
    await page.waitForTimeout(900);
    const sync = await page.evaluate(() => window.LT41_MESSAGES.filter((m) => m.type === 'lt41-board-sync').at(-1));
    assert.ok(sync?.moments, '순서 저장 메시지가 간다');
    const rank = new Map(sync.moments.map((m) => [m.id, m.y]));
    assert.equal(rank.get('s5'), -10000 + 1, 's5는 한 자리 앞으로 간다');
    assert.equal(rank.get('s6'), -10000 + 2, '밀린 s6은 한 자리 뒤로 간다');
    assert.equal(rank.get('s7'), -10000 + 0, '맨 앞은 그대로다');
    assert.equal(rank.get('s4'), -10000 + 3, 's4는 그대로다');
    const focus = await frame.evaluate(() => { const a = document.activeElement; return a && a.classList.contains('orderBtn') ? { id: a.dataset.orderId, dir: a.dataset.orderDir } : null; });
    assert.deepEqual(focus, { id: 's5', dir: 'prev' }, '옮긴 뒤에도 같은 단추에 초점이 남아 여러 장을 이어서 옮길 수 있다');
    // '뒤로'를 다시 누르면 원래 자리로 돌아온다(되돌리기와 별개의 자리 이동).
    await frame.evaluate(() => document.querySelector('.orderBtn[data-order-id="s5"][data-order-dir="next"]').click());
    await page.waitForTimeout(900);
    const sync2 = await page.evaluate(() => window.LT41_MESSAGES.filter((m) => m.type === 'lt41-board-sync').at(-1));
    const rank2 = new Map(sync2.moments.map((m) => [m.id, m.y]));
    assert.equal(rank2.get('s5'), -10000 + 2, '뒤로를 누르면 원래 순위로 돌아온다');
    assert.equal(rank2.get('s6'), -10000 + 1, 's6도 원래 순위로 돌아온다');
    const g = await geometry(frame);
    assert.equal(g.pairs, 0, '순서를 옮긴 뒤에도 겹침 0');
    assert.equal(problems.length, 0, `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
    await context.close();
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

test('#1072 A-17 화면: 공유·예시로 보는 읽기 전용 보드에는 순서 단추가 없다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(6);
  const host = hostHTML(tree).replace('writable:true', 'writable:false').replace('owned:true', 'owned:false');
  const server = await serve({ '/__host-order-readonly.html': host });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, frame } = await openHost(browser, `${base}/__host-order-readonly.html`, { width: 1440, height: 900 });
    const count = await frame.evaluate(() => document.querySelectorAll('.orderBtn').length);
    assert.equal(count, 0, '읽기 전용 보드에는 순서 단추를 만들지 않는다');
    await context.close();
  } finally { await browser.close(); server.close(); }
});

test('#1245 화면: 날짜순에서 끌면 내 배치로 바뀌고 점선 칸·카드 이동·되돌리기 저장이 이어진다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(8);
  tree.moments.forEach((m, i) => { m.x = 150; m.y = -10000 + i; });
  const initialOrder = M.orderOfMoments(tree.moments);
  const server = await serve({ '/__host-board-drag.html': hostHTMLWithSaveReplies(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame, problems } = await openHost(browser, `${base}/__host-board-drag.html`, { width: 1440, height: 900 });
    const before = await frame.evaluate(() => Object.fromEntries([...document.querySelectorAll('#cardLayer .card')].map((el) => { const r = el.getBoundingClientRect(); return [el.dataset.id, { x: r.x, y: r.y }]; })));
    assert.equal(await frame.locator('[data-board-mode="date"]').getAttribute('aria-pressed'), 'true', '처음은 날짜순이다');
    const dragged = await frame.locator('.card[data-id="s2"]').boundingBox();
    await page.mouse.move(dragged.x + dragged.width / 2, dragged.y + dragged.height / 2);
    await page.mouse.down();
    await page.mouse.move(dragged.x + dragged.width / 2 + 9, dragged.y + dragged.height / 2 + 6);
    await page.waitForTimeout(220);
    assert.equal(await frame.locator('[data-board-mode="mine"]').getAttribute('aria-pressed'), 'true', '4px 넘게 움직이면 내 배치로 바뀐다');
    const target = await frame.locator('.card[data-id="s7"]').boundingBox();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 10 });
    await page.waitForTimeout(250);
    const preview = await frame.evaluate((old) => {
      const dragged = document.querySelector('.card.dragLift');
      const placeholder = document.querySelector('.boardDropPlaceholder');
      const moved = [...document.querySelectorAll('#cardLayer .card')].filter((el) => {
        if (el === dragged) return false;
        const r = el.getBoundingClientRect();
        const was = old[el.dataset.id];
        return Math.abs(r.x - was.x) > 8 || Math.abs(r.y - was.y) > 8;
      }).length;
      return {
        count: document.querySelectorAll('.boardDropPlaceholder').length,
        border: placeholder && getComputedStyle(placeholder).borderTopStyle,
        size: placeholder && { w: placeholder.offsetWidth, h: placeholder.offsetHeight },
        draggedSize: dragged && { w: dragged.offsetWidth, h: dragged.offsetHeight },
        duration: (() => { const moving = document.querySelector('.card.shiftPreview:not(.dragLift)'); return moving && getComputedStyle(moving).transitionDuration; })(),
        moved
      };
    }, before);
    assert.equal(preview.count, 1, '끄는 동안 빈 칸은 하나다');
    assert.equal(preview.border, 'dashed', '빈 칸 테두리는 점선이다');
    assert.deepEqual(preview.size, preview.draggedSize, '빈 칸 크기는 끄는 카드와 같다');
    assert.match(preview.duration, /0\.2s/, '다른 카드는 약 200ms에 걸쳐 움직인다');
    assert.ok(preview.moved > 0, '끄는 동안 다른 카드 위치가 바뀐다');
    await page.mouse.up();
    await frame.locator('.boardOrderUndo').waitFor({ state: 'visible', timeout: 5000 });
    const saved = await page.evaluate(() => window.LT41_SAVES[0]);
    assert.ok(saved, '놓은 순서가 저장 호출에 실린다');
    assert.notDeepEqual(M.orderOfMoments(saved), initialOrder, '놓은 뒤 저장 순서가 달라진다');
    assert.match(await frame.locator('#toast').innerText(), /배치를 저장했어요/);
    assert.equal(await frame.locator('.boardOrderUndo').innerText(), '되돌리기');
    await frame.locator('.boardOrderUndo').click();
    await page.waitForFunction(() => window.LT41_SAVES.length === 2, undefined, { timeout: 5000 });
    const restored = await page.evaluate(() => window.LT41_SAVES[1]);
    assert.deepEqual(M.orderOfMoments(restored), initialOrder, '되돌리기가 이전 순서를 복원한다');
    assert.equal((await page.evaluate(() => window.LT41_SAVES.length)), 2, '되돌리기도 저장 호출을 한 번 보낸다');
    assert.equal(problems.length, 0, `화면 오류 없음 (${problems.join(' | ') || '없음'})`);
    await context.close();
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

test('#1245 처음대로: 확인 한 번 뒤 순서 값이 비워지고 날짜순으로 돌아간다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(8);
  tree.moments.forEach((m, i) => { m.x = 150; m.y = -10000 + i; });
  const server = await serve({ '/__host-board-reset.html': hostHTMLWithSaveReplies(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame } = await openHost(browser, `${base}/__host-board-reset.html`, { width: 1440, height: 900 });
    let confirmations = 0;
    page.on('dialog', async (dialog) => { confirmations++; await dialog.dismiss(); });
    await frame.locator('[data-board-mode=mine]').click();
    await frame.locator('#boardResetOrderBtn').click();
    const confirm = frame.locator('#lt-confirm');
    await confirm.waitFor({ state: 'visible' });
    assert.equal(confirmations, 0, '브라우저 기본 확인 창을 쓰지 않는다');
    assert.equal(await confirm.locator('#lt-confirm-cancel').evaluate((el) => el === document.activeElement), true, '취소가 기본 초점이다');
    await confirm.locator('#lt-confirm-ok').click();
    await page.waitForFunction(() => window.LT41_SAVES.length === 1);
    const saved = await page.evaluate(() => window.LT41_SAVES[0]);
    assert.equal(await confirm.count(), 1, '확인 창은 한 번만 열리고 그대로 닫힌다');
    assert.equal(await confirm.locator('#lt-confirm-ok').isVisible(), false);
    assert.equal(M.orderOfMoments(saved), null, '저장 문서에 순서 값이 남지 않는다');
    assert.ok(saved.every((m) => m.x === null && m.y === null), '기존 칸 위치도 함께 정리한다');
    assert.equal(await frame.locator('[data-board-mode="date"]').getAttribute('aria-pressed'), 'true', '날짜순으로 돌아간다');
    const top = await frame.evaluate(() => [...document.querySelectorAll('#cardLayer .card')].map((el) => ({ id: el.dataset.id, y: el.offsetTop, x: el.offsetLeft })).sort((a, b) => a.y - b.y || a.x - b.x)[0]?.id);
    assert.equal(top, 's7', '날짜순의 최신 카드가 먼저 보인다');
    await context.close();
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

test('#1245 저장 실패: 끌기 전 자리로 돌아가고 실패 안내를 보인다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(8);
  tree.moments.forEach((m, i) => { m.x = 150; m.y = -10000 + i; });
  const server = await serve({ '/__host-board-fail.html': hostHTMLWithSaveReplies(tree, { saveOk: false }) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame } = await openHost(browser, `${base}/__host-board-fail.html`, { width: 1440, height: 900 });
    const before = await frame.evaluate(() => Object.fromEntries([...document.querySelectorAll('#cardLayer .card')].map((el) => { const r = el.getBoundingClientRect(); return [el.dataset.id, { x: r.x, y: r.y }]; })));
    const dragged = await frame.locator('.card[data-id="s2"]').boundingBox();
    await page.mouse.move(dragged.x + dragged.width / 2, dragged.y + dragged.height / 2);
    await page.mouse.down();
    await page.mouse.move(dragged.x + dragged.width / 2 + 9, dragged.y + dragged.height / 2 + 6);
    await page.waitForTimeout(220);
    const target = await frame.locator('.card[data-id="s7"]').boundingBox();
    await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 10 });
    await page.waitForTimeout(250);
    await page.mouse.up();
    await frame.locator('#saveFail.show').waitFor({ state: 'visible', timeout: 5000 });
    await waitForBoardCardsToSettle(frame);
    const restored = await frame.evaluate(() => ({
      mode: document.querySelector('[data-board-mode="date"]').getAttribute('aria-pressed'),
      positions: Object.fromEntries([...document.querySelectorAll('#cardLayer .card')].map((el) => { const r = el.getBoundingClientRect(); return [el.dataset.id, { x: r.x, y: r.y }]; }))
    }));
    assert.equal(restored.mode, 'true', '실패하면 시작한 날짜순으로 돌아간다');
    for (const [id, pos] of Object.entries(before)) {
      assert.ok(Math.abs(restored.positions[id].x - pos.x) <= 2, `${id}의 가로 자리를 되돌린다`);
      assert.ok(Math.abs(restored.positions[id].y - pos.y) <= 2, `${id}의 세로 자리를 되돌린다`);
    }
    assert.match(await frame.locator('#saveFail').innerText(), /배치를 저장하지 못했어요/);
    assert.equal(await frame.locator('.boardOrderUndo').count(), 0, '실패 때 되돌리기 단추는 띄우지 않는다');
    await context.close();
  } finally { await browser.close(); server.close(); }
});

test('#1245 390px 손가락: 짧게 누르면 순간을 열고 끌면 빈 칸·저장·되돌리기가 같다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(8);
  tree.moments.forEach((m, i) => { m.x = 150; m.y = -10000 + i; });
  const initialOrder = M.orderOfMoments(tree.moments);
  const server = await serve({ '/__host-board-touch.html': hostHTMLWithSaveReplies(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame, problems } = await openHost(browser, `${base}/__host-board-touch.html`, { width: 390, height: 844, touch: true });
    const tap = await frame.evaluate(() => {
      const el = [...document.querySelectorAll('#cardLayer .card')].find((card) => { const r = card.getBoundingClientRect(); return r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight; });
      const r = el.getBoundingClientRect();
      return { id: el.dataset.id, x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.touchscreen.tap(tap.x, tap.y);
    await frame.locator('#detail.open').waitFor({ state: 'visible', timeout: 3000 });
    await frame.locator('#detailClose').click();
    await page.waitForTimeout(350);
    await frame.evaluate(() => {
      window.__pointerTrace = [];
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
        document.addEventListener(type, (event) => window.__pointerTrace.push({ type, pointerType: event.pointerType, x: event.clientX, y: event.clientY, id: event.target?.dataset?.id || '' }), true);
    });
    const visible = await frame.evaluate(() => [...document.querySelectorAll('#cardLayer .card')].map((el) => { const r = el.getBoundingClientRect(); return { id: el.dataset.id, x: r.x, y: r.y, w: r.width, h: r.height, visible: r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight }; }).filter((item) => item.visible));
    const dragged = visible.find((item) => item.id === tap.id) || visible[0];
    const target = visible.find((item) => item.id !== dragged.id);
    const cdp = await context.newCDPSession(page);
    const point = (x, y) => ({ id: 1, x, y, radiusX: 2, radiusY: 2, force: 1, rotationAngle: 0 });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(dragged.x + dragged.w / 2, dragged.y + dragged.h / 2)] });
    await page.waitForTimeout(60);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(dragged.x + dragged.w / 2 + 10, dragged.y + dragged.h / 2 + 5)] });
    await page.waitForTimeout(220);
    const touchState = await frame.evaluate(() => ({
      mode: document.querySelector('[data-board-mode="mine"]').getAttribute('aria-pressed'),
      trace: window.__pointerTrace
    }));
    assert.equal(touchState.mode, 'true', `손가락 끌기도 내 배치로 바뀐다 ${JSON.stringify(touchState)}`);
    assert.ok(touchState.trace.some((event) => event.type === 'pointerdown' && event.pointerType === 'touch'), '손가락 포인터 입력이 전달된다');
    const targetBox = await frame.locator(`.card[data-id="${target.id}"]`).boundingBox();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2)] });
    await page.waitForTimeout(250);
    const preview = await frame.evaluate(() => {
      const placeholder = document.querySelector('.boardDropPlaceholder');
      return {
        count: document.querySelectorAll('.boardDropPlaceholder').length,
        dashed: placeholder && getComputedStyle(placeholder).borderTopStyle === 'dashed',
        duration: (() => { const moving = document.querySelector('.card.shiftPreview:not(.dragLift)'); return moving && getComputedStyle(moving).transitionDuration; })(),
        moved: [...document.querySelectorAll('#cardLayer .card.shiftPreview')].length
      };
    });
    assert.equal(preview.count, 1, '손가락 끄는 동안 빈 칸 하나가 보인다');
    assert.equal(preview.dashed, true, '빈 칸은 점선이다');
    assert.match(preview.duration, /0\.2s/, '390px에서도 다른 카드는 약 200ms에 걸쳐 움직인다');
    assert.ok(preview.moved > 0, '다른 카드가 움직인다');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await frame.locator('.boardOrderUndo').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal((await page.evaluate(() => window.LT41_SAVES.length)), 1, '손가락으로 놓은 배치를 저장한다');
    await frame.locator('.boardOrderUndo').click();
    await page.waitForFunction(() => window.LT41_SAVES.length === 2, undefined, { timeout: 5000 });
    const restored = await page.evaluate(() => window.LT41_SAVES[1]);
    assert.deepEqual(M.orderOfMoments(restored), initialOrder, '손가락 끌기도 이전 순서로 되돌린다');
    assert.equal(problems.length, 0, `화면 오류 없음 (${problems.join(' | ') || '없음'})`);
    await context.close();
  } finally { await browser.close(); server.close(); }
});

test('#1273 9번 되돌리기 토스트: 단추 있음 10초·없음 기존 시간·올려 두면 멈춤', () => {
  const api = globalThis.LTToastTimer;
  assert.equal(typeof api.createToastTimer, 'function');
  assert.ok(api.ACTION_TOAST_MS >= 10000, `단추 있는 안내는 10초 이상(${api.ACTION_TOAST_MS})`);
  assert.equal(api.PLAIN_TOAST_MS, 2200, '단추 없는 안내 시간은 그대로');

  let clock = 0, seq = 0;
  const timers = new Map();
  const timer = api.createToastTimer({
    now: () => clock,
    setTimer: (fn, ms) => { const id = ++seq; timers.set(id, { fn, at: clock + ms }); return id; },
    clearTimer: (id) => timers.delete(id)
  });
  const fire = () => {
    for (const [id, entry] of [...timers]) if (entry.at <= clock) { timers.delete(id); entry.fn(); }
  };
  const el = {
    listeners: {},
    addEventListener(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); },
    emit(name, extra = {}) { for (const fn of this.listeners[name] || []) fn({ currentTarget: this, ...extra }); }
  };
  let expired = 0;
  timer.arm(el, api.ACTION_TOAST_MS, () => { expired += 1; });
  assert.equal(timer.snapshot().remaining, 10000);
  clock = 3000; fire();
  assert.equal(expired, 0, '3초에는 사라지지 않는다');
  el.emit('mouseenter');
  assert.equal(timer.snapshot().paused, true);
  assert.equal(timer.snapshot().remaining, 7000, '올린 시점의 남은 시간을 지킨다');
  clock = 20000; fire();
  assert.equal(expired, 0, '마우스를 올려 둔 동안에는 시간이 흐르지 않는다');
  el.emit('mouseleave');
  assert.equal(timer.snapshot().paused, false);
  clock = 26000; fire();
  assert.equal(expired, 0);
  clock = 27000; fire();
  assert.equal(expired, 1, '벗어난 뒤 남은 시간이 지나면 사라진다');

  timer.arm(el, api.ACTION_TOAST_MS, () => { expired += 1; });
  clock += 1000;
  el.emit('focusin');
  assert.equal(timer.snapshot().paused, true, '초점이 들어가도 멈춘다');
  clock += 20000; fire();
  assert.equal(expired, 1, '초점이 있는 동안에는 사라지지 않는다');
  el.emit('focusout', { relatedTarget: null });
  clock += 10000; fire();
  assert.equal(expired, 2, '초점이 빠진 뒤 남은 시간 뒤 사라진다');

  // 안내 노드를 다시 그리는 목록은 노드가 없는 자리에 걸고 부모 위임 사건으로 멈춘다.
  timer.arm(null, api.ACTION_TOAST_MS, () => { expired += 1; });
  timer.setHovering(true);
  clock += 20000; fire();
  assert.equal(expired, 2, '위임한 마우스 상태도 10초를 넘겨 지킨다');
  timer.setHovering(false);
  timer.setFocusing(true);
  clock += 20000; fire();
  assert.equal(expired, 2, '위임한 초점 상태도 10초를 넘겨 지킨다');
  timer.setFocusing(false);
  clock += 10000; fire();
  assert.equal(expired, 3, '두 상태가 모두 풀린 뒤에는 남은 시간 뒤 사라진다');
});

test('#1273 9번 보드 토스트는 공통 타이머를 쓰고 단추 없는 시간은 그대로다', () => {
  const classes = new Set();
  const element = {
    dataset: {},
    classList: {
      add: (...names) => names.forEach(name => classes.add(name)),
      remove: (...names) => names.forEach(name => classes.delete(name)),
    },
    replaceChildren(...children) { this.children = children; },
  };
  const arms = [];
  const board = {
    window: { LTToastTimer: globalThis.LTToastTimer },
    toastTimer: { arm: (target, delay, expire) => arms.push({ target, delay, expire }), cancel() {} },
    activeBoardOrderUndo: null,
    $: () => element,
    document: { createElement: () => ({ addEventListener() {} }) },
  };
  runInNewContext(orderScript, board);
  board.toast('시험 안내');
  assert.equal(element.textContent, '시험 안내');
  assert.equal(arms[0].target, element);
  assert.equal(arms[0].delay, globalThis.LTToastTimer.PLAIN_TOAST_MS);
  assert.ok(classes.has('show'));
  arms[0].expire();
  assert.equal(classes.has('show'), false);

  board.showBoardOrderUndo();
  assert.equal(element.children[1].textContent, '되돌리기');
  assert.equal(arms[1].target, element);
  assert.equal(arms[1].delay, globalThis.LTToastTimer.ACTION_TOAST_MS);
  arms[1].expire();
  assert.equal(element.children.length, 0);
  assert.equal(classes.has('show'), false);
});

test('#1273 처음대로 취소: 공통 확인 창에서 취소하면 아무것도 바뀌지 않는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(8);
  tree.moments.forEach((m, i) => { m.x = 150; m.y = -10000 + i; });
  const server = await serve({ '/__host-board-reset-cancel.html': hostHTMLWithSaveReplies(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame } = await openHost(browser, `${base}/__host-board-reset-cancel.html`, { width: 1440, height: 900 });
    let nativeDialogs = 0;
    page.on('dialog', async (dialog) => { nativeDialogs++; await dialog.dismiss(); });
    const before = await frame.evaluate(() => [...document.querySelectorAll('#cardLayer .card')].map((el) => el.dataset.id));
    await frame.locator('[data-board-mode=mine]').click();
    const beforeMode = await frame.locator('[data-board-mode="date"]').getAttribute('aria-pressed');
    await frame.locator('#boardResetOrderBtn').click();
    const confirm = frame.locator('#lt-confirm');
    await confirm.waitFor({ state: 'visible' });
    await confirm.locator('#lt-confirm-cancel').click();
    assert.equal(await confirm.isVisible(), false, '취소하면 확인 창이 닫힌다');
    assert.equal(nativeDialogs, 0, '브라우저 기본 확인 창을 쓰지 않는다');
    assert.equal(await page.evaluate(() => window.LT41_SAVES.length), 0, '저장 요청을 보내지 않는다');
    const after = await frame.evaluate(() => [...document.querySelectorAll('#cardLayer .card')].map((el) => el.dataset.id));
    assert.deepEqual(after, before, '카드 순서가 그대로다');
    assert.equal(await frame.locator('[data-board-mode="date"]').getAttribute('aria-pressed'), beforeMode, '배치 모드가 그대로다');
    await context.close();
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

test('#1273 배치 초기화는 내 배치에서 한 번 묻고 취소하면 저장하지 않는다', async () => {
  const questions = [];
  const board = {
    boardMode: 'date',
    boardLayoutSaving: false,
    drag: null,
    boardSaveEnabled: () => true,
    askConfirm: async question => { questions.push(question); return false; },
    saveBoardLayout: () => assert.fail('취소한 배치를 저장하면 안 된다'),
  };
  runInNewContext(orderScript, board);
  await board.resetBoardOrder();
  assert.equal(questions.length, 0);
  board.boardMode = 'mine';
  await board.resetBoardOrder();
  assert.equal(questions.length, 1);
  assert.equal(board.boardMode, 'mine');
});


test('#1321 화면: 넓은 화면의 빈 판 안내는 자리가 넉넉할 때만 보인다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve({
    '/__host-board-hint-3.html': hostHTMLWithSaveReplies(starTree(3)),
    '/__host-board-hint-30.html': hostHTMLWithSaveReplies(starTree(30))
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const theme of ['night', 'garden']) {
      for (const count of [3, 30]) {
        const { context, frame, problems } = await openHost(browser, `${base}/__host-board-hint-${count}.html`, { width: 1440, height: 900, theme });
        const hint = await frame.evaluate(() => {
          const el = document.getElementById('boardEmptyHint');
          if (!el) return null;
          const s = getComputedStyle(el);
          return {
            hidden: el.hidden,
            text: el.textContent.trim(),
            pointerEvents: s.pointerEvents,
            borderStyle: s.borderTopStyle,
            borderColor: s.borderTopColor,
            count: document.querySelectorAll('#boardEmptyHint').length,
            height: el.offsetHeight,
            rowHeight: Math.max(...boardCards().map((card) => card.h))
          };
        });
        assert.deepEqual(problems, [], `${theme}/${count}: 화면 오류 없음`);
        assert.ok(hint, `${theme}/${count}: 안내 요소가 있다`);
        assert.equal(hint.count, 1, `${theme}/${count}: 안내는 하나다`);
        assert.equal(hint.hidden, count === 30, `${theme}/${count}: 3장은 보이고 30장은 숨는다`);
        if (count === 3) {
          assert.ok(hint.height >= 120 && hint.height <= hint.rowHeight * 0.6 + 1, '점선은 한 줄 이하의 끌어 놓을 높이만 남긴다');
          assert.equal(hint.text, '순간을 끌어 여기에 놓아 보세요', `${theme}: 안내 문구`);
          assert.equal(hint.pointerEvents, 'none', `${theme}: 누르기에 영향을 주지 않는다`);
          assert.equal(hint.borderStyle, 'dashed', `${theme}: 점선 테두리`);
        }
        await context.close();
      }
    }
  } finally { await browser.close(); server.close(); }
});

test('#1321 화면: 끄는 동안 점선이 진해지고 놓으면 돌아온다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve({ '/__host-board-hint-drag.html': hostHTMLWithSaveReplies(starTree(3)) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame } = await openHost(browser, `${base}/__host-board-hint-drag.html`, { width: 1440, height: 900, theme: 'night' });
    const before = await frame.evaluate(() => getComputedStyle(document.getElementById('boardEmptyHint')).borderTopColor);
    const box = await frame.locator('#cardLayer .card').first().boundingBox();
    assert.ok(box, '끌 카드가 있다');
    await page.mouse.move(box.x + 48, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 108, box.y + box.height / 2 + 40, { steps: 8 });
    await page.waitForTimeout(200);
    const during = await frame.evaluate(() => ({
      dragging: document.body.classList.contains('board-hint-drag'),
      color: getComputedStyle(document.getElementById('boardEmptyHint')).borderTopColor
    }));
    assert.equal(during.dragging, true, '끄는 동안 표시한다');
    assert.notEqual(during.color, before, '점선 색이 진해진다');
    await page.mouse.up();
    await page.waitForTimeout(200);
    const after = await frame.evaluate(() => ({
      dragging: document.body.classList.contains('board-hint-drag'),
      color: getComputedStyle(document.getElementById('boardEmptyHint')).borderTopColor
    }));
    assert.equal(after.dragging, false, '놓으면 표시가 사라진다');
    assert.notEqual(after.color, during.color, '놓으면 강조 색이 풀린다');
    await context.close();
  } finally { await browser.close(); server.close(); }
});

test('#1321 화면: 390와 공유 보기에는 안내가 없다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const shareTree = starTree(3);
  const shareHost = hostHTML(shareTree)
    .replace('data-member="in"', 'data-member="out"')
    .replace('source:\'server\',writable:true,owned:true', 'source:\'share\',writable:false,owned:false');
  const server = await serve({
    '/__host-board-hint-390.html': hostHTMLWithSaveReplies(starTree(3)),
    '/__host-board-hint-share.html': shareHost
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [label, url, vp] of [
      ['390', `${base}/__host-board-hint-390.html`, { width: 390, height: 844, touch: true }],
      ['공유 보기', `${base}/__host-board-hint-share.html`, { width: 1440, height: 900 }]
    ]) {
      const { context, frame } = await openHost(browser, url, vp);
      const hidden = await frame.evaluate(() => {
        const el = document.getElementById('boardEmptyHint');
        return !el || el.hidden;
      });
      assert.equal(hidden, true, `${label}: 안내가 보이지 않는다`);
      await context.close();
    }
  } finally { await browser.close(); server.close(); }
});

// #1919 4번: 끌기 좌표가 옛 고정 범위(세로 120~760)에 묶여 셋째 줄부터의 카드가 위로 튀었다.
// 판의 실제 크기를 따라 손을 따라오고, 놓은 자리(넷째 줄)에 순서가 저장되는지 실제 끌기로 본다.
test('#1919 4번: 셋째 줄·맨 아래 줄 카드를 끌면 손을 따라오고 놓은 자리에 저장된다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(16);
  tree.moments.forEach((m, i) => { m.x = 150; m.y = -10000 + i; });
  const server = await serve({ '/__host-board-drag-1919.html': hostHTMLWithSaveReplies(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame, problems } = await openHost(browser, `${base}/__host-board-drag-1919.html`, { width: 1440, height: 900 });
    await frame.locator('[data-board-mode="mine"]').click();
    await page.waitForTimeout(400);
    // 넓은 화면 4칸이라 16장은 네 줄(top 150·516·882·1248)이다. 셋째·넷째 줄이 함께 보이게 판을 옮긴다.
    const showRows = () => frame.evaluate(() => {
      const ys = [...new Set(moments.map((m) => m.y))].sort((a, b) => a - b);
      view.z = 0.6; view.x = 40; view.y = 110 - ys[2] * 0.6;
      applyView(false);
      return { ys, rows: ys.map((y) => moments.filter((m) => m.y === y).sort((a, b) => a.x - b.x).map((m) => m.id)) };
    });
    const follow = async (id, dx, dy) => {
      const card = frame.locator(`.card[data-id="${id}"]`);
      const box = await card.boundingBox();
      const sx = box.x + box.width / 2, sy = box.y + box.height / 2;
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      const gaps = [];
      for (let k = 1; k <= 6; k++) {
        await page.mouse.move(sx + (dx * k) / 6, sy + (dy * k) / 6);
        await page.waitForTimeout(30);
        gaps.push(Math.round(Math.abs((await card.boundingBox()).y - (box.y + (dy * k) / 6))));
      }
      await page.mouse.up();
      await page.waitForTimeout(500);
      return gaps;
    };
    let layout = await showRows();
    assert.equal(layout.rows.length, 4, '16장은 네 줄이다');
    // 셋째 줄 카드: 끄는 동안 카드가 손과 같은 만큼 움직인다(전: 세로 760에 묶여 약 73px 위로 튐).
    const third = await follow(layout.rows[2][0], 6, 90);
    assert.ok(Math.max(...third) <= 2, `셋째 줄 카드가 손을 따라온다(어긋남 ${third.join(',')}px)`);
    // 맨 아래 줄 카드: 첫 움직임부터 손을 따라온다(전: 약 293px 위로 튐).
    layout = await showRows();
    const last = await follow(layout.rows.at(-1)[0], 8, 60);
    assert.ok(Math.max(...last) <= 2, `맨 아래 줄 카드가 손을 따라온다(어긋남 ${last.join(',')}px)`);
    // 놓은 자리 저장: 셋째 줄 첫 카드를 넷째 줄 셋째 카드 위에 놓으면 넷째 줄 순서로 저장되고 넷째 줄에 꽂힌다.
    layout = await showRows();
    const src = layout.rows[2][0], dst = layout.rows[3][2];
    const saves = await page.evaluate(() => window.LT41_SAVES.length);
    const a = await frame.locator(`.card[data-id="${src}"]`).boundingBox();
    const b = await frame.locator(`.card[data-id="${dst}"]`).boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 9, a.y + a.height / 2 + 6);
    await page.waitForTimeout(150);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
    await page.waitForTimeout(250);
    const held = await frame.locator(`.card[data-id="${src}"]`).boundingBox();
    assert.ok(Math.abs(held.y + held.height / 2 - (b.y + b.height / 2)) <= 12, `놓기 직전 카드가 손 아래에 있다(${Math.round(held.y)} / ${Math.round(b.y)})`);
    await page.mouse.up();
    await page.waitForFunction((n) => window.LT41_SAVES.length > n, saves, { timeout: 5000 });
    const saved = M.orderOfMoments(await page.evaluate(() => window.LT41_SAVES.at(-1)));
    const at = saved.indexOf(src);
    assert.ok(at >= 12 && at <= 15, `놓은 넷째 줄 순서(12~15)로 저장된다 — ${at}번째`);
    assert.deepEqual(saved, await frame.evaluate(() => momentOrder.slice()), '저장한 순서와 판 순서가 같다');
    const placed = await frame.evaluate((id) => { const ys = [...new Set(moments.map((m) => m.y))].sort((p, q) => p - q); return { y: moments.find((m) => m.id === id).y, row4: ys[3] }; }, src);
    assert.equal(placed.y, placed.row4, '놓은 카드가 넷째 줄에 꽂힌다');
    assert.equal(problems.length, 0, `화면 오류 없음 (${problems.join(' | ') || '없음'})`);
    await context.close();
  } finally { await browser.close(); server.close(); }
});

// #1919 16번: '처음대로'가 순서 배열을 undefined로 채워(dateDescOrder는 이미 id 배열) 앞으로·뒤로가 아무 일도 하지 않고
// 끌어 놓기가 어긋났다. 처음대로 뒤에도 앞으로·뒤로·끌어 놓기가 순서대로 저장되는지 본다.
test('#1919 16번: 처음대로 뒤에도 앞으로·뒤로·끌어 놓기가 순서를 지킨다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(8);
  tree.moments.forEach((m, i) => { m.x = 150; m.y = -10000 + i; });
  const server = await serve({ '/__host-board-reset-1919.html': hostHTMLWithSaveReplies(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame, problems } = await openHost(browser, `${base}/__host-board-reset-1919.html`, { width: 1440, height: 900 });
    await frame.locator('[data-board-mode=mine]').click();
    await frame.locator('#boardResetOrderBtn').click();
    await frame.locator('#lt-confirm-ok').click();
    await page.waitForFunction(() => window.LT41_SAVES.length === 1);
    const dateOrder = M.dateDescOrder(tree.moments);
    assert.deepEqual(await frame.evaluate(() => momentOrder.slice()), dateOrder, '처음대로 뒤 순서는 날짜순 id 그대로다(빈 값 없음)');
    await frame.locator('[data-board-mode="mine"]').click();
    await page.waitForTimeout(300);
    // 앞으로: 둘째 카드를 첫째로.
    // 순서 단추는 카드에 올렸을 때 보인다 — 기존 #1072 시험처럼 단추를 직접 누른다.
    await frame.evaluate((id) => document.querySelector(`.orderBtn[data-order-id="${id}"][data-order-dir="prev"]`).click(), dateOrder[1]);
    await page.waitForFunction(() => window.LT41_SAVES.length === 2, undefined, { timeout: 5000 });
    const afterPrev = [dateOrder[1], dateOrder[0], ...dateOrder.slice(2)];
    assert.deepEqual(M.orderOfMoments(await page.evaluate(() => window.LT41_SAVES[1])), afterPrev, '앞으로가 저장된다');
    // 뒤로: 셋째 카드를 넷째로.
    await frame.evaluate((id) => document.querySelector(`.orderBtn[data-order-id="${id}"][data-order-dir="next"]`).click(), afterPrev[2]);
    await page.waitForFunction(() => window.LT41_SAVES.length === 3, undefined, { timeout: 5000 });
    const afterNext = [afterPrev[0], afterPrev[1], afterPrev[3], afterPrev[2], ...afterPrev.slice(4)];
    assert.deepEqual(M.orderOfMoments(await page.evaluate(() => window.LT41_SAVES[2])), afterNext, '뒤로가 저장된다');
    // 끌어 놓기: 여섯째 카드를 첫째 카드 자리에 놓으면 맨 앞에 끼어든다.
    const moving = afterNext[5], target = afterNext[0];
    const a = await frame.locator(`.card[data-id="${moving}"]`).boundingBox();
    const b = await frame.locator(`.card[data-id="${target}"]`).boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 9, a.y + a.height / 2 + 6);
    await page.waitForTimeout(150);
    await page.mouse.move(b.x + 20, b.y + b.height / 2, { steps: 12 });
    await page.waitForTimeout(250);
    await page.mouse.up();
    await page.waitForFunction(() => window.LT41_SAVES.length === 4, undefined, { timeout: 5000 });
    const dropped = M.orderOfMoments(await page.evaluate(() => window.LT41_SAVES[3]));
    assert.equal(dropped.indexOf(moving), 0, `끌어 놓은 카드가 놓은 자리(맨 앞)에 저장된다 — ${dropped.join(',')}`);
    assert.deepEqual([...dropped].sort(), [...dateOrder].sort(), '순간이 빠지거나 겹치지 않는다');
    assert.equal(problems.length, 0, `화면 오류 없음 (${problems.join(' | ') || '없음'})`);
    await context.close();
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

test('#2076 보드 순서 단추와 배치 이력', { skip: REQUIRE ? false : skip, timeout: 120000 }, async t => {
  const tree = starTree(8, { mixed: true });
  for (const [i, moment] of tree.moments.entries()) {
    moment.x = 150;
    moment.y = M.ORDER_Y_BASE + i;
  }
  let browser, server;
  try {
    server = await serve({ '/__host-2076.html': hostHTMLWithSaveReplies(tree) });
    browser = await chromium.launch({ headless: true });
    for (const theme of ['night', 'garden']) {
      const { context, page, frame } = await openHost(browser,
        'http://127.0.0.1:' + server.address().port + '/__host-2076.html', { width: 1440, height: 900, theme });
      try {
        page.setDefaultTimeout(10000);
        await frame.evaluate(async () => {
          const { applyViewAccessibility } = await import('/v41/view-a11y.mjs');
          applyViewAccessibility(document, window);
        });
        const first = frame.locator('.card[data-id="s7"]');
        const detail = frame.locator('#detail.open');
        const counts = () => page.evaluate(() => window.LT41_SAVES.length);
        const savedOrder = async () => M.orderOfMoments(await page.evaluate(() => window.LT41_SAVES.at(-1)));
        const settled = () => frame.waitForFunction(() => !boardLayoutSaving);
        await t.test('4 순서 아이콘 이름·44픽셀·4.5 대비와 영상 분리 — ' + theme, async () => {
          await first.hover();
          const values = await first.evaluate(card => [...card.querySelectorAll('.orderBtn')].map(button => {
            const rect = button.getBoundingClientRect(), thumb = card.querySelector('.lt-yt-preview').getBoundingClientRect();
            const style = getComputedStyle(button.firstElementChild);
            const luminance = value => value.match(/\d+/g).slice(0, 3).map(Number).reduce((sum, channel, index) => {
              const v = channel / 255;
              return sum + (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][index];
            }, 0);
            const colors = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => b - a);
            return { name: button.getAttribute('aria-label'), width: rect.width, height: rect.height, ratio: (colors[0] + 0.05) / (colors[1] + 0.05), overlap: rect.top < thumb.bottom };
          }));
          assert.deepEqual(values.map(x => x.name), [
            tree.moments[7].title + ' 카드를 한 장 앞으로', tree.moments[7].title + ' 카드를 한 장 뒤로'
          ]);
          for (const value of values) assert.ok(value.width >= 44 && value.height >= 44 && value.ratio >= 4.5 && !value.overlap, JSON.stringify(value));
        });

        await t.test('4 휴대폰에서 순서 단추를 누르면 순서를 저장한다 — ' + theme, async () => {
          const mobile = await openHost(browser,
            'http://127.0.0.1:' + server.address().port + '/__host-2076.html', { width: 390, height: 844, touch: true, theme });
          try {
            const card = mobile.frame.locator('.card.isFeatured');
            const id = await card.getAttribute('data-id');
            const before = M.orderOfMoments(tree.moments).indexOf(id);
            assert.ok(before > 0);
            const button = card.locator('[data-order-dir=prev]');
            const area = await button.evaluate(el => {
              const rect = el.getBoundingClientRect();
              const row = el.parentElement;
              const date = row.closest('.card').querySelector('.cardMeta');
              return {
                width: rect.width,
                height: rect.height,
                opacity: getComputedStyle(row).opacity,
                separatesDate: row.getBoundingClientRect().top >= date.getBoundingClientRect().bottom
              };
            });
            assert.ok(area.width >= 44 && area.height >= 44 && area.opacity === '1' && area.separatesDate, JSON.stringify(area));
            await button.tap();
            await mobile.page.waitForFunction(() => window.LT41_SAVES.length === 1, null, { timeout: 5000 });
            const order = M.orderOfMoments(await mobile.page.evaluate(() => window.LT41_SAVES[0]));
            assert.equal(order.indexOf(id), before - 1);
          } finally { await mobile.context.close(); }
        });

        await t.test('5 배치 초기화는 내 배치에서만 한 번 확인 — ' + theme, async () => {
          const reset = frame.locator('#boardResetOrderBtn');
          assert.equal(await reset.isVisible(), false);
          await frame.locator('[data-board-mode="mine"]').click();
          await reset.click();
          const confirm = frame.locator('#lt-confirm[open]');
          await confirm.waitFor();
          await confirm.locator('#lt-confirm-cancel').click();
          assert.equal(await counts(), 0);
          await reset.click();
          await confirm.locator('#lt-confirm-ok').click();
          await settled();
          assert.equal(await counts(), 1);
          assert.equal(await savedOrder(), null);
          assert.equal(await reset.isVisible(), false);
          await frame.locator('#undoBtn').click();
          await settled();
          assert.deepEqual(await savedOrder(), M.orderOfMoments(tree.moments));
        });

        await t.test('6 되돌리기·다시하기 세 단계, 입력 중 단축키를 보낸다 — ' + theme, async () => {
          const baseline = await savedOrder();
          const states = [baseline];
          for (const id of ['s2', 's3', 's4']) {
            const button = frame.locator('.card[data-id="' + id + '"] [data-order-dir=prev]');
            await button.focus();
            await button.press('Enter');
            await settled();
            assert.equal(await detail.count(), 0, '카드 안 단추는 상세를 열지 않는다');
            states.push(await savedOrder());
          }
          assert.equal(new Set(states.map(JSON.stringify)).size, 4);
          const undo = frame.locator('#undoBtn'), redo = frame.locator('#redoBtn');
          for (let i = 2; i >= 0; i--) {
            if (i === 2) await undo.click();
            else await page.keyboard.press('Control+z');
            await settled();
            assert.deepEqual(await savedOrder(), states[i]);
          }
          assert.equal(await undo.isDisabled(), true);
          for (let i = 1; i <= 3; i++) {
            if (i === 1) await page.keyboard.press('Control+Shift+z');
            else await redo.click();
            await settled();
            assert.deepEqual(await savedOrder(), states[i]);
          }
          assert.equal(await redo.isDisabled(), true);
          const input = (await frame.evaluateHandle(() => {
            const field = document.createElement('textarea');
            document.body.prepend(field);
            window.addEventListener('keydown', event => {
              if (event.ctrlKey) window.nativeUndo = !event.defaultPrevented;
            });
            return field;
          })).asElement();
          await input.focus();
          const previous = await counts();
          await page.keyboard.press('Control+z');
          assert.equal(await frame.evaluate(() => window.nativeUndo), true);
          assert.equal(await counts(), previous);
          await page.evaluate(() => { window.LT41_SAVE_OK = false; });
          await undo.click();
          await settled();
          assert.deepEqual(await frame.evaluate(() => momentOrder.slice()), states[3], '저장 실패 뒤 원래 순서가 남는다');
          await page.evaluate(() => { window.LT41_SAVE_OK = true; });
          await undo.click();
          await settled();
          assert.deepEqual(await savedOrder(), states[2], '실패한 되돌리기는 이어서 다시 시도할 수 있다');
          await frame.locator('.card[data-id=s4] [data-order-dir=prev]').press('Enter');
          await settled();
          assert.equal(await redo.isDisabled(), true, '새 배치는 다시하기를 비운다');
        });
      } finally { await context.close(); }
    }
  } finally { await closeAll(() => browser?.close(), () => server && closeServer(server)); }
});
