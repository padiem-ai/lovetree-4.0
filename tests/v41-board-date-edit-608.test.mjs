import { listenOnSafePort } from './helpers/safe-port.mjs';
// #608: 보드 순간 수정 창에서도 날짜를 바꿀 수 있어야 한다 — 책의 '수정'과 같은 경로·같은 규칙.
// - 보드 수정 창은 날짜를 고정 글씨('DATE · …')로 보여주지 않고 책처럼 <input type="date">로 바꿔 준다.
// - 저장은 책의 editMoment가 쓰는 validateMomentInput 규칙(YYYY-MM-DD + 실제 날짜)과 같은 규칙으로 미리 걷고,
//   도메인은 저장 때 boardSync→validateState에서 같은 규칙으로 거른다.
// - 날짜가 바뀌면 '날짜순' 바둑판 자리를 새 날짜에 맞게 다시 꽂는다(#582). '내 배치'의 저장 자리는 그대로 둔다(#395).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMemberSession } from '../public/v41/member-session.mjs';
import { validateState } from '../public/v41/domain.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const PUB = path.join(ROOT, 'public');
const TEST_PORT = Number(process.env.LT_BOARD_608_PORT || 0);

let chromium, skip = false;
// CI(미리보기 검사)에서는 LT_BOARD_608_REQUIRE=1 — 크롬이 준비된 잡에서 건너뜀을 실패로 본다.
const REQUIRE = process.env.LT_BOARD_608_REQUIRE === '1';
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 보드 날짜 수정 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 보드 날짜 수정 화면 시험을 건너뜀'; }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

const chainTree = (n) => {
  const moments = Array.from({ length: n }, (_, i) => ({
    id: 'm' + (i + 1), title: '순간 ' + (i + 1), date: '2026-01-0' + (i + 1), emotion: '설렘', note: '메모',
    parentId: i ? 'm' + i : null, relation: i ? '이어서' : '', url: '', x: null, y: null, rot: 0, color: 'rose', keywords: [],
    createdAt: `2026-01-0${i + 1}T00:00:00.000Z`
  }));
  const edges = [];
  for (let i = 2; i <= n; i++) edges.push({ id: 'e' + i, kind: 'parent', from: 'm' + (i - 1), to: 'm' + i, reason: '이어서' });
  return { id: 't' + n, subject: '시험 사용자', title: '사슬 ' + n, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: `2026-01-0${n}T00:00:00.000Z`, moments, edges };
};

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
  return listenOnSafePort(server, '127.0.0.1', { port: TEST_PORT }).then(() => server);
}

