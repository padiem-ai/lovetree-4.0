// #3063 러브트리 5.1 리모네(/v51/limo.js): 구석의 내 친구, 말풍선 창과 옆 칸, 말로 순간 찾기, AI 대화와 한 창.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, page, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { split, rank, cut } from '../public/v51/limo-find.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

// ---------- 찾기 규칙(화면 없이) ----------
const PEOPLE = { woni: [/원이/, '리센느 원이'], rm: [/알엠|\(RM\)/, 'RM'] };
const opt = { people: (s) => Object.keys(PEOPLE).filter((k) => PEOPLE[k][0].test(s)), nameOf: (k) => PEOPLE[k][1] };
const row = (id, fields, extra = {}) => ({ m: { id: 'video-' + id, start: 0 }, t: { key: id }, mine: false, fields, ...extra });
const ids = (text, rows) => rank(split(text, opt), rows, opt).map((r) => r.t.key);

test('#3063 리모네 찾기 규칙: 조사와 흔한 말을 떼고, 낱말이 둘이면 둘 다 맞은 것만, 짧은 영어는 낱말째로 본다', () => {
  const rows = [row('a', { note: '윙크하는 원이' }), row('b', { note: '원이가 걷는다' }), row('c', { title: '바다에서 노래' }), row('d', { memo: '비 오는 날의 바다' }, { mine: true }), row('e', { title: 'harmony training' }), row('f', { title: '주간아 (RM)' })];
  assert.deepEqual(ids('원이가 윙크하는 장면 찾아줘', rows), ['a']);
  assert.deepEqual(ids('바다를 보여줘', rows), ['d', 'c'], '내 메모에 적은 것이 제목보다 먼저');
  assert.deepEqual(ids('원이 우주선', rows), ['a', 'b'], '둘 다 맞은 것이 없으면 사람 이름만으로');
  assert.deepEqual(ids('우주선 잠수함', rows), []);
  assert.deepEqual(ids('rm', rows), ['f'], 'rm 이 harmony 속 글자로 걸리지 않는다');
  assert.deepEqual(split('그 영상 찾아줘', opt).words, [], '찾을 말이 없으면 없다고 안다');
  assert.deepEqual(ids('smile', [row('g', { note: '웃는 얼굴' })]), ['g'], '뜻이 같은 말');
  assert.deepEqual(cut('비 오는 날의 바다', split('바다', opt)), ['비 오는 날의 ', '바다', '']);
});

// ---------- 화면 ----------
const share = (c) => 'share' + c.repeat(20);
const open = (id, c, who, note, extra = {}) => ({ id, videoId: VIDEO, shareId: share(c), treeTitle: extra.tree || who + ' 트리', title: extra.title || '영상', note, startSeconds: extra.at || 4, endSeconds: (extra.at || 4) + 8, owner: { handle: who } });
const FEED = [open('b-1', 'B', 'tester_b', '파도 소리 하나'), open('b-2', 'B', 'tester_b', '파도 소리 둘', { at: 20 }), open('c-1', 'C', 'tester_c', '파도 소리 셋', { at: 40 }), open('d-1', 'D', 'tester_d', '파도 소리 넷', { at: 60 }), open('a-1', 'A', '', '파도 소리 내 공개', { at: 80 })];
const HANDLES = { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c', 'subject-d': 'tester_d' };
const start = (more = {}) => startV5Server({ root: SITE, handles: { ...HANDLES }, moments: FEED, people: null, ...more });
const mine = (p, name, notes) => p.evaluate(async ({ name, notes, VIDEO }) => { const stamp = crypto.randomUUID().slice(0, 8); return (await account.save({ name, skin: 'mind', moments: notes.map(([note, memo = '', out = false], i) => ({ momentKey: 'limo-' + stamp + '-' + i, id: VIDEO, start: 100 + i * 20, hit: 101 + i * 20, end: 108 + i * 20, whole: false, out, note, memo, shape: '하트', vertical: false, videoTitle: '영상 ' + i })) })).key; }, { name, notes, VIDEO });
const up = async (dev, path) => { await dev.go(path); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !!globalThis.Limo51 && (!location.pathname.endsWith('/tree') || !!TreePage.tree), null, { timeout: 20000 }); };
// 서버 찾기(POST /api/public/moment-search)는 실제 공개 트리를 읽는다 — 공개 트리 다섯 순간을 세 사람으로 나눠 심는다.
const seedSearch = async (browser, server) => {
  const put = async (as, name, notes, shareId) => {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true }, tester_c: { asked: true }, tester_d: { asked: true } })); } catch {} });
    const p = await ctx.newPage();
    await p.goto(server.origin + '/auth/login?next=%2Fv5%2F&as=' + encodeURIComponent(as), { waitUntil: 'load' });
    await p.waitForFunction((n) => typeof Store === 'object' && Store.nick === n, HANDLES[as], { timeout: 20000 });
    const key = await mine(p, name, notes); await ctx.close();
    await server.publish({ subjectId: as, treeId: key, shareId, discoverable: true });
    return key;
  };
  await put('subject-b', 'B 공개', [['파도 소리 하나'], ['파도 소리 둘']], share('B'));
  await put('subject-c', 'C 공개', [['파도 소리 셋'], ['파도 소리 다섯']], share('C'));
  await put('subject-d', 'D 공개', [['파도 소리 넷'], ['바닷바람']], share('D'));
};
const treeOf = async (server, subjectId, title) => (await server.workspace(subjectId))?.doc?.trees?.find((t) => t.title === title) || null;
const ballUp = (p) => p.locator('#limoBall:not([hidden])').waitFor({ timeout: 6000 });
const find = async (p, text) => { await p.locator('.lmForm input').fill(text); await p.locator('.lmForm input').press('Enter'); await p.waitForFunction((t) => [...document.querySelectorAll('.lmMe')].at(-1)?.textContent === t && ![...document.querySelectorAll('.lmSay>p')].some((x) => x.textContent === T('limo_wait')), text, { timeout: 8000 }); return p.locator('.lmSay').last(); };
const lines = (say) => say.locator('.lmRow .lmGo b').allTextContents();
const box = (p, s) => p.locator(s).evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; });

