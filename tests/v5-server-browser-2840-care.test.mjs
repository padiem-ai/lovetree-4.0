// #3115 기록을 지키는 화면(/v51/care*.js): 트리 삭제와 되돌리기, 최근 삭제, 순간 고치기, 트리 고치기.
// 되살린 것은 화면 글이 아니라 서버에 저장된 문서(4.1 작업 공간 + 5 전용 값)를 삭제 전과 통째로 견준다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
const opt = { skip: REQUIRE ? false : skip, timeout: 120000 };

// ---------- 4.1 에서 만든, 5.1 이 모르는 칸이 많은 트리(가지 있음) ----------
const DAY = '2026-12-01T00:00:00.000Z', KEY = 'tree-care-0001', ID = (n) => 'mo-care-0000' + n;
const moment = (n, parent, extra = {}) => ({ id: ID(n), url: 'https://www.youtube.com/watch?v=' + VIDEO, title: '제목 ' + n, note: '한마디 ' + n, date: '2026-11-0' + n, emotion: '설렘', relation: parent ? '이어진 까닭 ' + n : '', links: [], parentId: parent ? ID(parent) : null, createdAt: DAY, startSeconds: n * 10, endSeconds: n * 10 + 8, keywords: ['노래:바다', '여름' + n], mediaMetadata: { title: '영상 제목 ' + n }, ...extra });
const TREE = () => ({ id: KEY, subject: '좋아하는 가수', title: '바다 트리', openView: 'board', coverMomentId: ID(2), coverMode: 'moment', coverScene: 2, coverDesign: 'texture-3', inbox: false, intro: '들어가는 말', createdAt: DAY, updatedAt: DAY,
  moments: [moment(1, 0), moment(2, 1, { links: [ID(4)] }), moment(3, 1, { memoryNotes: [{ date: '2026-12-02', text: '다시 보니 좋다' }] }), moment(4, 3)],
  paths: [{ id: 'path-care-0001', title: '밤에 듣는 길', reflection: '', momentIds: [ID(1), ID(3), ID(4)], createdAt: DAY, updatedAt: DAY }] });
const EXTRAS = { kind: 'basic', skin: 'board', genre: 'music', memoOpen: false, anniversaryDate: '2026-11-01', stayMomentKey: ID(3), loose: [{ memoKey: 'loose-1', text: '떼어 둔 메모', from: ID(2) }],
  looks: { bg: 'paper', board: { x: 3 }, shown: [ID(1), ID(4), ID(3), ID(2)], shownFrom: [ID(1), ID(2), ID(3), ID(4)], dayNotes: { '2026-11-03': [{ t: '날짜 메모지', c: 2 }] } },
  moments: Object.fromEntries([1, 2, 3, 4].map((n) => [ID(n), { start: n * 10 + 0.5, hit: n * 10 + 2, end: n * 10 + 7.5, whole: false, memo: '나만의 메모 ' + n, shape: ['하트', '별', '물방울', '멋짐'][n - 1], ticks: [{ line: 0, t: n }], people: ['가온'], year: 2024, at: Date.UTC(2026, 10, n), put: Date.UTC(2026, 11, n) }])) };

const call = (p, method, path, body) => p.evaluate(async ({ method, path, body }) => { const r = await fetch(path, { method, headers: { 'content-type': 'application/json', 'idempotency-key': 'care-' + Math.random().toString(36).slice(2) + '-key' }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, body: await r.json().catch(() => null) }; }, { method, path, body });
// 4.1 처럼 작업 공간 문서를 직접 읽고 쓴다.
const doc = async (p) => (await call(p, 'GET', '/api/workspace')).body;
const put41 = async (p, trees, remove = []) => { const w = await doc(p); const r = await call(p, 'PATCH', '/api/workspace', { expectedRevision: w.revision, clientKey: 'care-41-' + w.revision + '-key', expectedSubject: w.subject, trees: { upsert: trees, remove } }); assert.equal(r.status, 200, JSON.stringify(r.body)); };
const extras = async (p, id = KEY) => { const x = (await call(p, 'GET', '/api/v5/tree-extras?treeId=' + id)).body?.extras; if (x) delete x.updatedAt; return x; };
const treeOf = async (p, id = KEY) => (await doc(p)).state.trees.find((t) => t.id === id);
const still = ({ updatedAt, ...t }) => ({ ...t, paths: (t.paths || []).map(({ updatedAt: u, ...x }) => x) });      // '고친 때'만 빼고 모두 견준다
async function seed(p) {
  await put41(p, [TREE()]);
  const r = await call(p, 'PUT', '/api/v5/tree-extras', { treeId: KEY, extras: EXTRAS }); assert.equal(r.status, 200, JSON.stringify(r.body));
  return { tree: await treeOf(p), extras: await extras(p) };
}
const up = async (dev, path) => { await dev.go(path); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Care51 === 'object' && (!location.pathname.endsWith('/tree') || !!TreePage.tree), null, { timeout: 20000 }); };
const care = (p) => p.locator('#care[open]');
const toast = (p) => p.locator('#toast');
async function start(width = 1366, more = {}) {
  const server = await startV5Server({ root: SITE, ...more }), browser = await launchBrowser(), dev = await device(browser, server.origin, { width });
  return { server, browser, dev, p: dev.p, end: async () => { await browser.close(); await server.close(); } };
}
const TREE_PATH = '/v51/tree?t=' + KEY;

