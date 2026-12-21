import { listenOnSafePort } from './helpers/safe-port.mjs';
// #2356: 보드 자동 저장은 자기가 바꾼 칸만 보낸다. 다른 입구(순간 큰 화면·책 고치기·담기 확인)에서
// 고친 제목·한마디·감정·날짜·구간·연결·태그가 같은 틱 보드 저장에 되돌지 않고 서버에 남는다.
// 고침: boardPayload는 기존 순간에 배치·모양·한마디만(연결이 바뀐 때만 연결도) 싣고,
// member-session 병합은 그 칸만 바꾼다. 옛 화면이 전체를 보내도 같은 규칙으로 안전하다.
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
const TEST_PORT = Number(process.env.LT_BOARD_2356_PORT || 0);

let chromium, skip = false;
// CI(미리보기 검사)에서는 LT_BOARD_608_REQUIRE=1 — 크롬이 준비된 잡에서 건너뜀을 실패로 본다(#608와 같은 변수).
const REQUIRE = process.env.LT_BOARD_608_REQUIRE === '1';
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 보드 칸 저장 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 보드 칸 저장 화면 시험을 건너뜀'; }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

const fixedAt = '2026-01-01T00:00:00.000Z';
function baseTree() {
  return {
    id: 't1', title: '시험 트리', subject: '별', coverMomentId: '', inbox: false, createdAt: fixedAt, updatedAt: fixedAt,
    moments: [
      { id: 'm1', title: '옛 제목', note: '', date: '2026-01-01', emotion: '설렘', url: 'https://youtu.be/dQw4w9WgXcQ', startSeconds: 90, endSeconds: 120, createdAt: fixedAt, parentId: null, relation: '', links: [], keywords: [], color: 'rose', pinStyle: 'star', cardStyle: 'film', x: 10, y: 20, rot: 0, mediaMetadata: { title: '옛 영상 제목' } },
      { id: 'm2', title: '둘째 순간', note: '', date: '2026-01-02', emotion: '설렘', url: '', createdAt: fixedAt, parentId: 'm1', relation: '옛 이유', links: [], keywords: [], color: 'violet', x: 300, y: 20, rot: 0 },
      { id: 'm3', title: '셋째 순간', note: '셋째 메모', date: '2026-01-03', emotion: '기쁨', url: '', createdAt: fixedAt, parentId: 'm2', relation: '이어진 이유', links: [], keywords: [], color: 'cyan', x: 600, y: 20, rot: 0 }
    ],
    edges: [
      { id: 'e1', kind: 'parent', from: 'm1', to: 'm2', reason: '옛 이유' },
      { id: 'e2', kind: 'parent', from: 'm2', to: 'm3', reason: '이어진 이유' }
    ]
  };
}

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

const putAnswered = (page) => page.waitForResponse(r => r.request().method() === 'PUT' && r.url().includes('/api/workspace'), { timeout: 15000 });
async function saveSettled(page, answered) {
  await answered;
  await page.waitForFunction(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return !e.defaultPrevented; }, null, { timeout: 10000 });
}
const getM = (session, id) => session.state().trees[0].moments.find(m => m.id === id);
const editInput = (m, patch) => ({ title: m.title, note: m.note, emotion: m.emotion, date: m.date, url: m.url, relation: m.relation, startSeconds: m.startSeconds, endSeconds: m.endSeconds, mediaMetadata: m.mediaMetadata, ...patch });

async function makeSession(tree) {
  let serverState = { version: 1, trees: [structuredClone(tree)], prefs: {} };
  let revision = 1;
  const puts = [];
  const api = {
    get: async () => ({ ok: true, revision, state: structuredClone(serverState), subject: 'member-A', writeSubjectBound: true }),
    put: async (body) => { serverState = structuredClone(body.state); revision += 1; puts.push(structuredClone(body.state)); return { ok: true, revision }; },
    logout: async () => ({ ok: true })
  };
  const session = createMemberSession({ api, delay: () => new Promise(r => setTimeout(r, 0)), makeClientKey: (() => { let i = 0; return () => 'key-' + (++i); })() });
  await session.start();
  return { session, puts, server: () => serverState };
}
// 보드 옛 사본(새 payload 모양 흉내): 실제 boardPayload처럼 전 순간을 실어 보낸다 —
// 불러온 뒤 달라진 칸만 싣는다. 여기서는 자리(x)만 +100(끌기) 바꾼 모양이다.
// 옛 화면 모양(전체 칸)도 같은 병합 규칙으로 안전하다는 것은 아래 별도 시험에서 잰다.
function boardOldCopy(treeSnapshot) {
  return treeSnapshot.trees[0].moments.map(m => ({ id: m.id, x: (m.x || 0) + 100, y: m.y, rot: m.rot || 0 }));
}
function boardFullCopy(treeSnapshot) {
  return treeSnapshot.trees[0].moments.map(m => {
    const c = structuredClone(m);
    delete c.startSeconds; delete c.endSeconds;
    c.x = (c.x || 0) + 100;
    return c;
  });
}