test('#3063 리모네 찾기: 비공개 · 가린 순간과 트리 · 차단한 사람은 나오지 않고, 보이던 줄도 차단하면 빠지고, 실패는 사실대로 · 바로 가기와 담기', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  let down = false;
  const server = await start({ fail: (path) => (down && path === '/api/public/moment-search' ? 500 : 0) });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const b = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  await mine(b.p, '나만 보는 트리', [['파도 소리 비밀']]); await b.ctx.close();
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await mine(p, '내 바다', [['파도 소리 내 것', '나만의 조개 메모'], ['파도 소리 뺀 것', '', true]]);
  await server.publish({ subjectId: 'subject-a', treeId: key, shareId: share('A') });      // 내 공개 트리는 내가 찾을 때 서버가 뺀다
  await seedSearch(browser, server);
  const bTree = await treeOf(server, 'subject-b', 'B 공개');
  const bFirst = bTree.moments.find((m) => m.note === '파도 소리 하나'), bSecond = bTree.moments.find((m) => m.note === '파도 소리 둘');
  const cTree = await treeOf(server, 'subject-c', 'C 공개');
  const api = (method, path, body) => p.evaluate(async ({ method, path, body }) => (await fetch(path, { method, headers: { 'content-type': 'application/json', 'idempotency-key': 'limo-' + Math.random().toString(36).slice(2) + '-key' }, ...(body ? { body: JSON.stringify(body) } : {}) })).status, { method, path, body });
  await up(dev, '/v51/'); await ballUp(p); await p.locator('#limoBall').click(); await p.locator('#limoBox:not([hidden])').waitFor();
  assert.match(await p.locator('.lmNote').textContent(), /AI가 아니라 적힌 글자로 찾아요/);
  const first = await find(p, '파도 소리');
  assert.deepEqual((await lines(first)).sort(), ['파도 소리 넷', '파도 소리 다섯', '파도 소리 둘', '파도 소리 셋', '파도 소리 하나'], '내 공개와 남의 비공개 트리는 없고, 공개 다섯 순간만');
  assert.equal(server.calls.filter((c) => c.path === '/api/public/moment-search').every((c) => c.method === 'POST'), true, '찾기는 POST 로만');
  assert.equal(server.calls.some((c) => c.path.includes('/ai-assist')), false, '찾기는 AI 를 부르지 않는다');
  // 서버 찾기는 내 메모·내 순간을 찾지 않는다(서버 계약).
  assert.match(await (await find(p, '조개')).textContent(), /찾은 순간이 없어요/);
  // 순간 하나와 트리 하나를 가린다.
  assert.equal(await api('PUT', '/api/community/me/viewer-hides/moment/' + encodeURIComponent(bFirst.id), { title: '', at: 1 }), 200);
  assert.equal(await api('PUT', '/api/community/me/viewer-hides/tree/' + share('D'), { title: '', at: 1 }), 200);
  await up(dev, '/v51/'); await ballUp(p); await p.locator('#limoBall').click();
  const said = await find(p, '파도 소리');
  assert.deepEqual((await lines(said)).sort(), ['파도 소리 다섯', '파도 소리 둘', '파도 소리 셋'], '가린 순간과 트리는 없다');
  assert.match(await said.locator('p').first().textContent(), /찾은 순간 3개/);
  // 보이는 동안 차단하면 그 줄이 바로 빠지고, 다시 찾아도 없다.
  await p.evaluate(() => { const send = window.fetch; window.fetch = (u, o) => (String(u).endsWith('/people/tester_c/block') ? Promise.resolve(new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })) : send(u, o)); Safe.open({ kind: 'lovee', shareId: '', who: 'tester_c', text: 'tester_c' }); });
  await p.locator('#safe .sfRow.stop').click(); await p.locator('#askYes').click();
  await p.waitForFunction(() => ![...document.querySelectorAll('.lmRow')].some((x) => x.textContent.includes('파도 소리 셋')), null, { timeout: 5000 });
  assert.deepEqual((await lines(await find(p, '파도 소리'))).sort(), ['파도 소리 둘'], '차단한 사람은 없다');
  // 없으면 없다고 한다.
  assert.equal((await (await find(p, '우주선 잠수함')).textContent()).includes('찾은 순간이 없어요'), true);
  // 서버가 실패하면 없는 것처럼 보이지 않고 [다시 시도]를 보여 준다.
  await p.evaluate(() => Limo51.wipe()); down = true;
  const bad = await find(p, '파도 소리');
  assert.equal(await p.locator('.lmRow').count(), 0, '실패는 빈 결과처럼 보이지 않는다');
  assert.match(await bad.textContent(), /찾지 못했어요/);
  assert.equal(await bad.locator('.lmFail button').textContent(), '다시 시도');
  down = false; await bad.locator('.lmFail button').click();
  await p.waitForFunction(() => document.querySelectorAll('.lmRow').length === 1 && !document.querySelector('.lmFail'), null, { timeout: 8000 });
  assert.deepEqual(await lines(p.locator('.lmSay').last()), ['파도 소리 둘'], '다시 시도하면 서버 결과가 보인다');
  // 담기: 남의 순간에만 있고, 고른 트리로 지금의 담기 길을 탄다. 내 트리는 고르기 전에 바뀌지 않는다.
  assert.equal(await p.locator('.lmRow .lmAdd').count(), 1);
  const saves = []; p.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/api/visits/')) saves.push(new URL(r.url()).pathname); });
  await p.locator('.lmRow .lmAdd').click(); assert.deepEqual(saves, []); assert.deepEqual(await p.locator('.lmWhere button').allTextContents(), ['+ 새 트리', '내 바다']);
  await p.locator('.lmWhere button').nth(1).click(); await p.locator('#planting:not([hidden])').waitFor(); await p.waitForTimeout(300);
  assert.deepEqual(saves, ['/api/visits/' + share('B') + '/moments/' + bSecond.id + '/save'], '고른 트리로 순간 하나만');
  assert.deepEqual(await p.evaluate(() => [document.getElementById('limoBox').hidden, document.getElementById('limoBall').hidden]), [true, true], '심는 동안 창과 친구는 비킨다');
  // 바로 가기: 그 공개 트리의 그 순간이 열린다.
  await up(dev, '/v51/'); await ballUp(p); await p.locator('#limoBall').click();
  const hit = await find(p, '파도 소리 둘');
  const targetRow = hit.locator('.lmRow', { hasText: '파도 소리 둘' });
  assert.equal(await targetRow.count(), 1);
  await targetRow.locator('.lmGo').click();
  await p.waitForFunction(({ shareId, id }) => new URLSearchParams(location.search).get('t') === shareId && TreePage.now?.momentKey === id && TreePage.now?.note === '파도 소리 둘', { shareId: share('B'), id: bSecond.id }, { timeout: 10000 });
  assert.equal(cTree.moments.some((m) => m.id === bSecond.id), false);
  assert.deepEqual(dev.errors, []);
});