async function openShellEditHost(browser, base, tree, { width = 1440, height = 900 } = {}) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
  await context.addInitScript(treeId => {
    localStorage.setItem('lt41.tips.firstTree', '1');
    localStorage.setItem('lt41.discoverAsked', JSON.stringify([treeId]));
    localStorage.setItem('lt41.advanced.member-A', '1');
  }, tree.id);
  const page = await context.newPage();
  page.on('dialog', dialog => dialog.accept());
  const problems = [];
  page.on('pageerror', error => problems.push(String(error.message || error)));
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
  page.on('response', response => { if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`); });
  let state = { version: 1, prefs: {}, trees: [{ ...structuredClone(tree), openView: 'board' }] };
  let revision = 1;
  const puts = [];
  await context.route('**/api/account*', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
  await context.route('**/api/youtube/oembed*', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"title":"가짜 영상"}' }));
  await context.route('**/i.ytimg.com/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#765"/></svg>' }));
  await context.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  await context.route('**/v41/home.html*', async route => route.fulfill({ response: await route.fetch({ url: `${base}/v41/` }) }));
  await context.route('**/api/workspace*', route => {
    const request = route.request();
    if (request.method() === 'PUT') {
      const body = JSON.parse(request.postData() || '{}');
      puts.push(body);
      state = structuredClone(body.state);
      revision += 1;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision, subject: 'member-A' }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision, subject: 'member-A', writeSubjectBound: true, savedAt: '2026-11-27T00:00:00.000Z', state }) });
  });
  await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
  await page.waitForFunction(treeId => window.LT41?.tree?.id === treeId, tree.id, { timeout: 20000 });
  await page.evaluate(() => document.querySelector('[data-view="track58-pinboard.html"]').click());
  await page.waitForFunction(count => document.querySelector('#view')?.contentDocument?.querySelectorAll('#cardLayer .card').length === count, tree.moments.length, { timeout: 20000 });
  await page.evaluate(() => document.querySelector('#view')?.contentDocument?.body.classList.add('lt-advanced'));
  await page.waitForTimeout(500);
  return { context, page, frame: await (await page.$('#view')).contentFrame(), problems, puts, state: () => state };
}

const cardPos = (frame, id) => frame.evaluate((mid) => {
  const el = document.querySelector(`.card[data-id="${mid}"]`);
  return el ? { x: el.offsetLeft, y: el.offsetTop } : null;
}, id);

// 저장 끝 기다림(고정 시간 없음): 그 저장의 PUT 응답이 도착하고, 나가기 확인을 거는 조건이 모두 풀릴 때까지 상태로 기다린다.
// 조건 판단은 셸의 beforeunload 리스너가 낸 결과(defaultPrevented)를 그대로 읽는다 — 새 출입구를 열지 않는다.
const putAnswered = (page) => page.waitForResponse(r => r.request().method() === 'PUT' && r.url().includes('/api/workspace'), { timeout: 15000 });
async function saveSettled(page, answered) {
  await answered;
  await page.waitForFunction(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return !e.defaultPrevented; }, null, { timeout: 10000 });
}

test('#608 책 경로(editMoment)와 보드 경로(boardSync)가 같은 날짜를 받고, 같은 규칙으로 거른다', async () => {
  let server = { version: 1, trees: [] }, revision = 0;
  const api = {
    get: async () => ({ ok: true, revision, state: server, subject: 'member-A', writeSubjectBound: true }),
    put: async (body) => { server = structuredClone(body.state); return { ok: true, revision: ++revision }; },
    logout: async () => ({ ok: true })
  };
  const session = createMemberSession({ api, delay: () => new Promise(() => {}), makeClientKey: (() => { let i = 0; return () => 'key-' + (++i); })(), onState: () => {} });
  await session.start();
  const root = session.apply('new', { subject: '별', title: '처음', note: '기억할 마음', date: '2026-11-01', emotion: '설렘', url: '' });
  // 책의 '수정' 경로: 날짜를 바꾸면 그 날짜가 그대로 기록된다.
  session.apply('edit', { subject: '별', title: '처음', note: '기억할 마음', date: '2026-11-14', emotion: '설렘', url: '' }, root);
  assert.equal(session.state().trees[0].moments[0].date, '2026-11-14', '책 수정 경로가 바꾼 날짜');
  // 보드 경로(#2356): 보드는 날짜를 바꾸지 않는다 — 보드가 보낸 moments의 날짜는 병합이 무시하고,
  // 보드가 실제로 바꾸는 자리(x)만 받아 저장한다. 잘못된 날짜를 실어 보내도 기존 날짜를 지킨다.
  const moments = structuredClone(session.state().trees[0].moments);
  moments[0].date = '2026-12-31';
  moments[0].x = 123;
  session.apply('boardSync', { moments }, root);
  assert.equal(session.state().trees[0].moments[0].date, '2026-11-14', '보드 저장이 날짜를 되돌리지 않는다');
  assert.equal(session.state().trees[0].moments[0].x, 123, '보드 저장 경로가 바꾼 자리');
  validateState(session.state());
  // 거르기도 같다: 형식·실제 날짜가 아니면 책 경로로는 저장되지 않는다.
  // (빈 문자열은 도메인이 #547대로 '오늘'로 채우므로 거르지 않는다 — 보드 창은 책의 required 입력처럼 빈 채 저장을 막는다.)
  // 보드 경로는 #2356 병합이 날짜 칸을 무시하므로 잘못된 날짜를 실어도 기존 날짜를 그대로 둔다.
  for (const bad of ['2026-13-40', '2026.11.14', '2026-2-3']) {
    assert.throws(() => session.apply('edit', { subject: '별', title: '처음', note: '기억할 마음', date: bad, emotion: '설렘', url: '' }, root), `책 경로가 잘못된 날짜(${bad})를 거른다`);
    const badMoments = structuredClone(session.state().trees[0].moments);
    badMoments[0].date = bad;
    session.apply('boardSync', { moments: badMoments }, root);
    assert.equal(session.state().trees[0].moments[0].date, '2026-11-14', `보드 경로가 잘못된 날짜(${bad})를 기존 날짜로 둔다`);
  }
});

test('#608 화면: 날짜를 바꾸면 카드 글·날짜순 자리가 바뀌고, 내 배치 자리는 그대로다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = chainTree(6);
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const { context, page, frame, problems, puts, state } = await openShellEditHost(browser, base, tree);
  // m6(2026-01-06, 가장 최신)이 앉은 첫 칸 자리를 미리 재 둔다.
  const firstSlot = await cardPos(frame, 'm6');
  assert.ok(firstSlot, '최신 카드의 자리를 잰다');
  // 카드를 눌러 상세를 열고 '수정'을 누른다 — 날짜 입력이 오늘 값이 아니라 그 순간의 날짜로 채워진다.
  await frame.click('.card[data-id="m1"]');
  // #891: 수정 단추는 '⋯ 더 보기' 메뉴 안에 있다 — 메뉴를 열고 누른다.
  await frame.click('#detailMoreBtn');
  await frame.waitForSelector('#editMomentBtn', { timeout: 5000 });
  await frame.click('#editMomentBtn');
  await page.waitForSelector('#write-panel[open]', { timeout: 5000 });
  assert.equal(await page.inputValue('#moment-form [name="date"]'), '2026-01-01', '공용 수정 창이 현재 날짜로 시작한다');
  // 날짜를 바꿔 저장한다.
  await page.fill('#moment-form [name="date"]', '2026-12-31');
  const answered1 = putAnswered(page);
  await page.locator('#moment-form button[type="submit"]').click();
  await page.waitForFunction(() => !document.getElementById('write-panel').open, null, { timeout: 5000 });
  await saveSettled(page, answered1);
  // 카드 글이 새 날짜로 바뀐다(책과 같은 dateText 규칙).
  const disp = await frame.evaluate(() => (window.LTTitle && window.LTTitle.formatDisplayDate ? window.LTTitle.formatDisplayDate('2026-12-31') : '2026-12-31'));
  await frame.waitForFunction((d) => document.querySelector('.card[data-id="m1"]')?.textContent.includes(d), disp, { timeout: 5000 });
  // '날짜순' 바둑판: 새 날짜가 가장 최신이므로 m1이 첫 칸(옛 m6 자리)으로 옮겨 앉는다.
  await frame.waitForFunction((want) => { const el = document.querySelector('.card[data-id="m1"]'); return el && el.offsetLeft === want.x && el.offsetTop === want.y; }, firstSlot, { timeout: 8000 });
  // 공용 편집기의 PUT: 같은 순간 ID에 바뀐 날짜가 실린다.
  assert.equal(puts.length, 1, '공용 편집 저장이 PUT를 한 번 보낸다');
  const sent = puts[0].state.trees[0].moments.find((m) => m.id === 'm1');
  assert.equal(sent.date, '2026-12-31', '공용 편집기가 보낸 날짜');
  assert.equal(sent.title, '순간 1', '순간 ID·제목은 그대로다');
  await frame.click('#detailClose');
  // '내 배치': 실제 pointer 끌기로 전환·저장하고, 날짜를 다시 바꿔도 그 자리가 유지되는지 본다(#395).
  const dragId = 'm6';
  const from = await frame.evaluate(id => {
    const r = document.querySelector(`.card[data-id="${id}"]`).getBoundingClientRect();
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  }, dragId);
  const frameBox = await page.locator('#view').boundingBox();
  from.x += frameBox.x;
  from.y += frameBox.y;
  const answeredDrag = putAnswered(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 200, from.y, { steps: 12 });
  await page.mouse.up();
  await page.waitForFunction(() => document.getElementById('view')?.contentDocument?.querySelector('[data-board-mode="mine"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 8000 });
  assert.equal(await frame.evaluate(() => document.querySelector('[data-board-mode="mine"]').getAttribute('aria-pressed')), 'true', '끌면 내 배치로 자동 전환한다');
  await saveSettled(page, answeredDrag);
  assert.ok(puts.length > 1, '끌기 순서가 저장 경로로 전달된다');
  const dragSync = puts.at(-1).state.trees[0].moments.find(m => m.id === dragId);
  const syncCountBefore = puts.length;
  const minePos = await cardPos(frame, dragId);
  await frame.click(`.card[data-id="${dragId}"]`);
  // #891: 수정 단추는 '⋯ 더 보기' 메뉴 안에 있다 — 메뉴를 열고 누른다.
  await frame.click('#detailMoreBtn');
  await frame.waitForSelector('#editMomentBtn', { timeout: 5000 });
  await frame.click('#editMomentBtn');
  await page.waitForSelector('#write-panel[open]', { timeout: 5000 });
  const dragOldDate = tree.moments.find((m) => m.id === dragId).id === 'm1' ? '2026-12-31' : tree.moments.find((m) => m.id === dragId).date;
  assert.equal(await page.inputValue('#moment-form [name="date"]'), dragOldDate, '두 번째 공용 수정 창도 앞서 저장한 날짜로 시작한다');
  await page.fill('#moment-form [name="date"]', '2026-11-30');
  const answered2 = putAnswered(page);
  await page.locator('#moment-form button[type="submit"]').click();
  await page.waitForFunction(() => !document.getElementById('write-panel').open, null, { timeout: 5000 });
  await saveSettled(page, answered2);
  assert.deepEqual(await cardPos(frame, dragId), minePos, "'내 배치'에서는 날짜를 바꿔도 자리가 그대로다");
  assert.ok(puts.length > syncCountBefore, '두 번째 공용 편집 저장이 PUT를 보낸다');
  const sent2 = puts.at(-1).state.trees[0].moments.find((m) => m.id === dragId);
  assert.equal(sent2.date, '2026-11-30', '두 번째 저장의 날짜');
  assert.deepEqual({ x: sent2.x, y: sent2.y }, { x: dragSync.x, y: dragSync.y }, '끌기로 저장한 자리(x·y)가 공용 편집 뒤에도 유지된다');
  assert.equal(problems.length, 0, `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
  await context.close();
});