test('#3115 트리 삭제: 서버가 하는 일을 알리고 묻고, 바로 되돌리면 4.1 문서와 메모 · 느낌 · 차례 · 꾸미기 · 날짜 메모지가 그대로다', opt, async (t) => {
  const { server, dev, p, browser, end } = await start(); t.after(end);
  const was = await seed(p);
  await server.publish({ treeId: KEY, shareId: 'share' + 'C'.repeat(20) });
  assert.equal((await call(p, 'POST', '/api/v5/story-books', { treeId: KEY })).status, 201);
  const plays = async () => (await call(p, 'GET', '/api/v5/plays?treeId=' + KEY)).body.plays.map(({ playId, createdAt, updatedAt, ...x }) => x);      // 놀이 기록은 새 번호와 새 때로 돌아온다
  assert.ok((await call(p, 'POST', '/api/v5/plays', { clientKey: 'v5play-care-000001', treeId: KEY, game: 'cup', version: 1, mode: '', result: '한 판의 결과', score: 3, big: 1, custom: false, turns: [] })).status < 300); const played = await plays(); assert.equal(played.length, 1);
  const b = await device(browser, server.origin, { as: 'subject-b' });
  assert.equal((await call(b.p, 'POST', '/api/community/shares/share' + 'C'.repeat(20) + '/moments/' + ID(1) + '/comments', { body: '댓글' })).status, 201);
  await up(dev, TREE_PATH);
  const shown = await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey));
  assert.deepEqual(shown, [ID(1), ID(4), ID(3), ID(2)]);
  await p.locator('#treeCare').click(); await care(p).getByRole('button', { name: '이 트리 삭제' }).click();
  await p.locator('.careFacts').waitFor();
  const facts = await p.locator('.careFacts li').allTextContents();
  assert.match(facts[0], /순간 4개와 함께 \[최근 삭제\]로.*30일/); assert.match(facts[1], /재생목록 1개/); assert.match(facts[2], /링크가 바로 닫혀요.*돌아오지 않아요/); assert.match(facts[3], /이야기책 1권은 따로 남아요/); assert.match(facts[4], /함께 지켜요.*어느 기기에서 되살려도/);
  assert.equal(await p.evaluate(() => document.activeElement.textContent), '취소', '초점은 삭제가 아니라 취소에 있다');
  assert.ok(await treeOf(p), '묻는 동안에는 아무것도 삭제하지 않는다');
  await p.locator('.careBad').click();
  await toast(p).getByText('최근 삭제로 옮겼어요').waitFor();
  assert.equal(await treeOf(p), undefined); assert.equal((await doc(p)).state.trash[0].tree.id, KEY, '최근 삭제에 있다');
  // 알린 말이 사실인지: 링크는 닫히고 이야기책은 남고, 5.1 값은 서버가 지키되 삭제한 동안에는 읽히지 않는다.
  assert.equal((await call(p, 'GET', '/api/v5/tree-extras?treeId=' + KEY)).status, 403); assert.equal(server.extrasRepo.all().find((x) => x.treeId === KEY).moments[ID(1)].memo, '나만의 메모 1');
  assert.equal((await call(b.p, 'GET', '/api/public/shares/share' + 'C'.repeat(20))).status, 410);
  const book = (await call(p, 'GET', '/api/v5/story-books')).body.books; assert.equal(book.length, 1);
  assert.equal((await call(b.p, 'GET', '/api/v5/story-books/' + book[0].bookId)).status, 200, '받은 사람은 이야기책을 계속 본다');
  await toast(p).getByRole('button', { name: '되돌리기' }).click();
  await p.waitForFunction((k) => location.search.includes(k) && TreePage.tree?.key === k, KEY, { timeout: 15000 });
  assert.deepEqual(still(await treeOf(p)), still(was.tree), '4.1 문서 전체'); assert.deepEqual(await extras(p), was.extras, '5.1 값 전체'); assert.deepEqual(await plays(), played, '놀이 기록');
  assert.deepEqual(await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey)), shown, '보던 차례');
  assert.equal((await call(b.p, 'GET', '/api/public/shares/share' + 'C'.repeat(20))).status, 410, '닫힌 링크는 되살려도 닫혀 있다');
  // 서버 정리가 늦게 와도 남아 있고, 확인한 뒤 사본을 거둔다.
  await p.waitForFunction(() => !Object.keys(Care51.kept().trees).length, null, { timeout: 9000 });
  assert.deepEqual(await extras(p), was.extras);
  assert.deepEqual([...dev.errors, ...b.errors], []);
});