test('#3063 리모네 손님: 공개 찾기에서만 찾고, 회원의 공개 목록을 부르지 않고, AI 는 로그인 창으로', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await seedSearch(browser, server);
  const dev = await page(browser, server.origin, { width: 390 }), { p } = dev;
  await up(dev, '/v51/'); await ballUp(p); await p.locator('#limoBall').click(); await p.locator('#limoBox:not([hidden])').waitFor();
  assert.match(await p.locator('.lmNote').textContent(), /AI가 아니라.*공개된 순간/);
  const n = server.calls.length;
  await find(p, '파도 소리');
  await p.waitForFunction(() => document.querySelectorAll('.lmRow').length === 5, null, { timeout: 8000 });
  assert.deepEqual([...new Set(await p.locator('.lmRow small i').allTextContents())].sort(), ['tester_b', 'tester_c', 'tester_d'], '손님도 서버 공개 순간을 찾는다');
  assert.match(await (await find(p, '우주선 잠수함')).textContent(), /찾은 순간이 없어요/);
  assert.deepEqual(server.calls.slice(n).filter((c) => /public\/moments$|community|workspace|ai-assist/.test(c.path)), []);
  await p.locator('#limoBox .lmTabs [data-k=ask]').click(); await p.locator('#join[open]').waitFor();
  assert.equal(await p.evaluate(() => Ask51.on), false); assert.deepEqual(dev.errors, []);
});