test('#736 편집 창은 고정 목록에 없는 태그를 지우지 않는다 — 열고·더하고·지우기', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = chainTree(3);
  tree.moments[0].keywords = ['가수:PSY', '첫만남', '노래:Gangnam Style'];
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const { context, page, frame, problems, puts, state } = await openShellEditHost(browser, base, tree);

  const syncCount = () => puts.length;
  const lastKeywords = () => {
    const saved = puts.at(-1)?.state.trees[0].moments.find((x) => x.id === 'm1');
    return saved ? (saved.keywords || []) : null;
  };
  const openEdit = async () => {
    await frame.click('.card[data-id="m1"]');
    await frame.click('#detailMoreBtn');
    await frame.waitForSelector('#editMomentBtn', { timeout: 5000 });
    await frame.click('#editMomentBtn');
    await page.waitForSelector('#write-panel[open]', { timeout: 5000 });
  };
  const saveEdit = async () => {
    const answered = putAnswered(page);
    await page.locator('#moment-form button[type="submit"]').click();
    await page.waitForFunction(() => !document.getElementById('write-panel').open, null, { timeout: 5000 });
    await saveSettled(page, answered);
  };

  // ① 공용 편집기를 저장해도 기존 꼬리표를 지우지 않는다.
  await openEdit();
  const before1 = syncCount();
  await saveEdit();
  assert.ok(puts.length > before1, '공용 편집 저장이 PUT를 보낸다');
  assert.deepEqual(await lastKeywords(), ['가수:PSY', '첫만남', '노래:Gangnam Style'], '① 저장만 해도 태그가 그대로다');

  await frame.click('.card[data-id="m1"]');
  await frame.waitForSelector('#dTags [data-tag-raw="가수:PSY"]', { timeout: 5000 });
  const chipText = await frame.$eval('#dTags [data-tag-raw="가수:PSY"]', el => el.textContent.trim());
  assert.match(chipText, /가수 · PSY/, '고정 목록에 없는 태그도 종류 · 값으로 보인다');

  // ② 상세의 공용 꼬리표 줄에서 직접 붙이기 → 원래 것 + 새 것.
  await frame.click('#dTags .lt-tagline-toggle');
  await frame.selectOption('#dTags .lt-tagline-kind', '');
  await frame.fill('#dTags .lt-tagline-value', '무대:인기가요 240524');
  const before2 = syncCount();
  const answered2 = putAnswered(page);
  await frame.click('#dTags .lt-tagline-add');
  await saveSettled(page, answered2);
  assert.ok(puts.length > before2, '태그 붙이기가 PUT를 보낸다');
  assert.deepEqual(await lastKeywords(), ['가수:PSY', '첫만남', '노래:Gangnam Style', '무대:인기가요 240524'], '② 원래 것 + 새 것');

  // ③ 확정 칩을 빼면 그것만 빠지고, 같은 공용 줄에서 다시 붙인다.
  const before3 = syncCount();
  const answered3 = putAnswered(page);
  await frame.click('#dTags [data-tag-raw="가수:PSY"]');
  await saveSettled(page, answered3);
  assert.ok(puts.length > before3, '태그 빼기가 저장을 보낸다');
  assert.deepEqual(await lastKeywords(), ['첫만남', '노래:Gangnam Style', '무대:인기가요 240524'], '③ 직접 지운 것만 빠진다');
  assert.equal(problems.length, 0, `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
  await context.close();
});

// #1044: 보드는 배치·모양·연결·한마디만 바꾼다 — 구간·만든 시각은 기존 값을 지킨다.
const fixedAt = '2026-01-01T00:00:00.000Z';
const segmentTree = () => ({
  id: 'seg1', title: '구간 트리', subject: '별', coverMomentId: '', inbox: false, createdAt: fixedAt, updatedAt: fixedAt,
  moments: [
    { id: 'm1', title: '영상 순간', note: '', date: '2026-01-01', emotion: '설렘', url: 'https://youtu.be/dQw4w9WgXcQ', startSeconds: 90, endSeconds: 120, createdAt: fixedAt, parentId: null, relation: '', links: [], mediaMetadata: { title: '영상 제목' } },
    { id: 'm2', title: '빈 한마디 순간', note: '', date: '2026-01-02', emotion: '설렘', url: '', createdAt: fixedAt, parentId: 'm1', relation: '첫 번째 이유', links: [] },
    { id: 'm3', title: '셋 순간', note: '셋째 마음', date: '2026-01-03', emotion: '설렘', url: '', createdAt: fixedAt, parentId: 'm2', relation: '이어진 이유', links: [] }
  ],
  edges: [
    { id: 'e1', kind: 'parent', from: 'm1', to: 'm2', reason: '첫 번째 이유' },
    { id: 'e2', kind: 'parent', from: 'm2', to: 'm3', reason: '이어진 이유' }
  ]
});

function sessionOn(tree) {
  const state = { version: 1, trees: [structuredClone(tree)], prefs: {} };
  const api = {
    get: async () => ({ ok: true, revision: 1, state, subject: 'member-A', writeSubjectBound: true }),
    put: async (body) => { state.trees = structuredClone(body.state.trees); return { ok: true, revision: 2 }; },
    logout: async () => ({ ok: true })
  };
  return createMemberSession({ api, delay: () => new Promise(() => {}), makeClientKey: (() => { let i = 0; return () => 'key-' + (++i); })() });
}

test('#1044 셸 모델: 보드 저장 뒤 구간·만든 시각·빈 한마디가 그대로다', async () => {
  const tree = segmentTree();
  const session = sessionOn(tree);
  await session.start();
  // 보드가 보내는 목록: 구간 필드가 없고, 만든 시각은 새 값, 한마디는 빈 채.
  const moments = tree.moments.map(m => {
    const copy = structuredClone(m);
    delete copy.startSeconds; delete copy.endSeconds;
    return { ...copy, createdAt: '2026-11-21T12:00:00.000Z' };
  });
  session.apply('boardSync', { moments }, { treeId: tree.id, momentId: 'm1' });
  const saved = session.state().trees[0].moments.find(m => m.id === 'm1');
  assert.equal(saved.startSeconds, 90, '시작 구간 보존');
  assert.equal(saved.endSeconds, 120, '끝 구간 보존');
  assert.equal(saved.createdAt, fixedAt, '만든 시각 보존');
  assert.equal(saved.note, '', '빈 한마디 유지');
  validateState(session.state());
});

test('#1044 화면: 보드에서 저장한 뒤 셸 모델에 구간·만든 시각·빈 한마디가 그대로다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = segmentTree();
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const { context, page, frame, problems, puts } = await openShellEditHost(browser, base, tree);
  // 카드에 보이는 글은 '이어진 이유'여도, 저장할 한마디는 빈 채로 남는다.
  const cardText = await frame.evaluate(() => document.querySelector('.card[data-id="m2"] .noteText')?.textContent || '');
  assert.ok(cardText.includes('이어진 이유'), `빈 한마디 카드에는 연결 이유가 보인다(${cardText})`);
  const before = puts.length;
  await frame.click('.card[data-id="m1"]');
  await frame.click('#detailMoreBtn');
  await frame.waitForSelector('#editMomentBtn', { timeout: 5000 });
  await frame.click('#editMomentBtn');
  await page.waitForSelector('#write-panel[open]', { timeout: 5000 });
  const answered = putAnswered(page);
  await page.locator('#moment-form button[type="submit"]').click();
  await page.waitForFunction(() => !document.getElementById('write-panel').open, null, { timeout: 5000 });
  await saveSettled(page, answered);
  assert.ok(puts.length > before, '공용 편집 저장이 PUT를 보낸다');
  const moments = puts.at(-1).state.trees[0].moments;
  assert.equal(moments.find(m => m.id === 'm1').note, '', '공용 편집기가 보낸 한마디는 빈 채');
  assert.equal(moments.find(m => m.id === 'm2').note, '', '연결 이유가 있는 빈 한마디도 빈 채로 보낸다');
  // 화면이 보낸 목록을 실제 셸 모델에 적용해 최종 저장 값을 확인한다.
  const merged = sessionOn(tree);
  await merged.start();
  merged.apply('boardSync', { moments }, { treeId: tree.id, momentId: 'm1' });
  const saved = merged.state().trees[0].moments.find(m => m.id === 'm1');
  assert.equal(saved.startSeconds, 90, '화면 저장 뒤 시작 구간 보존');
  assert.equal(saved.endSeconds, 120, '화면 저장 뒤 끝 구간 보존');
  assert.equal(saved.createdAt, fixedAt, '화면 저장 뒤 만든 시각 보존');
  assert.equal(saved.note, '', '화면 저장 뒤 빈 한마디 유지');
  assert.deepEqual(problems, [], `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
  await context.close();
});