test('#3115 순간 삭제의 되돌리기: 감정 · 날짜 · 꼬리표 · 이어진 자리와 메모 · 느낌이 삭제 전과 같다', opt, async (t) => {
  const { dev, p, end } = await start(); t.after(end);
  const was = await seed(p); await up(dev, TREE_PATH + '&m=' + ID(3));
  const shown = await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey));
  await p.locator('#seeMenu').click(); await p.locator('#momentMenu').getByRole('button', { name: '지우기', exact: true }).click();
  await toast(p).getByRole('button', { name: '되돌리기' }).waitFor();
  assert.equal((await treeOf(p)).moments.length, 3); assert.equal((await extras(p)).moments[ID(3)], undefined, '삭제한 동안에는 읽히지 않는다');
  await toast(p).getByRole('button', { name: '되돌리기' }).click();
  await p.waitForFunction(() => TreePage.tree.moments.length === 4, null, { timeout: 15000 });
  assert.deepEqual(await p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey)), shown);
  assert.deepEqual(still(await treeOf(p)), still(was.tree)); assert.deepEqual(await extras(p), was.extras);
  assert.deepEqual(dev.errors, []);
});

test('#3115 삭제 실패: 사본을 못 만들거나 서버가 거절하면 아무것도 삭제하지 않고 사실대로 알린다', opt, async (t) => {
  let down = '';
  const { dev, p, end } = await start(390, { fail: (path, method) => (down && path === down && (down !== '/api/workspace' || method === 'PATCH') ? 500 : 0) }); t.after(end);
  const was = await seed(p); await up(dev, TREE_PATH);
  const open = async () => { await p.locator('#treeCare').click(); await care(p).getByRole('button', { name: '이 트리 삭제' }).click(); await p.locator('.careBad').waitFor(); };
  await open(); down = '/api/v5/tree-extras'; await p.locator('.careBad').click();
  await p.locator('.careFail').getByText('아직 삭제하지 않았어요').waitFor(); assert.ok(await treeOf(p));
  down = '/api/workspace'; await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.getElementById('care').open);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'treeCare', '닫으면 연 자리로 돌아온다');
  await open(); await p.locator('.careBad').click(); await p.locator('.careFail').getByText('삭제하지 못했어요. 트리는 그대로 있어요.').waitFor();
  assert.deepEqual(await treeOf(p), was.tree); assert.deepEqual(await extras(p), was.extras);
  down = ''; await p.locator('.careFail button').click(); await toast(p).getByText('최근 삭제로 옮겼어요').waitFor(); assert.equal(await treeOf(p), undefined);
  // 알린 대로 로그아웃하면 이 기기의 사본도 비운다.
  const copies = () => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lt5.keep.')).length); assert.equal(await copies(), 1); await p.evaluate(() => account.leave()); assert.equal(await copies(), 0);
  assert.deepEqual(dev.errors, []);
});