test('#3063 리모네와 묻기는 한 대화: 어디서 열어도 이어지고 함께 뜨지 않으며, 나가거나 회원이 바뀌면 찾은 것과 대화가 사라진다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  Object.assign(server.assist, { enabled: true, mode: 'ok', chunks: ['<b>첫</b> 대답'], gap: 5 });
  const seed = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
  const pub = await mine(seed.p, '공개 트리', [['공개 조개'], ['바다']]); await seed.ctx.close();
  await server.publish({ subjectId: 'subject-b', treeId: pub, shareId: share('B') });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await mine(p, '내 바다', [['파도 소리 내 것', '나만의 조개 메모']]);
  await up(dev, '/v51/'); await ballUp(p); await p.locator('#limoBall').click(); await find(p, '조개');
  assert.equal(await p.locator('.lmRow').count(), 1, '다른 러비의 공개 순간에서 찾는다');
  const both = () => p.evaluate(() => [Limo51.on, Ask51.on]);
  await p.locator('#limoBox .lmTabs [data-k=ask]').click(); await p.locator('#askBox:not([hidden])').waitFor(); assert.deepEqual(await both(), [false, true]);
  await p.locator('#askInput').fill('첫 물음'); await p.locator('#askInput').press('Enter');
  await p.waitForFunction(() => document.querySelector('#askLog .akTurn.assistant .akText')?.textContent.includes('대답'));
  assert.equal(await p.locator('#askLog .akTurn.assistant .akText').textContent(), '<b>첫</b> 대답', '글자로만');
  assert.equal(JSON.stringify(server.assist.asked.at(-1).body).includes('조개'), false, '찾은 말과 메모는 AI 에게 가지 않는다');
  await p.locator('#askBox .lmTabs [data-k=find]').click(); assert.deepEqual(await both(), [true, false]); assert.equal(await p.locator('.lmRow').count(), 1, '찾은 것도 그대로');
  await p.locator('#aiGo').click(); assert.deepEqual(await both(), [false, true], '머리줄에서 열어도 창은 하나');
  assert.deepEqual(await p.locator('#askLog .akTurn').allTextContents(), ['첫 물음', '<b>첫</b> 대답'], '머리줄 [AI] 에서도 같은 대화');
  await p.locator('#askInput').fill('둘째 물음'); await p.locator('#askInput').press('Enter'); await p.waitForFunction(() => document.querySelectorAll('#askLog .akTurn.assistant').length === 2 && !document.querySelector('#askLog .akDots'));
  assert.equal(server.assist.asked.at(-1).history.length, 2, '앞 문답을 이어 보낸다');
  await p.locator('#askClose').click(); await ballUp(p); await p.locator('#limoBall').click(); await p.locator('#limoBox .lmTabs [data-k=ask]').click(); assert.equal(await p.locator('#askLog .akTurn').count(), 4);
  // 나가기
  await p.locator('#askClose').click(); await p.evaluate(() => Store.leave());
  assert.deepEqual(await p.evaluate(() => [document.querySelectorAll('.lmRow,.lmMe,.akTurn').length, sessionStorage.getItem('ask51.chat.v1')]), [0, null]);
  // 다른 회원으로 바뀐 채 이 창에서 찾으면: 앞사람의 것은 보이지 않는다.
  await up(dev, '/auth/login?next=%2Fv51%2F'); await ballUp(p); await p.locator('#limoBall').click(); await find(p, '조개'); assert.equal(await p.locator('.lmRow').count(), 1);
  await p.locator('#limoBox .lmTabs [data-k=ask]').click(); await p.waitForTimeout(300); await p.locator('#askBox .lmTabs [data-k=find]').click();
  await dev.ctx.addCookies([{ name: 'lt5test', value: 'subject-b', url: server.origin }]);
  await p.locator('.lmForm input').fill('조개'); await p.locator('.lmForm input').press('Enter');
  await p.waitForFunction(() => !document.querySelector('.lmRow,.lmMe'), null, { timeout: 8000 });
  assert.deepEqual(dev.errors, []);
});