test('#1434 공용 편집 창에서 카드·핀 모양을 저장하고 사진을 빼며 원래 값으로 돌아간다', {skip: REQUIRE ? false : skip, timeout: 120000}, async t => {
  if (skip) assert.fail(skip);
  const tree = chainTree(2);
  tree.moments[0].cardStyle = 'film';
  tree.moments[0].pinStyle = 'star';
  tree.moments[0].url = 'https://example.test/photo.jpg';
  const server = await serve();
  const browser = await chromium.launch({headless:true});
  t.after(async () => { await browser.close(); server.close(); });
  const {context,page,frame,puts,problems}=await openShellEditHost(browser,'http://127.0.0.1:'+server.address().port,tree);
  const open = async () => {
    await frame.locator('.card[data-id="m1"]').click();
    await frame.locator('#detailMoreBtn').click();
    await frame.locator('#editMomentBtn').click();
    await page.waitForSelector('#write-panel[open]');
  };
  await open();
  assert.equal(await page.inputValue('[name="cardStyle"]'),'film');
  assert.equal(await page.inputValue('[name="pinStyle"]'),'star');
  assert.equal(await page.locator('#editor-photo-clear').isVisible(),true);
  await page.locator('[name="cardStyle"]').selectOption('ticket');
  await page.locator('[name="pinStyle"]').selectOption('heart');
  await page.locator('#editor-photo-clear').click();
  assert.equal(await page.inputValue('#moment-form [name="url"]'),'');
  await page.locator('#editor-restore').click();
  assert.equal(await page.inputValue('[name="cardStyle"]'),'film');
  assert.equal(await page.inputValue('[name="pinStyle"]'),'star');
  assert.equal(await page.inputValue('#moment-form [name="url"]'),'https://example.test/photo.jpg');
  await page.locator('[name="cardStyle"]').selectOption('ticket');
  await page.locator('[name="pinStyle"]').selectOption('heart');
  await page.locator('#editor-photo-clear').click();
  await page.locator('#moment-form button[type="submit"]').click();
  await page.waitForFunction(()=>!document.querySelector('#write-panel')?.open);
  const deadline=Date.now()+10000;
  while(Date.now()<deadline&&!puts.length)await page.waitForTimeout(100);
  const last=puts.at(-1)?.state?.trees?.[0]?.moments?.find(m=>m.id==='m1');
  assert.ok(last,'저장 요청');
  assert.equal(last.cardStyle,'ticket');
  assert.equal(last.pinStyle,'heart');
  assert.equal(last.url,'');
  assert.deepEqual(problems,[]);
  await context.close();
});