test('#3115 최근 삭제: 남은 날을 보이고, 순간을 되살리면 트리까지 함께, 사본이 없는 기기에서도 그대로, 완전히 삭제하면 끝난다', opt, async (t) => {
  let down = false;
  const { server, browser, dev, p, end } = await start(390, { fail: (path, method) => (down && path === '/api/workspace' && method === 'PATCH' ? 500 : 0) }); t.after(end);
  const was = await seed(p); await up(dev, TREE_PATH + '&m=' + ID(3));
  await p.locator('#seeMenu').click(); await p.locator('#momentMenu').getByRole('button', { name: '지우기', exact: true }).click(); await toast(p).getByRole('button', { name: '되돌리기' }).waitFor();
  const less = await treeOf(p);
  await p.locator('#treeCare').click(); await care(p).getByRole('button', { name: '이 트리 삭제' }).click(); await p.locator('.careBad').click(); await toast(p).getByText('최근 삭제로 옮겼어요').waitFor();
  await p.locator('#careGo').click(); const rows = p.locator('.careTrash>li'); await rows.nth(1).waitFor();
  assert.deepEqual(await rows.locator('b').allTextContents(), ['바다 트리', '제목 3']); assert.deepEqual(await rows.locator('.careLeft').allTextContents(), ['30일 남음', '30일 남음']);
  // 실패는 사실대로, 그대로 남아 있고 [다시 시도]로 이어진다.
  down = true; await rows.nth(1).getByRole('button', { name: '되살리기' }).click(); await p.locator('.careFail').getByText('되살리지 못했어요').waitFor(); assert.equal((await doc(p)).state.trash.length, 2);
  down = false; await p.locator('.careFail button').click();
  await p.locator('.careDone').getByText('트리도 함께 돌아왔어요').waitFor({ timeout: 20000 });
  assert.equal((await doc(p)).state.trash.length, 0, '트리 항목도 함께 비었다'); await p.locator('.careSay').getByText('최근에 삭제한 것이 없어요').waitFor();
  const now = await treeOf(p); assert.deepEqual(now.moments.map((m) => m.id).sort(), was.tree.moments.map((m) => m.id).sort());
  for (const m of was.tree.moments) assert.deepEqual(now.moments.find((x) => x.id === m.id), m, m.id);
  const { looks, ...ex } = await extras(p), { looks: wasLooks, ...wasEx } = was.extras; assert.deepEqual(ex, wasEx); assert.deepEqual(looks.dayNotes, wasLooks.dayNotes); assert.deepEqual(looks.board, wasLooks.board);
  assert.equal(less.moments.length, 3);
  // 4.1 에서 삭제한 트리를 사본이 없는 새 기기에서 되살린다: 서버가 지킨 값이 그대로 돌아온다.
  await p.keyboard.press('Escape'); const held = await extras(p); await put41(p, [], [KEY]);
  const other = await device(browser, server.origin, { width: 390 }); await up(other, '/v51/space'); await other.p.locator('#careGo').click();
  await other.p.getByRole('button', { name: '되살리기' }).click(); await other.p.locator('.careDone').waitFor({ timeout: 20000 }); assert.doesNotMatch(await other.p.locator('.careDone').textContent(), /남아 있지 않았어요/);
  assert.equal((await treeOf(p)).moments.length, 4); assert.deepEqual(await extras(p), held);
  // 처음 기기에서도 같다.
  await put41(p, [], [KEY]); await up(dev, '/v51/space'); await p.locator('#careGo').click(); await p.getByRole('button', { name: '되살리기' }).click(); await p.locator('.careDone').waitFor({ timeout: 20000 });
  assert.deepEqual((await extras(p)).moments, was.extras.moments, '4.1 에서 삭제해도 이 기기가 알던 메모와 느낌');
  // 완전히 삭제
  await p.keyboard.press('Escape'); await put41(p, [], [KEY]); await p.locator('#careGo').click(); await p.getByRole('button', { name: '완전히 삭제' }).click();
  await p.locator('#askNo').click(); assert.equal((await doc(p)).state.trash.length, 1);
  await p.getByRole('button', { name: '완전히 삭제' }).click(); await p.locator('#askYes').click(); await p.locator('.careDone').getByText('완전히 삭제했어요').waitFor(); assert.equal((await doc(p)).state.trash.length, 0);
  assert.deepEqual([...dev.errors, ...other.errors], []);
});