test('#2356 도메인: 다른 입구에서 고친 칸이 같은 틱 보드 저장에 되돌지 않는다', async () => {
  const cases = [
    ['제목', s => { const m = getM(s, 'm1'); s.apply('edit', editInput(m, { title: '새 제목' }), { treeId: 't1', momentId: 'm1' }); return '새 제목'; }, s => getM(s, 'm1').title],
    ['한마디', s => { const m = getM(s, 'm1'); s.apply('edit', editInput(m, { note: '새 한마디' }), { treeId: 't1', momentId: 'm1' }); return '새 한마디'; }, s => getM(s, 'm1').note],
    ['감정', s => { const m = getM(s, 'm1'); s.apply('edit', editInput(m, { emotion: '그리움' }), { treeId: 't1', momentId: 'm1' }); return '그리움'; }, s => getM(s, 'm1').emotion],
    ['날짜', s => { const m = getM(s, 'm1'); s.apply('edit', editInput(m, { date: '2026-12-31' }), { treeId: 't1', momentId: 'm1' }); return '2026-12-31'; }, s => getM(s, 'm1').date],
    ['구간', s => { const m = getM(s, 'm1'); s.apply('edit', editInput(m, { startSeconds: 30, endSeconds: 60 }), { treeId: 't1', momentId: 'm1' }); return [30, 60]; }, s => [getM(s, 'm1').startSeconds, getM(s, 'm1').endSeconds]],
    ['주소', s => { const m = getM(s, 'm1'); s.apply('edit', editInput(m, { url: 'https://youtu.be/abc123XYZ09' }), { treeId: 't1', momentId: 'm1' }); return 'https://youtu.be/abc123XYZ09'; }, s => getM(s, 'm1').url],
    ['연결 이유', s => { const m = getM(s, 'm2'); s.apply('edit', editInput(m, { relation: '새 이유' }), { treeId: 't1', momentId: 'm2' }); return '새 이유'; }, s => getM(s, 'm2').relation],
    ['이전 순간', s => { s.apply('reparent', { targetId: 'm1', relation: '옛 이유' }, { treeId: 't1', momentId: 'm3' }); return 'm1'; }, s => getM(s, 'm3').parentId],
    ['관련 연결', s => { s.apply('link', { targetId: 'm3' }, { treeId: 't1', momentId: 'm1' }); return ['m3']; }, s => getM(s, 'm1').links || []],
    ['태그', s => { const ms = s.state().trees[0].moments.map(m => m.id === 'm1' ? { id: 'm1', keywords: ['노래:Whiplash'] } : { id: m.id }); s.apply('boardSync', { moments: ms }, { treeId: 't1' }); return ['노래:Whiplash']; }, s => getM(s, 'm1').keywords || []],
    ['핀 모양', s => { const m = getM(s, 'm1'); s.apply('edit', { ...editInput(m, {}), pinStyle: 'heart' }, { treeId: 't1', momentId: 'm1' }); return 'heart'; }, s => getM(s, 'm1').pinStyle],
    ['카드 모양', s => { const m = getM(s, 'm1'); s.apply('edit', { ...editInput(m, {}), cardStyle: 'ticket' }, { treeId: 't1', momentId: 'm1' }); return 'ticket'; }, s => getM(s, 'm1').cardStyle]
  ];
  for (const [name, otherEdit, read] of cases) {
    const tree = baseTree();
    const { session } = await makeSession(tree);
    const oldCopy = boardOldCopy(session.state());
    const expected = otherEdit(session);
    session.apply('boardSync', { moments: oldCopy }, { treeId: 't1', momentId: 'm1' });
    assert.deepEqual(read(session), expected, `${name}이(가) 보드 저장에 남는다`);
    assert.equal(getM(session, 'm1').x, 110, `${name} 뒤에도 보드 끌기 자리(x)가 저장된다`);
    validateState(session.state());
  }
});