test('#3063 리모네 친구: 끌면 가장자리에 붙어 기억하고, 들여놓고 꺼내고, 자판으로 여닫고, 재생기 · 단추 · 아래 메뉴를 가리지 않는다', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await seedSearch(browser, server);
  const seed = await device(browser, server.origin, { width: 1366 }), key = await mine(seed.p, '내 바다', [['파도 하나'], ['파도 둘'], ['파도 셋']]); await seed.ctx.close();
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await up(dev, '/v51/space'); await ballUp(p);
  // 끌기: 왼쪽 가운데쯤에 놓으면 왼쪽 가장자리에 붙고, 새로 열어도 그 자리다.
  const a = await box(p, '#limoBall'); await p.mouse.move(a.x + 30, a.y + 30); await p.mouse.down(); await p.mouse.move(500, 500, { steps: 6 }); await p.mouse.move(200, 560, { steps: 4 }); await p.mouse.up();
  const l = await box(p, '#limoBall'); assert.equal(Math.round(l.x), 10); assert.ok(Math.abs(l.y - 530) < 60, '놓은 높이 ' + l.y); assert.equal(await p.evaluate(() => Limo51.on), false, '끌고 놓은 것은 누른 것이 아니다');
  await up(dev, '/v51/space'); await ballUp(p); const again = await box(p, '#limoBall'); assert.ok(Math.abs(again.x - l.x) < 2 && Math.abs(again.y - l.y) < 20, '자리를 기억한다');
  // 자판: Enter 로 열고 Esc 로 닫으면 친구에게 돌아온다.
  await p.locator('#limoBall').focus(); await p.keyboard.press('Enter'); await p.locator('#limoBox:not([hidden])').waitFor(); assert.equal(await p.evaluate(() => document.getElementById('limoBox').contains(document.activeElement)), true);
  await p.keyboard.press('Escape'); await p.waitForFunction(() => document.getElementById('limoBox').hidden && document.activeElement.id === 'limoBall', null, { timeout: 3000 });
  // 들여놓기 · 꺼내기: 새로 열어도 들어가 있고, 누르면 나온다.
  await p.locator('#limoBall').click(); await p.locator('#limoBox header button[aria-label="친구 들여놓기"]').click(); await p.locator('#limoBall.in').waitFor();
  await up(dev, '/v51/space'); await p.locator('#limoBall.in').waitFor(); const small = await box(p, '#limoBall'); assert.ok(small.x === 0 && small.w === 44 && small.h === 44);
  await p.locator('#limoBall').focus(); await p.keyboard.press('Enter'); await p.locator('#limoBall:not(.in)').waitFor(); assert.equal(await p.evaluate(() => Limo51.on), false, '꺼내기만 한다');
  // 옆 칸: 러브트리가 비켜서고, 양쪽으로 옮기고, 말풍선으로 돌아온다. 넘침 0.
  await up(dev, '/v51/tree?t=' + key); await ballUp(p); await p.locator('#limoBall').click();
  for (const [side, label] of [['right', '오른쪽에 붙이기'], ['left', '왼쪽에 붙이기']]) {
    await p.locator('#limoBox header button[aria-label="' + label + '"]').click(); await p.waitForTimeout(300);
    const got = await p.evaluate(() => { const b = document.getElementById('limoBox').getBoundingClientRect(), m = document.getElementById('myhome').getBoundingClientRect(); return { gap: Math.max(b.left, m.left) >= Math.min(b.right, m.right) - 1, all: Math.round(b.width + m.width), wide: document.documentElement.scrollWidth, out: [...document.querySelectorAll('#homeTop button,#treePage button')].filter((e) => e.getClientRects().length).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < m.left - 1 || r.right > m.right + 1); }).map((e) => e.id || e.textContent) }; });
    assert.deepEqual(got, { gap: true, all: 1366, wide: 1366, out: [] }, side);
  }
  await p.locator('#limoBox header button[aria-label="말풍선 창으로"]').click(); assert.equal(await p.evaluate(() => document.documentElement.dataset.limoSide || ''), ''); await p.keyboard.press('Escape');
  assert.deepEqual(dev.errors, []);

  // 크기마다: 친구는 작은 단추 · 칸 · 메뉴 · 재생기 어디에도 겹치지 않고, 창은 화면 안에 있고 재생기를 덮지 않는다.
  for (const [w, h] of [[360, 740], [390, 844], [768, 1024], [1366, 768], [740, 360], [844, 390]]) {
    const d = await device(browser, server.origin, { width: w }), q = d.p, tag = w + '×' + h; await q.setViewportSize({ width: w, height: h });
    for (const path of ['/v51/', '/v51/moments', '/v51/space', '/v51/tree?t=' + key]) {
      await up(d, path); await q.waitForTimeout(700);
      if (path.includes('tree')) { await q.evaluate(() => { document.getElementById('seePlay').click(); }); await q.waitForFunction(() => !!document.querySelector('#seeStage iframe'), null, { timeout: 8000 }); await q.waitForTimeout(700); }
      const hit = await q.evaluate(() => {
        const b = document.getElementById('limoBall'), strict = location.pathname.endsWith('/moments'); if (b.hidden) return [];      // 목록 화면은 큰 카드도 조금도 덮지 않는다
        const r = b.getBoundingClientRect(), out = [], see = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
        for (const e of document.querySelectorAll('button,a[href],input,textarea,select,iframe,#seeStage,#menu')) {
          if (e === b || b.contains(e) || !see(e)) continue;
          const x = e.getBoundingClientRect(), a = Math.max(0, Math.min(x.right, r.right) - Math.max(x.left, r.left)) * Math.max(0, Math.min(x.bottom, r.bottom) - Math.max(x.top, r.top));
          if (a < 2 || !strict && !e.matches('iframe,#seeStage,#menu') && Math.min(x.width, x.height) >= 88 && a <= x.width * x.height * 0.3 && ![[0.5, 0.5], [0, 0.5], [1, 0.5], [0.5, 0], [0.5, 1]].some(([i, j]) => { const px = x.left + x.width * i, py = x.top + x.height * j; return px > r.left && px < r.right && py > r.top && py < r.bottom; })) continue;      // 큰 카드는 귀퉁이만
          // 다른 것 밑에 깔려 이미 보이지 않는 단추(고정된 메뉴 뒤로 굴러간 것)는 세지 않는다.
          const mx = Math.max(x.left, r.left) + 1, my = Math.max(x.top, r.top) + 1; b.style.pointerEvents = 'none'; const top = document.elementFromPoint(mx, my); b.style.pointerEvents = '';
          if (top && (top === e || e.contains(top))) out.push(e.id || e.className || e.tagName);
        }
        if (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) out.push('화면 밖'); if (r.width < 44 || r.height < 44) out.push('작음');
        return out;
      });
      assert.deepEqual(hit, [], tag + ' ' + path + ' 친구');
    }
    await q.evaluate(() => Limo51.open('bub')); await q.evaluate(() => Limo51.look('파도')); await q.waitForFunction(() => document.querySelectorAll('.lmRow').length === 5, null, { timeout: 8000 });
    for (const which of ['limoBox', 'askBox']) {
      if (which === 'askBox') { await q.locator('#limoBox .lmTabs [data-k=ask]').click(); await q.locator('#askBox:not([hidden])').waitFor(); await q.waitForTimeout(300); }
      const bad = await q.evaluate((id) => {
        const b = document.getElementById(id), r = b.getBoundingClientRect(), out = [], films = [...document.querySelectorAll('iframe')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect());
        if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < 0 || r.bottom > innerHeight + 0.5) out.push('화면 밖 ' + [r.left, r.top, r.right, r.bottom].map(Math.round));
        if (films.some((f) => f.left < r.right - 1 && f.right > r.left + 1 && f.top < r.bottom - 1 && f.bottom > r.top + 1)) out.push('재생기를 덮음');
        for (const e of b.querySelectorAll('button,input,textarea,a')) { if (!e.getClientRects().length) continue; const x = e.getBoundingClientRect(); if (x.width < 43.6 || x.height < 43.6) out.push('작음 ' + (e.ariaLabel || e.textContent) + ' ' + x.width.toFixed(0) + '×' + x.height.toFixed(0)); if (x.left < r.left - 0.5 || x.right > r.right + 0.5) out.push('넘침 ' + (e.ariaLabel || e.textContent)); }
        for (const e of [b, ...b.querySelectorAll('.lmLog,.akLog')]) if (e.scrollWidth > e.clientWidth + 1) out.push('가로 넘침 ' + e.className);
        const log = b.querySelector('.lmLog,.akLog').getBoundingClientRect(); if (log.height < 90) out.push('볼 자리 ' + log.height.toFixed(0));
        if (/undefined|\bnull\b|NaN|\{[a-z]\}/.test(b.innerText)) out.push('글자');
        return out;
      }, which);
      assert.deepEqual(bad, [], tag + ' ' + which);
    }
    assert.deepEqual(d.errors, [], tag); await d.ctx.close();
  }
});