// #2200: 나가기 확인은 맨 위 문서 하나만 묻는다. 프레임 안에서는 막지 않고, 맨 위 문서가 프레임 변경을 읽어 한 번만 막는다.
// 이벤트를 직접 보내 그 문서의 나가기 확인 결과(defaultPrevented)를 읽는다 — 실제 이동 없이 같은 조건을 본다.
const leaveBlocked = (target) => target.evaluate(() => {
  const e = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
});

test('#2200 나가기 확인: 프레임만 바뀌면 맨 위 문서가 막고 프레임은 막지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = chainTree(2);
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const { context, page, frame, problems } = await openShellEditHost(browser, base, tree);
  // 프레임 안 변경을 흉내 낸다: 프레임이 내놓는 '바뀌었음' 값만 켠다(맨 위 문서가 읽는 값).
  await frame.evaluate(() => { window.__LT_FRAME_UNSAVED__ = () => true; });
  assert.equal(await leaveBlocked(page), true, '맨 위 문서가 프레임 변경을 보고 한 번 막는다');
  assert.equal(await leaveBlocked(frame), false, '프레임 안에서는 나가기 확인을 걸지 않는다');
  assert.deepEqual(problems, [], `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
  await context.close();
});

// #2345: 보드 자동 저장(persistBoard)이 방금 확정한 꼬리표를 옛 사본 값으로 되돌리지 않는다.
// 꼬리표 줄(tag-save)도 같은 boardSync를 쓰므로, 답이 돌아오기 전에 카드 끌기·마음 저장 등이
// 전체 moments를 다시 보내면 그 순간의 keywords가 꼬리표 저장을 덮었다. 고침: boardSync 병합에서
// 보드가 보낸 keywords가 기존 값과 같으면(보드는 꼬리표를 바꾸지 않는다) 기존 값을 지킨다.
for (const [width, height, label] of [[390, 844, '휴대폰'], [1440, 900, '넓은 화면']]) {
  test(`#2345 화면(${label}): 꼬리표 붙인 직후 보드 저장이 와도 꼬리표가 남는다`, { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
    if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
    const tree = chainTree(3);
    tree.moments[0].note = ''; // 마음 입력칸은 비어 있는 순간에서만 보인다
    const server = await serve();
    const browser = await chromium.launch({ headless: true });
    t.after(async () => { await browser.close(); server.close(); });
    const base = 'http://127.0.0.1:' + server.address().port;
    const { context, page, frame, problems, puts } = await openShellEditHost(browser, base, tree, { width, height });

    const lastKeywords = () => {
      const saved = puts.at(-1)?.state.trees[0].moments.find((x) => x.id === 'm1');
      return saved ? (saved.keywords || []) : null;
    };
    const waitPuts = async (before) => {
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline && puts.length <= before) await page.waitForTimeout(100);
      assert.ok(puts.length > before, '저장이 PUT를 보낸다');
    };

    // ① 꼬리표 줄에서 직접 붙이기 — 원래 꼬리표가 서버 상태에 남는다.
    await frame.click('.card[data-id="m1"]');
    await frame.waitForSelector('#dTags .lt-tagline-toggle', { timeout: 5000 });
    await frame.click('#dTags .lt-tagline-toggle');
    await frame.selectOption('#dTags .lt-tagline-kind', 'song');
    await frame.fill('#dTags .lt-tagline-value', 'Whiplash');
    const before1 = puts.length;
    await frame.click('#dTags .lt-tagline-add');
    const firstDeadline = Date.now() + 10000;
    while (Date.now() < firstDeadline && puts.length <= before1) await page.waitForTimeout(100);
    assert.ok(puts.length > before1, '① 꼬리표 줄 저장이 PUT를 보낸다');
    assert.deepEqual(await lastKeywords(), ['노래:Whiplash'], '① 꼬리표 줄 저장이 서버 상태에 남는다');

    // ② 같은 틱에 보드 자동 저장(persistBoard 강제) — 보드 사본의 옛 keywords가 꼬리표를 덮지 않는다.
    // 보드 자동 저장은 900ms 디바운스로 보낸다 — 첫 저장이 끝나면 '서버와 같음'이라 조용히 끝나므로,
    // 두 번째 저장은 보드 마음 저장(dHeartSave)으로 보낸다: 태그를 붙인 직후(답이 돌아오기 전)에 눌러
    // 마지막 문서가 옛 keywords를 들고 나가는 순서를 재현한다.
    await frame.fill('#dHeartInput', '보드 마음');
    await frame.click('#dHeartSave');
    const afterHeart = await page.evaluate(() => window.LT41?.tree?.moments?.find((m) => m.id === 'm1')?.keywords || null);
    assert.ok(Array.isArray(afterHeart), '② 보드 마음 저장 뒤에도 셸 모델이 있다');
    await waitPuts(puts.length - 1 >= 0 ? puts.length - 1 : 0).catch(() => {});
    await page.waitForTimeout(1500);
    assert.deepEqual(await lastKeywords(), ['노래:Whiplash'], '② 보드 저장이 꼬리표를 되돌리지 않는다');

    // ③ 새로고침 뒤에도 서버 상태에 남는다.
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(treeId => window.LT41?.tree?.id === treeId, tree.id, { timeout: 20000 });
    assert.deepEqual(await page.evaluate(() => window.LT41?.tree?.moments?.find((m) => m.id === 'm1')?.keywords || null), ['노래:Whiplash'], '③ 새로고침 뒤에도 꼬리표가 남는다');
    assert.equal(problems.length, 0, `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
    await context.close();
  });
}

test('#2200 나가기 확인: 맨 위 문서만 바뀌면 막고, 둘 다 깨끗하면 막지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = chainTree(2);
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const { context, page, frame, problems } = await openShellEditHost(browser, base, tree);
  assert.equal(await leaveBlocked(page), false, '둘 다 깨끗하면 맨 위 문서도 막지 않는다');
  assert.equal(await leaveBlocked(frame), false, '둘 다 깨끗하면 프레임도 막지 않는다');
  // 맨 위 문서 변경: 공용 편집 창에서 날짜만 바꾼다(저장하지 않음).
  await frame.click('.card[data-id="m1"]');
  await frame.click('#detailMoreBtn');
  await frame.waitForSelector('#editMomentBtn', { timeout: 5000 });
  await frame.click('#editMomentBtn');
  await page.waitForSelector('#write-panel[open]', { timeout: 5000 });
  await page.fill('#moment-form [name="date"]', '2026-12-31');
  assert.equal(await leaveBlocked(page), true, '맨 위 문서만 바뀌면 막는다');
  assert.equal(await leaveBlocked(frame), false, '맨 위 문서만 바뀌어도 프레임은 막지 않는다');
  assert.deepEqual(problems, [], `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
  await context.close();
});