test('#3115 순간 고치기: 제목 · 한마디 · 날짜 · 꼬리표만 바뀌고, 4.1 과 번갈아 고쳐도 서로의 칸이 그대로다', opt, async (t) => {
  let down = false;
  const { dev, p, end } = await start(390, { fail: (path, method) => (down && path === '/api/workspace' && method === 'PATCH' ? 500 : 0) }); t.after(end);
  const was = await seed(p); await up(dev, TREE_PATH + '&m=' + ID(3));
  const open = async () => { await p.locator('#seeMenu').click(); await p.locator('#momentMenu').getByRole('button', { name: '순간 고치기' }).click(); await p.locator('.careForm').waitFor(); };
  const input = (name) => p.locator('.careField', { hasText: name }).locator('input,textarea'), save = () => p.locator('.careForm button[type=submit]').click(), saved = () => p.waitForFunction(() => !document.getElementById('care').open, null, { timeout: 15000 });
  await open();
  assert.deepEqual([await input('제목').inputValue(), await input('한마디').inputValue(), await input('날짜').inputValue()], ['제목 3', '한마디 3', '2026-11-03']); assert.deepEqual(await p.locator('.careTags li span').allTextContents(), ['노래:바다', '여름3']);
  await input('제목').fill('파도 앞에서'); await input('한마디').fill('다시 적은 한마디'); await input('날짜').fill('2026-10-09');
  await p.getByRole('button', { name: '꼬리표 ‘여름3’ 빼기' }).click(); await p.locator('#careTag').fill('겨울, 노래:바다'); await p.locator('#careTag').press('Enter'); assert.match(await p.locator('.careTags small').textContent(), /이미 있는 꼬리표/); await p.locator('#careTag').fill('밤');
  // 실패하면 적은 것이 그대로 있고 [다시 시도]로 이어진다.
  down = true; await save(); await p.locator('.careFail').getByText('저장하지 못했어요').waitFor(); assert.equal(await input('제목').inputValue(), '파도 앞에서'); down = false; await p.locator('.careFail button').click(); await saved();
  const want = structuredClone(was.tree), m3 = want.moments.find((m) => m.id === ID(3)); Object.assign(m3, { title: '파도 앞에서', note: '다시 적은 한마디', date: '2026-10-09', keywords: ['노래:바다', '겨울', '밤'] });
  assert.deepEqual(still(await treeOf(p)), still(want), '그 순간의 네 칸만 바뀐다'); assert.deepEqual(await extras(p), was.extras, '5.1 값은 그대로');
  await p.waitForFunction(() => TreePage.tree.moments.some((m) => m.videoTitle === '파도 앞에서' && m.note === '다시 적은 한마디'), null, { timeout: 8000 });
  // 4.1 에서 감정과 표지와 다른 순간을 고친 뒤 5.1 의 오래된 화면에서 고친다.
  const t41 = await treeOf(p); Object.assign(t41.moments.find((m) => m.id === ID(3)), { emotion: '그리움', relation: '4.1 이 고친 까닭', keywords: ['노래:바다', '겨울', '밤', '4.1 꼬리표'] }); t41.moments.find((m) => m.id === ID(1)).note = '4.1 한마디'; t41.coverMomentId = ID(4);
  await open(); await put41(p, [t41]); await input('제목').fill('둘째로 고친 제목'); await save(); await saved();
  Object.assign(m3, { title: '둘째로 고친 제목', emotion: '그리움', relation: '4.1 이 고친 까닭', keywords: ['노래:바다', '겨울', '밤', '4.1 꼬리표'] }); want.moments.find((m) => m.id === ID(1)).note = '4.1 한마디'; want.coverMomentId = ID(4);
  assert.deepEqual(still(await treeOf(p)), still(want), '4.1 이 그사이 고친 칸이 남는다');
  // 5.1 에서 느낌을 바꾸면 4.1 감정도 같은 뜻(별→즐거움)으로 바뀌고, 나머지 4.1 칸은 그대로다. 4.1 이 고쳐도 5.1 값은 그대로다.
  await p.evaluate(({ k, m }) => account.change(k, m, { shape: '별', memo: '새 메모' }), { k: KEY, m: ID(3) });
  m3.emotion = '즐거움';
  const byId = (x) => ({ ...still(x), moments: [...x.moments].sort((a, b) => a.id.localeCompare(b.id)) }); assert.deepEqual(byId(await treeOf(p)), byId(want));      // 5.1 의 저장은 본래 문서의 줄 순서를 보는 차례로 적는다
  const mid = await extras(p); assert.equal(mid.moments[ID(3)].memo, '새 메모'); assert.deepEqual(mid.looks, was.extras.looks);
  const again = await treeOf(p); again.moments.find((m) => m.id === ID(3)).note = '4.1 이 마지막에'; await put41(p, [again]); assert.deepEqual(await extras(p), mid);
  // 같은 칸을 다른 화면이 먼저 고쳤으면 덮지 않고 알린다.
  await open(); assert.equal(await input('한마디').inputValue(), '4.1 이 마지막에'); const other = await treeOf(p); other.moments.find((m) => m.id === ID(3)).note = '그사이 다른 화면'; await put41(p, [other]);
  await input('한마디').fill('내가 적은 것'); await save(); await p.locator('.careFail').getByText('먼저 고친 칸이 있어요: 한마디').waitFor(); assert.equal((await treeOf(p)).moments.find((m) => m.id === ID(3)).note, '그사이 다른 화면');
  await save(); await saved(); assert.equal((await treeOf(p)).moments.find((m) => m.id === ID(3)).note, '내가 적은 것');
  // 고치다 닫으면 묻는다. 계속 고치기를 고르면 적은 것이 남아 있다.
  await open(); await input('제목').fill('적다 만 제목'); await p.keyboard.press('Escape'); await p.locator('#askNo').click(); assert.equal(await input('제목').inputValue(), '적다 만 제목');
  await p.locator('.careForm .line').last().click(); await p.locator('#askYes').click(); await saved(); assert.equal((await treeOf(p)).moments.find((m) => m.id === ID(3)).title, '둘째로 고친 제목');
  assert.deepEqual(dev.errors, []);
});