test('#2356 도메인: 보드가 바꾼 칸(한마디·핀·카드·색·자리)은 그대로 저장된다', async () => {
  const tree = baseTree();
  const { session } = await makeSession(tree);
  const moments = session.state().trees[0].moments.map(m => m.id === 'm1'
    ? { id: 'm1', note: '보드에서 바꾼 한마디', x: 999, y: 888, rot: 5, pinStyle: 'heart', cardStyle: 'ticket', color: 'amber' }
    : { id: m.id, x: (m.x || 0) + 1 });
  session.apply('boardSync', { moments }, { treeId: 't1', momentId: 'm1' });
  const saved = getM(session, 'm1');
  assert.equal(saved.note, '보드에서 바꾼 한마디');
  assert.equal(saved.x, 999);
  assert.equal(saved.y, 888);
  assert.equal(saved.rot, 5);
  assert.equal(saved.pinStyle, 'heart');
  assert.equal(saved.cardStyle, 'ticket');
  assert.equal(saved.color, 'amber');
  assert.equal(saved.title, '옛 제목', '제목은 기존 값을 지킨다');
  validateState(session.state());
});

test('#2356 도메인: 옛 화면 전체 모양으로 보내도 고친 칸이 되돌지 않는다', async () => {
  const tree = baseTree();
  const { session } = await makeSession(tree);
  const m = getM(session, 'm1');
  session.apply('edit', editInput(m, { title: '새 제목', note: '새 한마디', emotion: '그리움', date: '2026-12-31' }), { treeId: 't1', momentId: 'm1' });
  session.apply('boardSync', { moments: boardFullCopy({ trees: [{ moments: tree.moments }] }) }, { treeId: 't1', momentId: 'm1' });
  assert.equal(getM(session, 'm1').title, '새 제목');
  assert.equal(getM(session, 'm1').note, '새 한마디');
  assert.equal(getM(session, 'm1').emotion, '그리움');
  assert.equal(getM(session, 'm1').date, '2026-12-31');
  assert.equal(getM(session, 'm1').x, 110, '옛 모양의 끌기 자리도 저장된다');
  validateState(session.state());
});

test('#2356 도메인: 보드가 새로 이은 연결은 저장된다', async () => {
  const tree = baseTree();
  const { session } = await makeSession(tree);
  // 보드가 새로 이은 연결(parentId·links만 실은 payload) — 실제 보드 payload처럼 전 순간을 실어 보낸다.
  const moments = session.state().trees[0].moments.map(m => {
    if (m.id === 'm3') return { id: 'm3', parentId: 'm1', relation: '새로 이은 이유', links: [] };
    if (m.id === 'm1') return { id: 'm1', links: ['m3'] };
    return { id: m.id };
  });
  session.apply('boardSync', { moments }, { treeId: 't1', momentId: 'm3' });
  assert.equal(getM(session, 'm3').parentId, 'm1');
  assert.equal(getM(session, 'm3').relation, '새로 이은 이유');
  assert.deepEqual(getM(session, 'm1').links, ['m3']);
  validateState(session.state());
});