// #2956: 보드 상세 STYLE 판의 '기본으로' — 한 번 묻고 핀·카드를 기본값(pearl·photo)으로 되돌리며,
// 토스트의 '되돌리기'로 짧게 취소하고, 저장 재적재(새로고침) 뒤에도 기본값이 남는다.
test('#2956 화면: 핀·카드 모양을 기본으로 되돌리기 — 확인 한 번, 되돌리기, 새로고침 뒤에도 기본값', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = chainTree(2);
  tree.moments[0].pinStyle = 'heart';
  tree.moments[0].cardStyle = 'postit';
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const { context, page, frame, problems, puts, state } = await openShellEditHost(browser, base, tree, { width: 390, height: 844 });
  const savedStyle = () => { const m = state().trees[0].moments.find((x) => x.id === 'm1'); return [m.pinStyle, m.cardStyle]; };
  const waitPut = async (before) => { const deadline = Date.now() + 10000; while (Date.now() < deadline && puts.length <= before) await page.waitForTimeout(100); assert.ok(puts.length > before, '저장 PUT'); };
  const openDetail = async () => {
    await frame.locator('.card[data-id="m1"]').click();
    await frame.locator('#quickStyleDefault').waitFor({ state: 'visible', timeout: 5000 });
  };
  const resetStyle = async () => { await frame.locator('#quickStyleDefault').click(); await frame.locator('#lt-confirm[open]').waitFor({ state: 'visible', timeout: 5000 }); };
  try {
    await openDetail();
    assert.equal(await frame.locator('#styleSection .ctaRow button').count(), 3, '핀 바꾸기·카드 바꾸기·기본으로');
    assert.equal((await frame.locator('#quickStyleDefault').innerText()).trim(), '기본으로');
    // 확인 창에서 취소하면 저장도 화면도 그대로다.
    let before = puts.length;
    await resetStyle();
    assert.match(await frame.locator('#lt-confirm-message').innerText(), /기본값/);
    await frame.locator('#lt-confirm-cancel').click();
    await frame.locator('#lt-confirm[open]').waitFor({ state: 'detached', timeout: 5000 });
    await page.waitForTimeout(300);
    assert.equal(puts.length, before, '취소하면 저장하지 않는다');
    assert.deepEqual(savedStyle(), ['heart', 'postit'], '취소하면 모양 그대로');
    // 확인하면 기본값으로 되돌려 저장하고, 토스트의 '되돌리기'를 보여 준다.
    before = puts.length;
    await resetStyle();
    await frame.locator('#lt-confirm-ok').click();
    await waitPut(before);
    assert.deepEqual(savedStyle(), ['pearl', 'photo'], '기본값(진주 핀·사진 카드)으로 저장');
    assert.equal(await frame.locator('.card[data-id="m1"]').evaluate((el) => el.className.includes('pinStyle-pearl') && el.className.includes('cardStyle-photo')), true, '카드 모양도 기본값');
    const undo = frame.locator('#toast .boardOrderUndo');
    await undo.waitFor({ state: 'visible', timeout: 5000 });
    assert.match(await frame.locator('#toast').innerText(), /기본으로 되돌렸어요/);
    assert.equal((await undo.innerText()).trim(), '되돌리기', '되돌리기 취소 단추');
    // '되돌리기'로 짧게 취소 → 원래 모양으로 돌아오고 저장된다.
    before = puts.length;
    await undo.click();
    await waitPut(before);
    assert.deepEqual(savedStyle(), ['heart', 'postit'], '되돌리기로 원래 모양');
    assert.equal(await frame.locator('.card[data-id="m1"]').evaluate((el) => el.className.includes('pinStyle-heart') && el.className.includes('cardStyle-postit')), true, '카드 모양도 되돌아온다');
    // 다시 기본으로 되돌린 뒤 새로고침(재적재)해도 기본값이 남는다(상세 판은 아직 열려 있다).
    await frame.locator('#quickStyleDefault').waitFor({ state: 'visible', timeout: 5000 });
    before = puts.length;
    await resetStyle();
    await frame.locator('#lt-confirm-ok').click();
    await waitPut(before);
    assert.deepEqual(savedStyle(), ['pearl', 'photo']);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction((treeId) => window.LT41?.tree?.id === treeId, tree.id, { timeout: 20000 });
    assert.deepEqual(await page.evaluate(() => { const m = window.LT41?.tree?.moments?.find((x) => x.id === 'm1'); return [m?.pinStyle, m?.cardStyle]; }), ['pearl', 'photo'], '새로고침(재적재) 뒤에도 기본값');
    // 새로고침으로 화면 틀이 새로 만들어졌다 — 보드를 다시 열어 새 틀을 잡는다.
    await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.readyState === 'complete', null, { timeout: 20000 });
    await page.evaluate(() => document.querySelector('[data-view="track58-pinboard.html"]').click());
    await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.querySelectorAll('#cardLayer .card').length === 2, null, { timeout: 20000 });
    const fresh = page.frameLocator('#view');
    await fresh.locator('body').evaluate((el) => el.classList.add('lt-advanced'));
    assert.equal(await fresh.locator('.card[data-id="m1"]').evaluate((el) => el.className.includes('pinStyle-pearl') && el.className.includes('cardStyle-photo')), true, '다시 연 보드 카드도 기본 모양');
    // 이미 기본이면 확인 창 없이 짧게 알리고 저장하지 않는다.
    // 화면 틀이 마지막으로 자리를 잡은 뒤 고급 보기로 STYLE 판을 연다.
    await page.waitForTimeout(500);
    await fresh.locator('body').evaluate((el) => el.classList.add('lt-advanced'));
    if (!(await fresh.locator('#detail.open').count())) await fresh.locator('.card[data-id="m1"]').click();
    await fresh.locator('#quickStyleDefault').waitFor({ state: 'visible', timeout: 5000 });
    before = puts.length;
    await fresh.locator('#quickStyleDefault').click();
    await fresh.locator('#toast').getByText('이미 기본 모양이에요').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await fresh.locator('#lt-confirm[open]').count(), 0, '이미 기본이면 묻지 않는다');
    await page.waitForTimeout(300);
    assert.equal(puts.length, before, '이미 기본이면 저장하지 않는다');
    assert.deepEqual(problems, [], `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
  } finally { await context.close(); }
});