test('#3115 트리 고치기: 대상 · 표지 · 처음 보일 모양만 바뀌고, 4.1 과 번갈아 고쳐도 서로의 칸이 그대로다', opt, async (t) => {
  const { dev, p, end } = await start(1366); t.after(end);
  const was = await seed(p); await up(dev, TREE_PATH);
  const open = async () => { await p.locator('#treeCare').click(); await care(p).getByRole('button', { name: '트리 고치기' }).click(); await p.locator('.careForm').waitFor(); };
  const field = (name) => p.locator('.careField', { hasText: name }).locator('input,select'), chip = (name) => p.locator('.careChip', { hasText: name }).locator('input'), save = () => p.locator('.careForm button[type=submit]').click(), saved = () => p.waitForFunction(() => !document.getElementById('care').open, null, { timeout: 15000 });
  await open();
  assert.equal(await field('좋아하는 대상').inputValue(), '좋아하는 가수'); assert.equal(await chip('순간에서 고르기').isChecked(), true); assert.equal(await p.locator('.carePart select').inputValue(), ID(2));
  assert.deepEqual([await field('5.1 에서').inputValue(), await field('4.1 에서').inputValue()], ['board', 'board']);
  await field('좋아하는 대상').fill(''); await save(); await p.locator('.careFail').getByText('좋아하는 대상을 적어 주세요').waitFor(); assert.deepEqual(await treeOf(p), was.tree);
  await field('좋아하는 대상').fill('바다를 부르는 가수'); await chip('디자인').check(); assert.equal(await chip('격자').isChecked(), true, '저장해 둔 디자인이 골라져 있다'); await chip('점무늬').check(); await field('5.1 에서').selectOption('book'); await field('4.1 에서').selectOption('network'); await save(); await saved();
  const want = { ...structuredClone(was.tree), subject: '바다를 부르는 가수', coverMode: 'design', coverDesign: 'texture-4', openView: 'network' };
  assert.deepEqual(still(await treeOf(p)), still(want), '고른 칸만 바뀐다(순간 표지와 장면은 저장된 채로)'); assert.deepEqual(await extras(p), { ...was.extras, skin: 'book' });
  await p.waitForFunction(() => TreePage.tree.skin === 'book', null, { timeout: 8000 });
  // 책장에 고른 표지가 보인다.
  await up(dev, '/v51/space'); await p.getByRole('button', { name: '책장' }).click(); assert.equal(await p.locator('.spBook .spCover').getAttribute('data-design'), 'texture-4');
  // 4.1 이 그사이 이름과 표지를 고치고, 5.1 은 대상만 고친다.
  await up(dev, TREE_PATH); await open(); const t41 = await treeOf(p); Object.assign(t41, { title: '4.1 이 바꾼 이름', coverMode: 'moment', coverMomentId: ID(4), intro: '4.1 이 고친 말' }); await put41(p, [t41]);
  await field('좋아하는 대상').fill('셋째 대상'); await save(); await saved();
  assert.deepEqual(still(await treeOf(p)), still({ ...t41, subject: '셋째 대상' })); assert.deepEqual(await extras(p), { ...was.extras, skin: 'book' });
  await up(dev, '/v51/space'); await p.getByRole('button', { name: '책장' }).click(); assert.equal(await p.locator('.spBook .spCover').getAttribute('data-design'), null);
  // 한 칸이 부딪혀도 건드리지 않은 칸은 4.1 것을 지킨다.
  await up(dev, TREE_PATH); await open(); const late = await treeOf(p); Object.assign(late, { subject: '4.1 의 대상', coverMode: 'basic' }); await put41(p, [late]);
  await field('좋아하는 대상').fill('5.1 의 대상'); await save(); await p.locator('.careFail').getByText('먼저 고친 칸이 있어요: 좋아하는 대상').waitFor(); await save(); await saved();
  assert.deepEqual(still(await treeOf(p)), still({ ...late, subject: '5.1 의 대상' })); assert.deepEqual(dev.errors, []);
});