for (const [width, height, label] of [[390, 844, '휴대폰'], [1440, 900, '넓은 화면']]) {
  test(`#2356 화면(${label}): 공용 수정 창의 제목·한마디·감정·날짜가 보드 저장 뒤에도 남는다`, { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
    if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
    const tree = baseTree();
    const server = await serve();
    const browser = await chromium.launch({ headless: true });
    t.after(async () => { await browser.close(); server.close(); });
    const base = 'http://127.0.0.1:' + server.address().port;
    const { context, page, frame, problems, puts } = await openShellEditHost(browser, base, tree, { width, height });
    const lastMoment = () => puts.at(-1)?.state.trees[0].moments.find(x => x.id === 'm1');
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
    // ① 공용 수정 창에서 제목·한마디·감정·날짜를 바꾼다.
    await openEdit();
    await page.fill('#moment-form [name="title"]', '새 제목 2356');
    await page.fill('#moment-form [name="note"]', '새 한마디 2356');
    await page.locator('#moment-form [name="emotion"]').selectOption('그리움').catch(async () => {
      await page.locator('#moment-form [name="emotion"]').evaluate((el) => { el.value = '그리움'; });
    });
    await page.fill('#moment-form [name="date"]', '2026-12-31');
    const beforeEdit = puts.length;
    await saveEdit();
    assert.ok(puts.length > beforeEdit, '공용 수정 저장이 PUT를 보낸다');
    assert.equal(lastMoment()?.title, '새 제목 2356', '① 서버 상태에 새 제목');
    assert.equal(lastMoment()?.note, '새 한마디 2356', '① 서버 상태에 새 한마디');
    assert.equal(lastMoment()?.date, '2026-12-31', '① 서버 상태에 새 날짜');
    // ② 같은 틱 보드 저장 강제 — 보드 마음 저장(dHeartSave)으로 옛 사본을 다시 보낸다.
    // 상세 판이 m2 카드를 가리므로 상세 판을 닫고 m2를 고른다(#2345 시험과 같은 순서).
    await frame.click('#detailClose');
    await frame.click('.card[data-id="m2"]');
    await frame.waitForSelector('#dHeartInput', { timeout: 5000 });
    await frame.fill('#dHeartInput', '보드 마음 2356');
    const beforeBoard = puts.length;
    await frame.click('#dHeartSave');
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && puts.length <= beforeBoard) await page.waitForTimeout(100);
    assert.ok(puts.length > beforeBoard, '② 보드 저장이 PUT를 보낸다');
    await page.waitForTimeout(800);
    assert.equal(lastMoment()?.title, '새 제목 2356', '② 보드 저장 뒤에도 제목이 남는다');
    assert.equal(lastMoment()?.note, '새 한마디 2356', '② 보드 저장 뒤에도 한마디가 남는다');
    assert.equal(lastMoment()?.date, '2026-12-31', '② 보드 저장 뒤에도 날짜가 남는다');
    assert.equal(lastMoment()?.emotion, '그리움', '② 보드 저장 뒤에도 감정이 남는다');
    // ③ 새로고침 뒤에도 서버 상태에 남는다.
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(treeId => window.LT41?.tree?.id === treeId, tree.id, { timeout: 20000 });
    const reloaded = await page.evaluate(() => window.LT41?.tree?.moments?.find((m) => m.id === 'm1') || null);
    assert.equal(reloaded?.title, '새 제목 2356', '③ 새로고침 뒤에도 제목이 남는다');
    assert.equal(reloaded?.date, '2026-12-31', '③ 새로고침 뒤에도 날짜가 남는다');
    assert.equal(problems.length, 0, `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
    await context.close();
  });
}

test('#2356 화면: 보드 끌기 자리가 서버에 남고 새로고침 뒤에도 남는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = baseTree();
  const server = await serve();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const { context, page, frame, problems, puts } = await openShellEditHost(browser, base, tree);
  // 가장 최신 카드(m3)를 끈다 — 기존 608 끌기 시험과 같은 카드·같은 끌기 폭(#395 계약).
  const dragId = 'm3';
  const from = await frame.evaluate(id => {
    const r = document.querySelector(`.card[data-id="${id}"]`).getBoundingClientRect();
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  }, dragId);
  const frameBox = await page.locator('#view').boundingBox();
  from.x += frameBox.x;
  from.y += frameBox.y;
  const before = puts.length;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 200, from.y, { steps: 12 });
  await page.mouse.up();
  await page.waitForFunction(() => document.getElementById('view')?.contentDocument?.querySelector('[data-board-mode="mine"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 8000 });
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline && puts.length <= before) await page.waitForTimeout(100);
  assert.ok(puts.length > before, '끌기 저장이 PUT를 보낸다');
  const saved = puts.at(-1).state.trees[0].moments.find(m => m.id === dragId);
  assert.ok(saved, '끌기 뒤 서버 상태에 순간이 있다');
  assert.equal(saved.title, '셋째 순간', '끌기 저장 뒤에도 제목이 그대로다');
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(treeId => window.LT41?.tree?.id === treeId, tree.id, { timeout: 20000 });
  const reloaded = await page.evaluate(() => window.LT41?.tree?.moments?.find((m) => m.id === 'm3') || null);
  assert.equal(reloaded?.x, saved.x, '새로고침 뒤에도 자리 x가 남는다');
  assert.equal(reloaded?.y, saved.y, '새로고침 뒤에도 자리 y가 남는다');
  assert.equal(problems.length, 0, `화면 문제 없음 (${problems.join(' | ') || '없음'})`);
  await context.close();
});