test('#3063 리모네 글자 대비 4.5 이상: 두 밝기 × 일곱 친구', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await seedSearch(browser, server);
  const dev = await device(browser, server.origin, { width: 390 }), { p } = dev; await mine(p, '내 바다', [['파도 하나']]);
  await up(dev, '/v51/'); await p.evaluate(() => Limo51.open('bub')); await p.evaluate(() => Limo51.look('파도')); await p.waitForFunction(() => document.querySelectorAll('.lmAdd').length > 0); await p.locator('.lmAdd').first().click();
  const low = await p.evaluate(() => {
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const mix = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3])), lum = (v) => { const [r, g, b] = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const out = [], root = document.documentElement;
    for (const theme of ['dark', 'light']) for (const id of Brand.ids) {
      root.dataset.theme = theme; Brand.fix(id);
      for (const e of document.querySelectorAll('#limoBox *')) {
        if (!e.getClientRects().length || e.closest('svg') || ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const up = []; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { up.push(rgb(getComputedStyle(n).backgroundColor)); if (up.at(-1)[3] === 1) break; }
        const back = up.reverse().reduce((b, a) => mix(a, b), [0, 0, 0]), text = mix(rgb(getComputedStyle(e).color), back), [a, b] = [lum(text), lum(back)].sort((x, y) => y - x), r = (a + 0.05) / (b + 0.05);
        if (r < 4.5) out.push([theme, id, e.className || e.tagName, e.textContent.slice(0, 12), r.toFixed(2)].join(' '));
      }
    }
    return [...new Set(out)];
  });
  assert.deepEqual(low, []); assert.deepEqual(dev.errors, []);
});