test('#3115 사본과 서버 값이 다르면: 다른 기기가 되살려 고친 것은 옛 사본으로 덮지 않고, 서버에 없는 값만 사본으로 채운다', opt, async (t) => {
  const { server, browser, dev, p, end } = await start(768); t.after(end);
  const was = await seed(p), other = await device(browser, server.origin, { width: 768 }); await up(dev, TREE_PATH);
  const drop = async () => { await up(dev, TREE_PATH); await p.locator('#treeCare').click(); await care(p).getByRole('button', { name: '이 트리 삭제' }).click(); await p.locator('.careBad').click(); await toast(p).getByText('최근 삭제로 옮겼어요').waitFor(); };
  const settled = () => p.waitForFunction(() => !Object.keys(Care51.kept().trees).length, null, { timeout: 15000 });
  // 다른 기기가 되살린 뒤 메모를 고치고 하나는 비웠다
  await drop(); await up(other, '/v51/space'); await other.p.locator('#careGo').click(); await other.p.getByRole('button', { name: '되살리기' }).click(); await other.p.locator('.careDone').waitFor({ timeout: 20000 });
  assert.deepEqual(await extras(other.p), was.extras, '사본이 없는 기기에서도 모두 돌아온다'); await up(other, TREE_PATH); assert.deepEqual(await other.p.evaluate(() => TreePage.tree.moments.map((m) => m.momentKey)), [ID(1), ID(4), ID(3), ID(2)], '보던 차례');
  assert.equal((await call(other.p, 'PUT', '/api/v5/tree-extras', { treeId: KEY, extras: { genre: '', loose: [], moments: { [ID(1)]: { memo: '다른 기기가 고친 메모' }, [ID(2)]: { memo: '' } } } })).status, 200); const newer = await extras(p);
  assert.equal(await p.evaluate(() => Object.keys(Care51.kept().trees).length), 1); await up(dev, '/v51/space'); await settled(); assert.deepEqual(await extras(p), newer, '옛 사본으로 덮지 않는다');
  // 서버가 지키기 전에 삭제해 값이 없는 트리: 이 기기의 사본으로 채운다
  await drop(); await server.extrasRepo.deleteForMissingTrees({ productId: 'lovetree', subjectId: 'subject-a', treeIds: [] });
  await p.locator('#careGo').click(); await p.getByRole('button', { name: '되살리기' }).click(); await p.locator('.careDone').waitFor({ timeout: 20000 }); await settled(); const filled = await extras(p); assert.deepEqual(filled.looks.dayNotes, newer.looks.dayNotes); assert.equal(filled.moments[ID(1)].memo, '다른 기기가 고친 메모'); assert.equal(filled.skin, 'board');
  assert.deepEqual([...dev.errors, ...other.errors], []);
});

test('#3115 4.1 에서 되살려도: 5.1 에서 삭제한 기기로 메모 · 느낌 · 꾸미기가 그대로고 나의 공간을 열면 사본을 거둔다', opt, async (t) => {
  const { dev, p, end } = await start(768); t.after(end);
  const was = await seed(p); await up(dev, TREE_PATH + '&m=' + ID(3));
  const restore41 = async () => { const w = await doc(p); const r = await call(p, 'PATCH', '/api/workspace', { expectedRevision: w.revision, clientKey: 'care-back-' + w.revision, expectedSubject: w.subject, trashAction: { kind: 'restore', id: w.state.trash[0].id } }); assert.equal(r.status, 200); };
  await p.locator('#seeMenu').click(); await p.locator('#momentMenu').getByRole('button', { name: '지우기', exact: true }).click(); await toast(p).getByRole('button', { name: '되돌리기' }).waitFor();
  await restore41(); const plain = ({ looks: { shownFrom, ...looks }, ...x }) => ({ ...x, looks }); assert.deepEqual(plain(await extras(p)), plain(was.extras), '4.1 에서 되살려도 서버가 지킨 값과 보는 차례가 돌아온다');
  await up(dev, '/v51/space'); await p.waitForFunction(() => !Object.keys(Care51.kept().moments).length, null, { timeout: 15000 }); assert.deepEqual((await extras(p)).moments, was.extras.moments);
  await up(dev, TREE_PATH); await p.locator('#treeCare').click(); await care(p).getByRole('button', { name: '이 트리 삭제' }).click(); await p.locator('.careBad').click(); await toast(p).getByText('최근 삭제로 옮겼어요').waitFor();
  await restore41(); assert.deepEqual(plain(await extras(p)), plain(was.extras));
  await up(dev, '/v51/space'); await p.waitForFunction(() => !Object.keys(Care51.kept().trees).length, null, { timeout: 15000 }); const now = await extras(p); assert.deepEqual(now.moments, was.extras.moments); assert.deepEqual(now.looks.dayNotes, was.extras.looks.dayNotes);
  assert.deepEqual(dev.errors, []);
});