test('#3063 리모네 찾기는 마지막 찾기만 보이고 찾은 말을 주소·기록에 남기지 않는다', { skip: REQUIRE ? false : skip, timeout: 60000 }, async (t) => {
  const server = await start(), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await seedSearch(browser, server);
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await up(dev, '/v51/'); await ballUp(p); await p.locator('#limoBall').click(); await p.locator('#limoBox:not([hidden])').waitFor();
  const seen = [];
  await p.route('**/api/public/moment-search', async (route) => {
    const req = route.request(), body = req.postDataJSON();
    seen.push({ method: req.method(), url: req.url(), body });
    if (String(body.words).includes('우주선')) await new Promise((r) => setTimeout(r, 500));
    try { await route.continue(); } catch {}
  });
  const before = await p.evaluate(() => ({ href: location.href, hist: history.length, ls: JSON.stringify(localStorage), ss: JSON.stringify(sessionStorage) }));
  const first = p.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/api/public/moment-search') && (() => { try { return JSON.stringify(r.postDataJSON()).includes('우주선'); } catch { return false; } })());
  await p.evaluate(() => { Limo51.look('우주선 잠수함'); });
  await first;
  await p.evaluate(() => { Limo51.look('파도 소리'); });
  await p.waitForFunction(() => document.querySelectorAll('.lmRow').length === 5, null, { timeout: 8000 });
  await p.waitForTimeout(800);
  assert.equal(await p.locator('.lmRow').count(), 5, '늦게 온 앞 찾기는 결과를 덮지 않는다');
  assert.equal(await p.locator('.lmMe').count(), 1, '앞 찾기의 말풍선도 남지 않는다');
  assert.match(await p.locator('.lmMe').textContent(), /^파도 소리$/);
  assert.equal((await p.locator('.lmSay').last().textContent()).includes('우주선'), false, '마지막 찾기의 결과만 보인다');
  assert.ok(seen.length >= 2 && seen.every((x) => x.method === 'POST' && new URL(x.url).pathname === '/api/public/moment-search' && new URL(x.url).search === ''), '찾기는 POST 본문으로만 보낸다');
  assert.ok(seen.some((x) => JSON.stringify(x.body).includes('파도')), '찾을 말은 본문 words 에 있다');
  const after = await p.evaluate(() => ({ href: location.href, hist: history.length, input: document.querySelector('.lmForm input').value, ls: JSON.stringify(localStorage), ss: JSON.stringify(sessionStorage) }));
  assert.equal(after.href, before.href, '주소가 바뀌지 않는다');
  assert.equal(after.hist, before.hist, '기록이 늘지 않는다');
  assert.equal(after.input, '', '보낸 뒤 입력 칸을 비운다');
  for (const word of ['파도 소리', '우주선']) {
    assert.equal(after.ls.includes(word), false, word + ': 기기 저장에 남지 않는다');
    assert.equal(after.ss.includes(word), false, word + ': 탭 저장에 남지 않는다');
  }
  assert.deepEqual(dev.errors, []);
});