test('#3115 순간 고치기 제목: 비우면 한마디가 아니라 영상 제목, 직접 적은 제목은 그대로다', opt, async (t) => {
  const { dev, p, end } = await start(390); t.after(end);
  await seed(p); await up(dev, TREE_PATH + '&m=' + ID(3));
  const open = async () => { await p.locator('#seeMenu').click(); await p.locator('#momentMenu').getByRole('button', { name: '순간 고치기' }).click(); await p.locator('.careForm').waitFor(); };
  const input = (name) => p.locator('.careField', { hasText: name }).locator('input,textarea'), save = () => p.locator('.careForm button[type=submit]').click(), saved = () => p.waitForFunction(() => !document.getElementById('care').open, null, { timeout: 15000 });
  await open();
  await input('제목').fill(''); await input('한마디').fill('한마디가 제목이 되면 안 돼'); await save(); await saved();
  let m = (await treeOf(p)).moments.find((x) => x.id === ID(3));
  assert.equal(m.title, '영상 제목 3', '제목을 비우면 영상 제목');
  assert.equal(m.note, '한마디가 제목이 되면 안 돼');
  await open(); await input('제목').fill('내가 적은 제목'); await input('한마디').fill('또 바뀐 한마디'); await save(); await saved();
  m = (await treeOf(p)).moments.find((x) => x.id === ID(3));
  assert.equal(m.title, '내가 적은 제목', '사람이 적은 제목은 그대로');
  assert.equal(m.note, '또 바뀐 한마디');
  assert.deepEqual(dev.errors, []);
});

test('#3115 담아 온 트리: 내 트리 이름과 남겨 둔 출처가 홈 · 나의 공간에 작게 보인다', opt, async (t) => {
  const { dev, p, end } = await start(390); t.after(end);
  await seed(p);
  const t41 = await treeOf(p); t41.visitSource = { shareId: 'share' + 'V'.repeat(20), handle: 'tester_b', title: '봄 트리' }; await put41(p, [t41]);
  await up(dev, '/v51/');
  await p.waitForFunction(() => !!document.querySelector('#laneTrees .treeCard .treeFrom'), null, { timeout: 15000 });
  const home = await p.evaluate(() => ({
    why: document.querySelector('#laneTrees .laneWhy')?.textContent || '',
    from: document.querySelector('#laneTrees .treeCard .treeFrom')?.textContent || '',
    shown: !!document.querySelector('#laneTrees .treeCard .treeFrom')?.getClientRects().length,
    overflow: document.documentElement.scrollWidth - innerWidth
  }));
  assert.equal(home.why, '내 트리');
  assert.ok(home.from.includes('tester_b') && home.from.includes('봄 트리'), '홈 카드에 남겨 둔 출처: ' + home.from);
  assert.equal(home.shown, true);
  assert.ok(home.overflow <= 1, '390 홈 넘침 ' + home.overflow);
  await up(dev, '/v51/space');
  await p.waitForFunction(() => !!document.querySelector('.plot[data-key] .spFrom'), null, { timeout: 15000 });
  const plots = await p.evaluate(() => ({ from: document.querySelector('.plot[data-key] .spFrom')?.textContent || '', overflow: document.documentElement.scrollWidth - innerWidth }));
  assert.ok(plots.from.includes('tester_b') && plots.from.includes('봄 트리'), '나무 칸에 남겨 둔 출처: ' + plots.from);
  assert.ok(plots.overflow <= 1, '390 나의 공간 넘침 ' + plots.overflow);
  await p.getByRole('button', { name: '책장' }).click();
  await p.waitForFunction(() => !!document.querySelector('.spBook .spFrom'), null, { timeout: 15000 });
  const books = await p.evaluate(() => ({ from: document.querySelector('.spBook .spFrom')?.textContent || '', overflow: document.documentElement.scrollWidth - innerWidth }));
  assert.ok(books.from.includes('tester_b') && books.from.includes('봄 트리'), '책장에 남겨 둔 출처: ' + books.from);
  assert.ok(books.overflow <= 1, '390 책장 넘침 ' + books.overflow);
  assert.deepEqual(dev.errors, []);
});