test('#3063 리모네 찾기 390·768·1366: 결과와 빈 결과·실패와 다시 시도, 누름 칸 44px·넘침 0, 누르면 그 트리의 그 순간', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  let down = false;
  const server = await start({ fail: (path) => (down && path === '/api/public/moment-search' ? 500 : 0) });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  await seedSearch(browser, server);
  const bTree = await treeOf(server, 'subject-b', 'B 공개');
  const bSecond = bTree.moments.find((m) => m.note === '파도 소리 둘');
  for (const [width, height] of [[390, 844], [768, 1024], [1366, 768]]) {
    const dev = await device(browser, server.origin, { width }), { p } = dev;
    await p.setViewportSize({ width, height });
    await up(dev, '/v51/'); await ballUp(p); await p.locator('#limoBall').click(); await p.locator('#limoBox:not([hidden])').waitFor();
    const check = async (tag) => {
      const bad = await p.evaluate(() => {
        const b = document.getElementById('limoBox'), r = b.getBoundingClientRect(), out = [], films = [...document.querySelectorAll('iframe')].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect());
        if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5) out.push('화면 밖');
        if (document.documentElement.scrollWidth > innerWidth + 1) out.push('가로 넘침');
        if (films.some((f) => f.left < r.right - 1 && f.right > r.left + 1 && f.top < r.bottom - 1 && f.bottom > r.top + 1)) out.push('재생기를 덮음');
        for (const e of b.querySelectorAll('button,input,textarea,a')) {
          if (!e.getClientRects().length) continue;
          const x = e.getBoundingClientRect();
          if (x.width < 43.6 || x.height < 43.6) out.push('작음 ' + (e.ariaLabel || e.textContent) + ' ' + x.width.toFixed(0) + '×' + x.height.toFixed(0));
          if (x.left < r.left - 0.5 || x.right > r.right + 0.5) out.push('넘침 ' + (e.ariaLabel || e.textContent));
        }
        for (const e of [b, ...b.querySelectorAll('.lmLog')]) if (e.scrollWidth > e.clientWidth + 1) out.push('가로 넘침 ' + e.className);
        if (/undefined|\bnull\b|NaN|\{[a-z]\}/.test(b.innerText)) out.push('글자');
        return out;
      });
      assert.deepEqual(bad, [], width + ' ' + tag);
    };
    await find(p, '파도 소리');
    await p.waitForFunction(() => document.querySelectorAll('.lmRow').length === 5, null, { timeout: 8000 });
    await check('결과');
    await find(p, '우주선 잠수함');
    await p.waitForFunction(() => [...document.querySelectorAll('.lmSay>p')].at(-1)?.textContent === '찾은 순간이 없어요', null, { timeout: 8000 });
    assert.equal(await p.locator('.lmRow').count(), 0, width + ' 없는 것은 지어내지 않는다');
    await check('빈 결과');
    down = true;
    const bad = await find(p, '파도 소리');
    assert.equal(await p.locator('.lmRow').count(), 0, width + ' 실패는 빈 결과처럼 보이지 않는다');
    assert.match(await bad.textContent(), /찾지 못했어요/);
    assert.equal(await bad.locator('.lmFail button').textContent(), '다시 시도');
    await check('실패');
    down = false; await bad.locator('.lmFail button').click();
    await p.waitForFunction(() => document.querySelectorAll('.lmRow').length === 5 && !document.querySelector('.lmFail'), null, { timeout: 8000 });
    await check('다시 시도');
    const row = p.locator('.lmRow', { hasText: '파도 소리 둘' });
    await row.locator('.lmGo').click();
    await p.waitForFunction(({ shareId, id }) => new URLSearchParams(location.search).get('t') === shareId && TreePage.now?.momentKey === id && TreePage.now?.note === '파도 소리 둘', { shareId: share('B'), id: bSecond.id }, { timeout: 10000 });
    assert.deepEqual(dev.errors, [], width + ' 화면·콘솔 오류 0');
    await dev.ctx.close();
  }
});
